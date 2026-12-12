/**
 * Worker tests: the real Worker + Durable Object (SQLite) in Miniflare,
 * bundled with esbuild exactly like `wrangler deploy` does. No Cloudflare
 * account needed. Run: npm test (in server/social).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const require = createRequire(import.meta.url);
const proto = require('../../../lib/social-protocol.js');
const names = require('../../../lib/social-names.js');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN = 'a'.repeat(40);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Poll for asynchronous state (websocket write → REST read) without sleeping
// a fixed number of milliseconds.
async function until(check, timeout = 3000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error('timeout waiting for state');
    await wait(25);
  }
}

let mf;
let ipCounter = 0;

before(async () => {
  const outfile = path.join(root, '.test-dist', 'worker.mjs');
  await build({
    entryPoints: [path.join(root, 'src', 'index.js')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    external: ['cloudflare:workers'],
    outfile,
    logLevel: 'error',
  });
  // Miniflare 5 (bundled with wrangler 4.158) still accepts the v4 option shape via this helper.
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    scriptPath: outfile,
    compatibilityDate: '2026-11-01',
    durableObjects: { HUB: { className: 'SocialHub', useSQLite: true } },
    bindings: {
      LOCAL_DEV: 'true',
      POW_BITS: '8',
      ADMIN_TOKEN: ADMIN,
      TEST_LIMITS: JSON.stringify({ friends: 3, activityTtlMs: 2500, codeTtlMs: 4000, weekCodeTtlMs: 6000, accountsPerIp: 2, requestTtlMs: 3000, onlineTtlMs: 2000 }),
    },
  }));
  await mf.ready;
});

after(async () => {
  if (mf) await mf.dispose();
});

function client(ip) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  const id = names.accountIdFromDigest(crypto.createHash('sha256').update(raw).digest());
  ipCounter += 1;
  return { privateKey, key: proto.toBase64Url(raw), id, ip: ip || `198.51.${ipCounter}.7` };
}

function signedHeaders(who, method, pathname, body, options = {}) {
  const time = options.time || Date.now();
  const nonce = options.nonce || proto.toBase64Url(crypto.randomBytes(16));
  const hash = proto.toBase64Url(crypto.createHash('sha256').update(body).digest());
  const text = proto.canonical(method, pathname, time, nonce, hash);
  const sig = crypto.sign('sha256', Buffer.from(text), { key: who.privateKey, dsaEncoding: 'ieee-p1363' });
  return {
    'content-type': 'application/json',
    'cf-connecting-ip': who.ip,
    'cm-key': who.key,
    'cm-time': String(time),
    'cm-nonce': nonce,
    'cm-sig': options.badSig ? proto.toBase64Url(Buffer.alloc(64, 1)) : proto.toBase64Url(sig),
  };
}

async function call(who, method, pathname, data, options = {}) {
  const body = data === undefined ? '' : JSON.stringify(data);
  const headers = signedHeaders(who, method, pathname, body, options);
  const response = await mf.dispatchFetch(`http://social.test${pathname}`, { method, headers, body: body || undefined });
  return { status: response.status, data: await response.json(), headers: response.headers };
}

async function admin(method, pathname, data) {
  const response = await mf.dispatchFetch(`http://social.test${pathname}`, {
    method,
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  });
  return { status: response.status, data: await response.json() };
}

function pow(who, bits) {
  const day = proto.powDay(Date.now());
  for (let counter = 0; ; counter += 1) {
    const digest = crypto.createHash('sha256').update(proto.powInput(who.id, day, counter)).digest();
    if (proto.leadingZeroBits(digest) >= bits) return { day, counter };
  }
}

async function account(who) {
  const result = await call(who, 'POST', '/v1/account', { pow: pow(who, 8) });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  return result.data.account;
}

async function befriend(a, b) {
  const code = await call(a, 'POST', '/v1/friend-code', {});
  assert.equal(code.status, 201, JSON.stringify(code.data));
  const redeemed = await call(b, 'POST', '/v1/friend/redeem', { code: code.data.code });
  assert.equal(redeemed.status, 201, JSON.stringify(redeemed.data));
  return code.data.code;
}

const ref = { src: 'deezer', id: '3135553', title: 'One More Time', artist: 'Daft Punk' };

test('status is public and shows the switches', async () => {
  const response = await mf.dispatchFetch('http://social.test/v1/status');
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.enabled, true);
  assert.equal(data.pow, 8);
  assert.deepEqual(data.emojis, proto.EMOJIS);
  assert.deepEqual(data.limits.multiCodes, { uses: 30, days: [1, 7] });
  assert.equal((await mf.dispatchFetch('http://social.test/')).status, 404);
  assert.equal((await mf.dispatchFetch('http://social.test/v1/account')).status, 404);
});

test('signatures: missing, wrong, too old and replayed requests are refused', async () => {
  const eve = client();
  const unsigned = await mf.dispatchFetch('http://social.test/v1/friends');
  assert.equal(unsigned.status, 401);
  assert.equal((await call(eve, 'GET', '/v1/friends', undefined, { badSig: true })).data.error, 'signatur');
  assert.equal((await call(eve, 'GET', '/v1/friends', undefined, { time: Date.now() - 6 * 60 * 1000 })).data.error, 'zeit');
  await account(eve);
  const nonce = proto.toBase64Url(crypto.randomBytes(16));
  assert.equal((await call(eve, 'GET', '/v1/friends', undefined, { nonce })).status, 200);
  assert.equal((await call(eve, 'GET', '/v1/friends', undefined, { nonce })).data.error, 'wiederholt');
  // A body that does not match the signature.
  const headers = signedHeaders(eve, 'POST', '/v1/name', '{"name":"Rob"}');
  const swapped = await mf.dispatchFetch('http://social.test/v1/name', { method: 'POST', headers, body: '{"name":"Evil"}' });
  assert.equal(swapped.status, 401);
  const big = await call(eve, 'POST', '/v1/name', { name: 'x'.repeat(5000) });
  assert.equal(big.status, 413);
});

test('accounts: proof-of-work, random name with tag, idempotent, limited per network', async () => {
  const shared = '203.0.113.9';
  const one = client(shared);
  const noPow = await call(one, 'POST', '/v1/account', {});
  assert.equal(noPow.data.error, 'pow');
  const weak = await call(one, 'POST', '/v1/account', { pow: { day: proto.powDay(Date.now()), counter: -1 } });
  assert.equal(weak.data.error, 'pow');
  const created = await account(one);
  assert.equal(created.id, one.id);
  assert.equal(created.tag, one.id.slice(0, 4));
  assert.equal(created.random, true);
  assert.match(created.name, /^\S+ \S+ \d{1,2}$/);
  const again = await call(one, 'POST', '/v1/account', { pow: pow(one, 8) });
  assert.equal(again.status, 200);
  assert.equal(again.data.created, false);
  await account(client('203.0.113.200')); // same /24 → same network
  const third = await call(client(shared), 'POST', '/v1/account', { pow: pow(client(shared), 8) });
  assert.ok([400, 429].includes(third.status));
  const blocked = client('203.0.113.50');
  const limited = await call(blocked, 'POST', '/v1/account', { pow: pow(blocked, 8) });
  assert.equal(limited.data.error, 'zu-viele-konten');
  const unknown = await call(client(), 'GET', '/v1/friends');
  assert.equal(unknown.data.error, 'kein-konto');
});

test('names: filter on the server, once per day, random names any time', async () => {
  const rob = client();
  await account(rob);
  assert.match((await call(rob, 'POST', '/v1/name', { name: 'Admin' })).data.message, /nicht erlaubt/);
  assert.match((await call(rob, 'POST', '/v1/name', { name: 'R🎧b' })).data.message, /Emoji/);
  const ok = await call(rob, 'POST', '/v1/name', { name: '  DJ  Nachtfalter ' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.account.name, 'DJ Nachtfalter');
  assert.equal(ok.data.account.random, false);
  assert.equal((await call(rob, 'POST', '/v1/name', { name: 'Noch einer' })).data.error, 'name-tag');
  const random = await call(rob, 'POST', '/v1/name', { random: true });
  assert.equal(random.data.account.random, true);
});

test('avatar: preset id visible to friends, invalid falls back to initials', async () => {
  const alice = client();
  const bob = client();
  await Promise.all([account(alice), account(bob)]);
  await befriend(alice, bob);
  const set = await call(alice, 'POST', '/v1/avatar', { avatar: 'fox' });
  assert.equal(set.status, 200);
  assert.equal(set.data.account.avatar, 'fox');
  const list = await call(bob, 'GET', '/v1/friends');
  assert.equal(list.data.friends.find((row) => row.id === alice.id).avatar, 'fox');
  const bad = await call(alice, 'POST', '/v1/avatar', { avatar: '<script>alert(1)</script>' });
  assert.equal(bad.status, 200);
  assert.equal(bad.data.account.avatar, '');
  const cleared = await call(alice, 'POST', '/v1/avatar', { avatar: '' });
  assert.equal(cleared.data.account.avatar, '');
  const mine = await call(alice, 'GET', '/v1/friends');
  assert.equal(mine.data.me.avatar, '');
});

test('friend codes: single use, never your own, both sides see each other, 24 h / limit', async () => {
  const alice = client();
  const bob = client();
  const carol = client();
  await Promise.all([account(alice), account(bob), account(carol)]);
  const code = await call(alice, 'POST', '/v1/friend-code', {});
  assert.match(code.data.code, proto.FRIEND_CODE_RE);
  assert.equal((await call(alice, 'POST', '/v1/friend/redeem', { code: code.data.code })).data.error, 'eigener-code');
  const redeemed = await call(bob, 'POST', '/v1/friend/redeem', { code: proto.friendLink(code.data.code) });
  assert.equal(redeemed.status, 201);
  assert.equal(redeemed.data.friend.id, alice.id);
  assert.equal((await call(carol, 'POST', '/v1/friend/redeem', { code: code.data.code })).status, 404);
  assert.equal((await call(carol, 'POST', '/v1/friend/redeem', { code: 'hallo' })).data.error, 'code');
  const aliceFriends = await call(alice, 'GET', '/v1/friends');
  const bobFriends = await call(bob, 'GET', '/v1/friends');
  assert.deepEqual(aliceFriends.data.friends.map((f) => f.id), [bob.id]);
  assert.deepEqual(bobFriends.data.friends.map((f) => f.id), [alice.id]);
  assert.equal(aliceFriends.data.me.id, alice.id);
  // Revoke and expiry.
  const open = await call(alice, 'POST', '/v1/friend-code', {});
  assert.equal((await call(alice, 'POST', '/v1/friend-code', { revoke: true })).data.revoked, 1);
  assert.equal((await call(carol, 'POST', '/v1/friend/redeem', { code: open.data.code })).status, 404);
  const late = await call(alice, 'POST', '/v1/friend-code', {});
  await wait(4200);
  assert.equal((await call(carol, 'POST', '/v1/friend/redeem', { code: late.data.code })).status, 404);
  // Friend limit (3 in this test setup instead of 200).
  const dave = client();
  await account(dave);
  await befriend(carol, alice);
  await befriend(dave, alice);
  const extra = client();
  await account(extra);
  const extraCode = (await call(extra, 'POST', '/v1/friend-code', {})).data.code;
  assert.equal((await call(alice, 'POST', '/v1/friend/redeem', { code: extraCode })).data.error, 'voll');
  // 2.8: new accounts may make 15 codes per hour (was 3); the 429 says which limit and when.
  let made = 3;
  let refused = null;
  for (let i = 0; i < 20 && !refused; i += 1) {
    const result = await call(alice, 'POST', '/v1/friend-code', {});
    if (result.status === 429) refused = result;
    else made += 1;
  }
  assert.ok(refused, 'irgendwann greift die Grenze');
  assert.ok(made >= 15 && made <= 18, `neue Konten: 15 Codes pro Stunde (${made})`);
  assert.equal(refused.data.error, 'zu-oft');
  assert.equal(refused.data.what, 'code');
  assert.ok(refused.data.retryAt > Date.now() && refused.data.retryAt <= Date.now() + 3600 * 1000);
  assert.ok(Number(refused.headers.get('retry-after')) >= 1);
  assert.match(refused.data.message, /Freundescodes erstellt – wieder möglich in \d+ (Minuten|Sekunden)\./);
  assert.equal((await call(bob, 'POST', '/v1/friend/remove', { id: alice.id })).status, 200);
  assert.equal((await call(alice, 'GET', '/v1/friends')).data.friends.length, 2);
});

test('activity: only shareable refs, 1 per 15 s, visible to friends, expires, can be cleared', async () => {
  const alice = client();
  const bob = client();
  const stranger = client();
  await Promise.all([account(alice), account(bob), account(stranger)]);
  await befriend(alice, bob);
  assert.equal((await call(alice, 'POST', '/v1/activity', { ref: { src: 'local', title: 'C:/a.mp3' } })).data.error, 'ref');
  assert.equal((await call(alice, 'POST', '/v1/activity', { ref })).status, 200);
  assert.equal((await call(alice, 'POST', '/v1/activity', { ref })).status, 429);
  const seen = (await call(bob, 'GET', '/v1/friends')).data.friends[0];
  assert.deepEqual(seen.activity.ref, ref);
  assert.equal(seen.activity.playing, true);
  assert.equal((await call(stranger, 'GET', '/v1/friends')).data.friends.length, 0);
  // Reactions: friends only, fixed emojis, need a current song.
  assert.equal((await call(stranger, 'POST', '/v1/react', { to: alice.id, emoji: '🔥' })).data.error, 'kein-freund');
  assert.equal((await call(bob, 'POST', '/v1/react', { to: alice.id, emoji: 'hallo' })).data.error, 'emoji');
  assert.equal((await call(bob, 'POST', '/v1/react', { to: alice.id, emoji: '🔥' })).status, 200);
  const inbox = (await call(alice, 'GET', '/v1/friends')).data.reactions;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].emoji, '🔥');
  assert.equal(inbox[0].title, 'One More Time');
  assert.equal(inbox[0].from.id, bob.id);
  assert.equal((await call(alice, 'POST', '/v1/react', { to: bob.id, emoji: '🎧' })).data.error, 'keine-aktivitaet');
  await wait(2700);
  assert.equal((await call(bob, 'GET', '/v1/friends')).data.friends[0].activity, null, 'Aktivität verfällt');
  assert.equal((await call(alice, 'POST', '/v1/activity', { clear: true })).data.cleared, true);
});

test('block, report (3 name reports → random name), delete account', async () => {
  const target = client();
  const r1 = client();
  const r2 = client();
  const r3 = client();
  await Promise.all([target, r1, r2, r3].map(account));
  assert.equal((await call(target, 'POST', '/v1/name', { name: 'Grenzwertig' })).status, 200);
  await befriend(r1, target);
  await befriend(r2, target);
  await befriend(r3, target);
  assert.equal((await call(client(), 'POST', '/v1/report', { id: target.id, reason: 'name' })).status, 401);
  assert.equal((await call(r1, 'POST', '/v1/report', { id: target.id, reason: 'egal' })).data.error, 'grund');
  assert.equal((await call(r1, 'POST', '/v1/report', { id: target.id, reason: 'name' })).data.renamed, false);
  assert.equal((await call(r1, 'POST', '/v1/report', { id: target.id, reason: 'name' })).data.renamed, false, 'gleicher Melder zählt einmal');
  assert.equal((await call(r2, 'POST', '/v1/report', { id: target.id, reason: 'name' })).data.renamed, false);
  // r3 blocks first – blocked people can still be reported.
  assert.equal((await call(r3, 'POST', '/v1/block', { id: target.id })).data.blocked, true);
  assert.equal((await call(target, 'GET', '/v1/friends')).data.friends.length, 2, 'Blockieren beendet die Freundschaft');
  assert.equal((await call(r3, 'POST', '/v1/report', { id: target.id, reason: 'name' })).data.renamed, true);
  const me = (await call(target, 'GET', '/v1/friends')).data.me;
  assert.equal(me.random, true);
  assert.notEqual(me.name, 'Grenzwertig');
  // A blocked person cannot use your codes (and you cannot use theirs).
  const code = (await call(target, 'POST', '/v1/friend-code', {})).data.code;
  assert.equal((await call(r3, 'POST', '/v1/friend/redeem', { code })).status, 404);
  assert.deepEqual((await call(r3, 'GET', '/v1/friends')).data.blocked.map((p) => p.id), [target.id]);
  assert.equal((await call(r3, 'POST', '/v1/block', { id: target.id, block: false })).data.blocked, false);
  // Delete: everything goes, friends no longer see the account.
  assert.equal((await call(target, 'DELETE', '/v1/account')).data.deleted, true);
  assert.equal((await call(r1, 'GET', '/v1/friends')).data.friends.length, 0);
  assert.equal((await call(target, 'GET', '/v1/friends')).data.error, 'kein-konto');
});

test('operator: kill switch (delete still works), bans, reports – only with the token', async () => {
  const user = client();
  const bad = client();
  await Promise.all([account(user), account(bad)]);
  const noToken = await mf.dispatchFetch('http://social.test/v1/admin/switch', { method: 'POST', body: '{}' });
  assert.equal(noToken.status, 401);
  assert.equal((await admin('POST', '/v1/admin/switch', { enabled: false })).data.enabled, false);
  assert.equal((await call(user, 'GET', '/v1/friends')).data.error, 'aus');
  assert.equal((await (await mf.dispatchFetch('http://social.test/v1/status')).json()).enabled, false);
  assert.equal((await admin('POST', '/v1/admin/switch', { enabled: true })).data.enabled, true);
  assert.equal((await admin('POST', '/v1/admin/ban', { id: bad.id })).data.banned, true);
  assert.equal((await call(bad, 'GET', '/v1/friends')).data.error, 'gesperrt');
  assert.equal((await call(bad, 'POST', '/v1/account', { pow: pow(bad, 8) })).data.error, 'gesperrt');
  assert.ok(Array.isArray((await admin('GET', '/v1/admin/reports')).data.reports));
  await admin('POST', '/v1/admin/switch', { enabled: false });
  assert.equal((await call(user, 'DELETE', '/v1/account')).data.deleted, true, 'Löschen geht auch bei Not-Aus');
  await admin('POST', '/v1/admin/switch', { enabled: true });
});

test('S2 groups: invite code for several, week ranking, shared playlist rights, kick/leave, cleanup', async () => {
  const owner = client();
  const m1 = client();
  const m2 = client();
  const outsider = client();
  await Promise.all([owner, m1, m2, outsider].map(account));
  assert.equal((await call(owner, 'POST', '/v1/group', { name: 'Admin' })).data.error, 'name');
  const made = await call(owner, 'POST', '/v1/group', { name: 'Die Hörer' });
  assert.equal(made.status, 201);
  const gid = made.data.group.id;
  assert.equal((await call(outsider, 'POST', '/v1/group/code', { group: gid })).data.error, 'keine-gruppe');
  const code = (await call(owner, 'POST', '/v1/group/code', { group: gid })).data.code;
  assert.match(code, proto.GROUP_CODE_RE);
  assert.equal((await call(m1, 'POST', '/v1/group/join', { code: proto.friendLink(code) })).status, 201);
  assert.equal((await call(m2, 'POST', '/v1/group/join', { code })).status, 201, 'ein Gruppencode gilt für mehrere');
  assert.equal((await call(m2, 'POST', '/v1/group/join', { code })).data.already, true);
  // Week cards: only for group members, only this/last week, cleaned.
  const week = proto.isoWeek(Date.now());
  assert.equal((await call(outsider, 'POST', '/v1/week', { week, secs: 60 })).data.error, 'keine-gruppe');
  assert.equal((await call(owner, 'POST', '/v1/week', { week: '2020-W01', secs: 60 })).data.error, 'woche');
  assert.equal((await call(owner, 'POST', '/v1/week', { week, secs: 3600, plays: 20, artists: ['A', 'B', 'C', 'D'] })).status, 200);
  assert.equal((await call(m1, 'POST', '/v1/week', { week, secs: 7200, plays: 30 })).status, 200);
  const group = (await call(m2, 'GET', '/v1/groups')).data.groups[0];
  assert.equal(group.name, 'Die Hörer');
  assert.equal(group.owner, owner.id);
  assert.deepEqual(group.members.map((member) => member.week && member.week.secs), [3600, 7200, null]);
  assert.deepEqual(group.members[0].week.artists, ['A', 'B', 'C']);
  // Shared playlist: everyone adds, no duplicates, creator or adder removes.
  assert.equal((await call(m1, 'POST', '/v1/group/track', { group: gid, ref })).status, 201);
  assert.equal((await call(m2, 'POST', '/v1/group/track', { group: gid, ref })).data.already, true);
  assert.equal((await call(m2, 'POST', '/v1/group/track', { group: gid, ref: { src: 'local', title: 'x' } })).data.error, 'ref');
  assert.equal((await call(outsider, 'POST', '/v1/group/track', { group: gid, ref })).data.error, 'keine-gruppe');
  const track = (await call(owner, 'GET', '/v1/groups')).data.groups[0].tracks[0];
  assert.equal(track.by.id, m1.id);
  assert.equal((await call(m2, 'POST', '/v1/group/track/remove', { group: gid, rid: track.rid })).data.error, 'nur-ersteller');
  assert.equal((await call(owner, 'POST', '/v1/group/track/remove', { group: gid, rid: track.rid })).status, 200);
  // Kick, leave (oldest member takes over), last member gone → group gone.
  assert.equal((await call(m1, 'POST', '/v1/group/kick', { group: gid, id: m2.id })).data.error, 'nur-ersteller');
  assert.equal((await call(owner, 'POST', '/v1/group/kick', { group: gid, id: m2.id })).status, 200);
  assert.equal((await call(m2, 'GET', '/v1/groups')).data.groups.length, 0);
  assert.equal((await call(owner, 'POST', '/v1/group/leave', { group: gid })).status, 200);
  assert.equal((await call(m1, 'GET', '/v1/groups')).data.groups[0].owner, m1.id, 'ältestes Mitglied übernimmt');
  assert.equal((await call(owner, 'POST', '/v1/week', { week, secs: 1 })).data.error, 'keine-gruppe', 'Wochensumme weg ohne Gruppe');
  assert.equal((await call(m1, 'DELETE', '/v1/account')).data.deleted, true);
  assert.equal((await call(m2, 'POST', '/v1/group/join', { code })).status, 404, 'leere Gruppe ist gelöscht');
});

const friendsOf = async (who) => (await call(who, 'GET', '/v1/friends')).data;

test('2.1 friend requests: ask-codes need a yes, 2.0 codes stay instant, 2.0 redeemers get a message, decline is silent', async () => {
  const owner = client();
  const asker = client();
  const old = client();
  const third = client();
  await Promise.all([owner, asker, old, third].map(account));
  const made = await call(owner, 'POST', '/v1/friend-code', { requests: true });
  assert.equal(made.data.requests, true);
  const sent = await call(asker, 'POST', '/v1/friend/redeem', { code: made.data.code, requests: true });
  assert.equal(sent.status, 202, JSON.stringify(sent.data));
  assert.equal(sent.data.pending, true);
  assert.equal(sent.data.friend.id, owner.id);
  let mine = await friendsOf(owner);
  assert.deepEqual(mine.requests.map((row) => row.from.id), [asker.id]);
  assert.equal(mine.friends.length, 0, 'noch keine Freunde');
  assert.deepEqual((await friendsOf(asker)).sent.map((row) => row.to.id), [owner.id]);
  assert.equal((await call(asker, 'POST', '/v1/friend/accept', { id: owner.id })).data.error, 'anfrage', 'nur wer gefragt wird, nimmt an');
  assert.equal((await call(owner, 'POST', '/v1/friend/accept', { id: asker.id })).status, 201);
  assert.deepEqual((await friendsOf(asker)).friends.map((row) => row.id), [owner.id]);
  mine = await friendsOf(owner);
  assert.deepEqual([mine.friends.length, mine.requests.length, (await friendsOf(asker)).sent.length], [1, 0, 0]);
  // A 2.0.x client (no `requests` flag) redeems an ask-code: the request is made, the answer is a readable message.
  const askCode = (await call(owner, 'POST', '/v1/friend-code', { requests: true })).data.code;
  const legacy = await call(old, 'POST', '/v1/friend/redeem', { code: askCode });
  assert.equal(legacy.status, 409);
  assert.equal(legacy.data.error, 'anfrage-gesendet');
  assert.match(legacy.data.message, /Anfrage an .+ gesendet/);
  assert.deepEqual((await friendsOf(owner)).requests.map((row) => row.from.id), [old.id]);
  // Decline: hidden for the owner, the sender still sees "wartet" (silent).
  assert.equal((await call(owner, 'POST', '/v1/friend/decline', { id: old.id })).data.declined, true);
  assert.equal((await friendsOf(owner)).requests.length, 0);
  assert.equal((await friendsOf(old)).sent.length, 1, 'Ablehnen bleibt still');
  assert.equal((await call(owner, 'POST', '/v1/friend/accept', { id: old.id })).data.error, 'anfrage');
  // Codes without the flag (every 2.0.x code) still make friends at once – nobody waits on an invisible request.
  const oldCode = (await call(third, 'POST', '/v1/friend-code', {})).data;
  assert.equal(oldCode.requests, false);
  const instant = await call(owner, 'POST', '/v1/friend/redeem', { code: oldCode.code, requests: true });
  assert.equal(instant.status, 201);
  assert.equal(instant.data.pending, undefined);
  assert.equal((await friendsOf(third)).friends[0].id, owner.id);
});

test('2.1 requests: block clears them, requester can be reported, mutual codes, withdraw, expiry, delete', async () => {
  const a = client();
  const b = client();
  const c = client();
  const d = client();
  await Promise.all([a, b, c, d].map(account));
  const redeem = (who, code) => call(who, 'POST', '/v1/friend/redeem', { code, requests: true });
  const askCode = async (who) => (await call(who, 'POST', '/v1/friend-code', { requests: true })).data.code;
  assert.equal((await redeem(b, await askCode(a))).status, 202);
  assert.equal((await call(a, 'POST', '/v1/report', { id: b.id, reason: 'spam' })).status, 200, 'wer anfragt, kann gemeldet werden');
  assert.equal((await call(a, 'POST', '/v1/block', { id: b.id })).data.blocked, true);
  assert.deepEqual([(await friendsOf(a)).requests.length, (await friendsOf(b)).sent.length], [0, 0], 'Blockieren löscht Anfragen');
  // Mutual: c asks a, then a redeems one of c's codes → friends at once, nothing left open.
  assert.equal((await redeem(c, await askCode(a))).status, 202);
  assert.equal((await redeem(a, await askCode(c))).status, 201);
  const cView = await friendsOf(c);
  assert.deepEqual([cView.friends.map((row) => row.id), cView.requests.length, cView.sent.length], [[a.id], 0, 0]);
  // Withdraw your own request.
  assert.equal((await redeem(d, await askCode(c))).status, 202);
  assert.equal((await call(d, 'POST', '/v1/friend/decline', { id: c.id, withdraw: true })).data.withdrawn, true);
  assert.equal((await friendsOf(c)).requests.length, 0);
  // Expiry (3 s in this setup instead of 7 days).
  assert.equal((await redeem(d, await askCode(a))).status, 202);
  await wait(3200);
  assert.equal((await friendsOf(a)).requests.length, 0, 'Anfrage läuft ab');
  assert.equal((await call(a, 'POST', '/v1/friend/accept', { id: d.id })).data.error, 'anfrage');
  // Deleting the account removes its requests.
  assert.equal((await redeem(d, await askCode(c))).status, 202);
  assert.equal((await call(d, 'DELETE', '/v1/account')).data.deleted, true);
  assert.equal((await friendsOf(c)).requests.length, 0);
});

test('2.8 codes for several people: one request per use, counter, no double use, declined stays silent, used up', async () => {
  const owner = client();
  const [a, b, c, d] = [client(), client(), client(), client()];
  await Promise.all([owner, a, b, c, d].map(account));
  const made = await call(owner, 'POST', '/v1/friend-code', { requests: true, uses: 3, days: 7 });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  assert.deepEqual([made.data.max, made.data.uses, made.data.requests, made.data.auto], [3, 0, true, false]);
  assert.match(made.data.id, proto.CODE_ID_RE);
  const span = made.data.expires - Date.now();
  assert.ok(span > 4500 && span <= 6000, `7 Tage (hier 6 s statt 4 s): ${span}`);
  const code = made.data.code;
  const redeem = (who, flags = { requests: true }) => call(who, 'POST', '/v1/friend/redeem', Object.assign({ code }, flags));
  assert.equal((await redeem(a)).status, 202);
  const legacy = await redeem(b, {}); // a 2.0.x app sends no flag
  assert.equal(legacy.status, 409);
  assert.equal(legacy.data.error, 'anfrage-gesendet');
  let mine = await friendsOf(owner);
  assert.deepEqual(mine.requests.map((row) => row.from.id).sort(), [a.id, b.id].sort());
  assert.deepEqual(mine.codes.map((row) => [row.id, row.uses, row.max, row.requests]), [[made.data.id, 2, 3, true]]);
  // Redeeming twice does not use the code up.
  assert.equal((await redeem(a)).status, 202);
  assert.equal((await friendsOf(owner)).codes[0].uses, 2);
  // Declined stays silent: redeeming again looks "pending", nothing reaches the owner, no use.
  assert.equal((await call(owner, 'POST', '/v1/friend/decline', { id: b.id })).data.declined, true);
  assert.equal((await redeem(b, {})).data.error, 'anfrage-gesendet');
  assert.equal((await redeem(b)).status, 202);
  mine = await friendsOf(owner);
  assert.deepEqual([mine.requests.map((row) => row.from.id), mine.codes[0].uses], [[a.id], 2]);
  // Third use, then it is used up – still listed with its counter until it expires.
  assert.equal((await redeem(c)).status, 202);
  const late = await redeem(d);
  assert.deepEqual([late.status, late.data.error], [404, 'code']);
  mine = await friendsOf(owner);
  assert.deepEqual(mine.codes.map((row) => [row.uses, row.max]), [[3, 3]]);
  // Open requests never block the next use: accept both, friends on both sides.
  assert.equal((await call(owner, 'POST', '/v1/friend/accept', { id: a.id })).status, 201);
  assert.equal((await call(owner, 'POST', '/v1/friend/accept', { id: c.id })).status, 201);
  assert.deepEqual((await friendsOf(owner)).friends.map((row) => row.id).sort(), [a.id, c.id].sort());
  assert.deepEqual((await friendsOf(a)).friends.map((row) => row.id), [owner.id]);
  // Expired: gone from the list (6 s here instead of 7 days).
  await wait(6200);
  assert.deepEqual((await friendsOf(owner)).codes, []);
});

test('2.8 codes for several people: ohne Nachfrage, already friends, at most 3 open, revoke one', async () => {
  const owner = client();
  const [e, f, g] = [client(), client(), client()];
  await Promise.all([owner, e, f, g].map(account));
  const auto = await call(owner, 'POST', '/v1/friend-code', { requests: true, uses: 5, auto: true });
  assert.deepEqual([auto.status, auto.data.requests, auto.data.auto, auto.data.max], [201, false, true, 5]);
  assert.equal((await call(e, 'POST', '/v1/friend/redeem', { code: auto.data.code, requests: true })).status, 201, 'ohne Nachfrage: sofort Freunde');
  assert.equal((await call(f, 'POST', '/v1/friend/redeem', { code: auto.data.code })).status, 201, '2.0.x-App: sofort Freunde');
  let mine = await friendsOf(owner);
  assert.deepEqual([mine.friends.length, mine.requests.length], [2, 0]);
  assert.deepEqual(mine.codes.map((row) => [row.uses, row.requests]), [[2, false]]);
  // Already a friend: answered as such, no use counted.
  assert.equal((await call(e, 'POST', '/v1/friend/redeem', { code: auto.data.code, requests: true })).data.already, true);
  assert.equal((await friendsOf(owner)).codes[0].uses, 2);
  // At most 3 open codes for several people; a fourth is refused with a message (nothing silently dropped).
  const second = await call(owner, 'POST', '/v1/friend-code', { requests: true, uses: 10 });
  const third = await call(owner, 'POST', '/v1/friend-code', { requests: true, uses: 30, days: 1 });
  assert.deepEqual([second.status, third.status, third.data.max], [201, 201, 30]);
  const fourth = await call(owner, 'POST', '/v1/friend-code', { requests: true, uses: 2 });
  assert.deepEqual([fourth.status, fourth.data.error], [409, 'zu-viele-codes']);
  assert.match(fourth.data.message, /zieh einen zurück/);
  assert.equal((await call(owner, 'POST', '/v1/friend-code', { requests: true })).status, 201, 'Codes für eine Person zählen dort nicht');
  // Take back one code: only that one goes.
  assert.equal((await call(owner, 'POST', '/v1/friend-code', { revoke: true, id: second.data.id })).data.revoked, 1);
  assert.equal((await call(g, 'POST', '/v1/friend/redeem', { code: second.data.code, requests: true })).status, 404);
  assert.equal((await call(g, 'POST', '/v1/friend/redeem', { code: third.data.code, requests: true })).status, 202);
  assert.equal((await call(owner, 'POST', '/v1/friend-code', { revoke: true, id: 'nicht-da' })).status, 400);
  assert.equal((await call(e, 'POST', '/v1/friend-code', { revoke: true, id: third.data.id })).data.revoked, 0, 'nur eigene Codes');
  assert.equal((await call(owner, 'POST', '/v1/friend-code', { requests: true, uses: 2 })).status, 201, 'danach passt wieder einer');
  mine = await friendsOf(owner);
  assert.equal(mine.codes.length, 4);
  assert.deepEqual(mine.requests.map((row) => row.from.id), [g.id]);
  // Revoke all (as 2.1 apps do) still works.
  assert.equal((await call(owner, 'POST', '/v1/friend-code', { revoke: true })).data.revoked, 4);
  // g still waits; a code "ohne Nachfrage" turns that open request into a friendship.
  const open = await call(owner, 'POST', '/v1/friend-code', { requests: true, uses: 3, auto: true });
  assert.equal((await call(g, 'POST', '/v1/friend/redeem', { code: open.data.code, requests: true })).status, 201);
  mine = await friendsOf(owner);
  assert.deepEqual([mine.friends.length, mine.requests.length, (await friendsOf(g)).sent.length], [3, 0, 0]);
});

test('2.8 limits: 10 one-person codes open, wrong codes are braked (correct ones never), the 429 says what and when', async () => {
  const owner = client();
  const guesser = client();
  const friend = client();
  await Promise.all([owner, guesser, friend].map(account));
  const singles = [];
  for (let i = 0; i < 11; i += 1) {
    const made = await call(owner, 'POST', '/v1/friend-code', { requests: true });
    assert.equal(made.status, 201, JSON.stringify(made.data));
    assert.equal(made.data.max, 1);
    singles.push(made.data.code);
  }
  assert.equal((await friendsOf(owner)).codes.length, 10, 'höchstens 10 offen');
  assert.equal((await call(friend, 'POST', '/v1/friend/redeem', { code: singles[0], requests: true })).status, 404, 'das elfte verdrängt das älteste');
  assert.equal((await call(friend, 'POST', '/v1/friend/redeem', { code: singles[1], requests: true })).status, 202);
  assert.equal((await friendsOf(owner)).codes.length, 9, 'ein Code für eine Person ist nach dem Einlösen weg');
  const wrong = () => proto.friendCodeFrom(crypto.randomBytes(12));
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await call(guesser, 'POST', '/v1/friend/redeem', { code: wrong(), requests: true })).status, 404);
  }
  const braked = await call(guesser, 'POST', '/v1/friend/redeem', { code: singles[2], requests: true });
  assert.equal(braked.status, 429);
  assert.deepEqual([braked.data.error, braked.data.what], ['zu-oft', 'redeemMiss']);
  assert.ok(Number(braked.headers.get('retry-after')) >= 1);
  assert.match(braked.data.message, /ungültige oder abgelaufene Codes – wieder möglich in \d+ (Minuten|Sekunden)\./);
  // Correct codes never count as misses: the friend (1 miss so far) redeems 12 more without a brake.
  for (let i = 0; i < 12; i += 1) {
    const other = client();
    await account(other);
    const theirs = await call(other, 'POST', '/v1/friend-code', { requests: true, uses: 2, auto: true });
    assert.equal((await call(friend, 'POST', '/v1/friend/redeem', { code: theirs.data.code, requests: true })).status, i < 3 ? 201 : 409, 'drei Freunde ist die Test-Grenze');
  }
});

test('2.1 online: opt-in, only friends, switched off looks offline, expires without requests', async () => {
  const a = client();
  const b = client();
  const stranger = client();
  await Promise.all([a, b, stranger].map(account));
  await befriend(a, b);
  assert.equal((await friendsOf(b)).friends[0].online, false, 'Standard: aus');
  assert.equal((await friendsOf(a)).me.showOnline, false);
  assert.equal((await call(a, 'POST', '/v1/presence', {})).data.error, 'presence');
  assert.equal((await call(a, 'POST', '/v1/presence', { show: true })).data.showOnline, true);
  assert.equal((await friendsOf(b)).friends[0].online, true);
  assert.equal((await friendsOf(a)).me.showOnline, true);
  assert.equal((await friendsOf(stranger)).friends.length, 0, 'nur Freunde');
  await wait(2400);
  assert.equal((await friendsOf(b)).friends[0].online, false, 'ohne Anfragen nach dem Fenster offline');
  await friendsOf(a); // the normal poll keeps it fresh
  assert.equal((await friendsOf(b)).friends[0].online, true);
  assert.equal((await call(a, 'POST', '/v1/presence', { show: false })).data.showOnline, false);
  assert.equal((await friendsOf(b)).friends[0].online, false, 'Schalter aus = offline');
  assert.equal((await friendsOf(a)).me.showOnline, false);
});

// S3: a live room socket over the hub (Hibernation API in workerd).
async function live(who) {
  const headers = signedHeaders(who, 'GET', '/v1/room/live', '');
  headers.upgrade = 'websocket';
  const response = await mf.dispatchFetch('http://social.test/v1/room/live', { headers });
  if (response.status !== 101) return { status: response.status, data: await response.json() };
  const ws = response.webSocket;
  const inbox = [];
  const socket = { status: 101, ws, inbox, closed: 0 };
  ws.accept();
  ws.addEventListener('message', (event) => {
    if (String(event.data).startsWith('{')) inbox.push(JSON.parse(event.data));
    else inbox.push({ t: String(event.data) });
  });
  ws.addEventListener('close', (event) => {
    socket.closed = event.code;
  });
  ws.addEventListener('error', () => {});
  socket.next = async (type) => {
    for (let i = 0; i < 100; i += 1) {
      const index = inbox.findIndex((message) => message.t === type);
      if (index >= 0) return inbox.splice(index, 1)[0];
      await wait(20);
    }
    throw new Error(`keine Nachricht ${type}: ${JSON.stringify(inbox)}`);
  };
  socket.send = (data) => ws.send(typeof data === 'string' ? data : JSON.stringify(data));
  return socket;
}

test('S3 rooms: code, live sockets, host steers, reactions, time, kick, host hand-over', async () => {
  const host = client();
  const guest = client();
  const third = client();
  const outsider = client();
  for (const who of [host, guest, third, outsider]) await account(who);
  // (A refused upgrade is checked in the app smoke; Miniflare's proxy resets that socket.)
  const plain = await call(outsider, 'GET', '/v1/room/live');
  assert.equal(plain.status, 426, 'ohne Upgrade');
  const made = await call(host, 'POST', '/v1/room', {});
  assert.equal(made.status, 201, JSON.stringify(made.data));
  assert.match(made.data.code, proto.ROOM_CODE_RE);
  assert.equal(made.data.room.host, host.id);
  assert.equal((await call(host, 'GET', '/v1/room/live')).status, 426, 'nur WebSocket');
  // 2.9: the host names the room – the name comes with every snapshot.
  assert.equal((await call(host, 'POST', '/v1/room/name', { name: '  Lena \t Wohnzimmer ' })).data.name, 'Lena Wohnzimmer');
  assert.equal((await call(guest, 'POST', '/v1/room/join', { code: 'R1-0000-0000-0000' })).status, 404);
  const joined = await call(guest, 'POST', '/v1/room/join', { code: made.data.code.toLowerCase().replace(/-/g, ' ') });
  assert.equal(joined.status, 201, JSON.stringify(joined.data));
  assert.equal(joined.data.room.members.length, 2);
  assert.equal(joined.data.room.name, 'Lena Wohnzimmer');
  assert.equal((await call(guest, 'POST', '/v1/room/name', { name: 'Meins' })).data.error, 'nur-host');

  const hs = await live(host);
  const gs = await live(guest);
  assert.equal(hs.status, 101);
  const hello = await gs.next('hello');
  assert.equal(hello.me, guest.id);
  assert.equal(hello.room.members.length, 2);
  assert.deepEqual((await hs.next('members')).members.map((m) => [m.host, m.online]), [[true, true], [false, true]]);
  // Only the host steers; the server stamps a sane time and cleans the ref.
  hs.send({ t: 'state', ref, pos: 42.5, at: Date.now(), playing: true, full: true });
  const state = await gs.next('state');
  assert.deepEqual(state.state.ref, ref);
  assert.equal(state.state.pos, 42.5);
  assert.equal(state.state.playing, true);
  gs.send({ t: 'state', ref, pos: 1, playing: false });
  assert.equal((await gs.next('error')).error, 'nur-host');
  hs.send({ t: 'state', ref: { src: 'local', title: 'C:/x.mp3' }, playing: true });
  assert.equal((await hs.next('error')).error, 'ref');
  gs.send({ t: 'react', emoji: '🔥' });
  const react = await hs.next('react');
  assert.equal(react.emoji, '🔥');
  assert.equal(react.from.id, guest.id);
  gs.send({ t: 'react', emoji: '💩' });
  assert.equal((await gs.next('error')).error, 'emoji');
  const sent = Date.now();
  gs.send({ t: 'time', c: sent });
  const time = await gs.next('time');
  assert.equal(time.c, sent);
  assert.ok(Math.abs(time.s - Date.now()) < 5000);
  gs.send('ping');
  assert.equal((await gs.next('pong')).t, 'pong');
  // The stored state comes with the snapshot (late joiners start there).
  assert.equal((await call(guest, 'GET', '/v1/room')).data.room.state.pos, 42.5);

  // 2.2 Jam: the host opens the shared queue, guests add/remove titles.
  hs.send({ t: 'jam', on: true });
  assert.equal((await gs.next('jam')).jam, true);
  gs.send({ t: 'add', ref });
  const queued = await gs.next('queue');
  assert.equal(queued.queue.length, 1);
  assert.equal(queued.queue[0].ref.title, ref.title);
  assert.equal(queued.queue[0].by.id, guest.id);
  gs.send({ t: 'add', ref });
  assert.equal((await gs.next('error')).error, 'doppelt');
  const rid = queued.queue[0].rid;
  gs.send({ t: 'unqueue', rid });
  assert.equal((await gs.next('queue')).queue.length, 0);
  gs.send({ t: 'queue-clear' });
  assert.equal((await gs.next('error')).error, 'nur-host');
  hs.send({ t: 'jam', on: false });
  assert.equal((await gs.next('jam')).jam, false);
  gs.send({ t: 'add', ref });
  assert.equal((await gs.next('error')).error, 'kein-jam');
  hs.send({ t: 'add', ref });
  const hostQueue = await hs.next('queue');
  assert.equal(hostQueue.queue.length, 1, 'Host darf auch ohne Jam');
  // The socket broadcast can arrive before the SQLite transaction is visible
  // to a normal HTTP read – poll instead of assuming instant consistency.
  const snapshot = await until(async () => {
    const room = (await call(guest, 'GET', '/v1/room')).data.room;
    return room && room.jam === false && room.queue.length === 1 ? room : null;
  });
  assert.equal(snapshot.jam, false);
  assert.equal(snapshot.queue.length, 1);
  hs.send({ t: 'queue-clear' });
  assert.equal((await hs.next('queue')).queue.length, 0);

  // Kick: socket closed, no way back in with the code.
  assert.equal((await call(third, 'POST', '/v1/room/join', { code: made.data.code })).status, 201);
  const ts = await live(third);
  await ts.next('hello');
  assert.equal((await call(guest, 'POST', '/v1/room/kick', { id: third.id })).data.error, 'nur-host');
  assert.equal((await call(host, 'POST', '/v1/room/kick', { id: third.id })).status, 200);
  assert.equal((await ts.next('closed')).reason, 'raus');
  assert.equal((await call(third, 'POST', '/v1/room/join', { code: made.data.code })).data.error, 'raus');
  assert.equal((await call(third, 'GET', '/v1/room')).data.room, null);

  // Host leaves → the oldest member takes over; the old host's socket is closed.
  assert.equal((await call(host, 'POST', '/v1/room/leave', {})).status, 200);
  assert.equal((await hs.next('closed')).reason, 'verlassen');
  let members = await gs.next('members');
  while (members.host !== guest.id) members = await gs.next('members');
  assert.equal(members.members.length, 1);
  assert.equal((await call(guest, 'GET', '/v1/room')).data.room.host, guest.id);
  // A new host may close the room for everyone; the code is dead afterwards.
  assert.equal((await call(host, 'POST', '/v1/room/join', { code: made.data.code })).status, 201);
  assert.equal((await call(guest, 'POST', '/v1/room/leave', { close: true })).data.closed, true);
  assert.equal((await gs.next('closed')).reason, 'host');
  assert.equal((await call(host, 'GET', '/v1/room')).data.room, null);
  assert.equal((await call(outsider, 'POST', '/v1/room/join', { code: made.data.code })).status, 404);
  for (const socket of [hs, gs, ts]) {
    try {
      socket.ws.close(1000, 'ende');
    } catch {
      /* already closed */
    }
  }
  await wait(300);
});

