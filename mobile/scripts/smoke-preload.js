'use strict';

/**
 * Smoke-Attrappen für die native Seite. Nur für mobile/scripts/smoke.js.
 * Die echte App benutzt Capacitor-Plugins; hier werden Antworten
 * deterministisch nachgebaut, damit der Test ohne Netz und Emulator läuft.
 */

const { ipcRenderer } = require('electron');
const nodeCrypto = require('crypto');
const path = require('path');

const base = ipcRenderer.sendSync('smoke-base');
const isTv = new URLSearchParams(location.search).get('device') === 'tv';

// Gleiche Regeln wie der echte Worker / die Desktop-Attrappe (main.js).
const syncProto = require(path.join(__dirname, '..', '..', 'lib', 'sync-protocol.js'));
const socialProto = require(path.join(__dirname, '..', '..', 'lib', 'social-protocol.js'));

const smoke = {
  background: { calls: [], last: null },
  music: [],
  updater: [],
  external: [],
  photos: [],
  helper: { calls: [] },
  remote: { state: null },
};

window.__SMOKE = smoke;

function mediaPreview() {
  return `${base}/preview.wav`;
}

// F2: zwei Bilder aus einem SAF-Ordner, inklusive Cache-Pfad.
function photoInfo(added) {
  const tree = 'content://com.android.externalstorage.documents/tree/primary%3APictures';
  const info = {
    ok: true,
    folder: tree,
    name: 'Pictures',
    folders: [
      {
        folder: tree,
        name: 'Pictures',
        count: 2,
        expected: 2,
        missing: false,
        missingImages: 0,
      },
    ],
    images: [
      {
        url: 'file:///data/user/0/de.cleanmusic.mobile/cache/lyrics-images/aa/1.jpg',
        name: 'a.jpg',
        folder: tree,
        folderName: 'Pictures',
        relative: 'a.jpg',
      },
      {
        url: 'file:///data/user/0/de.cleanmusic.mobile/cache/lyrics-images/aa/2.jpg',
        name: 'b.jpg',
        folder: tree,
        folderName: 'Pictures',
        relative: 'b.jpg',
      },
    ],
    missing: false,
    missingImages: 0,
    expectedImages: 2,
    limit: 8,
  };
  if (added) {
    info.added = tree;
    info.addedName = 'Pictures';
    info.addedCount = 2;
  }
  return info;
}

/* ------------------------------------------------------------------ *
 * Geräte & Abgleich: kleiner Fake-Worker im Renderer-Prozess.
 * Dieselben Formate wie lib/sync-protocol.js; das Proof-of-Work wird
 * wirklich geprüft (8 Bit), damit der Weg der App echt getestet wird.
 * ------------------------------------------------------------------ */

const syncState = { accounts: new Map(), log: [] };
smoke.sync = syncState;
let syncSeq = 0;

const syncHash = (text) => nodeCrypto.createHash('sha256').update(String(text)).digest('base64url');

function syncIssue(account, device) {
  const token = nodeCrypto.randomBytes(24).toString('base64url');
  const id = 's' + (++syncSeq);
  account.sessions.set(token, { id, device: String(device || 'Gerät'), created: Date.now(), seen: Date.now() });
  return { token, id };
}

function syncAuth(headers) {
  const raw = headers && (headers.authorization || headers.Authorization);
  const match = /^Bearer (.+)$/.exec(String(raw || ''));
  if (!match) return null;
  for (const account of syncState.accounts.values()) {
    if (account.sessions.has(match[1])) return { account, token: match[1] };
  }
  return null;
}

