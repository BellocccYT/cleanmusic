'use strict';

/**
 * Unit tests for lib/sync-protocol.js – Geräte koppeln & Abgleich: Endpunkte,
 * Schlüssel-Formate, Datensätze, „neuester gewinnt“, Codes/Links, CORS.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('../lib/sync-protocol');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const key = () => crypto.randomBytes(32).toString('base64url');

check('nur gelistete Endpunkte, mit Zugangsart', () => {
  assert.deepEqual(S.endpoint('POST', '/v1/sync/create'), { method: 'POST', path: '/v1/sync/create', auth: 'public' });
  assert.equal(S.endpoint('GET', '/v1/sync/pull').auth, 'session');
  assert.equal(S.endpoint('POST', '/v1/sync/link').auth, 'session');
  assert.equal(S.endpoint('GET', '/v1/sync/create'), null);
  assert.equal(S.endpoint('POST', '/v1/sync/login'), null, 'kein Passwort-Login mehr');
  assert.equal(S.endpoint('POST', '/v1/sync/../admin/switch'), null);
  assert.ok(S.isSyncPath('/v1/sync/push'));
  assert.equal(S.isSyncPath('/v1/friends'), false);
  const publicOnes = S.ENDPOINTS.filter(([, , auth]) => auth === 'public').map(([, path]) => path);
  assert.deepEqual(publicOnes.sort(), ['/v1/sync/create', '/v1/sync/link/redeem', '/v1/sync/recover']);
});

check('Schlüssel-Formate: 32-Byte-Schlüssel, verpackter Schlüssel', () => {
  assert.ok(S.validKey(key()));
  assert.equal(S.validKey(key().slice(1)), false);
  assert.equal(S.validKey(`${key().slice(1)}+`), false, 'kein Standard-Base64');
  assert.ok(S.validWrapped(crypto.randomBytes(60).toString('base64url')));
  assert.equal(S.validWrapped(crypto.randomBytes(20).toString('base64url')), false);
  assert.equal(S.validWrapped(crypto.randomBytes(400).toString('base64url')), false);
});

check('Gerätenamen werden bereinigt und gekürzt', () => {
  assert.equal(S.cleanDevice('  Pixel​ 8  '), 'Pixel 8');
  assert.equal(S.cleanDevice(''), 'Gerät');
  assert.equal(Array.from(S.cleanDevice('x'.repeat(100))).length, S.LIMITS.deviceChars);
  assert.ok(S.validDeviceId('deviceA1'));
  assert.equal(S.validDeviceId('a b'), false);
});

check('Datensätze: Form, Zeit, Größe', () => {
  const now = Date.now();
  const good = { k: key(), at: now, dev: 'deviceA1', del: false, blob: crypto.randomBytes(40).toString('base64url') };
  const cleaned = S.cleanRecord(good, now);
  assert.equal(cleaned.size, good.blob.length);
  assert.equal(cleaned.error, undefined);
  assert.equal(S.cleanRecord(Object.assign({}, good, { k: 'x' }), now).error, 'schluessel');
  assert.equal(S.cleanRecord(Object.assign({}, good, { at: now + 60 * 60 * 1000 }), now).error, 'zukunft');
  assert.equal(S.cleanRecord(Object.assign({}, good, { at: 0 }), now).error, 'zeit');
  assert.equal(S.cleanRecord(Object.assign({}, good, { dev: '' }), now).error, 'geraet');
  assert.equal(S.cleanRecord(Object.assign({}, good, { del: 'ja' }), now).error, 'form');
  assert.equal(S.cleanRecord(Object.assign({}, good, { blob: 'kurz' }), now).error, 'inhalt');
  assert.equal(S.cleanRecord(Object.assign({}, good, { blob: 'a'.repeat(100) }), now, { recordChars: 50 }).error, 'zu-gross');
  assert.equal(S.cleanRecord(null, now).error, 'form');
});

check('neuester gewinnt, bei Gleichstand die Geräte-ID', () => {
  assert.ok(S.isNewer({ at: 2, dev: 'a' }, { at: 1, dev: 'z' }));
  assert.equal(S.isNewer({ at: 1, dev: 'z' }, { at: 2, dev: 'a' }), false);
  assert.ok(S.isNewer({ at: 5, dev: 'b' }, { at: 5, dev: 'a' }));
  assert.equal(S.isNewer({ at: 5, dev: 'a' }, { at: 5, dev: 'a' }), false, 'gleicher Stand ist nicht neuer');
  assert.ok(S.isNewer({ at: 1, dev: 'a' }, null));
});

check('Codes: 25 Zeichen, Tippfehler werden verziehen', () => {
  const code = S.codeFrom(crypto.randomBytes(16));
  assert.equal(code.length, 25);
  assert.match(S.formatCode(code), /^([0-9A-Z]{5}-){4}[0-9A-Z]{5}$/);
  assert.equal(S.parseCode(S.formatCode(code)), code);
  const sloppy = code.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l').replace(/(.{5})/g, '$1 ');
  assert.equal(S.parseCode(sloppy), code);
  assert.equal(S.parseCode(code.slice(1)), '');
  assert.equal(S.codeFrom(new Uint8Array(4)), '');
  // Gleiche Bytes → gleicher Code (deterministisch).
  const bytes = crypto.randomBytes(16);
  assert.equal(S.codeFrom(bytes), S.codeFrom(bytes));
});

check('Kopplungs-Links: Seite, Deep Link, Chat-Text und abgetippt', () => {
  const code = S.codeFrom(crypto.randomBytes(16));
  const url = S.linkUrl(code);
  assert.equal(url, `https://bellocccyt.github.io/cleanmusic/k/#K1-${code}`);
  assert.equal(S.deepLink(code), `cleanmusic://sync?c=K1-${code}`);
  assert.equal(S.linkFromText(url), code);
  assert.equal(S.linkFromText(S.deepLink(code)), code);
  assert.equal(S.linkFromText(`Hier: K1-${code.toLowerCase()} – bis gleich`), code);
  assert.equal(S.linkFromText(`  ${S.formatCode(code)}  `), code);
  assert.equal(S.linkFromText(`K1-${code}X`), '', 'zu lang ist kein Code');
  assert.equal(S.linkFromText('Hallo'), '');
  assert.equal(S.linkUrl('kaputt'), '');
});

check('CORS nur für die eigenen Seiten', () => {
  assert.equal(S.corsOrigin('https://bellocccyt.github.io'), 'https://bellocccyt.github.io');
  assert.equal(S.corsOrigin('http://localhost:4780'), 'http://localhost:4780');
  assert.equal(S.corsOrigin('https://bellocccyt.github.io.evil.example'), '');
  assert.equal(S.corsOrigin(''), '');
});

console.log(`\n${checks} passed, 0 failed`);
