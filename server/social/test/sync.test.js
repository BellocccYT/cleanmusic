/**
 * Geräte koppeln & Abgleich (docs/PLAN-SYNC.md): der echte Worker mit Hub +
 * SyncVault in Miniflare. Die Schlüssel leitet der Test wie die App ab (HKDF aus
 * dem Kopplungs- bzw. Notfall-Code); der Server sieht nur Prüfwerte und
 * verschlüsselte Datensätze. Run: npm test (in server/social).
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
const sp = require('../../../lib/sync-protocol.js');
const totp = require('../../../lib/totp.js');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN = 'b'.repeat(40);
const TOMBSTONE_TTL = 1500;
const LINK_TTL = 2500;

let mf;
let ipCounter = 0;

before(async () => {
  const outfile = path.join(root, '.test-dist', 'sync-worker.mjs');
  await build({
    entryPoints: [path.join(root, 'src', 'index.js')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    external: ['cloudflare:workers'],
    outfile,
    logLevel: 'error',
  });
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    scriptPath: outfile,
    compatibilityDate: '2026-11-01',
    durableObjects: {
      HUB: { className: 'SocialHub', useSQLite: true },
      VAULT: { className: 'SyncVault', useSQLite: true },
    },
    bindings: {
      LOCAL_DEV: 'true',
      POW_BITS: '8',
      ADMIN_TOKEN: ADMIN,
      TEST_LIMITS: JSON.stringify({
        syncAccountsPerIp: 4,
        syncRedeemPerIp: 5,
        syncRecoverPerIp: 8,
        syncLinkTtlMs: LINK_TTL,
        syncAccountRecords: 6,
        syncRecordChars: 2000,
        syncTombstoneTtlMs: TOMBSTONE_TTL,
        syncSessions: 3,
      }),
    },
  }));
  await mf.ready;
});

after(async () => {
  if (mf) await mf.dispose();
});

const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
const hkdf = (key, info) => Buffer.from(crypto.hkdfSync('sha256', key, Buffer.alloc(0), info, 32));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function aesWrap(key, data) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const out = Buffer.concat([cipher.update(data), cipher.final()]);
  return b64(Buffer.concat([iv, out, cipher.getAuthTag()]));
}

function aesUnwrap(key, text) {
  const raw = Buffer.from(text, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(raw.length - 16));
  return Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]);
}

/** Wie die App: aus einem Code (Kopplung „link“ bzw. Notfall „rec“) Prüfwert + Verpackungsschlüssel. */
function codeKeys(text, kind) {
  const canonical = kind === 'link' ? sp.linkFromText(text) : sp.parseCode(text);
  assert.ok(canonical, `Code lesbar: ${text}`);
  return { auth: b64(hkdf(Buffer.from(canonical), `cm-${kind}-auth`)), wrap: hkdf(Buffer.from(canonical), `cm-${kind}-wrap`) };
}

function pow(recoveryAuth, bits = 8) {
  const day = proto.powDay(Date.now());
  const id = `sync:${recoveryAuth}`;
  for (let counter = 0; ; counter += 1) {
    const digest = crypto.createHash('sha256').update(proto.powInput(id, day, counter)).digest();
    if (proto.leadingZeroBits(digest) >= bits) return { day, counter };
  }
}

function nextIp() {
  ipCounter += 1;
  return `203.0.${ipCounter}.9`;
}

async function call(method, pathname, data, options = {}) {
  const headers = { 'content-type': 'application/json', 'cf-connecting-ip': options.ip || '192.0.2.10' };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.origin) headers.origin = options.origin;
  const body = data === undefined ? undefined : JSON.stringify(data);
  const response = await mf.dispatchFetch(`http://social.test${pathname}`, { method, headers, body });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null, headers: response.headers };
}

/** Abgleich einschalten wie die App: Datenschlüssel + Notfall-Code entstehen auf dem Gerät. */
async function createGroup(options = {}) {
  const dataKey = crypto.randomBytes(32);
  const code = sp.codeFrom(crypto.randomBytes(16));
  const rec = codeKeys(code, 'rec');
  const result = await call(
    'POST',
    '/v1/sync/create',
    {
      recoveryAuth: options.recoveryAuth || rec.auth,
      recoveryWrapped: aesWrap(rec.wrap, dataKey),
      device: options.device || 'Windows-PC',
      pow: options.pow || pow(options.recoveryAuth || rec.auth),
    },
    { ip: options.ip || nextIp() }
  );
  return { result, dataKey, code, recoveryAuth: rec.auth, token: result.data && result.data.token };
}