function syncRequest(method, pathName, query, headers, body) {
  syncState.log.push(`${method} ${pathName}`);
  const input = body && typeof body === 'object' ? body : {};
  const auth = syncAuth(headers);
  if (method === 'GET' && pathName === '/v1/status') {
    return { status: 200, data: { ok: true, version: 1, pow: 8, sync: true, enabled: true } };
  }
  if (method === 'POST' && pathName === '/v1/sync/create') {
    if (!syncProto.validKey(input.recoveryAuth) || !syncProto.validWrapped(input.recoveryWrapped) || !syncProto.validDeviceId(input.device)) {
      return { status: 400, data: { error: 'form' } };
    }
    const pow = input.pow || {};
    const digest = nodeCrypto.createHash('sha256').update(socialProto.powInput(`sync:${input.recoveryAuth}`, pow.day, pow.counter)).digest();
    if (!socialProto.powDayOk(pow.day, Date.now()) || socialProto.leadingZeroBits(digest) < 8) {
      return { status: 400, data: { error: 'pow' } };
    }
    const recHash = syncHash(input.recoveryAuth);
    if (syncState.accounts.has(recHash)) return { status: 409, data: { error: 'code-vergeben' } };
    const account = {
      id: 'g' + (++syncSeq),
      recHash,
      recoveryWrapped: input.recoveryWrapped,
      links: new Map(),
      sessions: new Map(),
      records: new Map(),
      seq: 0,
    };
    syncState.accounts.set(recHash, account);
    const session = syncIssue(account, input.device);
    return { status: 201, data: { token: session.token, session: { id: session.id, device: input.device }, account: account.id } };
  }
  if (method === 'POST' && pathName === '/v1/sync/link') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    if (!syncProto.validKey(input.linkAuth) || !syncProto.validWrapped(input.wrapped)) return { status: 400, data: { error: 'form' } };
    const expires = Date.now() + syncProto.LIMITS.linkTtlMs;
    auth.account.links.set(syncHash(input.linkAuth), { wrapped: input.wrapped, expires, used: false });
    return { status: 201, data: { expires } };
  }
  if (method === 'POST' && pathName === '/v1/sync/link/redeem') {
    if (!syncProto.validKey(input.linkAuth) || !syncProto.validDeviceId(input.device)) return { status: 400, data: { error: 'form' } };
    const linkHash = syncHash(input.linkAuth);
    let found = null;
    syncState.accounts.forEach((row) => {
      if (row.links.has(linkHash)) found = row;
    });
    if (!found) return { status: 401, data: { error: 'code' } };
    const link = found.links.get(linkHash);
    if (link.used || Date.now() > link.expires) return { status: 410, data: { error: 'abgelaufen' } };
    link.used = true;
    const session = syncIssue(found, input.device);
    return {
      status: 200,
      data: { token: session.token, session: { id: session.id, device: input.device }, account: found.id, wrapped: link.wrapped },
    };
  }
  if (method === 'POST' && pathName === '/v1/sync/link/cancel') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    auth.account.links.clear();
    return { status: 200, data: { ok: true } };
  }
  if (method === 'POST' && pathName === '/v1/sync/logout') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    auth.account.sessions.delete(auth.token);
    return { status: 200, data: { ok: true } };
  }
  if (method === 'GET' && pathName === '/v1/sync/sessions') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    const sessions = Array.from(auth.account.sessions.entries()).map(([token, row]) => ({
      id: row.id,
      device: row.device,
      created: row.created,
      seen: row.seen,
      current: token === auth.token,
    }));
    return { status: 200, data: { account: auth.account.id, sessions } };
  }
  if (method === 'POST' && pathName === '/v1/sync/session/revoke') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    const wanted = String(input.id || '');
    Array.from(auth.account.sessions.entries()).forEach(([token, row]) => {
      if (row.id === wanted) auth.account.sessions.delete(token);
    });
    return { status: 200, data: { ok: true } };
  }
  if (method === 'POST' && pathName === '/v1/sync/delete') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    if (input.confirm !== 'loeschen') return { status: 400, data: { error: 'bestaetigung' } };
    syncState.accounts.delete(auth.account.recHash);
    return { status: 200, data: { ok: true } };
  }
  if (method === 'GET' && pathName === '/v1/sync/pull') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    const since = Math.max(0, Number(query && query.get('since')) || 0);
    const limit = Math.min(500, Math.max(1, Number(query && query.get('limit')) || 500));
    const rows = Array.from(auth.account.records.values())
      .filter((row) => row.seq > since)
      .sort((a, b) => a.seq - b.seq);
    const slice = rows.slice(0, limit);
    return {
      status: 200,
      data: {
        records: slice,
        seq: auth.account.seq,
        more: rows.length > slice.length,
        reset: false,
        count: slice.length,
        bytes: 0,
        limits: { recordChars: syncProto.LIMITS.recordChars, accountRecords: syncProto.LIMITS.accountRecords },
      },
    };
  }
  if (method === 'POST' && pathName === '/v1/sync/push') {
    if (!auth) return { status: 401, data: { error: 'sitzung' } };
    const accepted = [];
    const rejected = [];
    (Array.isArray(input.records) ? input.records : []).slice(0, syncProto.LIMITS.pushRecords).forEach((record) => {
      const clean = syncProto.cleanRecord(record, Date.now());
      if (clean.error) {
        rejected.push({ k: record && record.k, reason: clean.error });
        return;
      }
      const existing = auth.account.records.get(clean.k);
      if (existing && !syncProto.isNewer({ at: clean.at, dev: clean.dev }, { at: existing.at, dev: existing.dev })) {
        rejected.push({ k: clean.k, reason: 'aelter', seq: existing.seq });
        return;
      }
      auth.account.seq += 1;
      auth.account.records.set(clean.k, {
        k: clean.k,
        seq: auth.account.seq,
        at: clean.at,
        dev: clean.dev,
        del: clean.del,
        blob: clean.blob,
      });
      accepted.push({ k: clean.k, seq: auth.account.seq });
    });
    return { status: 200, data: { accepted, rejected, seq: auth.account.seq, count: auth.account.records.size, bytes: 0 } };
  }
  return { status: 404, data: { error: 'unbekannt' } };
}

