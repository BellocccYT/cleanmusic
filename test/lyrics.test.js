'use strict';

/**
 * Unit tests for renderer/core/lyrics.js – per-title offset, offline cache,
 * LRC import/export, word karaoke and the sync-editor helpers.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'lyrics.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const L = sandbox.window.CMLyrics;
assert.ok(L, 'window.CMLyrics fehlt');

let checks = 0;
const plain = (value) => JSON.parse(JSON.stringify(value));
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('parseLrc: ordinary timestamps, order and text', () => {
  const lines = L.parseLrc('[00:12.50]Second\n[00:03.00]First\nnot a line');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, 'First');
  assert.equal(lines[0].time, 3);
  assert.equal(lines[1].time, 12.5);
});

check('parseLrc: enhanced LRC keeps word marks', () => {
  const lines = L.parseLrc('[00:10.00]<00:10.00>Hello <00:10.60>world');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].text, 'Hello world');
  assert.equal(lines[0].words.length, 2);
  assert.equal(lines[0].words[1].time, 10.6);
  assert.equal(lines[0].words[1].text, 'world');
});

check('parseLrc: one text for several timestamps', () => {
  const lines = L.parseLrc('[00:01.00][00:31.00]Chorus');
  assert.deepEqual(plain(lines.map((line) => line.time)),
    [1, 31]
  );
});

check('toLrc: header, timestamps and enhanced words round-trip', () => {
  const lines = [
    { time: 1.25, text: 'Hello world' },
    { time: 4, text: 'Again', words: [{ time: 4, text: 'A' }, { time: 4.4, text: 'gain' }] },
  ];
  const text = L.toLrc(lines, { title: 'Song', artist: 'Artist', album: 'Album' });
  assert.match(text, /^\[ti:Song\]/);
  assert.match(text, /\[ar:Artist\]/);
  assert.match(text, /\[00:01\.25\]Hello world/);
  assert.match(text, /\[00:04\.00\]<00:04\.00>A <00:04\.40>gain/);
  const back = L.parseLrc(text);
  assert.deepEqual(plain(back.map((line) => line.time)),
    [1.25, 4]
  );
  assert.equal(back[1].words.length, 2);
});

check('clampOffset and totalOffset', () => {
  assert.equal(L.clampOffset(3.14), 3.1);
  assert.equal(L.clampOffset(99), 10);
  assert.equal(L.clampOffset(-99), -10);
  assert.equal(L.clampOffset('x'), 0);
  assert.equal(L.totalOffset(1.5, 2.5), 4);
  assert.equal(L.totalOffset(9, 4), 10);
});

check('setTrackOffset: immutable, removes zero, limits entries', () => {
  const map = { a: 1 };
  const next = L.setTrackOffset(map, 'b', 2.44);
  assert.deepEqual(map, { a: 1 }, 'Eingabe bleibt unberührt');
  assert.equal(next.b, 2.4);
  assert.equal(L.trackOffset(next, 'b'), 2.4);
  assert.equal(L.trackOffset(next, 'missing'), 0);
  const cleared = L.setTrackOffset(next, 'b', 0);
  assert.equal('b' in cleared, false);
  let many = {};
  for (let at = 0; at < 12; at += 1) many = L.setTrackOffset(many, `k${at}`, at + 1, 5);
  assert.equal(Object.keys(many).length, 5);
});

check('cache: put/get, newest first and limit', () => {
  let store = {};
  store = L.cachePut(store, 'a', { lines: [{ time: 1, text: 'A' }], source: 'lrclib', at: 1 });
  store = L.cachePut(store, 'b', { lines: [{ time: 2, text: 'B' }], source: 'lrclib', at: 2 });
  assert.equal(L.cacheGet(store, 'a').lines[0].text, 'A');
  assert.equal(L.cacheGet(store, 'missing'), null);
  store = L.cachePut(store, 'c', { lines: [{ time: 3, text: 'C' }], at: 3 }, { limit: 2 });
  assert.deepEqual(Object.keys(store).sort(), ['b', 'c']);
  const without = L.cacheRemove(store, 'b');
  assert.deepEqual(Object.keys(without), ['c']);
  assert.deepEqual(Object.keys(store), ['b', 'c']);
});

check('cache: keeps plain text and drops empty payloads', () => {
  const store = L.cachePut({}, 'k', { plain: 'line 1\nline 2', source: 'ovh' });
  assert.equal(store.k.plain, 'line 1\nline 2');
  assert.deepEqual(plain(L.cachePut({}, 'k', { lines: [], plain: '' })), {});
});

check('wordTimeline: enhanced marks win over the fallback', () => {
  const line = { time: 10, text: 'Hello world', words: [{ time: 10.2, text: 'Hello' }, { time: 11, text: 'world' }] };
  const words = L.wordTimeline(line, 13);
  assert.equal(words.length, 2);
  assert.equal(words[0].time, 10.2);
  assert.equal(words[0].end, 11);
  assert.equal(words[1].text, 'world');
  assert.equal(words[1].end, 13);
});

check('wordTimeline: syllable fallback stays inside the line', () => {
  const words = L.wordTimeline({ time: 0, text: 'a longer word' }, 6);
  assert.equal(words.length, 3);
  assert.equal(words[0].time, 0);
  assert.ok(words[1].time > 0 && words[1].time < words[2].time);
  assert.equal(words[2].end, 6);
});

check('karaokeAt: active word and fraction', () => {
  const words = [
    { time: 1, end: 2, text: 'A' },
    { time: 2, end: 4, text: 'B' },
  ];
  assert.deepEqual(plain(L.karaokeAt(words, 0.5)), { index: -1, fraction: 0, sung: 0 });
  assert.equal(L.karaokeAt(words, 1).index, 0);
  const mid = L.karaokeAt(words, 3);
  assert.equal(mid.index, 1);
  assert.equal(mid.fraction, 0.5);
  assert.equal(mid.sung, 2);
  assert.equal(L.karaokeAt(words, 9).fraction, 1);
});

check('sync helpers: set, shift, sort without mutating input', () => {
  const lines = [
    { time: 1, text: 'one' },
    { time: 2, text: 'two' },
  ];
  const moved = L.withLineTime(lines, 0, 5.555);
  assert.equal(moved[0].time, 5.56);
  assert.equal(lines[0].time, 1);
  const shifted = L.shiftLineTime(lines, 1, 0.1);
  assert.equal(shifted[1].time, 2.1);
  const sorted = L.sortLines(moved);
  assert.deepEqual(plain(sorted.map((line) => line.text)),
    ['two', 'one']
  );
  assert.equal(L.withLineTime(lines, 9, 4)[0].time, 1);
});

console.log(`\n${checks} Prüfungen bestanden.`);
