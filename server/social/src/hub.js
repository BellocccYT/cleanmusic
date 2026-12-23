/**
 * CleanMusic Social hub – one Durable Object with SQLite storage.
 *
 * Every request except /v1/status is signed (ECDSA P-256 over version,
 * method, path, time ±5 min, nonce and body hash – lib/social-protocol.js).
 * All crypto work happens first; the database part then runs synchronously
 * inside one transaction, so requests never interleave half-way.
 *
 * Structure (server/social/src):
 *   config.js     constants, base schema, rate table
 *   security.js   signatures, nonces, proof of work, IP prefixes
 *   accounts.js   accounts, friends, activity, reactions, reports, blocks
 *   routes.js     endpoint table
 *   admin.js      operator endpoints (ADMIN_TOKEN)
 *   cleanup.js    the 10-minute housekeeping job
 *   codes.js      friend codes for one or several people (2.8)
 *   groups.js, requests.js, presence.js, rooms.js – feature modules
 *   sync.js, totp.js, vault.js – Konto & Abgleich (Kontonummer, 2FA, Ende-zu-Ende, Tresor je Konto)
 *
 * Stored: public key + account id, display name, friends, blocks, open
 * friend codes (hashed, 24 h), the last activity (10 min), reactions (24 h),
 * reports (30 days), nonces (10 min), rate-limit counters (IP prefixes only
 * as a daily-salted hash, at most 24 h). Inactive accounts go after 12 months.
 * 2.1: friend requests (7 days) and – only with the switch "Mir online zeigen" –
 * one minute-rounded presence. 2.8: friend codes for several people (up to
 * 7 days, a use counter); every "zu viele Anfragen" says which limit and when
 * it works again (`what`, `retryAt`, Retry-After).
 */
import { DurableObject } from 'cloudflare:workers';
import names from '../../../lib/social-names.js';
import proto from '../../../lib/social-protocol.js';
import { json, fail, tooMany } from './http.js';
import { SCHEMA, RATE, MIN, HOUR, NEW_ACCOUNT_MS, IP_LIMIT } from './config.js';
import * as security from './security.js';
import * as accounts from './accounts.js';
import * as adminTools from './admin.js';
import * as routes from './routes.js';
import * as cleanup from './cleanup.js';
import * as groups from './groups.js';
import * as requests from './requests.js';
import * as codes from './codes.js';
import * as presence from './presence.js';
import * as rooms from './rooms.js';
import * as sync from './sync.js';