// Zweites Gerät für den Smoke: dieselben Aufrufe, aber ohne die App-Brücke.
smoke.syncCall = async (method, pathWithQuery, token, body) => {
  const url = new URL('https://cleanmusic-social.cleanmusic.workers.dev' + pathWithQuery);
  return syncRequest(method, url.pathname, url.searchParams, token ? { authorization: `Bearer ${token}` } : {}, body || {});
};

const httpMock = {
  async request({ url, method = 'GET', headers = {}, data }) {
    const target = String(url);
    const parsed = new URL(target);
    const path = parsed.pathname + parsed.search;

    // Geräte & Abgleich: derselbe Host wie der echte Worker, aber lokal.
    if (parsed.hostname === 'cleanmusic-social.cleanmusic.workers.dev') {
      let body = {};
      if (typeof data === 'string' && data) {
        try {
          body = JSON.parse(data);
        } catch {
          body = {};
        }
      } else if (data && typeof data === 'object') {
        body = data;
      }
      return syncRequest(String(method || 'GET'), parsed.pathname, parsed.searchParams, headers, body);
    }

    if (parsed.hostname === 'itunes.apple.com' && parsed.pathname === '/search') {
      const term = parsed.searchParams.get('term') || '';
      const remote = /remote/i.test(term);
      return {
        status: 200,
        data: {
          results: [
            {
              trackId: 101,
              kind: 'song',
              trackName: remote ? 'Smoke Remote' : 'Smoke Preview',
              artistName: 'CleanMusic',
              collectionName: 'Smoke',
              previewUrl: remote ? 'https://example.invalid/remote.wav' : mediaPreview(),
              artworkUrl100: '',
              trackTimeMillis: 30000,
              trackViewUrl: 'https://music.apple.com/',
              artistId: 55,
            },
          ],
        },
      };
    }

    if (parsed.hostname === 'api.deezer.com') {
      if (parsed.pathname === '/search') {
        const term = parsed.searchParams.get('q') || '';
        const remote = /remote/i.test(term);
        return {
          status: 200,
          data: {
            data: [
              {
                id: 202,
                title: remote ? 'Smoke Remote Deezer' : 'Smoke Deezer',
                preview: remote ? 'https://example.invalid/remote.wav' : mediaPreview(),
                artist: { id: 56, name: 'CleanMusic' },
                album: { title: 'Smoke', cover_medium: '' },
                duration: 30,
                link: 'https://www.deezer.com/',
              },
            ],
          },
        };
      }
      if (parsed.pathname === '/chart/0/tracks') {
        return {
          status: 200,
          data: {
            data: [
              {
                id: 303,
                title: 'Smoke Chart',
                preview: mediaPreview(),
                artist: { id: 57, name: 'CleanMusic' },
                album: { title: 'Smoke', cover_medium: '' },
                duration: 30,
                link: 'https://www.deezer.com/',
              },
            ],
          },
        };
      }
      if (/^\/editorial\/0\/(releases|selection)$/.test(parsed.pathname)) {
        return { status: 200, data: { data: [] } };
      }
      if (/^\/album\/\d+\/tracks$/.test(parsed.pathname)) {
        return { status: 200, data: { data: [] } };
      }
      if (/^\/artist\/\d+\/(top|albums|related)$/.test(parsed.pathname)) {
        return { status: 200, data: { data: [] } };
      }
    }

    if (parsed.hostname === 'de1.api.radio-browser.info') {
      return {
        status: 200,
        data: [
          {
            stationuuid: 'smoke-radio',
            name: 'Smoke Radio',
            url_resolved: `${base}/radio.wav`,
            favicon: '',
            tags: 'test',
            country: 'DE',
            codec: 'MP3',
            bitrate: 128,
            homepage: 'https://example.invalid/',
            hls: 0,
          },
        ],
      };
    }

    if (parsed.hostname === 'lrclib.net') {
      if (parsed.pathname === '/api/get') {
        return { status: 404, data: {} };
      }
      return {
        status: 200,
        data: [
          {
            id: 1,
            syncedLyrics: '[00:00.00]Smoke line one\n[00:04.00]Smoke line two',
            plainLyrics: 'Smoke line one\nSmoke line two',
            instrumental: false,
          },
        ],
      };
    }

    // The fake release is always far ahead of the real version (99.0.0).
    if (parsed.hostname === 'api.github.com' && /releases/.test(parsed.pathname)) {
      return {
        status: 200,
        data: [
          {
            tag_name: 'mobile-99.0.0',
            html_url: 'https://github.com/BellocccYT/cleanmusic/releases/tag/mobile-99.0.0',
            body: 'Smoke-Update',
            draft: false,
            prerelease: false,
            assets: [
              {
                name: 'CleanMusic-Android-99.0.0.apk',
                size: 1024,
                digest: `sha256:${'ab'.repeat(32)}`,
                browser_download_url: 'https://github.com/BellocccYT/cleanmusic/releases/download/mobile-99.0.0/CleanMusic-Android-99.0.0.apk',
              },
            ],
          },
        ],
      };
    }

    // Quellen-Helfer: ein lokaler Stub auf einer privaten Adresse. Die
    // JSON-Abfragen laufen über diesen Mock, der /stream-Ton über den
    // Medien-Server (base) – die Adresse liegt also auf /stream/… .
    if (parsed.hostname === '192.168.50.5') {
      smoke.helper.calls.push(path);
      if (parsed.pathname === '/helper.json') {
        return { status: 200, data: { helper: true, version: '1.0.0', source: 'Smoke Helfer', token: 'smoke-secret', auth: 'token', ok: true } };
      }
      if (parsed.pathname === '/search') {
        return {
          status: 200,
          data: {
            items: [{ refId: 'helper-1', title: 'Helper Song', artist: 'CleanMusic', duration: 3, artwork: '', link: '' }],
          },
        };
      }
      if (parsed.pathname === '/resolve') {
        return {
          status: 200,
          data: {
            stream: `${base}/stream/helper-1?k=smoke-secret`,
            duration: 3,
            title: 'Helper Song',
            artist: 'CleanMusic',
            artwork: '',
            expires: 0,
            format: 'audio/wav',
          },
        };
      }
      if (parsed.pathname === '/auth') {
        return { status: 200, data: { ok: true } };
      }
      return { status: 404, data: {} };
    }

    throw new Error(`Unerwartete Adresse im Smoke: ${target} (${path})`);
  },
};

