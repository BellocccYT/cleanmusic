/**
 * Geräte koppeln & Abgleich (docs/PLAN-SYNC.md): Gruppen, Kopplungen und
 * Sitzungen im Hub.
 *
 * Kein Name, kein Passwort: Das erste Gerät legt eine anonyme Abgleich-Gruppe
 * an, weitere Geräte kommen über einen QR-Code bzw. 25-stelligen Code dazu
 * (10 Minuten gültig, einmal nutzbar). Ende-zu-Ende verschlüsselt – der Server
 * speichert nur
 *   - SHA-256 der aus den Codes abgeleiteten Prüfwerte (nie die Codes),
 *   - den mit dem Kopplungs- bzw. Notfall-Code verpackten Datenschlüssel,
 *   - Sitzungen als SHA-256 des Tokens mit Gerätenamen und Zeitpunkten.
 * Die verschlüsselten Datensätze liegen je Gruppe in einer eigenen Durable
 * Object (vault.js), damit eine große Gruppe den Hub nicht bremst.
 *
 * Diese Endpunkte sind nicht ECDSA-signiert wie Social, sondern nutzen ein
 * Bearer-Token (Sitzung) je gekoppeltem Gerät.
 *
 * 2.19: Aus dem Notfall-Code wird die Kontonummer (20 Ziffern, wie bei Mullvad).
 * Für den Server ändert sich nichts – er sieht weiter nur den Prüfwert. Neu ist
 * der freiwillige Zwei-Faktor-Schutz (totp.js) beim Anmelden, beim Tauschen der
 * Nummer und beim Abschalten.
 */
import names from '../../../lib/social-names.js';
import proto from '../../../lib/social-protocol.js';
import sp from '../../../lib/sync-protocol.js';
import { json, fail, TOO_MANY } from './http.js';
import { sha256, ipHash } from './security.js';
import { MIN, HOUR, DAY, INACTIVE_MS } from './config.js';
import * as totp from './totp.js';

