'use strict';

/**
 * Unit tests for the radio history (renderer/core/radiolog.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'radiolog.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const L = sandbox.window.CMRadioLog;
assert.ok(L, 'window.CMRadioLog fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-05T12:00:00Z');
const station = (id, name) => ({ id, name });
const song = (title, artist = 'Artist') => ({ title, artist, song: `${artist} - ${title}` });
const ids = (rows) => Array.from(rows, (row) => `${row.title}|${row.stationName}`);

check('add keeps the newest song first and ignores a direct repeat', () => {
  let log = L.add({}, station('radio:1', 'Smoke FM'), song('Song A'), NOW - 3000);
  log = L.add(log, station('radio:1', 'Smoke FM'), song('Song B'), NOW - 2000);
  assert.deepEqual(Array.from(L.forStation(log, 'radio:1'), (row) => row.title), ['Song B', 'Song A']);
  log = L.add(log, station('radio:1', 'Smoke FM'), song('Song B'), NOW - 1000);
  assert.deepEqual(Array.from(L.forStation(log, 'radio:1'), (row) => row.title), ['Song B', 'Song A'], 'repeat counts once');
  log = L.add(log, station('radio:1', 'Smoke FM'), song('Song A'), NOW);
  assert.deepEqual(Array.from(L.forStation(log, 'radio:1'), (row) => row.title), ['Song A', 'Song B', 'Song A']);
});

check('same title with another artist is a new song', () => {
  let log = L.add({}, station('radio:1', 'Smoke FM'), song('Intro', 'A'), NOW - 2000);
  log = L.add(log, station('radio:1', 'Smoke FM'), song('Intro', 'B'), NOW - 1000);
  assert.equal(L.forStation(log, 'radio:1').length, 2);
});

check('recent merges all stations newest first and respects the limit', () => {
  let log = L.add({}, station('radio:1', 'One'), song('A1'), NOW - 5000);
  log = L.add(log, station('radio:2', 'Two'), song('B1'), NOW - 4000);
  log = L.add(log, station('radio:1', 'One'), song('A2'), NOW - 3000);
  log = L.add(log, station('radio:2', 'Two'), song('B2'), NOW - 2000);
  const rows = L.recent(log, 3);
  assert.deepEqual(Array.from(rows, (row) => row.title), ['B2', 'A2', 'B1']);
  assert.deepEqual(Array.from(rows, (row) => row.stationName), ['Two', 'One', 'Two']);
  assert.equal(L.recent(log, 20).length, 4);
});

check('per station at most 50, at most 30 stations, newest station first', () => {
  let log = {};
  for (let index = 0; index < 60; index += 1) {
    log = L.add(log, station('radio:a', 'A'), song(`A${index}`), NOW - 200000 - (60 - index) * 1000);
  }
  assert.equal(L.forStation(log, 'radio:a').length, L.LIMITS.perStation);
  assert.equal(L.forStation(log, 'radio:a')[0].title, 'A59');

  for (let index = 0; index < 35; index += 1) {
    log = L.add(log, station(`radio:s${index}`, `S${index}`), song(`X${index}`), NOW - (35 - index) * 1000);
  }
  assert.equal(log.stations.length, L.LIMITS.stations);
  assert.equal(log.stations[0].name, 'S34', 'newest station first');
  assert.equal(log.stations.some((row) => row.name === 'A'), false, 'oldest station dropped');
});

check('entries older than seven days fall out', () => {
  let log = L.add({}, station('radio:1', 'Old'), song('Old Song'), NOW - 8 * DAY);
  assert.equal(L.recent(log, 20, NOW).length, 0, 'pruned when asked with now');
  log = L.add(log, station('radio:1', 'Old'), song('New Song'), NOW);
  assert.equal(L.recent(log, 20, NOW).length, 1);
  assert.equal(L.recent(log, 20, NOW)[0].title, 'New Song');
});

check('search matches title, artist and station; empty query is recent', () => {
  let log = L.add({}, station('radio:1', 'Smoke FM'), song('Song A', 'Band One'), NOW - 2000);
  log = L.add(log, station('radio:2', 'Night'), song('Song B', 'Band Two'), NOW - 1000);
  assert.deepEqual(Array.from(L.search(log, 'band one'), (row) => row.title), ['Song A']);
  assert.deepEqual(Array.from(L.search(log, 'night'), (row) => row.title), ['Song B']);
  assert.deepEqual(Array.from(L.search(log, 'SONG'), (row) => row.title), ['Song B', 'Song A']);
  assert.equal(L.search(log, '').length, 2);
  assert.equal(L.search(log, '  ').length, 2);
  assert.equal(L.search(log, 'nichts').length, 0);
});

check('stationKey falls back to the name, clear empties', () => {
  assert.equal(L.stationKey({ id: 'radio:x', name: 'X' }), 'radio:x');
  assert.equal(L.stationKey({ name: 'Radio 7' }), 'Radio 7');
  assert.equal(L.stationKey('Radio 7'), 'Radio 7');
  assert.equal(L.stationKey(null), '');
  const log = L.add({}, 'Nur Name', song('A'), NOW);
  assert.equal(L.forStation(log, 'Nur Name').length, 1);
  assert.deepEqual(Array.from(L.clear().stations), []);
});

check('junk input never throws and never invents rows', () => {
  assert.deepEqual(Array.from(L.normalize(null).stations), []);
  assert.deepEqual(Array.from(L.normalize({ stations: 'x' }).stations), []);
  assert.deepEqual(Array.from(L.recent(undefined).length ? [1] : []), []);
  assert.equal(L.add({}, null, song('A'), NOW).stations.length, 0);
  assert.equal(L.add({}, station('radio:1', 'X'), { title: '' }, NOW).stations.length, 0);
  assert.equal(L.add({}, station('radio:1', 'X'), song('A'), 0).stations.length, 1, 'missing time falls back to now');
  const clean = L.normalize({ stations: [{ key: 'k', name: 'N', entries: [{ title: 'T', at: NOW }, null, { title: '', at: NOW }] }] }, NOW);
  assert.equal(clean.stations.length, 1);
  assert.equal(clean.stations[0].entries.length, 1);
});

console.log(`${checks} passed, 0 failed`);
