/**
 * Account lifecycle and the everyday social actions: profile/name, friend
 * codes, friends list, activity, reactions, reports and blocking.
 *
 * Every handler runs synchronously inside the hub's transaction and only uses
 * the hub's SQL/limit helpers (same pattern as groups.js, rooms.js, …).
 */
import names from '../../../lib/social-names.js';
import proto from '../../../lib/social-protocol.js';
import { json, fail, TOO_MANY } from './http.js';
import * as requests from './requests.js';
import * as presence from './presence.js';
import * as rooms from './rooms.js';
import * as groups from './groups.js';
import { DAY, INBOX_MAX, NAME_REPORTS } from './config.js';

export function befriend(hub, a, b, now) {
  hub.run(
    'INSERT INTO friends (a, b, since) VALUES (?, ?, ?), (?, ?, ?) ON CONFLICT (a, b) DO NOTHING',
    a,
    b,
    now,
    b,
    a,
    now
  );
  requests.forgetRequests(hub, a, b);
}

export function unfriend(hub, a, b) {
  hub.run('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', a, b, b, a);
  hub.run(
    'DELETE FROM reactions WHERE (to_id = ? AND from_id = ?) OR (to_id = ? AND from_id = ?)',
    a,
    b,
    b,
    a
  );
}

export function createAccount(hub, auth, extra, ip, now) {
  const existing = hub.one('SELECT * FROM accounts WHERE id = ?', auth.id);
  if (existing) return json({ account: hub.me(existing), created: false });
  if (!extra.pow) return fail(400, 'pow', 'Der Rechennachweis fehlt oder stimmt nicht.');
  if (!hub.hit(`ip:${ip}:account`, hub.limits.accountsPerIp, DAY, now)) {
    return fail(429, 'zu-viele-konten', 'Aus diesem Netz wurden heute schon genug Konten angelegt.');
  }
  hub.run(
    'INSERT INTO accounts (id, pubkey, name, name_random, name_at, created, seen) VALUES (?, ?, ?, 1, 0, ?, ?)',
    auth.id,
    auth.key,
    names.randomName(),
    now,
    now
  );
  return json(
    { account: hub.me(hub.one('SELECT * FROM accounts WHERE id = ?', auth.id)), created: true },
    201
  );
}

export function setName(hub, account, data, now) {
  if (data.random) {
    if (!hub.limit(account, 'random', now)) return TOO_MANY();
    const name = names.randomName();
    hub.run('UPDATE accounts SET name = ?, name_random = 1 WHERE id = ?', name, account.id);
    return json({ account: hub.me(Object.assign({}, account, { name, name_random: 1 })) });
  }
  const check = names.checkName(data.name);
  if (!check.ok) return fail(400, 'name', check.reason);
  if (account.name_at && now - account.name_at < DAY) {
    return fail(429, 'name-tag', 'Deinen eigenen Namen kannst du einmal pro Tag ändern.');
  }
  hub.run(
    'UPDATE accounts SET name = ?, name_random = 0, name_at = ? WHERE id = ?',
    check.name,
    now,
    account.id
  );
  return json({
    account: hub.me(Object.assign({}, account, { name: check.name, name_random: 0, name_at: now })),
  });
}

export function friendCode(hub, account, data, extra, now) {
  if (data.revoke) return json({ revoked: hub.run('DELETE FROM codes WHERE owner = ?', account.id) });
  if (!hub.limit(account, 'code', now)) return TOO_MANY();
  const open = hub.all('SELECT hash FROM codes WHERE owner = ? AND expires > ? ORDER BY expires DESC', account.id, now);
  open.slice(proto.LIMITS.openCodes - 1).forEach((row) => hub.run('DELETE FROM codes WHERE hash = ?', row.hash));
  const expires = now + hub.limits.codeTtlMs;
  // 2.1 clients ask for codes that need a "yes" (friend requests); 2.0.x codes stay instant.
  const ask = data.requests === true ? 1 : 0;
  hub.run('INSERT INTO codes (hash, owner, expires, ask) VALUES (?, ?, ?, ?)', extra.codeHash, account.id, expires, ask);
  return json({ code: extra.code, expires, requests: Boolean(ask) }, 201);
}

