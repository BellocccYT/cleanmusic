'use strict';

/**
 * Unit tests for the Android/web sync client (renderer/core/sync-client.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto, createHash } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');
const social = require('../lib/social-protocol');

const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'renderer', 'core', 'sync.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'renderer', 'core', 'sync-client.js'), 'utf8');

const sandbox = {
  window: {},
  module: { exports: {} },
  crypto: webcrypto,
  TextEncoder,
  TextDecoder,
  URLSearchParams,
  setTimeout,
  clearTimeout,
  console,
  globalThis: null,
};
sandbox.globalThis = sandbox;
vm.runInNewContext(core, sandbox, { filename: 'renderer/core/sync.js' });
vm.runInNewContext(client, sandbox, { filename: 'renderer/core/sync-client.js' });
const S = sandbox.window.CMSync;
const C = sandbox.window.CMSyncClient;
assert.ok(S, 'window.CMSync fehlt');
assert.ok(C, 'window.CMSyncClient fehlt');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const DEVICE = 'devClient1';
const KEY = S.b64encode(new Uint8Array(32).fill(7));
const AUTH = S.b64encode(new Uint8Array(32).fill(9));

function transportStub(state) {
  return async (url, init = {}) => {
    state.calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
    if (url.endsWith('/v1/status')) return { status: 200, data: { pow: 8, sync: true } };
    if (url.endsWith('/v1/sync/create')) {
      const body = init.body ? JSON.parse(init.body) : {};
      const digest = createHash('sha256').update(social.powInput(`sync:${body.recoveryAuth}`, body.pow.day, body.pow.counter)).digest();
      if (!body.pow || social.leadingZeroBits(digest) < 8) return { status: 400, data: { error: 'pow' } };
      state.created = true;
      return { status: 201, data: { token: 'tok-1', account: 'g1', session: { id: 's1' } } };
    }
    if (url.endsWith('/v1/sync/link')) return { status: 201, data: { expires: Date.now() + 600000 } };
    if (url.includes('/v1/sync/pull')) {
      if (!init.headers.authorization) return { status: 401, data: { error: 'sitzung' } };
      return { status: 200, data: { records: [], seq: 0, more: false } };
    }
    if (url.endsWith('/v1/sync/push')) {
      if (!init.headers.authorization) return { status: 401, data: { error: 'sitzung' } };
      return { status: 200, data: { accepted: [], rejected: [], seq: 0 } };
    }
    return { status: 404, data: { error: 'unbekannt' } };
  };
}

(async () => {
  await check('client without a store is unavailable and never calls out', async () => {
    const state = { calls: [] };
    const sync = C.createSyncClient({ transport: transportStub(state), store: C.memoryStore(), available: false });
    const status = await sync.status();
    assert.equal(status.available, false);
    const answer = await sync.request('pull', { data: {} });
    assert.equal(answer.ok, false);
    assert.equal(answer.error, 'unavailable');
    assert.equal(state.calls.length, 0);
  });

  await check('create solves the proof of work, keeps the token and hides it', async () => {
    const state = { calls: [] };
    const sync = C.createSyncClient({ transport: transportStub(state), store: C.memoryStore() });
    const answer = await sync.request('create', { data: { recoveryAuth: AUTH, recoveryWrapped: KEY, device: DEVICE } });
    assert.equal(answer.ok, true);
    assert.equal(answer.data.token, undefined, 'token never reaches the renderer');
    assert.equal(answer.data.account, 'g1');
    assert.equal(state.created, true, 'proof of work accepted');
    assert.equal(state.calls.filter((call) => call.url.endsWith('/v1/sync/create')).length, 1);
    const status = await sync.status();
    assert.equal(status.hasSession, true);
    assert.equal(status.enabled, true);
    assert.equal(status.account, 'g1');
    assert.equal(await sync.secrets(), null, 'no data key before adopt');
  });

  await check('adopt stores key and device, secrets and status follow', async () => {
    const state = { calls: [] };
    const sync = C.createSyncClient({ transport: transportStub(state), store: C.memoryStore() });
    await sync.request('create', { data: { recoveryAuth: AUTH, recoveryWrapped: KEY, device: DEVICE } });
    const adopted = await sync.adopt({ dataKey: KEY, device: DEVICE, account: 'g1' });
    assert.equal(adopted.ok, true);
    assert.equal(adopted.hasSession, true, 'token survives adopt');
    assert.equal(adopted.device, DEVICE);
    const secrets = await sync.secrets();
    assert.equal(secrets.dataKey, KEY);
    assert.equal(secrets.device, DEVICE);
    const bad = await sync.adopt({ dataKey: 'kurz', device: DEVICE });
    assert.equal(bad.ok, false);
    assert.equal(bad.error, 'form');
  });

  await check('requests carry the bearer token, query and body; unknown actions fail', async () => {
    const state = { calls: [] };
    const sync = C.createSyncClient({ transport: transportStub(state), store: C.memoryStore() });
    await sync.request('create', { data: { recoveryAuth: AUTH, recoveryWrapped: KEY, device: DEVICE } });
    await sync.adopt({ dataKey: KEY, device: DEVICE });
    const pulled = await sync.request('pull', { data: { since: 12, limit: 50 } });
    assert.equal(pulled.ok, true);
    const pull = state.calls[state.calls.length - 1];
    assert.equal(pull.method, 'GET');
    assert.match(pull.url, /\?since=12&limit=50$/);
    assert.match(pull.headers.authorization, /^Bearer tok-1$/);
    const pushed = await sync.request('push', { data: { records: [] } });
    assert.equal(pushed.ok, true);
    const push = state.calls[state.calls.length - 1];
    assert.equal(push.method, 'POST');
    assert.match(push.headers.authorization, /^Bearer tok-1$/);
    const bad = await sync.request('nope', {});
    assert.equal(bad.ok, false);
    assert.equal(bad.error, 'bad-action');
  });

  await check('a session request without token is refused locally', async () => {
    const state = { calls: [] };
    const sync = C.createSyncClient({ transport: transportStub(state), store: C.memoryStore() });
    const answer = await sync.request('sessions', {});
    assert.equal(answer.ok, false);
    assert.equal(answer.error, 'sitzung');
    assert.equal(state.calls.length, 0, 'no request without a token');
  });

  await check('disable keeps the session, forget clears everything', async () => {
    const state = { calls: [] };
    const store = C.memoryStore();
    const sync = C.createSyncClient({ transport: transportStub(state), store });
    await sync.request('create', { data: { recoveryAuth: AUTH, recoveryWrapped: KEY, device: DEVICE } });
    await sync.adopt({ dataKey: KEY, device: DEVICE });
    await sync.disable();
    let status = await sync.status();
    assert.equal(status.enabled, false);
    assert.equal(status.hasSession, true);
    await sync.forget();
    status = await sync.status();
    assert.equal(status.hasSession, false);
    assert.equal(status.enabled, false);
    assert.equal(await sync.secrets(), null);
  });

  await check('localStorage store round-trips and survives a reload', async () => {
    const rows = new Map();
    const storage = {
      getItem: (key) => (rows.has(key) ? rows.get(key) : null),
      setItem: (key, value) => rows.set(key, value),
      removeItem: (key) => rows.delete(key),
    };
    const state = { calls: [] };
    const sync = C.createSyncClient({ transport: transportStub(state), store: C.localStore(storage) });
    await sync.request('create', { data: { recoveryAuth: AUTH, recoveryWrapped: KEY, device: DEVICE } });
    const raw = rows.get(C.STORE_KEY);
    assert.ok(raw, 'row stored under the documented key');
    const row = JSON.parse(raw);
    assert.equal(row.token, 'tok-1', 'token is kept for the next start');
    assert.equal(row.device, '', 'device arrives with adopt');
    const again = C.createSyncClient({ transport: transportStub(state), store: C.localStore(storage) });
    const status = await again.status();
    assert.equal(status.hasSession, true, 'session survives a reload');
    assert.equal(status.account, 'g1');
    await again.forget();
    assert.equal(rows.has(C.STORE_KEY), false, 'forget removes the row');
  });

  await check('2.19: the account number stays on the device, resume goes on without a login', async () => {
    const state = { calls: [] };
    const store = C.memoryStore();
    const sync = C.createSyncClient({ transport: transportStub(state), store });
    await sync.request('create', { data: { recoveryAuth: AUTH, recoveryWrapped: KEY, device: DEVICE } });
    const number = '12345678901234567890';
    await sync.adopt({ dataKey: KEY, device: DEVICE, number });
    assert.equal((await sync.status()).hasNumber, true);
    assert.equal('number' in (await sync.status()), false, 'status only says that there is one');
    assert.equal((await sync.secrets()).number, number);
    assert.equal(JSON.stringify(state.calls).includes(number), false, 'never sent to the server');
    await sync.disable();
    assert.equal((await sync.status()).enabled, false);
    await sync.resume();
    assert.equal((await sync.status()).enabled, true);
    assert.equal((await sync.secrets()).number, number);
    await sync.forget();
    assert.equal((await sync.status()).hasNumber, false);
    await sync.resume();
    assert.equal((await sync.status()).enabled, false, 'nothing to resume after signing out');
  });

  console.log(`${checks} passed, 0 failed`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
