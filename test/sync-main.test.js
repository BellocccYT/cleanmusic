'use strict';

/**
 * Unit tests: which server the account talks to (sync-main.js). The address is
 * the social address from Einstellungen → Freunde; without one it is the
 * CleanMusic server. Nothing here opens a connection.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const os = require('node:os');
const { createSync } = require('../sync-main');
const proto = require('../lib/social-protocol');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

function serverFor(config, isSmoke = false) {
  const sync = createSync({
    app: { getPath: () => os.tmpdir() },
    ipcMain: { handle() {} },
    net: { fetch: () => Promise.reject(new Error('no network in this test')) },
    safeStorage: { isEncryptionAvailable: () => false },
    readConfig: () => config,
    isSmoke,
    getWindow: () => null,
  });
  return { sync, server: () => sync.status().server };
}

const live = proto.normalizeServer(proto.DEFAULT_SERVER);

check('without an own server the account uses the CleanMusic server', () => {
  assert.equal(serverFor({}).server(), live);
  assert.equal(serverFor({ social: {} }).server(), live);
  assert.equal(serverFor({ social: { server: 'http://example.com' } }).server(), live);
});

check('an own social server is used for the account, too', () => {
  assert.equal(serverFor({ social: { server: 'https://social.example.org' } }).server(), 'https://social.example.org');
  assert.equal(serverFor({ social: { server: 'http://127.0.0.1:4799' } }).server(), 'http://127.0.0.1:4799');
});

check('only the smoke test may redirect the requests', () => {
  const real = serverFor({});
  real.sync.setBase('http://127.0.0.1:1');
  assert.equal(real.server(), live);
  const smoke = serverFor({}, true);
  smoke.sync.setBase('http://127.0.0.1:1');
  assert.equal(smoke.server(), 'http://127.0.0.1:1');
});

console.log(`\n${checks} passed, 0 failed`);
