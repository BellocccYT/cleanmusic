'use strict';

/**
 * Device sync client for Android and the web app (window.CMSyncClient, 2.12).
 *
 * The desktop keeps the session token and the data key in the main process
 * (sync-main.js, OS keystore). Android and the browser have no main process,
 * so this module holds them here – behind a storage adapter (Android: the
 * native SecureStore plugin, web: localStorage) – and talks to the fixed
 * /v1/sync/* list from core/sync.js. The token never leaves this module.
 *
 * Loaded before app.js and after core/sync.js; also in
 * mobile/scripts/build-web.js and web/scripts/build.js (which copies all of
 * renderer/).
 */
(function () {
  const CMSync = typeof window !== 'undefined' ? window.CMSync : null;
  if (!CMSync) return;

  const PUBLIC_ACTIONS = ['create', 'link/redeem', 'recover'];
  // Deliberately NOT in core/persist.js: this is a secret (session token +
  // data key), it must never end up in a migration backup or a user backup.
  const STORE_KEY = 'cleanmusic.sync.device.v1';

  function memoryStore() {
    let row = null;
    return {
      read: async () => row,
      write: async (next) => {
        row = next;
        return true;
      },
      clear: async () => {
        row = null;
      },
    };
  }

  function localStore(storage) {
    return {
      read: async () => {
        try {
          const raw = storage.getItem(STORE_KEY);
          if (!raw) return null;
          const row = JSON.parse(raw);
          return row && typeof row === 'object' ? row : null;
        } catch {
          return null;
        }
      },
      write: async (next) => {
        try {
          storage.setItem(STORE_KEY, JSON.stringify(next));
          return true;
        } catch {
          return false;
        }
      },
      clear: async () => {
        try {
          storage.removeItem(STORE_KEY);
        } catch {
          /* nothing stored */
        }
      },
    };
  }

  // Account number: 20 digits (core/account.js), kept next to the data key.
  const cleanNumber = (value) => (/^\d{20}$/.test(String(value || '')) ? String(value) : '');

  function cleanRow(row) {
    const source = row && typeof row === 'object' ? row : {};
    return {
      token: typeof source.token === 'string' ? source.token : '',
      dataKey: typeof source.dataKey === 'string' ? source.dataKey : '',
      device: typeof source.device === 'string' ? source.device : '',
      enabled: Boolean(source.enabled),
      account: typeof source.account === 'string' ? source.account : '',
      number: cleanNumber(source.number),
      lastSyncAt: Number(source.lastSyncAt) || 0,
    };
  }

  /**
   * @param {object} options
   * @param {(url: string, init: object) => Promise<{status: number, data: any}>} options.transport
   * @param {{read: Function, write: Function, clear: Function}} options.store
   * @param {string} [options.server] fixed server (default: the CleanMusic worker)
   * @param {boolean} [options.available] false disables the feature (no store)
   * @param {Function} [options.onPowStart] called before the proof of work
   */
  function createSyncClient(options = {}) {
    const transport = typeof options.transport === 'function' ? options.transport : null;
    const store = options.store && typeof options.store.read === 'function' ? options.store : memoryStore();
    const server = String(options.server || CMSync.SERVER).replace(/\/+$/, '');
    const usable = Boolean(transport && server && options.available !== false);
    let cache = null;

    async function read() {
      if (cache) return cache;
      try {
        const row = await store.read();
        if (!row || typeof row !== 'object') return null;
        cache = cleanRow(row);
        return cache;
      } catch {
        return null;
      }
    }

    async function write(next) {
      cache = cleanRow(next);
      try {
        return await store.write(cache);
      } catch {
        return false;
      }
    }

    async function clear() {
      cache = null;
      try {
        await store.clear();
      } catch {
        /* already gone */
      }
    }

    const empty = () => ({
      available: usable,
      enabled: false,
      hasSession: false,
      account: '',
      device: '',
      hasNumber: false,
      lastSyncAt: 0,
      server,
    });

    async function status() {
      if (!usable) return empty();
      const stored = await read();
      return {
        available: true,
        enabled: Boolean(stored && stored.enabled),
        hasSession: Boolean(stored && stored.token),
        account: (stored && stored.account) || '',
        device: (stored && stored.device) || '',
        hasNumber: Boolean(stored && stored.number),
        lastSyncAt: (stored && stored.lastSyncAt) || 0,
        server,
      };
    }

    async function secrets() {
      const stored = await read();
      if (!stored || !stored.enabled || !stored.dataKey) return null;
      return { dataKey: stored.dataKey, device: stored.device, account: stored.account, number: stored.number || '' };
    }

    async function statusBits() {
      try {
        const answer = await transport(`${server}/v1/status`, { method: 'GET' });
        const bits = Number(answer && answer.data && answer.data.pow);
        return Number.isFinite(bits) && bits >= 8 && bits <= 28 ? bits : 20;
      } catch {
        return 20;
      }
    }

    async function request(action, input) {
      if (!usable) return { ok: false, error: 'unavailable', serverSync: true };
      const target = CMSync.actionEndpoint(action);
      if (!target) return { ok: false, error: 'bad-action', serverSync: true };
      const known = CMSync.endpoint(target.method, target.path);
      if (!known) return { ok: false, error: 'bad-action', serverSync: true };
      const stored = await read();
      const publicAction = PUBLIC_ACTIONS.includes(String(action));
      if (!publicAction && (!stored || !stored.token)) return { ok: false, error: 'sitzung', serverSync: true };

      const payload = input && typeof input === 'object' ? input : {};
      const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
      let body = null;
      let url = `${server}${target.path}`;
      if (target.method === 'GET') {
        const params = new URLSearchParams();
        if (Number.isFinite(Number(data.since)) && Number(data.since) >= 0) params.set('since', String(Math.round(Number(data.since))));
        if (Number.isFinite(Number(data.limit)) && Number(data.limit) > 0) params.set('limit', String(Math.round(Number(data.limit))));
        if (params.toString()) url += `?${params.toString()}`;
      } else {
        if (String(action) === 'create' && !data.pow) {
          const bits = await statusBits();
          if (typeof options.onPowStart === 'function') {
            try {
              options.onPowStart(bits);
            } catch {
              /* a UI hint must never break the request */
            }
          }
          const pow = await CMSync.solvePow(`sync:${String(data.recoveryAuth || '')}`, bits);
          if (!pow) return { ok: false, error: 'pow', serverSync: true };
          data.pow = pow;
        }
        body = JSON.stringify(data);
        if (body.length > CMSync.LIMITS.pushBodyChars) return { ok: false, error: 'zu-gross', serverSync: true };
      }

      const headers = {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(!publicAction ? { authorization: `Bearer ${stored.token}` } : {}),
      };
      let response;
      try {
        response = await transport(url, { method: target.method, headers, body });
      } catch (error) {
        return {
          ok: false,
          status: 0,
          error: (error && error.message) || 'netz',
          serverSync: true,
        };
      }
      const answer = response && response.data && typeof response.data === 'object' ? response.data : {};
      const statusCode = Number(response && response.status) || 0;
      const result = {
        ok: statusCode >= 200 && statusCode < 300,
        status: statusCode,
        data: answer,
        serverSync: statusCode !== 404,
      };
      if (typeof answer.token === 'string') {
        // Keep the token before deleting it from the copy the renderer gets.
        const sessionToken = answer.token;
        delete result.data.token;
        await write({
          token: sessionToken,
          dataKey: (stored && stored.dataKey) || '',
          device: (stored && stored.device) || '',
          enabled: true,
          account: typeof answer.account === 'string' ? answer.account : '',
          // Signing in or pairing may lead to another account: adopt() sets it again.
          number: '',
          lastSyncAt: Date.now(),
        });
      }
      if (!result.ok && answer.error === 'unbekannt') result.serverSync = false;
      return result;
    }

    async function adopt(input) {
      if (!usable) return { ok: false, error: 'unavailable' };
      const data = input && typeof input === 'object' ? input : {};
      const dataKey = String(data.dataKey || '').trim();
      const device = String(data.device || '').trim();
      if (!CMSync.validKey(dataKey) || !CMSync.validDeviceId(device)) return { ok: false, error: 'form' };
      const stored = (await read()) || { token: '', enabled: true, lastSyncAt: 0, account: '' };
      await write(
        Object.assign({}, stored, {
          dataKey,
          device,
          enabled: data.enabled !== false,
          account: String(data.account || stored.account || ''),
          number: cleanNumber(data.number) || stored.number || '',
          lastSyncAt: stored.lastSyncAt || 0,
        })
      );
      return Object.assign({ ok: true }, await status());
    }

    async function disable() {
      if (!usable) return Object.assign({ ok: false }, await status());
      const stored = await read();
      if (!stored) return Object.assign({ ok: true }, await status());
      await write(Object.assign({}, stored, { enabled: false }));
      return Object.assign({ ok: true }, await status());
    }

    async function resume() {
      const stored = await read();
      if (stored && stored.token && stored.dataKey) await write(Object.assign({}, stored, { enabled: true }));
      return Object.assign({ ok: Boolean(stored) }, await status());
    }

    async function touch() {
      const stored = await read();
      if (stored) await write(Object.assign({}, stored, { lastSyncAt: Date.now() }));
      return { ok: true };
    }

    async function forget() {
      await clear();
      return Object.assign({ ok: true }, await status());
    }

    return {
      available: usable,
      status,
      secrets,
      request,
      adopt,
      disable,
      resume,
      touch,
      forget,
      // No QR generator on Android/web: the panel shows link + code instead.
      qr: null,
      storeKey: STORE_KEY,
    };
  }

  window.CMSyncClient = {
    STORE_KEY,
    createSyncClient,
    localStore,
    memoryStore,
    cleanRow,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = window.CMSyncClient;
})();