/** „Gerät hinzufügen“ auf einem gekoppelten Gerät: liefert den Link für den QR-Code. */
async function showLink(owner) {
  const code = sp.codeFrom(crypto.randomBytes(16));
  const keys = codeKeys(code, 'link');
  const result = await call('POST', '/v1/sync/link', { linkAuth: keys.auth, wrapped: aesWrap(keys.wrap, owner.dataKey) }, { token: owner.token });
  return { result, code, url: sp.linkUrl(code) };
}

/** Neues Gerät scannt bzw. tippt den Code. */
async function redeem(text, options = {}) {
  const keys = codeKeys(text, 'link');
  const result = await call('POST', '/v1/sync/link/redeem', { linkAuth: keys.auth, device: options.device || 'Pixel 8' }, { ip: options.ip || nextIp() });
  const dataKey = result.status === 200 ? aesUnwrap(keys.wrap, result.data.wrapped) : null;
  return { result, dataKey, token: result.data && result.data.token };
}

async function pairDevice(owner, options = {}) {
  const link = await showLink(owner);
  assert.equal(link.result.status, 201, JSON.stringify(link.result.data));
  return redeem(link.url, options);
}

function recordKey(dataKey, type, id) {
  return b64(crypto.createHmac('sha256', dataKey).update(`${type}:${id}`).digest());
}

function record(dataKey, type, id, payload, options = {}) {
  return {
    k: recordKey(dataKey, type, id),
    at: options.at || Date.now(),
    dev: options.dev || 'deviceA1',
    del: Boolean(options.del),
    blob: aesWrap(dataKey, Buffer.from(JSON.stringify({ type, id, data: payload }))),
  };
}

test('status meldet den Abgleich, unbekannte Sync-Pfade sind 404', async () => {
  const status = await mf.dispatchFetch('http://social.test/v1/status');
  const info = await status.json();
  assert.equal(info.sync, true);
  assert.equal(info.totp, true);
  assert.equal((await call('POST', '/v1/sync/nope', {})).status, 404);
  assert.equal((await call('GET', '/v1/sync/create')).status, 404);
  assert.equal((await call('POST', '/v1/sync/login', {})).status, 404, 'kein Passwort-Login mehr');
});

test('einschalten: Rechenaufgabe, Schlüssel, doppelter Notfall-Code, Grenze je Netz', async () => {
  const wrongPow = await createGroup({ pow: { day: proto.powDay(Date.now()), counter: -1 } });
  assert.equal(wrongPow.result.status, 400);
  assert.equal(wrongPow.result.data.error, 'pow');
  const badKey = await call('POST', '/v1/sync/create', { recoveryAuth: 'kurz', recoveryWrapped: 'x', pow: {} }, { ip: nextIp() });
  assert.equal(badKey.status, 400);
  assert.equal(badKey.data.error, 'schluessel');

  const ip = nextIp();
  const ok = await createGroup({ ip });
  assert.equal(ok.result.status, 201, JSON.stringify(ok.result.data));
  assert.ok(sp.validKey(ok.token));
  assert.equal(ok.result.data.account.name, undefined, 'kein Name');

  const twice = await createGroup({ ip, recoveryAuth: ok.recoveryAuth });
  assert.equal(twice.result.status, 409);
  assert.equal(twice.result.data.error, 'code-vergeben');

  // syncAccountsPerIp: 4 → der fünfte Versuch aus demselben Netz wird gebremst.
  assert.equal((await createGroup({ ip })).result.status, 201);
  assert.equal((await createGroup({ ip })).result.status, 201);
  assert.equal((await createGroup({ ip })).result.status, 429);
});