const audioService = {
  async start(state) {
    smoke.background.calls.push({ method: 'start', ...state });
    smoke.background.last = state;
  },
  async update(state) {
    smoke.background.calls.push({ method: 'update', ...state });
    smoke.background.last = state;
  },
  async stop() {
    smoke.background.calls.push({ method: 'stop' });
  },
  async addListener() {
    return { remove() {} };
  },
};

const remoteListeners = [];
const remotePending = new Map();

const remoteMock = {
  async get() {
    return {
      enabled: true,
      port: 4788,
      requestedPort: 4788,
      ip: '127.0.0.1',
      url: 'http://127.0.0.1:4788/?k=smoke',
      qr: 'data:image/png;base64,iVBORw0KGgo=',
      error: null,
    };
  },
  async start() {
    return this.get();
  },
  async stop() {
    return { enabled: false };
  },
  async rotate() {
    return this.get();
  },
  updateState(state) {
    smoke.remote.state = state;
  },
  respond(payload) {
    const resolve = remotePending.get(payload.id);
    if (resolve) {
      remotePending.delete(payload.id);
      resolve(payload);
    }
  },
  addListener(name, listener) {
    if (name === 'request') remoteListeners.push(listener);
    return Promise.resolve({ remove() {} });
  },
};

window.Capacitor = {
  Plugins: {
    CapacitorHttp: httpMock,
    DeviceInfo: { get: async () => ({ tv: isTv, manufacturer: 'smoke', model: 'smoke', sdk: 34 }) },
    BackgroundAudio: audioService,
    Updater: {
      async download(input) {
        smoke.updater.push({ method: 'download', ...input });
        return { file: 'C:/temp/CleanMusic-Android-99.0.0.apk', size: input.size };
      },
      async install(input) {
        smoke.updater.push({ method: 'install', ...input });
        return { started: true };
      },
    },
    LyricsImages: {
      async pick() {
        smoke.photos.push({ method: 'pick' });
        return photoInfo(true);
      },
      async get() {
        smoke.photos.push({ method: 'get' });
        return photoInfo(false);
      },
      async refresh() {
        smoke.photos.push({ method: 'refresh' });
        return photoInfo(false);
      },
      async remove() {
        smoke.photos.push({ method: 'remove' });
        return { ok: true, folder: '', name: '', folders: [], images: [], missing: false, limit: 8 };
      },
      async clear() {
        smoke.photos.push({ method: 'clear' });
        return { ok: true, folder: '', name: '', folders: [], images: [], missing: false, limit: 8 };
      },
    },
    MediaLibrary: {
      async requestPermission() {
        return { granted: true };
      },
      async listAudio() {
        return {
          files: [
            {
              uri: 'content://media/external/audio/media/1',
              name: 'Smoke Song.mp3',
              title: 'Smoke Song',
              artist: 'CleanMusic',
              album: 'Smoke',
              folder: 'Music',
              size: 1024,
              duration: 30,
            },
          ],
        };
      },
    },
    AppLinks: {
      async openExternal(input) {
        smoke.external.push(input);
        return { opened: true };
      },
      async openMusic(input) {
        smoke.music.push(input);
        return { opened: true };
      },
    },
    // Android-Keystore-Attrappe: ein Blob im Speicher des Smoke-Profils.
    SecureStore: {
      async read() {
        return { value: smoke.secureValue || '' };
      },
      async write(input) {
        smoke.secureValue = String((input && input.value) || '');
        return { ok: true };
      },
      async clear() {
        smoke.secureValue = '';
        return { ok: true };
      },
    },
    RemoteServer: remoteMock,
  },
  convertFileSrc(uri) {
    const value = String(uri);
    if (value.startsWith('content://')) return mediaPreview();
    // Wie Capacitor: lokale Dateien laufen über den eigenen Server.
    if (value.startsWith('file://')) {
      return `http://localhost/_capacitor_file_/${encodeURIComponent(value.replace('file://', ''))}`;
    }
    return uri;
  },
};

smoke.remoteState = () => smoke.remote.state || { track: null, playing: false, queue: [] };
smoke.ask = (request) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      remotePending.delete(request.id);
      reject(new Error('TV antwortet nicht'));
    }, 5000);
    remotePending.set(request.id, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
    remoteListeners.forEach((listener) => {
      try {
        listener(request);
      } catch (error) {
        clearTimeout(timer);
        remotePending.delete(request.id);
        reject(error);
      }
    });
    if (!remoteListeners.length) {
      clearTimeout(timer);
      remotePending.delete(request.id);
      reject(new Error('kein TV-Listener'));
    }
  });
