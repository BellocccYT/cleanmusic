'use strict';

// Safety net (core/safety.js): daily snapshots, noticing a lost storage,
// joining a snapshot with the current data. No Electron, no files.

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const window = {};
const context = vm.createContext({ window, console });
['core/text', 'core/persist', 'core/migrations', 'core/stats', 'core/follow', 'core/podcasts', 'core/achievements', 'core/safety'].forEach((name) => {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'renderer', `${name}.js`), 'utf8'), context, { filename: `${name}.js` });
});
const S = window.CMSafety;
const node = require('../renderer/core/safety.js');
const plain = (value) => JSON.parse(JSON.stringify(value));

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const K = window.CMPersist.STORAGE;
const song = (id, extra) => Object.assign({ id, kind: 'preview', title: `T ${id}`, artist: 'A' }, extra);
const month = (secs, plays, tracks = {}) => ({ secs, plays, hours: new Array(24).fill(secs / 24), tracks, artists: { A: { s: secs, p: plays } }, sources: { Deezer: secs } });
const full = () => ({
  [K.schema]: JSON.stringify({ version: 1, history: [] }),
  [K.settings]: JSON.stringify({ theme: 'aurora', onboarded: true }),
  [K.stats]: JSON.stringify({ months: { '2026-11': month(60000, 364, { a: { s: 900, p: 5, e: song('a') } }), '2026-12': month(130000, 620) }, weeks: { '2026-W51': { secs: 5000, plays: 20, artists: { A: 5000 } } } }),
  [K.history]: JSON.stringify([{ entry: song('a'), plays: 5, first: 10, last: 500 }, { entry: song('b'), plays: 2, first: 20, last: 400 }]),
  [K.collection]: JSON.stringify({ favorites: [song('a'), song('b')], playlists: [{ id: 'p1', name: 'Alt', updatedAt: 5, items: [song('a')] }], folders: [{ id: 'f1', name: 'O' }] }),
  [K.taste]: JSON.stringify({ tracks: { x: { value: 1, at: 5 } }, artists: {}, skips: [{ t: 't', a: 'a', at: 1 }], revision: 3 }),
  [K.supporter]: JSON.stringify({ unlocked: true, how: 'code', at: 1, items: ['background:fv'] }),
  [K.sync]: JSON.stringify({ enabled: true, known: { 'fav:a': {} } }),
  [K.quality]: JSON.stringify({ items: {} }),
});
const storageOf = (keys) => S.memoryStorage(keys);
const row = (name, at, secs, extra = {}) => ({ name, at, summary: Object.assign({ secs, plays: 1, history: 2, favorites: 2, playlists: 1, tracks: 1, awards: 0 }, extra) });

check('collect leaves out the marker, sync state, room and refillable caches', () => {
  const keys = S.collect(storageOf(Object.assign(full(), { [K.safety]: '{}', [K.room]: '{}', [K.openverseCache]: '{}', [K.quarantine]: '{}', [K.schemaSnapshot]: '{}', other: '1' })));
  [K.safety, K.sync, K.room, K.openverseCache, K.quarantine, K.schemaSnapshot, 'other'].forEach((name) => assert.equal(name in keys, false, name));
  assert.equal(K.stats in keys && K.supporter in keys, true);
});

check('build and readHead: the facts stand before the data', () => {
  const { text, summary } = S.build(storageOf(full()), { now: 1234, version: '2.18.1' });
  assert.deepEqual(plain(summary), { secs: 190000, plays: 984, history: 2, favorites: 2, playlists: 1, tracks: 1, awards: 0 });
  const head = S.readHead(text.slice(0, 600));
  assert.equal(head.at, 1234);
  assert.equal(head.version, '2.18.1');
  assert.deepEqual(plain(head.summary), plain(summary));
  assert.equal(S.readHead('{"app":"CleanMusic","kind":"backup","keys":{}}'), null);
  assert.equal(S.readHead('kaputt'), null);
  assert.equal(node.readHead(text).at, 1234, 'main.js reads the same head');
});

check('lossOf: a new storage next to a richer snapshot is a loss', () => {
  const rows = [row('auto-2026-12-20.json', 100, 180000), row('auto-2026-12-21.json', 200, 190000)];
  const now = S.summary({});
  assert.equal(S.lossOf({ marker: null, now, rows }).name, 'auto-2026-12-21.json', 'newest one');
  assert.equal(S.lossOf({ marker: null, now, rows: [] }), null, 'nothing to offer');
  assert.equal(S.lossOf({ marker: null, now: rows[1].summary, rows }), null, 'nothing missing');
  assert.equal(S.lossOf({ marker: null, now, rows: [row('auto-2026-12-21.json', 200, 0, { history: 0, favorites: 0, tracks: 0 })] }), null, 'empty snapshot');
});

