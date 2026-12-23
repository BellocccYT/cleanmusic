'use strict';

/**
 * Unit tests for public community playlists (renderer/core/playlists.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const P = require('../renderer/core/playlists');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const row = (id, title, tracks = 40, user = { id: `u${id}`, name: `Person ${String.fromCharCode(64 + id)}` }) => ({
  id, title, public: true, nb_tracks: tracks, user, type: 'playlist',
  picture_big: `https://cdn-images.dzcdn.net/images/cover/${id}/500x500.jpg`,
});

(async () => {
  await check('names: e-mail addresses, links and phone numbers are never shown', () => {
    ['jemand@example.org', 'max@example', 'www.beispiel.de', 'https://x.y', '0151 2345678', '+49 (151) 23-45-67'].forEach((name) =>
      assert.equal(P.publicName(name), '', name)
    );
    ['DJ Beispiel', 'lena2004', 'Музыка', '80s & 90s'].forEach((name) => assert.equal(P.publicName(name), name));
    const [item] = P.fromDeezer({ data: [row(1, 'Lofi', 10, { id: 9, name: 'jemand@example.org' })] });
    assert.equal(JSON.stringify(item).includes('@'), false);
  });

  await check('cards: only public ones, https covers from Deezer, own link', () => {
    const list = P.fromDeezer({
      data: [row(1, ' Lofi \u202e Beats '), Object.assign(row(2, 'Privat'), { public: false }), { id: 'x', title: 'Kaputt' }, Object.assign(row(3, 'Fremd'), { picture_big: 'https://evil.example/a.jpg' })],
    });
    assert.deepEqual(list.map((item) => item.id), ['1', '3']);
    assert.equal(list[0].title, 'Lofi Beats');
    assert.equal(list[0].link, 'https://www.deezer.com/playlist/1');
    assert.equal(list[1].cover, '');
    assert.deepEqual(P.fromDeezer(null), []);
  });

  await check('ranking: title must fit, no tiny lists, copies or one person everywhere', () => {
    const same = { id: 7, name: 'Viel' };
    const list = P.fromDeezer({
      data: [
        row(1, 'Lofi', 3),
        row(2, 'Lofi kurz', 8),
        row(3, 'Lofi Beats zum Lernen'),
        row(4, 'Die besten Schlager'),
        row(5, 'LOFI beats zum lernen'),
        row(6, 'Chill lo-fi'),
        row(7, 'Lofi A', 41, same), row(8, 'Lofi B', 42, same), row(9, 'Lofi C', 43, same), row(10, 'Lofi D', 44, same),
      ],
    });
    assert.deepEqual(P.rank(list, 'lofi').map((item) => item.id), ['3', '6', '7', '8', '9', '2']);
    assert.deepEqual(P.rank(list, 'schlager besten').map((item) => item.id), ['4']);
    assert.deepEqual(P.rank(P.fromDeezer({ data: [row(1, 'Traum + ich bin bei Mats blank', 20), row(2, 'Ich mag Musik', 20)] }), 'Ich bin blank').map((item) => item.id), ['1']);
    assert.equal(P.rank(P.fromDeezer({ data: Array.from({ length: 50 }, (_, index) => row(index + 1, `Pop ${index}`, 20 + index)) }), 'pop').length, P.LIMITS.results);
  });

  await check('search: one request to the Deezer API, errors come back as text', async () => {
    const urls = [];
    const found = await P.search('  Rock & Pop ', async (url) => {
      urls.push(url);
      return { data: [row(1, 'Rock & Pop Hits')] };
    });
    assert.deepEqual(urls, ['https://api.deezer.com/search/playlist?q=Rock%20%26%20Pop&limit=50']);
    assert.equal(found.playlists[0].title, 'Rock & Pop Hits');
    assert.deepEqual(await P.search('  ', () => assert.fail('keine Abfrage')), { query: '', playlists: [], error: null });
    assert.equal((await P.search('x', async () => ({ error: { message: 'Quota' } }))).error, 'Quota');
  });

  await check('load: further pages, no duplicates, private or missing lists', async () => {
    const track = (id) => ({ id, title: `T${id}` });
    const urls = [];
    const getJson = async (url) => {
      urls.push(url);
      if (url.endsWith('/playlist/5')) return Object.assign(row(5, 'Groß', 260), { creator: { name: 'a@b.example' }, tracks: { data: [1, 2, 2].map(track) } });
      const index = Number(new URL(url).searchParams.get('index'));
      return { data: Array.from({ length: Math.min(200, 260 - index) }, (_, at) => track(index + at + 10)) };
    };
    const list = await P.load('5', getJson, (json) => json.data);
    assert.equal(urls.length, 3);
    assert.equal(list.total, 260);
    assert.equal(list.tracks.length, 259);
    assert.equal(list.user, '');
    assert.equal(list.error, null);
    assert.equal((await P.load('../user/me', () => assert.fail('keine Abfrage'), () => [])).error, 'not-found');
    assert.equal((await P.load('6', async () => ({ error: { code: 800 } }), () => [])).error, 'not-found');
    const cut = await P.load('5', async (url) => {
      if (url.includes('tracks?')) throw new Error('netz');
      return Object.assign(row(5, 'Groß', 260), { tracks: { data: [track(1)] } });
    }, (json) => json.data);
    assert.equal(cut.tracks.length, 1, 'ein Teil ist besser als nichts');
  });

  console.log(`playlists.test.js: ${checks} checks passed`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
