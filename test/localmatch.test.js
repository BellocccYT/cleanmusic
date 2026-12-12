'use strict';

/**
 * Unit tests for "Lokale Musik → CleanMusic-Playlist" (renderer/core/localmatch.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '..', 'renderer', 'core');
const sandbox = { window: {} };
for (const name of ['similar.js', 'localmatch.js']) {
  const file = path.join(dir, name);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
}
const L = sandbox.window.CMLocalMatch;
assert.ok(L, 'window.CMLocalMatch fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const parsed = (name) => {
  const out = L.parse({ name });
  return [out.artist, out.title];
};

check('file names: artist, title and track numbers', () => {
  assert.deepEqual(parsed('Daft Punk - One More Time.mp3'), ['Daft Punk', 'One More Time']);
  assert.deepEqual(parsed('01 - Daft Punk - One More Time.flac'), ['Daft Punk', 'One More Time']);
  assert.deepEqual(parsed('01. Daft Punk - One More Time.mp3'), ['Daft Punk', 'One More Time']);
  assert.deepEqual(parsed('03 Daft Punk – Digital Love.m4a'), ['Daft Punk', 'Digital Love']);
  assert.deepEqual(parsed('1-03 Harder Better Faster Stronger.mp3'), ['', 'Harder Better Faster Stronger']);
  assert.deepEqual(parsed('Daft_Punk_-_Aerodynamic.mp3'), ['Daft Punk', 'Aerodynamic']);
});

check('file names: numbers that belong to the song stay', () => {
  assert.deepEqual(parsed('99 Luftballons.mp3'), ['', '99 Luftballons']);
  assert.deepEqual(parsed('50 Cent - In Da Club.mp3'), ['50 Cent', 'In Da Club']);
  assert.deepEqual(parsed('3 Doors Down - Kryptonite.mp3'), ['3 Doors Down', 'Kryptonite']);
  assert.deepEqual(parsed('Logic - 1-800-273-8255.mp3'), ['Logic', '1-800-273-8255']);
});

check('file names: upload noise goes, versions stay', () => {
  assert.deepEqual(parsed('Rick Astley - Never Gonna Give You Up (Official Music Video).mp3'), ['Rick Astley', 'Never Gonna Give You Up']);
  assert.deepEqual(parsed('Queen - Bohemian Rhapsody [HD] (Lyrics).mp3'), ['Queen', 'Bohemian Rhapsody']);
  assert.deepEqual(parsed('Avicii - Levels (Skrillex Remix).mp3'), ['Avicii', 'Levels (Skrillex Remix)']);
  assert.deepEqual(parsed('Adele - Hello (Live at the BBC).mp3'), ['Adele', 'Hello (Live at the BBC)']);
  assert.deepEqual(parsed('Dua Lipa - Levitating (feat. DaBaby).mp3'), ['Dua Lipa', 'Levitating (feat. DaBaby)']);
  assert.deepEqual(parsed('Coldplay - Yellow [dQw4w9WgXcQ].mp3'), ['Coldplay', 'Yellow']);
  assert.deepEqual(parsed('Coldplay - Yellow [Remastered].mp3'), ['Coldplay', 'Yellow [Remastered]']);
  assert.deepEqual(parsed('Coldplay - Fix You [mp3juices.cc].mp3'), ['Coldplay', 'Fix You']);
  assert.deepEqual(parsed('Coldplay - Clocks - Official Video.mp3'), ['Coldplay', 'Clocks']);
  assert.deepEqual(parsed('India.Arie - Video.mp3'), ['India.Arie', 'Video'], 'a song called "Video" stays');
});

check('entries: the app split ("01" as artist) is rebuilt', () => {
  assert.deepEqual(plain(L.parse({ title: 'Daft Punk - One More Time', artist: '01' })), { title: 'One More Time', artist: 'Daft Punk', split: true });
  assert.deepEqual(plain(L.parse({ title: 'One More Time', artist: 'Daft Punk' })), { title: 'One More Time', artist: 'Daft Punk', split: true });
  assert.deepEqual(plain(L.parse({ title: 'One More Time', artist: '' })), { title: 'One More Time', artist: '', split: false });
  assert.deepEqual(plain(L.parse({ title: 'Song', artist: '<unknown>' })), { title: 'Song', artist: '', split: false });
});

check('unnamed recordings are skipped', () => {
  ['Track 01', 'Audio 12', 'AUD-20240513-WA0001', '20240513_101500', 'Neue Aufnahme 3', 'Untitled', '0042', ''].forEach((name) =>
    assert.equal(L.unnamed(name), true, name)
  );
  ['Hello', 'Track', 'Voice', 'Memories', '22', 'Audio'].forEach((name) =>
    assert.equal(L.unnamed(name), name === '22', name)
  );
});

check('prepare: order, duplicates, unnamed, limit, guesses', () => {
  const files = [
    { title: 'One More Time', artist: 'Daft Punk', url: 'file:///a.mp3', duration: 320 },
    { title: 'One More Time', artist: 'Daft Punk', url: 'file:///a.flac' },
    { title: 'Track 07', artist: '' },
    { title: 'Kryptonite', artist: '' },
    null,
    { title: 'Digital Love', artist: 'Daft Punk' },
  ];
  const out = plain(L.prepare(files));
  assert.deepEqual(out.tracks.map((track) => [track.index, track.artist, track.title, track.guess]), [
    [0, 'Daft Punk', 'One More Time', false],
    [3, '', 'Kryptonite', true],
    [5, 'Daft Punk', 'Digital Love', false],
  ]);
  assert.equal(out.tracks[0].durationMs, 320000);
  assert.equal(out.tracks[0].url, 'file:///a.mp3');
  assert.deepEqual(out.skipped, [{ index: 1, reason: 'duplicate' }, { index: 2, reason: 'unnamed' }]);
  assert.equal(out.limited, false);
  const many = Array.from({ length: 5 }, (_, i) => ({ title: `Song ${String.fromCharCode(65 + i)}`, artist: 'Band' }));
  const limited = L.prepare(many, { max: 3 });
  assert.equal(limited.tracks.length, 3);
  assert.equal(limited.limited, true);
});

check('alternate swaps a split name once, guesses need no artist', () => {
  const track = L.prepare([{ title: 'Kryptonite', artist: '3 Doors Down' }]).tracks[0];
  assert.deepEqual(plain(L.alternate(track)).title, '3 Doors Down');
  assert.deepEqual(plain(L.alternate(track)).artist, 'Kryptonite');
  assert.equal(L.alternate(L.alternate(track)), null, 'only one swap');
  assert.equal(L.alternate({ title: 'Kryptonite', artist: '', split: false }), null);
  assert.equal(L.isGuess({ title: 'X', artist: '' }), true);
  assert.equal(L.isGuess({ title: 'X', artist: 'Y' }), false);
});

check('pick: artist, length and versions decide', () => {
  const track = { title: 'One More Time', artist: 'Daft Punk', durationMs: 320000 };
  const list = [
    { id: 'k', title: 'One More Time (Karaoke Version)', artist: 'Karaoke Hits', duration: 320 },
    { id: 'c', title: 'One More Time', artist: 'Some Cover Band', duration: 320 },
    { id: 'l', title: 'One More Time (Live)', artist: 'Daft Punk', duration: 400 },
    { id: 'o', title: 'One More Time', artist: 'Daft Punk', duration: 320 },
  ];
  assert.equal(L.pick(list, track).candidate.id, 'o');
  assert.equal(L.pick(list.slice(0, 2), track), null, 'wrong artist or karaoke is never the title');
  assert.equal(L.pick([{ id: 'x', title: 'Around the World', artist: 'Daft Punk', duration: 429 }], track), null);
  const guess = L.pick([{ id: 'g', title: 'Kryptonite', artist: '3 Doors Down', duration: 233 }], { title: 'Kryptonite', artist: '' });
  assert.equal(guess.candidate.id, 'g', 'title-only hit is found (the app marks it as a guess)');
  assert.equal(L.queryOf({ title: 'Levels (Radio Edit)', artist: 'Avicii' }), 'Avicii Levels');
});

check('playlist name: common folder, else fallback', () => {
  assert.equal(L.nameFor([{ dir: 'C:\\Musik\\Daft Punk\\Discovery' }, { dir: 'C:\\Musik\\Daft Punk\\Discovery' }], 'Lokale Musik'), 'Discovery');
  assert.equal(L.nameFor([{ dir: '/home/me/Music/Chill' }], 'Lokale Musik'), 'Chill');
  assert.equal(L.nameFor([{ dir: 'C:\\A' }, { dir: 'C:\\B' }], 'Lokale Musik'), 'Lokale Musik');
  assert.equal(L.nameFor([{ dir: 'C:\\' }], 'Lokale Musik'), 'Lokale Musik');
  assert.equal(L.nameFor([], 'Lokale Musik'), 'Lokale Musik');
});

console.log(`localmatch: ${checks} Prüfungen ok`);
