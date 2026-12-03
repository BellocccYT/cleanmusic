'use strict';

/**
 * Unit tests for lib/social-protocol.js – endpoints, signed text, proof-of-work,
 * friend codes, song references and the server address.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const P = require('../lib/social-protocol');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('only listed endpoints are allowed', () => {
  assert.ok(P.isEndpoint('GET', '/v1/friends'));
  assert.ok(P.isEndpoint('DELETE', '/v1/account'));
  assert.equal(P.isEndpoint('GET', '/v1/account'), false);
  assert.equal(P.isEndpoint('POST', '/v1/admin/ban'), false);
  assert.equal(P.isEndpoint('POST', '/v1/friends/../admin'), false);
});

check('a Node ECDSA signature over the canonical text verifies (P-256, IEEE P1363)', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  const key = P.toBase64Url(raw);
  assert.ok(P.validPublicKey(key), key);
  const body = '{"name":"Rob"}';
  const hash = P.toBase64Url(crypto.createHash('sha256').update(body).digest());
  const text = P.canonical('post', '/v1/name', 1795500000000, 'abcdefghijklmnop', hash);
  assert.equal(text.split('\n')[0], 'CM-SOCIAL-1');
  assert.equal(text.split('\n')[1], 'POST');
  const sig = crypto.sign('sha256', Buffer.from(text), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  assert.ok(P.validSignature(P.toBase64Url(sig)));
  assert.ok(crypto.verify('sha256', Buffer.from(text), { key: publicKey, dsaEncoding: 'ieee-p1363' }, sig));
  assert.deepEqual(Buffer.from(P.fromBase64Url(P.toBase64Url(raw))), raw);
  assert.throws(() => P.fromBase64Url('a+b/'));
});

check('time window ±5 minutes and nonce format', () => {
  const now = 1795500000000;
  assert.ok(P.timeOk(now - 299000, now));
  assert.equal(P.timeOk(now - 301000, now), false);
  assert.equal(P.timeOk('1.5', now), false);
  assert.ok(P.validNonce('A'.repeat(22)));
  assert.equal(P.validNonce('kurz'), false);
});

check('proof-of-work: leading zero bits, day stamp', () => {
  assert.equal(P.leadingZeroBits(new Uint8Array([0, 0, 0x10, 0xff])), 19);
  assert.equal(P.leadingZeroBits(new Uint8Array([0x80])), 0);
  assert.equal(P.leadingZeroBits(new Uint8Array([0, 1])), 15);
  const now = Date.UTC(2026, 10, 25, 0, 30);
  assert.equal(P.powDay(now), '2026-11-25');
  assert.ok(P.powDayOk('2026-11-24', now));
  assert.equal(P.powDayOk('2026-11-23', now), false);
  let counter = 0;
  const input = (n) => crypto.createHash('sha256').update(P.powInput('ID', '2026-11-25', n)).digest();
  while (P.leadingZeroBits(input(counter)) < 8) counter += 1;
  assert.ok(P.leadingZeroBits(input(counter)) >= 8);
});

check('friend codes: format, parsing from links and chat, typo-tolerant', () => {
  const code = P.friendCodeFrom(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 31]));
  assert.equal(code, 'F1-0123-4567-89AZ');
  assert.match(code, P.FRIEND_CODE_RE);
  assert.equal(P.parseFriendCode(`hey, add me: ${P.friendLink(code)} !`), code);
  assert.equal(P.parseFriendCode('cleanmusic://friend?c=F1-0123-4567-89AZ'), code);
  assert.equal(P.parseFriendCode('f1 o123 4567 89az'), code);
  assert.equal(P.parseFriendCode('F1-0123-4567'), '');
  assert.equal(P.parseFriendCode('F1-0123-4567-89AZX'), '');
  assert.equal(P.friendLink(code), 'https://bellocccyt.github.io/cleanmusic/f/#F1-0123-4567-89AZ');
});

check('2.8: friend code options – one person by default, 2–30 people, 1 or 7 days, ohne Nachfrage', () => {
  assert.deepEqual(P.friendCodeOptions(undefined), { max: 1, days: 1, auto: false });
  assert.deepEqual(P.friendCodeOptions({ requests: true }), { max: 1, days: 1, auto: false });
  assert.deepEqual(P.friendCodeOptions({ uses: 20, days: 7 }), { max: 20, days: 7, auto: false });
  assert.deepEqual(P.friendCodeOptions({ uses: 99, days: 3, auto: true }), { max: 30, days: 1, auto: true });
  assert.deepEqual(P.friendCodeOptions({ uses: -5, days: 7 }), { max: 1, days: 1, auto: false }, '7 Tage nur für mehrere');
  assert.deepEqual(P.friendCodeOptions({ uses: '5', auto: 'ja' }), { max: 5, days: 1, auto: false });
  assert.equal(P.LIMITS.multiCodeUses, 30);
  assert.equal(P.LIMITS.multiCodeTtlMs, 7 * 24 * 3600 * 1000);
  assert.ok(P.LIMITS.openRequestsIn >= P.LIMITS.openMultiCodes * P.LIMITS.multiCodeUses, 'ein voller Satz Mehrfach-Codes passt in die Anfragen');
  assert.ok(P.CODE_ID_RE.test('abcdEFGH_-123456'));
  assert.equal(P.CODE_ID_RE.test('abc'), false);
});

check('song references: same rules as share links, no local files or radio', () => {
  assert.deepEqual(P.cleanRef({ src: 'deezer', id: '3135553', title: ' One  More Time ', artist: 'Daft Punk' }), {
    src: 'deezer', id: '3135553', title: 'One More Time', artist: 'Daft Punk',
  });
  assert.equal(P.cleanRef({ src: 'deezer', id: 'x1', title: 'T' }), null);
  assert.equal(P.cleanRef({ src: 'local', id: '', title: 'C:/Musik/a.mp3' }), null);
  assert.equal(P.cleanRef({ src: 'youtube', id: 'short', title: 'T' }), null);
  assert.equal(P.cleanRef({ src: 'search', id: 'egal', title: '' }), null);
  assert.equal(P.cleanRef({ src: 'search', id: 'egal', title: 'T\u202eX' }).id, '');
  assert.equal(P.cleanRef({ src: 'apple', id: '1', title: 'x'.repeat(200) }).title.length, 80);
  assert.equal(P.refKey({ src: 'search', id: '', title: ' Numb ', artist: 'Linkin Park' }), P.refKey({ src: 'search', id: '', title: 'numb', artist: 'linkin park' }));
  assert.notEqual(P.refKey({ src: 'deezer', id: '1', title: 'Numb' }), P.refKey({ src: 'apple', id: '1', title: 'Numb' }));
  assert.equal(P.refKey(null), '');
});

check('server address: https only, http just for local tests', () => {
  assert.equal(P.normalizeServer('https://cleanmusic-social.example.workers.dev/'), 'https://cleanmusic-social.example.workers.dev');
  assert.equal(P.normalizeServer('http://127.0.0.1:8787'), 'http://127.0.0.1:8787');
  assert.equal(P.normalizeServer('http://localhost:8787/'), 'http://localhost:8787');
  assert.equal(P.normalizeServer('http://example.com'), '');
  assert.equal(P.normalizeServer('http://127.0.0.1'), '');
  assert.equal(P.normalizeServer('https://user:pw@example.com'), '');
  assert.equal(P.normalizeServer('https://example.com/pfad'), '');
  assert.equal(P.normalizeServer('https://intranet'), '');
  assert.equal(P.normalizeServer('ftp://example.com'), '');
  assert.equal(P.normalizeServer(''), '');
});

check('S2: group codes, ISO weeks (same as CMGroup) and week cards', () => {
  const code = P.groupCodeFrom(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 31]));
  assert.equal(code, 'G1-0123-4567-89AZ');
  assert.equal(P.parseGroupCode(`Gruppe: ${P.friendLink(code)}`), code);
  assert.equal(P.parseFriendCode(code), '', 'Gruppencode ist kein Freundescode');
  assert.equal(P.parseGroupCode('F1-0123-4567-89AZ'), '');
  assert.equal(P.parseFriendCode('G1-0123-4567-89AZ F1-AAAA-BBBB-CCCC'), 'F1-AAAA-BBBB-CCCC');
  assert.equal(P.isoWeek(Date.UTC(2026, 10, 24)), '2026-W48');
  assert.equal(P.isoWeek(Date.UTC(2026, 10, 22)), '2026-W47');
  assert.equal(P.isoWeek(Date.UTC(2021, 0, 3)), '2020-W53');
  assert.equal(P.isoWeek(Date.UTC(2024, 11, 30)), '2025-W01');
  const now = Date.UTC(2026, 10, 25, 12);
  assert.ok(P.weekOk('2026-W48', now) && P.weekOk('2026-W47', now));
  assert.equal(P.weekOk('2026-W45', now), false);
  assert.deepEqual(P.cleanWeek({ week: '2026-W48', secs: 1e9, plays: -2, artists: ['A', '', ' B ', 'C', 'D'] }), {
    week: '2026-W48', secs: 604800, plays: 0, artists: ['A', 'B', 'C'],
  });
  assert.equal(P.cleanWeek({ week: '48' }), null);
  assert.ok(P.isEndpoint('GET', '/v1/groups') && P.isEndpoint('POST', '/v1/group/track/remove'));
});

check('S3: room codes, shared room state, clock offset, socket address', () => {
  const code = P.roomCodeFrom(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 31]));
  assert.equal(code, 'R1-0123-4567-89AZ');
  assert.equal(P.parseRoomCode(`Komm rein: ${P.friendLink(code)}`), code);
  assert.equal(P.parseRoomCode('r1 o123 4567 89az'), code, 'Tippfehler O/I/L');
  assert.equal(P.parseFriendCode(code), '');
  assert.equal(P.parseGroupCode(code), '');
  assert.equal(P.parseRoomCode('F1-0123-4567-89AZ G1-0123-4567-89AZ'), '');
  assert.equal(P.parseRoomCode('G1-AAAA-BBBB-CCCC R1-0123-4567-89AZ'), code);
  assert.ok(P.isEndpoint('POST', '/v1/room/join') && P.isEndpoint('GET', P.ROOM_LIVE));
  assert.ok(P.isEndpoint('POST', '/v1/room/name') && P.isEndpoint('POST', '/v1/room/invite'));
  assert.deepEqual(P.ROOM_MESSAGES, ['state', 'react', 'time', 'jam', 'add', 'unqueue', 'queue-clear']);
  assert.equal(P.LIMITS.roomQueue, 50);
  // 2.9: room names – one line, no control/bidi characters, at most 40 characters.
  assert.equal(P.cleanRoomName('  Lena \t Wohnzimmer  '), 'Lena Wohnzimmer');
  assert.equal(P.cleanRoomName('a\u0000b\u202ec'), 'a b c');
  assert.equal(P.cleanRoomName('x'.repeat(60)).length, 40);
  assert.equal(P.cleanRoomName(null), '');

  const now = 1795500000000;
  const ref = { src: 'deezer', id: '3135553', title: 'One More Time', artist: 'Daft Punk' };
  assert.deepEqual(P.cleanRoomState({ ref, pos: 12.34567, at: now - 300, playing: true, full: true, extra: 'x' }, now), {
    ref, pos: 12.346, at: now - 300, playing: true, full: true,
  });
  const far = P.cleanRoomState({ ref, pos: -5, at: now - 60000, playing: true }, now);
  assert.equal(far.at, now, 'fremde Uhrzeit → Serverzeit');
  assert.equal(far.pos, 0);
  assert.equal(far.full, false);
  assert.equal(P.cleanRoomState({ ref, pos: 1e9, playing: true }, now).pos, 86400);
  // Nothing shareable (local file, radio): ref null, never "playing".
  assert.deepEqual(P.cleanRoomState({ ref: null, pos: 4, playing: true }, now), { ref: null, pos: 4, at: now, playing: false, full: false });
  assert.equal(P.cleanRoomState({ ref: { src: 'local', title: 'C:/a.mp3' }, playing: true }, now), null);
  assert.equal(P.cleanRoomState('kaputt', now), null);

  // Shortest round trip wins: 40 ms there and back, server 5 s ahead.
  assert.deepEqual(P.skewFromSamples([
    { c: 1000, s: 6300, r: 1400 },
    { c: 2000, s: 7020, r: 2040 },
    { c: 3000, s: 'x', r: 3001 },
    { c: 4000, s: 9000, r: 3990 },
  ]), { skew: 5000, rtt: 40 });
  assert.equal(P.skewFromSamples([]), null);
  assert.equal(P.roomSocketUrl('https://cleanmusic-social.cleanmusic.workers.dev'), 'wss://cleanmusic-social.cleanmusic.workers.dev/v1/room/live');
  assert.equal(P.roomSocketUrl('http://127.0.0.1:8787'), 'ws://127.0.0.1:8787/v1/room/live');
  assert.equal(P.roomSocketUrl('http://evil.example'), '');
});

console.log(`\n${checks} passed, 0 failed`);
