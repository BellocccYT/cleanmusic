'use strict';

/**
 * Unit tests for "Auf Twitch prüfen" (renderer/core/streamcheck.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '..', 'renderer', 'core');
const sandbox = { window: {} };
for (const name of ['entries.js', 'recipes.js', 'streamcheck.js']) {
  const file = path.join(dir, name);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
}
const C = sandbox.window.CMStreamCheck;
const E = sandbox.window.CMEntries;
const R = sandbox.window.CMRecipes;
assert.ok(C, 'window.CMStreamCheck fehlt');
assert.ok(E && R, 'CMEntries/CMRecipes fehlen');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const plain = (value) => JSON.parse(JSON.stringify(value));

// The same rule as streamSafe() in renderer/app.js.
function appStreamSafe(entry) {
  if (!entry) return false;
  return E.licenseCategory(entry) !== 'other' && !E.isSpotify(entry);
}

const plugin = { id: 'ytdlp', source: { id: 'youtube', label: 'YouTube' } };
const ncs = E.ncsEntry({ id: 'n1', title: 'Fearless', artist: 'Lost Sky', preview: 'https://cdn/x.mp3' });
const macleod = E.classicEntry({ id: 'km1', title: 'Wallpaper', artist: 'Kevin MacLeod', url: 'https://incompetech/x.mp3' });
const cc0 = E.openverseEntry({ id: 'ov1', title: 'Rain', artist: 'Field', url: 'https://x/rain.mp3', license: 'CC0' });
const pd = E.openverseEntry({ id: 'ov2', title: 'Old', artist: 'Archive', url: 'https://x/old.mp3', license: 'Public Domain' });
const ccNc = E.openverseEntry({ id: 'ov3', title: 'Reserved', artist: 'X', url: 'https://x/nc.mp3', license: 'Alle Rechte vorbehalten' });
const local = E.localEntry({ path: 'C:/Musik/song.mp3', title: 'Mein Song', url: 'file:///x' });
const deezer = E.previewEntry({ id: 'd1', title: 'Blinding Lights', artist: 'The Weeknd', preview: 'https://cdn/d.mp3' });
const apple = E.previewEntry({ id: 'a1', source: 'apple', title: 'Levitating', artist: 'Dua Lipa', preview: 'https://cdn/a.m4a' });
const pluginCc = E.pluginEntry(plugin, { id: 'v1', title: 'Free Beat', artist: 'Uploader', license: 'cc-by' });
const pluginBare = E.pluginEntry(plugin, { id: 'v2', title: 'Some Upload', artist: 'Channel' });
const pluginTopic = E.pluginEntry(plugin, { id: 'v3', title: 'Bad Guy', artist: 'Billie Eilish - Topic' });
const pluginOfficial = E.pluginEntry(plugin, { id: 'v4', title: 'Shape of You (Official Music Video)', artist: 'Ed Sheeran' });
const pluginVevo = E.pluginEntry(plugin, { id: 'v5', title: 'Hello', artist: 'AdeleVEVO' });
const radio = E.radioEntry({ id: 'r1', name: 'Sender', url: 'https://radio/x' });
const podcast = { id: 'pod1', kind: 'podcast', title: 'Folge 1', artist: 'Podcast', url: 'https://x/ep.mp3' };

const ALL = [ncs, macleod, cc0, pd, ccNc, local, deezer, apple, pluginCc, pluginBare, pluginTopic, pluginOfficial, pluginVevo, radio, podcast];

check('Frei: NCS, CC BY, CC0, Public Domain, Plugin-CC', () => {
  assert.deepEqual(plain(C.classify(ncs)), { level: 'free', reason: 'ncs', license: 'ncs', credit: true });
  assert.deepEqual(plain(C.classify(macleod)), { level: 'free', reason: 'ccby', license: 'by', credit: true });
  assert.deepEqual(plain(C.classify(cc0)), { level: 'free', reason: 'cc0', license: 'free', credit: false });
  assert.equal(C.classify(pd).level, 'free');
  assert.deepEqual(plain(C.classify(pluginCc)), { level: 'free', reason: 'pluginCc', license: 'by', credit: true });
});

check('Frei ist genau das, was streamSafe() erlaubt', () => {
  ALL.filter((entry) => entry.kind !== 'radio' && entry.kind !== 'podcast').forEach((entry) => {
    assert.equal(C.classify(entry).level === 'free', appStreamSafe(entry), entry.title);
    assert.equal(
      C.classify(entry, { streamSafe: appStreamSafe }).level,
      C.classify(entry).level,
      `${entry.title}: Regel aus app.js und Standard weichen ab`
    );
  });
});

check('ctx.streamSafe gewinnt (eine Regel, keine zweite)', () => {
  assert.equal(C.classify(deezer, { streamSafe: () => true }).level, 'free');
  assert.equal(C.classify(ncs, { streamSafe: () => false }).level, 'risky');
});

check('Unklar: lokal, Plugin ohne Lizenz, freie Quelle mit anderer Lizenz', () => {
  assert.deepEqual(plain(C.classify(local)), { level: 'unclear', reason: 'local', license: 'other', credit: false });
  assert.equal(C.classify(pluginBare).reason, 'pluginUnknown');
  assert.equal(C.classify(pluginBare).level, 'unclear');
  assert.equal(C.classify(ccNc).level, 'unclear');
  assert.equal(C.classify(ccNc).reason, 'unknownLicense');
  assert.equal(C.classify({ id: 'x', kind: 'weird', title: 'X' }).reason, 'unknown');
  assert.equal(C.classify(null).level, 'unclear');
});

check('CC BY-NC/-ND/-SA: unklar, nicht frei', () => {
  ['CC BY-NC 4.0', 'CC BY-ND 4.0', 'CC BY-SA 4.0', 'CC BY-NC-SA 3.0', 'CC BY NonCommercial'].forEach((license) => {
    const entry = E.openverseEntry({ id: license, title: license, artist: 'X', url: 'https://x/y.mp3', license });
    assert.deepEqual(plain(C.classify(entry)), { level: 'unclear', reason: 'restrictedLicense', license: 'other', credit: false }, license);
    assert.equal(appStreamSafe(entry), false, license);
  });
  // A plugin CC flag does not beat a stored NC licence.
  const mixed = Object.assign({}, pluginCc, { license: 'CC BY-NC 4.0' });
  assert.equal(C.classify(mixed).level, 'unclear');
});

check('Riskant: Deezer/Apple-Vorschauen und Katalogsongs über ein Plugin', () => {
  assert.deepEqual(plain(C.classify(deezer)), { level: 'risky', reason: 'catalog', license: 'other', credit: false });
  assert.equal(C.classify(apple).reason, 'catalog');
  ['Topic', 'Official', 'VEVO'].forEach((name, i) => {
    const entry = [pluginTopic, pluginOfficial, pluginVevo][i];
    assert.equal(C.classify(entry).level, 'risky', name);
    assert.equal(C.classify(entry).reason, 'pluginCatalog', name);
  });
  // A known full-title match of a catalogue preview counts as catalogue too.
  assert.equal(C.classify(pluginBare, { catalog: (entry) => entry.refId === 'v2' }).level, 'risky');
  // …but a confirmed CC licence still wins.
  assert.equal(C.classify(pluginCc, { catalog: () => true }).level, 'free');
});

check('Keine falschen Katalog-Treffer', () => {
  assert.equal(C.catalogSigns({ title: 'Topical Song', artist: 'Topic Band' }), false);
  assert.equal(C.catalogSigns({ title: 'My video diary', artist: 'Someone' }), false);
  assert.equal(C.catalogSigns({ title: 'Song', artist: 'Artist - Topic' }), true);
  assert.equal(C.catalogSigns({ title: 'Song (Offizielles Musikvideo)', artist: 'X' }), true);
});

check('Spotify (Phase 2): immer riskant, auch mit freier Lizenz', () => {
  const shapes = [
    { id: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC', kind: 'spotify', title: 'A', artist: 'B' },
    { id: 'sp1', kind: 'preview', source: 'spotify', title: 'A', artist: 'B' },
    { id: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC', kind: 'stream', title: 'A', artist: 'B' },
    { id: 'x', kind: 'plugin', refId: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC', title: 'A', artist: 'B' },
    { id: 'y', kind: 'spotify', uri: 'spotify:episode:4uLU6hMCjMI75M1A2tKUQC', title: 'Folge', artist: 'Show' },
    // An NCS release played through Spotify is still no free title.
    { id: 'z', kind: 'spotify', title: 'Fearless', artist: 'Lost Sky', license: 'NCS' },
  ];
  shapes.forEach((entry, i) => {
    assert.deepEqual(plain(C.classify(entry)), { level: 'risky', reason: 'spotify', license: C.categoryOf(entry), credit: false }, `Form ${i}`);
    assert.equal(appStreamSafe(entry), false, `Form ${i}`);
    assert.equal(C.classify(entry, { streamSafe: appStreamSafe }).level, 'risky', `Form ${i}`);
  });
  // A Spotify playlist import makes Deezer previews: catalogue, not Spotify.
  assert.equal(C.classify(deezer).reason, 'catalog');
  assert.equal(C.classify({ id: 'q', kind: 'plugin', title: 'Spotify Wrapped Song', artist: 'Spotify Fan' }).reason, 'pluginUnknown');
  assert.equal(C.summary(shapes).risky, shapes.length);
  assert.equal(C.only(shapes, 'free').length, 0);
});

check('Radio und Podcasts: nicht prüfbar', () => {
  assert.equal(C.classify(radio).level, 'na');
  assert.equal(C.classify(radio).reason, 'radio');
  assert.equal(C.classify(podcast).reason, 'podcast');
});

check('Lizenz-IDs passen zu CMRecipes.LICENSES', () => {
  const ids = new Set(R.LICENSES.map((item) => item.id));
  ALL.forEach((entry) => assert.ok(ids.has(C.classify(entry).license), entry.title));
  assert.ok(C.LEVELS.includes('free') && C.LEVELS.length === 4);
});

check('summary zählt alle Stufen und Credits', () => {
  assert.deepEqual(plain(C.summary(ALL)), { total: 15, free: 5, unclear: 3, risky: 5, na: 2, credit: 3 });
  assert.deepEqual(plain(C.summary([])), { total: 0, free: 0, unclear: 0, risky: 0, na: 0, credit: 0 });
  assert.equal(C.summary(null).total, 0);
});

check('check/filterRows/only/riskyIndexes behalten die Reihenfolge', () => {
  const list = [deezer, ncs, local, apple, cc0];
  const rows = C.check(list);
  assert.deepEqual(rows.map((row) => row.index), [0, 1, 2, 3, 4]);
  assert.deepEqual(C.filterRows(rows, 'risky').map((row) => row.entry.title), ['Blinding Lights', 'Levitating']);
  assert.equal(C.filterRows(rows, 'all').length, 5);
  assert.deepEqual(C.only(list, 'free').map((entry) => entry.title), ['Fearless', 'Rain']);
  assert.deepEqual(C.riskyIndexes(list), [3, 0]);
  // The input stays untouched.
  assert.equal(list.length, 5);
  assert.equal(list[0], deezer);
});

console.log(`streamcheck: ${checks} Prüfungen ok`);
