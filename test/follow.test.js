'use strict';

/**
 * Unit tests for "followed artists" (renderer/core/follow.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'follow.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const F = sandbox.window.CMFollow;
assert.ok(F, 'window.CMFollow fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-05T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

const artist = (id, name, followedAt = NOW - 30 * DAY) => ({
  id,
  name,
  picture: 'https://api.deezer.com/x.jpg',
  followedAt,
});

const release = (id, artistId, daysAgo, extra = {}) =>
  Object.assign(
    {
      id,
      artistId,
      title: `Album ${id}`,
      cover: 'https://cdn-images.dzcdn.net/x.jpg',
      date: iso(NOW - daysAgo * DAY),
      type: 'album',
      link: 'https://www.deezer.com/album/' + id,
    },
    extra
  );

check('normalize keeps one row per artist (newest follow wins) and sorts', () => {
  const state = F.normalize({
    artists: [artist(2, 'Zwei', NOW - 5 * DAY), artist(1, 'Eins', NOW - 20 * DAY), artist(2, 'Zwei neu', NOW - 1 * DAY)],
    seen: { 42: NOW - DAY, 'deezer:43': NOW - 2 * DAY, junk: NOW, 0: NOW },
    lastCheck: 1234,
    cursor: 3,
  });
  assert.deepEqual(Array.from(state.artists, (row) => row.id), [2, 1]);
  assert.equal(state.artists[0].name, 'Zwei neu', 'newest follow wins');
  assert.deepEqual(Object.keys(state.seen).sort(), ['42', '43']);
  assert.equal(state.lastCheck, 1234);
  assert.equal(state.cursor, 3);
  assert.deepEqual(Array.from(F.normalize(null).artists), []);
});

check('normalize caps artists at 200 and seen at 500', () => {
  const artists = Array.from({ length: 260 }, (_, index) => artist(index + 1, `A${index}`, NOW - index * 1000));
  const seen = {};
  Array.from({ length: 600 }, (_, index) => index + 1).forEach((id) => {
    seen[id] = NOW - id * 1000;
  });
  const state = F.normalize({ artists, seen });
  assert.equal(state.artists.length, F.LIMITS.artists);
  assert.equal(Object.keys(state.seen).length, F.LIMITS.seen);
  assert.equal(state.seen['1'], NOW - 1000, 'newest kept');
});

check('toggle follows and unfollows, newest first', () => {
  let result = F.toggle({}, { id: 27, name: 'Daft Punk', picture: 'https://x/y.jpg' }, NOW);
  assert.equal(result.following, true);
  assert.equal(result.state.artists.length, 1);
  assert.equal(result.state.artists[0].id, 27);
  assert.equal(result.state.artists[0].followedAt, NOW);
  result = F.toggle(result.state, { id: 120, name: 'Andere' }, NOW - 1000);
  assert.deepEqual(Array.from(result.state.artists, (row) => row.id), [27, 120]);
  result = F.toggle(result.state, { id: 27, name: 'Daft Punk' }, NOW + 1000);
  assert.equal(result.following, false);
  assert.deepEqual(Array.from(result.state.artists, (row) => row.id), [120]);
  assert.equal(F.toggle({}, { name: 'ohne Id' }).following, false);
  assert.equal(F.isFollowing(result.state, 120), true);
  assert.equal(F.isFollowing(result.state, '27'), false);
  assert.equal(F.find(result.state, 120).name, 'Andere');
});

check('newReleases: after following, at most 90 days, deduped, newest first', () => {
  const state = F.normalize({
    artists: [artist(27, 'Daft Punk', NOW - 60 * DAY), artist(5, 'Frisch gefolgt', NOW - 3 * DAY)],
  });
  const rows = F.newReleases(
    state,
    [
      release(1, 27, 10), // new, 10 days old
      release(2, 27, 120), // too old
      release(3, 27, 40, { date: iso(NOW - 40 * DAY) }), // new, 40 days old
      release(4, 5, 10), // published before this artist was followed (3 days)
      release(1, 27, 5, { title: 'Album 1 (Deluxe)' }), // duplicate, newer date wins
      release(6, 999, 2), // artist not followed
      release(0, 27, 1), // no album id
      release(7, 27, 1, { date: 'kein Datum' }), // no date
    ],
    NOW
  );
  assert.deepEqual(Array.from(rows, (row) => row.id), [1, 3]);
  assert.equal(rows[0].title, 'Album 1 (Deluxe)', 'newest duplicate wins');
  assert.equal(rows[0].artist, 'Daft Punk', 'artist name filled in');
  assert.equal(F.newReleases({}, rows, NOW).length, 0, 'nothing followed, nothing new');
});

check('notifyCandidates skips announced releases, markSeen remembers them', () => {
  const state = F.normalize({ artists: [artist(27, 'Daft Punk')] });
  const rows = [release(10, 27, 3), release(11, 27, 2)];
  assert.equal(F.notifyCandidates(state, rows, NOW).length, 2);
  const marked = F.markSeen(state, rows, NOW);
  assert.deepEqual(Object.keys(marked.seen).sort(), ['10', '11']);
  assert.equal(F.notifyCandidates(marked, rows, NOW).length, 0);
  assert.equal(F.newReleases(marked, rows, NOW).length, 2, 'home still shows them');
  const again = F.markSeen(marked, [release(12, 27, 1)], NOW + 1000);
  assert.equal(Object.keys(again.seen).length, 3);
});

check('checkPlan: every 12 hours, at most 20 artists, round-robin', () => {
  const artists = Array.from({ length: 45 }, (_, index) => artist(index + 1, `A${index}`, NOW - index * 1000));
  const state = F.normalize({ artists, lastCheck: NOW - 2 * 60 * 60 * 1000 });
  let plan = F.checkPlan(state, NOW);
  assert.equal(plan.due, false, 'not before 12 hours');
  assert.equal(plan.artists.length, 0);

  let fresh = F.normalize({ artists, lastCheck: NOW - 13 * 60 * 60 * 1000, cursor: 0 });
  plan = F.checkPlan(fresh, NOW);
  assert.equal(plan.due, true);
  assert.equal(plan.artists.length, F.LIMITS.perCheck);
  assert.equal(plan.artists[0].id, 1);
  assert.equal(plan.cursor, 20);

  fresh = Object.assign({}, fresh, { cursor: 40, lastCheck: NOW - 13 * 60 * 60 * 1000 });
  plan = F.checkPlan(fresh, NOW);
  assert.deepEqual(Array.from(plan.artists, (row) => row.id), [41, 42, 43, 44, 45, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.equal(plan.cursor, 15, 'wraps around');

  const empty = F.checkPlan(F.normalize({}), NOW);
  assert.equal(empty.due, false);
  assert.equal(empty.artists.length, 0);
});

check('merge only adds and keeps the newest seen timestamps', () => {
  const base = F.normalize({ artists: [artist(1, 'Eins', NOW - 10 * DAY)], seen: { 5: NOW - 5 * DAY }, lastCheck: NOW - 9 * DAY });
  const extra = F.normalize({
    artists: [artist(1, 'Eins', NOW - 2 * DAY), artist(2, 'Zwei', NOW - DAY)],
    seen: { 5: NOW - DAY, 6: NOW - 2 * DAY },
    lastCheck: NOW - DAY,
  });
  const merged = F.merge(base, extra);
  assert.deepEqual(Array.from(merged.artists, (row) => row.id), [2, 1]);
  assert.equal(merged.artists[1].followedAt, NOW - 10 * DAY, 'existing artist untouched');
  assert.equal(merged.seen['5'], NOW - DAY, 'newer seen timestamp wins');
  assert.equal(merged.seen['6'], NOW - 2 * DAY);
  assert.equal(merged.lastCheck, NOW - DAY);
});

check('junk input never throws', () => {
  assert.deepEqual(Array.from(F.normalize('nope').artists), []);
  assert.equal(F.isFollowing(null, null), false);
  assert.equal(F.toggle(undefined, null).following, false);
  assert.deepEqual(Array.from(F.newReleases(undefined, null, NOW)), []);
  assert.deepEqual(Array.from(F.notifyCandidates(null, 'x', NOW)), []);
  assert.equal(F.merge(null, undefined).artists.length, 0);
  const bad = F.normalize({ artists: [{ id: -5 }, { id: 'abc' }, null], seen: 'x' });
  assert.equal(bad.artists.length, 0);
  assert.equal(F.normalizeArtist({ id: 1, picture: 'javascript:alert(1)' }).picture, '');
});

console.log(`${checks} passed, 0 failed`);
