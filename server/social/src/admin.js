/**
 * Operator endpoints, only reachable with the ADMIN_TOKEN secret (length ≥ 32).
 * Not part of the public client protocol.
 */
import names from '../../../lib/social-names.js';
import { json, fail } from './http.js';
import { sha256 } from './security.js';
import * as accounts from './accounts.js';
import * as rooms from './rooms.js';

export async function handle(hub, request, method, path, now) {
  const token = String(hub.env.ADMIN_TOKEN || '');
  if (token.length < 32) return fail(404, 'unbekannt', 'Diese Adresse gibt es nicht.');
  const given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const [a, b] = await Promise.all([sha256(given), sha256(token)]);
  if (!crypto.subtle.timingSafeEqual(a, b)) return fail(401, 'admin', 'Kein Zugriff.');
  let data = {};
  if (method === 'POST') {
    try {
      data = JSON.parse((await request.text()) || '{}');
    } catch {
      return fail(400, 'json', 'Kein gültiges JSON.');
    }
  }
  return hub.ctx.storage.transactionSync(() => {
    if (method === 'POST' && path === '/v1/admin/switch') {
      if (typeof data.enabled === 'boolean') hub.setMeta('enabled', data.enabled ? '1' : '0');
      if (Number.isFinite(data.pow)) hub.setMeta('pow', Math.round(data.pow));
      if (typeof data.sync === 'boolean') hub.setMeta('sync', data.sync ? '1' : '0');
      if (data.enabled === false) rooms.closeAll(hub, rooms.CLOSE.off, 'aus');
      return json(hub.status());
    }
    if (method === 'POST' && path === '/v1/admin/ban') {
      const id = String(data.id || '');
      if (!names.validId(id)) return fail(400, 'id', 'Ungültige Konto-ID.');
      if (data.banned === false) hub.run('DELETE FROM bans WHERE id = ?', id);
      else {
        hub.run('INSERT INTO bans (id, at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING', id, now);
        accounts.deleteAccount(hub, id);
      }
      return json({ ok: true, id, banned: data.banned !== false });
    }
    if (method === 'GET' && path === '/v1/admin/reports') {
      return json({
        reports: hub.all(
          `SELECT r.target, r.reason, r.at, a.name, (SELECT COUNT(*) FROM reports x WHERE x.target = r.target) AS total
           FROM reports r LEFT JOIN accounts a ON a.id = r.target ORDER BY r.at DESC LIMIT 200`
        ),
      });
    }
    return fail(404, 'unbekannt', 'Diese Adresse gibt es nicht.');
  });
}