test('koppeln per QR-Link: gleicher Datenschlüssel, Code nur einmal nutzbar', async () => {
  const pc = await createGroup({ device: 'Windows-PC' });
  const link = await showLink(pc);
  assert.equal(link.result.status, 201, JSON.stringify(link.result.data));
  assert.ok(link.result.data.expires > Date.now());
  assert.match(link.url, /^https:\/\/bellocccyt\.github\.io\/cleanmusic\/k\/#K1-[0-9A-Z]{25}$/);

  const before = await call('GET', '/v1/sync/sessions', undefined, { token: pc.token });
  assert.equal(before.data.links, 1, 'offene Kopplung sichtbar');

  const phone = await redeem(link.url, { device: 'Pixel 8' });
  assert.equal(phone.result.status, 200, JSON.stringify(phone.result.data));
  assert.ok(phone.dataKey.equals(pc.dataKey), 'beide Geräte haben denselben Datenschlüssel');
  assert.notEqual(phone.token, pc.token);

  const again = await redeem(link.url, { device: 'Fremdes Gerät' });
  assert.equal(again.result.status, 401);
  assert.equal(again.result.data.error, 'code');

  const list = await call('GET', '/v1/sync/sessions', undefined, { token: pc.token });
  assert.deepEqual(list.data.sessions.map((s) => s.device).sort(), ['Pixel 8', 'Windows-PC']);
  assert.equal(list.data.sessions.filter((s) => s.current).length, 1);
  assert.equal(list.data.links, 0, 'eingelöste Kopplung ist weg');

  // Abgetippt mit Bindestrichen und Kleinbuchstaben geht genauso.
  const typed = await showLink(pc);
  const tablet = await redeem(sp.formatCode(typed.code).toLowerCase(), { device: 'Tablet' });
  assert.equal(tablet.result.status, 200, JSON.stringify(tablet.result.data));
  assert.ok(tablet.dataKey.equals(pc.dataKey));
});

test('Kopplungen: laufen ab, höchstens drei offen, lassen sich zurückziehen', async () => {
  const pc = await createGroup();
  const old = await showLink(pc);
  await sleep(LINK_TTL + 300);
  const late = await redeem(old.url);
  assert.equal(late.result.status, 410);
  assert.equal(late.result.data.error, 'abgelaufen');
  assert.equal((await redeem(old.url)).result.status, 401, 'auch ein abgelaufener Code ist danach weg');

  const links = [];
  for (let index = 0; index < 4; index += 1) links.push(await showLink(pc));
  assert.ok(links.every((link) => link.result.status === 201));
  assert.equal((await redeem(links[0].url)).result.status, 401, 'die älteste von vier wird verdrängt');
  assert.equal((await redeem(links[3].url)).result.status, 200);

  const cancel = await call('POST', '/v1/sync/link/cancel', {}, { token: pc.token });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.data.removed, 2);
  assert.equal((await redeem(links[2].url)).result.status, 401);

  const bad = await call('POST', '/v1/sync/link', { linkAuth: 'x', wrapped: 'y' }, { token: pc.token });
  assert.equal(bad.status, 400);
  assert.equal((await call('POST', '/v1/sync/link', {}, {})).status, 401, 'nur gekoppelte Geräte erzeugen Codes');
});

test('falsche Codes werden je Netz gebremst', async () => {
  const ip = nextIp();
  const statuses = [];
  for (let index = 0; index < 6; index += 1) {
    statuses.push((await redeem(sp.codeFrom(crypto.randomBytes(16)), { ip })).result.status);
  }
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429]);
});

test('Geräte: höchstens N, einzeln trennen, abmelden', async () => {
  const pc = await createGroup({ device: 'Windows-PC' });
  const phone = await pairDevice(pc, { device: 'Pixel 8' });
  const list = await call('GET', '/v1/sync/sessions', undefined, { token: pc.token });
  const phoneId = list.data.sessions.find((s) => s.device === 'Pixel 8').id;
  const revoke = await call('POST', '/v1/sync/session/revoke', { id: phoneId }, { token: pc.token });
  assert.equal(revoke.status, 200);
  assert.equal(revoke.data.current, false);
  assert.equal((await call('GET', '/v1/sync/sessions', undefined, { token: phone.token })).status, 401);
  assert.equal((await call('POST', '/v1/sync/session/revoke', { id: phoneId }, { token: pc.token })).status, 404);

  // syncSessions: 3 → das vierte Gerät verdrängt das am längsten unbenutzte.
  const extra = [];
  for (let index = 0; index < 3; index += 1) extra.push(await pairDevice(pc, { device: `Browser ${index}` }));
  const after = await call('GET', '/v1/sync/sessions', undefined, { token: extra[2].token });
  assert.equal(after.data.sessions.length, 3);

  const out = await call('POST', '/v1/sync/logout', {}, { token: extra[2].token });
  assert.equal(out.status, 200);
  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: extra[2].token })).status, 401);
  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: 'x'.repeat(43) })).status, 401);
});

