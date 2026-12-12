'use strict';

/**
 * Unit tests for renderer/core/social.js – client state for Social (Weg B).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'social.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const S = sandbox.window.CMSocial;
const proto = require('../lib/social-protocol');
assert.ok(S, 'window.CMSocial fehlt');

const plain = (value) => JSON.parse(JSON.stringify(value));
let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const A = 'K7Q2ABCDEFGHJKMNPQRSTVWX';
const B = 'Z9Z9ABCDEFGHJKMNPQRSTVWX';
const ref = { src: 'deezer', id: '3135553', title: 'One More Time', artist: 'Daft Punk' };

const INVITE = { multi: false, days: 1, uses: 20, auto: false };

check('local state: off by default, only booleans count', () => {
  assert.deepEqual(plain(S.normalizeState(null)), { enabled: false, showActivity: false, showOnline: false, onlineToasts: true, seenReactions: 0, invite: INVITE, codes: [] });
  assert.deepEqual(plain(S.normalizeState({ enabled: 'yes', showActivity: true, showOnline: 1, onlineToasts: false, seenReactions: 5 })), { enabled: false, showActivity: true, showOnline: false, onlineToasts: false, seenReactions: 5, invite: INVITE, codes: [] });
});

check('2.8 invite choice and the code request: one person by default, several with uses/days, ohne Nachfrage', () => {
  assert.deepEqual(plain(S.normalizeInvite({ multi: true, days: 7, uses: 30, auto: true })), { multi: true, days: 7, uses: 30, auto: true });
  assert.deepEqual(plain(S.normalizeInvite({ multi: 'ja', days: 3, uses: 99 })), INVITE, 'nur angebotene Werte');
  assert.deepEqual(plain(S.codeRequest(null)), { requests: true });
  assert.deepEqual(plain(S.codeRequest({ multi: true, days: 7, uses: 10 })), { requests: true, uses: 10, days: 7 });
  assert.deepEqual(plain(S.codeRequest({ auto: true })), { requests: true, auto: true });
  // The body always fits the server's rules (lib/social-protocol.js).
  for (const uses of S.INVITE_USES) {
    for (const days of S.INVITE_DAYS) {
      const body = S.codeRequest({ multi: true, uses, days, auto: true });
      assert.deepEqual(proto.friendCodeOptions(body), { max: uses, days, auto: true });
    }
  }
});

check('2.8 own codes: server counters joined with the code text on this device, newest first, forget what is gone', () => {
  const now = 1795500000000;
  const id1 = 'AAAAbbbbCCCCdddd';
  const id2 = 'EEEEffffGGGGhhhh';
  const id3 = 'IIIIjjjjKKKKmmmm';
  const local = [
    { id: id1, code: 'F1-AAAA-BBBB-CCCC', expires: now + 1000 },
    { id: id3, code: 'F1-DDDD-EEEE-FFFF', expires: now + 5000 },
    { id: 'kaputt', code: 'F1-AAAA-BBBB-CCCC', expires: now + 1000 },
    { id: id2, code: 'nein', expires: now + 1000 },
  ];
  const state = S.normalizeState({ codes: local });
  assert.deepEqual(plain(state.codes.map((row) => row.id)), [id1, id3], 'nur gültige Einträge');
  const server = [
    { id: id1, max: 20, uses: 3, expires: now + 1000, requests: true, created: now - 10 },
    { id: id2, max: 5, uses: 5, expires: now + 2000, requests: false, created: now - 5 },
  ];
  const rows = S.ownCodes({ server, local: state.codes, now });
  assert.deepEqual(plain(rows.map((row) => [row.id, row.code, row.multi, row.usedUp, row.uses])), [
    [id2, '', true, true, 5],
    [id1, 'F1-AAAA-BBBB-CCCC', true, false, 3],
  ]);
  // Older server without a list: only what this device remembers.
  assert.deepEqual(plain(S.ownCodes({ server: null, local: state.codes, now }).map((row) => row.id)), [id3, id1]);
  // Remember a new one; drop expired and those the server no longer lists.
  const added = { id: id2, code: 'F1-GGGG-HHHH-JJJJ', expires: now + 9000 };
  assert.deepEqual(plain(S.rememberCodes(state.codes, added, null, now).map((row) => row.id)), [id2, id1, id3]);
  assert.deepEqual(plain(S.rememberCodes(state.codes, null, [id1], now).map((row) => row.id)), [id1]);
  assert.deepEqual(plain(S.rememberCodes(state.codes, null, null, now + 2000).map((row) => row.id)), [id3]);
});

check('2.8 friends payload: own codes with counters are cleaned, older servers have none', () => {
  const now = 1795500000000;
  const data = S.normalizeFriends({ now, codes: [
    { id: 'AAAAbbbbCCCCdddd', max: 20, uses: 2, expires: now + 1000, requests: true, created: now },
    { id: 'zu-kurz', max: 5, uses: 0, expires: now + 1000 },
    { id: 'EEEEffffGGGGhhhh', max: 5, uses: 1, expires: now - 1 },
  ] }, now);
  assert.equal(data.features.codes, true);
  assert.deepEqual(plain(data.codes), [{ id: 'AAAAbbbbCCCCdddd', max: 20, uses: 2, expires: now + 1000, requests: true, created: now }]);
  const old = S.normalizeFriends({ now, friends: [] }, now);
  assert.deepEqual(plain([old.features.codes, old.codes.length]), [false, 0]);
});

check('2.8 "zu viele Anfragen": which limit and when (older servers: null → their own message)', () => {
  const now = 1795500000000;
  assert.deepEqual(plain(S.rateInfo({ error: 'zu-oft', what: 'code', retryAt: now + 125000 }, now)), { what: 'code', at: now + 125000, seconds: 125 });
  assert.equal(S.rateInfo({ error: 'zu-oft', what: 'redeemMiss', retryAt: now - 5 }, now).seconds, 1);
  assert.equal(S.rateInfo({ error: 'zu-oft', what: 'irgendwas', retryAt: now + 1000 }, now).what, 'other');
  assert.equal(S.rateInfo({ error: 'zu-oft', message: 'Zu viele Anfragen – bitte kurz warten.' }, now), null);
  assert.equal(S.rateInfo({ error: 'voll', retryAt: now + 1 }, now), null);
  assert.equal(S.rateInfo(null, now), null);
});

check('2.8 new friends between two polls (none on the first load)', () => {
  const friends = [{ id: A }, { id: B }];
  assert.deepEqual(plain(S.newFriends(null, friends)), []);
  assert.deepEqual(plain(S.newFriends([A], friends)).map((row) => row.id), [B]);
  assert.deepEqual(plain(S.newFriends([A, B], friends)), []);
});

check('friends payload is cleaned: ids, names, refs, stale activity, unknown emojis', () => {
  const now = 1795500000000;
  const data = S.normalizeFriends({
    now,
    me: { id: A, name: 'Leiser Komet 42', random: true, avatar: 'eclipse' },
    friends: [
      { id: B, name: '  Rob\u202e  ', avatar: 'spectrum', activity: { ref, playing: true, at: now - 1000 } },
      { id: 'kaputt', name: 'X' },
      { id: 'AAAAABCDEFGHJKMNPQRSTVWX', name: 'Alt', avatar: '<script>', activity: { ref, at: now - 11 * 60 * 1000 } },
      { id: 'BBBBABCDEFGHJKMNPQRSTVWX', name: 'Lokal', activity: { ref: { src: 'local', title: 'C:/a.mp3' }, at: now } },
    ],
    reactions: [{ from: { id: B, name: 'Rob' }, emoji: '🔥', title: 'T', at: now - 5 }, { from: { id: B }, emoji: '💩', at: now }],
    blocked: [{ id: 'CCCCABCDEFGHJKMNPQRSTVWX', name: null }],
  }, now + 2000);
  assert.equal(data.me.tag, 'K7Q2');
  assert.equal(data.me.random, true);
  assert.equal(data.me.avatar, 'eclipse', 'eigenes Profilbild');
  assert.equal(data.friends[0].avatar, 'spectrum', 'Profilbild des Freundes');
  assert.ok(!data.friends[1].avatar, 'kaputte Bild-IDs werden zu Initialen');
  assert.ok(!data.friends[2].avatar);
  assert.equal(data.friends.length, 3);
  assert.equal(data.friends[0].name, 'Rob');
  assert.deepEqual(plain(data.friends[0].activity.ref), ref);
  assert.equal(data.friends[1].activity, null, 'älter als 10 Minuten');
  assert.equal(data.friends[2].activity, null, 'lokale Datei');
  assert.equal(data.reactions.length, 1);
  assert.equal(data.blocked[0].name, 'Unbekannt');
  assert.equal(data.skew, -2000);
  assert.equal(S.display(data.friends[0]), 'Rob · Z9Z9');
});

check('"Freunde hören gerade": fresh songs only, newest first; new reactions since last look', () => {
  const now = 1795500000000;
  const friends = [
    { id: A, activity: { ref, at: now - 60000 } },
    { id: B, activity: { ref, at: now - 1000 } },
    { id: 'X', activity: null },
    { id: 'Y', activity: { ref, at: now - 700000 } },
  ];
  assert.deepEqual(plain(S.listening(friends, now).map((f) => f.id)), [B, A]);
  assert.deepEqual(plain(S.newReactions([{ at: 5 }, { at: 9 }], 5).map((r) => r.at)), [9]);
});

check('activity plan: off by default, no local/radio, track change, 15 s gap, heartbeat, clear', () => {
  const now = 1795500000000;
  const key = S.refKey(S.validRef(ref));
  const plan = (input) => plain(S.activityPlan(Object.assign({ enabled: true, show: true, playing: true, ref, last: null, now }, input)));
  assert.equal(plan({ show: false }).action, 'none');
  assert.equal(plan({ enabled: false, last: { key, at: now - 60000 } }).action, 'clear');
  assert.equal(plan({}).action, 'post');
  assert.equal(plan({ last: { key, at: now - 5000 } }).action, 'none', 'nur alle 15 s');
  assert.equal(plan({ last: { key, at: now - 60000 } }).action, 'none', 'gleicher Titel');
  assert.equal(plan({ last: { key, at: now - 6 * 60000 } }).action, 'post', 'Herzschlag');
  assert.equal(plan({ last: { key: 'other', at: now - 20000 } }).action, 'post', 'neuer Titel');
  assert.equal(plan({ ref: null, last: { key, at: now - 20000 } }).action, 'clear', 'lokal/Radio danach');
  assert.equal(plan({ ref: null, last: { key, at: now - 20000, cleared: true } }).action, 'none');
  assert.equal(plan({ playing: false, last: { key, at: now - 20000 } }).action, 'none', 'Pause: verfällt von selbst');
});

check('friend codes and links match the shared protocol', () => {
  const code = 'F1-0123-4567-89AZ';
  assert.equal(S.parseFriendCode(S.friendLink(code)), code);
  assert.equal(S.friendLink(code), proto.friendLink(code));
  for (const text of ['f1 o123 4567 89az', 'cleanmusic://friend?c=F1-0123-4567-89AZ', 'Hi F1-0I23-4567-89AZ!', 'F1-0123-4567', 'F1-0123-4567-89AZQ']) {
    assert.equal(S.parseFriendCode(text), proto.parseFriendCode(text), text);
  }
  assert.deepEqual(plain(S.EMOJIS), proto.EMOJIS);
  assert.deepEqual(plain(S.REPORT_REASONS.map((r) => r.id)), proto.REPORT_REASONS);
  assert.equal(S.ago(1000, 1000 + 3 * 60000), 'vor 3 Min.');
});

check('S2 groups: payload cleaned, rights, ranking with shared places, week card plan', () => {
  const data = S.normalizeGroups({
    week: '2026-W48',
    groups: [
      {
        id: 'G7Q2ABCDEFGHJKMNPQRSTVWX',
        name: ' Die Hörer ',
        owner: A,
        members: [
          { id: A, name: 'Rob', week: { secs: 3600, plays: 9, artists: ['X', 'Y', 'Z', 'W'] } },
          { id: B, name: 'Lena', week: { secs: 3600, plays: 4 } },
          { id: 'CCCCABCDEFGHJKMNPQRSTVWX', name: 'Max', week: null },
          { id: 'kaputt', name: 'X' },
        ],
        tracks: [
          { rid: 1, ref, by: { id: B, name: 'Lena' }, at: 5 },
          { rid: 2, ref: { src: 'local', title: 'C:/a.mp3' }, by: { id: B } },
        ],
      },
      { id: 'kaputt', name: 'X' },
    ],
  }, A);
  assert.equal(data.week, '2026-W48');
  assert.equal(data.groups.length, 1);
  const group = data.groups[0];
  assert.equal(group.name, 'Die Hörer');
  assert.equal(group.isOwner, true);
  assert.equal(group.members.length, 3);
  assert.deepEqual(plain(group.members[0].week.artists), ['X', 'Y', 'Z']);
  assert.equal(group.tracks.length, 1);
  assert.equal(group.tracks[0].mine, false);
  assert.deepEqual(plain(S.groupRanking(group.members).map((row) => [row.name, row.rank])), [['Lena', 1], ['Rob', 1], ['Max', 3]]);
  assert.equal(S.parseGroupCode('F1-0123-4567-89AZ G1-o123-4567-89az'), 'G1-0123-4567-89AZ');
  assert.equal(S.parseGroupCode(S.friendLink('G1-0123-4567-89AZ')), proto.parseGroupCode('G1-0123-4567-89AZ'));
  const now = 1795500000000;
  const card = { week: '2026-W48', secs: 600, plays: 3, artists: [] };
  const plan = (input) => S.weekPlan(Object.assign({ inGroups: true, card, last: null, now }, input));
  assert.equal(plan({ inGroups: false }), false, 'nur in Gruppen');
  assert.equal(plan({}), true, 'erste Karte');
  assert.equal(plan({ last: { week: '2026-W47', secs: 9999, at: now - 1000 } }), true, 'neue Woche');
  assert.equal(plan({ last: { week: '2026-W48', secs: 500, at: now - 11 * 60000 } }), true);
  assert.equal(plan({ last: { week: '2026-W48', secs: 590, at: now - 11 * 60000 } }), false, 'unter 1 Minute mehr');
  assert.equal(plan({ last: { week: '2026-W48', secs: 0, at: now - 60000 } }), false, 'höchstens alle 10 Minuten');
});

check('poll plan: fewer requests (visible only, friends every 10 s/90 s, groups only in a group or every 10 min)', () => {
  const now = 1795500000000;
  const plan = (input) => plain(S.pollPlan(Object.assign({ now, hidden: false, friendsOpen: false, lastFriends: 0, lastGroups: 0, groupCount: 0 }, input)));
  // Never while hidden.
  assert.deepEqual(plan({ hidden: true }), { friends: false, groups: false });
  // Friends view open: at most every 10 s.
  assert.deepEqual(plan({ friendsOpen: true, lastFriends: now - 5000, lastGroups: now, groupCount: 0 }), { friends: false, groups: false });
  assert.deepEqual(plan({ friendsOpen: true, lastFriends: now - S.FRIENDS_OPEN_GAP, lastGroups: now - S.GROUPS_GAP, groupCount: 0 }), { friends: true, groups: true });
  // Otherwise: at most every 90 s.
  assert.equal(S.FRIENDS_IDLE_GAP, 90000);
  assert.deepEqual(plan({ lastFriends: now - 60000, lastGroups: now, groupCount: 0 }), { friends: false, groups: false }, 'unter 90 Sekunden');
  assert.deepEqual(plan({ lastFriends: now - S.FRIENDS_IDLE_GAP, lastGroups: now, groupCount: 0 }), { friends: true, groups: false });
  // Groups: while in a group (short poll too), or every 10 min even without one.
  assert.deepEqual(plan({ friendsOpen: true, lastFriends: now - S.FRIENDS_OPEN_GAP, lastGroups: now - 1000, groupCount: 1 }), { friends: true, groups: true }, 'in einer Gruppe immer');
  assert.deepEqual(plan({ lastFriends: now - S.FRIENDS_IDLE_GAP, lastGroups: now - S.GROUPS_GAP, groupCount: 0 }), { friends: true, groups: true }, 'ohne Gruppe alle 10 Minuten');
  // First run: everything was never fetched.
  assert.deepEqual(plan({ lastFriends: 0, lastGroups: 0, groupCount: 0 }), { friends: true, groups: true });
});

check('2.1 requests + online: payload, old servers, sorting, notices every time (3-min flicker guard), never on start, badge', () => {
  const now = 1795500000000;
  const C = 'CCCCABCDEFGHJKMNPQRSTVWX';
  const data = S.normalizeFriends({
    now,
    me: { id: A, name: 'Ich', showOnline: true },
    friends: [
      { id: B, name: 'Rob', online: true },
      { id: C, name: 'Anna', online: 'ja', activity: { ref, at: now - 1000 } },
      { id: 'DDDDABCDEFGHJKMNPQRSTVWX', name: 'Bert' },
    ],
    requests: [
      { from: { id: C, name: 'Anna' }, at: now - 5000, expires: now + 1000 },
      { from: { id: B, name: 'Rob' }, at: now - 1000, expires: now - 1 },
      { from: { id: 'kaputt' }, at: now },
    ],
    sent: [{ to: { id: B, name: 'Rob' }, at: now - 2000, expires: now + 5000 }],
  }, now);
  assert.equal(data.me.showOnline, true);
  assert.deepEqual(plain(data.features), { requests: true, presence: true, codes: false, invites: false });
  assert.deepEqual(plain(data.friends.map((f) => f.online)), [true, false, false], 'nur echtes true');
  assert.deepEqual(plain(data.requests.map((r) => r.from.name)), ['Anna'], 'abgelaufen und kaputt raus');
  assert.equal(data.sent[0].to.id, B);
  const old = S.normalizeFriends({ now, me: { id: A, name: 'Ich' }, friends: [] }, now);
  assert.deepEqual(plain(old.features), { requests: false, presence: false, codes: false, invites: false }, 'Server vor 2.1');
  assert.equal(old.me.showOnline, null);
  assert.deepEqual(plain(old.requests), []);
  assert.deepEqual(plain(S.sortFriends(data.friends, now).map((f) => f.name)), ['Anna', 'Rob', 'Bert'], 'hört gerade, online, Rest');
  assert.equal(S.friendStatus(data.friends[1], now), 'listening');
  // Online notices.
  const friends = (online) => [{ id: B, name: 'Rob', tag: 'Z9Z9', online }, { id: C, name: 'Anna', tag: 'CCCC', online: false }];
  const start = S.onlineNotices({ prev: null, friends: friends(true), now, notified: {} });
  assert.deepEqual(plain(start.ids), [], 'nie beim Start');
  const off = S.onlineNotices({ prev: start.seen, friends: friends(false), now: now + 1000, notified: start.notified });
  const on = S.onlineNotices({ prev: off.seen, friends: friends(true), now: now + 2000, notified: off.notified });
  assert.deepEqual(plain(on.ids), [B], 'offline → online');
  const again = S.onlineNotices({ prev: { [B]: false }, friends: friends(true), now: now + 60000, notified: on.notified });
  assert.equal(S.ONLINE_NOTICE_GAP, 3 * 60 * 1000, 'nur ein kurzer Schutz gegen Flackern');
  assert.deepEqual(plain(again.ids), [], 'nicht zweimal innerhalb von 3 Minuten');
  const later = S.onlineNotices({ prev: { [B]: false }, friends: friends(true), now: now + 2000 + S.ONLINE_NOTICE_GAP, notified: again.notified });
  assert.deepEqual(plain(later.ids), [B]);
  assert.deepEqual(plain(S.onlineNotices({ prev: {}, friends: friends(true), now, notified: {} }).ids), [], 'neuer Freund zählt nicht');
  assert.equal(S.onlineText([{ name: 'Rob', tag: 'Z9Z9' }]), 'Rob · Z9Z9 ist jetzt online');
  assert.equal(S.onlineText([{ name: 'Rob' }, { name: 'Anna' }, { name: 'Bert' }]), '3 Freunde sind jetzt online');
  // New requests and the sidebar badge.
  assert.deepEqual(plain(S.newRequests(null, data.requests)), [], 'nicht beim ersten Laden');
  assert.equal(S.newRequests([], data.requests).length, 1);
  assert.equal(S.newRequests([C], data.requests).length, 0);
  assert.deepEqual(plain(S.navBadge(data.requests, 3)), { text: '1', kind: 'requests', title: '1 offene Freundschaftsanfrage' });
  assert.deepEqual(plain(S.navBadge([], 2)), { text: '2', kind: 'live', title: '2 Freunde hören gerade' });
  assert.equal(S.navBadge([], 0).text, '');
  // 2.10: an open invitation counts in the badge – after requests, before "hört gerade".
  assert.deepEqual(plain(S.navBadge([], 5, 2)), { text: '2', kind: 'invites', title: '2 Einladungen zum Gemeinsam hören' });
  assert.equal(S.navBadge([], 0, 1).title, '1 Einladung zum Gemeinsam hören');
  assert.equal(S.navBadge([{ from: {} }], 5, 2).kind, 'requests');
  assert.equal(S.expiresIn(now + 3 * 86400000, now), 'noch 3 Tage');
});

check('S3 rooms: code, snapshot, guest follows (title, pause, seek), host sends, user takes over', () => {
  assert.equal(S.parseRoomCode('Komm in meinen Raum: https://bellocccyt.github.io/cleanmusic/f/#R1-0123-4567-89AZ'), 'R1-0123-4567-89AZ');
  for (const text of ['r1 o123 4567 89az', 'F1-0123-4567-89AZ', 'G1-0123-4567-89AZ R1-AAAA-BBBB-CCCC']) {
    assert.equal(S.parseRoomCode(text), proto.parseRoomCode(text), text);
  }
  assert.equal(S.parseGroupCode('R1-0123-4567-89AZ'), '');
  const room = S.normalizeRoom({
    id: 'RRRRABCDEFGHJKMNPQRSTVWX',
    host: A,
    name: '  Wohnzimmer ',
    members: [{ id: A, name: 'Host', online: true }, { id: B, name: 'Gast' }, { id: 'kaputt' }],
    state: { ref, pos: 10, at: 5, playing: true, full: true },
  }, B);
  assert.equal(room.isHost, false);
  assert.equal(room.name, 'Wohnzimmer', '2.9: Raumname');
  assert.deepEqual(plain(room.members.map((m) => [m.name, m.host, m.online, m.self])), [['Host', true, true, false], ['Gast', false, false, true]]);
  assert.equal(S.roomState({ ref: { src: 'local', title: 'x' } }), null);
  assert.equal(S.roomState({ ref: null, playing: true }).playing, false);

  const key = S.refKey(S.validRef(ref));
  const now = 1795500000000;
  const state = { ref, pos: 60, at: now - 2000, playing: true, full: true };
  assert.equal(S.expectedPosition(state, now), 62);
  const plan = (local, extra) => plain(S.roomSyncPlan(Object.assign({ state, now, clock: 50000, lastSeekAt: 0, local: Object.assign({ key, position: 62, playing: true, full: true, duration: 300 }, local) }, extra)));
  assert.equal(plan({}).action, 'none', 'synchron');
  assert.deepEqual(plan({ key: 'anderer' }), { action: 'load', position: 62, reason: 'titel' });
  assert.equal(plan({ loading: true, key: 'anderer' }).action, 'none');
  assert.deepEqual(plan({ position: 58 }), { action: 'seek', position: 62.25, reason: 'spulen' });
  assert.equal(plan({ position: 62.8 }).action, 'none', 'unter 1 s');
  assert.equal(plan({ position: 58 }, { lastSeekAt: 48000 }).action, 'none', 'nach dem Spulen kurz warten');
  assert.deepEqual(plan({ playing: false }), { action: 'play', position: null, reason: 'play' });
  assert.deepEqual(plan({ playing: false, position: 0 }), { action: 'play', position: 62.25, reason: 'play' });
  // Preview against a full title: only title and play/pause follow.
  assert.equal(plan({ full: false, position: 5, duration: 30 }).action, 'none');
  assert.equal(plan({ full: false, playing: false, ended: true, position: 30, duration: 30 }).action, 'none', 'Vorschau vorbei: warten');
  // Host paused (and jumped back).
  const paused = Object.assign({}, state, { playing: false, pos: 20 });
  assert.deepEqual(plain(S.roomSyncPlan({ state: paused, now, clock: 50000, local: { key, position: 62, playing: true, full: true } })), { action: 'pause', position: 20, reason: 'pause' });
  assert.equal(S.roomSyncPlan({ state: paused, now, clock: 50000, local: { key, position: 20.5, playing: false, full: true } }).action, 'none');
  // Host plays something unshareable (local file, radio).
  assert.equal(S.roomSyncPlan({ state: { ref: null, pos: 0, at: now, playing: false }, now, local: { key, playing: true } }).action, 'pause');
  assert.equal(plan({ position: 299.9 }, { state: Object.assign({}, state, { pos: 299.8 }) }).action, 'none', 'Ende');

  // Host: start, track change, pause, seek, heartbeat, gap.
  const host = (input) => plain(S.roomHostPlan(Object.assign({ key, position: 10, playing: true, full: true, clock: 100000, last: { key, pos: 0, playing: true, full: true, at: 90000 } }, input)));
  assert.equal(host({ last: null }).reason, 'start');
  assert.equal(host({}).send, false, '10 s gespielt = erwartet');
  assert.equal(host({ key: 'neu' }).reason, 'titel');
  assert.equal(host({ playing: false }).reason, 'pause');
  assert.equal(host({ position: 40 }).reason, 'spulen');
  assert.equal(host({ position: 30, last: { key, pos: 0, playing: true, full: true, at: 70000 } }).reason, 'herzschlag');
  assert.equal(host({ key: 'neu', last: { key, pos: 0, playing: true, full: true, at: 99800 } }).send, false, 'höchstens alle 0,4 s');
  assert.equal(host({ full: false }).reason, 'quelle');

  // The user takes over: own pause/play/seek – but not the end of a title or our own seek.
  const input = { state, now, local: { key, position: 62, playing: false, full: true } };
  assert.equal(S.roomDeviation('pause', input), true);
  assert.equal(S.roomDeviation('pause', { state, now, local: { key, ended: true } }), false);
  assert.equal(S.roomDeviation('play', { state: paused, now, local: { key } }), true);
  assert.equal(S.roomDeviation('play', input), false);
  assert.equal(S.roomDeviation('seeked', { state, now, local: { key, position: 120, full: true } }), true);
  assert.equal(S.roomDeviation('seeked', { state, now, local: { key, position: 62.4, full: true } }), false);

  assert.deepEqual(plain(S.normalizeRoomLocal({ code: 'R1-0123-4567-89AZ', room: 'RRRRABCDEFGHJKMNPQRSTVWX', at: 5 })), { code: 'R1-0123-4567-89AZ', room: 'RRRRABCDEFGHJKMNPQRSTVWX', at: 5, noAuto: false, previewOnly: false });
  assert.deepEqual(plain(S.normalizeRoomLocal({ code: '<x>', room: 'R' })), { code: '', room: '', at: 0, noAuto: false, previewOnly: false });
  assert.deepEqual(plain(S.normalizeRoomLocal({ code: 'R1-0123-4567-89AZ', room: 'RRRRABCDEFGHJKMNPQRSTVWX', at: 5, noAuto: true, previewOnly: true })), { code: 'R1-0123-4567-89AZ', room: 'RRRRABCDEFGHJKMNPQRSTVWX', at: 5, noAuto: true, previewOnly: true });
});

check('2.2 Jam: snapshot with queue, clean entries, older servers stay closed', () => {
  const room = S.normalizeRoom({
    id: 'RRRRABCDEFGHJKMNPQRSTVWX',
    host: A,
    members: [{ id: A, name: 'Host', online: true }, { id: B, name: 'Gast' }],
    jam: true,
    queue: [
      { rid: 'abc123', ref, by: { id: B, name: 'Gast' }, at: 10 },
      { rid: 'x', ref, by: { id: B, name: 'Gast' }, at: 10 },
      { rid: 'def456', ref: { src: 'local', title: 'C:/x.mp3' }, by: { id: B, name: 'Gast' }, at: 11 },
      { rid: 'ghi789', ref: { src: 'search', id: '', title: 'Numb', artist: 'Linkin Park' }, by: { id: 'kaputt' }, at: 12 },
    ],
  }, B);
  assert.equal(room.jam, true);
  assert.equal(room.supportsJam, true);
  assert.equal(room.queue.length, 1, 'nur gültige Einträge');
  assert.deepEqual(plain(room.queue[0].ref), ref);
  assert.equal(room.queue[0].by.name, 'Gast');
  const old = S.normalizeRoom({ id: 'RRRRABCDEFGHJKMNPQRSTVWX', host: A, members: [] }, B);
  assert.equal(old.jam, false);
  assert.deepEqual(plain(old.queue), []);
  assert.equal(old.supportsJam, false, 'Server vor 2.2');
  assert.deepEqual(plain(S.normalizeRoomQueue(null)), []);
});

check('2.10 room invitations: cleaned, expired dropped, one per room, only new ones get a card', () => {
  const now = 1795500000000;
  const room = 'RRRRABCDEFGHJKMNPQRSTVWX';
  const clean = plain(S.normalizeInvites([
    { id: room, from: { id: A, name: 'Lena' }, members: 3, at: 20, expires: now + 600000 },
    { id: room, from: { id: A, name: 'Lena' }, members: 3, at: 10, expires: now + 600000 }, // doppelt
    { id: 'RRRRABCDEFGHJKMNPQRSTVWY', from: { id: A, name: 'Lena' }, members: 1, at: 5, expires: now - 1 }, // abgelaufen
    { id: 'RRRRABCDEFGHJKMNPQRSTVWY', from: { id: 'kaputt' }, members: 1, at: 5, expires: now + 600000 },
    { id: 'zu-kurz', from: { id: B, name: 'Max' }, members: 1, at: 5, expires: now + 600000 },
    { id: 'RRRRABCDEFGHJKMNPQRSTVWY', from: { id: B, name: 'Max' }, members: 99, roomName: ' Wohnzimmer ', jam: true, at: 5, expires: now + 600000 },
  ], now));
  assert.equal(clean.length, 2);
  assert.deepEqual(clean[0], { room, from: { id: A, tag: A.slice(0, 4), name: 'Lena' }, name: '', jam: false, members: 3, at: 20, expires: now + 600000 });
  assert.equal(clean[1].members, 20, 'auf die Raumgröße begrenzt');
  assert.equal(clean[1].name, 'Wohnzimmer', '2.9: Raumname');
  assert.equal(clean[1].jam, true, '2.9: offene Jam');
  assert.deepEqual(plain(S.normalizeInvites(null, now)), []);
  // Only new invitations get a card – never on the first load.
  assert.deepEqual(plain(S.newInvites(null, clean)), []);
  assert.deepEqual(plain(S.newInvites([room], clean).map((row) => row.room)), ['RRRRABCDEFGHJKMNPQRSTVWY']);
  // The friends payload carries them and knows whether the server has them.
  const payload = S.normalizeFriends({ me: { id: A, name: 'Lena' }, friends: [], invites: [{ id: room, from: { id: B, name: 'Max' }, members: 2, at: 5, expires: now + 1000 }], now }, now);
  assert.equal(payload.invites.length, 1);
  assert.equal(payload.features.invites, true);
  assert.equal(S.normalizeFriends({ me: { id: A, name: 'Lena' }, friends: [], now }, now).features.invites, false, 'Server vor 2.10');
});

check('2.1.1 cards: cover source without the server, safe image URLs, careful search pick, fresh keys', () => {
  assert.deepEqual(plain(S.coverSource(ref)), { type: 'link', url: 'https://www.deezer.com/track/3135553' });
  assert.deepEqual(plain(S.coverSource({ src: 'apple', id: '1440818839', title: 'X' })), { type: 'link', url: 'https://music.apple.com/song/1440818839' });
  assert.deepEqual(plain(S.coverSource({ src: 'youtube', id: 'dQw4w9WgXcQ', title: 'X' })), { type: 'image', url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg' });
  assert.deepEqual(plain(S.coverSource({ src: 'search', title: 'Numb', artist: 'Linkin Park' })), { type: 'search', query: 'Linkin Park Numb' });
  assert.equal(S.coverSource({ src: 'youtube', id: 'x"><img', title: 'X' }), null, 'nur gültige IDs');
  assert.equal(S.coverSource({ src: 'local', title: 'C:/a.mp3' }), null);
  assert.equal(S.safeImage('https://is1.mzstatic.com/a/100x100bb.jpg'), 'https://is1.mzstatic.com/a/300x300bb.jpg');
  for (const bad of ['http://x.test/a.jpg', 'https://x.test/a".jpg', 'javascript:alert(1)', 'https://x.test/a b.jpg', '']) assert.equal(S.safeImage(bad), '', bad);
  const tracks = [
    { title: 'Numb (Live)', artist: 'Someone Else', artwork: 'https://x.test/wrong.jpg' },
    { title: 'Numb', artist: 'Linkin Park', artwork: 'https://x.test/numb.jpg' },
  ];
  assert.equal(S.pickCover(tracks, { title: 'Numb', artist: 'Linkin Park' }), 'https://x.test/numb.jpg');
  assert.equal(S.pickCover([{ title: 'Faint', artist: 'Linkin Park', artwork: 'https://x.test/f.jpg' }], { title: 'Numb', artist: 'Linkin Park' }), '', 'falscher Titel = kein Cover');
  assert.equal(S.pickCover([{ title: 'Numb', artist: 'Linkin Park', artwork: 'http://x.test/n.jpg' }], { title: 'Numb' }), '', 'nur https');
  assert.match(S.coverId(ref), /^c[0-9a-z]+$/);
  assert.equal(S.coverId(ref), S.coverId(Object.assign({}, ref)));
  assert.notEqual(S.coverId(ref), S.coverId(Object.assign({}, ref, { title: 'Other' })));
  const friend = { id: A, activity: { ref } };
  assert.equal(S.cardKey(friend), `${A}|deezer:3135553:one more time`);
  assert.equal(S.cardKey({ id: B, activity: null }), '');
  assert.deepEqual(plain(S.freshKeys(null, ['a', 'b'])), ['a', 'b'], 'erstes Zeichnen: alles neu');
  assert.deepEqual(plain(S.freshKeys(new Set(['a']), ['a', 'b'])), ['b']);
  assert.deepEqual(plain(S.freshKeys(['a', 'b'], ['a', 'b'])), []);
});

console.log(`\n${checks} passed, 0 failed`);
