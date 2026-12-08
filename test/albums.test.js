'use strict';

/**
 * Unit tests for albums & soundtracks in the search (renderer/core/albums.js).
 * Fixtures follow the real answers of iTunes Search (entity=album, lookup)
 * and Deezer (search/album, album/{id}, album/{id}/tracks) – no network.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'albums.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const A = sandbox.window.CMAlbums;
assert.ok(A, 'window.CMAlbums fehlt');
assert.equal(require(file), require(file), 'auch per require ladbar (main.js)');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const plain = (value) => JSON.parse(JSON.stringify(value));

const appleAlbum = (id, name, artist, count, extra = {}) => ({
  wrapperType: 'collection',
  collectionType: 'Album',
  collectionId: id,
  collectionName: name,
  artistName: artist,
  artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/${id}/100x100bb.jpg`,
  trackCount: count,
  releaseDate: '2017-02-10T08:00:00Z',
  primaryGenreName: 'Soundtrack',
  collectionViewUrl: `https://music.apple.com/de/album/x/${id}`,
  ...extra,
});

const deezerAlbum = (id, title, artist, count, type = 'album') => ({
  id,
  title,
  link: `https://www.deezer.com/album/${id}`,
  cover_xl: `https://cdn-images.dzcdn.net/images/cover/${id}/1000x1000.jpg`,
  nb_tracks: count,
  record_type: type,
  artist: { id: 7000 + (id % 100), name: artist },
  type: 'album',
});

const APPLE_HK = {
  resultCount: 5,
  results: [
    appleAlbum(1263341718, 'Hollow Knight (Original Soundtrack)', 'Christopher Larkin', 26),
    appleAlbum(1425627253, 'Hollow Knight: Gods & Nightmares (Original Game Soundtrack)', 'Christopher Larkin', 15),
    appleAlbum(1838949732, 'Hollow Knight: Silksong (Original Soundtrack)', 'Christopher Larkin', 53),
    appleAlbum(1878483323, 'Hollow Knight (Piano Collections, Vol. 1) - EP', 'AtinPiano', 6),
    appleAlbum(1841174744, 'Hollow Knight (Forgotten Crossroads) - Single', 'Blue Brew Music', 1),
  ],
};

const DEEZER_HK = {
  data: [
    deezerAlbum(800592941, 'Hollow Knight (Original Soundtrack)', 'Christopher Larkin', 26),
    deezerAlbum(106185502, 'Hollow Knight Soundtrack Piano Collections', 'daigoro789', 22),
    deezerAlbum(527687572, 'Hollow Knight (Original TTRPG Soundtrack)', 'Bazar des fées', 1, 'single'),
    deezerAlbum(274929962, 'Outer Wilds (Original Soundtrack)', 'Andrew Prahlow', 28),
    { id: 1, type: 'artist', name: 'kein Album' },
  ],
};

(async () => {
  await check('soundtrack searches are recognised', () => {
    for (const term of [
      'Zelda Breath of the Wild OST',
      'Hollow Knight Soundtrack',
      'Halo Original Score',
      'Celeste game music',
      'Final Fantasy VII O.S.T.',
      'Undertale Video Game Music',
      'Mario Kart Videospielmusik',
      'Gothic Filmmusik',
      'OST',
    ]) {
      assert.equal(A.isSoundtrackQuery(term), true, term);
      assert.equal(A.albumsFirst(term), true, term);
    }
    for (const term of ['Daft Punk', 'Ostrich', 'Toast', 'Lost Boy', 'Boston', 'Score', 'Gamer', 'Musical']) {
      assert.equal(A.isSoundtrackQuery(term), false, term);
    }
  });

  await check('search terms add the term without the soundtrack words', () => {
    assert.deepEqual(plain(A.searchTerms('Zelda Breath of the Wild OST')), [
      'Zelda Breath of the Wild OST',
      'Zelda Breath of the Wild',
    ]);
    assert.deepEqual(plain(A.searchTerms('Hollow Knight full soundtrack')), [
      'Hollow Knight full soundtrack',
      'Hollow Knight',
    ]);
    assert.deepEqual(plain(A.searchTerms('  Daft   Punk ')), ['Daft Punk']);
    assert.deepEqual(plain(A.searchTerms('OST')), ['OST'], 'nothing left → only the term');
    assert.deepEqual(plain(A.searchTerms('')), []);
    assert.equal(A.searchTerms('x'.repeat(500))[0].length, A.LIMITS.term);
    assert.deepEqual(plain(A.coreWords('The Legend of Zelda: Breath of the Wild OST')), ['legend', 'zelda', 'breath', 'wild']);
  });

  await check('Apple and Deezer albums get one shape', () => {
    const apple = A.fromApple(APPLE_HK);
    assert.equal(apple.length, 5);
    assert.deepEqual(plain(apple[0]), {
      key: 'apple:1263341718',
      source: 'apple',
      sourceLabel: 'Apple Music',
      id: '1263341718',
      title: 'Hollow Knight (Original Soundtrack)',
      artist: 'Christopher Larkin',
      artistId: null,
      cover: 'https://is1-ssl.mzstatic.com/image/thumb/1263341718/600x600bb.jpg',
      tracks: 26,
      year: '2017',
      type: 'album',
      genre: 'Soundtrack',
      link: 'https://music.apple.com/de/album/x/1263341718',
    });
    assert.equal(apple[3].title, 'Hollow Knight (Piano Collections, Vol. 1)');
    assert.equal(apple[3].type, 'ep');
    assert.equal(apple[4].type, 'single');

    const deezer = A.fromDeezer(DEEZER_HK);
    assert.equal(deezer.length, 4, 'no artists or other objects');
    assert.equal(deezer[0].key, 'deezer:800592941');
    assert.equal(deezer[0].artistId, '7041');
    assert.equal(deezer[0].tracks, 26);
    assert.equal(deezer[2].type, 'single');

    const unsafe = A.fromDeezer({
      data: [
        Object.assign(deezerAlbum(5, 'Evil', 'X', 3), {
          cover_xl: 'javascript:alert(1)',
          link: 'http://plain.example/',
        }),
        Object.assign(deezerAlbum(6, 'Blank', 'X', 3), {
          cover_xl: 'https://cdn-images.dzcdn.net/images/cover/d41d8cd98f00b204e9800998ecf8427e/1000x1000.jpg',
        }),
        { id: 'abc', title: 'kaputt', type: 'album' },
      ],
    });
    assert.equal(unsafe.length, 2, 'non-numeric ids are dropped');
    assert.equal(unsafe[0].cover, '', 'only https covers');
    assert.equal(unsafe[0].link, '', 'only https links');
    assert.equal(unsafe[1].cover, '', 'Deezer placeholder is no cover');
    assert.deepEqual(plain(A.fromApple(null)), []);
    assert.deepEqual(plain(A.fromDeezer({ error: { message: 'x' } })), []);
  });

  await check('merge: the original soundtrack first, no duplicates, no unrelated albums', () => {
    const albums = A.merge(A.fromApple(APPLE_HK), A.fromDeezer(DEEZER_HK), 'Hollow Knight Soundtrack');
    assert.equal(albums[0].title, 'Hollow Knight (Original Soundtrack)');
    assert.equal(albums[0].source, 'apple', 'Apple and Deezer interleave, Apple first');
    assert.equal(albums[0].soundtrack, true);
    assert.equal(
      albums.filter((album) => album.title === 'Hollow Knight (Original Soundtrack)').length,
      1,
      'the same album from both catalogues once'
    );
    assert.ok(!albums.some((album) => album.title.startsWith('Outer Wilds')), 'unrelated album left out');
    const titles = albums.map((album) => album.title);
    assert.ok(
      titles.indexOf('Hollow Knight (Piano Collections, Vol. 1)') > titles.indexOf('Hollow Knight: Silksong (Original Soundtrack)'),
      'covers after original soundtracks'
    );
    assert.deepEqual(
      plain(albums.slice(0, 3).map((album) => album.artist)),
      ['Christopher Larkin', 'Christopher Larkin', 'Christopher Larkin'],
      'the original soundtracks lead'
    );
    assert.ok(
      titles.indexOf('Hollow Knight (Forgotten Crossroads)') > titles.indexOf('Hollow Knight: Gods & Nightmares (Original Game Soundtrack)'),
      'singles after the albums'
    );
    assert.ok(albums.every((album) => typeof album.score === 'number' && typeof album.coverage === 'number'));
    assert.ok(A.merge(A.fromApple(APPLE_HK), [], 'Hollow Knight', 2).length === 2, 'limit');
  });

  await check('merge: more words allow a partial match, two words need both', () => {
    const list = A.fromDeezer({
      data: [
        deezerAlbum(10, 'Outer Wilds (Original Soundtrack)', 'Andrew Prahlow', 28),
        deezerAlbum(11, 'The Legend of Zelda: Breath of the Wild Piano Collections', 'daigoro789', 103),
        deezerAlbum(12, 'Zelda Breath of the Wild (Covers)', 'Studio Orchestra', 18),
        deezerAlbum(13, 'Breath of the Wild (The Legend of Zelda)', 'The Greatest Bits', 10),
      ],
    });
    const zelda = A.merge([], list, 'Zelda Breath of the Wild OST');
    assert.ok(!zelda.some((album) => album.title.startsWith('Outer Wilds')), '1 of 3 words is not enough');
    assert.ok(zelda.every((album) => album.derivative === true), 'piano/covers and cover projects are marked derivative');
    assert.equal(A.bestMatch(zelda, 'Zelda Breath of the Wild OST'), null, 'no original → no auto-open');
    const official = A.fromDeezer({
      data: [deezerAlbum(14, 'The Legend of Zelda: Breath of the Wild (Original Soundtrack)', 'Nintendo', 211)],
    });
    const mixed = A.merge([], list.concat(official), 'Zelda Breath of the Wild OST');
    assert.equal(mixed[0].title, 'The Legend of Zelda: Breath of the Wild (Original Soundtrack)');
    assert.equal(mixed[0].derivative, false);
    assert.equal(A.bestMatch(mixed, 'Zelda Breath of the Wild OST').title, mixed[0].title, 'the original opens');
    const knight = A.merge([], A.fromDeezer({ data: [deezerAlbum(20, 'Knight Rider', 'X', 12)] }), 'Hollow Knight');
    assert.deepEqual(plain(knight), [], 'two words: both needed');
    const artist = A.merge([], A.fromDeezer({ data: [deezerAlbum(21, 'UNDERTALE Soundtrack', 'Toby Fox', 101)] }), 'Toby Fox');
    assert.equal(artist.length, 1, 'the artist counts too');
    const cjk = A.merge(
      [],
      A.fromDeezer({ data: [deezerAlbum(22, 'ゼルダの伝説 ブレス オブ ザ ワイルド オリジナルサウンドトラック', 'Nintendo', 211)] }),
      'ゼルダの伝説 OST'
    );
    assert.equal(cjk.length, 1, 'scripts without spaces match inside words');
    assert.equal(A.merge([], list, 'Zelda covers')[0].title.includes('Covers'), true, 'a cover search keeps covers up');
  });

  await check('covers: "Mario Party 8" is not "Mario Party, The Themes"', () => {
    // The real Deezer/Apple answer for a Nintendo soundtrack: no official
    // album, only cover projects ("Arcade Player", 8-bit/lofi re-recordings).
    const deezer = A.fromDeezer({
      data: [
        deezerAlbum(101, 'Mario Party, The Themes', 'Arcade Player', 32),
        deezerAlbum(102, 'Mario Party 2, The Themes', 'Arcade Player', 17),
        deezerAlbum(103, 'Western Land 8 Bit (Mario Party 2)', 'Bulby', 1, 'single'),
        deezerAlbum(104, 'Mario Party Lofi Superstars', 'PalKid', 5, 'ep'),
      ],
    });
    const apple = A.fromApple({
      results: [appleAlbum(105, 'Mario Party, The Themes', 'Arcade Player', 32, { primaryGenreName: 'Soundtracks' })],
    });

    const albums = A.merge(apple, deezer, 'Mario Party 8 Soundtrack');
    assert.ok(
      !albums.some((album) => album.title === 'Mario Party, The Themes' || album.title === 'Mario Party 2, The Themes'),
      'other parts of the series and albums without the number stay out'
    );
    assert.ok(albums.length > 0, 'the 8-bit/lofi singles still show (marked)');
    assert.ok(albums.every((album) => album.derivative === true), 'every hit is a cover/arrangement');
    assert.equal(A.bestMatch(albums, 'Mario Party 8 Soundtrack'), null, 'no cover opens as if it were the OST');

    const withOriginal = A.merge(
      apple,
      deezer.concat(A.fromDeezer({ data: [deezerAlbum(106, 'Mario Party 8 (Original Soundtrack)', 'Nintendo', 30)] })),
      'Mario Party 8 Soundtrack'
    );
    assert.equal(withOriginal[0].title, 'Mario Party 8 (Original Soundtrack)');
    assert.equal(withOriginal[0].derivative, false);
    assert.equal(A.bestMatch(withOriginal, 'Mario Party 8 Soundtrack').title, 'Mario Party 8 (Original Soundtrack)');

    const ost = A.merge(apple, deezer.concat(A.fromDeezer({ data: [deezerAlbum(106, 'Mario Party 8 (Original Soundtrack)', 'Nintendo', 30)] })), 'Mario Party OST');
    const coverAlbum = ost.find((album) => album.title === 'Mario Party, The Themes');
    assert.ok(coverAlbum && coverAlbum.derivative === true, 'cover project is flagged');
    assert.equal(ost[0].derivative, false, 'the original leads');
    assert.equal(A.bestMatch(ost, 'Mario Party OST').derivative, false);

    const onlyCovers = A.merge(apple, deezer, 'Mario Party OST');
    assert.ok(onlyCovers.length > 0 && onlyCovers.every((album) => album.derivative === true));
    assert.equal(A.bestMatch(onlyCovers, 'Mario Party OST'), null, 'without an original nothing opens');

    const unrelated = A.fromDeezer({ data: [deezerAlbum(107, 'Mario Party', '1 Eyed Man Child', 11)] });
    assert.equal(A.bestMatch(unrelated, 'Mario Party OST'), null, 'a same-named album is no soundtrack');

    const arrangement = A.merge(
      [],
      A.fromApple({
        results: [appleAlbum(108, 'The Wild (Music from "the Legend of Zelda: Breath of the Wild")', 'Ro Panuganti', 5)],
      }),
      'Zelda Breath of the Wild Soundtrack'
    );
    assert.equal(arrangement.length, 1, 'the album still shows up');
    assert.equal(A.bestMatch(arrangement, 'Zelda Breath of the Wild Soundtrack'), null, 'the game name only in brackets is no OST');

    assert.equal(A.albumDerivative({ title: 'Mario Party 8', artist: 'Arcade Player' }), true, 'cover projects by artist');
    assert.equal(A.albumDerivative({ title: 'Mario Party 8', artist: 'Nintendo' }), false);
    assert.equal(A.missingNumbers({ title: 'Mario Party 2', artist: 'X' }, ['mario', 'party', '8']), true);
    assert.equal(A.missingNumbers({ title: 'Mario Party 8', artist: 'X' }, ['mario', 'party', '8']), false);
  });

  await check('search(): two terms, both catalogues, partial failures', async () => {
    const asked = [];
    const getJson = async (url) => {
      asked.push(url);
      if (url.startsWith('https://itunes.apple.com/search')) return APPLE_HK;
      if (url.startsWith('https://api.deezer.com/search/album')) return DEEZER_HK;
      throw new Error('unexpected');
    };
    const result = await A.search('Hollow Knight OST', getJson);
    assert.equal(result.query, 'Hollow Knight OST');
    assert.equal(asked.length, 4, 'term + term without "OST", Apple + Deezer');
    assert.ok(asked.every((url) => /^https:\/\/(itunes\.apple\.com|api\.deezer\.com)\//.test(url)), 'only the two hosts');
    assert.ok(asked.some((url) => url.includes('entity=album') && url.includes('term=Hollow%20Knight&')));
    assert.ok(asked.some((url) => url.includes('search/album?q=Hollow%20Knight%20OST')));
    assert.equal(result.albums[0].title, 'Hollow Knight (Original Soundtrack)');
    assert.deepEqual(plain(result.errors), []);
    assert.equal(result.sources.apple, 10);

    const deezerDown = await A.search('Hollow Knight', async (url) => {
      if (url.includes('deezer')) throw new Error('Deezer nicht erreichbar.');
      return APPLE_HK;
    });
    assert.deepEqual(plain(deezerDown.errors), [{ source: 'Deezer', message: 'Deezer nicht erreichbar.' }]);
    assert.ok(deezerDown.albums.length > 0, 'Apple still answers');

    const oneTermDown = await A.search('Hollow Knight OST', async (url) => {
      if (url.includes('deezer') && url.includes('OST')) throw new Error('kurz weg');
      return url.includes('deezer') ? DEEZER_HK : APPLE_HK;
    });
    assert.deepEqual(plain(oneTermDown.errors), [], 'one failed term of two is no error');

    assert.deepEqual(plain(await A.search('   ', getJson)), plain(A.emptyResult('')));
    assert.deepEqual(plain(await A.search('x', null)), plain(A.emptyResult('')));
  });

  await check('album references', () => {
    assert.deepEqual(plain(A.parseAlbumRef(123)), { source: 'deezer', id: '123' }, 'artist page sends a number');
    assert.deepEqual(plain(A.parseAlbumRef('deezer:800592941')), { source: 'deezer', id: '800592941' });
    assert.deepEqual(plain(A.parseAlbumRef('apple:1263341718')), { source: 'apple', id: '1263341718' });
    assert.deepEqual(plain(A.parseAlbumRef('42')), { source: 'deezer', id: '42' });
    assert.deepEqual(plain(A.parseAlbumRef({ source: 'apple', id: 7 })), { source: 'apple', id: '7' });
    for (const bad of [0, NaN, '', 'spotify:1', 'apple:1/../2', 'apple:abc', '../x', null, undefined, { source: 'x', id: 1 }, '0']) {
      assert.equal(A.parseAlbumRef(bad), null, String(bad));
    }
  });

  await check('loadAlbum(): Deezer albums with more than 25 titles are complete', async () => {
    const first = Array.from({ length: 25 }, (_, i) => ({ id: 100 + i, title: `T${i + 1}`, preview: 'https://cdnt-preview.dzcdn.net/p.mp3', artist: { name: 'Larkin' } }));
    const all = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, title: `T${i + 1}`, preview: 'https://cdnt-preview.dzcdn.net/p.mp3', artist: { name: 'Larkin' } }));
    const asked = [];
    const getJson = async (url) => {
      asked.push(url);
      if (url === 'https://api.deezer.com/album/800592941') {
        return Object.assign(deezerAlbum(800592941, 'Hollow Knight (Original Soundtrack)', 'Christopher Larkin', 30), {
          release_date: '2017-02-24',
          tracks: { data: first },
        });
      }
      if (url === 'https://api.deezer.com/album/800592941/tracks?limit=200') return { data: all, total: 30 };
      throw new Error(`unexpected ${url}`);
    };
    const normalizeDeezer = (json) => json.data.map((track) => ({ id: `deezer:${track.id}`, title: track.title, album: track.album.title, cover: track.album.cover_xl }));
    const album = await A.loadAlbum('deezer:800592941', getJson, { deezer: normalizeDeezer });
    assert.equal(album.tracks.length, 30);
    assert.equal(album.total, 30);
    assert.equal(album.title, 'Hollow Knight (Original Soundtrack)');
    assert.equal(album.artist, 'Christopher Larkin');
    assert.equal(album.year, '2017');
    assert.equal(album.error, null);
    assert.equal(album.tracks[29].album, 'Hollow Knight (Original Soundtrack)', 'the album cover/title travels with every title');
    assert.ok(album.tracks[0].cover.startsWith('https://'));
    assert.equal(asked.length, 2);

    const short = await A.loadAlbum(800592941, async (url) =>
      url.endsWith('/tracks?limit=200')
        ? Promise.reject(new Error('should not be asked'))
        : Object.assign(deezerAlbum(800592941, 'Kurz', 'X', 2), { tracks: { data: first.slice(0, 2) } }), { deezer: normalizeDeezer });
    assert.equal(short.tracks.length, 2, 'number from the artist page still works');

    const failing = await A.loadAlbum(800592941, async (url) => {
      if (url.endsWith('/tracks?limit=200')) throw new Error('weg');
      return Object.assign(deezerAlbum(800592941, 'Lang', 'X', 30), { tracks: { data: first } });
    }, { deezer: normalizeDeezer });
    assert.equal(failing.tracks.length, 25, 'keeps the first titles if the full list fails');

    const missing = await A.loadAlbum(1, async () => ({ error: { type: 'DataException', message: 'no data' } }), { deezer: normalizeDeezer });
    assert.equal(missing.error, 'not-found');
    assert.deepEqual(plain(missing.tracks), []);
    assert.equal((await A.loadAlbum('nope', getJson)).error, 'Kein Album.');
  });

  await check('loadAlbum(): Apple albums in disc/track order', async () => {
    const song = (n, disc, name) => ({ wrapperType: 'track', kind: 'song', trackId: n, trackNumber: n % 100, discNumber: disc, trackName: name, previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a' });
    let asked = '';
    const album = await A.loadAlbum('apple:1263341718', async (url) => {
      asked = url;
      return {
        resultCount: 4,
        results: [
          appleAlbum(1263341718, 'Hollow Knight (Original Soundtrack) - EP', 'Christopher Larkin', 3),
          song(201, 2, 'Disc 2 First'),
          song(102, 1, 'Second'),
          song(101, 1, 'First'),
          { wrapperType: 'track', kind: 'music-video', trackId: 9, trackName: 'Video' },
        ],
      };
    }, { apple: (json) => json.results.map((item) => ({ id: `apple:${item.trackId}`, title: item.trackName })) });
    assert.equal(asked, 'https://itunes.apple.com/lookup?id=1263341718&entity=song&country=DE&limit=200');
    assert.deepEqual(plain(album.tracks.map((track) => track.title)), ['First', 'Second', 'Disc 2 First']);
    assert.equal(album.title, 'Hollow Knight (Original Soundtrack)');
    assert.equal(album.type, 'ep');
    assert.equal(album.cover, 'https://is1-ssl.mzstatic.com/image/thumb/1263341718/600x600bb.jpg');
    const none = await A.loadAlbum('apple:5', async () => ({ resultCount: 0, results: [] }), { apple: () => [] });
    assert.equal(none.error, 'not-found');
  });

  await check('long plugin hits: the whole OST in one video', () => {
    assert.equal(A.isLongVideo({ kind: 'plugin', title: 'Hollow Knight OST', duration: 2 * 3600 }), true);
    assert.equal(A.isLongVideo({ kind: 'plugin', title: 'Greenpath', duration: 3 * 60 }), false);
    assert.equal(A.isLongVideo({ kind: 'plugin', title: 'Song', duration: 20 * 60 }), true, 'from 20 minutes on');
    assert.equal(A.isLongVideo({ kind: 'plugin', title: 'Song', duration: 19 * 60 }), false);
    assert.equal(A.isLongVideo({ kind: 'plugin', title: 'Celeste - Full Soundtrack', duration: 0 }), true, 'title says so, no length');
    assert.equal(A.isLongVideo({ kind: 'plugin', title: 'Celeste - Full Soundtrack', duration: 240 }), false, 'a known length wins');
    assert.equal(A.isLongVideo({ kind: 'radio', title: 'Radio', duration: 99999 }), false);
    assert.equal(A.isLongVideo({ kind: 'local', title: 'Mix', duration: 99999 }), false);
    assert.equal(A.isLongVideo(null), false);
  });

  await check('album query for a long video', () => {
    assert.equal(A.albumQueryFor({ title: 'Hollow Knight - Full OST [HQ] | 2 Hours' }), 'Hollow Knight Soundtrack');
    assert.equal(
      A.albumQueryFor({ title: 'The Legend of Zelda: Breath of the Wild (Full Soundtrack)' }),
      'The Legend of Zelda: Breath of the Wild Soundtrack'
    );
    assert.equal(A.albumQueryFor({ title: 'Celeste Complete Soundtrack (with timestamps)' }), 'Celeste Soundtrack');
    assert.equal(A.albumQueryFor({ title: 'Ori and the Blind Forest OST - 1 Hour Extended' }), 'Ori and the Blind Forest Soundtrack');
    assert.equal(A.albumQueryFor({ title: 'UNDERTALE Soundtrack - Toby Fox' }), 'UNDERTALE Toby Fox Soundtrack');
    assert.equal(A.albumQueryFor({ title: '【作業用BGM】ゼルダの伝説 BGM集' }), 'ゼルダの伝説 BGM集 Soundtrack');
    assert.equal(A.albumQueryFor({ title: 'Full OST' }), '', 'nothing left → no query');
    assert.equal(A.albumQueryFor({ title: '' }), '');
    assert.equal(A.isSoundtrackQuery(A.albumQueryFor({ title: 'Hades OST' })), true, 'the query ranks soundtracks first');
  });

  await check('best match opens straight away, otherwise none', () => {
    const albums = A.merge(A.fromApple(APPLE_HK), A.fromDeezer(DEEZER_HK), 'Hollow Knight Soundtrack');
    assert.equal(A.bestMatch(albums, 'Hollow Knight Soundtrack').title, 'Hollow Knight (Original Soundtrack)');
    const single = A.fromDeezer({ data: [deezerAlbum(30, 'Hollow Knight', 'Someone', 1, 'single')] });
    assert.equal(A.bestMatch(single, 'Hollow Knight Soundtrack'), null, 'a single is no track list');
    assert.equal(A.bestMatch(A.fromDeezer({ data: [deezerAlbum(31, 'Knight Rider', 'X', 12)] }), 'Hollow Knight'), null);
    assert.equal(A.bestMatch([], 'x'), null);
    assert.equal(A.bestMatch(null, 'x'), null);
  });

  await check('helpers: length, playlist name, album key', () => {
    assert.equal(A.totalSeconds([{ duration: 60 }, { duration: 30.5 }, {}, null]), 90.5);
    assert.equal(A.playlistName({ title: 'Hollow Knight (Original Soundtrack)', artist: 'Christopher Larkin' }), 'Hollow Knight (Original Soundtrack) – Christopher Larkin');
    assert.equal(A.playlistName({ title: '', artist: '' }), 'Album');
    assert.ok(A.playlistName({ title: 'x'.repeat(100), artist: 'y'.repeat(100) }).length <= 80);
    assert.equal(
      A.albumKey({ title: 'Hollow Knight (Original Soundtrack)', artist: 'Christopher Larkin' }),
      A.albumKey({ title: 'Hollow Knight (Original Soundtrack)', artist: 'christopher larkin' })
    );
    assert.equal(A.isSoundtrackAlbum({ title: 'Doom (Original Game Score)' }), true);
    assert.equal(A.isSoundtrackAlbum({ title: 'Random Access Memories' }), false);
    assert.equal(A.isSoundtrackAlbum({ title: 'Random', genre: 'Soundtrack' }), true, 'Apple genre');
  });

  console.log(`albums: ${checks} checks ok`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