test('Abgleich: Push/Pull, neuester gewinnt, Grabsteine, seit-Nummer', async () => {
  const pc = await createGroup();
  const phone = await pairDevice(pc);
  const key = pc.dataKey;

  const first = await call(
    'POST',
    '/v1/sync/push',
    { records: [record(key, 'fav', 'a1', { title: 'One More Time' }), record(key, 'playlist', 'p1', { name: 'Chill' })] },
    { token: pc.token }
  );
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.accepted.length, 2);
  assert.equal(first.data.seq, 2);

  const pulled = await call('GET', '/v1/sync/pull?since=0', undefined, { token: phone.token });
  assert.equal(pulled.status, 200);
  assert.equal(pulled.data.records.length, 2);
  const plain = JSON.parse(aesUnwrap(phone.dataKey, pulled.data.records[0].blob).toString());
  assert.equal(plain.data.title, 'One More Time', 'zweites Gerät kann entschlüsseln');
  assert.equal(pulled.data.reset, false);

  // Älterer Stand eines anderen Geräts verliert, neuerer gewinnt.
  const older = await call('POST', '/v1/sync/push', { records: [record(key, 'playlist', 'p1', { name: 'Alt' }, { at: Date.now() - 60000, dev: 'deviceB2' })] }, { token: phone.token });
  assert.equal(older.data.rejected[0].reason, 'aelter');
  assert.equal(older.data.rejected[0].seq, 2);
  const newer = await call('POST', '/v1/sync/push', { records: [record(key, 'playlist', 'p1', { name: 'Chill & Fokus' }, { dev: 'deviceB2', at: Date.now() + 1000 })] }, { token: phone.token });
  assert.equal(newer.data.accepted.length, 1);

  // Löschen als Grabstein.
  const gone = await call('POST', '/v1/sync/push', { records: [record(key, 'fav', 'a1', null, { del: true, at: Date.now() + 2000 })] }, { token: pc.token });
  assert.equal(gone.data.accepted.length, 1);

  const since = await call('GET', `/v1/sync/pull?since=${first.data.seq}`, undefined, { token: phone.token });
  assert.equal(since.data.records.length, 2, 'nur Neues seit Nummer 2');
  assert.ok(since.data.records.some((r) => r.del === true));
  assert.equal(since.data.seq, 4);
  assert.equal(since.data.count, 2, 'Grabstein zählt mit, bis er abläuft');
});

test('Grenzen: Datensatz zu groß, Gruppe voll, Zukunft, Form, zu viele', async () => {
  const made = await createGroup();
  const key = made.dataKey;
  const huge = record(key, 'fav', 'big', { x: 'y'.repeat(4000) });
  const future = record(key, 'fav', 'future', {}, { at: Date.now() + 60 * 60 * 1000 });
  const broken = { k: 'kurz', at: Date.now(), dev: 'deviceA1', del: false, blob: 'x'.repeat(50) };
  const res = await call('POST', '/v1/sync/push', { records: [huge, future, broken] }, { token: made.token });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.rejected.map((r) => r.reason).sort(), ['schluessel', 'zu-gross', 'zukunft']);

  const many = Array.from({ length: 8 }, (_, index) => record(key, 'fav', `t${index}`, { n: index }));
  const full = await call('POST', '/v1/sync/push', { records: many }, { token: made.token });
  assert.equal(full.data.accepted.length, 6, 'syncAccountRecords: 6');
  assert.equal(full.data.rejected.filter((r) => r.reason === 'voll').length, 2);
  // Ein bestehender Datensatz darf trotzdem aktualisiert werden.
  const update = await call('POST', '/v1/sync/push', { records: [record(key, 'fav', 't0', { n: 'neu' }, { at: Date.now() + 5000 })] }, { token: made.token });
  assert.equal(update.data.accepted.length, 1);

  const tooMany = Array.from({ length: sp.LIMITS.pushRecords + 1 }, () => ({}));
  const refused = await call('POST', '/v1/sync/push', { records: tooMany }, { token: made.token });
  assert.equal(refused.status, 400);
  assert.equal(refused.data.error, 'zu-viele');
});

