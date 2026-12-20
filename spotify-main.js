'use strict';

/**
 * Spotify Web Playback SDK – main-process side (Phase 1, private test).
 *
 * Login uses the Authorization Code flow with PKCE (no client secret). A
 * short-lived loopback server on 127.0.0.1 only runs while the browser login
 * is in progress; state is checked and the flow times out after 3 minutes.
 * Access and refresh tokens are stored with Electron safeStorage in
 * <userData>/spotify.json and never reach logs, diagnostics, backups, sync,
 * localStorage or the main window. Tokens are only handed to the Spotify test
 * window (the Web Playback SDK needs them in memory for getOAuthToken).
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const auth = require('./lib/spotify-auth');

const LOGIN_TIMEOUT_MS = 3 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;

function safeMessage(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [entfernt]')
    .replace(/\b(?:BQ|AQA)[A-Za-z0-9_-]{8,}\b/g, '[entfernt]')
    .replace(/\b[A-Fa-f0-9]{16,}\b/g, '[entfernt]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

function createSpotify(deps) {
  const { app, ipcMain, safeStorage, net, shell, clipboard, readConfig, writeConfig, isSmoke } = deps;
  const fetchFn = deps.fetch || ((url, options) => net.fetch(url, options));
  const endpoints = {
    accounts: (deps.endpoints && deps.endpoints.accounts) || 'https://accounts.spotify.com',
    api: (deps.endpoints && deps.endpoints.api) || 'https://api.spotify.com',
  };
  let cache = null;
  let pending = null;
  let refreshInflight = null;

  const tokenFile = () => path.join(app.getPath('userData'), 'spotify.json');

  function secureStorage() {
    try {
      if (!safeStorage.isEncryptionAvailable()) return false;
      if (process.platform === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function') {
        return safeStorage.getSelectedStorageBackend() !== 'basic_text';
      }
      return true;
    } catch {
      return false;
    }
  }

  function readTokens() {
    if (cache) return cache;
    if (!secureStorage()) return null;
    try {
      const stored = JSON.parse(fs.readFileSync(tokenFile(), 'utf8'));
      if (!stored || stored.v !== 1 || typeof stored.enc !== 'string') return null;
      const inner = JSON.parse(safeStorage.decryptString(Buffer.from(stored.enc, 'base64')));
      if (!inner || typeof inner !== 'object') return null;
      cache = {
        access: typeof inner.access === 'string' ? inner.access : '',
        refresh: typeof inner.refresh === 'string' ? inner.refresh : '',
        expiresAt: Number(inner.expiresAt) || 0,
        scope: typeof inner.scope === 'string' ? inner.scope : '',
        at: Number(inner.at) || 0,
      };
      return cache;
    } catch {
      return null;
    }
  }

  function writeTokens(tokens) {
    if (!secureStorage()) return false;
    try {
      const enc = safeStorage
        .encryptString(
          JSON.stringify({
            access: tokens.access || '',
            refresh: tokens.refresh || '',
            expiresAt: Number(tokens.expiresAt) || 0,
            scope: tokens.scope || '',
            at: Number(tokens.at) || Date.now(),
          })
        )
        .toString('base64');
      fs.writeFileSync(tokenFile(), JSON.stringify({ v: 1, enc }), { encoding: 'utf8', mode: 0o600 });
      cache = {
        access: tokens.access || '',
        refresh: tokens.refresh || '',
        expiresAt: Number(tokens.expiresAt) || 0,
        scope: tokens.scope || '',
        at: Number(tokens.at) || Date.now(),
      };
      return true;
    } catch {
      return false;
    }
  }

  function clearTokens() {
    cache = null;
    try {
      fs.rmSync(tokenFile(), { force: true });
    } catch {
      /* already gone */
    }
  }

  function storedClientId() {
    const value = String((readConfig() || {}).spotifyClientId || '').trim();
    return auth.validClientId(value) ? value : '';
  }

  function storedPort() {
    const value = Number((readConfig() || {}).spotifyRedirectPort);
    return auth.validPort(value) ? value : auth.DEFAULT_REDIRECT_PORT;
  }

  function status() {
    const tokens = readTokens();
    const port = storedPort();
    return {
      available: secureStorage(),
      clientId: storedClientId(),
      port,
      redirectUri: auth.redirectUri(port),
      loggedIn: Boolean(tokens && tokens.refresh),
      expiresAt: tokens ? tokens.expiresAt : 0,
    };
  }

  function cancelPending() {
    if (pending && typeof pending.cancel === 'function') pending.cancel();
    pending = null;
  }

  async function tokenRequest(body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetchFn(`${endpoints.accounts}/api/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        redirect: 'error',
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      return { status: response.status, data };
    } catch (error) {
      return { status: 0, error: error && error.name === 'AbortError' ? 'timeout' : 'network' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function exchangeCode({ code, redirect, clientId, verifier }) {
    const response = await tokenRequest(
      auth.tokenRequestBody({ grantType: 'authorization_code', code, redirect, clientId, verifier })
    );
    if (!response.status) return { ok: false, error: response.error || 'network' };
    const normalized = auth.normalizeTokenResponse(response.status, response.data, { now: Date.now() });
    if (!normalized.ok) return { ok: false, error: normalized.error };
    if (!writeTokens(normalized.tokens)) return { ok: false, error: 'insecure' };
    return { ok: true };
  }

  function callbackPage(title, message, ok) {
    const color = ok ? '#3ddc97' : '#ff5d6c';
    return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#080a0e;color:#e8ecf3;font-family:"Segoe UI",system-ui,sans-serif}
main{max-width:460px;padding:28px 32px;border-radius:14px;background:#11161f;box-shadow:inset 0 0 0 1px #232c3a;text-align:center}
h1{margin:0 0 10px;font-size:20px;color:${color}}p{margin:0;color:#8d99ac;font-size:14px;line-height:1.55}</style>
</head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`;
  }

  function respondHtml(res, statusCode, title, message, ok) {
    const body = callbackPage(title, message, ok);
    res.writeHead(statusCode, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
  }

  async function login(input = {}) {
    if (!secureStorage()) return { ok: false, error: 'insecure' };
    const requested = String(input && input.clientId ? input.clientId : '').trim();
    const clientId = auth.validClientId(requested) ? requested : storedClientId();
    if (!clientId) return { ok: false, error: 'no-client-id' };
    const port = auth.validPort(input && input.port) ? Number(input.port) : storedPort();

    cancelPending();
    const pkce = auth.createPkce();
    const expectedState = auth.createState();

    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      let activeRedirect = auth.redirectUri(port);
      const entry = { server: null, cancel: null };
      const done = (result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (entry.server) {
          try {
            entry.server.close();
          } catch {
            /* already closed */
          }
        }
        if (pending === entry) pending = null;
        resolve(result);
      };

      const server = http.createServer(async (req, res) => {
        if (req.method !== 'GET') {
          res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Method not allowed');
          return;
        }
        let pathname = '';
        try {
          pathname = new URL(String(req.url || ''), `http://127.0.0.1:${port}`).pathname;
        } catch {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Bad request');
          return;
        }
        if (pathname !== auth.DEFAULT_REDIRECT_PATH) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        const callback = auth.parseCallback(req.url);
        if (!callback || !auth.sameState(callback.state, expectedState)) {
          respondHtml(res, 400, 'Ungültige Anmeldung', 'Der Sicherheitscode passt nicht. Bitte in CleanMusic neu starten.', false);
          return;
        }
        if (callback.error) {
          respondHtml(res, 200, 'Anmeldung abgebrochen', 'Du kannst dieses Fenster schließen und es in CleanMusic erneut versuchen.', false);
          done({
            ok: false,
            error: callback.error === 'access_denied' ? 'access_denied' : 'auth-error',
            detail: safeMessage(callback.errorDescription || callback.error),
          });
          return;
        }
        if (!callback.code) {
          respondHtml(res, 400, 'Ungültige Anmeldung', 'Es wurde kein Autorisierungscode übermittelt.', false);
          return;
        }
        const result = await exchangeCode({
          code: callback.code,
          redirect: activeRedirect,
          clientId,
          verifier: pkce.verifier,
        });
        if (result.ok) {
          respondHtml(res, 200, 'Anmeldung erfolgreich', 'Du kannst dieses Browserfenster schließen und in CleanMusic weitergehen.', true);
        } else {
          respondHtml(res, 500, 'Anmeldung fehlgeschlagen', 'Der Code konnte nicht umgetauscht werden. Bitte in CleanMusic erneut versuchen.', false);
        }
        done(result);
      });
      entry.server = server;
      entry.cancel = () => done({ ok: false, error: 'canceled' });
      pending = entry;

      timer = setTimeout(() => done({ ok: false, error: 'timeout' }), LOGIN_TIMEOUT_MS);
      server.once('error', (error) => {
        done({
          ok: false,
          error: error && error.code === 'EADDRINUSE' ? 'port-in-use' : 'server',
          port,
        });
      });
      server.listen(port, '127.0.0.1', () => {
        if (settled) {
          try {
            server.close();
          } catch {
            /* ignore */
          }
          return;
        }
        const address = server.address();
        const boundPort = address && typeof address === 'object' && address.port ? address.port : port;
        activeRedirect = auth.redirectUri(boundPort);
        if (boundPort !== storedPort()) writeConfig({ spotifyRedirectPort: boundPort });
        const url = auth.authorizeUrl({
          clientId,
          redirect: activeRedirect,
          state: expectedState,
          challenge: pkce.challenge,
          scopes: auth.SCOPES,
        });
        Promise.resolve(shell.openExternal(url)).catch(() => done({ ok: false, error: 'browser' }));
      });
    });
  }

  function logout() {
    cancelPending();
    clearTokens();
    return status();
  }

  async function getAccessToken(options = {}) {
    if (!secureStorage()) return { ok: false, error: 'insecure' };
    const tokens = readTokens();
    if (!tokens || !tokens.refresh) return { ok: false, error: 'login' };
    if (!options.force && tokens.access && !auth.accessExpired(tokens.expiresAt, Date.now())) {
      return { ok: true, token: tokens.access, expiresAt: tokens.expiresAt };
    }
    if (refreshInflight) return refreshInflight;
    refreshInflight = (async () => {
      const clientId = storedClientId();
      if (!clientId) return { ok: false, error: 'no-client-id' };
      const response = await tokenRequest(
        auth.tokenRequestBody({ grantType: 'refresh_token', refreshToken: tokens.refresh, clientId })
      );
      if (!response.status) return { ok: false, error: response.error || 'network' };
      if (response.status === 400 && response.data && response.data.error === 'invalid_grant') {
        clearTokens();
        return { ok: false, error: 'reauth' };
      }
      const normalized = auth.normalizeTokenResponse(response.status, response.data, {
        now: Date.now(),
        previousRefresh: tokens.refresh,
      });
      if (!normalized.ok) return { ok: false, error: normalized.error === 'invalid_grant' ? 'reauth' : 'refresh' };
      if (!writeTokens(normalized.tokens)) return { ok: false, error: 'insecure' };
      return { ok: true, token: normalized.tokens.access, expiresAt: normalized.tokens.expiresAt };
    })();
    try {
      return await refreshInflight;
    } finally {
      refreshInflight = null;
    }
  }

  async function apiCall(method, pathname, options = {}) {
    let tokenResult = await getAccessToken();
    if (!tokenResult.ok) return { ok: false, status: 0, error: tokenResult.error || 'login' };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const url = new URL(`${endpoints.api}${pathname}`);
        Object.entries(options.query || {}).forEach(([key, value]) => {
          if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
        });
        const response = await fetchFn(url.toString(), {
          method,
          headers: {
            Authorization: `Bearer ${tokenResult.token}`,
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: options.body ? JSON.stringify(options.body) : undefined,
          redirect: 'error',
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (response.status === 401 && attempt === 0) {
          tokenResult = await getAccessToken({ force: true });
          if (!tokenResult.ok) return { ok: false, status: 401, error: tokenResult.error || 'reauth' };
          continue;
        }
        const message =
          data && data.error && typeof data.error === 'object'
            ? safeMessage(data.error.message || data.error.reason || data.error.status || '')
            : safeMessage(data && typeof data.error === 'string' ? data.error : response.statusText || '');
        return { ok: response.ok, status: response.status, error: response.ok ? '' : message || 'api', data };
      } catch (error) {
        return { ok: false, status: 0, error: error && error.name === 'AbortError' ? 'timeout' : 'network' };
      } finally {
        clearTimeout(timer);
      }
    }
    return { ok: false, status: 401, error: 'reauth' };
  }

  async function testPlay(deviceId) {
    const device = String(deviceId || '');
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(device)) return { ok: false, status: 0, error: 'device' };
    const result = await apiCall('PUT', '/v1/me/player/play', {
      query: { device_id: device },
      body: { uris: [auth.TEST_TRACK_URI] },
    });
    return { ok: result.ok, status: Number(result.status) || 0, error: result.error || '' };
  }

  function senderKind(event) {
    const sender = event && event.sender;
    if (!sender) return '';
    const spotifyWindow = typeof deps.getSpotifyWindow === 'function' ? deps.getSpotifyWindow() : null;
    if (spotifyWindow && !spotifyWindow.isDestroyed() && sender === spotifyWindow.webContents) return 'spotify';
    const mainWindow = typeof deps.getMainWindow === 'function' ? deps.getMainWindow() : null;
    if (mainWindow && !mainWindow.isDestroyed() && sender === mainWindow.webContents) return 'main';
    return '';
  }

  function register() {
    ipcMain.handle('spotify-status', (event) => (senderKind(event) ? status() : { available: false }));
    ipcMain.handle('spotify-info', (event) => {
      if (!senderKind(event)) return { version: '', widevine: { found: false, version: '' }, available: false };
      const info = typeof deps.getInfo === 'function' ? deps.getInfo() : {};
      const widevine = info && info.widevine ? info.widevine : { found: false, version: '' };
      return {
        version: String((info && info.version) || app.getVersion() || ''),
        widevine: { found: Boolean(widevine.found), version: String(widevine.version || '') },
        available: secureStorage(),
      };
    });
    ipcMain.handle('spotify-set-client-id', (event, value) => {
      if (!senderKind(event)) return { available: false, error: 'forbidden' };
      const clientId = String(value == null ? '' : value).trim();
      if (clientId && !auth.validClientId(clientId)) return { ...status(), error: 'invalid-client-id' };
      writeConfig({ spotifyClientId: clientId });
      return status();
    });
    ipcMain.handle('spotify-set-port', (event, value) => {
      if (!senderKind(event)) return { available: false, error: 'forbidden' };
      const port = Number(value);
      if (!auth.validPort(port)) return { ...status(), error: 'invalid-port' };
      writeConfig({ spotifyRedirectPort: port });
      return status();
    });
    ipcMain.handle('spotify-login', (event, input) => {
      if (!senderKind(event)) return { ok: false, error: 'forbidden' };
      return login(input && typeof input === 'object' ? input : {});
    });
    ipcMain.handle('spotify-logout', (event) => (senderKind(event) ? logout() : { available: false }));
    ipcMain.handle('spotify-token', async (event) => {
      if (senderKind(event) !== 'spotify') return { ok: false, error: 'forbidden' };
      const result = await getAccessToken();
      return result.ok
        ? { ok: true, token: result.token, expiresAt: result.expiresAt }
        : { ok: false, error: result.error || 'login' };
    });
    ipcMain.handle('spotify-test-play', (event, deviceId) => {
      if (senderKind(event) !== 'spotify') return { ok: false, status: 0, error: 'forbidden' };
      return testPlay(deviceId);
    });
    ipcMain.handle('spotify-copy-report', (event, text) => {
      if (!senderKind(event)) return false;
      try {
        clipboard.writeText(String(text == null ? '' : text).slice(0, 8000));
        return true;
      } catch {
        return false;
      }
    });
  }

  function shutdown() {
    cancelPending();
  }

  return {
    register,
    status,
    login,
    logout,
    getAccessToken,
    testPlay,
    shutdown,
    // Smoke only: point both endpoints at a local fake server.
    setEndpoints: (value) => {
      if (!isSmoke || !value) return;
      if (value.accounts) endpoints.accounts = String(value.accounts);
      if (value.api) endpoints.api = String(value.api);
    },
    debug: () => ({ pending: Boolean(pending), cache: Boolean(cache), refreshing: Boolean(refreshInflight) }),
  };
}

module.exports = { createSpotify };
