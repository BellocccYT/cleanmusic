/**
 * Zwei-Faktor-Schutz für das CleanMusic-Konto (docs/PLAN-SYNC.md, „Konto“).
 *
 * Wer die Kontonummer kennt, braucht zusätzlich einen Code aus der
 * Authenticator-App (oder einen Ersatz-Code), um ein neues Gerät anzumelden,
 * die Kontonummer zu tauschen oder den Schutz abzuschalten. Schon angemeldete
 * Geräte gleichen ohne Code weiter ab.
 *
 * Gespeichert je Konto: das TOTP-Geheimnis (muss der Server zum Prüfen
 * kennen), der zuletzt benutzte Zeitschritt (kein Code gilt zweimal) und die
 * Ersatz-Codes nur als SHA-256.
 *
 * Krypto läuft asynchron, die Datenbank synchron: `prepare` rechnet vorher
 * aus, was gültig wäre, `check` vergleicht innerhalb der Transaktion.
 */
import proto from '../../../lib/social-protocol.js';
import totp from '../../../lib/totp.js';
import { json, fail } from './http.js';
import { sha256 } from './security.js';
import { MIN, HOUR, DAY } from './config.js';

export const TOTP_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sync_totp (account TEXT PRIMARY KEY, secret TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0,
    last INTEGER NOT NULL DEFAULT 0, backup TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL)`,
];

const BACKUP_CODES = 8;
// Nur Fehlversuche zählen. 20 am Tag × 3 gültige Codes von einer Million:
// Raten lohnt sich auch mit bekannter Kontonummer nicht.
const TRIES = { short: 5, shortMs: 15 * MIN, day: 20 };
const SETUP_MS = HOUR;

const b64 = (bytes) => proto.toBase64Url(bytes);
const hashCode = async (code) => b64(await sha256(`cm-2fa-backup:${code}`));

const NEEDED = () => fail(401, 'zweifaktor', 'Bitte gib den Code aus deiner Authenticator-App ein.');
const WRONG = () => fail(401, 'zweifaktor-falsch', 'Dieser Code stimmt nicht oder ist abgelaufen.');
const LOCKED = () => fail(429, 'zweifaktor-gesperrt', 'Zu viele falsche Codes – bitte warte eine Viertelstunde.');

function row(hub, accountId) {
  return accountId ? hub.one('SELECT * FROM sync_totp WHERE account = ?', accountId) : null;
}

function backupHashes(entry) {
  try {
    const list = JSON.parse(entry.backup);
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function info(hub, accountId) {
  const entry = row(hub, accountId);
  const on = Boolean(entry && entry.confirmed);
  return { totp: on, backupCodes: on ? backupHashes(entry).length : 0 };
}

export function remove(hub, accountId) {
  hub.run('DELETE FROM sync_totp WHERE account = ?', accountId);
}

export async function prepare(hub, accountId, input, now) {
  const given = totp.clean(input);
  const entry = row(hub, accountId);
  return {
    given,
    secret: entry ? entry.secret : '',
    valid: given && given.kind === 'app' && entry ? await totp.validCodes(entry.secret, now) : [],
    hash: given && given.kind === 'backup' ? await hashCode(given.code) : '',
  };
}

function free(hub, bucket, limit, windowMs, now) {
  const found = hub.one('SELECT n FROM limits WHERE bucket = ?', `${bucket}:${Math.floor(now / windowMs)}`);
  return !found || found.n < limit;
}

/** null = in Ordnung (oder kein 2FA an), sonst die Antwort mit dem Fehler. Synchron. */
export function check(hub, accountId, prepared, now, options = {}) {
  const entry = row(hub, accountId);
  if (!entry || (!entry.confirmed && !options.setup)) return null;
  if (!prepared.given) return NEEDED();
  const short = `k:${accountId}:otp`;
  const daily = `k:${accountId}:otpday`;
  if (!free(hub, short, TRIES.short, TRIES.shortMs, now) || !free(hub, daily, TRIES.day, DAY, now)) return LOCKED();

  if (prepared.given.kind === 'app' && prepared.secret === entry.secret) {
    const used = totp.match(prepared.valid, prepared.given.code, entry.last);
    if (used) {
      hub.run('UPDATE sync_totp SET last = ? WHERE account = ?', used, accountId);
      return null;
    }
  } else if (prepared.given.kind === 'backup' && entry.confirmed) {
    const hashes = backupHashes(entry);
    if (hashes.includes(prepared.hash)) {
      hub.run('UPDATE sync_totp SET backup = ? WHERE account = ?', JSON.stringify(hashes.filter((item) => item !== prepared.hash)), accountId);
      return null;
    }
  }
  hub.hit(short, TRIES.short, TRIES.shortMs, now);
  hub.hit(daily, TRIES.day, DAY, now);
  return WRONG();
}

/** Schritt 1: neues Geheimnis für den QR-Code; gilt erst nach der Bestätigung. */
export function start(hub, accountId, now) {
  const secret = totp.base32(crypto.getRandomValues(new Uint8Array(totp.SECRET_BYTES)));
  return hub.ctx.storage.transactionSync(() => {
    if (!hub.hit(`k:${accountId}:otpnew`, 10, HOUR, now)) {
      return fail(429, 'zu-oft', 'Zu viele Versuche – bitte warte etwas.');
    }
    const entry = row(hub, accountId);
    if (entry && entry.confirmed) return fail(409, 'zweifaktor-an', 'Der Zwei-Faktor-Schutz ist schon an.');
    remove(hub, accountId);
    hub.run('INSERT INTO sync_totp (account, secret, created) VALUES (?, ?, ?)', accountId, secret, now);
    return json({ ok: true, secret }, 201);
  });
}

/** Schritt 2: ein Code aus der App bestätigt das Geheimnis; Antwort mit den Ersatz-Codes (einmalig). */
export async function confirm(hub, accountId, data, now) {
  const prepared = await prepare(hub, accountId, data.otp, now);
  const codes = Array.from({ length: BACKUP_CODES }, () => totp.backupFrom(crypto.getRandomValues(new Uint8Array(totp.BACKUP_CHARS))));
  const hashes = await Promise.all(codes.map(hashCode));
  return hub.ctx.storage.transactionSync(() => {
    const entry = row(hub, accountId);
    if (!entry) return fail(409, 'zweifaktor-fehlt', 'Bitte richte den Zwei-Faktor-Schutz neu ein.');
    if (entry.confirmed) return fail(409, 'zweifaktor-an', 'Der Zwei-Faktor-Schutz ist schon an.');
    if (now - entry.created > SETUP_MS) {
      remove(hub, accountId);
      return fail(409, 'zweifaktor-fehlt', 'Bitte richte den Zwei-Faktor-Schutz neu ein.');
    }
    const wrong = check(hub, accountId, prepared, now, { setup: true });
    if (wrong) return wrong;
    hub.run('UPDATE sync_totp SET confirmed = ?, backup = ? WHERE account = ?', now, JSON.stringify(hashes), accountId);
    return json({ ok: true, backup: codes.map(totp.formatBackup) });
  });
}

/** Abschalten – nur mit gültigem Code, damit ein geliehenes Gerät nicht reicht. */
export async function off(hub, accountId, data, now) {
  const prepared = await prepare(hub, accountId, data.otp, now);
  return hub.ctx.storage.transactionSync(() => {
    const wrong = check(hub, accountId, prepared, now);
    if (wrong) return wrong;
    remove(hub, accountId);
    return json({ ok: true });
  });
}

export function cleanup(hub, now) {
  hub.run('DELETE FROM sync_totp WHERE confirmed = 0 AND created < ?', now - SETUP_MS);
}
