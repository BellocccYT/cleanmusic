'use strict';

/**
 * Device sync – the pure, end-to-end encrypted core (window.CMSync, 2.12).
 *
 * Everything here runs on the device: keys derived from the pairing/recovery
 * code (HKDF-SHA-256), records sealed with AES-256-GCM, record keys (HMAC),
 * diff (what changed since the last sync), merging (newest wins, device id as
 * tie-breaker, tombstones) and stats as a sum across devices. The server only
 * ever sees hashes, timestamps and ciphertext (docs/PLAN-SYNC.md).
 *
 * The record/format rules mirror lib/sync-protocol.js; test/sync.test.js
 * checks that both agree (isNewer, LIMITS.recordChars, cleanRecord).
 * Loaded before app.js, also in mobile/scripts/build-web.js.
 */
(function () {
  const SIZE = Object.freeze({ dataKey: 32, iv: 12, tag: 16, key: 32 });
  const INFO = Object.freeze({
    linkAuth: 'cm-link-auth',
    linkWrap: 'cm-link-wrap',
    recAuth: 'cm-rec-auth',
    recWrap: 'cm-rec-wrap',
  });

  // Same limits as lib/sync-protocol.js (parity is tested).
  const LIMITS = Object.freeze({
    recordChars: 349526,
    pushBodyChars: 3 * 1024 * 1024,
    tombstoneTtlMs: 90 * 24 * 60 * 60 * 1000,
  });

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const B64_LOOKUP = (() => {
    const table = new Int16Array(128).fill(-1);
    for (let index = 0; index < B64.length; index += 1) table[B64.charCodeAt(index)] = index;
    return table;
  })();

  function cryptoApi() {
    const api = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    return api && api.subtle ? api : null;
  }

  function utf8(text) {
    return new TextEncoder().encode(String(text));
  }

  function fromUtf8(bytes) {
    return new TextDecoder().decode(bytes);
  }

  function b64encode(bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    let out = '';
    for (let index = 0; index < data.length; index += 3) {
      const first = data[index];
      const second = index + 1 < data.length ? data[index + 1] : 0;
      const third = index + 2 < data.length ? data[index + 2] : 0;
      out += B64[first >> 2];
      out += B64[((first & 3) << 4) | (second >> 4)];
      if (index + 1 < data.length) out += B64[((second & 15) << 2) | (third >> 6)];
      if (index + 2 < data.length) out += B64[third & 63];
    }
    return out;
  }

  function b64decode(text) {
    const value = String(text == null ? '' : text).replace(/=+$/, '');
    if (!value || /[^A-Za-z0-9_-]/.test(value)) return null;
    const bytes = [];
    let buffer = 0;
    let bits = 0;
    for (const char of value) {
      const index = B64_LOOKUP[char.charCodeAt(0)];
      if (index < 0) return null;
      buffer = (buffer << 6) | index;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((buffer >> bits) & 0xff);
      }
    }
    return new Uint8Array(bytes);
  }

  async function sha256(bytes) {
    const api = cryptoApi();
    if (!api) throw new Error('WebCrypto fehlt');
    return new Uint8Array(await api.subtle.digest('SHA-256', bytes));
  }

  // HKDF-SHA-256(code, salt "", info) – 32 bytes, as the plan prescribes.
  async function hkdf(code, info) {
    const api = cryptoApi();
    if (!api) throw new Error('WebCrypto fehlt');
    const input = code instanceof Uint8Array ? code : utf8(String(code || ''));
    const base = await api.subtle.importKey('raw', input, 'HKDF', false, ['deriveBits']);
    const bits = await api.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(info) },
      base,
      256
    );
    return new Uint8Array(bits);
  }

  function linkKeys(code) {
    return Promise.all([hkdf(code, INFO.linkAuth), hkdf(code, INFO.linkWrap)]).then(([auth, wrap]) => ({ auth, wrap }));
  }

  /**
   * Keys behind the account number (20 digits) or an older recovery code
   * (25 characters, 125 bits). The number is short enough to write down, so it
   * is stretched first: guessing it from the server's data stays hopeless.
   */
  async function recoveryKeys(code) {
    const base = /^\d{20}$/.test(String(code || '')) ? await stretch(code) : code;
    const [auth, wrap] = await Promise.all([hkdf(base, INFO.recAuth), hkdf(base, INFO.recWrap)]);
    return { auth, wrap };
  }

  // PBKDF2-SHA-256. Never change salt or rounds: every number depends on them.
  async function stretch(number) {
    const api = cryptoApi();
    if (!api) throw new Error('WebCrypto fehlt');
    const key = await api.subtle.importKey('raw', utf8(String(number)), 'PBKDF2', false, ['deriveBits']);
    const bits = await api.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: utf8('cleanmusic-account-v1'), iterations: 600000 },
      key,
      256
    );
    return new Uint8Array(bits);
  }

  // The server stores only this hash of linkAuth/recoveryAuth.
  async function authHash(keyBytes) {
    return b64encode(await sha256(keyBytes));
  }

  function randomBytes(count) {
    const api = cryptoApi();
    if (!api) throw new Error('WebCrypto fehlt');
    const bytes = new Uint8Array(count);
    api.getRandomValues(bytes);
    return bytes;
  }

  function newDataKey() {
    return randomBytes(SIZE.dataKey);
  }

  // 4–24 characters [A-Za-z0-9_-] – once per installation.
  function newDeviceId() {
    return b64encode(randomBytes(16)).slice(0, 22);
  }

  async function aesKey(keyBytes) {
    const api = cryptoApi();
    if (!api) throw new Error('WebCrypto fehlt');
    return api.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  // IV (12) ‖ ciphertext ‖ tag (16), base64url.
  async function seal(keyBytes, bytes) {
    const api = cryptoApi();
    if (!api) throw new Error('WebCrypto fehlt');
    const key = await aesKey(keyBytes);
    const iv = randomBytes(SIZE.iv);
    const cipher = new Uint8Array(await api.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    const out = new Uint8Array(iv.length + cipher.length);
    out.set(iv, 0);
    out.set(cipher, iv.length);
    return b64encode(out);
  }

  // Wrong key, wrong code or tampered data → null.
  async function open(keyBytes, text) {
    const api = cryptoApi();
    const packed = b64decode(text);
    if (!api || !packed || packed.length < SIZE.iv + SIZE.tag) return null;
    try {
      const key = await aesKey(keyBytes);
      const iv = packed.slice(0, SIZE.iv);
      const body = packed.slice(SIZE.iv);
      const plain = await api.subtle.decrypt({ name: 'AES-GCM', iv }, key, body);
      return new Uint8Array(plain);
    } catch {
      return null;
    }
  }

  function wrapDataKey(code, kind, dataKey) {
    const keys = kind === 'recovery' ? recoveryKeys(code) : linkKeys(code);
    return keys.then((derived) => seal(derived.wrap, dataKey)).catch(() => null);
  }

  function unwrapDataKey(code, kind, wrapped) {
    const keys = kind === 'recovery' ? recoveryKeys(code) : linkKeys(code);
    return keys
      .then((derived) => open(derived.wrap, wrapped))
      .then((key) => (key && key.length === SIZE.dataKey ? key : null))
      .catch(() => null);
  }

  async function recordKey(dataKey, type, id) {
    const api = cryptoApi();
    if (!api) throw new Error('WebCrypto fehlt');
    const key = await api.subtle.importKey('raw', dataKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await api.subtle.sign('HMAC', key, utf8(`${type}:${id}`));
    return b64encode(new Uint8Array(signature));
  }

  // Large records only (long playlists, a full month of listening): 0x01 ‖
  // deflate-raw(JSON). Plain records start with "{", so both can be told apart;
  // versions before 2.19 skip packed ones, which they never received before.
  const PACKED = 1;

  async function pipe(bytes, transform) {
    const stream = new Blob([bytes]).stream().pipeThrough(transform);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function pack(bytes) {
    if (typeof CompressionStream !== 'function') return null;
    const small = await pipe(bytes, new CompressionStream('deflate-raw'));
    const out = new Uint8Array(small.length + 1);
    out[0] = PACKED;
    out.set(small, 1);
    return out;
  }

  async function unpack(bytes) {
    if (bytes[0] !== PACKED) return bytes;
    if (typeof DecompressionStream !== 'function') return null;
    return pipe(bytes.slice(1), new DecompressionStream('deflate-raw')).catch(() => null);
  }

  const blobChars = (bytes) => Math.ceil(((bytes + SIZE.iv + SIZE.tag) * 4) / 3);

  /**
   * { k, at, dev, del, blob } for /v1/sync/push. The blob contains
   * { type, id, data } (data null when deleted). Too large → { error }.
   */
  async function buildRecord(input, dataKey) {
    const record = input && typeof input === 'object' ? input : {};
    const type = String(record.type || '');
    const id = String(record.id || '');
    const at = Number(record.at);
    const dev = String(record.dev || '');
    const deleted = Boolean(record.deleted);
    if (!type || !id || !Number.isSafeInteger(at) || at <= 0 || !/^[A-Za-z0-9_-]{4,24}$/.test(dev)) {
      return { error: 'form' };
    }
    let plain = utf8(JSON.stringify({ type, id, data: deleted ? null : record.data === undefined ? null : record.data }));
    // Months only exist since 2.19, so they can always be packed (8 MB per account).
    if (type === 'month' || blobChars(plain.length) > LIMITS.recordChars) plain = (await pack(plain)) || plain;
    if (blobChars(plain.length) > LIMITS.recordChars) return { error: 'zu-gross' };
    const blob = await seal(dataKey, plain);
    if (blob.length > LIMITS.recordChars) return { error: 'zu-gross' };
    return { k: await recordKey(dataKey, type, id), at, dev, del: deleted, blob };
  }

  // Decrypts a pulled record; null when it does not belong to this data key.
  async function openRecord(record, dataKey) {
    if (!record || typeof record !== 'object') return null;
    const packed = await open(dataKey, record.blob);
    const plain = packed && (await unpack(packed));
    if (!plain) return null;
    let parsed = null;
    try {
      parsed = JSON.parse(fromUtf8(plain));
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string' || typeof parsed.id !== 'string') {
      return null;
    }
    return {
      type: parsed.type,
      id: parsed.id,
      data: parsed.data === undefined ? null : parsed.data,
      at: Number(record.at) || 0,
      dev: String(record.dev || ''),
      deleted: Boolean(record.del),
    };
  }

  /* --- Merging ------------------------------------------------------- */

  function itemKey(type, id) {
    return `${type}:${id}`;
  }

  // Last writer wins; equal timestamps are decided by the device id
  // (identical to lib/sync-protocol.js isNewer).
  function isNewer(a, b) {
    if (!b) return true;
    if (a.at !== b.at) return a.at > b.at;
    return String(a.dev) > String(b.dev);
  }

  function mergeItem(local, remote) {
    if (!local) return 'remote';
    if (!remote) return 'local';
    if (local.at === remote.at && local.dev === remote.dev) return 'equal';
    return isNewer(remote, local) ? 'remote' : 'local';
  }

  /**
   * local/remote: [{ type, id, at, dev, deleted, data }]. Returns the merged
   * list, what the app must apply locally and what still has to be pushed.
   */
  function mergeList(local, remote) {
    const rows = new Map();
    (Array.isArray(local) ? local : []).forEach((item) => {
      if (item && item.type && item.id) rows.set(itemKey(item.type, item.id), { local: item });
    });
    (Array.isArray(remote) ? remote : []).forEach((item) => {
      if (!item || !item.type || !item.id) return;
      const key = itemKey(item.type, item.id);
      const row = rows.get(key) || {};
      row.remote = item;
      rows.set(key, row);
    });
    const merged = [];
    const apply = [];
    const upload = [];
    let equal = 0;
    rows.forEach((row) => {
      const winner = mergeItem(row.local, row.remote);
      if (winner === 'equal') equal += 1;
      const item = winner === 'remote' ? row.remote : row.local;
      if (item) merged.push(item);
      if (winner === 'remote') apply.push(row.remote);
      else if (winner === 'local' && (!row.remote || isNewer(row.local, row.remote))) upload.push(row.local);
    });
    return { merged, apply, upload, equal };
  }

  function tombstone(type, id, at, dev) {
    return { type: String(type), id: String(id), at: Number(at) || Date.now(), dev: String(dev || ''), deleted: true, data: null };
  }

  function isExpired(record, now, ttl = LIMITS.tombstoneTtlMs) {
    if (!record || !record.deleted) return false;
    const at = Number(record.at) || 0;
    return at > 0 && (Number(now) || Date.now()) - at > (Number(ttl) || LIMITS.tombstoneTtlMs);
  }

  // Drops tombstones the server no longer needs (90 days).
  function pruneTombstones(items, now, ttl) {
    return (Array.isArray(items) ? items : []).filter((item) => !isExpired(item, now, ttl));
  }

  /* --- Diff (what changed since the last sync) ------------------------ */

  function stableJson(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }

  async function hashItem(data) {
    return b64encode(await sha256(utf8(stableJson(data))));
  }

  /**
   * synced/current: { "type:id": hash }. Changed = new or different hash,
   * deleted = present in the last sync but gone now (needs a tombstone).
   */
  function diff(synced, current) {
    const before = synced && typeof synced === 'object' ? synced : {};
    const after = current && typeof current === 'object' ? current : {};
    const changed = [];
    const deleted = [];
    Object.keys(after).forEach((key) => {
      if (!before[key] || before[key] !== after[key]) changed.push(key);
    });
    Object.keys(before).forEach((key) => {
      if (!after[key]) deleted.push(key);
    });
    return { changed, deleted };
  }

  /**
   * Time stamp of a changed item. Something this device never synced before,
   * but the server already has, is not news: its own date decides (settings
   * have none, so the server's stay). Without this, a device that lost its
   * storage would push its empty defaults over everything. The device's own
   * counters are joined with the server's before, so they always count as new.
   */
  function changedAt({ known, onServer, own, at, now }) {
    if (!known && onServer && !own) return Math.min(num(at), num(now));
    return num(now);
  }

  /* --- Stats as a sum across devices ---------------------------------- */

  function num(value) {
    return Number.isFinite(Number(value)) ? Number(value) : 0;
  }

  /**
   * Adds several per-device stats objects (core/stats.js shape): seconds,
   * plays, hours, titles/artists and sources are summed per month, weeks per
   * ISO week. Titles are capped at 600 per month.
   */
  function sumStats(list) {
    const out = { months: {}, weeks: {} };
    (Array.isArray(list) ? list : []).forEach((stats) => {
      if (!stats || typeof stats !== 'object') return;
      Object.entries(stats.months && typeof stats.months === 'object' ? stats.months : {}).forEach(([month, bucket]) => {
        if (!bucket || typeof bucket !== 'object') return;
        const target =
          out.months[month] ||
          (out.months[month] = { secs: 0, plays: 0, hours: new Array(24).fill(0), tracks: {}, artists: {}, sources: {} });
        target.secs += num(bucket.secs);
        target.plays += num(bucket.plays);
        (Array.isArray(bucket.hours) ? bucket.hours : []).forEach((value, index) => {
          if (index < 24) target.hours[index] += num(value);
        });
        ['tracks', 'artists'].forEach((group) => {
          Object.entries(bucket[group] && typeof bucket[group] === 'object' ? bucket[group] : {}).forEach(([id, row]) => {
            if (!row || typeof row !== 'object') return;
            const current = target[group][id] || (target[group][id] = { s: 0, p: 0 });
            current.s += num(row.s);
            current.p += num(row.p);
            if (!current.e && row.e) current.e = row.e;
          });
        });
        Object.entries(bucket.sources && typeof bucket.sources === 'object' ? bucket.sources : {}).forEach(([name, value]) => {
          target.sources[name] = num(target.sources[name]) + num(value);
        });
        const ids = Object.keys(target.tracks);
        if (ids.length > 600) {
          ids
            .sort((a, b) => num(target.tracks[a].s) - num(target.tracks[b].s))
            .slice(0, ids.length - 600)
            .forEach((id) => delete target.tracks[id]);
        }
      });
      Object.entries(stats.weeks && typeof stats.weeks === 'object' ? stats.weeks : {}).forEach(([week, bucket]) => {
        if (!bucket || typeof bucket !== 'object') return;
        const target = out.weeks[week] || (out.weeks[week] = { secs: 0, plays: 0, artists: {} });
        target.secs += num(bucket.secs);
        target.plays += num(bucket.plays);
        Object.entries(bucket.artists && typeof bucket.artists === 'object' ? bucket.artists : {}).forEach(([name, value]) => {
          target.artists[name] = num(target.artists[name]) + num(value);
        });
      });
    });
    Object.keys(out.weeks)
      .sort()
      .slice(0, -8)
      .forEach((old) => delete out.weeks[old]);
    return out;
  }

  /* --- Codes (same rules as lib/sync-protocol.js) -------------------- */

  const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const CODE_LENGTH = 25;
  const LINK_PREFIX = 'K1-';
  const LINK_PAGE = 'https://bellocccyt.github.io/cleanmusic/k/';

  function codeFrom(bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (data.length < 16) return '';
    let out = '';
    let bits = 0;
    let value = 0;
    for (let index = 0; index < data.length && out.length < CODE_LENGTH; index += 1) {
      value = (value << 8) | data[index];
      bits += 8;
      while (bits >= 5 && out.length < CODE_LENGTH) {
        out += CROCKFORD[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
      value &= (1 << bits) - 1;
    }
    return out;
  }

  function parseCode(text) {
    const value = String(text == null ? '' : text)
      .toUpperCase()
      .replace(/[\s-]+/g, '')
      .replace(/O/g, '0')
      .replace(/[IL]/g, '1')
      .replace(/U/g, 'V');
    if (value.length !== CODE_LENGTH) return '';
    for (const char of value) if (!CROCKFORD.includes(char)) return '';
    return value;
  }

  function formatCode(code) {
    const value = parseCode(code);
    return value ? value.match(/.{5}/g).join('-') : '';
  }

  function linkFromText(text) {
    const value = String(text == null ? '' : text);
    const found = value.match(/(?:^|[^0-9A-Za-z])K1-([0-9A-Za-z]{25})(?![0-9A-Za-z])/i);
    if (found) return parseCode(found[1]);
    return parseCode(value.trim());
  }

  function linkUrl(code) {
    const value = parseCode(code);
    return value ? `${LINK_PAGE}#${LINK_PREFIX}${value}` : '';
  }

  function deepLink(code) {
    const value = parseCode(code);
    return value ? `cleanmusic://sync?c=${LINK_PREFIX}${value}` : '';
  }

  function validKey(text) {
    return typeof text === 'string' && text.length === 43 && /^[A-Za-z0-9_-]+$/.test(text);
  }

  function validDeviceId(text) {
    return typeof text === 'string' && /^[A-Za-z0-9_-]{4,24}$/.test(text);
  }

  /* --- Network contract (mobile + web) ------------------------------- *
   * The desktop app asks the main process; Android and the web app have no
   * main process, so the same endpoint list and the proof-of-work live here.
   * Parity with lib/sync-protocol.js and lib/social-protocol.js is tested. */

  const SERVER = 'https://cleanmusic-social.cleanmusic.workers.dev';

  // [method, path, access] – exactly lib/sync-protocol.js ENDPOINTS.
  const ENDPOINTS = Object.freeze([
    ['POST', '/v1/sync/create', 'public'],
    ['POST', '/v1/sync/link/redeem', 'public'],
    ['POST', '/v1/sync/recover', 'public'],
    ['POST', '/v1/sync/link', 'session'],
    ['POST', '/v1/sync/link/cancel', 'session'],
    ['POST', '/v1/sync/recovery', 'session'],
    ['POST', '/v1/sync/totp/start', 'session'],
    ['POST', '/v1/sync/totp/confirm', 'session'],
    ['POST', '/v1/sync/totp/off', 'session'],
    ['POST', '/v1/sync/logout', 'session'],
    ['GET', '/v1/sync/sessions', 'session'],
    ['POST', '/v1/sync/session/revoke', 'session'],
    ['POST', '/v1/sync/delete', 'session'],
    ['GET', '/v1/sync/pull', 'session'],
    ['POST', '/v1/sync/push', 'session'],
  ]);

  // Actions by name, as the renderer asks for them (same set as sync-main.js).
  const ACTIONS = Object.freeze({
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

  function endpoint(method, path) {
    const found = ENDPOINTS.find(([m, p]) => m === method && p === path);
    return found ? { method: found[0], path: found[1], auth: found[2] } : null;
  }

  function actionEndpoint(action) {
    const found = ACTIONS[String(action || '')];
    return found ? { method: found[0], path: found[1] } : null;
  }

  // Proof of work – identical rules to lib/social-protocol.js.
  function powDay(now) {
    return new Date(now === undefined ? Date.now() : Number(now)).toISOString().slice(0, 10);
  }

  function powInput(id, day, counter) {
    return `CM-POW-1|${id}|${day}|${counter}`;
  }

  function powDayOk(day, now) {
    const stamp = now === undefined ? Date.now() : Number(now);
    return day === powDay(stamp) || day === powDay(stamp - 24 * 60 * 60 * 1000);
  }

  function leadingZeroBits(bytes) {
    let bits = 0;
    for (let index = 0; index < bytes.length; index += 1) {
      const byte = bytes[index];
      if (byte === 0) {
        bits += 8;
        continue;
      }
      return bits + Math.clz32(byte) - 24;
    }
    return bits;
  }

  // A compact SHA-256 for the proof of work: millions of hashes, so no
  // allocation per attempt and no crypto.subtle (too slow per hash).
  const SHA_K = new Int32Array(64);
  const SHA_H0 = new Int32Array(8);
  const SHA_HASH = new Int32Array(8);
  const SHA_W = new Int32Array(64);
  const SHA_TAIL = new Uint8Array(128);
  const SHA_OUT = new Uint8Array(32);
  (function shaConstants() {
    let found = 0;
    for (let candidate = 2; found < 64; candidate += 1) {
      let prime = true;
      for (let divisor = 2; divisor * divisor <= candidate; divisor += 1) {
        if (candidate % divisor === 0) {
          prime = false;
          break;
        }
      }
      if (!prime) continue;
      if (found < 8) SHA_H0[found] = (Math.pow(candidate, 1 / 2) * 4294967296) | 0;
      SHA_K[found] = (Math.pow(candidate, 1 / 3) * 4294967296) | 0;
      found += 1;
    }
  })();

  function shaBlock(bytes, offset) {
    const w = SHA_W;
    const hash = SHA_HASH;
    const k = SHA_K;
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let i = 16; i < 64; i += 1) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];
    for (let i = 0; i < 64; i += 1) {
      const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    hash[0] = (hash[0] + a) | 0;
    hash[1] = (hash[1] + b) | 0;
    hash[2] = (hash[2] + c) | 0;
    hash[3] = (hash[3] + d) | 0;
    hash[4] = (hash[4] + e) | 0;
    hash[5] = (hash[5] + f) | 0;
    hash[6] = (hash[6] + g) | 0;
    hash[7] = (hash[7] + h) | 0;
  }

  // SHA-256 of bytes[0..length) into SHA_OUT (32 bytes, reused).
  function sha256Into(bytes, length) {
    const hash = SHA_HASH;
    for (let index = 0; index < 8; index += 1) hash[index] = SHA_H0[index];
    let offset = 0;
    for (; offset + 64 <= length; offset += 64) shaBlock(bytes, offset);
    // Tail: 0x80, zeros, 64-bit big-endian bit length.
    const rest = length - offset;
    const tail = SHA_TAIL;
    const total = (rest + 9 + 63) & ~63;
    tail.fill(0, 0, total);
    for (let index = 0; index < rest; index += 1) tail[index] = bytes[offset + index];
    tail[rest] = 0x80;
    const bitsHigh = Math.floor((length * 8) / 4294967296);
    const bitsLow = (length * 8) >>> 0;
    const end = total;
    tail[end - 8] = (bitsHigh >>> 24) & 255;
    tail[end - 7] = (bitsHigh >>> 16) & 255;
    tail[end - 6] = (bitsHigh >>> 8) & 255;
    tail[end - 5] = bitsHigh & 255;
    tail[end - 4] = (bitsLow >>> 24) & 255;
    tail[end - 3] = (bitsLow >>> 16) & 255;
    tail[end - 2] = (bitsLow >>> 8) & 255;
    tail[end - 1] = bitsLow & 255;
    for (let start = 0; start < total; start += 64) shaBlock(tail, start);
    for (let index = 0; index < 8; index += 1) {
      const value = hash[index];
      SHA_OUT[index * 4] = (value >>> 24) & 255;
      SHA_OUT[index * 4 + 1] = (value >>> 16) & 255;
      SHA_OUT[index * 4 + 2] = (value >>> 8) & 255;
      SHA_OUT[index * 4 + 3] = value & 255;
    }
    return SHA_OUT;
  }

  // Bytes of `CM-POW-1|id|day|<counter>` without allocations per attempt.
  const POW_BUFFER = new Uint8Array(256);
  const POW_DIGITS = new Uint8Array(10);
  function powWrite(prefix, counter, into) {
    into.set(prefix, 0);
    let digits = 0;
    let value = counter;
    do {
      POW_DIGITS[digits] = 48 + (value % 10);
      digits += 1;
      value = Math.floor(value / 10);
    } while (value > 0);
    const start = prefix.length;
    for (let index = 0; index < digits; index += 1) into[start + index] = POW_DIGITS[digits - 1 - index];
    return start + digits;
  }

  /**
   * Finds a counter whose SHA-256 starts with `bits` zero bits. Yields every
   * `chunk` attempts so the window stays responsive (Android/web); the desktop
   * keeps its Node version in sync-main.js.
   */
  async function solvePow(id, bits, options = {}) {
    const wanted = Math.max(8, Math.min(28, Math.round(Number(bits) || 20)));
    const day = String(options.day || powDay(Date.now()));
    const prefix = utf8(powInput(id, day, ''));
    const chunk = Math.max(500, Math.min(200000, Math.round(Number(options.chunk) || 40000)));
    const progress = typeof options.onProgress === 'function' ? options.onProgress : null;
    let counter = 0;
    for (;;) {
      const end = counter + chunk;
      for (; counter < end; counter += 1) {
        const length = powWrite(prefix, counter, POW_BUFFER);
        if (leadingZeroBits(sha256Into(POW_BUFFER, length)) >= wanted) return { day, counter };
      }
      if (progress) progress(counter);
      if (typeof options.shouldStop === 'function' && options.shouldStop()) return null;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  function sha256Bytes(text) {
    const bytes = utf8(text);
    return Uint8Array.from(sha256Into(bytes, bytes.length));
  }

  const api = {
    SIZE,
    INFO,
    LIMITS,
    CODE_LENGTH,
    LINK_PREFIX,
    LINK_PAGE,
    b64encode,
    b64decode,
    hkdf,
    linkKeys,
    recoveryKeys,
    authHash,
    newDataKey,
    newDeviceId,
    seal,
    open,
    wrapDataKey,
    unwrapDataKey,
    recordKey,
    buildRecord,
    openRecord,
    itemKey,
    isNewer,
    mergeItem,
    mergeList,
    tombstone,
    isExpired,
    pruneTombstones,
    stableJson,
    hashItem,
    diff,
    sumStats,
    changedAt,
    codeFrom,
    parseCode,
    formatCode,
    linkFromText,
    linkUrl,
    deepLink,
    validKey,
    validDeviceId,
    SERVER,
    ENDPOINTS,
    ACTIONS,
    endpoint,
    actionEndpoint,
    powDay,
    powInput,
    powDayOk,
    leadingZeroBits,
    solvePow,
    sha256Bytes,
  };

  if (typeof window !== 'undefined') window.CMSync = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
