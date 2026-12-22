'use strict';

/**
 * Unit tests for the sync core (renderer/core/sync.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto, createHash } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');

const root = path.join(__dirname, '..');
const file = path.join(root, 'renderer', 'core', 'sync.js');
const protocol = require('../lib/sync-protocol');
const social = require('../lib/social-protocol');
const sandbox = {
  window: {},
  module: { exports: {} },
  crypto: webcrypto,
  TextEncoder,
  TextDecoder,
  globalThis: null,
};
sandbox.globalThis = sandbox;
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const S = sandbox.window.CMSync;
assert.ok(S, 'window.CMSync fehlt');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const json = (value) => JSON.stringify(value);
const codeFor = (fill) => protocol.codeFrom(new Uint8Array(16).fill(fill));

(async () => {
  await check('base64url round-trips and rejects junk', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    assert.equal(json(Array.from(S.b64decode(S.b64encode(bytes)))), json(Array.from(bytes)));
    assert.equal(S.b64encode(new Uint8Array(0)), '');
    assert.equal(S.b64decode(''), null);
    assert.equal(S.b64decode('ab$c'), null);
    assert.equal(S.b64decode('YQ==').length, 1, 'padding is tolerated');
  });

  await check('HKDF: deterministic, different info, 43-char auth hash', async () => {
    const code = codeFor(7);
    const one = await S.hkdf(code, 'cm-link-auth');
    const two = await S.hkdf(code, 'cm-link-auth');
    const other = await S.hkdf(code, 'cm-link-wrap');
    assert.equal(one.length, 32);
    assert.equal(json(Array.from(one)), json(Array.from(two)));
    assert.notEqual(json(Array.from(one)), json(Array.from(other)));
    const link = await S.linkKeys(code);
    const recovery = await S.recoveryKeys(code);
    assert.notEqual(json(Array.from(link.auth)), json(Array.from(recovery.auth)));
    const hash = await S.authHash(link.auth);
    assert.equal(hash.length, 43);
    assert.equal(protocol.validKey(hash), true);
    assert.equal(protocol.validKey(await S.authHash(recovery.auth)), true);
  });

  await check('AES-GCM round-trip, wrong key and tampering fail', async () => {
    const key = S.newDataKey();
    const other = S.newDataKey();
    assert.equal(key.length, 32);
    const sealed = await S.seal(key, new TextEncoder().encode('Hallo CleanMusic'));
    const opened = await S.open(key, sealed);
    assert.equal(new TextDecoder().decode(opened), 'Hallo CleanMusic');
    assert.equal(await S.open(other, sealed), null);
    const tampered = `${sealed.slice(0, -2)}${sealed.slice(-2) === 'AA' ? 'BB' : 'AA'}`;
    assert.equal(await S.open(key, tampered), null);
    assert.equal(await S.open(key, 'nicht-base64!'), null);
  });

  await check('data key wraps with link and recovery codes, wrong code fails', async () => {
    const dataKey = S.newDataKey();
    const linkCode = codeFor(1);
    const recCode = codeFor(2);
    const wrapped = await S.wrapDataKey(linkCode, 'link', dataKey);
    assert.equal(protocol.validWrapped(wrapped), true);
    const unwrapped = await S.unwrapDataKey(linkCode, 'link', wrapped);
    assert.equal(json(Array.from(unwrapped)), json(Array.from(dataKey)));
    assert.equal(await S.unwrapDataKey(codeFor(9), 'link', wrapped), null, 'wrong code');
    assert.equal(await S.unwrapDataKey(linkCode, 'recovery', wrapped), null, 'wrong kind');
    const recWrapped = await S.wrapDataKey(recCode, 'recovery', dataKey);
    assert.equal(json(Array.from(await S.unwrapDataKey(recCode, 'recovery', recWrapped))), json(Array.from(dataKey)));
  });

  await check('device ids are random and valid', () => {
    const a = S.newDeviceId();
    const b = S.newDeviceId();
    assert.equal(protocol.validDeviceId(a), true);
    assert.notEqual(a, b);
  });

  await check('records: key, blob, round-trip, tombstone, size limit', async () => {
    const dataKey = S.newDataKey();
    const record = await S.buildRecord(
      { type: 'fav', id: 'deezer:1', at: 1700000000000, dev: 'devA1', data: { id: 'deezer:1', title: 'Song' } },
      dataKey
    );
    assert.equal(protocol.validKey(record.k), true);
    assert.equal(record.del, false);
    assert.equal(protocol.validB64(record.blob, 38, 349526), true);
    assert.equal(protocol.cleanRecord(record, 1700000000000).error, undefined, 'protocol accepts it');
    const opened = await S.openRecord(record, dataKey);
    assert.equal(json(opened), json({ type: 'fav', id: 'deezer:1', data: { id: 'deezer:1', title: 'Song' }, at: 1700000000000, dev: 'devA1', deleted: false }));
    assert.equal(await S.openRecord(record, S.newDataKey()), null, 'wrong data key');

    const tomb = await S.buildRecord({ type: 'fav', id: 'deezer:1', at: 1700000001000, dev: 'devA1', deleted: true }, dataKey);
    const openedTomb = await S.openRecord(tomb, dataKey);
    assert.equal(openedTomb.deleted, true);
    assert.equal(openedTomb.data, null);

    const huge = await S.buildRecord(
      { type: 'stats', id: 'devA1', at: 1700000000000, dev: 'devA1', data: { text: 'x'.repeat(300000) } },
      dataKey
    );
    assert.equal(huge.error, 'zu-gross');
    assert.equal((await S.buildRecord({ type: '', id: 'x', at: 1, dev: 'devA1' }, dataKey)).error, 'form');
    assert.equal((await S.buildRecord({ type: 'fav', id: 'x', at: 1, dev: 'ab' }, dataKey)).error, 'form');
  });

  await check('parity with lib/sync-protocol (isNewer, limits)', () => {
    const pairs = [
      [{ at: 2, dev: 'a' }, { at: 1, dev: 'z' }],
      [{ at: 1, dev: 'b' }, { at: 1, dev: 'a' }],
      [{ at: 1, dev: 'a' }, { at: 1, dev: 'b' }],
      [{ at: 5, dev: 'a' }, { at: 5, dev: 'a' }],
      [{ at: 1, dev: 'a' }, null],
    ];
    pairs.forEach(([a, b]) => assert.equal(S.isNewer(a, b), protocol.isNewer(a, b), json([a, b])));
    assert.equal(S.LIMITS.recordChars, protocol.LIMITS.recordChars);
    assert.equal(S.LIMITS.tombstoneTtlMs, protocol.LIMITS.tombstoneTtlMs);
  });

  await check('diff finds changed and deleted keys', async () => {
    const one = await S.hashItem({ a: 1 });
    const two = await S.hashItem({ a: 2 });
    assert.notEqual(one, two);
    const result = S.diff({ 'fav:1': one, 'fav:2': one }, { 'fav:1': one, 'fav:2': two, 'fav:3': one });
    assert.equal(json(result.changed.sort()), json(['fav:2', 'fav:3']));
    assert.equal(json(result.deleted), json([]));
    const gone = S.diff({ 'fav:1': one, 'fav:2': one }, { 'fav:1': one });
    assert.equal(json(gone.deleted), json(['fav:2']));
    assert.equal(S.diff(null, null).changed.length, 0);
  });

  await check('merge both directions: newest wins, device id breaks ties', () => {
    const local = [
      { type: 'fav', id: 'a', at: 100, dev: 'devA' },
      { type: 'fav', id: 'b', at: 200, dev: 'devA' },
      { type: 'fav', id: 'c', at: 100, dev: 'devZ' },
    ];
    const remote = [
      { type: 'fav', id: 'a', at: 200, dev: 'devB' },
      { type: 'fav', id: 'b', at: 100, dev: 'devB' },
      { type: 'fav', id: 'c', at: 100, dev: 'devA' },
      { type: 'fav', id: 'd', at: 50, dev: 'devB' },
    ];
    const merged = S.mergeList(local, remote);
    assert.equal(json(merged.apply.map((item) => item.id)), json(['a', 'd']));
    assert.equal(json(merged.upload.map((item) => item.id)), json(['b', 'c']));
    assert.equal(merged.equal, 0, 'c: same time, local device id wins');
    assert.equal(merged.merged.length, 4);

    const reverse = S.mergeList(remote, local);
    assert.equal(json(reverse.apply.map((item) => item.id)), json(['b', 'c']));
    assert.equal(json(reverse.upload.map((item) => item.id)), json(['a', 'd']));
  });

  await check('tombstones win when newer, expire after 90 days', () => {
    const tomb = S.tombstone('fav', 'x', 300, 'devA');
    const local = [{ type: 'fav', id: 'x', at: 200, dev: 'devB', data: { title: 'Song' } }];
    const merged = S.mergeList(local, [tomb]);
    assert.equal(merged.apply.length, 1);
    assert.equal(merged.apply[0].deleted, true);
    assert.equal(S.isExpired(tomb, 300 + 91 * 24 * 60 * 60 * 1000), true);
    assert.equal(S.isExpired(tomb, 300 + 10 * 24 * 60 * 60 * 1000), false);
    assert.equal(S.pruneTombstones([tomb], 300 + 91 * 24 * 60 * 60 * 1000).length, 0);
    assert.equal(S.pruneTombstones([{ type: 'fav', id: 'y', at: 1, dev: 'd', deleted: false }], 1).length, 1);
  });

  await check('stats are summed across devices, weeks merged', () => {
    const one = {
      months: {
        '2026-12': { secs: 60, plays: 1, hours: [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], tracks: { t1: { s: 30, p: 1 } }, artists: { a1: { s: 30, p: 1 } }, sources: { deezer: 30 } },
      },
      weeks: { '2026-W49': { secs: 60, plays: 1, artists: { a1: 60 } } },
    };
    const two = {
      months: {
        '2026-12': { secs: 120, plays: 2, hours: [5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], tracks: { t1: { s: 60, p: 2 }, t2: { s: 60, p: 1 } }, artists: { a2: { s: 60, p: 1 } }, sources: { deezer: 60, apple: 60 } },
      },
      weeks: { '2026-W49': { secs: 120, plays: 2, artists: { a1: 30, a2: 90 } } },
    };
    const sum = S.sumStats([one, two]);
    const month = sum.months['2026-12'];
    assert.equal(month.secs, 180);
    assert.equal(month.plays, 3);
    assert.equal(month.hours[0], 15);
    assert.equal(month.hours[1], 5);
    assert.equal(month.tracks.t1.s, 90);
    assert.equal(month.tracks.t2.p, 1);
    assert.equal(month.sources.deezer, 90);
    assert.equal(month.sources.apple, 60);
    assert.equal(sum.weeks['2026-W49'].secs, 180);
    assert.equal(sum.weeks['2026-W49'].artists.a1, 90);
    assert.equal(sum.weeks['2026-W49'].artists.a2, 90);
    assert.equal(json(S.sumStats(null)), json({ months: {}, weeks: {} }));
  });

  await check('stats cap at 600 titles per month', () => {
    const tracks = {};
    for (let index = 0; index < 700; index += 1) tracks[`t${index}`] = { s: index, p: 1 };
    const sum = S.sumStats([{ months: { '2026-12': { secs: 1, plays: 1, tracks } } }]);
    assert.equal(Object.keys(sum.months['2026-12'].tracks).length, 600);
    assert.equal(sum.months['2026-12'].tracks.t0, undefined, 'smallest dropped');
    assert.equal(sum.months['2026-12'].tracks.t699.s, 699, 'biggest kept');
  });

  await check('codes match lib/sync-protocol (create, parse, format, links)', () => {
    const bytes = new Uint8Array(16);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = (index * 37 + 11) % 256;
    const code = S.codeFrom(bytes);
    assert.equal(code, protocol.codeFrom(bytes));
    assert.equal(code.length, 25);
    assert.equal(S.parseCode(protocol.formatCode(code).toLowerCase()), code);
    assert.equal(S.formatCode(code), protocol.formatCode(code));
    assert.equal(S.linkUrl(code), protocol.linkUrl(code));
    assert.equal(S.deepLink(code), protocol.deepLink(code));
    assert.equal(S.linkFromText(`Schau: ${protocol.linkUrl(code)} danke`), code);
    assert.equal(S.linkFromText('K1-<script>'), '');
    assert.equal(S.codeFrom(new Uint8Array(8)), '');
    assert.equal(S.validKey(S.b64encode(S.newDataKey())), true);
    assert.equal(S.validKey('kurz'), false);
    assert.equal(S.validDeviceId(S.newDeviceId()), true);
    assert.equal(S.validDeviceId('ab'), false);
  });

  await check('changedAt: a device without memory never overrules the server with defaults', () => {
    const now = 1000;
    assert.equal(S.changedAt({ known: true, onServer: true, at: 5, now }), now, 'normal change');
    assert.equal(S.changedAt({ known: false, onServer: false, at: 5, now }), now, 'really new');
    assert.equal(S.changedAt({ known: false, onServer: true, at: 0, now }), 0, 'fresh settings lose');
    assert.equal(S.changedAt({ known: false, onServer: true, at: 700, now }), 700, 'own date decides');
    assert.equal(S.changedAt({ known: false, onServer: true, at: 5000, now }), now, 'never in the future');
    assert.equal(S.changedAt({ known: false, onServer: true, own: true, at: 0, now }), now, 'own counters were joined before');
  });

  await check('network contract (Android/web): endpoints, server and PoW match lib', async () => {
    assert.equal(S.SERVER, social.DEFAULT_SERVER);
    assert.equal(
      S.ENDPOINTS.map(([method, pathName, access]) => `${method} ${pathName} ${access}`).join('|'),
      protocol.ENDPOINTS.map(([method, pathName, access]) => `${method} ${pathName} ${access}`).join('|')
    );
    assert.equal(S.LIMITS.pushBodyChars, protocol.LIMITS.pushBodyChars);
    assert.equal(S.endpoint('GET', '/v1/sync/pull').auth, 'session');
    assert.equal(S.endpoint('POST', '/v1/sync/create').auth, 'public');
    assert.equal(S.endpoint('GET', '/nope'), null);
    assert.equal(S.actionEndpoint('push').path, '/v1/sync/push');
    assert.equal(S.actionEndpoint('pull').method, 'GET');
    assert.equal(S.actionEndpoint('nope'), null);
    assert.equal(S.powInput('sync:x', '2026-12-06', 42), social.powInput('sync:x', '2026-12-06', 42));
    assert.equal(S.leadingZeroBits(new Uint8Array([0, 0, 0x0f])), 20);
    assert.equal(S.leadingZeroBits(new Uint8Array([0x80])), 0);
    const pow = await S.solvePow('sync:test', 8);
    const digest = createHash('sha256').update(social.powInput('sync:test', pow.day, pow.counter)).digest();
    assert.ok(social.leadingZeroBits(digest) >= 8, 'found counter passes the lib check');
    assert.equal(S.powDayOk(pow.day, Date.now()), true);
    assert.equal(S.powDayOk('1999-01-01'), false);
    // The fast SHA-256 (proof of work) must agree with node:crypto.
    for (const text of ['', 'Sync', 'x'.repeat(55), 'y'.repeat(64), 'CM-POW-1|sync:a|2026-12-06|123456']) {
      assert.equal(Buffer.from(S.sha256Bytes(text)).toString('hex'), createHash('sha256').update(text, 'utf8').digest('hex'));
    }
  });

  console.log(`${checks} passed, 0 failed`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