check('lossOf: with a marker only vanished listening time counts', () => {
  const rows = [row('auto-2026-12-21.json', 200, 190000, { favorites: 80, history: 300 })];
  const marker = { id: 's1' };
  assert.equal(S.lossOf({ marker, now: { secs: 190500, history: 0, favorites: 0, tracks: 0 }, rows }), null, 'clearing the history is a choice');
  assert.equal(S.lossOf({ marker, now: { secs: 800 }, rows }).name, 'auto-2026-12-21.json');
  assert.equal(S.lossOf({ marker: { id: 's1', ignore: 200 }, now: { secs: 800 }, rows }), null, 'declined before');
  assert.equal(S.lossOf({ marker, now: { secs: 10 }, rows: [row('auto-2026-12-21.json', 200, 300)] }), null, 'too little to judge');
});

check('lossOf skips a poor newer snapshot', () => {
  const rows = [row('auto-2026-12-20.json', 100, 190000), row('auto-2026-12-21.json', 200, 700)];
  assert.equal(S.lossOf({ marker: null, now: S.summary({}), rows }).name, 'auto-2026-12-20.json');
});

check('prune keeps seven days and always the richest snapshot', () => {
  const rows = Array.from({ length: 10 }, (_, day) => row(`auto-2026-12-${String(day + 1).padStart(2, '0')}.json`, day, day === 1 ? 99999 : 1000 + day));
  assert.deepEqual(plain(S.prune(rows)), ['auto-2026-12-03.json', 'auto-2026-12-01.json']);
  assert.deepEqual(plain(S.prune(rows.slice(0, 7))), []);
  assert.deepEqual(plain(S.prune([{ name: 'vor-schema-0-1.json', at: 1 }, { name: '../x', at: 2 }], 0)), [], 'foreign files stay');
  assert.equal(S.fileName(new Date(2026, 11, 3)), 'auto-2026-12-03.json');
});

check('stats mergeMax: larger value wins, never added, repeatable', () => {
  const mine = { months: { '2026-12': month(780, 5, { b: { s: 60, p: 1, e: song('b') } }) }, weeks: {} };
  const theirs = JSON.parse(full()[K.stats]);
  const once = window.CMStats.mergeMax(mine, theirs);
  assert.equal(once.months['2026-12'].secs, 130000);
  assert.equal(once.months['2026-11'].plays, 364);
  assert.equal(once.months['2026-12'].tracks.b.e.id, 'b', 'new titles stay');
  assert.equal(once.weeks['2026-W51'].artists.A, 5000);
  assert.deepEqual(plain(window.CMStats.mergeMax(once, theirs)), plain(once), 'idempotent');
  assert.deepEqual(plain(window.CMStats.mergeMax(theirs, mine)).months['2026-12'].secs, 130000, 'order does not matter');
  assert.deepEqual(plain(window.CMStats.mergeMax(null, 'x')), { months: {}, weeks: {} });
  assert.equal(mine.months['2026-12'].secs, 780, 'inputs stay untouched');
});

check('restore into an empty storage brings everything back', () => {
  const { text } = S.build(storageOf(full()), { now: 1 });
  const storage = storageOf({});
  const result = S.restore(storage, JSON.parse(text), window.CMMigrations);
  assert.equal(result.ok, true);
  [K.settings, K.stats, K.history, K.collection, K.taste, K.supporter, K.quality].forEach((name) => assert.equal(storage.getItem(name), full()[name], name));
  assert.equal(storage.getItem(K.sync), null);
  assert.equal(S.restore(storage, JSON.parse(text), window.CMMigrations).ok, true);
  assert.deepEqual(plain(S.summary(S.collect(storage))), plain(S.summary(full())), 'twice changes no number');
});

