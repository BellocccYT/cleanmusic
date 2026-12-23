'use strict';

/**
 * Unit tests for the CleanMusic account: number, login input, listening time
 * of several devices (renderer/core/account.js, stats.js), keys behind the
 * number and packed records (renderer/core/sync.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const A = require('../renderer/core/account');
const STATS = require('../renderer/core/stats');
const SYNC = require('../renderer/core/sync');
const protocol = require('../lib/sync-protocol');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const random = (count) => new Uint8Array(crypto.randomBytes(count));
const track = (id, s, p = 1) => ({ [id]: { s, p, e: { id, title: id, artist: 'X' } } });
const month = (secs, hour, tracks, extra = {}) =>
  Object.assign(STATS.emptyMonth(), {
    secs,
    plays: Object.keys(tracks).length,
    hours: Array.from({ length: 24 }, (_, index) => (index === hour ? secs : 0)),
    tracks,
    sources: { Deezer: secs },
    ...extra,
  });

(async () => {
  await check('number: 20 digits, check digit, format and mask', () => {
    const seen = new Set();
    for (let index = 0; index < 300; index += 1) {
      const number = A.newNumber(random);
      assert.match(number, /^\d{20}$/);
      assert.equal(A.parseNumber(number), number);
      assert.equal(A.parseNumber(A.formatNumber(number)), number);
      seen.add(number);
    }
    assert.equal(seen.size, 300);
    const number = A.newNumber(random);
    assert.match(A.formatNumber(number), /^\d{4}( \d{4}){4}$/);
    assert.equal(A.maskNumber(number), `•••• •••• •••• •••• ${number.slice(-4)}`);
    assert.equal(A.maskNumber(''), '');
  });

  await check('number: digits are evenly spread, bytes above 249 are skipped', () => {
    const digits = new Array(10).fill(0);
    for (let index = 0; index < 2000; index += 1) {
      [...A.newNumber(random).slice(0, 19)].forEach((digit) => { digits[Number(digit)] += 1; });
    }
    digits.forEach((count) => assert.ok(count > 3400 && count < 4200, digits.join(',')));
    let calls = 0;
    const odd = A.newNumber((count) => new Uint8Array(count).fill((calls += 1) === 1 ? 255 : 7));
    assert.equal(odd.slice(0, 19), '7'.repeat(19));
  });

  await check('number: every single wrong digit is noticed', () => {
    const number = A.newNumber(random);
    for (let at = 0; at < 20; at += 1) {
      for (let add = 1; add < 10; add += 1) {
        const wrong = number.slice(0, at) + ((Number(number[at]) + add) % 10) + number.slice(at + 1);
        assert.equal(A.parseNumber(wrong), '', `Stelle ${at}`);
      }
    }
  });

  await check('login input: number, old code, link, typo, too short, nonsense', () => {
    const number = A.newNumber(random);
    assert.deepEqual(A.readLogin(` ${A.formatNumber(number)} `, SYNC), { kind: 'number', code: number });
    assert.deepEqual(A.readLogin(number.match(/.{4}/g).join('-'), SYNC), { kind: 'number', code: number });
    const typo = number.slice(0, 5) + ((Number(number[5]) + 1) % 10) + number.slice(6);
    assert.equal(A.readLogin(typo, SYNC).kind, 'typo');
    assert.equal(A.readLogin('1234 5678', SYNC).kind, 'short');
    const code = SYNC.codeFrom(random(16));
    assert.deepEqual(A.readLogin(SYNC.formatCode(code), SYNC), { kind: 'old', code });
    assert.deepEqual(A.readLogin(SYNC.linkUrl(code), SYNC), { kind: 'link', code });
    assert.deepEqual(A.readLogin(`hier: K1-${code}`, SYNC), { kind: 'link', code });
    ['', null, 'hallo', '12-ab'].forEach((value) => assert.equal(A.readLogin(value, SYNC).kind, 'unknown', String(value)));
  });

  await check('keys: the number is stretched, old codes keep their keys', async () => {
    const number = A.newNumber(random);
    const keys = await SYNC.recoveryKeys(number);
    const plain = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(number), Buffer.alloc(0), 'cm-rec-auth', 32));
    assert.notDeepEqual(Buffer.from(keys.auth), plain, 'nicht ohne PBKDF2');
    const base = crypto.pbkdf2Sync(number, 'cleanmusic-account-v1', 600000, 32, 'sha256');
    assert.deepEqual(Buffer.from(keys.auth), Buffer.from(crypto.hkdfSync('sha256', base, Buffer.alloc(0), 'cm-rec-auth', 32)));
    assert.ok(protocol.validKey(SYNC.b64encode(keys.auth)));
    const code = SYNC.codeFrom(random(16));
    const old = await SYNC.recoveryKeys(code);
    assert.deepEqual(Buffer.from(old.auth), Buffer.from(crypto.hkdfSync('sha256', Buffer.from(code), Buffer.alloc(0), 'cm-rec-auth', 32)));

    const dataKey = SYNC.newDataKey();
    const wrapped = await SYNC.wrapDataKey(number, 'recovery', dataKey);
    assert.ok(protocol.validWrapped(wrapped));
    assert.deepEqual(await SYNC.unwrapDataKey(number, 'recovery', wrapped), dataKey);
    assert.equal(await SYNC.unwrapDataKey(A.newNumber(random), 'recovery', wrapped), null);
  });

  await check('records: long playlists are packed instead of silently dropped', async () => {
    const dataKey = SYNC.newDataKey();
    const items = Array.from({ length: 2500 }, (_, index) => ({ id: `deezer:${index}`, kind: 'preview', title: `Titel ${index}`, artist: `Artist ${index % 90}`, artwork: `https://cdn-images.dzcdn.net/images/cover/${index}/250x250.jpg` }));
    const data = { name: 'Lang', items };
    assert.ok(JSON.stringify(data).length > 262144);
    const record = await SYNC.buildRecord({ type: 'playlist', id: 'p', at: 5, dev: 'deviceA1', data }, dataKey);
    assert.equal(record.error, undefined);
    assert.equal(protocol.cleanRecord(record, Date.now()).error, undefined);
    const back = await SYNC.openRecord(record, dataKey);
    assert.deepEqual(JSON.parse(JSON.stringify(back.data)), data);
    // Small ones stay readable for older versions: plain JSON inside.
    const small = await SYNC.buildRecord({ type: 'fav', id: 'a', at: 5, dev: 'deviceA1', data: { id: 'a' } }, dataKey);
    assert.equal(Buffer.from(await SYNC.open(dataKey, small.blob)).toString().startsWith('{'), true);
    const noise = crypto.randomBytes(400000).toString('base64');
    assert.equal((await SYNC.buildRecord({ type: 'fav', id: 'b', at: 5, dev: 'deviceA1', data: noise }, dataKey)).error, 'zu-gross');
  });

  await check('records of the listening time: one per month, readable again, old format too', () => {
    const stats = { months: { '2026-11': month(100, 8, track('a', 100)), '2026-12': month(50, 9, track('b', 50)), kaputt: {} }, weeks: { '2026-W52': { secs: 50, plays: 1, artists: {} } } };
    const rows = A.statsRecords(stats, 'deviceA1');
    assert.deepEqual(rows.map((row) => `${row.type}:${row.id}`), ['month:deviceA1:2026-11', 'month:deviceA1:2026-12', 'stats:deviceA1']);
    assert.ok(rows.every((row) => A.isOwnRecord(row.type, row.id, 'deviceA1')));
    assert.equal(A.isOwnRecord('month', 'deviceB2:2026-11', 'deviceA1'), false);
    assert.equal(A.isOwnRecord('fav', 'deviceA1', 'deviceA1'), false);
    const back = A.readStats(rows).deviceA1;
    assert.equal(back.months['2026-11'].secs, 100);
    assert.equal(back.weeks['2026-W52'].secs, 50);
    // A device that never got 2.19: everything in one record.
    assert.equal(A.readStats([{ type: 'stats', id: 'alt-geraet', data: stats }])['alt-geraet'].months['2026-12'].secs, 50);
    assert.deepEqual(A.readStats([{ type: 'stats', id: 'x', deleted: true, data: null }]), {});
  });

  await check('other devices: kept small, never the own one, newer month replaces older', () => {
    const many = {};
    for (let index = 0; index < 300; index += 1) Object.assign(many, track(`t${index}`, index + 1));
    const first = A.joinPeers({}, [
      { type: 'stats', id: 'deviceB2', data: { months: { '2026-11': month(5000, 8, many) } } },
      { type: 'month', id: 'deviceA1:2026-11', data: month(9, 1, track('own', 9)) },
    ], 'deviceA1', STATS);
    assert.equal(first.changed, true);
    assert.deepEqual(Object.keys(first.peers), ['deviceB2']);
    const kept = first.peers.deviceB2.months['2026-11'];
    assert.equal(Object.keys(kept.tracks).length, 60);
    assert.ok(kept.tracks.t299 && !kept.tracks.t0, 'die meistgehörten bleiben');
    assert.equal(kept.secs, 5000, 'Summe bleibt vollständig');
    const second = A.joinPeers(first.peers, [
      { type: 'month', id: 'deviceB2:2026-11', data: month(6000, 8, track('a', 6000)) },
      { type: 'stats', id: 'deviceB2', data: { months: {}, weeks: {} } },
    ], 'deviceA1', STATS);
    assert.equal(second.peers.deviceB2.months['2026-11'].secs, 6000);
    assert.equal(A.joinPeers(second.peers, [], 'deviceA1', STATS).changed, false);
    assert.deepEqual(A.joinPeers(second.peers, [], 'deviceB2', STATS).peers, {}, 'altes Gerät wurde wieder dieses');
  });

  await check('account months: devices are added up, a copy is not counted twice', () => {
    const pc = month(3600, 20, { ...track('a', 3000, 4), ...track('b', 600, 2) });
    const phone = month(900, 8, track('a', 900, 3));
    const both = STATS.accountMonths({ '2026-12': pc }, { phone: { months: { '2026-12': phone, '2026-11': phone } } });
    assert.equal(both['2026-12'].secs, 4500);
    assert.equal(both['2026-12'].tracks.a.p, 7);
    assert.equal(both['2026-12'].tracks.a.e.title, 'a');
    assert.equal(both['2026-11'].secs, 900);
    assert.equal(pc.secs, 3600, 'eigene Zahlen bleiben unangetastet');

    // New PC, backup of the old one imported, then signed in: old PC is a copy.
    const imported = STATS.mergeMax({}, { months: { '2026-12': pc } }).months['2026-12'];
    STATS.listen({ months: { '2026-12': imported }, weeks: {} }, { secs: 60, id: 'c', artist: 'C', entry: { id: 'c' }, source: 'Deezer', at: new Date(2026, 11, 24, 10) });
    assert.equal(STATS.covers(imported, pc), true);
    assert.equal(STATS.accountMonths({ '2026-12': imported }, { alt: { months: { '2026-12': STATS.slimMonth(pc) } } })['2026-12'].secs, 3660);
    assert.equal(STATS.covers(pc, phone), false);
    assert.equal(STATS.covers(pc, STATS.emptyMonth()), false);

    const own = { '2026-12': pc };
    assert.equal(STATS.accountMonths(own, {}), own, 'ohne andere Geräte keine Kopie');
    assert.equal(STATS.totalSeconds(STATS.accountMonths(null, { p: { months: { '2026-12': pc } } })), 3600);
  });

  await check('second factor: address for authenticator apps', () => {
    const url = new URL(A.totpUrl('GEZDGNBVGY3TQOJQ', '…1234'));
    assert.equal(url.protocol, 'otpauth:');
    assert.equal(url.searchParams.get('secret'), 'GEZDGNBVGY3TQOJQ');
    assert.equal(url.searchParams.get('issuer'), 'CleanMusic');
    assert.ok(decodeURIComponent(url.pathname).endsWith('CleanMusic:…1234'));
  });

  await check('device names: readable, random ids from older versions hidden', () => {
    assert.equal(A.deviceName({ platform: 'win32' }), 'Windows-PC');
    assert.equal(A.deviceName({ platform: 'web' }), 'Web-App');
    assert.equal(A.deviceName({ platform: 'android' }), 'Android');
    assert.equal(A.deviceName(null), 'CleanMusic');
    assert.equal(A.deviceLabel(SYNC.newDeviceId(), 'Gerät'), 'Gerät');
    assert.equal(A.deviceLabel('Windows-PC', 'Gerät'), 'Windows-PC');
  });

  console.log(`account.test.js: ${checks} checks passed`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
