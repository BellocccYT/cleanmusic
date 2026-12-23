'use strict';

/**
 * Geräte koppeln & Abgleich (docs/PLAN-SYNC.md) – Hauptprozess-Teil (2.12, Phase 3).
 *
 * Holds the session token and the 32-byte data key encrypted with the OS
 * keystore (Electron safeStorage); the renderer only gets the data key while
 * sync is on, and only the main window may ask. Every request goes through the
 * fixed endpoint list from lib/sync-protocol.js to the entered social server
 * (or the built-in one), with redirects refused. Proof-of-work for "create" is
 * solved here (Node crypto).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const QRCode = require('qrcode');
const proto = require('./lib/sync-protocol');
const socialProto = require('./lib/social-protocol');

const ACTION_ENDPOINTS = Object.freeze({
  create: ['POST', '/v1/sync/create'],
  'link/redeem': ['POST', '/v1/sync/link/redeem'],
  recover: ['POST', '/v1/sync/recover'],
  link: ['POST', '/v1/sync/link'],
  'link/cancel': ['POST', '/v1/sync/link/cancel'],
  recovery: ['POST', '/v1/sync/recovery'],
  'totp/start': ['POST', '/v1/sync/totp/start'],
  'totp/confirm': ['POST', '/v1/sync/totp/confirm'],
  'totp/off': ['POST', '/v1/sync/totp/off'],
  logout: ['POST', '/v1/sync/logout'],
  sessions: ['GET', '/v1/sync/sessions'],
  'session/revoke': ['POST', '/v1/sync/session/revoke'],
  delete: ['POST', '/v1/sync/delete'],
  pull: ['GET', '/v1/sync/pull'],
  push: ['POST', '/v1/sync/push'],
});

const PUBLIC_ACTIONS = Object.freeze(['create', 'link/redeem', 'recover']);
const MAX_BODY_CHARS = proto.LIMITS.pushBodyChars;
const REQUEST_TIMEOUT_MS = 20000;

// Kontonummer: 20 Ziffern (renderer/core/account.js), nur auf dem Gerät gespeichert.
const cleanNumber = (value) => (/^\d{20}$/.test(String(value || '')) ? String(value) : '');

function createSync(deps) {
  const { app, ipcMain, net, safeStorage, readConfig, isSmoke } = deps;
  let cache = null;
  let overrideBase = '';
  const debug = [];
  function note(entry) {
    if (!isSmoke) return;
    debug.push(`${new Date().toISOString().slice(11, 23)} ${entry}`);
    if (debug.length > 40) debug.shift();
  }

  const file = () => path.join(app.getPath('userData'), 'sync.json');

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

  function serverBase() {
    if (overrideBase) return overrideBase;
    const config = readConfig();
    // normalizeServer lives in social-protocol (sync-protocol has no such export;
    // calling it there threw in every real start and broke "Geräte & Abgleich").
    return socialProto.normalizeServer(config.social && config.social.server) || socialProto.normalizeServer(socialProto.DEFAULT_SERVER) || '';
  }

  function read() {
    if (cache) return cache;
    if (!secureStorage()) return null;
    try {
      const stored = JSON.parse(fs.readFileSync(file(), 'utf8'));
      if (!stored || stored.v !== 1 || typeof stored.enc !== 'string') return null;
      const inner = JSON.parse(safeStorage.decryptString(Buffer.from(stored.enc, 'base64')));
      if (!inner || typeof inner !== 'object') return null;
      cache = {
        token: typeof inner.token === 'string' ? inner.token : '',
        dataKey: typeof inner.dataKey === 'string' ? inner.dataKey : '',
        device: typeof inner.device === 'string' ? inner.device : '',
        enabled: Boolean(stored.enabled),
        account: typeof stored.account === 'string' ? stored.account : '',
        number: cleanNumber(inner.number),
        lastSyncAt: Number(stored.lastSyncAt) || 0,
      };
      return cache;
    } catch {
      return null;
    }
  }

  function write(next) {
    cache = next;
    note(`write token=${Boolean(next.token)} dev=${Boolean(next.device)} key=${Boolean(next.dataKey)}`);
    if (!secureStorage()) return false;
    try {
      const enc = safeStorage
        .encryptString(
          JSON.stringify({
            token: next.token || '',
            dataKey: next.dataKey || '',
            device: next.device || '',
            number: next.number || '',
          })
        )
        .toString('base64');
      fs.writeFileSync(
        file(),
        JSON.stringify({
          v: 1,
          enc,
          enabled: Boolean(next.enabled),
          account: next.account || '',
          lastSyncAt: Number(next.lastSyncAt) || 0,
        }),
        'utf8'
      );
      return true;
    } catch {
      return false;
    }
  }

  function clear() {
    cache = null;
    try {
      fs.rmSync(file(), { force: true });
    } catch {
      /* already gone */
    }
  }

  function status() {
    const stored = read();
    return {
      available: secureStorage(),
      enabled: Boolean(stored && stored.enabled),
      hasSession: Boolean(stored && stored.token),
      account: (stored && stored.account) || '',
      device: (stored && stored.device) || '',
      hasNumber: Boolean(stored && stored.number),
      lastSyncAt: (stored && stored.lastSyncAt) || 0,
      server: serverBase(),
    };
  }

  function secrets() {
    const stored = read();
    if (!stored || !stored.enabled || !stored.dataKey) return null;
    return { dataKey: stored.dataKey, device: stored.device, account: stored.account, number: stored.number || '' };
  }

  async function solvePow(id, bits) {
    const day = socialProto.powDay(Date.now());
    for (let counter = 0; counter < 2 ** 31; counter += 1) {
      const digest = crypto.createHash('sha256').update(socialProto.powInput(id, day, counter)).digest();
      if (socialProto.leadingZeroBits(digest) >= bits) return { day, counter };
      if (counter % 20000 === 19999) await new Promise((resolve) => setImmediate(resolve));
    }
    return null;
  }

  async function statusBits() {
    const base = serverBase();
    if (!base) return 20;
    try {
      const response = await net.fetch(`${base}/v1/status`, { redirect: 'error' });
      const data = await response.json().catch(() => ({}));
      const bits = Number(data && data.pow);
      return Number.isFinite(bits) && bits >= 8 && bits <= 28 ? bits : 20;
    } catch {
      return 20;
    }
  }

  async function request(action, input) {
    const endpoint = ACTION_ENDPOINTS[String(action || '')];
    if (!endpoint) return { ok: false, error: 'bad-action' };
    const known = proto.endpoint(endpoint[0], endpoint[1]);
    if (!known) return { ok: false, error: 'bad-action' };
    const base = serverBase();
    if (!base) return { ok: false, error: 'server' };
    const stored = read();
    const publicAction = PUBLIC_ACTIONS.includes(String(action));
    if (!publicAction && (!stored || !stored.token)) return { ok: false, error: 'sitzung' };

    const payload = input && typeof input === 'object' ? input : {};
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
    let body = null;
    let url = `${base}${endpoint[1]}`;
    if (endpoint[0] === 'GET') {
      const params = new URLSearchParams();
      if (Number.isFinite(Number(data.since)) && Number(data.since) >= 0) params.set('since', String(Math.round(Number(data.since))));
      if (Number.isFinite(Number(data.limit)) && Number(data.limit) > 0) params.set('limit', String(Math.round(Number(data.limit))));
      if (params.toString()) url += `?${params.toString()}`;
    } else {
      if (String(action) === 'create' && !data.pow) {
        const bits = await statusBits();
        const pow = await solvePow(`sync:${String(data.recoveryAuth || '')}`, bits);
        if (!pow) return { ok: false, error: 'pow' };
        data.pow = pow;
      }
      body = JSON.stringify(data);
      if (body.length > MAX_BODY_CHARS) return { ok: false, error: 'zu-gross' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await net.fetch(url, {
        method: endpoint[0],
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(!publicAction ? { Authorization: `Bearer ${stored.token}` } : {}),
        },
        body: body || undefined,
        redirect: 'error',
        signal: controller.signal,
      });
      const answer = await response.json().catch(() => ({}));
      const result = { ok: response.ok, status: response.status, data: answer, serverSync: response.status !== 404 };
      if (answer && typeof answer.token === 'string') {
        // The session token never reaches the renderer.
        const sessionToken = answer.token;
        note(`token len=${sessionToken.length}`);
        delete result.data.token;
        const next = {
          token: sessionToken,
          dataKey: (stored && stored.dataKey) || '',
          device: (stored && stored.device) || '',
          enabled: true,
          account: typeof answer.account === 'string' ? answer.account : '',
          // "Anmelden"/"Koppeln" may lead to another account: adopt() sets it again.
          number: '',
          lastSyncAt: Date.now(),
        };
        write(next);
      }
      if (!response.ok && answer && answer.error === 'unbekannt') result.serverSync = false;
      return result;
    } catch (error) {
      return {
        ok: false,
        status: 0,
        error: error.name === 'AbortError' ? 'timeout' : error.message || 'netz',
        serverSync: true,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  function register() {
    ipcMain.handle('sync-status', (event) =>
      event.sender === deps.getWindow()?.webContents ? status() : { available: false }
    );
    ipcMain.handle('sync-secrets', (event) =>
      event.sender === deps.getWindow()?.webContents ? secrets() : null
    );
    ipcMain.handle('sync-request', (event, action, input) =>
      event.sender === deps.getWindow()?.webContents ? request(action, input) : { ok: false, error: 'forbidden' }
    );
    ipcMain.handle('sync-adopt', (event, input) => {
      if (event.sender !== deps.getWindow()?.webContents) return { ok: false };
      const data = input && typeof input === 'object' ? input : {};
      const stored = read() || { token: '', enabled: true, lastSyncAt: 0 };
      const dataKey = String(data.dataKey || '').trim();
      const device = String(data.device || '').trim();
      if (!proto.validKey(dataKey) || !proto.validDeviceId(device)) return { ok: false, error: 'form' };
      write(
        Object.assign({}, stored, {
          dataKey,
          device,
          enabled: data.enabled !== false,
          account: String(data.account || stored.account || ''),
          number: cleanNumber(data.number) || stored.number || '',
          lastSyncAt: stored.lastSyncAt || 0,
        })
      );
      return { ok: true, ...status() };
    });
    ipcMain.handle('sync-disable', (event) => {
      if (event.sender !== deps.getWindow()?.webContents) return { ok: false };
      const stored = read();
      if (!stored) return { ok: true, ...status() };
      write(Object.assign({}, stored, { enabled: false }));
      return { ok: true, ...status() };
    });
    ipcMain.handle('sync-resume', (event) => {
      if (event.sender !== deps.getWindow()?.webContents) return { ok: false };
      const stored = read();
      if (stored && stored.token && stored.dataKey) write(Object.assign({}, stored, { enabled: true }));
      return { ok: Boolean(stored), ...status() };
    });
    ipcMain.handle('sync-touch', (event) => {
      if (event.sender !== deps.getWindow()?.webContents) return { ok: false };
      const stored = read();
      if (stored) write(Object.assign({}, stored, { lastSyncAt: Date.now() }));
      return { ok: true };
    });
    ipcMain.handle('sync-forget', (event) => {
      if (event.sender !== deps.getWindow()?.webContents) return { ok: false };
      clear();
      return { ok: true, ...status() };
    });
    // Freunde-Identität fürs Konto: der private Schlüssel verlässt den
    // Hauptprozess nur verschlüsselt mit dem Datenschlüssel (social-main.js).
    ipcMain.handle('sync-social-export', (event) => {
      if (event.sender !== deps.getWindow()?.webContents || !deps.social) return null;
      const stored = read();
      return stored && stored.enabled && stored.dataKey ? deps.social.exportIdentity(stored.dataKey) : null;
    });
    ipcMain.handle('sync-social-import', (event, input) => {
      if (event.sender !== deps.getWindow()?.webContents || !deps.social) return { ok: false };
      const stored = read();
      return stored && stored.enabled && stored.dataKey ? deps.social.importIdentity(stored.dataKey, input) : { ok: false };
    });
    ipcMain.handle('sync-qr', async (event, text) => {
      if (event.sender !== deps.getWindow()?.webContents) return { error: 'forbidden' };
      const value = String(text || '').slice(0, 600);
      if (!value) return { error: 'leer' };
      try {
        return { ok: true, qr: await QRCode.toDataURL(value, { errorCorrectionLevel: 'M', margin: 1, width: 220 }) };
      } catch {
        return { error: 'qr' };
      }
    });
  }

  return {
    register,
    status,
    secrets,
    request,
    // Diagnostics for the smoke (never exposes the token itself).
    debug: () => debug.slice(),
    // Smoke only: point the requests at a local fake server.
    setBase: (value) => {
      if (isSmoke) overrideBase = String(value || '');
    },
  };
}

module.exports = { createSync };