test('abgelaufene Grabsteine erzwingen einmal einen vollen Abgleich', async () => {
  const made = await createGroup();
  const key = made.dataKey;
  await call('POST', '/v1/sync/push', { records: [record(key, 'fav', 'keep', { ok: 1 })] }, { token: made.token });
  const old = Date.now() - TOMBSTONE_TTL - 500;
  const gone = await call('POST', '/v1/sync/push', { records: [record(key, 'fav', 'gone', null, { del: true, at: old })] }, { token: made.token });
  assert.equal(gone.data.accepted.length, 1);
  // Der nächste Abruf räumt den Grabstein weg; wer bei Nummer 1 stand, hat ihn verpasst.
  const pulled = await call('GET', '/v1/sync/pull?since=1', undefined, { token: made.token });
  assert.equal(pulled.data.reset, true);
  assert.equal(pulled.data.records.length, 1);
  assert.equal(pulled.data.count, 1);
  const fresh = await call('GET', `/v1/sync/pull?since=${pulled.data.seq}`, undefined, { token: made.token });
  assert.equal(fresh.data.reset, false);
  assert.equal(fresh.data.records.length, 0);
  // Eine Nummer, die es nie gab, gilt ebenfalls als „alles neu“.
  assert.equal((await call('GET', '/v1/sync/pull?since=999', undefined, { token: made.token })).data.reset, true);
});

test('Notfall-Code: falscher Code, Tippfehler verziehen, neuer Code ersetzt den alten', async () => {
  const pc = await createGroup();
  await call('POST', '/v1/sync/push', { records: [record(pc.dataKey, 'fav', 'x', { t: 1 })] }, { token: pc.token });

  const wrong = codeKeys(sp.codeFrom(crypto.randomBytes(16)), 'rec');
  const bad = await call('POST', '/v1/sync/recover', { recoveryAuth: wrong.auth }, { ip: nextIp() });
  assert.equal(bad.status, 401);
  assert.equal(bad.data.error, 'code');

  const typed = pc.code.toLowerCase().replace(/(.{5})/g, '$1 ').replace(/0/g, 'o');
  const rec = codeKeys(typed, 'rec');
  const back = await call('POST', '/v1/sync/recover', { recoveryAuth: rec.auth, device: 'Neues Handy' }, { ip: nextIp() });
  assert.equal(back.status, 200, JSON.stringify(back.data));
  assert.ok(aesUnwrap(rec.wrap, back.data.recoveryWrapped).equals(pc.dataKey));
  const pulled = await call('GET', '/v1/sync/pull?since=0', undefined, { token: back.data.token });
  assert.equal(pulled.data.records.length, 1, 'Daten sind wieder da');
  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: pc.token })).status, 200, 'alte Geräte bleiben gekoppelt');

  // Neuer Notfall-Code: der alte gilt nicht mehr.
  const nextCode = sp.codeFrom(crypto.randomBytes(16));
  const next = codeKeys(nextCode, 'rec');
  const rotated = await call('POST', '/v1/sync/recovery', { recoveryAuth: next.auth, recoveryWrapped: aesWrap(next.wrap, pc.dataKey) }, { token: pc.token });
  assert.equal(rotated.status, 200, JSON.stringify(rotated.data));
  assert.equal((await call('POST', '/v1/sync/recover', { recoveryAuth: rec.auth }, { ip: nextIp() })).status, 401);
  const fresh = await call('POST', '/v1/sync/recover', { recoveryAuth: next.auth }, { ip: nextIp() });
  assert.equal(fresh.status, 200);
  assert.ok(aesUnwrap(next.wrap, fresh.data.recoveryWrapped).equals(pc.dataKey));
});

