/**
 * Friend codes (S1, 2.1 requests, 2.8 codes for several people).
 *
 * For one person (as before): 24 h, gone after one use. At most 10 open –
 * an 11th pushes out the oldest one.
 * For several people (2.8, `uses` 2–30, `days` 1 or 7): every use counts,
 * the owner sees the counter (GET /v1/friends → `codes`) and can take back a
 * single code (`revoke` + `id`). At most 3 open; a 4th is refused with a
 * message, never silently dropped (it may sit in a Discord post). A used-up
 * code stays listed until it expires, so the counter remains visible; it
 * cannot be redeemed any more.
 *
 * What a use does: like 2.1, it leaves a friend request (column `ask`) –
 * unless the owner picked "ohne Nachfrage annehmen" (`auto`), then both are
 * friends at once (stored as ask = 0, exactly like a 2.0.x code).
 * A code for several people never re-opens a request that already waits –
 * also not a declined one, so declining stays silent and nobody asks twice.
 *
 * Compatibility:
 * - 2.0.x apps send no flags: their codes stay instant for one person; they
 *   redeem every code (ask-codes answer 409 `anfrage-gesendet` with a
 *   readable message, see requests.js).
 * - 2.1–2.7 apps never send `uses`/`auto`: nothing changes for them; the
 *   extra fields in the answers (`id`, `max`, `uses`, `codes`) are ignored.
 * - An older server ignores `uses`/`days`/`auto` – the app notices the
 *   missing `max` and says the code is for one person only.
 *
 * Rate limits: making codes 30/h (new accounts 15/h); redeeming 60/h (30/h)
 * and, separately, 20 wrong or expired codes per hour (10/h) – the brake
 * against guessing; correct codes never count there.
 *
 * All functions run synchronously inside the hub's transaction (src/hub.js).
 */
import proto from '../../../lib/social-protocol.js';
import { json, fail, TOO_MANY } from './http.js';
import * as requests from './requests.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

// [limit, limit for accounts younger than 24 h, window in ms]
export const CODE_RATE = {
  code: [30, 15, HOUR],
  redeem: [60, 30, HOUR],
  redeemMiss: [20, 10, HOUR],
};

/** Additive columns on the S1 table `codes` (also for existing databases). */
export function migrateCodes(hub) {
  const columns = hub.all('PRAGMA table_info(codes)').map((row) => row.name);
  if (!columns.includes('max_uses')) hub.run('ALTER TABLE codes ADD COLUMN max_uses INTEGER NOT NULL DEFAULT 1');
  if (!columns.includes('uses')) hub.run('ALTER TABLE codes ADD COLUMN uses INTEGER NOT NULL DEFAULT 0');
  if (!columns.includes('created')) hub.run('ALTER TABLE codes ADD COLUMN created INTEGER NOT NULL DEFAULT 0');
}

const idOf = (hash) => String(hash).slice(0, 16);

function openMulti(hub, owner, now) {
  return hub.one('SELECT COUNT(*) AS n FROM codes WHERE owner = ? AND max_uses > 1 AND uses < max_uses AND expires > ?', owner, now).n;
}

export function friendCode(hub, account, data, extra, now) {
  if (data.revoke) {
    if (data.id == null) return json({ revoked: hub.run('DELETE FROM codes WHERE owner = ?', account.id) });
    const id = String(data.id);
    if (!proto.CODE_ID_RE.test(id)) return fail(400, 'code', 'Diesen Code gibt es nicht.');
    return json({ revoked: hub.run('DELETE FROM codes WHERE owner = ? AND substr(hash, 1, 16) = ?', account.id, id) });
  }
  const options = proto.friendCodeOptions(data);
  const multi = options.max > 1;
  const maxMulti = proto.LIMITS.openMultiCodes;
  if (multi && openMulti(hub, account.id, now) >= maxMulti) {
    return fail(409, 'zu-viele-codes', `Du hast schon ${maxMulti} offene Codes für mehrere – zieh einen zurück, dann geht ein neuer.`);
  }
  if (!hub.limit(account, 'code', now)) return TOO_MANY();
  if (!multi) {
    hub
      .all('SELECT hash FROM codes WHERE owner = ? AND max_uses <= 1 AND expires > ? ORDER BY expires DESC', account.id, now)
      .slice(proto.LIMITS.openFriendCodes - 1)
      .forEach((row) => hub.run('DELETE FROM codes WHERE hash = ?', row.hash));
  }
  const expires = now + (options.days === 7 ? hub.limits.weekCodeTtlMs : hub.limits.codeTtlMs);
  // 2.1 clients ask for codes that need a "yes"; "ohne Nachfrage" and 2.0.x codes stay instant.
  const ask = data.requests === true && !options.auto ? 1 : 0;
  hub.run(
    'INSERT INTO codes (hash, owner, expires, ask, max_uses, uses, created) VALUES (?, ?, ?, ?, ?, 0, ?)',
    extra.codeHash, account.id, expires, ask, options.max, now
  );
  return json(
    { code: extra.code, id: idOf(extra.codeHash), expires, requests: Boolean(ask), auto: options.auto, max: options.max, uses: 0 },
    201
  );
}

