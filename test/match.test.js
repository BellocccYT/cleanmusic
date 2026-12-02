'use strict';

/**
 * Unit tests for the full-title match rules (renderer/core/match.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { window: {}, URL };
for (const name of ['similar.js', 'match.js']) {
  const file = path.join(__dirname, '..', 'renderer', 'core', name);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
}
const M = sandbox.window.CMMatch;
assert.ok(M, 'window.CMMatch fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

check('queries: original first, then loose title + main artist, album, no repeats', () => {
  assert.deepEqual(plain(M.queries({ title: 'Seven (feat. Latto) [Explicit]', artist: 'Jung Kook, Latto', album: 'GOLDEN' })), [
    'Jung Kook, Latto Seven (feat. Latto) [Explicit]',
    'Jung Kook Seven',
    'Seven GOLDEN',
  ]);
  assert.deepEqual(plain(M.queries({ title: 'Bohemian Rhapsody - Remastered 2011', artist: 'Queen', album: 'A Night at the Opera' })), [
    'Queen Bohemian Rhapsody - Remastered 2011',
    'Queen Bohemian Rhapsody',
    'Bohemian Rhapsody A Night at the Opera',
  ]);
  // Nothing to loosen and the album repeats the title: one query only.
  assert.deepEqual(plain(M.queries({ title: 'Roller', artist: 'Apache 207', album: 'Roller' })), ['Apache 207 Roller']);
  // Plain albums ("Single") say nothing.
  assert.deepEqual(plain(M.queries({ title: 'Easy', artist: 'Cro', album: 'Single' })), ['Cro Easy']);
  // Without artist the loose title is searched alone.
  assert.deepEqual(plain(M.queries({ title: 'Theme (Main Title)', artist: '' })), ['Theme (Main Title)', 'Theme']);
  assert.deepEqual(plain(M.queries({ title: '' })), []);
  assert.ok(M.queries({ title: 'a (b) - c', artist: 'x', album: 'y z' }).length <= M.LIMITS.queries);
});

check('queries keep non-Latin titles', () => {
  const list = M.queries({ title: '夜に駆ける', artist: 'YOASOBI', album: 'THE BOOK' });
  assert.equal(list[0], 'YOASOBI 夜に駆ける');
  assert.ok(list.includes('夜に駆ける THE BOOK'));
});

check('loose track only when something changes', () => {
  assert.equal(M.looseTrack({ title: 'Roller', artist: 'Apache 207' }), null);
  assert.deepEqual(plain(M.looseTrack({ title: 'Seven (feat. Latto)', artist: 'Jung Kook, Latto', duration: 184 })), {
    title: 'Seven',
    artist: 'Jung Kook',
    duration: 184,
  });
});

check('length tolerance: close is best, music videos with an intro still pass', () => {
  assert.equal(M.durationPoints(201, 201), 30);
  assert.equal(M.durationPoints(201, 204), 30);
  assert.equal(M.durationPoints(600, 611), 30, '2 % of a long title');
  assert.equal(M.durationPoints(201, 210), 22);
  assert.equal(M.durationPoints(201, 224), 12);
  assert.equal(M.durationPoints(201, 250), 0, 'video intro');
  assert.equal(M.durationPoints(201, 300), -15);
  assert.equal(M.durationPoints(201, 600), -35);
  assert.equal(M.durationPoints(0, 200), 0, 'unknown length is neutral');
  assert.equal(M.durationPoints(200, 0), 0);
});

check('score: title + artist + length, versions and long mixes lose', () => {
  const wanted = { title: 'Bohemian Rhapsody - Remastered 2011', artist: 'Queen', duration: 355 };
  const audio = M.score({ id: 'a', title: 'Bohemian Rhapsody', artist: 'Queen', duration: 354 }, wanted);
  assert.equal(audio.score, 100);
  const video = M.score({ id: 'b', title: 'Bohemian Rhapsody (Official Video Remastered)', artist: 'Queen', duration: 367 }, wanted);
  assert.ok(video.score >= 80 && video.score < 100, `video ${video.score}`);
  const live = M.score({ id: 'c', title: 'Bohemian Rhapsody (Live Aid 1985)', artist: 'Queen', duration: 360 }, wanted);
  assert.deepEqual(plain(live.unwanted), ['live']);
  assert.ok(live.score < audio.score - 25);
  const cover = M.score({ id: 'd', title: 'Bohemian Rhapsody (Queen Cover)', artist: 'Some Choir', duration: 356 }, wanted);
  assert.ok(cover.score < M.LIMITS.minScore, `cover ${cover.score}`);
  const other = M.score({ id: 'e', title: 'Radio Ga Ga', artist: 'Queen', duration: 355 }, wanted);
  assert.equal(other.reject, 'title');
  assert.equal(other.score, -Infinity);
  const mix = M.score({ id: 'f', title: 'Bohemian Rhapsody 10 hours', artist: 'Queen', duration: 36000 }, wanted);
  assert.equal(mix.reject, 'long');
  // "live" in the wanted title is not a penalty.
  const wantedLive = { title: 'Easy (Live)', artist: 'CRO', duration: 288 };
  assert.deepEqual(plain(M.score({ id: 'g', title: 'Easy (Live Wetten, dass...?)', artist: 'Cro', duration: 274 }, wantedLive).unwanted), []);
});

check('score: artist variants (duo, "The", main artist in the upload title)', () => {
  const wanted = { title: 'Madonna', artist: 'Bausa & Apache 207', duration: 196 };
  const duo = M.score({ title: 'MADONNA (OFFICIAL VIDEO)', artist: 'BAUSA vs. APACHE 207', duration: 212 }, wanted);
  assert.ok(duo.artist >= 18, `artist ${duo.artist}`);
  assert.ok(duo.score >= M.LIMITS.minScore);
  const beatles = M.score({ title: 'Hey Jude', artist: 'Beatles', duration: 431 }, { title: 'Hey Jude', artist: 'The Beatles', duration: 431 });
  assert.equal(beatles.artist, 25);
  const channel = M.score({ title: 'Kraftwerk - Das Model (1978)', artist: 'Kling Klang', duration: 220 }, { title: 'Das Model', artist: 'Kraftwerk', duration: 220 });
  assert.equal(channel.artist, 15);
  // Same title, no artist, same length → still a candidate; without length not.
  assert.ok(M.score({ title: 'Haus am See', artist: 'x', duration: 215 }, { title: 'Haus am See', artist: 'Peter Fox', duration: 215 }).score >= M.LIMITS.minScore);
  assert.ok(M.score({ title: 'Haus am See', artist: 'x', duration: 0 }, { title: 'Haus am See', artist: 'Peter Fox', duration: 215 }).score < M.LIMITS.minScore);
});

check('score works with non-Latin titles', () => {
  const fit = M.score({ title: '夜に駆ける', artist: 'YOASOBI', duration: 261 }, { title: '夜に駆ける', artist: 'YOASOBI', duration: 259 });
  assert.ok(fit.score >= 95, `score ${fit.score}`);
});

check('rank: excluded and tried refs are skipped, best first, no duplicates', () => {
  const wanted = { title: 'Eine kleine Nachtmusik', artist: 'Amadeus Kinder Klassik', duration: 101 };
  const results = [
    { id: 'gone', title: 'Eine kleine Nachtmusik', artist: 'Amadeus Kinder Klassik', duration: 101 },
    { id: 'ok', title: 'Eine kleine Nachtmusik', artist: 'Amadeus Kinder Klassik - Topic', duration: 102 },
    { id: 'ok', title: 'Eine kleine Nachtmusik', artist: 'Amadeus Kinder Klassik - Topic', duration: 102 },
    { id: 'karaoke', title: 'Eine kleine Nachtmusik Karaoke', artist: 'Amadeus Kinder Klassik', duration: 101 },
    { id: 'mozart', title: 'Mozart - Eine kleine Nachtmusik', artist: 'Berliner Philharmoniker', duration: 1080 },
  ];
  const all = M.rank(results, wanted);
  assert.equal(all[0].candidate.id, 'gone');
  assert.deepEqual(plain(all.map((row) => row.candidate.id)), ['gone', 'ok']);
  const next = M.rank(results, wanted, { tried: new Set(['gone']) });
  assert.deepEqual(plain(next.map((row) => row.candidate.id)), ['ok']);
  assert.deepEqual(plain(M.rank(results, wanted, { exclude: ['gone', 'ok'] })), []);
  assert.equal(M.bestScore([], wanted), null);
  assert.ok(M.bestScore(results, wanted) >= 95);
});

check('weak fits: title words alone are not enough', () => {
  const wanted = { title: 'Eine kleine Nachtmusik', artist: 'Amadeus Kinder Klassik', duration: 101 };
  // A school concert: title words, no artist, 24 s longer.
  const concert = M.score(
    { id: 'DUKB9jFQ3Ak', title: 'Eine kleine Nachtmusik, Wolfgang Amadeus Mozart. Musikschule Sommerkonzert 2014', artist: 'Nesehanim', duration: 125 },
    wanted
  );
  assert.equal(concert.reject, 'weak');
  assert.ok(concert.score >= M.LIMITS.minScore, 'the score alone would pass');
  assert.deepEqual(plain(M.rank([{ id: 'DUKB9jFQ3Ak', title: 'Eine kleine Nachtmusik, Wolfgang Amadeus Mozart. Musikschule Sommerkonzert 2014', artist: 'Nesehanim', duration: 125 }], wanted)), []);
  // Same length is evidence enough.
  assert.equal(M.score({ title: 'Eine kleine Nachtmusik', artist: 'Kinderchor', duration: 101 }, wanted).reject, '');
});

check('mentioned refs: ids an error names, whole words only', () => {
  const results = [{ id: '2_k4_tjO6oc' }, { id: 'DUKB9jFQ3Ak' }, { id: 'abc' }, { id: 'k4_tjO' }];
  assert.deepEqual(plain(M.mentionedRefs('2_k4_tjO6oc: This video is not available', results)), ['2_k4_tjO6oc']);
  assert.deepEqual(plain(M.mentionedRefs('Fehler (abc) bei DUKB9jFQ3Ak.', results)), ['DUKB9jFQ3Ak'], 'short ids never');
  assert.deepEqual(plain(M.mentionedRefs('Kein passender voller Titel', results)), []);
  assert.deepEqual(plain(M.mentionedRefs('', results)), []);
});

check('decide: known ref → plugin match → searches → preview', () => {
  const base = { now: NOW, canResolve: true, canMatch: true, canSearch: true, queries: ['q a', 'q b'], resolves: 0 };
  assert.equal(M.decide(Object.assign({}, base, { known: 'r1', done: [] })).step, 'known');
  // A remembered ref that is known to be unusable is not resolved again.
  assert.equal(M.decide(Object.assign({}, base, { known: 'r1', knownBad: true, done: [] })).step, 'match');
  assert.equal(M.decide(Object.assign({}, base, { known: 'r1', done: ['known'] })).step, 'match');
  assert.deepEqual(plain(M.decide(Object.assign({}, base, { done: ['match'], started: NOW }))), { step: 'search', index: 0, query: 'q a' });
  assert.deepEqual(plain(M.decide(Object.assign({}, base, { done: ['match', 'q0'], started: NOW }))), { step: 'search', index: 1, query: 'q b' });
  assert.deepEqual(plain(M.decide(Object.assign({}, base, { done: ['match', 'q0', 'q1'], started: NOW }))), { step: 'preview', why: 'exhausted' });
  // The resolve budget ends the searches.
  assert.equal(M.decide(Object.assign({}, base, { done: ['match'], resolves: M.LIMITS.resolves, started: NOW })).step, 'preview');
});

check('decide: second try without search uses the loose title once', () => {
  const base = { now: NOW, canResolve: true, canMatch: true, canSearch: false, queries: ['q'], loose: true };
  assert.equal(M.decide(Object.assign({}, base, { done: ['match'], started: NOW })).step, 'loose');
  assert.equal(M.decide(Object.assign({}, base, { done: ['match', 'loose'], started: NOW })).step, 'preview');
  assert.equal(M.decide(Object.assign({}, base, { loose: false, done: ['match'], started: NOW })).step, 'preview');
});

check('decide: budget and remembered misses', () => {
  const base = { now: NOW, canResolve: true, canMatch: true, canSearch: true, queries: ['q'], resolves: 0 };
  assert.deepEqual(plain(M.decide(Object.assign({}, base, { done: ['match'], started: NOW - M.LIMITS.budgetMs }))), {
    step: 'preview',
    why: 'timeout',
  });
  // A match that ran into its time limit ends the attempt (no second try).
  assert.deepEqual(plain(M.decide(Object.assign({}, base, { done: ['match'], started: NOW, timedOut: true }))), {
    step: 'preview',
    why: 'timeout',
  });
  // The plugin's own match may take its time – the budget starts afterwards.
  assert.equal(M.decide(Object.assign({}, base, { done: [], started: NOW - 10 * M.LIMITS.budgetMs })).step, 'match');
  const miss = { at: NOW - HOUR, count: 1, reason: 'notfound' };
  assert.deepEqual(plain(M.decide(Object.assign({}, base, { miss, done: [] }))), { step: 'preview', why: 'known-miss' });
  // Forced (retry from the menu / silence guard) ignores the miss.
  assert.equal(M.decide(Object.assign({}, base, { miss, force: true, done: [] })).step, 'match');
  // A short error miss does not skip the attempt.
  assert.equal(M.decide(Object.assign({}, base, { miss: { at: NOW - 60000, count: 1, reason: 'error' }, done: [] })).step, 'match');
  // An expired miss does not count.
  assert.equal(M.decide(Object.assign({}, base, { miss: { at: NOW - 13 * HOUR, count: 1, reason: 'notfound' }, done: [] })).step, 'match');
});

check('outcome: notfound / error / timeout', () => {
  assert.equal(M.outcome([{ step: 'match', error: 'Kein Treffer' }, { step: 'search', results: 8, found: 0 }]), 'notfound');
  assert.equal(M.outcome([{ step: 'match', error: 'x' }, { step: 'search', results: 8, found: 2 }, { step: 'resolve', error: 'nicht verfügbar' }]), 'error');
  assert.equal(M.outcome([{ step: 'search', error: 'offline', results: 0 }]), 'error');
  assert.equal(M.outcome([{ step: 'match', timeout: true }]), 'timeout');
  assert.equal(M.outcome([], 'timeout'), 'timeout');
  assert.equal(M.outcome([]), 'notfound');
});

check('memory: refs expire (silent 14 days, failed 2 days), legacy list imported', () => {
  let mem = M.normalizeMemory(null, ['old1', 'old2', '', 5], NOW);
  assert.deepEqual(plain(Object.keys(mem.refs)), ['old1', 'old2']);
  assert.equal(mem.refs.old1.why, 'silent');
  assert.deepEqual(plain(M.excludeList(mem, NOW)), ['old1', 'old2']);
  assert.deepEqual(plain(M.excludeList(mem, NOW + 15 * DAY)), [], 'legacy entries run out 14 days after the update');
  mem = M.markRef(mem, 'gone', 'failed', NOW);
  assert.ok(M.isBad(mem, 'gone', NOW + DAY));
  assert.ok(!M.isBad(mem, 'gone', NOW + 3 * DAY));
  // A later failed resolve does not weaken "silent".
  mem = M.markRef(mem, 'old1', 'failed', NOW + HOUR);
  assert.equal(mem.refs.old1.why, 'silent');
  // Pruned after expiry.
  assert.deepEqual(plain(Object.keys(M.prune(mem, NOW + 20 * DAY).refs)), []);
  // Size limits.
  let big = M.emptyMemory();
  for (let i = 0; i < M.LIMITS.refs + 20; i += 1) big = M.markRef(big, `r${i}`, 'silent', NOW + i);
  assert.equal(Object.keys(big.refs).length, M.LIMITS.refs);
  assert.ok(!big.refs.r0 && big.refs[`r${M.LIMITS.refs + 19}`], 'oldest go first');
  assert.equal(M.excludeList(big, NOW + 400).length, M.LIMITS.exclude);
});

check('memory: misses last longer when repeated, errors only briefly', () => {
  let mem = M.recordMiss(M.emptyMemory(), 'p|a|b', 'notfound', NOW);
  assert.ok(M.previewOnly(mem, 'p|a|b', NOW + 11 * HOUR));
  assert.ok(!M.previewOnly(mem, 'p|a|b', NOW + 13 * HOUR));
  mem = M.recordMiss(mem, 'p|a|b', 'notfound', NOW + 13 * HOUR);
  assert.equal(mem.misses['p|a|b'].count, 2);
  assert.ok(M.previewOnly(mem, 'p|a|b', NOW + 13 * HOUR + 47 * HOUR));
  mem = M.recordMiss(mem, 'p|a|b', 'notfound', NOW + 4 * DAY);
  assert.equal(M.missTtl(mem.misses['p|a|b']), 7 * DAY);
  mem = M.recordMiss(mem, 'p|a|b', 'notfound', NOW + 20 * DAY);
  assert.equal(M.missTtl(mem.misses['p|a|b']), 7 * DAY, 'stays at the longest step');
  // An error is no "preview only" and resets the count.
  mem = M.recordMiss(mem, 'p|a|b', 'error', NOW + 21 * DAY);
  assert.ok(!M.previewOnly(mem, 'p|a|b', NOW + 21 * DAY));
  assert.ok(M.missFor(mem, 'p|a|b', NOW + 21 * DAY + 10 * 60000));
  assert.ok(!M.missFor(mem, 'p|a|b', NOW + 21 * DAY + 16 * 60000));
  assert.equal(mem.misses['p|a|b'].count, 1);
  mem = M.clearMiss(mem, 'p|a|b');
  assert.equal(M.missFor(mem, 'p|a|b', NOW + 21 * DAY), null);
  // Very old misses are dropped, broken ones ignored.
  const raw = { misses: { old: { at: NOW - 60 * DAY, count: 3, reason: 'notfound' }, bad: { at: 'x' }, odd: { at: NOW, reason: 'weird' } }, refs: { x: null } };
  const clean = M.normalizeMemory(raw, null, NOW);
  assert.deepEqual(plain(Object.keys(clean.misses)), ['odd']);
  assert.equal(clean.misses.odd.reason, 'error');
  assert.deepEqual(plain(clean.refs), {});
  // Misses from the future (clock changes) are not trusted.
  assert.equal(M.missActive({ at: NOW + 2 * HOUR, count: 1, reason: 'notfound' }, NOW), false);
});

check('notice: once per title, at most every 10 minutes', () => {
  assert.equal(M.notice({ known: false, lastAt: 0, now: NOW }), 'toast');
  assert.equal(M.notice({ known: true, lastAt: 0, now: NOW }), 'quiet');
  assert.equal(M.notice({ known: false, lastAt: NOW - 5 * 60000, now: NOW }), 'quiet');
  assert.equal(M.notice({ known: false, lastAt: NOW - 11 * 60000, now: NOW }), 'toast');
});

check('diagnosis: short line, hosts only', () => {
  const result = {
    reason: 'error',
    best: 81.4,
    log: [
      { step: 'match', error: 'Fehler bei https://rr3---sn-abc.googlevideo.com/videoplayback?expire=1&sig=geheim' },
      { step: 'search', results: 8, found: 2 },
      { step: 'resolve', error: 'nicht verfügbar' },
      { step: 'resolve', error: 'nicht verfügbar' },
    ],
  };
  const line = M.problemText(result);
  assert.equal(line, 'kein voller Titel (Fehler) · 1 Suche · 2 Treffer geprüft · bester 81');
  assert.ok(line.length <= 90);
  const detail = M.problemDetail(result);
  assert.equal(detail, 'match: Fehler bei rr3---sn-abc.googlevideo.com');
  assert.ok(!/https?:|sig=|expire=/.test(detail));
  assert.equal(M.hostsOnly('see http://127.0.0.1:4791/stream/x?k=1 now'), 'see 127.0.0.1:4791 now');
  assert.equal(M.problemText({ reason: 'notfound', log: [] }), 'kein voller Titel (nicht gefunden)');
  assert.equal(M.problemDetail({ log: [] }), '');
});

console.log(`match: ${checks} checks ok`);