export const SYNC_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sync_accounts (id TEXT PRIMARY KEY, rec_wrapped TEXT NOT NULL,
    rec_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, seen INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS sync_accounts_seen ON sync_accounts (seen)',
  `CREATE TABLE IF NOT EXISTS sync_sessions (hash TEXT PRIMARY KEY, account TEXT NOT NULL, device TEXT NOT NULL,
    created INTEGER NOT NULL, seen INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS sync_sessions_account ON sync_sessions (account, seen)',
  'CREATE INDEX IF NOT EXISTS sync_sessions_seen ON sync_sessions (seen)',
  `CREATE TABLE IF NOT EXISTS sync_links (hash TEXT PRIMARY KEY, account TEXT NOT NULL, wrapped TEXT NOT NULL,
    created INTEGER NOT NULL, expires INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS sync_links_account ON sync_links (account, created)',
  'CREATE INDEX IF NOT EXISTS sync_links_expires ON sync_links (expires)',
  ...totp.TOTP_SCHEMA,
];

const SESSION_FAIL = () => fail(401, 'sitzung', 'Dieses Gerät ist nicht mehr gekoppelt – bitte koppel es neu.');
const LINK_FAIL = () => fail(401, 'code', 'Dieser Code stimmt nicht oder wurde schon benutzt.');
const RECOVER_FAIL = () => fail(401, 'code', 'Diese Kontonummer gibt es nicht.');
const b64 = (bytes) => proto.toBase64Url(bytes);

export function syncLimits(env) {
  let test = {};
  try {
    test = env && env.TEST_LIMITS ? JSON.parse(env.TEST_LIMITS) : {};
  } catch {
    test = {};
  }
  return {
    accountsPerIp: Number(test.syncAccountsPerIp) || 3,
    redeemPerIp: Number(test.syncRedeemPerIp) || 20,
    recoverPerIp: Number(test.syncRecoverPerIp) || 10,
    linksPerHour: Number(test.syncLinksPerHour) || 20,
    linksOpen: Number(test.syncLinksOpen) || sp.LIMITS.linksOpen,
    linkTtlMs: Number(test.syncLinkTtlMs) || sp.LIMITS.linkTtlMs,
    sessionTtlMs: Number(test.syncSessionTtlMs) || sp.LIMITS.sessionTtlMs,
    sessions: Number(test.syncSessions) || sp.LIMITS.sessions,
  };
}

export function enabled(hub) {
  return hub.env.SYNC_ENABLED !== 'false' && hub.meta('sync') !== '0';
}

function vaultStub(hub, accountId) {
  const namespace = hub.env.LOCAL_DEV === 'true' ? hub.env.VAULT : hub.env.VAULT.jurisdiction('eu');
  return namespace.get(namespace.idFromName(`v:${accountId}`));
}

async function callVault(hub, accountId, action, payload) {
  const response = await vaultStub(hub, accountId).fetch(`https://vault.internal/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  return { status: response.status, data: await response.json() };
}

export async function wipeVault(hub, accountId) {
  try {
    await callVault(hub, accountId, 'wipe', {});
  } catch (error) {
    console.error('sync wipe', error && error.message);
  }
}

/** SHA-256 eines 32-Byte-Schlüssels (base64url) – so findet der Server Kopplung/Gruppe. */
async function keyHash(text) {
  try {
    const bytes = proto.fromBase64Url(text);
    return bytes.length === 32 ? b64(await sha256(bytes)) : '';
  } catch {
    return '';
  }
}

function newToken() {
  return b64(crypto.getRandomValues(new Uint8Array(32)));
}

function sessionId(hash) {
  return String(hash).slice(0, 12);
}

function addSession(hub, accountId, tokenHash, device, now, limits) {
  hub.run(
    'INSERT INTO sync_sessions (hash, account, device, created, seen) VALUES (?, ?, ?, ?, ?)',
    tokenHash,
    accountId,
    device,
    now,
    now
  );
  // Höchstens N Geräte: die am längsten unbenutzten fallen weg.
  const extra = hub.all(
    'SELECT hash FROM sync_sessions WHERE account = ? ORDER BY seen DESC, created DESC LIMIT -1 OFFSET ?',
    accountId,
    limits.sessions
  );
  extra.forEach((row) => hub.run('DELETE FROM sync_sessions WHERE hash = ?', row.hash));
}

function accountInfo(hub, row) {
  return { created: row.created, ...totp.info(hub, row.id) };
}

function loadSession(hub, tokenHash, now, limits) {
  const session = hub.one('SELECT * FROM sync_sessions WHERE hash = ?', tokenHash);
  if (!session) return null;
  if (now - session.seen > limits.sessionTtlMs) {
    hub.run('DELETE FROM sync_sessions WHERE hash = ?', tokenHash);
    return null;
  }
  const account = hub.one('SELECT * FROM sync_accounts WHERE id = ?', session.account);
  if (!account) {
    hub.run('DELETE FROM sync_sessions WHERE hash = ?', tokenHash);
    return null;
  }
  if (now - session.seen > HOUR) hub.run('UPDATE sync_sessions SET seen = ? WHERE hash = ?', now, tokenHash);
  if (now - account.seen > HOUR) hub.run('UPDATE sync_accounts SET seen = ? WHERE id = ?', now, account.id);
  return { session, account };
}

/** Neue Sitzung für ein Gerät: Token einmal im Klartext zurück, gespeichert nur der Hash. */
async function issueToken() {
  const token = newToken();
  return { token, tokenHash: b64(await sha256(token)) };
}

function parseBody(text) {
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function bearer(request) {
  return (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
}

/** Einstieg aus hub.fetch für alle /v1/sync/*-Pfade. */
export async function handle(hub, request, method, path, now) {
  const ep = sp.endpoint(method, path);
  if (!ep) return fail(404, 'unbekannt', 'Diese Adresse gibt es nicht.');
  if (!enabled(hub)) return fail(503, 'aus', 'Der Abgleich ist gerade abgeschaltet.');
  const limits = syncLimits(hub.env);

  const ip = await ipHash(hub, request.headers.get('cm-ip') || 'unbekannt', now);
  if (!hub.ctx.storage.transactionSync(() => hub.hit(`ip:${ip}:sync`, 600, 10 * MIN, now))) return TOO_MANY();

  const max = path === '/v1/sync/push' ? sp.LIMITS.pushBodyChars : sp.LIMITS.bodyChars;
  if (Number(request.headers.get('content-length') || 0) > max) return fail(413, 'zu-gross', 'Die Anfrage ist zu groß.');
  const text = method === 'GET' ? '' : await request.text();
  if (text.length > max) return fail(413, 'zu-gross', 'Die Anfrage ist zu groß.');
  const data = parseBody(text);
  if (!data) return fail(400, 'json', 'Die Anfrage ist kein gültiges JSON.');

  if (ep.auth === 'public') {
    switch (path) {
      case '/v1/sync/create':
        return create(hub, data, ip, now, limits);
      case '/v1/sync/link/redeem':
        return redeem(hub, data, ip, now, limits);
      case '/v1/sync/recover':
        return recover(hub, data, ip, now, limits);
      default:
        return fail(404, 'unbekannt', 'Diese Adresse gibt es nicht.');
    }
  }

  const token = bearer(request);
  if (!sp.validKey(token)) return SESSION_FAIL();
  const tokenHash = b64(await sha256(token));
  const auth = hub.ctx.storage.transactionSync(() => loadSession(hub, tokenHash, now, limits));
  if (!auth) return SESSION_FAIL();
  const accountId = auth.account.id;

  switch (path) {
    case '/v1/sync/link':
      return createLink(hub, accountId, data, now, limits);
    case '/v1/sync/link/cancel': {
      const removed = hub.ctx.storage.transactionSync(() => hub.run('DELETE FROM sync_links WHERE account = ?', accountId));
      return json({ ok: true, removed });
    }
    case '/v1/sync/recovery':
      return rotateRecovery(hub, accountId, data, now);
    case '/v1/sync/logout':
      hub.ctx.storage.transactionSync(() => hub.run('DELETE FROM sync_sessions WHERE hash = ?', tokenHash));
      return json({ ok: true });
    case '/v1/sync/sessions':
      return json({
        account: accountInfo(hub, auth.account),
        sessions: hub
          .all('SELECT hash, device, created, seen FROM sync_sessions WHERE account = ? ORDER BY seen DESC', accountId)
          .map((row) => ({
            id: sessionId(row.hash),
            device: row.device,
            created: row.created,
            seen: row.seen,
            current: row.hash === tokenHash,
          })),
        links: hub.one('SELECT COUNT(*) AS n FROM sync_links WHERE account = ? AND expires > ?', accountId, now).n,
      });
    case '/v1/sync/session/revoke': {
      const id = String(data.id || '');
      if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return fail(400, 'id', 'Unbekanntes Gerät.');
      const removed = hub.ctx.storage.transactionSync(() => {
        const rows = hub.all('SELECT hash FROM sync_sessions WHERE account = ?', accountId);
        const row = rows.find((item) => sessionId(item.hash) === id);
        if (!row) return 0;
        return hub.run('DELETE FROM sync_sessions WHERE hash = ?', row.hash);
      });
      if (!removed) return fail(404, 'id', 'Dieses Gerät ist nicht (mehr) gekoppelt.');
      return json({ ok: true, current: sessionId(tokenHash) === id });
    }
    case '/v1/sync/totp/start':
      return totp.start(hub, accountId, now);
    case '/v1/sync/totp/confirm':
      return totp.confirm(hub, accountId, data, now);
    case '/v1/sync/totp/off':
      return totp.off(hub, accountId, data, now);
    case '/v1/sync/delete':
      return deleteAccount(hub, accountId, data, now);
    case '/v1/sync/pull': {
      const url = new URL(request.url);
      const since = Math.max(0, Math.trunc(Number(url.searchParams.get('since')) || 0));
      const limit = Math.min(sp.LIMITS.pullRecords, Math.max(1, Math.trunc(Number(url.searchParams.get('limit')) || sp.LIMITS.pullRecords)));
      const result = await callVault(hub, accountId, 'pull', { since, limit, now });
      return json(result.data, result.status);
    }
    case '/v1/sync/push': {
      if (!Array.isArray(data.records)) return fail(400, 'form', 'Es fehlen die Datensätze.');
      if (data.records.length > sp.LIMITS.pushRecords) {
        return fail(400, 'zu-viele', `Höchstens ${sp.LIMITS.pushRecords} Datensätze auf einmal.`);
      }
      const result = await callVault(hub, accountId, 'push', { records: data.records, now });
      return json(result.data, result.status);
    }
    default:
      return fail(404, 'unbekannt', 'Diese Adresse gibt es nicht.');
  }
}

/* --- öffentliche Endpunkte --------------------------------------------- */

/** Abgleich einschalten: neue, anonyme Gruppe mit Notfall-Code (Proof-of-Work wie Social). */
async function create(hub, data, ip, now, limits) {
  if (!sp.validKey(data.recoveryAuth) || !sp.validWrapped(data.recoveryWrapped)) {
    return fail(400, 'schluessel', 'Ungültiger Notfall-Schlüssel.');
  }
  const pow = data.pow && typeof data.pow === 'object' ? data.pow : {};
  const counter = Number(pow.counter);
  const day = String(pow.day || '');
  const powOk =
    proto.powDayOk(day, now) &&
    Number.isSafeInteger(counter) &&
    counter >= 0 &&
    proto.leadingZeroBits(await sha256(proto.powInput(`sync:${data.recoveryAuth}`, day, counter))) >= hub.powBits();
  if (!powOk) return fail(400, 'pow', 'Die Rechenaufgabe stimmt nicht – bitte noch einmal versuchen.');

  const recHash = await keyHash(data.recoveryAuth);
  const { token, tokenHash } = await issueToken();
  const id = names.accountIdFromDigest(crypto.getRandomValues(new Uint8Array(15)));
  const device = sp.cleanDevice(data.device);

  return hub.ctx.storage.transactionSync(() => {
    if (!hub.hit(`ip:${ip}:screate`, limits.accountsPerIp, DAY, now)) {
      return fail(429, 'zu-oft', 'Von diesem Netz wurde heute schon oft ein Abgleich eingeschaltet.');
    }
    if (hub.one('SELECT 1 AS x FROM sync_accounts WHERE rec_hash = ?', recHash)) {
      return fail(409, 'code-vergeben', 'Diesen Notfall-Code gibt es schon – bitte noch einmal versuchen.');
    }
    hub.run(
      'INSERT INTO sync_accounts (id, rec_wrapped, rec_hash, created, seen) VALUES (?, ?, ?, ?, ?)',
      id,
      data.recoveryWrapped,
      recHash,
      now,
      now
    );
    addSession(hub, id, tokenHash, device, now, limits);
    return json({ ok: true, token, session: sessionId(tokenHash), account: { created: now } }, 201);
  });
}

/** Neues Gerät löst einen Kopplungs-Code ein (einmalig) und bekommt den verpackten Datenschlüssel. */
async function redeem(hub, data, ip, now, limits) {
  if (!sp.validKey(data.linkAuth)) return LINK_FAIL();
  const hash = await keyHash(data.linkAuth);
  const { token, tokenHash } = await issueToken();
  const device = sp.cleanDevice(data.device);
  return hub.ctx.storage.transactionSync(() => {
    if (!hub.hit(`ip:${ip}:sredeem`, limits.redeemPerIp, 15 * MIN, now)) {
      return fail(429, 'zu-oft', 'Zu viele Versuche – bitte warte eine Viertelstunde.');
    }
    const link = hub.one('SELECT * FROM sync_links WHERE hash = ?', hash);
    if (!link) return LINK_FAIL();
    // Einmal nutzbar: auch ein abgelaufener Code ist danach weg.
    hub.run('DELETE FROM sync_links WHERE hash = ?', hash);
    if (link.expires <= now) {
      return fail(410, 'abgelaufen', 'Der Code ist abgelaufen – lass dir auf dem anderen Gerät einen neuen zeigen.');
    }
    const account = hub.one('SELECT * FROM sync_accounts WHERE id = ?', link.account);
    if (!account) return LINK_FAIL();
    addSession(hub, account.id, tokenHash, device, now, limits);
    hub.run('UPDATE sync_accounts SET seen = ? WHERE id = ?', now, account.id);
    return json({
      ok: true,
      token,
      session: sessionId(tokenHash),
      account: accountInfo(hub, account),
      wrapped: link.wrapped,
    });
  });
}

/** Anmelden mit der Kontonummer (früher: Notfall-Code) – mit 2FA zusätzlich ein Code. */
async function recover(hub, data, ip, now, limits) {
  if (!sp.validKey(data.recoveryAuth)) return RECOVER_FAIL();
  const recHash = await keyHash(data.recoveryAuth);
  const { token, tokenHash } = await issueToken();
  const device = sp.cleanDevice(data.device);
  const known = hub.one('SELECT id FROM sync_accounts WHERE rec_hash = ?', recHash);
  const second = await totp.prepare(hub, known && known.id, data.otp, now);
  return hub.ctx.storage.transactionSync(() => {
    if (!hub.hit(`ip:${ip}:srecover`, limits.recoverPerIp, 15 * MIN, now)) {
      return fail(429, 'zu-oft', 'Zu viele Versuche – bitte warte eine Viertelstunde.');
    }
    const account = hub.one('SELECT * FROM sync_accounts WHERE rec_hash = ?', recHash);
    if (!account) return RECOVER_FAIL();
    const wrong = totp.check(hub, account.id, second, now);
    if (wrong) return wrong;
    addSession(hub, account.id, tokenHash, device, now, limits);
    hub.run('UPDATE sync_accounts SET seen = ? WHERE id = ?', now, account.id);
    return json({
      ok: true,
      token,
      session: sessionId(tokenHash),
      account: accountInfo(hub, account),
      recoveryWrapped: account.rec_wrapped,
    });
  });
}

/* --- mit Sitzung -------------------------------------------------------- */

/** „Gerät hinzufügen“: legt eine Kopplung an (QR-Code); die neueste verdrängt die älteste. */
async function createLink(hub, accountId, data, now, limits) {
  if (!sp.validKey(data.linkAuth) || !sp.validWrapped(data.wrapped)) {
    return fail(400, 'schluessel', 'Ungültiger Kopplungs-Schlüssel.');
  }
  const hash = await keyHash(data.linkAuth);
  return hub.ctx.storage.transactionSync(() => {
    if (!hub.hit(`k:${accountId}:slink`, limits.linksPerHour, HOUR, now)) {
      return fail(429, 'zu-oft', 'Zu viele Kopplungs-Codes in kurzer Zeit – bitte warte etwas.');
    }
    if (hub.one('SELECT 1 AS x FROM sync_links WHERE hash = ?', hash)) {
      return fail(409, 'code-vergeben', 'Diesen Code gibt es schon – bitte einen neuen erzeugen.');
    }
    hub.run('DELETE FROM sync_links WHERE account = ? AND expires <= ?', accountId, now);
    const open = hub.all('SELECT hash FROM sync_links WHERE account = ? ORDER BY created DESC, rowid DESC', accountId);
    open.slice(limits.linksOpen - 1).forEach((row) => hub.run('DELETE FROM sync_links WHERE hash = ?', row.hash));
    const expires = now + limits.linkTtlMs;
    hub.run(
      'INSERT INTO sync_links (hash, account, wrapped, created, expires) VALUES (?, ?, ?, ?, ?)',
      hash,
      accountId,
      data.wrapped,
      now,
      expires
    );
    return json({ ok: true, expires }, 201);
  });
}

/** Neue Kontonummer; die alte gilt danach nicht mehr. */
async function rotateRecovery(hub, accountId, data, now) {
  if (!sp.validKey(data.recoveryAuth) || !sp.validWrapped(data.recoveryWrapped)) {
    return fail(400, 'schluessel', 'Ungültiger Notfall-Schlüssel.');
  }
  const recHash = await keyHash(data.recoveryAuth);
  const second = await totp.prepare(hub, accountId, data.otp, now);
  return hub.ctx.storage.transactionSync(() => {
    if (!hub.hit(`k:${accountId}:srec`, 10, HOUR, now)) return TOO_MANY();
    const wrong = totp.check(hub, accountId, second, now);
    if (wrong) return wrong;
    const other = hub.one('SELECT id FROM sync_accounts WHERE rec_hash = ?', recHash);
    if (other && other.id !== accountId) {
      return fail(409, 'code-vergeben', 'Diesen Notfall-Code gibt es schon – bitte noch einmal versuchen.');
    }
    hub.run('UPDATE sync_accounts SET rec_wrapped = ?, rec_hash = ? WHERE id = ?', data.recoveryWrapped, recHash, accountId);
    return json({ ok: true });
  });
}

async function deleteAccount(hub, accountId, data, now) {
  if (data.confirm !== 'loeschen') return fail(400, 'bestaetigen', 'Bitte bestätige das Löschen.');
  const removed = hub.ctx.storage.transactionSync(() => {
    if (!hub.hit(`k:${accountId}:sdel`, 10, HOUR, now)) return TOO_MANY();
    removeAccountRows(hub, accountId);
    return true;
  });
  if (removed !== true) return removed;
  await wipeVault(hub, accountId);
  return json({ ok: true, deleted: true });
}

function removeAccountRows(hub, accountId) {
  hub.run('DELETE FROM sync_links WHERE account = ?', accountId);
  hub.run('DELETE FROM sync_sessions WHERE account = ?', accountId);
  totp.remove(hub, accountId);
  hub.run('DELETE FROM sync_accounts WHERE id = ?', accountId);
}

/**
 * Aufräumen (im 10-Minuten-Job, synchron): abgelaufene Kopplungen und
 * Sitzungen sowie Gruppen, die 12 Monate nicht benutzt wurden. Gibt die
 * Gruppen-IDs zurück, deren Tresor der Alarm danach leert.
 */
export function cleanupSync(hub, now) {
  const limits = syncLimits(hub.env);
  hub.run('DELETE FROM sync_links WHERE expires <= ?', now);
  totp.cleanup(hub, now);
  hub.run('DELETE FROM sync_sessions WHERE seen < ?', now - limits.sessionTtlMs);
  const stale = hub.all('SELECT id FROM sync_accounts WHERE seen < ? LIMIT 100', now - INACTIVE_MS).map((row) => row.id);
  stale.forEach((id) => removeAccountRows(hub, id));
  return stale;
}
