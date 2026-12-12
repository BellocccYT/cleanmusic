/**
 * Endpoint table. The hub calls dispatch() inside its synchronous transaction;
 * handlers get the hub for SQL access and are grouped by feature module.
 */
import { json, fail } from './http.js';
import * as accounts from './accounts.js';
import * as codes from './codes.js';
import * as groups from './groups.js';
import * as requests from './requests.js';
import * as presence from './presence.js';
import * as rooms from './rooms.js';

export function dispatch(hub, method, path, account, data, extra, now) {
  if (method === 'DELETE' && path === '/v1/account') {
    accounts.deleteAccount(hub, account.id);
    return json({ ok: true, deleted: true });
  }
  switch (path) {
    case '/v1/name':
      return accounts.setName(hub, account, data, now);
    case '/v1/avatar':
      return accounts.setAvatar(hub, account, data, now);
    case '/v1/friend-code':
      return codes.friendCode(hub, account, data, extra, now);
    case '/v1/friend/redeem':
      return codes.redeem(hub, account, data, extra, now);
    case '/v1/friend/accept':
      return requests.acceptRequest(hub, account, data, now);
    case '/v1/friend/decline':
      return requests.declineRequest(hub, account, data, now);
    case '/v1/presence':
      return presence.setPresence(hub, account, data, now);
    case '/v1/friend/remove':
      return accounts.removeFriend(hub, account, data, now);
    case '/v1/friends':
      return accounts.friends(hub, account, now);
    case '/v1/activity':
      return accounts.activity(hub, account, data, now);
    case '/v1/react':
      return accounts.react(hub, account, data, now);
    case '/v1/report':
      return accounts.report(hub, account, data, now);
    case '/v1/block':
      return accounts.block(hub, account, data, now);
    case '/v1/group':
      return groups.createGroup(hub, account, data, extra, now);
    case '/v1/group/code':
      return groups.groupCode(hub, account, data, extra, now, hub.limits.codeTtlMs);
    case '/v1/group/join':
      return groups.joinGroup(hub, account, extra, now);
    case '/v1/group/leave':
      return groups.leaveGroup(hub, account, data, now);
    case '/v1/group/kick':
      return groups.kickMember(hub, account, data, now);
    case '/v1/groups':
      return groups.listGroups(hub, account, now);
    case '/v1/week':
      return groups.postWeek(hub, account, data, now);
    case '/v1/group/track':
      return groups.addTrack(hub, account, data, now);
    case '/v1/group/track/remove':
      return groups.removeTrack(hub, account, data);
    case '/v1/room':
      return method === 'POST'
        ? rooms.createRoom(hub, account, data, extra, now)
        : rooms.getRoom(hub, account, now);
    case '/v1/room/name':
      return rooms.setRoomName(hub, account, data, now);
    case '/v1/room/join':
      return rooms.joinRoom(hub, account, extra, now);
    case '/v1/room/leave':
      return rooms.leaveRoom(hub, account, data, now);
    case '/v1/room/kick':
      return rooms.kickMember(hub, account, data, now);
    case '/v1/room/invite':
      return rooms.inviteToRoom(hub, account, data, now);
    case '/v1/room/invite/accept':
      return rooms.acceptInvite(hub, account, data, now);
    case '/v1/room/invite/decline':
      return rooms.declineInvite(hub, account, data, now);
    case '/v1/room/live':
      return rooms.openLive(hub, account, extra.request, now);
    default:
      return fail(404, 'unbekannt', 'Diese Adresse gibt es nicht.');
  }
}