/** One use: a code for one person goes, a code for several counts up (and stays listed until it expires). */
function useCode(hub, row) {
  if (row.max_uses <= 1) hub.run('DELETE FROM codes WHERE hash = ?', row.hash);
  else hub.run('UPDATE codes SET uses = uses + 1 WHERE hash = ?', row.hash);
}

export function redeem(hub, account, data, extra, now) {
  if (!hub.limit(account, 'redeem', now)) return TOO_MANY();
  if (!extra.codeHash) return fail(400, 'code', 'Das ist kein gültiger Freundescode.');
  if (!hub.peek(account, 'redeemMiss', now)) return TOO_MANY();
  const row = hub.one('SELECT hash, owner, expires, ask, max_uses, uses FROM codes WHERE hash = ?', extra.codeHash);
  const gone = () => fail(404, 'code', 'Der Code ist abgelaufen, schon benutzt, zurückgezogen oder ungültig.');
  if (!row || row.expires <= now || row.uses >= row.max_uses) {
    hub.limit(account, 'redeemMiss', now);
    return gone();
  }
  if (row.owner === account.id) return fail(400, 'eigener-code', 'Das ist dein eigener Code.');
  const other = hub.one('SELECT * FROM accounts WHERE id = ?', row.owner);
  if (!other || hub.blockedEither(account.id, other.id)) return gone();
  const multi = row.max_uses > 1;
  if (hub.isFriend(account.id, other.id)) {
    if (!multi) hub.run('DELETE FROM codes WHERE hash = ?', row.hash);
    return json({ friend: hub.person(other), already: true });
  }
  const limit = hub.limits.friends;
  if (hub.friendCount(account.id) >= limit || hub.friendCount(other.id) >= limit) {
    return fail(409, 'voll', `Eine der beiden Freundeslisten ist voll (höchstens ${limit}).`);
  }
  // A code for several people: your request already waits – same answer, no extra use. A declined
  // one stays declined (silent); only a code "ohne Nachfrage" turns a still open request into friends.
  const waiting = multi ? requests.openRequest(hub, account.id, other.id, now) : null;
  if (waiting && (row.ask || waiting.declined)) return requests.pendingAnswer(hub, other, waiting.expires, data);
  // The owner already asked you (or you declined them): redeeming says yes – friends right away.
  if (row.ask && !requests.hasRequest(hub, other.id, account.id, now)) {
    const full = requests.requestBlocked(hub, account, other, now);
    if (full) return full;
    useCode(hub, row);
    return requests.makeRequest(hub, account, other, data, now);
  }
  useCode(hub, row);
  hub.befriend(account.id, other.id, now);
  return json({ friend: hub.person(other) }, 201);
}

/** For GET /v1/friends: your open codes with their counters (never the code itself – the server only has its hash). */
export function listCodes(hub, account, now) {
  return hub
    .all(
      'SELECT hash, expires, ask, max_uses, uses, created FROM codes WHERE owner = ? AND expires > ? ORDER BY created DESC, expires DESC LIMIT 20',
      account.id, now
    )
    .map((row) => ({
      id: idOf(row.hash),
      max: row.max_uses,
      uses: row.uses,
      expires: row.expires,
      requests: Boolean(row.ask),
      created: row.created || 0,
    }));
}
