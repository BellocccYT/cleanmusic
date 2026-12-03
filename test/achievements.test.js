'use strict';

/**
 * Unit tests for renderer/core/achievements.js – optional milestones, points
 * and the single-extra key path. Pure, no DOM, no Electron.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'achievements.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const A = sandbox.window.CMAchievements;
assert.ok(A, 'window.CMAchievements fehlt');

const plain = (value) => JSON.parse(JSON.stringify(value));
let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('the catalog is complete and unique', () => {
  assert.equal(A.ACHIEVEMENTS.length, 112);
  assert.equal(A.BADGES.length, 12);
  assert.equal(A.KEY_COST, 10);
  const ids = new Set();
  A.ACHIEVEMENTS.forEach((def) => {
    assert.ok(def.id && !ids.has(def.id), `doppelte id: ${def.id}`);
    ids.add(def.id);
    assert.ok(A.GROUPS.some((group) => group.id === def.group), `unbekannte Gruppe: ${def.group}`);
    assert.ok(A.METRICS[def.metric], `unbekannte Metrik: ${def.metric}`);
    assert.ok(def.target > 0);
    assert.ok(def.reward > 0);
    assert.ok(def.title && def.titleEn && def.desc && def.descEn);
  });
  const groupIds = new Set(A.GROUPS.map((group) => group.id));
  assert.equal(groupIds.size, A.GROUPS.length);
  assert.equal(A.UNIQUE.includes('themes'), true);
});

check('clean repairs and bounds a stored state', () => {
  assert.equal(A.clean(null), null);
  assert.equal(A.clean([]), null);
  assert.equal(A.clean('kaputt'), null);
  const clean = A.clean({
    enabled: false,
    sound: false,
    counters: { plays: 12.345678, unknown: 99, minutes: -4 },
    unlocked: { 'first-play': 123, unknown: 5 },
    claims: [{ kind: 'theme', id: 'synthwave', at: 5 }, { kind: 'theme', id: 'synthwave' }, null],
    unique: { themes: ['a', 'a', 'b'], motionStyles: 'x' },
    lastAt: 7,
  });
  assert.equal(clean.enabled, false);
  assert.equal(clean.sound, false);
  assert.equal(clean.counters.plays, 12.35);
  assert.equal(clean.counters.unknown, undefined);
  assert.equal(clean.counters.minutes, 0);
  assert.deepEqual(plain(clean.unlocked), { 'first-play': 123 });
  assert.equal(clean.claims.length, 1);
  assert.deepEqual(plain(clean.unique.themes), ['a', 'b']);
  assert.deepEqual(plain(clean.unique.motionStyles), []);
  assert.equal(clean.lastAt, 7);
});

check('fresh is empty, enabled and starts with unique buckets', () => {
  const fresh = A.fresh(42);
  assert.equal(fresh.enabled, true);
  assert.equal(fresh.sound, true);
  assert.deepEqual(plain(fresh.counters), {});
  assert.deepEqual(plain(fresh.unlocked), {});
  assert.deepEqual(plain(fresh.claims), []);
  assert.deepEqual(plain(fresh.unique), { themes: [], motionStyles: [], rooms: [] });
  assert.equal(fresh.activeBadge, '');
  assert.equal(fresh.lastAt, 42);
});

check('sync stores absolute values, unlocks thresholds and is idempotent', () => {
  const first = A.sync(A.fresh(1), { plays: 1, minutes: 10, artists: 10 }, 100);
  assert.equal(first.changed, true);
  assert.equal(first.unlocked.length, 3);
  assert.equal(first.state.counters.plays, 1);
  assert.ok(first.state.unlocked['first-play']);
  assert.ok(first.state.unlocked['minutes-10']);
  assert.ok(first.state.unlocked['artists-10']);

  const second = A.sync(first.state, { plays: 1 }, 200);
  assert.equal(second.changed, false);
  assert.equal(second.unlocked.length, 0);
  assert.equal(second.state.unlocked['first-play'], first.state.unlocked['first-play']);

  // Counters never go backwards (favorites may be removed again).
  const third = A.sync(second.state, { plays: 0 }, 300);
  assert.equal(third.state.counters.plays, 1);
});

check('bump counts events, mark counts distinct values once', () => {
  const one = A.bump(A.fresh(), 'searches', 1, 10);
  const two = A.bump(one.state, 'searches', 1, 20);
  assert.equal(two.state.counters.searches, 2);
  const searched = A.sync(two.state, { searches: 3 }, 30);
  assert.equal(searched.state.counters.searches, 3, 'sync takes the larger absolute value');

  const firstTheme = A.mark(A.fresh(), 'themes', 'nacht', 1);
  const again = A.mark(firstTheme.state, 'themes', 'nacht', 2);
  const other = A.mark(again.state, 'themes', 'ozean', 3);
  assert.equal(firstTheme.changed, true);
  assert.equal(again.changed, false);
  assert.equal(other.state.counters.themes, 2);
  assert.deepEqual(plain(other.state.unique.themes), ['nacht', 'ozean']);
  assert.equal(A.mark(A.fresh(), 'plays', 'x').changed, false);
});

check('progress and text follow the language', () => {
  const state = A.sync(A.fresh(), { plays: 5 }, 1).state;
  const def = A.ACHIEVEMENTS.find((entry) => entry.id === 'plays-10');
  const progress = A.progress(state, def);
  assert.equal(progress.value, 5);
  assert.equal(progress.target, 10);
  assert.equal(progress.ratio, 0.5);
  assert.equal(progress.done, false);
  assert.equal(A.formatProgress('plays', 5, 10, 'de'), '5 / 10 Titel');
  assert.equal(A.formatProgress('plays', 5, 10, 'en'), '5 / 10 tracks');
  assert.equal(A.formatProgress('minutes', 30, 600, 'de'), '30 Min. / 10 h');
  assert.equal(A.text(def, 'de').title, 'Zehn Mal gehört');
  assert.equal(A.text(def, 'en').title, 'Ten plays');
  assert.equal(A.text(def, 'en').group, 'Listening');
});

check('points, keys and claims never spend more than earned', () => {
  const unlocked = {};
  // First five achievements: 1+1+2+4+6 = 14 points → one key.
  A.ACHIEVEMENTS.slice(0, 5).forEach((def, index) => {
    unlocked[def.id] = 100 + index;
  });
  const state = A.clean({ enabled: true, unlocked, counters: {}, claims: [], unique: {} });
  const overview = A.overview(state);
  assert.equal(overview.points, 14);
  assert.equal(overview.available, 1);
  assert.equal(overview.nextKeyIn, 0);

  const missing = A.claim(state, 'theme', 'ozean', 5);
  assert.equal(missing.ok, true);
  assert.equal(A.overview(missing.state).available, 0);
  assert.equal(A.overview(missing.state).nextKeyIn, 6);

  const again = A.claim(missing.state, 'theme', 'ozean', 6);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'no-key');

  const invalid = A.claim(state, '', 'ozean', 7);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalid');

  const after = A.claim(A.claim(state, 'theme', 'ozean', 8).state, 'theme', 'ozean', 9);
  assert.equal(after.reason, 'no-key');
});

check('new badges are the only reward and unlock with keys + progress', () => {
  assert.equal(A.BADGES.length, 12);
  assert.equal(A.BADGES[0].id, 'starter');
  assert.equal(A.BADGES[A.BADGES.length - 1].requires, 112);

  const unlocked = {};
  A.ACHIEVEMENTS.slice(0, 20).forEach((def, index) => {
    unlocked[def.id] = 100 + index;
  });
  const state = A.clean({ enabled: true, unlocked, counters: {}, claims: [], unique: {} });
  assert.equal(A.overview(state).done, 20);
  assert.ok(A.overview(state).available >= 1);
  assert.equal(A.badgeStatus(state, 'starter').claimable, true);
  assert.equal(A.badgeStatus(state, 'collector').claimable, true);
  assert.equal(A.badgeStatus(state, 'legend').locked, true);

  const claimed = A.claimBadge(state, 'collector', 5);
  assert.equal(claimed.ok, true);
  assert.equal(A.hasBadge(claimed.state, 'collector'), true);
  assert.equal(claimed.state.activeBadge, 'collector');
  assert.equal(A.overview(claimed.state).badgesDone, 1);
  assert.equal(A.claimBadge(claimed.state, 'collector', 6).reason, 'already');
  assert.equal(A.claimBadge(state, 'legend', 7).reason, 'locked');

  const cleared = A.setActiveBadge(claimed.state, '');
  assert.equal(cleared.activeBadge, '');
  assert.equal(A.setActiveBadge(cleared, 'collector').activeBadge, 'collector');
  assert.equal(A.setActiveBadge(cleared, 'starter').activeBadge, '');
});

check('merge keeps the best of both states for backups', () => {
  const local = A.clean({
    enabled: false,
    sound: false,
    counters: { plays: 10, minutes: 5 },
    unlocked: { 'first-play': 100 },
    claims: [{ kind: 'theme', id: 'ozean', at: 1 }],
    unique: { themes: ['a'] },
    lastAt: 10,
  });
  const incoming = A.clean({
    enabled: true,
    counters: { plays: 5, minutes: 600 },
    unlocked: { 'first-play': 50, 'minutes-10': 60 },
    claims: [
      { kind: 'theme', id: 'ozean', at: 2 },
      { kind: 'background', id: 'lava', at: 3 },
    ],
    unique: { themes: ['a', 'b'] },
    lastAt: 20,
  });
  const merged = A.merge(local, incoming);
  assert.equal(merged.enabled, false, 'the local switch is a choice');
  assert.equal(merged.sound, false, 'the local sound switch is a choice');
  assert.equal(merged.counters.plays, 10);
  assert.equal(merged.counters.minutes, 600);
  assert.equal(merged.unlocked['first-play'], 50);
  assert.ok(merged.unlocked['minutes-10']);
  assert.equal(merged.claims.length, 2);
  assert.deepEqual(plain(merged.unique.themes), ['a', 'b']);
  assert.equal(merged.lastAt, 20);
  assert.deepEqual(plain(A.merge(null, incoming)), plain(incoming));
});

check('setEnabled is a pure toggle', () => {
  const off = A.setEnabled(A.fresh(), false);
  assert.equal(off.enabled, false);
  assert.equal(A.setEnabled(off, true).enabled, true);
  assert.equal(A.setSound(off, false).sound, false);
  assert.equal(A.setSound(A.setSound(off, false), true).sound, true);
});

console.log(`\n${checks} checks passed.`);
