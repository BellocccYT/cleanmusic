'use strict';

/**
 * Unit tests: the friends identity travels with the CleanMusic account
 * (social-main.js exportIdentity/importIdentity) – sealed, only for the same
 * server, never over an identity that is already there.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSocial } = require('../social-main');
const proto = require('../lib/social-protocol');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-identity-'));
let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

function device(name, registered) {
  const home = path.join(dir, name);
  fs.mkdirSync(home, { recursive: true });
  let config = {};
  if (registered) {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const jwk = publicKey.export({ format: 'jwk' });
    const pub = proto.toBase64Url(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]));
    const enc = Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64');
    fs.writeFileSync(path.join(home, 'social-key.json'), JSON.stringify({ v: 1, pub, enc, created: 1 }));
    config = { social: { registered: proto.normalizeServer(proto.DEFAULT_SERVER) } };
  }
  const social = createSocial({
    app: { getPath: () => home, getVersion: () => '0', on() {} },
    ipcMain: { handle() {}, on() {} },
    net: {},
    dialog: {},
    safeStorage: {
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => 'test',
      encryptString: (text) => Buffer.from(text),
      decryptString: (data) => data.toString(),
    },
    readConfig: () => config,
    writeConfig: (patch) => {
      config = Object.assign({}, config, patch);
    },
    isSmoke: false,
    getWindow: () => null,
  });
  return { social, home };
}

const dataKey = crypto.randomBytes(32).toString('base64url');
try {
  const old = device('old', true);
  const row = old.social.exportIdentity(dataKey);

  check('export: sealed, stable between syncs, no key in plain text', () => {
    assert.ok(row && proto.validPublicKey(row.pub));
    assert.deepEqual(old.social.exportIdentity(dataKey), row, 'no change on every sync');
    assert.equal(Buffer.from(row.sealed, 'base64url').includes(old.social.loadKey().privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(0, 40)), false);
  });

  check('import: a new device gets the same identity', () => {
    const fresh = device('fresh', false);
    assert.equal(fresh.social.exportIdentity(dataKey), null, 'nothing to export yet');
    assert.deepEqual(fresh.social.importIdentity(dataKey, row), { ok: true, imported: true });
    assert.equal(fresh.social.loadKey().id, old.social.loadKey().id);
    assert.equal(fresh.social.info().registered, true);
    assert.deepEqual(fresh.social.exportIdentity(dataKey), row);
    assert.equal(fresh.social.importIdentity(dataKey, row).ok, true, 'again is fine');
  });

  check('import: wrong key, changed data, other server and an existing identity are refused', () => {
    const other = device('other', false);
    assert.equal(other.social.importIdentity(crypto.randomBytes(32).toString('base64url'), row).ok, false);
    assert.equal(other.social.importIdentity(dataKey, Object.assign({}, row, { sealed: row.sealed.replace(/^../, 'AA') })).ok, false);
    assert.equal(other.social.importIdentity(dataKey, Object.assign({}, row, { server: 'https://example.org' })).error, 'server');
    assert.equal(other.social.importIdentity(dataKey, null).ok, false);
    assert.equal(fs.existsSync(path.join(other.home, 'social-key.json')), false);
    const own = device('own', true);
    const id = own.social.loadKey().id;
    assert.equal(own.social.importIdentity(dataKey, row).error, 'vorhanden');
    assert.equal(own.social.loadKey().id, id, 'the own identity stays');
  });
  console.log(`social-identity.test.js: ${checks} checks passed`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