export function redeem(hub, account, data, extra, now) {
  if (!hub.limit(account, 'redeem', now)) return TOO_MANY();
  if (!extra.codeHash) return fail(400, 'code', 'Das ist kein gültiger Freundescode.');
  const row = hub.one('SELECT hash, owner, expires, ask FROM codes WHERE hash = ?', extra.codeHash);
  const gone = () => fail(404, 'code', 'Der Code ist abgelaufen, schon benutzt oder ungültig.');
  if (!row || row.expires <= now) return gone();
  if (row.owner === account.id) return fail(400, 'eigener-code', 'Das ist dein eigener Code.');
  const other = hub.one('SELECT * FROM accounts WHERE id = ?', row.owner);
  if (!other || hub.blockedEither(account.id, other.id)) return gone();
  if (hub.isFriend(account.id, other.id)) {
    hub.run('DELETE FROM codes WHERE hash = ?', extra.codeHash);
    return json({ friend: hub.person(other), already: true });
  }
  if (
    hub.friendCount(account.id) >= hub.limits.friends ||
    hub.friendCount(other.id) >= hub.limits.friends
  ) {
    return fail(409, 'voll', `Eine der beiden Freundeslisten ist voll (höchstens ${hub.limits.friends}).`);
  }
  const asked = requests.redeemAsRequest(hub, account, other, row, data, now);
  if (asked) return asked;
  befriend(hub, account.id, other.id, now);
  hub.run('DELETE FROM codes WHERE hash = ?', extra.codeHash);
  return json({ friend: hub.person(other) }, 201);
}

export function removeFriend(hub, account, data, now) {
  const id = String(data.id || '');
  if (!names.validId(id)) return fail(400, 'id', 'Unbekannte Person.');
  if (!hub.limit(account, 'remove', now)) return TOO_MANY();
  unfriend(hub, account.id, id);
  return json({ ok: true });
}

export function friends(hub, account, now) {
  if (!hub.limit(account, 'friends', now)) return TOO_MANY();
  const since = now - hub.limits.activityTtlMs;
  const list = hub
    .all(
      `SELECT a.id, a.name, f.since, act.ref, act.playing, act.at, p.at AS online FROM friends f
       JOIN accounts a ON a.id = f.b
       LEFT JOIN activity act ON act.id = a.id AND act.at > ?
       LEFT JOIN presence p ON p.id = a.id AND p.at > ?
       WHERE f.a = ? ORDER BY a.name`,
      since,
      now - hub.limits.onlineTtlMs,
      account.id
    )
    .map((row) =>
      Object.assign(hub.person(row), {
        since: row.since,
        online: Boolean(row.online),
        activity: row.ref ? { ref: JSON.parse(row.ref), playing: Boolean(row.playing), at: row.at } : null,
      })
    );
  const reactions = hub
    .all(
      `SELECT r.from_id, r.emoji, r.title, r.at, a.name FROM reactions r JOIN accounts a ON a.id = r.from_id
       WHERE r.to_id = ? AND r.at > ? ORDER BY r.at DESC LIMIT 50`,
      account.id,
      now - proto.LIMITS.reactionTtlMs
    )
    .map((row) => ({
      from: hub.person({ id: row.from_id, name: row.name }),
      emoji: row.emoji,
      title: row.title,
      at: row.at,
    }));
  const blocked = hub
    .all(
      'SELECT b.b AS id, a.name FROM blocks b LEFT JOIN accounts a ON a.id = b.b WHERE b.a = ? ORDER BY b.at DESC LIMIT 200',
      account.id
    )
    .map((row) => hub.person(row));
  const me = Object.assign(hub.me(account), { showOnline: presence.showsOnline(hub, account.id) });
  return json(Object.assign({ me, friends: list, reactions, blocked, now }, requests.listRequests(hub, account, now)));
}

export function activity(hub, account, data, now) {
  if (data.clear) {
    hub.run('DELETE FROM activity WHERE id = ?', account.id);
    return json({ ok: true, cleared: true });
  }
  const ref = proto.cleanRef(data.ref);
  if (!ref) {
    return fail(400, 'ref', 'Dieser Titel lässt sich nicht teilen (lokale Dateien und Radio bleiben bei dir).');
  }
  if (!hub.limit(account, 'activity', now)) return TOO_MANY();
  hub.run(
    `INSERT INTO activity (id, ref, playing, at) VALUES (?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET ref = excluded.ref, playing = excluded.playing, at = excluded.at`,
    account.id,
    JSON.stringify(ref),
    data.playing === false ? 0 : 1,
    now
  );
  return json({ ok: true, expires: now + hub.limits.activityTtlMs });
}