check('restore joins with what is there and keeps new things', () => {
  const current = {
    [K.settings]: JSON.stringify({ theme: 'nacht' }),
    [K.stats]: JSON.stringify({ months: { '2026-12': month(780, 5) } }),
    [K.history]: JSON.stringify([{ entry: song('c'), plays: 1, first: 900, last: 900 }, { entry: song('a'), plays: 1, first: 800, last: 800 }]),
    [K.collection]: JSON.stringify({ favorites: [song('c')], playlists: [{ id: 'p1', name: 'Neu', updatedAt: 9, items: [] }], folders: [] }),
    [K.supporter]: JSON.stringify({ unlocked: false, items: ['theme:gold'] }),
    [K.seenVersion]: '"2.18.1"',
  };
  const changes = S.mergeKeys(current, Object.assign(full(), { [K.seenVersion]: '"2.17.1"' }));
  const read = (name) => JSON.parse(changes[name]);
  assert.equal(read(K.settings).theme, 'aurora', 'choices come from the snapshot');
  assert.deepEqual(read(K.collection).favorites.map((entry) => entry.id), ['c', 'a', 'b']);
  assert.equal(read(K.collection).playlists[0].name, 'Neu', 'newer playlist wins');
  assert.equal(read(K.collection).folders.length, 1);
  assert.deepEqual(read(K.history).map((item) => [item.entry.id, item.plays, item.first, item.last]), [['c', 1, 900, 900], ['a', 5, 10, 800], ['b', 2, 20, 400]]);
  assert.deepEqual(read(K.supporter).items, ['theme:gold', 'background:fv']);
  assert.equal(read(K.supporter).unlocked, true);
  assert.equal(K.seenVersion in changes, false);
});

check('lists that device sync already brought back are not revived', () => {
  const current = { [K.collection]: JSON.stringify({ favorites: [song('c')], playlists: [], folders: [] }) };
  assert.equal(K.collection in S.mergeKeys(current, full(), { synced: true }), false);
  assert.equal(K.collection in S.mergeKeys({}, full(), { synced: true }), true, 'but an empty storage gets them');
  assert.equal(S.syncedLists(full()[K.sync]), true);
  assert.equal(S.syncedLists(JSON.stringify({ enabled: true, known: {} })), false);
  assert.equal(S.syncedLists('kaputt'), false);
});

check('broken, foreign and newer snapshots are refused', () => {
  const storage = storageOf({});
  assert.equal(S.restore(storage, { app: 'X' }, window.CMMigrations).error, 'invalid');
  assert.equal(S.restore(storage, { app: 'CleanMusic', kind: 'snapshot', schema: 99, keys: {} }, window.CMMigrations).error, 'newer');
  assert.deepEqual(plain(S.mergeKeys({}, { [K.stats]: '{kaputt', fremd: '1' })), {});
  assert.deepEqual(plain(S.mergeKeys({ [K.history]: '[]' }, { [K.history]: '{}' })), {}, 'wrong type');
  assert.equal(storage.length, 0);
});

check('a full storage while restoring is reported', () => {
  const storage = storageOf({});
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(S.restore(storage, JSON.parse(S.build(storageOf(full())).text), window.CMMigrations).error, 'write');
});

check('applyPending restores once, before the app reads anything', () => {
  const { text } = S.build(storageOf(full()), { now: 1 });
  const storage = storageOf({ [K.safety]: JSON.stringify({ id: '', pending: 'auto-2026-12-21.json' }) });
  let reads = 0;
  const bridge = { snapshotReadSync: () => { reads += 1; return text; }, snapshotListSync: () => [] };
  assert.equal(S.applyPending(storage, bridge, window.CMMigrations).restored.ok, true);
  assert.equal(S.readMarker(storage).pending, undefined);
  assert.equal(Boolean(S.readMarker(storage).id), true);
  S.applyPending(storage, bridge, window.CMMigrations);
  assert.equal(reads, 1);
  const evil = storageOf({ [K.safety]: JSON.stringify({ pending: '../../geheim.json' }) });
  assert.equal(S.applyPending(evil, bridge, window.CMMigrations).restored.ok, false);
  assert.equal(reads, 1, 'only own file names');
});

check('applyPending notices a storage that was created anew', () => {
  const bridge = { snapshotListSync: () => [row('auto-2026-12-21.json', 5, 190000)] };
  assert.equal(S.applyPending(storageOf({}), bridge, window.CMMigrations).loss.name, 'auto-2026-12-21.json');
  S.report.loss = null;
  assert.equal(S.applyPending(storageOf({ [K.safety]: '{"id":"s1"}' }), bridge, window.CMMigrations).loss, null);
  assert.equal(S.applyPending(storageOf({}), undefined, window.CMMigrations).loss, null, 'web and Android: nothing to do');
});

console.log(`\nsafety: ${checks} passed, 0 failed`);
