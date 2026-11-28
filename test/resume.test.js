'use strict';

/**
 * Unit tests for "Continue listening" (renderer/core/resume.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'resume.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const R = sandbox.window.CMResume;
assert.ok(R, 'window.CMResume fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const local = (id = 'local:set', extra = {}) => ({
  id,
  kind: 'local',
  title: 'Long DJ set',
  artist: 'Smoke',
  url: `file:///C:/music/${id}.mp3`,
  duration: 3600,
  ...extra,
});

check('only long local files are resumable', () => {
  assert.equal(R.resumable(local(), 3600), true);
  assert.equal(R.resumable(local(), 300), false, 'Songs stay at the beginning');
  assert.equal(R.resumable({ id: 'preview:1', kind: 'preview' }, 3600), false);
  assert.equal(R.resumable({ id: 'radio:1', kind: 'radio' }, 3600), false);
  assert.equal(R.resumable(null, 3600), false);
});

check('positions near the start or end do not count', () => {
  assert.equal(R.qualifies(5, 3600), false);
  assert.equal(R.qualifies(R.MIN_POS - 1, 3600), false);
  assert.equal(R.qualifies(R.MIN_POS, 3600), true);
  assert.equal(R.qualifies(3600 - R.TAIL + 1, 3600), false);
  assert.equal(R.qualifies(10, 500), false, 'short file');
});

check('remember stores newest first and replaces the same entry', () => {
  const a = local('local:a');
  const b = local('local:b');
  let list = R.remember([], a, 1200, 3600, 1000);
  list = R.remember(list, b, 900, 3600, 2000);
  assert.deepEqual(list.map((row) => row.entry.id), ['local:b', 'local:a']);
  list = R.remember(list, a, 1800, 3600, 3000);
  assert.deepEqual(list.map((row) => row.entry.id), ['local:a', 'local:b']);
  assert.equal(list[0].pos, 1800);
  assert.equal(list[0].at, 3000);
});

check('remember clears a position when the file was not really started', () => {
  const a = local('local:a');
  let list = R.remember([], a, 1200, 3600, 1000);
  assert.equal(list.length, 1);
  list = R.remember(list, a, 3, 3600, 2000);
  assert.equal(list.length, 0, 'back at the start → forgotten');
  list = R.remember(list, a, 3595, 3600, 3000);
  assert.equal(list.length, 0, 'at the end → forgotten');
  list = R.remember([], local('local:short', { duration: 200 }), 120, 200, 1000);
  assert.equal(list.length, 0, 'short files are never stored');
});

check('pointFor returns the saved position only while it still counts', () => {
  const a = local('local:a');
  const list = R.remember([], a, 1200, 3600, 1000);
  assert.equal(R.pointFor(list, a, 3600), 1200);
  assert.equal(R.pointFor(list, a, 0), 1200, 'falls back to the stored duration');
  assert.equal(R.pointFor(list, local('local:b'), 3600), 0, 'unknown entry');
  assert.equal(R.pointFor(list, a, 500), 0, 'now a short file');
});

check('forget and prune keep the list tidy', () => {
  const a = local('local:a');
  const b = local('local:b');
  let list = R.remember(R.remember([], a, 600, 3600, 1000), b, 700, 3600, 2000);
  assert.equal(R.forget(list, 'local:a').length, 1);
  assert.equal(R.forget(list, 'local:a')[0].entry.id, 'local:b');
  const old = R.remember([], a, 600, 3600, 1);
  assert.equal(R.prune(old, R.MAX_AGE + 10).length, 0);
  assert.equal(R.prune(old, 10).length, 1);
});

check('normalize cleans broken rows and caps the list', () => {
  const rows = [];
  for (let i = 0; i < R.MAX + 5; i += 1) {
    rows.push({ entry: local(`local:${i}`), pos: 600, duration: 3600, at: i + 1 });
  }
  rows.push(null, { entry: null }, { entry: local('local:x'), pos: 600, duration: 0 });
  const clean = R.normalize(rows);
  assert.equal(clean.length, R.MAX);
  assert.equal(clean[0].entry.id, `local:${R.MAX + 4}`, 'newest first');
  assert.equal(R.normalize('nope').length, 0);
});

check('progress is a whole percentage', () => {
  assert.equal(R.progress({ pos: 1800, duration: 3600 }), 50);
  assert.equal(R.progress({ pos: 0, duration: 3600 }), 0);
  assert.equal(R.progress(null), 0);
});

console.log(`${checks} passed, 0 failed`);