/** Zwei-Faktor-Schutz einschalten wie die App: Geheimnis holen, mit einem Code bestätigen. */
async function enableTotp(owner, shift = -1) {
  const started = await call('POST', '/v1/sync/totp/start', {}, { token: owner.token });
  assert.equal(started.status, 201, JSON.stringify(started.data));
  const { secret } = started.data;
  const code = (at) => totp.codeAt(secret, totp.step(Date.now()) + at);
  const done = await call('POST', '/v1/sync/totp/confirm', { otp: await code(shift) }, { token: owner.token });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  return { secret, code, backup: done.data.backup };
}

test('2FA: ohne Code keine Anmeldung, Code gilt einmal, Ersatz-Codes', async () => {
  const pc = await createGroup();
  const rec = codeKeys(pc.code, 'rec');
  const login = (otp, ip) => call('POST', '/v1/sync/recover', { recoveryAuth: rec.auth, device: 'Neuer PC', otp }, { ip: ip || nextIp() });

  // Nur begonnen, nie bestätigt: noch kein Schutz, niemand sperrt sich aus.
  await call('POST', '/v1/sync/totp/start', {}, { token: pc.token });
  assert.equal((await login()).status, 200);
  const badSetup = await call('POST', '/v1/sync/totp/confirm', { otp: '000000' }, { token: pc.token });
  assert.equal(badSetup.data.error, 'zweifaktor-falsch');

  const factor = await enableTotp(pc);
  assert.equal(factor.backup.length, 8);
  assert.ok(factor.backup.every((code) => /^[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(code)));
  const info = await call('GET', '/v1/sync/sessions', undefined, { token: pc.token });
  assert.equal(info.data.account.totp, true);
  assert.equal(info.data.account.backupCodes, 8);
  assert.equal(JSON.stringify(info.data).includes(factor.secret), false, 'das Geheimnis kommt nie zurück');
  assert.equal((await call('POST', '/v1/sync/totp/start', {}, { token: pc.token })).status, 409, 'kein stilles Überschreiben');

  const without = await login();
  assert.equal(without.status, 401);
  assert.equal(without.data.error, 'zweifaktor');
  assert.equal(without.data.recoveryWrapped, undefined, 'ohne Code auch kein verpackter Schlüssel');
  assert.equal((await login('123')).data.error, 'zweifaktor');

  const current = await factor.code(0);
  const ok = await login(current);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.ok(aesUnwrap(rec.wrap, ok.data.recoveryWrapped).equals(pc.dataKey));
  assert.equal((await login(current)).data.error, 'zweifaktor-falsch', 'derselbe Code gilt kein zweites Mal');

  const backup = await login(factor.backup[0].toLowerCase());
  assert.equal(backup.status, 200, JSON.stringify(backup.data));
  assert.equal(backup.data.account.backupCodes, 7);
  assert.equal((await login(factor.backup[0])).data.error, 'zweifaktor-falsch', 'Ersatz-Codes gelten einmal');

  // Koppeln per QR von einem angemeldeten Gerät braucht keinen Code.
  assert.equal((await pairDevice({ dataKey: pc.dataKey, token: backup.data.token })).result.status, 200);
});

test('2FA: Raten wird gebremst – auch der richtige Code hilft dann nicht', async () => {
  const pc = await createGroup();
  const factor = await enableTotp(pc);
  const rec = codeKeys(pc.code, 'rec');
  const right = await factor.code(0);
  const wrong = right === '111111' ? '222222' : '111111';
  const answers = [];
  // Jeder Versuch aus einem anderen Netz: die Bremse gilt je Konto.
  for (let index = 0; index < 6; index += 1) {
    answers.push((await call('POST', '/v1/sync/recover', { recoveryAuth: rec.auth, otp: wrong }, { ip: nextIp() })).data.error);
  }
  assert.deepEqual(answers, [...Array(5).fill('zweifaktor-falsch'), 'zweifaktor-gesperrt']);
  const locked = await call('POST', '/v1/sync/recover', { recoveryAuth: rec.auth, otp: right }, { ip: nextIp() });
  assert.equal(locked.status, 429);
  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: pc.token })).status, 200, 'angemeldete Geräte laufen weiter');
});