test('2.10 room invitations: only friends, one per room, join without code, decline, room closed', async () => {
  const host = client();
  const friend = client();
  const stranger = client();
  for (const who of [host, friend, stranger]) await account(who);
  await befriend(host, friend);
  const made = await call(host, 'POST', '/v1/room', {});
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const roomId = made.data.room.id;
  // 2.9: room name and an open Jam travel with the invitation.
  const hs = await live(host);
  await hs.next('hello');
  assert.equal((await call(host, 'POST', '/v1/room/name', { name: 'Wohnzimmer' })).data.name, 'Wohnzimmer');
  hs.send({ t: 'jam', on: true });
  assert.equal((await hs.next('jam')).jam, true);
  // Own account, unknown ids and non-friends are refused; so is an inviter outside a room.
  assert.equal((await call(host, 'POST', '/v1/room/invite', { id: host.id })).status, 400);
  assert.equal((await call(host, 'POST', '/v1/room/invite', { id: 'kaputt' })).status, 400);
  assert.equal((await call(host, 'POST', '/v1/room/invite', { id: stranger.id })).data.error, 'kein-freund');
  assert.equal((await call(stranger, 'POST', '/v1/room/invite', { id: host.id })).data.error, 'kein-raum');
  // 2.10: several friends at once – one call, one report per person (self,
  // unknown and foreign ids are skipped, never guessed).
  const batch = await call(host, 'POST', '/v1/room/invite', { ids: [friend.id, stranger.id, host.id, 'kaputt'] });
  assert.equal(batch.status, 200, JSON.stringify(batch.data));
  assert.equal(batch.data.sent, 1);
  assert.equal(batch.data.results.length, 2);
  assert.deepEqual(batch.data.results.map((row) => [row.ok, row.error || '']), [[true, ''], [false, 'kein-freund']]);
  const invite = await call(host, 'POST', '/v1/room/invite', { id: friend.id });
  assert.equal(invite.status, 200, JSON.stringify(invite.data));
  assert.ok(invite.data.expires > Date.now());
  // The invited friend sees it in the friends list – the room id is all it takes.
  let list = await call(friend, 'GET', '/v1/friends');
  assert.equal(list.data.invites.length, 1);
  assert.equal(list.data.invites[0].id, roomId);
  assert.equal(list.data.invites[0].from.id, host.id);
  assert.equal(list.data.invites[0].members, 1);
  assert.equal(list.data.invites[0].roomName, 'Wohnzimmer');
  assert.equal(list.data.invites[0].jam, true);
  // Inviting again refreshes the same invitation instead of piling up.
  assert.equal((await call(host, 'POST', '/v1/room/invite', { id: friend.id })).status, 200);
  list = await call(friend, 'GET', '/v1/friends');
  assert.equal(list.data.invites.length, 1);
  // Someone else cannot accept an invitation that is not theirs.
  assert.equal((await call(stranger, 'POST', '/v1/room/invite/accept', { id: roomId })).data.error, 'einladung');
  // Accept: member without any code, invitation gone.
  const joined = await call(friend, 'POST', '/v1/room/invite/accept', { id: roomId });
  assert.equal(joined.status, 201, JSON.stringify(joined.data));
  assert.equal(joined.data.room.members.length, 2);
  assert.equal((await call(friend, 'GET', '/v1/friends')).data.invites.length, 0);
  assert.equal((await call(friend, 'GET', '/v1/room')).data.room.id, roomId);
  // Decline: out of the room, invited again, declined – gone and no member.
  assert.equal((await call(friend, 'POST', '/v1/room/leave', {})).status, 200);
  assert.equal((await call(host, 'POST', '/v1/room/invite', { id: friend.id })).status, 200);
  assert.equal((await call(friend, 'GET', '/v1/friends')).data.invites.length, 1);
  assert.equal((await call(friend, 'POST', '/v1/room/invite/decline', { id: roomId })).data.ok, true);
  assert.equal((await call(friend, 'GET', '/v1/friends')).data.invites.length, 0);
  assert.equal((await call(friend, 'POST', '/v1/room/invite/accept', { id: roomId })).status, 404);
  assert.equal((await call(friend, 'GET', '/v1/room')).data.room, null);
  // Blocking ends the friendship, so the invitation no longer goes out.
  await call(friend, 'POST', '/v1/block', { id: host.id });
  assert.equal((await call(host, 'POST', '/v1/room/invite', { id: friend.id })).status, 404);
  assert.equal((await call(friend, 'GET', '/v1/friends')).data.invites.length, 0);
  await call(friend, 'POST', '/v1/block', { id: host.id, block: false });
  await befriend(host, friend);
  // A closed room takes its open invitations with it.
  assert.equal((await call(host, 'POST', '/v1/room/invite', { id: friend.id })).status, 200);
  assert.equal((await call(host, 'POST', '/v1/room/leave', { close: true })).data.closed, true);
  assert.equal((await call(friend, 'GET', '/v1/friends')).data.invites.length, 0);
  assert.equal((await call(friend, 'POST', '/v1/room/invite/accept', { id: roomId })).status, 404);
  hs.ws.close(1000, 'ende');
});
