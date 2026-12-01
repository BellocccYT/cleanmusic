/**
 * Housekeeping every 10 minutes: expired nonces, rate-limit buckets, codes,
 * activity, reactions, reports, feature-module leftovers and inactive accounts.
 * Returns the sync account ids whose vault the alarm empties afterwards.
 */
import proto from '../../../lib/social-protocol.js';
import * as accounts from './accounts.js';
import * as groups from './groups.js';
import * as requests from './requests.js';
import * as presence from './presence.js';
import * as rooms from './rooms.js';
import * as sync from './sync.js';
import { INACTIVE_MS, REPORT_KEEP_MS } from './config.js';

export function run(hub, now) {
  return hub.ctx.storage.transactionSync(() => {
    hub.run('DELETE FROM nonces WHERE exp < ?', now);
    hub.run('DELETE FROM limits WHERE exp < ?', now);
    hub.run('DELETE FROM codes WHERE expires < ?', now);
    hub.run('DELETE FROM activity WHERE at < ?', now - hub.limits.activityTtlMs);
    hub.run('DELETE FROM reactions WHERE at < ?', now - proto.LIMITS.reactionTtlMs);
    hub.run('DELETE FROM reports WHERE at < ?', now - REPORT_KEEP_MS);
    groups.cleanupGroups(hub, now);
    requests.cleanupRequests(hub, now);
    presence.cleanupPresence(hub, now, hub.limits.onlineTtlMs);
    rooms.cleanupRooms(hub, now, hub.roomLimits);
    hub
      .all('SELECT id FROM accounts WHERE seen < ? LIMIT 200', now - INACTIVE_MS)
      .forEach((row) => accounts.deleteAccount(hub, row.id));
    // Konto & Abgleich: Konto-IDs, deren Tresor der Alarm danach leert.
    return sync.cleanupSync(hub, now);
  });
}
