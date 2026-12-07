'use strict';

/*
 * Songtext-Abgleich (2.13.0): reine Regeln ohne Netzwerk.
 * Prüft, dass die richtige LRCLIB-Fassung gewinnt und falsche aussortiert werden.
 */

const assert = require('assert');
const LM = require('../renderer/core/lyrics-match');

let checks = 0;
function ok(condition, name) {
  checks += 1;
  assert.ok(condition, name);
}
function eq(actual, expected, name) {
  checks += 1;
  assert.strictEqual(actual, expected, `${name} (${actual} !== ${expected})`);
}

/* --- Reinigung ------------------------------------------------------- */

eq(LM.cleanArtist('Daft Punk - Topic'), 'Daft Punk', 'channel suffix');
eq(LM.cleanArtist('Daft PunkVEVO'), 'Daft Punk', 'vevo suffix');
eq(LM.cleanArtist('Calvin Harris; Dua Lipa'), 'Calvin Harris', 'first credit');
eq(LM.cleanTitle('Daft Punk - One More Time (Official Video)', 'Daft Punk'), 'One More Time', 'artist prefix + video');
eq(LM.baseTitle('Song (Live at Wembley) [Remastered]'), 'Song', 'brackets');
eq(LM.baseTitle('Song | Official Video'), 'Song', 'pipe');
eq(LM.baseTitle('Video Killed the Radio Star'), 'Video Killed the Radio Star', 'no noise inside the title');
eq(LM.baseTitle('Song - Official Audio'), 'Song', 'trailing audio');
ok(LM.titleVariants('Daft Punk - One More Time').includes('One More Time'), 'title behind the dash');
ok(LM.titleVariants('Daft Punk - One More Time', 'Daft Punk')[0] === 'One More Time', 'known artist drops prefix');

/* --- Versionen ------------------------------------------------------- */

const live = LM.versionMarkers('Song (Live at Wembley)');
ok(live.has('live'), 'live marker');
const plain = LM.versionMarkers('Song');
ok(!plain.has('live'), 'no live marker');
ok(LM.versionMarkers('Song (Karaoke Version)').has('karaoke'), 'karaoke marker');
ok(LM.versionMarkers('Song (8D Audio)').has('8d audio'), '8d marker');
ok(!LM.versionMarkers('Alive Again').has('live'), 'live inside a word is no marker');
ok(LM.versionMarkers('Live Forever').has('live'), 'title word is a marker but appears on both sides');

/* --- Anfragen -------------------------------------------------------- */

const wanted = LM.wantedOf({ title: 'Daft Punk - One More Time (Official Video)', artist: 'Daft Punk - Topic', album: 'Discovery', duration: 320 });
eq(wanted.artist, 'Daft Punk', 'artist cleaned');
eq(wanted.title, 'One More Time', 'title cleaned');
const plan = LM.queries(wanted);
eq(plan.length, 2, 'two requests at most');
eq(plan[0].track_name, 'One More Time', 'first request is exact');
eq(plan[0].artist_name, 'Daft Punk', 'first request has the artist');
ok(plan[1].q.includes('Daft Punk') && plan[1].q.includes('One More Time'), 'second request is free text');
const noArtist = LM.queries(LM.wantedOf({ title: 'Daft Punk - One More Time' }));
ok(noArtist.length >= 1 && noArtist[0].q, 'no artist: free text first');

/* --- Der echte Fall: falsche 202-s-Fassung gegen die richtige --------- */

const decoy = {
  id: 1,
  trackName: 'One More Time',
  artistName: 'Daft Punk',
  albumName: 'Glowsticks Of Steel',
  duration: 201.736,
  syncedLyrics: '[00:30.46] One more time',
  plainLyrics: 'One more time',
};
const right = {
  id: 2,
  trackName: 'One More Time',
  artistName: 'Daft Punk',
  albumName: 'Discovery',
  duration: 320,
  syncedLyrics: '[00:32.00] One more time',
  plainLyrics: 'One more time',
};
let pick = LM.pickBest([decoy, right], wanted);
eq(pick.best.entry.id, 2, 'the 320-s record wins');
ok(pick.rows.find((row) => row.entry.id === 1).reject === 'duration', '202 s is rejected, not just ranked lower');
ok(!pick.weak, 'exact match is not weak');
eq(pick.rows.length, 2, 'both records were looked at');

/* Order must not matter. */
pick = LM.pickBest([right, decoy], wanted);
eq(pick.best.entry.id, 2, 'order does not matter');

/* --- Nur die falsche Fassung: lieber gar kein synchroner Text -------- */

pick = LM.pickBest([decoy], wanted);
eq(pick.best, null, 'a 118-s gap is no usable record');
ok(pick.weak, 'nothing found is weak');

/* --- Karaoke, Tribut, Instrumental ----------------------------------- */

