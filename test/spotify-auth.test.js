'use strict';

/**
 * Unit tests for the Spotify PKCE/token helpers and the main-process module
 * (Phase 1). No network, no real Spotify account, no tokens are stored.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const auth = require('../lib/spotify-auth');
const { createSpotify } = require('../spotify-main');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

async function checkAsync(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

(async () => {
  check('client IDs and ports are validated', () => {
    assert.equal(auth.validClientId('0123456789abcdef0123456789abcdef'), true);
    assert.equal(auth.validClientId('short'), false);
    assert.equal(auth.validClientId('has space 0123456789abcdef'), false);
    assert.equal(auth.validPort(4793), true);
    assert.equal(auth.validPort(80), false);
    assert.equal(auth.validPort(70000), false);
    assert.equal(auth.redirectUri(4793), 'http://127.0.0.1:4793/callback');
    assert.equal(auth.redirectUri('bad'), 'http://127.0.0.1:4793/callback');
  });

  check('PKCE verifier and S256 challenge follow RFC 7636', () => {
    const pkce = auth.createPkce();
    assert.ok(pkce.verifier.length >= 43 && pkce.verifier.length <= 128);
    assert.match(pkce.verifier, /^[A-Za-z0-9_-]+$/);
    const expected = base64url(crypto.createHash('sha256').update(pkce.verifier).digest());
    assert.equal(pkce.challenge, expected);
    assert.notEqual(auth.createState(), auth.createState());
  });

  check('authorize URL carries PKCE, state and the minimal scopes', () => {
    const url = new URL(
      auth.authorizeUrl({
        clientId: '0123456789abcdef0123456789abcdef',
        redirect: 'http://127.0.0.1:4793/callback',
        state: 'state123',
        challenge: 'challenge123',
      })
    );
    assert.equal(url.origin + url.pathname, 'https://accounts.spotify.com/authorize');
    assert.equal(url.searchParams.get('client_id'), '0123456789abcdef0123456789abcdef');
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('redirect_uri'), 'http://127.0.0.1:4793/callback');
    assert.equal(url.searchParams.get('state'), 'state123');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(url.searchParams.get('code_challenge'), 'challenge123');
    assert.equal(
      url.searchParams.get('scope'),
      'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state'
    );
    assert.equal(url.searchParams.has('client_secret'), false);
  });

  check('callback parser accepts code/error and rejects other paths or missing state', () => {
    const ok = auth.parseCallback('/callback?code=abc&state=xyz');
    assert.deepEqual(ok, { code: 'abc', state: 'xyz', error: '', errorDescription: '' });
    const denied = auth.parseCallback('/callback?error=access_denied&state=xyz&error_description=No');
    assert.equal(denied.error, 'access_denied');
    assert.equal(denied.errorDescription, 'No');
    assert.equal(auth.parseCallback('/other?code=abc&state=xyz'), null);
    assert.equal(auth.parseCallback('/callback?code=abc'), null);
    assert.equal(auth.sameState('abc', 'abc'), true);
    assert.equal(auth.sameState('abc', 'abd'), false);
    assert.equal(auth.sameState('abc', ''), false);
  });

  check('token bodies use form encoding without a client secret', () => {
    const codeBody = new URLSearchParams(
      auth.tokenRequestBody({
        grantType: 'authorization_code',
        code: 'abc',
        redirect: 'http://127.0.0.1:4793/callback',
        clientId: '0123456789abcdef0123456789abcdef',
        verifier: 'verifier123',
      })
    );
    assert.equal(codeBody.get('grant_type'), 'authorization_code');
    assert.equal(codeBody.get('code'), 'abc');
    assert.equal(codeBody.get('redirect_uri'), 'http://127.0.0.1:4793/callback');
    assert.equal(codeBody.get('code_verifier'), 'verifier123');
    assert.equal(codeBody.get('client_id'), '0123456789abcdef0123456789abcdef');
    assert.equal(codeBody.has('client_secret'), false);

    const refreshBody = new URLSearchParams(
      auth.tokenRequestBody({
        grantType: 'refresh_token',
        refreshToken: 'refresh123',
        clientId: '0123456789abcdef0123456789abcdef',
      })
    );
    assert.equal(refreshBody.get('grant_type'), 'refresh_token');
    assert.equal(refreshBody.get('refresh_token'), 'refresh123');
    assert.equal(refreshBody.get('client_id'), '0123456789abcdef0123456789abcdef');
    assert.equal(refreshBody.has('code_verifier'), false);
  });

  check('token responses are normalized and expiry is tracked', () => {
    const now = 1000000;
    const first = auth.normalizeTokenResponse(
      200,
      { access_token: 'access1', refresh_token: 'refresh1', expires_in: 3600, scope: 'streaming' },
      { now }
    );
    assert.equal(first.ok, true);
    assert.equal(first.tokens.access, 'access1');
    assert.equal(first.tokens.refresh, 'refresh1');
    assert.equal(first.tokens.expiresAt, now + 3600 * 1000);
    assert.equal(auth.accessExpired(first.tokens.expiresAt, now), false);
    assert.equal(auth.accessExpired(first.tokens.expiresAt, now + 3600 * 1000 - 1000), true);

    const refreshed = auth.normalizeTokenResponse(
      200,
      { access_token: 'access2', expires_in: 3600 },
      { now, previousRefresh: 'refresh1' }
    );
    assert.equal(refreshed.tokens.refresh, 'refresh1');

    const rotated = auth.normalizeTokenResponse(
      200,
      { access_token: 'access3', refresh_token: 'refresh2', expires_in: 3600 },
      { now, previousRefresh: 'refresh1' }
    );
    assert.equal(rotated.tokens.refresh, 'refresh2');

    const invalidGrant = auth.normalizeTokenResponse(400, { error: 'invalid_grant' }, { now });
    assert.deepEqual(invalidGrant, { ok: false, error: 'invalid_grant' });
    assert.equal(auth.normalizeTokenResponse(200, { access_token: 'x' }, { now }).ok, false);
  });

  await checkAsync('without safeStorage Spotify stays unavailable and login is refused', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-spotify-test-'));
    const handlers = {};
    let config = {};
    const spotify = createSpotify({
      app: { getPath: () => dir, getVersion: () => '2.17.1' },
      ipcMain: { handle: (name, fn) => (handlers[name] = fn) },
      safeStorage: { isEncryptionAvailable: () => false },
      net: {},
      shell: { openExternal: async () => true },
      clipboard: { writeText: () => {} },
      readConfig: () => config,
      writeConfig: (patch) => (config = { ...config, ...patch }),
      isSmoke: true,
      getMainWindow: () => null,
      getSpotifyWindow: () => null,
      getInfo: () => ({ version: '2.17.1', widevine: { found: false, version: '' } }),
    });
    const status = spotify.status();
    assert.equal(status.available, false);
    assert.equal(status.loggedIn, false);
    assert.equal(status.redirectUri, 'http://127.0.0.1:4793/callback');
    const login = await spotify.login({});
    assert.equal(login.ok, false);
    assert.equal(login.error, 'insecure');
    assert.equal(fs.existsSync(path.join(dir, 'spotify.json')), false);
    fs.rmSync(dir, { recursive: true, force: true });
    void handlers;
  });

  await checkAsync('logout deletes spotify.json and clears the in-memory tokens', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-spotify-test-'));
    const tokenFile = path.join(dir, 'spotify.json');
    fs.writeFileSync(tokenFile, JSON.stringify({ v: 1, enc: 'ZmFrZQ==' }), 'utf8');
    const handlers = {};
    let config = { spotifyClientId: '0123456789abcdef0123456789abcdef' };
    const spotify = createSpotify({
      app: { getPath: () => dir, getVersion: () => '2.17.1' },
      ipcMain: { handle: (name, fn) => (handlers[name] = fn) },
      safeStorage: {
        isEncryptionAvailable: () => true,
        encryptString: (value) => Buffer.from(`enc:${value}`),
        decryptString: (buffer) => buffer.toString('utf8').replace(/^enc:/, ''),
      },
      net: {},
      shell: { openExternal: async () => true },
      clipboard: { writeText: () => {} },
      readConfig: () => config,
      writeConfig: (patch) => (config = { ...config, ...patch }),
      isSmoke: true,
      getMainWindow: () => null,
      getSpotifyWindow: () => null,
      getInfo: () => ({ version: '2.17.1', widevine: { found: false, version: '' } }),
    });
    const status = spotify.status();
    assert.equal(status.available, true);
    const loggedOut = spotify.logout();
    assert.equal(loggedOut.loggedIn, false);
    assert.equal(fs.existsSync(tokenFile), false);
    fs.rmSync(dir, { recursive: true, force: true });
    void handlers;
  });

  await checkAsync('full PKCE loopback login exchanges the code and stores tokens encrypted', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-spotify-test-'));
    const port = await freePort();
    let config = { spotifyClientId: '0123456789abcdef0123456789abcdef' };
    const tokenCalls = [];
    const spotify = createSpotify({
      app: { getPath: () => dir, getVersion: () => '2.17.1' },
      ipcMain: { handle: () => {} },
      safeStorage: {
        isEncryptionAvailable: () => true,
        encryptString: (value) => Buffer.from(`enc:${value}`),
        decryptString: (buffer) => buffer.toString('utf8').replace(/^enc:/, ''),
      },
      fetch: async (url, options) => {
        tokenCalls.push({ url: String(url), method: options.method, body: String(options.body || '') });
        return {
          status: 200,
          ok: true,
          json: async () => ({
            access_token: 'access-token-123',
            refresh_token: 'refresh-token-456',
            expires_in: 3600,
            scope: 'streaming',
          }),
        };
      },
      shell: {
        openExternal: async (url) => {
          const parsed = new URL(url);
          assert.equal(parsed.origin + parsed.pathname, 'https://accounts.spotify.com/authorize');
          assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
          assert.equal(parsed.searchParams.has('client_secret'), false);
          const redirect = parsed.searchParams.get('redirect_uri');
          const state = parsed.searchParams.get('state');
          assert.equal(redirect, `http://127.0.0.1:${port}/callback`);
          await new Promise((resolve, reject) => {
            http
              .get(`${redirect}?code=code-abc&state=${encodeURIComponent(state)}`, (res) => {
                res.resume();
                res.on('end', resolve);
              })
              .on('error', reject);
          });
          return true;
        },
      },
      clipboard: { writeText: () => {} },
      readConfig: () => config,
      writeConfig: (patch) => (config = { ...config, ...patch }),
      isSmoke: true,
      getMainWindow: () => null,
      getSpotifyWindow: () => null,
      getInfo: () => ({ version: '2.17.1', widevine: { found: false, version: '' } }),
    });
    const result = await spotify.login({ port });
    assert.equal(result.ok, true);
    assert.equal(tokenCalls.length, 1);
    assert.equal(tokenCalls[0].url, 'https://accounts.spotify.com/api/token');
    assert.equal(tokenCalls[0].method, 'POST');
    const body = new URLSearchParams(tokenCalls[0].body);
    assert.equal(body.get('grant_type'), 'authorization_code');
    assert.equal(body.get('code'), 'code-abc');
    assert.equal(body.get('redirect_uri'), `http://127.0.0.1:${port}/callback`);
    assert.equal(body.get('client_id'), '0123456789abcdef0123456789abcdef');
    assert.ok(body.get('code_verifier'));
    assert.equal(body.has('client_secret'), false);
    assert.equal(spotify.status().loggedIn, true);
    const raw = fs.readFileSync(path.join(dir, 'spotify.json'), 'utf8');
    assert.equal(raw.includes('access-token-123'), false);
    assert.equal(raw.includes('refresh-token-456'), false);
    const access = await spotify.getAccessToken();
    assert.equal(access.ok, true);
    assert.equal(access.token, 'access-token-123');
    spotify.logout();
    assert.equal(fs.existsSync(path.join(dir, 'spotify.json')), false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await checkAsync('a busy redirect port is reported instead of silently using another one', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-spotify-test-'));
    const blocker = net.createServer();
    await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const port = blocker.address().port;
    let config = { spotifyClientId: '0123456789abcdef0123456789abcdef' };
    const spotify = createSpotify({
      app: { getPath: () => dir, getVersion: () => '2.17.1' },
      ipcMain: { handle: () => {} },
      safeStorage: { isEncryptionAvailable: () => true },
      net: {},
      shell: { openExternal: async () => true },
      clipboard: { writeText: () => {} },
      readConfig: () => config,
      writeConfig: (patch) => (config = { ...config, ...patch }),
      isSmoke: true,
      getMainWindow: () => null,
      getSpotifyWindow: () => null,
      getInfo: () => ({ version: '2.17.1', widevine: { found: false, version: '' } }),
    });
    const result = await spotify.login({ port });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'port-in-use');
    assert.equal(result.port, port);
    await new Promise((resolve) => blocker.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  console.log(`${checks} passed, 0 failed`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