export class SocialHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // Optional overrides for local tests only (wrangler.toml never sets this).
    let test = {};
    try {
      test = env.TEST_LIMITS ? JSON.parse(env.TEST_LIMITS) : {};
    } catch {
      test = {};
    }
    this.limits = {
      friends: Number(test.friends) || proto.LIMITS.friends,
      activityTtlMs: Number(test.activityTtlMs) || proto.LIMITS.activityTtlMs,
      codeTtlMs: Number(test.codeTtlMs) || proto.LIMITS.codeTtlMs,
      weekCodeTtlMs: Number(test.weekCodeTtlMs) || proto.LIMITS.multiCodeTtlMs,
      accountsPerIp: Number(test.accountsPerIp) || 3,
      requestTtlMs: Number(test.requestTtlMs) || proto.LIMITS.requestTtlMs,
      openRequests: Number(test.openRequests) || proto.LIMITS.openRequests,
      openRequestsIn: Number(test.openRequestsIn) || proto.LIMITS.openRequestsIn,
      onlineTtlMs: Number(test.onlineTtlMs) || proto.LIMITS.onlineTtlMs,
    };
    this.roomLimits = Object.assign({}, proto.LIMITS, {
      roomNoHostMs: Number(test.roomNoHostMs) || proto.LIMITS.roomNoHostMs,
      roomAwayMs: Number(test.roomAwayMs) || proto.LIMITS.roomAwayMs,
    });
    // S3: "ping" on a room socket is answered without waking the object.
    try {
      ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    } catch {
      /* older runtime: the hub answers in webSocketMessage */
    }
    ctx.blockConcurrencyWhile(async () => {
      SCHEMA.concat(groups.GROUP_SCHEMA, requests.REQUEST_SCHEMA, presence.PRESENCE_SCHEMA, rooms.ROOM_SCHEMA, sync.SYNC_SCHEMA).forEach(
        (statement) => this.sql.exec(statement)
      );
      requests.migrateRequests(this);
      codes.migrateCodes(this);
      rooms.migrateRooms(this);
      accounts.migrateAccounts(this);
      if (!(await ctx.storage.getAlarm())) await ctx.storage.setAlarm(Date.now() + 10 * MIN);
    });
  }

  /* --- small SQL helpers ------------------------------------------------ */
  all(query, ...args) {
    return this.sql.exec(query, ...args).toArray();
  }

  one(query, ...args) {
    return this.all(query, ...args)[0] || null;
  }

  run(query, ...args) {
    return this.sql.exec(query, ...args).rowsWritten;
  }

  meta(key) {
    const row = this.one('SELECT v FROM meta WHERE k = ?', key);
    return row ? row.v : null;
  }

  setMeta(key, value) {
    this.run('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', key, String(value));
  }

  /* --- switches --------------------------------------------------------- */
  enabled() {
    return this.env.SOCIAL_ENABLED !== 'false' && this.meta('enabled') !== '0';
  }

  powBits() {
    const value = Number(this.meta('pow') || this.env.POW_BITS || 20);
    return Math.min(28, Math.max(8, Number.isFinite(value) ? Math.round(value) : 20));
  }

  status() {
    return {
      ok: true,
      version: 1,
      enabled: this.enabled(),
      sync: sync.enabled(this),
      totp: true,
      pow: this.powBits(),
      limits: {
        friends: this.limits.friends,
        activityTtl: this.limits.activityTtlMs,
        codeTtl: this.limits.codeTtlMs,
        multiCodes: { uses: proto.LIMITS.multiCodeUses, days: [1, 7] },
      },
      emojis: proto.EMOJIS,
    };
  }

  /* --- rate limits (fixed windows) -------------------------------------- */
  // `what` names the limit for the 429 answer (2.8): a refused hit remembers
  // it in this.blocked together with the end of the window.
  hit(bucket, limit, windowMs, now, what) {
    const win = Math.floor(now / windowMs);
    const key = `${bucket}:${win}`;
    const row = this.one('SELECT n FROM limits WHERE bucket = ?', key);
    if (row && row.n >= limit) {
      if (what) this.blocked = { what, retryAt: (win + 1) * windowMs };
      return false;
    }
    if (row) this.run('UPDATE limits SET n = n + 1 WHERE bucket = ?', key);
    else this.run('INSERT INTO limits (bucket, n, exp) VALUES (?, 1, ?)', key, (win + 1) * windowMs);
    return true;
  }

  rate(account, name, now) {
    const [normal, fresh, windowMs] = RATE[name];
    const isNew = now - account.created < NEW_ACCOUNT_MS;
    return { bucket: `k:${account.id}:${name}`, limit: isNew ? fresh : normal, windowMs };
  }

  limit(account, name, now) {
    const { bucket, limit, windowMs } = this.rate(account, name, now);
    return this.hit(bucket, limit, windowMs, now, name);
  }

  /** Is there room left in this limit? Counts nothing (2.8: wrong codes only count when they miss). */
  peek(account, name, now) {
    const { bucket, limit, windowMs } = this.rate(account, name, now);
    const win = Math.floor(now / windowMs);
    const row = this.one('SELECT n FROM limits WHERE bucket = ?', `${bucket}:${win}`);
    if (!row || row.n < limit) return true;
    this.blocked = { what: name, retryAt: (win + 1) * windowMs };
    return false;
  }

  /* --- request entry ---------------------------------------------------- */
  async fetch(request) {
    const now = Date.now();
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const path = url.pathname;
    try {
      if (method === 'GET' && path === '/v1/status') return json(this.status());
      if (path.startsWith('/v1/admin/')) return await adminTools.handle(this, request, method, path, now);
      // Konto & Abgleich: eigene Anmeldung per Kontonummer bzw. Kopplung (Bearer-Token), nicht signiert.
      if (path.startsWith('/v1/sync/')) return await sync.handle(this, request, method, path, now);
      if (!proto.isEndpoint(method, path)) return fail(404, 'unbekannt', 'Diese Adresse gibt es nicht.');

      const ip = await security.ipHash(this, request.headers.get('cm-ip') || 'unbekannt', now);
      if (!this.hit(`ip:${ip}:all`, IP_LIMIT, 10 * MIN, now, 'ip')) return tooMany(this.blocked, now);

      const declared = Number(request.headers.get('content-length') || 0);
      if (declared > proto.BODY_MAX) return fail(413, 'zu-gross', 'Die Anfrage ist zu groß.');
      const body = method === 'GET' || method === 'DELETE' ? '' : await request.text();
      if (body.length > proto.BODY_MAX) return fail(413, 'zu-gross', 'Die Anfrage ist zu groß.');

      const auth = await security.authenticate(this, request, method, path, body, now);
      if (auth instanceof Response) return auth;

      let data = {};
      if (body) {
        try {
          data = JSON.parse(body);
        } catch {
          return fail(400, 'json', 'Die Anfrage ist kein gültiges JSON.');
        }
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          return fail(400, 'json', 'Die Anfrage ist kein gültiges JSON.');
        }
      }

      // Remaining async work before the synchronous database part.
      const extra = {};
      if (method === 'POST' && path === '/v1/account') {
        extra.pow = await security.powOk(this, auth.id, data.pow, now);
      }
      if (path === '/v1/friend/redeem') {
        const code = proto.parseFriendCode(data.code);
        extra.codeHash = code ? proto.toBase64Url(await security.sha256(code)) : '';
      }
      if (path === '/v1/group') {
        extra.groupId = names.accountIdFromDigest(crypto.getRandomValues(new Uint8Array(15)));
      }
      if (path === '/v1/group/code') {
        extra.code = proto.groupCodeFrom(crypto.getRandomValues(new Uint8Array(12)));
        extra.codeHash = proto.toBase64Url(await security.sha256(extra.code));
      }
      if (path === '/v1/group/join') {
        const code = proto.parseGroupCode(data.code);
        extra.codeHash = code ? proto.toBase64Url(await security.sha256(code)) : '';
      }
      if (path === '/v1/room' && method === 'POST') {
        extra.roomId = names.accountIdFromDigest(crypto.getRandomValues(new Uint8Array(15)));
        extra.code = proto.roomCodeFrom(crypto.getRandomValues(new Uint8Array(12)));
        extra.codeHash = proto.toBase64Url(await security.sha256(extra.code));
      }
      if (path === '/v1/room/join') {
        const code = proto.parseRoomCode(data.code);
        extra.codeHash = code ? proto.toBase64Url(await security.sha256(code)) : '';
      }
      if (path === '/v1/room/live') extra.request = request;
      if (path === '/v1/friend-code' && !data.revoke) {
        extra.code = proto.friendCodeFrom(crypto.getRandomValues(new Uint8Array(12)));
        extra.codeHash = proto.toBase64Url(await security.sha256(extra.code));
      }

      // Synchronous from here: this.blocked belongs to this request only.
      this.blocked = null;
      const response = this.ctx.storage.transactionSync(() => {
        this.blocked = null;
        if (!security.useNonce(this, auth.id, request.headers.get(proto.HEADERS.nonce), now)) {
          return fail(401, 'wiederholt', 'Diese Anfrage wurde schon einmal gesendet.');
        }
        const deleting = method === 'DELETE' && path === '/v1/account';
        if (!this.enabled() && !deleting) return fail(503, 'aus', 'Social ist gerade abgeschaltet.');
        if (this.one('SELECT 1 AS x FROM bans WHERE id = ?', auth.id)) {
          return fail(403, 'gesperrt', 'Dieses Konto ist gesperrt.');
        }
        if (method === 'POST' && path === '/v1/account') return accounts.createAccount(this, auth, extra, ip, now);
        const account = this.one('SELECT * FROM accounts WHERE id = ?', auth.id);
        if (!account) return fail(401, 'kein-konto', 'Zu diesem Schlüssel gibt es kein Konto.');
        if (now - account.seen > HOUR) this.run('UPDATE accounts SET seen = ? WHERE id = ?', now, account.id);
        if (!deleting) presence.touchPresence(this, account.id, now);
        return routes.dispatch(this, method, path, account, data, extra, now);
      });
      // 2.8: every TOO_MANY says which limit and when it works again.
      return response.status === 429 && this.blocked ? tooMany(this.blocked, now) : response;
    } catch (error) {
      console.error('social', path, error && error.message);
      return fail(500, 'fehler', 'Serverfehler – bitte später noch einmal.');
    }
  }

  /* --- relation helpers used by the feature modules --------------------- */
  me(account) {
    return {
      id: account.id,
      tag: names.tagOf(account.id),
      name: account.name,
      avatar: account.avatar || '',
      random: Boolean(account.name_random),
      nameChangeAt: account.name_at ? account.name_at + 24 * 60 * 60 * 1000 : 0,
      created: account.created,
    };
  }

  person(row) {
    return {
      id: row.id,
      tag: names.tagOf(row.id),
      name: row.name || 'Unbekannt',
      avatar: row.avatar || '',
    };
  }

  isFriend(a, b) {
    return Boolean(this.one('SELECT 1 AS x FROM friends WHERE a = ? AND b = ?', a, b));
  }

  blockedEither(a, b) {
    return Boolean(this.one('SELECT 1 AS x FROM blocks WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', a, b, b, a));
  }

  friendCount(id) {
    return this.one('SELECT COUNT(*) AS n FROM friends WHERE a = ?', id).n;
  }

  befriend(a, b, now) {
    accounts.befriend(this, a, b, now);
  }

  /* --- S3: room sockets (Hibernation API, see rooms.js) ------------------ */
  async webSocketMessage(ws, message) {
    if (message === 'ping') return ws.send('pong');
    try {
      this.ctx.storage.transactionSync(() => rooms.onMessage(this, ws, message, Date.now()));
    } catch (error) {
      console.error('social room', error && error.message);
    }
    return undefined;
  }

  async webSocketClose(ws, code) {
    try {
      this.ctx.storage.transactionSync(() => rooms.onClose(this, ws, Date.now()));
    } catch (error) {
      console.error('social room close', error && error.message);
    }
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'tschüss');
    } catch {
      /* already closed */
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws, 1011);
  }

  /* --- housekeeping every 10 minutes ------------------------------------ */
  async alarm() {
    const stale = cleanup.run(this, Date.now());
    // Tresore weggeräumter Abgleich-Konten leeren (asynchron, außerhalb der Transaktion).
    for (const id of stale) await sync.wipeVault(this, id);
    await this.ctx.storage.setAlarm(Date.now() + 10 * MIN);
  }
}
