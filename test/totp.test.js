'use strict';

/**
 * Unit tests for lib/totp.js – Zwei-Faktor-Codes (RFC 6238) und Ersatz-Codes.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const T = require('../lib/totp');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

(async () => {
  const secret = T.base32(Buffer.from('12345678901234567890'));

  await check('RFC 6238: Vektoren (SHA-1, letzte 6 Ziffern)', async () => {
    assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    const vectors = [
      [59, '287082'],
      [1111111109, '081804'],
      [1111111111, '050471'],
      [1234567890, '005924'],
      [2000000000, '279037'],
      [20000000000, '353130'],
    ];
    for (const [seconds, code] of vectors) assert.equal(await T.codeAt(secret, T.step(seconds * 1000)), code, String(seconds));
  });

  await check('Base32 hin und zurück, Unsinn ist null', () => {
    for (let size = 1; size <= 21; size += 1) {
      const bytes = crypto.randomBytes(size);
      assert.deepEqual(Buffer.from(T.fromBase32(T.base32(bytes))), bytes);
    }
    assert.deepEqual(T.fromBase32('gezd gnbv'), T.fromBase32('GEZDGNBV'));
    assert.equal(T.fromBase32('018!'), null);
  });

  await check('ein Schritt Uhrabweichung ist ok, zwei nicht, nie zweimal', async () => {
    const now = 1234567890 * 1000;
    const rows = await T.validCodes(secret, now);
    assert.equal(rows.length, 3);
    const current = T.step(now);
    for (const shift of [-1, 0, 1]) {
      const code = await T.codeAt(secret, current + shift);
      assert.equal(T.match(rows, code, 0), current + shift);
      assert.equal(T.match(rows, code, current + shift), 0, 'schon benutzt');
    }
    assert.equal(T.match(rows, await T.codeAt(secret, current + 2), 0), 0);
    assert.equal(T.match(rows, await T.codeAt(secret, current - 2), 0), 0);
  });

  await check('Eingaben: App-Code, Ersatz-Code, Tippfehler, Unsinn', () => {
    assert.deepEqual(T.clean(' 005 924 '), { kind: 'app', code: '005924' });
    const code = T.backupFrom(crypto.randomBytes(T.BACKUP_CHARS));
    assert.equal(code.length, 10);
    assert.deepEqual(T.clean(T.formatBackup(code)), { kind: 'backup', code });
    assert.deepEqual(T.clean('oil23-4567u'), { kind: 'backup', code: '0112345 67V'.replace(' ', '') });
    ['', null, '12345', '1234567', 'abc', '!!!!!!'].forEach((value) => assert.equal(T.clean(value), null, String(value)));
    assert.equal(T.formatBackup('123456'), '');
  });

  console.log(`totp.test.js: ${checks} checks passed`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