test('2FA: Kontonummer tauschen und Abschalten nur mit Code', async () => {
  const pc = await createGroup();
  const factor = await enableTotp(pc);
  const next = codeKeys(sp.codeFrom(crypto.randomBytes(16)), 'rec');
  const rotate = (otp) =>
    call('POST', '/v1/sync/recovery', { recoveryAuth: next.auth, recoveryWrapped: aesWrap(next.wrap, pc.dataKey), otp }, { token: pc.token });
  assert.equal((await rotate()).data.error, 'zweifaktor');
  assert.equal((await rotate(await factor.code(0))).status, 200);

  assert.equal((await call('POST', '/v1/sync/totp/off', {}, { token: pc.token })).data.error, 'zweifaktor');
  assert.equal((await call('POST', '/v1/sync/totp/off', { otp: factor.backup[3] }, { token: pc.token })).status, 200);
  assert.equal((await call('GET', '/v1/sync/sessions', undefined, { token: pc.token })).data.account.totp, false);
  assert.equal((await call('POST', '/v1/sync/recover', { recoveryAuth: next.auth }, { ip: nextIp() })).status, 200);
  assert.equal((await call('POST', '/v1/sync/totp/start', {}, {})).status, 401, 'nur mit Sitzung');
});

test('Abgleich löschen: nur mit Bestätigung, danach ist alles weg', async () => {
  const pc = await createGroup();
  const phone = await pairDevice(pc);
  await call('POST', '/v1/sync/push', { records: [record(pc.dataKey, 'fav', 'x', { t: 1 })] }, { token: pc.token });
  const pending = await showLink(pc);

  const unconfirmed = await call('POST', '/v1/sync/delete', {}, { token: pc.token });
  assert.equal(unconfirmed.status, 400);
  assert.equal(unconfirmed.data.error, 'bestaetigen');
  const ok = await call('POST', '/v1/sync/delete', { confirm: 'loeschen' }, { token: pc.token });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.deleted, true);

  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: pc.token })).status, 401);
  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: phone.token })).status, 401);
  assert.equal((await redeem(pending.url)).result.status, 401, 'offene Kopplung ist mit weg');
  const rec = codeKeys(pc.code, 'rec');
  assert.equal((await call('POST', '/v1/sync/recover', { recoveryAuth: rec.auth }, { ip: nextIp() })).status, 401);
});

test('CORS nur für die eigenen Web-Seiten', async () => {
  const pre = await mf.dispatchFetch('http://social.test/v1/sync/link/redeem', {
    method: 'OPTIONS',
    headers: { origin: 'https://bellocccyt.github.io', 'access-control-request-method': 'POST' },
  });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://bellocccyt.github.io');
  const evil = await mf.dispatchFetch('http://social.test/v1/sync/link/redeem', {
    method: 'OPTIONS',
    headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
  });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get('access-control-allow-origin'), null);

  const body = { linkAuth: b64(crypto.randomBytes(32)) };
  const allowed = await call('POST', '/v1/sync/link/redeem', body, { origin: 'http://localhost:4780', ip: nextIp() });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:4780');
  const other = await call('POST', '/v1/sync/link/redeem', body, { origin: 'https://evil.example', ip: nextIp() });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  // Social-Endpunkte bekommen nie CORS-Köpfe.
  const social = await mf.dispatchFetch('http://social.test/v1/status', { headers: { origin: 'https://bellocccyt.github.io' } });
  assert.equal(social.headers.get('access-control-allow-origin'), null);
});

test('Not-Aus nur für den Abgleich', async () => {
  const made = await createGroup();
  const off = await mf.dispatchFetch('http://social.test/v1/admin/switch', {
    method: 'POST',
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ sync: false }),
  });
  assert.equal((await off.json()).sync, false);
  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: made.token })).status, 503);
  assert.equal((await showLink(made)).result.status, 503);
  const on = await mf.dispatchFetch('http://social.test/v1/admin/switch', {
    method: 'POST',
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ sync: true }),
  });
  assert.equal((await on.json()).sync, true);
  assert.equal((await call('GET', '/v1/sync/pull', undefined, { token: made.token })).status, 200);
});
