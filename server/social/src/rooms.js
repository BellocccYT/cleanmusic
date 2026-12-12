/**
 * S3 – listening rooms ("Gemeinsam hören", docs/PLAN-SOCIAL.md): a room per
 * code (R1-…, only the hash is stored), at most 20 people, one room per
 * account at a time. The host steers; the server only passes on
 * { ref, pos, at, playing, full } (a song reference, never audio) and the
 * fixed emoji reactions – no chat.
 *
 * Live part: one signed WebSocket per member on /v1/room/live, accepted with
 * the Hibernation API (tags: room id, "a:<account>"), so idle rooms cost
 * nothing; "ping" is answered automatically without waking the object.
 * A room without its host dies after 30 minutes; when the host leaves, the
 * oldest member takes over. Guests without a connection drop out after
 * 30 minutes.
 *
 * Request functions run synchronously inside the hub's transaction.
 */
import names from '../../../lib/social-names.js';
import proto from '../../../lib/social-protocol.js';
import { json, fail, TOO_MANY } from './http.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

export const ROOM_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, host TEXT NOT NULL,
    created INTEGER NOT NULL, host_away INTEGER NOT NULL DEFAULT 0, state TEXT,
    jam INTEGER NOT NULL DEFAULT 0, queue TEXT, name TEXT)`,
  `CREATE TABLE IF NOT EXISTS room_members (room TEXT NOT NULL, account TEXT NOT NULL, joined INTEGER NOT NULL,
    seen INTEGER NOT NULL, PRIMARY KEY (room, account))`,
  'CREATE INDEX IF NOT EXISTS room_members_account ON room_members (account)',
  'CREATE TABLE IF NOT EXISTS room_bans (room TEXT NOT NULL, account TEXT NOT NULL, PRIMARY KEY (room, account))',
  // 2.10: invitations – one open invitation per room and person, expires.
  `CREATE TABLE IF NOT EXISTS room_invites (room TEXT NOT NULL, to_id TEXT NOT NULL, from_id TEXT NOT NULL,
    at INTEGER NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY (room, to_id))`,
  'CREATE INDEX IF NOT EXISTS room_invites_to ON room_invites (to_id)',
];

/** Additive columns for existing databases (2.2: Jam + shared queue, 2.9: room name). */
export function migrateRooms(hub) {
  const columns = hub.all('PRAGMA table_info(rooms)').map((row) => row.name);
  if (!columns.includes('jam')) hub.run('ALTER TABLE rooms ADD COLUMN jam INTEGER NOT NULL DEFAULT 0');
  if (!columns.includes('queue')) hub.run('ALTER TABLE rooms ADD COLUMN queue TEXT');
  if (!columns.includes('name')) hub.run('ALTER TABLE rooms ADD COLUMN name TEXT');
}

// [limit, limit for accounts younger than 24 h, window in ms]
export const ROOM_RATE = {
  room: [10, 3, HOUR],
  rjoin: [30, 10, HOUR],
  rleave: [30, 10, HOUR],
  rget: [60, 60, MIN],
  rlive: [60, 30, HOUR],
  rstate: [120, 120, MIN],
  rreact: [30, 10, MIN],
  rtime: [30, 30, MIN],
  rjam: [30, 10, HOUR],
  radd: [60, 20, MIN],
  runqueue: [60, 30, MIN],
  rinvite: [20, 12, HOUR],
  rinvdecl: [60, 20, HOUR],
  rname: [20, 10, HOUR],
};

// Close codes the app understands (social-main.js): no reconnect for these.
export const CLOSE = { left: 4000, kicked: 4403, gone: 4404, replaced: 4409, off: 4503 };

const NO_ROOM = () => fail(404, 'kein-raum', 'Du bist in keinem Raum (mehr).');

function memberRoom(hub, account) {
  const row = hub.one('SELECT r.* FROM room_members m JOIN rooms r ON r.id = m.room WHERE m.account = ?', account);
  return row || null;
}

function sockets(hub, tag) {
  try {
    return hub.ctx.getWebSockets(tag);
  } catch {
    return [];
  }
}

function attachment(ws) {
  try {
    return ws.deserializeAttachment() || {};
  } catch {
    return {};
  }
}

function sendTo(ws, message) {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    /* already closed */
  }
}

function closeSocket(ws, code, reason) {
  try {
    ws.close(code, reason);
  } catch {
    /* already closed */
  }
}

function online(hub, roomId) {
  return new Set(sockets(hub, roomId).map((ws) => attachment(ws).a).filter(Boolean));
}

function broadcast(hub, roomId, message, except) {
  sockets(hub, roomId).forEach((ws) => {
    if (ws !== except) sendTo(ws, message);
  });
}

function members(hub, room) {
  const live = online(hub, room.id);
  return hub
    .all(
      `SELECT a.id, a.name, a.avatar, m.joined FROM room_members m JOIN accounts a ON a.id = m.account
       WHERE m.room = ? ORDER BY m.joined`,
      room.id
    )
    .map((row) => ({
      id: row.id,
      tag: names.tagOf(row.id),
      name: row.name,
      avatar: row.avatar || '',
      host: row.id === room.host,
      online: live.has(row.id),
    }));
}

/** Stored Jam queue (JSON) – never trusted blindly after a schema change. */
function queueRows(room) {
  try {
    const rows = JSON.parse(room.queue || '[]');
    return Array.isArray(rows) ? rows.slice(0, proto.LIMITS.roomQueue) : [];
  } catch {
    return [];
  }
}

/** Queue with names for the UI; the rows themselves only hold account ids. */
function queueView(hub, room) {
  return queueRows(room).map((row) => {
    const account = hub.one('SELECT * FROM accounts WHERE id = ?', row.by);
    return {
      rid: String(row.rid || ''),
      ref: row.ref,
      by: account ? hub.person(account) : { id: String(row.by || ''), tag: '', name: 'Unbekannt' },
      at: Number(row.at) || 0,
    };
  });
}

function snapshot(hub, room) {
  return {
    id: room.id,
    host: room.host,
    name: room.name || '',
    created: room.created,
    members: members(hub, room),
    state: room.state ? JSON.parse(room.state) : null,
    jam: Boolean(room.jam),
    queue: queueView(hub, room),
  };
}

function announceMembers(hub, roomId) {
  const room = hub.one('SELECT * FROM rooms WHERE id = ?', roomId);
  if (room) broadcast(hub, room.id, { t: 'members', host: room.host, members: members(hub, room) });
}

function deleteRoom(hub, roomId, reason) {
  sockets(hub, roomId).forEach((ws) => {
    sendTo(ws, { t: 'closed', reason });
    closeSocket(ws, CLOSE.gone, reason);
  });
  hub.run('DELETE FROM rooms WHERE id = ?', roomId);
  hub.run('DELETE FROM room_members WHERE room = ?', roomId);
  hub.run('DELETE FROM room_bans WHERE room = ?', roomId);
  hub.run('DELETE FROM room_invites WHERE room = ?', roomId);
}

function closeMemberSockets(hub, roomId, account, code, reason) {
  sockets(hub, `a:${account}`).forEach((ws) => {
    if (attachment(ws).r !== roomId) return;
    sendTo(ws, { t: 'closed', reason });
    closeSocket(ws, code, reason);
  });
}

// Leaving or being removed: the oldest member becomes host; an empty room is deleted.
function removeMember(hub, roomId, account, now, code, reason) {
  closeMemberSockets(hub, roomId, account, code, reason);
  hub.run('DELETE FROM room_members WHERE room = ? AND account = ?', roomId, account);
  const room = hub.one('SELECT * FROM rooms WHERE id = ?', roomId);
  if (!room) return;
  if (room.host === account) {
    const next = hub.one('SELECT account FROM room_members WHERE room = ? ORDER BY joined LIMIT 1', roomId);
    if (!next) {
      deleteRoom(hub, roomId, 'leer');
      return;
    }
    const away = online(hub, roomId).has(next.account) ? 0 : now;
    hub.run('UPDATE rooms SET host = ?, host_away = ? WHERE id = ?', next.account, away, roomId);
  }
  announceMembers(hub, roomId);
}

function leaveCurrent(hub, account, now) {
  const room = memberRoom(hub, account);
  if (room) removeMember(hub, room.id, account, now, CLOSE.left, 'verlassen');
}

export function createRoom(hub, account, data, extra, now) {
  if (!hub.limit(account, 'room', now)) return TOO_MANY();
  leaveCurrent(hub, account.id, now);
  const name = proto.cleanRoomName(data && data.name) || null;
  hub.run('INSERT INTO rooms (id, code_hash, host, created, host_away, state, name) VALUES (?, ?, ?, ?, ?, NULL, ?)', extra.roomId, extra.codeHash, account.id, now, now, name);
  hub.run('INSERT INTO room_members (room, account, joined, seen) VALUES (?, ?, ?, ?)', extra.roomId, account.id, now, now);
  const room = hub.one('SELECT * FROM rooms WHERE id = ?', extra.roomId);
  return json({ room: snapshot(hub, room), code: extra.code, now }, 201);
}

/** 2.9: the host names the room – invitations and the panel show it. */
export function setRoomName(hub, account, data, now) {
  const room = memberRoom(hub, account.id);
  if (!room) return NO_ROOM();
  if (room.host !== account.id) return fail(403, 'nur-host', 'Nur der Host benennt den Raum.');
  if (!hub.limit(account, 'rname', now)) return TOO_MANY();
  const name = proto.cleanRoomName(data.name);
  hub.run('UPDATE rooms SET name = ? WHERE id = ?', name || null, room.id);
  broadcast(hub, room.id, { t: 'name', name, now });
  return json({ ok: true, name });
}

export function joinRoom(hub, account, extra, now) {
  if (!hub.limit(account, 'rjoin', now)) return TOO_MANY();
  const gone = () => fail(404, 'code', 'Diesen Raum gibt es nicht (mehr) – der Code ist ungültig oder der Raum ist zu.');
  if (!extra.codeHash) return fail(400, 'code', 'Das ist kein gültiger Raumcode.');
  const room = hub.one('SELECT * FROM rooms WHERE code_hash = ?', extra.codeHash);
  if (!room) return gone();
  if (hub.one('SELECT 1 AS x FROM room_bans WHERE room = ? AND account = ?', room.id, account.id)) {
    return fail(403, 'raus', 'Der Host hat dich aus diesem Raum entfernt.');
  }
  if (hub.blockedEither(account.id, room.host)) return gone();
  if (hub.one('SELECT 1 AS x FROM room_members WHERE room = ? AND account = ?', room.id, account.id)) {
    return json({ room: snapshot(hub, room), already: true, now });
  }
  if (hub.one('SELECT COUNT(*) AS n FROM room_members WHERE room = ?', room.id).n >= proto.LIMITS.roomMembers) {
    return fail(409, 'voll', `Der Raum ist voll (höchstens ${proto.LIMITS.roomMembers}).`);
  }
  leaveCurrent(hub, account.id, now);
  hub.run('INSERT INTO room_members (room, account, joined, seen) VALUES (?, ?, ?, ?)', room.id, account.id, now, now);
  announceMembers(hub, room.id);
  return json({ room: snapshot(hub, hub.one('SELECT * FROM rooms WHERE id = ?', room.id)), now }, 201);
}

export function leaveRoom(hub, account, data, now) {
  const room = memberRoom(hub, account.id);
  if (!room) return NO_ROOM();
  if (!hub.limit(account, 'rleave', now)) return TOO_MANY();
  if (data.close && room.host === account.id) {
    deleteRoom(hub, room.id, 'host');
    return json({ ok: true, closed: true });
  }
  removeMember(hub, room.id, account.id, now, CLOSE.left, 'verlassen');
  return json({ ok: true });
}

export function kickMember(hub, account, data, now) {
  const room = memberRoom(hub, account.id);
  if (!room) return NO_ROOM();
  if (room.host !== account.id) return fail(403, 'nur-host', 'Nur der Host kann Leute aus dem Raum entfernen.');
  const target = String(data.id || '');
  if (!names.validId(target) || target === account.id) return fail(400, 'id', 'Unbekannte Person.');
  if (!hub.limit(account, 'rleave', now)) return TOO_MANY();
  hub.run('INSERT INTO room_bans (room, account) VALUES (?, ?) ON CONFLICT DO NOTHING', room.id, target);
  removeMember(hub, room.id, target, now, CLOSE.kicked, 'raus');
  return json({ ok: true });
}

export function getRoom(hub, account, now) {
  if (!hub.limit(account, 'rget', now)) return TOO_MANY();
  const room = memberRoom(hub, account.id);
  return json({ room: room ? snapshot(hub, room) : null, now });
}

/* --- 2.10: invite a friend into the room -------------------------------- *
 * Only friends of the inviter, never your own account, never someone already
 * in the room or banned from it. The room keeps no plaintext code here – the
 * invitation carries the room id, and accepting makes the person a member
 * (the same membership a join by code would create).                      */

/** Open invitations for this account (GET /v1/friends → invites). */
export function listInvites(hub, account, now) {
  return hub
    .all(
      `SELECT i.room, i.at, i.expires, i.from_id, a.name, a.avatar, r.name AS room_name, r.jam,
              (SELECT COUNT(*) FROM room_members m WHERE m.room = i.room) AS members
       FROM room_invites i
       JOIN rooms r ON r.id = i.room
       LEFT JOIN accounts a ON a.id = i.from_id
       WHERE i.to_id = ? AND i.expires > ?
       ORDER BY i.at DESC LIMIT 20`,
      account.id,
      now
    )
    .map((row) => ({
      id: row.room,
      from: hub.person({ id: row.from_id, name: row.name, avatar: row.avatar }),
      roomName: proto.cleanRoomName(row.room_name),
      jam: Boolean(row.jam),
      members: Number(row.members) || 0,
      at: row.at,
      expires: row.expires,
    }));
}

/**
 * One invitation (shared by the single and the batch call). Returns
 * { ok: true, already } or { ok: false, status, error, message }.
 */
function inviteOne(hub, account, room, target, now) {
  if (!hub.isFriend(account.id, target)) {
    return { ok: false, status: 404, error: 'kein-freund', message: 'Diese Person ist nicht in deiner Freundesliste.' };
  }
  if (hub.blockedEither(account.id, target) || hub.blockedEither(room.host, target)) {
    return { ok: false, status: 403, error: 'blockiert', message: 'Diese Person kann nicht eingeladen werden.' };
  }
  if (hub.one('SELECT 1 AS x FROM room_bans WHERE room = ? AND account = ?', room.id, target)) {
    return { ok: false, status: 403, error: 'raus', message: 'Diese Person wurde aus dem Raum entfernt.' };
  }
  if (hub.one('SELECT 1 AS x FROM room_members WHERE room = ? AND account = ?', room.id, target)) {
    return { ok: true, already: true };
  }
  if (hub.one('SELECT COUNT(*) AS n FROM room_members WHERE room = ?', room.id).n >= proto.LIMITS.roomMembers) {
    return { ok: false, status: 409, error: 'voll', message: `Der Raum ist voll (höchstens ${proto.LIMITS.roomMembers}).` };
  }
  const mine = hub.one('SELECT 1 AS x FROM room_invites WHERE room = ? AND to_id = ?', room.id, target);
  if (!mine) {
    const open = hub.one('SELECT COUNT(*) AS n FROM room_invites WHERE room = ? AND expires > ?', room.id, now).n;
    if (open >= proto.LIMITS.roomInvites) {
      return { ok: false, status: 409, error: 'zu-viele-einladungen', message: `Es sind schon ${proto.LIMITS.roomInvites} Einladungen offen – bitte kurz warten.` };
    }
  }
  const expires = now + proto.LIMITS.roomInviteTtlMs;
  hub.run(
    `INSERT INTO room_invites (room, to_id, from_id, at, expires) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (room, to_id) DO UPDATE SET from_id = excluded.from_id, at = excluded.at, expires = excluded.expires`,
    room.id,
    target,
    account.id,
    now,
    expires
  );
  return { ok: true, already: false, expires };
}

export function inviteToRoom(hub, account, data, now) {
  const room = memberRoom(hub, account.id);
  if (!room) return NO_ROOM();
  // 2.10: several friends at once ("Alle online einladen") – one limit hit for
  // the whole call, at most 10 people, and a per-person report back.
  if (Array.isArray(data.ids)) {
    const ids = Array.from(new Set(data.ids.map((value) => String(value || ''))))
      .filter((id) => names.validId(id) && id !== account.id)
      .slice(0, proto.LIMITS.roomInvites);
    if (!ids.length) return fail(400, 'id', 'Unbekannte Person.');
    if (!hub.limit(account, 'rinvite', now)) return TOO_MANY();
    const results = ids.map((id) => {
      const result = inviteOne(hub, account, room, id, now);
      return result.ok
        ? { id, ok: true, already: Boolean(result.already) }
        : { id, ok: false, error: result.error, message: result.message };
    });
    return json({ ok: true, sent: results.filter((row) => row.ok && !row.already).length, results });
  }
  const target = String(data.id || '');
  if (!names.validId(target) || target === account.id) return fail(400, 'id', 'Unbekannte Person.');
  if (!hub.limit(account, 'rinvite', now)) return TOO_MANY();
  const result = inviteOne(hub, account, room, target, now);
  if (!result.ok) return fail(result.status, result.error, result.message);
  return json(result.already ? { ok: true, already: true } : { ok: true, expires: result.expires });
}

export function acceptInvite(hub, account, data, now) {
  if (!hub.limit(account, 'rjoin', now)) return TOO_MANY();
  const id = String(data.id || '');
  const invite = names.validId(id) ? hub.one('SELECT * FROM room_invites WHERE room = ? AND to_id = ?', id, account.id) : null;
  if (!invite || invite.expires <= now) return fail(404, 'einladung', 'Diese Einladung gibt es nicht mehr.');
  const room = hub.one('SELECT * FROM rooms WHERE id = ?', invite.room);
  if (!room) {
    hub.run('DELETE FROM room_invites WHERE room = ?', invite.room);
    return fail(404, 'kein-raum', 'Der Raum ist zu.');
  }
  if (hub.blockedEither(account.id, invite.from_id) || hub.blockedEither(account.id, room.host)) {
    return fail(403, 'blockiert', 'Diese Einladung gilt nicht mehr.');
  }
  if (hub.one('SELECT 1 AS x FROM room_bans WHERE room = ? AND account = ?', room.id, account.id)) {
    return fail(403, 'raus', 'Der Host hat dich aus diesem Raum entfernt.');
  }
  if (hub.one('SELECT 1 AS x FROM room_members WHERE room = ? AND account = ?', room.id, account.id)) {
    hub.run('DELETE FROM room_invites WHERE room = ? AND to_id = ?', room.id, account.id);
    return json({ room: snapshot(hub, room), already: true, now });
  }
  if (hub.one('SELECT COUNT(*) AS n FROM room_members WHERE room = ?', room.id).n >= proto.LIMITS.roomMembers) {
    return fail(409, 'voll', `Der Raum ist voll (höchstens ${proto.LIMITS.roomMembers}).`);
  }
  hub.run('DELETE FROM room_invites WHERE room = ? AND to_id = ?', room.id, account.id);
  leaveCurrent(hub, account.id, now);
  hub.run('INSERT INTO room_members (room, account, joined, seen) VALUES (?, ?, ?, ?)', room.id, account.id, now, now);
  announceMembers(hub, room.id);
  return json({ room: snapshot(hub, hub.one('SELECT * FROM rooms WHERE id = ?', room.id)), now }, 201);
}

export function declineInvite(hub, account, data, now) {
  const id = String(data.id || '');
  if (!names.validId(id)) return fail(400, 'id', 'Unbekannte Einladung.');
  if (!hub.limit(account, 'rinvdecl', now)) return TOO_MANY();
  hub.run('DELETE FROM room_invites WHERE room = ? AND to_id = ?', id, account.id);
  return json({ ok: true });
}

/** GET /v1/room/live (signed like every request) → WebSocket with hibernation. */
export function openLive(hub, account, request, now) {
  if (String(request.headers.get('upgrade') || '').toLowerCase() !== 'websocket') {
    return fail(426, 'websocket', 'Hier geht es nur per WebSocket weiter.');
  }
  const room = memberRoom(hub, account.id);
  if (!room) return NO_ROOM();
  if (!hub.limit(account, 'rlive', now)) return TOO_MANY();
  // One live connection per account: an older one (e.g. after a network change) goes.
  sockets(hub, `a:${account.id}`).forEach((ws) => closeSocket(ws, CLOSE.replaced, 'ersetzt'));
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  hub.ctx.acceptWebSocket(server, [room.id, `a:${account.id}`]);
  server.serializeAttachment({ a: account.id, r: room.id });
  hub.run('UPDATE room_members SET seen = ? WHERE room = ? AND account = ?', now, room.id, account.id);
  if (room.host === account.id) hub.run('UPDATE rooms SET host_away = 0 WHERE id = ?', room.id);
  const fresh = hub.one('SELECT * FROM rooms WHERE id = ?', room.id);
  sendTo(server, { t: 'hello', now, me: account.id, room: snapshot(hub, fresh) });
  broadcast(hub, room.id, { t: 'members', host: fresh.host, members: members(hub, fresh) }, server);
  return new Response(null, { status: 101, webSocket: client });
}

/** A message on a room socket (the hub wraps this in a transaction). */
export function onMessage(hub, ws, raw, now) {
  const { a, r } = attachment(ws);
  const text = typeof raw === 'string' ? raw : '';
  if (!a || !r) return closeSocket(ws, CLOSE.gone, 'unbekannt');
  if (!hub.enabled()) return closeSocket(ws, CLOSE.off, 'aus');
  const room = hub.one('SELECT * FROM rooms WHERE id = ?', r);
  const account = hub.one('SELECT * FROM accounts WHERE id = ?', a);
  if (!room || !account || !hub.one('SELECT 1 AS x FROM room_members WHERE room = ? AND account = ?', r, a)) {
    sendTo(ws, { t: 'closed', reason: 'weg' });
    return closeSocket(ws, CLOSE.gone, 'weg');
  }
  let data = null;
  try {
    data = text.length <= proto.LIMITS.roomMessageMax ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object' || !proto.ROOM_MESSAGES.includes(data.t)) {
    return sendTo(ws, { t: 'error', error: 'nachricht', message: 'Unbekannte Nachricht.' });
  }
  hub.run('UPDATE room_members SET seen = ? WHERE room = ? AND account = ?', now, r, a);
  const tooMany = () => sendTo(ws, { t: 'error', error: 'zu-oft', message: 'Zu viele Nachrichten – bitte kurz warten.' });
  if (data.t === 'time') {
    if (!hub.limit(account, 'rtime', now)) return tooMany();
    return sendTo(ws, { t: 'time', c: Number(data.c) || 0, s: now });
  }
  if (data.t === 'react') {
    if (!proto.EMOJIS.includes(data.emoji)) return sendTo(ws, { t: 'error', error: 'emoji', message: 'Diese Reaktion gibt es nicht.' });
    if (!hub.limit(account, 'rreact', now)) return tooMany();
    return broadcast(hub, r, { t: 'react', from: hub.person(account), emoji: data.emoji, at: now }, ws);
  }
  // Jam (2.2): the host opens the shared queue; every member may add a title.
  if (data.t === 'jam') {
    if (room.host !== a) return sendTo(ws, { t: 'error', error: 'nur-host', message: 'Nur der Host startet den Jam.' });
    if (!hub.limit(account, 'rjam', now)) return tooMany();
    const jam = data.on === true ? 1 : 0;
    hub.run('UPDATE rooms SET jam = ? WHERE id = ?', jam, r);
    const fresh = hub.one('SELECT * FROM rooms WHERE id = ?', r);
    return broadcast(hub, r, { t: 'jam', jam: Boolean(jam), queue: queueView(hub, fresh), now });
  }
  if (data.t === 'add') {
    if (!room.jam && room.host !== a) {
      return sendTo(ws, { t: 'error', error: 'kein-jam', message: 'Der Host hat keinen Jam gestartet.' });
    }
    if (!hub.limit(account, 'radd', now)) return tooMany();
    const ref = proto.cleanRef(data.ref);
    if (!ref) return sendTo(ws, { t: 'error', error: 'ref', message: 'Diesen Titel kann man nicht teilen.' });
    const queue = queueRows(room);
    if (queue.length >= proto.LIMITS.roomQueue) {
      return sendTo(ws, { t: 'error', error: 'voll', message: `Die Warteschlange ist voll (höchstens ${proto.LIMITS.roomQueue} Titel).` });
    }
    if (queue.some((row) => proto.refKey(row.ref) === proto.refKey(ref))) {
      return sendTo(ws, { t: 'error', error: 'doppelt', message: 'Dieser Titel steht schon in der Warteschlange.' });
    }
    const rid = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
    queue.push({ rid, ref, by: a, at: now });
    hub.run('UPDATE rooms SET queue = ? WHERE id = ?', JSON.stringify(queue), r);
    const fresh = hub.one('SELECT * FROM rooms WHERE id = ?', r);
    return broadcast(hub, r, { t: 'queue', queue: queueView(hub, fresh), now });
  }
  if (data.t === 'unqueue') {
    if (!hub.limit(account, 'runqueue', now)) return tooMany();
    const rid = String(data.rid || '');
    const queue = queueRows(room);
    const index = queue.findIndex((row) => row.rid === rid);
    if (index < 0) return sendTo(ws, { t: 'error', error: 'rid', message: 'Der Titel steht nicht mehr in der Warteschlange.' });
    if (room.host !== a && queue[index].by !== a) {
      return sendTo(ws, { t: 'error', error: 'nicht-deins', message: 'Nur der Host oder wer den Titel hinzugefügt hat, kann ihn entfernen.' });
    }
    queue.splice(index, 1);
    hub.run('UPDATE rooms SET queue = ? WHERE id = ?', JSON.stringify(queue), r);
    const fresh = hub.one('SELECT * FROM rooms WHERE id = ?', r);
    return broadcast(hub, r, { t: 'queue', queue: queueView(hub, fresh), now });
  }
  if (data.t === 'queue-clear') {
    if (room.host !== a) return sendTo(ws, { t: 'error', error: 'nur-host', message: 'Nur der Host leert die Warteschlange.' });
    if (!hub.limit(account, 'rjam', now)) return tooMany();
    hub.run('UPDATE rooms SET queue = ? WHERE id = ?', null, r);
    const fresh = hub.one('SELECT * FROM rooms WHERE id = ?', r);
    return broadcast(hub, r, { t: 'queue', queue: queueView(hub, fresh), now });
  }
  // state: only the host steers.
  if (room.host !== a) return sendTo(ws, { t: 'error', error: 'nur-host', message: 'Nur der Host steuert den Raum.' });
  const state = proto.cleanRoomState(data, now);
  if (!state) return sendTo(ws, { t: 'error', error: 'ref', message: 'Dieser Zustand lässt sich nicht teilen.' });
  if (!hub.limit(account, 'rstate', now)) return tooMany();
  hub.run('UPDATE rooms SET state = ? WHERE id = ?', JSON.stringify(state), r);
  return broadcast(hub, r, { t: 'state', state, now }, ws);
}

/** A room socket closed: remember when, and tell the others who is online. */
export function onClose(hub, ws, now) {
  const { a, r } = attachment(ws);
  if (!a || !r) return;
  const room = hub.one('SELECT * FROM rooms WHERE id = ?', r);
  if (!room) return;
  hub.run('UPDATE room_members SET seen = ? WHERE room = ? AND account = ?', now, r, a);
  const still = sockets(hub, r).some((other) => other !== ws && attachment(other).a === a);
  if (room.host === a && !still) hub.run('UPDATE rooms SET host_away = ? WHERE id = ?', now, r);
  const others = sockets(hub, r).filter((other) => other !== ws);
  const fresh = hub.one('SELECT * FROM rooms WHERE id = ?', r);
  const list = members(hub, fresh).map((row) => (row.id === a && !still ? Object.assign(row, { online: false }) : row));
  others.forEach((other) => sendTo(other, { t: 'members', host: fresh.host, members: list }));
}

export function closeAll(hub, code, reason) {
  sockets(hub).forEach((ws) => closeSocket(ws, code, reason));
}

export function deleteAccountRooms(hub, account, now) {
  hub.all('SELECT room FROM room_members WHERE account = ?', account).forEach((row) => removeMember(hub, row.room, account, now, CLOSE.gone, 'weg'));
  hub.run('DELETE FROM room_bans WHERE account = ?', account);
  hub.run('DELETE FROM room_invites WHERE to_id = ? OR from_id = ?', account, account);
  sockets(hub, `a:${account}`).forEach((ws) => closeSocket(ws, CLOSE.gone, 'weg'));
}

/** Every 10 minutes: rooms without host for 30 min, guests away for 30 min, rooms older than 24 h. */
export function cleanupRooms(hub, now, limits = proto.LIMITS) {
  hub.run('DELETE FROM room_invites WHERE expires <= ?', now);
  hub.all('SELECT * FROM rooms').forEach((room) => {
    if (now - room.created > limits.roomMaxMs) return deleteRoom(hub, room.id, 'alt');
    const live = online(hub, room.id);
    if (!live.has(room.host)) {
      if (!room.host_away) hub.run('UPDATE rooms SET host_away = ? WHERE id = ?', now, room.id);
      else if (now - room.host_away > limits.roomNoHostMs) return deleteRoom(hub, room.id, 'kein-host');
    }
    hub
      .all('SELECT account, seen FROM room_members WHERE room = ? AND account != ?', room.id, room.host)
      .filter((row) => !live.has(row.account) && now - row.seen > limits.roomAwayMs)
      .forEach((row) => removeMember(hub, room.id, row.account, now, CLOSE.gone, 'weg'));
    return null;
  });
}
