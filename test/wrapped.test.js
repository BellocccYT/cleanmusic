'use strict';

/**
 * Unit tests for renderer/core/wrapped.js – "Dein Jahr 2026": time window,
 * numbers from the local statistics, the short version, the slide plan,
 * palette contrast and that every text key exists in both catalogs.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const renderer = path.join(root, 'renderer');
const sandbox = { window: {} };
for (const file of ['core/stats.js', 'core/wrapped.js', 'i18n/de.js', 'i18n/en.js']) {
  const full = path.join(renderer, file);
  vm.runInNewContext(fs.readFileSync(full, 'utf8'), sandbox, { filename: full });
}
const S = sandbox.window.CMStats;
const W = sandbox.window.CMWrapped;
const CATALOGS = sandbox.window.CM_I18N_CATALOGS;
assert.ok(S, 'window.CMStats fehlt');
assert.ok(W, 'window.CMWrapped fehlt');

const plain = (value) => JSON.parse(JSON.stringify(value));
let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

// A year of listening, built with the real CMStats so the shapes match.
function sampleStats() {
  const stats = {};
  const add = (month, day, hour, id, title, artist, secs, plays, source = 'Deezer') => {
    const at = new Date(2026, month, day, hour, 0, 0);
    const entry = { id, kind: 'preview', title, artist, url: `https://cdnt-preview.dzcdn.net/${id}.mp3` };
    for (let index = 0; index < plays; index += 1) S.play(stats, { id, artist, entry, at });
    S.listen(stats, { secs, id, artist, entry, source, kind: 'preview', at });
  };
  add(0, 10, 23, 'dz:1', 'Neon Rain', 'Luna Vale', 3 * 3600, 40);
  add(2, 4, 22, 'dz:2', 'Paper Hearts', 'Luna Vale', 2 * 3600, 25);
  add(5, 12, 1, 'dz:3', 'Northbound', 'The Quiet Owls', 2 * 3600, 22);
  add(10, 20, 23, 'dz:4', 'Gold Static', 'Mira Kade', 6 * 3600, 30);
  add(10, 21, 0, 'dz:5', 'Low Tide', 'Juno & The Wires', 1.5 * 3600, 18);
  add(11, 1, 21, 'dz:6', 'Glass Choir', 'Ostro', 3600, 9);
  add(11, 2, 23, 'loc:1', 'Demo Take', 'Ostro', 1800, 4, 'Lokal');
  S.listen(stats, { secs: 900, kind: 'radio', source: 'Radio', at: new Date(2026, 4, 1, 8, 0, 0) });
  // Last year must not count.
  add(-2, 1, 12, 'dz:old', 'Old Song', 'Old Artist', 9 * 3600, 99);
  return stats;
}

const AT = new Date(2026, 11, 15, 20, 0, 0);

check('time window: 1 Dec 2026 until 31 Dec 2026, 23:59', () => {
  assert.equal(W.isOpen(new Date(2026, 11, 2, 12, 0, 0)), true);
  assert.equal(W.isOpen(new Date(2026, 11, 1, 0, 0, 0)), true, 'Start gilt ab Mitternacht');
  assert.equal(W.isOpen(new Date(2026, 10, 30, 23, 59, 59)), false, 'vor dem Start');
  assert.equal(W.isOpen(new Date(2026, 11, 31, 23, 59, 0)), true, '23:59 Uhr noch offen');
  assert.equal(W.isOpen(new Date(2026, 11, 31, 23, 59, 59, 999)), true);
  assert.equal(W.isOpen(new Date(2027, 0, 1, 0, 0, 0)), false, 'Neujahr vorbei');
  assert.equal(W.isOpen(new Date(2027, 5, 1)), false);
  const last = W.availability(new Date(2026, 11, 31, 10, 0, 0));
  assert.equal(last.open, true);
  assert.equal(last.lastDay, true);
  assert.equal(last.daysLeft, 1);
  const early = W.availability(new Date(2026, 11, 2, 12, 0, 0));
  assert.equal(early.lastDay, false);
  assert.equal(early.daysLeft, 30);
  const after = W.availability(new Date(2027, 0, 1, 0, 0, 1));
  assert.equal(after.after, true);
  assert.equal(after.daysLeft, 0);
  assert.equal(W.availability(new Date(2026, 5, 1)).before, true);
  // Numbers and ISO strings work too (smoke hook passes either).
  assert.equal(W.isOpen(new Date(2026, 11, 20).getTime()), true);
  assert.equal(W.isOpen(new Date(2027, 0, 2).toISOString()), false);
});

check('numbers from the year statistics', () => {
  const stats = sampleStats();
  const review = S.review(stats.months, { period: 'year', now: AT });
  const m = plain(W.metrics({ review, year: 2026 }));
  // 3+2+2+6+1.5+1+0.5 h titles + 15 min radio = 16 h 15 min
  assert.equal(m.minutes, 975);
  assert.equal(m.short, false);
  assert.equal(m.plays, 40 + 25 + 22 + 30 + 18 + 9 + 4);
  assert.equal(m.topArtist.name, 'Mira Kade');
  assert.equal(m.topArtist.minutes, 360);
  assert.deepEqual(m.topArtists.map((row) => row.name), ['Mira Kade', 'Luna Vale', 'The Quiet Owls', 'Juno & The Wires', 'Ostro']);
  assert.equal(m.topArtists.length, 5);
  assert.equal(m.loyalty, 'loyal', 'Mira Kade hat über 25 %');
  // Top songs: plays first, then seconds.
  assert.equal(m.topTrack.entry.title, 'Neon Rain');
  assert.deepEqual(m.topTracks.map((row) => row.entry.id), ['dz:1', 'dz:4', 'dz:2', 'dz:3', 'dz:5']);
  assert.equal(m.topTracks[0].plays, 40);
  assert.equal(m.peakMonth.index, 10, 'November');
  assert.equal(m.peakMonth.minutes, 450);
  assert.equal(m.peakMonth.active, 6);
  assert.equal(m.artistCount, 5);
  assert.equal(m.trackCount, 7);
  assert.equal(m.variety, 'focused');
  assert.equal(m.source.label, 'Deezer');
  assert.equal(m.source.kind, 'preview');
  assert.equal(m.daytime.type, 'night');
  assert.equal(m.daytime.hour, 23);
  assert.deepEqual(m.comparison, { id: 'trains', count: 4 });
  assert.equal(m.minutesTier, 'regular');
  assert.ok(!m.topTracks.some((row) => row.entry.id === 'dz:old'), 'Vorjahr zählt nicht');
});

check('metrics sums the months itself through CMStats', () => {
  const stats = sampleStats();
  const m = W.metrics({ months: stats.months, year: 2026 });
  assert.equal(m.minutes, 975);
  assert.equal(m.topArtist.name, 'Mira Kade');
});

check('history, favourites, playlists and taste', () => {
  const stats = sampleStats();
  const review = S.review(stats.months, { period: 'year', now: AT });
  const tApr = new Date(2026, 3, 1).getTime();
  const tMay = new Date(2026, 4, 1).getTime();
  const tJun = new Date(2026, 5, 1).getTime();
  const t2026 = tApr;
  const t2025 = new Date(2025, 3, 1).getTime();
  const m = W.metrics({
    review,
    year: 2026,
    history: [
      { entry: { id: 'dz:1', title: 'Neon Rain', artist: 'Luna Vale' }, plays: 40, first: tApr, last: tMay },
      { entry: { id: 'dz:2', title: 'Paper Hearts', artist: 'Luna Vale' }, plays: 25, first: t2025, last: tMay },
      { entry: { id: 'dz:3', title: 'Northbound', artist: 'The Quiet Owls' }, plays: 3, first: tJun, last: tJun },
      { entry: null, first: t2026 },
    ],
    favorites: [
      { id: 'dz:1', addedAt: t2026 },
      { id: 'dz:4', addedAt: t2026 },
      { id: 'x', addedAt: t2025 },
      { id: 'y' },
    ],
    playlists: [
      { id: 'pl-a', name: 'Nachtfahrt', items: [{ id: 'dz:1' }, { id: 'dz:4' }, { id: 'dz:4' }] },
      { id: 'pl-b', name: 'Sonntag', items: [{ id: 'dz:6' }, { id: 'unknown' }] },
      { id: 'pl-c', name: 'Leer', items: [] },
      { id: 'pl-d', name: 'Kaum gehört', items: [{ id: 'dz:6' }, { id: 'loc:1' }] },
    ],
    taste: {
      tracks: { a: { value: 1, at: t2026 }, b: { value: -1, at: t2026 }, c: { value: 1, at: t2025 } },
      artists: { d: { value: 1 } },
      skips: [{ at: tJun, a: 'x' }, { at: t2025, a: 'y' }],
    },
  });
  assert.equal(m.newCount, 2, 'zwei Titel 2026 zum ersten Mal gehört');
  assert.deepEqual(plain(m.heart), { favorites: 2, liked: 2 });
  assert.equal(m.playlist.id, 'pl-a');
  assert.equal(m.playlist.name, 'Nachtfahrt');
  assert.equal(m.playlist.minutes, 540);
  assert.equal(m.playlist.matched, 2, 'Duplikate zählen einmal');
  // 2.10: first and last title of the year, skips of the year only.
  assert.equal(m.firstTrack.title, 'Neon Rain');
  assert.equal(m.lastTrack.title, 'Northbound');
  assert.equal(m.skips, 1);
  // A playlist needs two heard titles and ten minutes.
  assert.equal(W.topPlaylist([{ id: 'x', name: 'x', items: [{ id: 'a' }] }], { a: { s: 9999 } }), null);
  assert.equal(W.topPlaylist([{ id: 'x', name: 'x', items: [{ id: 'a' }, { id: 'b' }] }], { a: { s: 200 }, b: { s: 200 } }), null);
  assert.equal(W.topPlaylist([{ id: 'x', name: 'x', items: [{ id: 'a' }, { id: 'b' }] }], { a: { s: 400 }, b: { s: 300 } }).minutes, 12);
});

check('side facts: only true notes, ordered by weight, none in the short version', () => {
  const stats = sampleStats();
  const review = S.review(stats.months, { period: 'year', now: AT });
  const tApr = new Date(2026, 3, 1).getTime();
  const m = plain(W.metrics({
    review,
    year: 2026,
    history: [{ entry: { id: 'dz:1', title: 'Neon Rain', artist: 'Luna Vale' }, plays: 40, first: tApr, last: tApr }],
    favorites: [{ id: 'dz:1', addedAt: tApr }],
    taste: { skips: [{ at: tApr, a: 'x' }, { at: tApr, a: 'y' }, { at: tApr, a: 'z' }, { at: tApr, a: 'q' }, { at: tApr, a: 'w' }] },
  }));
  const list = W.facts(m);
  const ids = list.map((row) => row.id);
  assert.equal(ids[0], 'repeat', 'meistgehörter Titel zuerst');
  assert.ok(ids.includes('share') && ids.includes('days') && ids.includes('month'));
  assert.ok(ids.includes('first') && ids.includes('skips'), 'erster Titel und Skips');
  assert.ok(!ids.includes('last'), 'erster und letzter Titel sind derselbe');
  assert.ok(!ids.includes('playlist'), 'keine Playlist dabei');
  list.forEach((row) => {
    assert.ok(row.key.startsWith('wr.fact.'));
    assert.ok(W.TEXT_KEYS.includes(row.key), `${row.key} fehlt in TEXT_KEYS`);
  });
  // Raw numbers stay raw – the story labels the hour and the month.
  assert.equal(list.find((row) => row.id === 'hour').params.hour, 23);
  assert.equal(list.find((row) => row.id === 'month').params.month, 10);
  // Thresholds: two plays are no "repeat" story, five skips are.
  const quiet = W.facts({ short: false, minutes: 10, topTrack: { plays: 2, entry: { title: 'x' } }, artistCount: 0, heart: {}, skips: 4 });
  assert.ok(!quiet.some((row) => row.id === 'repeat'));
  assert.ok(!quiet.some((row) => row.id === 'skips'));
  assert.deepEqual(plain(W.facts({ short: true })), []);
  assert.deepEqual(plain(W.facts(null)), []);
  // Each fact definition appears once in the text key list.
  W.FACTS.forEach((row) => assert.ok(W.TEXT_KEYS.includes(`wr.fact.${row.id}`)));
});

check('slide plan for a full year', () => {
  const stats = sampleStats();
  const review = S.review(stats.months, { period: 'year', now: AT });
  const m = W.metrics({
    review,
    year: 2026,
    favorites: [{ id: 'dz:1', addedAt: new Date(2026, 1, 1).getTime() }],
    playlists: [{ id: 'p', name: 'P', items: [{ id: 'dz:1' }, { id: 'dz:4' }] }],
  });
  const slides = plain(W.plan(m));
  assert.deepEqual(
    slides.map((row) => row.id),
    ['intro', 'minutes', 'daytime', 'month', 'variety', 'facts', 'source', 'playlist', 'heart', 'artist', 'artists', 'song', 'songs', 'share']
  );
  // 2.10: "Side facts" – up to six cards on the slide, one note on every other slide.
  const factsSlide = slides.find((row) => row.id === 'facts');
  assert.equal(factsSlide.list.length, 6);
  assert.deepEqual(factsSlide.list.map((row) => row.id), ['repeat', 'share', 'days', 'month', 'artists', 'hour']);
  assert.equal(typeof factsSlide.list[0].key, 'string');
  const withSide = slides.filter((row) => row.side);
  assert.equal(withSide.length, 11, 'jede inhaltliche Folie hat eine Randnotiz');
  withSide.forEach((row) => assert.ok(W.TEXT_KEYS.includes(row.side.key), `${row.id}: ${row.side.key}`));
  assert.equal(slides.find((row) => row.id === 'minutes').side.id, 'repeat');
  assert.ok(!slides.find((row) => row.id === 'intro').side);
  assert.ok(!slides.find((row) => row.id === 'share').side);
  // Music: previews only on the top-song slides, generated music elsewhere.
  slides.forEach((row) => {
    assert.equal(row.music, row.id === 'song' || row.id === 'songs' ? 'preview' : 'synth', row.id);
  });
  assert.equal(slides.find((row) => row.id === 'song').track, 0);
  assert.equal(slides.find((row) => row.id === 'songs').track, 1);
  assert.equal(slides[slides.length - 1].duration, 0, 'Teilen-Karte bleibt stehen');
  slides.slice(0, -1).forEach((row) => assert.ok(row.duration >= 4000, `${row.id} zu kurz`));
  // Neighbours never share a palette.
  slides.forEach((row, index) => {
    assert.ok(row.palette >= 0 && row.palette < W.PALETTES.length);
    if (index) assert.notEqual(row.palette, slides[index - 1].palette, `${row.id} gleiche Farbe wie davor`);
  });
  // Deterministic.
  assert.deepEqual(plain(W.plan(m)), slides);
});

check('slides without data are left out', () => {
  const stats = {};
  const at = new Date(2026, 6, 1, 14, 0, 0);
  const entry = { id: 'one', title: 'Only One', artist: 'Solo' };
  S.play(stats, { id: 'one', artist: 'Solo', entry, at });
  S.listen(stats, { secs: 40 * 60, id: 'one', artist: 'Solo', entry, source: 'Mein Plugin', kind: 'plugin', at });
  const m = W.metrics({ months: stats.months, year: 2026 });
  assert.equal(m.short, false);
  assert.equal(m.source.kind, 'plugin');
  const ids = plain(W.plan(m)).map((row) => row.id);
  assert.ok(!ids.includes('artists'), 'nur ein Artist – keine Top 5');
  assert.ok(!ids.includes('songs'), 'nur ein Titel – keine Top 5');
  assert.ok(!ids.includes('playlist'));
  assert.ok(!ids.includes('heart'));
  assert.ok(ids.includes('artist') && ids.includes('song'));
  assert.equal(ids[0], 'intro');
  assert.equal(ids[ids.length - 1], 'share');
});

check('short version below 30 minutes', () => {
  const stats = {};
  const at = new Date(2026, 11, 1, 9, 0, 0);
  const entry = { id: 'tiny', title: 'Tiny', artist: 'Someone' };
  S.play(stats, { id: 'tiny', artist: 'Someone', entry, at });
  S.listen(stats, { secs: 12 * 60, id: 'tiny', artist: 'Someone', entry, source: 'Deezer', kind: 'preview', at });
  const m = W.metrics({ months: stats.months, year: 2026 });
  assert.equal(m.minutes, 12);
  assert.equal(m.short, true);
  const ids = plain(W.plan(m)).map((row) => row.id);
  assert.deepEqual(ids, ['intro', 'short', 'share']);
  assert.equal(W.textKeys('short', m).title, 'wr.short.title');
  // Nothing at all: still a friendly story, never an empty slide.
  const empty = W.metrics({ months: {}, year: 2026 });
  assert.equal(empty.minutes, 0);
  assert.equal(empty.short, true);
  assert.equal(empty.topArtist, null);
  assert.equal(empty.topTrack, null);
  assert.equal(empty.daytime, null);
  assert.equal(empty.peakMonth, null);
  assert.deepEqual(plain(W.plan(empty)).map((row) => row.id), ['intro', 'short', 'share']);
  assert.equal(W.textKeys('short', empty).title, 'wr.short.titleEmpty');
  // Garbage in → no crash.
  assert.equal(W.metrics(null).short, true);
  assert.equal(W.metrics({ review: { secs: 'x', topArtists: [null, ['A', null]], topTracks: [null, {}] } }).topArtists.length, 0);
});

check('comparison, tiers, daytime and source kinds', () => {
  assert.deepEqual(plain(W.comparison(30 * 24 * 60)), { id: 'days', count: 30 });
  assert.deepEqual(plain(W.comparison(3000)), { id: 'flights', count: 5 });
  assert.deepEqual(plain(W.comparison(1000)), { id: 'trains', count: 4 });
  assert.deepEqual(plain(W.comparison(400)), { id: 'movies', count: 3 });
  assert.deepEqual(plain(W.comparison(280)), { id: 'matches', count: 3 });
  assert.deepEqual(plain(W.comparison(40)), { id: 'songs', count: 11 });
  assert.deepEqual(plain(W.comparison(1)), { id: 'songs', count: 1 });
  assert.equal(W.minutesTier(100), 'starter');
  assert.equal(W.minutesTier(2000), 'regular');
  assert.equal(W.minutesTier(9000), 'devoted');
  assert.equal(W.minutesTier(40000), 'legend');
  assert.equal(W.varietyTier(10), 'focused');
  assert.equal(W.varietyTier(80), 'curious');
  assert.equal(W.varietyTier(400), 'explorer');
  const hours = (hour) => Array.from({ length: 24 }, (_v, index) => (index === hour ? 100 : 1));
  assert.equal(W.daytime(hours(7)).type, 'early');
  assert.equal(W.daytime(hours(13)).type, 'day');
  assert.equal(W.daytime(hours(19)).type, 'evening');
  assert.equal(W.daytime(hours(2)).type, 'night');
  assert.equal(W.daytime(hours(23)).hour, 23);
  assert.equal(W.daytime(new Array(24).fill(5)).type, 'allday');
  assert.equal(W.daytime(new Array(24).fill(0)), null);
  assert.equal(W.daytime(null), null);
  assert.equal(W.sourceKind('Lokal'), 'local');
  assert.equal(W.sourceKind('Radio'), 'radio');
  assert.equal(W.sourceKind('Apple Music'), 'preview');
  assert.equal(W.sourceKind('Deezer'), 'preview');
  assert.equal(W.sourceKind('Openverse'), 'free');
  assert.equal(W.sourceKind('incompetech'), 'free');
  assert.equal(W.sourceKind('YouTube'), 'plugin');
  assert.equal(W.sourceKind(''), 'other');
  assert.equal(W.sourceKind('Sonstige'), 'other');
});

check('palettes stay readable', () => {
  W.PALETTES.forEach((row) => {
    [row.bg1, row.bg2].forEach((bg) => {
      assert.ok(W.contrast(row.ink, bg) >= 4.5, `${row.id}: Text ${row.ink} auf ${bg} = ${W.contrast(row.ink, bg).toFixed(2)}`);
      assert.ok(W.contrast(row.accent, bg) >= 3, `${row.id}: Akzent ${row.accent} auf ${bg} = ${W.contrast(row.accent, bg).toFixed(2)}`);
    });
  });
  assert.equal(W.palette(-1).id, W.PALETTES[W.PALETTES.length - 1].id);
  assert.equal(W.palette(W.PALETTES.length).id, W.PALETTES[0].id);
});

check('every text key exists in German and English', () => {
  const missing = plain(W.TEXT_KEYS).filter((key) => !CATALOGS.de[key] || !CATALOGS.en[key]);
  assert.deepEqual(missing, [], `fehlende Schlüssel: ${missing.join(', ')}`);
  assert.ok(W.TEXT_KEYS.length > 40);
  // Keys used by the story script and app.js.
  const used = new Set();
  for (const file of ['wrapped-story.js', 'app.js']) {
    const source = fs.readFileSync(path.join(renderer, file), 'utf8');
    for (const match of source.matchAll(/'(wr\.[A-Za-z0-9_.]+)'/g)) used.add(match[1]);
  }
  assert.ok(used.size > 10, `zu wenige wr.*-Schlüssel gefunden: ${used.size}`);
  const unknown = Array.from(used).filter((key) => !key.endsWith('.') && (!CATALOGS.de[key] || !CATALOGS.en[key]));
  assert.deepEqual(unknown, [], `unbekannte Schlüssel: ${unknown.join(', ')}`);
  // Placeholders match between the languages.
  const names = (text) => Array.from(String(text).matchAll(/\{(\w+)\}/g)).map((m) => m[1]).sort().join(',');
  Object.keys(CATALOGS.de)
    .filter((key) => key.startsWith('wr.'))
    .forEach((key) => assert.equal(names(CATALOGS.en[key]), names(CATALOGS.de[key]), `Platzhalter in ${key}`));
});

check('badges for the share card', () => {
  assert.deepEqual(plain(W.badges({ daytime: { type: 'night' }, variety: 'explorer', short: false })), ['wr.badge.night', 'wr.badge.explorer']);
  assert.deepEqual(plain(W.badges({ short: true })), []);
});

console.log(`\n${checks} Prüfungen bestanden (wrapped).`);