const karaoke = {
  id: 3,
  trackName: 'One More Time',
  artistName: 'Daft Punk',
  albumName: 'Karaoke Hits',
  duration: 320,
  syncedLyrics: '[00:30.00] One more time',
  plainLyrics: 'One more time',
};
pick = LM.pickBest([karaoke, right], wanted);
eq(pick.best.entry.id, 2, 'karaoke loses against the real record');
ok(pick.rows.find((row) => row.entry.id === 3).reject === 'karaoke', 'karaoke is rejected');

const instrumental = {
  id: 4,
  trackName: 'One More Time',
  artistName: 'Daft Punk',
  duration: 320,
  instrumental: true,
  syncedLyrics: '',
  plainLyrics: '',
};
pick = LM.pickBest([instrumental], wanted);
eq(pick.best, null, 'instrumental record is no lyrics');
ok(pick.instrumental, 'instrumental is reported');
pick = LM.pickBest([instrumental, right], wanted);
eq(pick.best.entry.id, 2, 'instrumental loses against a real record');

/* --- Live: die laufende Fassung gewinnt ------------------------------ */

const liveWanted = LM.wantedOf({ title: 'Song (Live)', artist: 'Band', duration: 260 });
const studio = { id: 5, trackName: 'Song', artistName: 'Band', albumName: 'Album', duration: 200, syncedLyrics: '[00:10.00] Song' };
const liveEntry = {
  id: 6,
  trackName: 'Song (Live)',
  artistName: 'Band',
  albumName: 'Live at Wembley',
  duration: 260,
  syncedLyrics: '[00:20.00] Song',
};
pick = LM.pickBest([studio, liveEntry], liveWanted);
eq(pick.best.entry.id, 6, 'the live record wins for a live title');

/* --- Kanalname statt Artist ------------------------------------------ */

const channel = LM.wantedOf({ title: 'Daft Punk - One More Time', artist: 'MrSuicideSheep', duration: 320 });
pick = LM.pickBest([right], channel);
ok(pick.best && pick.best.entry.id === 2, 'artist in the title is enough');

/* Ein fremder Artist mit gleichem Titel verliert deutlich. */
const cover = { id: 7, trackName: 'One More Time', artistName: 'Some Cover Band', duration: 320, plainLyrics: 'One more time' };
const coverPick = LM.pickBest([cover], wanted);
const realPick = LM.pickBest([right], wanted);
ok(coverPick.best && realPick.best, 'both are candidates');
ok(realPick.best.score - coverPick.best.score >= 40, 'the real artist scores much higher');

/* --- Remaster ist dieselbe Aufnahme ---------------------------------- */

const remaster = {
  id: 8,
  trackName: 'Song - Remastered 2011',
  artistName: 'Band',
  albumName: 'Album (Remastered)',
  duration: 201,
  syncedLyrics: '[00:10.00] Song',
};
const remasterWanted = LM.wantedOf({ title: 'Song', artist: 'Band', duration: 200 });
pick = LM.pickBest([remaster], remasterWanted);
ok(pick.best && pick.best.entry.id === 8 && !pick.weak, 'a remaster is still the song');

/* --- Ohne Dauer: nur Titel + Artist sortieren ------------------------ */

const unknown = LM.wantedOf({ title: 'One More Time', artist: 'Daft Punk' });
pick = LM.pickBest([right, decoy], unknown);
eq(pick.best.entry.id, 2, 'closest duration wins when the title has none');
ok(pick.rows.every((row) => !row.reject), 'nothing is rejected without a duration');

/* --- Remix: die laufende Fassung gewinnt ----------------------------- */

const remixWanted = LM.wantedOf({ title: 'Song (Club Remix)', artist: 'Band', duration: 300 });
const original = { id: 20, trackName: 'Song', artistName: 'Band', albumName: 'Album', duration: 300, syncedLyrics: '[00:10.00] Song' };
const remix = {
  id: 21,
  trackName: 'Song (Club Remix)',
  artistName: 'Band',
  albumName: 'Remixes',
  duration: 300,
  syncedLyrics: '[00:12.00] Song',
};
pick = LM.pickBest([original, remix], remixWanted);
eq(pick.best.entry.id, 21, 'the remix wins for a remix title');

/* --- Sortierung der Alternativen ------------------------------------- */

const ranked = LM.rank(
  [
    { id: 10, trackName: 'One More Time', artistName: 'Daft Punk', duration: 320, plainLyrics: 'x' },
    { id: 11, trackName: 'One More Time', artistName: 'Daft Punk', duration: 320, syncedLyrics: '[00:01.00] x' },
    karaoke,
  ],
  wanted
);
eq(ranked[0].entry.id, 11, 'synced comes first');
eq(ranked[ranked.length - 1].entry.id, 3, 'rejected records go last');

/* --- Kein Treffer ---------------------------------------------------- */

eq(LM.evaluate({ trackName: 'Another Song', artistName: 'Other', duration: 200 }, wanted), null, 'foreign title is no candidate');

console.log(`lyrics-match: ${checks} Prüfungen OK`);