export function react(hub, account, data, now) {
  const to = String(data.to || '');
  if (!proto.EMOJIS.includes(data.emoji)) return fail(400, 'emoji', 'Diese Reaktion gibt es nicht.');
  if (!hub.isFriend(account.id, to)) return fail(404, 'kein-freund', 'Diese Person ist nicht in deiner Freundesliste.');
  const act = hub.one('SELECT ref FROM activity WHERE id = ? AND at > ?', to, now - hub.limits.activityTtlMs);
  if (!act) return fail(409, 'keine-aktivitaet', 'Dein Freund hört gerade nichts.');
  if (!hub.limit(account, 'react', now) || !hub.hit(`pair:${account.id}:${to}`, 10, 10 * 60 * 1000, now)) {
    return TOO_MANY();
  }
  const title = String(JSON.parse(act.ref).title || '').slice(0, 80);
  hub.run(
    'INSERT INTO reactions (to_id, from_id, emoji, title, at) VALUES (?, ?, ?, ?, ?)',
    to,
    account.id,
    data.emoji,
    title,
    now
  );
  hub.run(
    'DELETE FROM reactions WHERE to_id = ? AND rid NOT IN (SELECT rid FROM reactions WHERE to_id = ? ORDER BY at DESC LIMIT ?)',
    to,
    to,
    INBOX_MAX
  );
  return json({ ok: true });
}

export function report(hub, account, data, now) {
  const target = String(data.id || '');
  const reason = String(data.reason || '');
  if (!proto.REPORT_REASONS.includes(reason)) return fail(400, 'grund', 'Bitte einen Grund wählen.');
  if (!names.validId(target) || target === account.id) return fail(400, 'id', 'Unbekannte Person.');
  const known =
    hub.isFriend(account.id, target) ||
    hub.one('SELECT 1 AS x FROM blocks WHERE a = ? AND b = ?', account.id, target) ||
    requests.hasRequest(hub, target, account.id, now);
  if (!known) return fail(404, 'kein-freund', 'Melden geht nur für Freunde, Anfragen und Blockierte.');
  if (!hub.limit(account, 'report', now)) return TOO_MANY();
  hub.run(
    `INSERT INTO reports (reporter, target, reason, at) VALUES (?, ?, ?, ?)
     ON CONFLICT (reporter, target) DO UPDATE SET reason = excluded.reason, at = excluded.at`,
    account.id,
    target,
    reason,
    now
  );
  let renamed = false;
  const other = hub.one('SELECT * FROM accounts WHERE id = ?', target);
  if (reason === 'name' && other && !other.name_random) {
    const count = hub.one(
      'SELECT COUNT(*) AS n FROM reports WHERE target = ? AND reason = ? AND at >= ?',
      target,
      'name',
      other.name_at
    ).n;
    if (count >= NAME_REPORTS) {
      hub.run(
        'UPDATE accounts SET name = ?, name_random = 1, name_at = ? WHERE id = ?',
        names.randomName(),
        now,
        target
      );
      hub.run("DELETE FROM reports WHERE target = ? AND reason = 'name'", target);
      renamed = true;
    }
  }
  return json({ ok: true, renamed });
}

export function block(hub, account, data, now) {
  const target = String(data.id || '');
  if (!names.validId(target) || target === account.id) return fail(400, 'id', 'Unbekannte Person.');
  if (data.block === false) {
    hub.run('DELETE FROM blocks WHERE a = ? AND b = ?', account.id, target);
    return json({ ok: true, blocked: false });
  }
  if (!hub.one('SELECT 1 AS x FROM accounts WHERE id = ?', target)) return fail(404, 'id', 'Unbekannte Person.');
  if (!hub.limit(account, 'block', now)) return TOO_MANY();
  hub.run(
    'INSERT INTO blocks (a, b, at) VALUES (?, ?, ?) ON CONFLICT (a, b) DO UPDATE SET at = excluded.at',
    account.id,
    target,
    now
  );
  unfriend(hub, account.id, target);
  requests.forgetRequests(hub, account.id, target);
  return json({ ok: true, blocked: true });
}

export function deleteAccount(hub, id) {
  const now = Date.now();
  rooms.deleteAccountRooms(hub, id, now);
  groups.deleteAccountGroups(hub, id);
  requests.deleteAccountRequests(hub, id);
  presence.deletePresence(hub, id);
  hub.run('DELETE FROM accounts WHERE id = ?', id);
  hub.run('DELETE FROM friends WHERE a = ? OR b = ?', id, id);
  hub.run('DELETE FROM blocks WHERE a = ? OR b = ?', id, id);
  hub.run('DELETE FROM codes WHERE owner = ?', id);
  hub.run('DELETE FROM activity WHERE id = ?', id);
  hub.run('DELETE FROM reactions WHERE to_id = ? OR from_id = ?', id, id);
  hub.run('DELETE FROM reports WHERE reporter = ? OR target = ?', id, id);
  hub.run('DELETE FROM nonces WHERE id = ?', id);
  hub.run('DELETE FROM limits WHERE bucket LIKE ?', `k:${id}:%`);
}
