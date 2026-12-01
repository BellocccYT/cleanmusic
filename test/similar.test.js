'use strict';

/**
 * Unit tests for similar titles in playlist imports (renderer/core/similar.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'similar.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const S = sandbox.window.CMSimilar;
assert.ok(S, 'window.CMSimilar fehlt');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const entry = (id, title, artist, extra = {}) => ({ id, kind: 'preview', title, artist, duration: 200, ...extra });
const row = (title, artist, found = null, extra = {}) => ({ track: { title, artist, ...extra }, entry: found });
const plain = (value) => JSON.parse(JSON.stringify(value));

(async () => {
  await check('loose titles drop feat., brackets and suffixes', () => {
    assert.equal(S.looseTitle('Seven (feat. Latto) (Explicit Ver.)'), 'Seven');
    assert.equal(S.looseTitle('Bohemian Rhapsody - Remastered 2011'), 'Bohemian Rhapsody');
    assert.equal(S.looseTitle('Levitating [Live]'), 'Levitating');
    assert.equal(S.looseTitle('Hello feat. Someone'), 'Hello');
    assert.equal(S.looseTitle('Dancing with Myself'), 'Dancing with Myself', '"with" outside brackets stays');
    assert.equal(S.looseTitle('(Intro)'), '(Intro)', 'never empty');
  });

  await check('artists: first credit, "The", duos and "and"', () => {
    assert.equal(S.primaryArtist('Daft Punk; The Weeknd'), 'Daft Punk');
    assert.equal(S.primaryArtist('Sigala x Ella Eyre'), 'Sigala');
    assert.equal(S.primaryArtist('Lil Nas X'), 'Lil Nas X');
    assert.equal(S.artistMatch('The Beatles', 'Beatles'), 'exact');
    assert.equal(S.artistMatch('Simon and Garfunkel', 'Simon & Garfunkel'), 'exact');
    assert.equal(S.artistMatch('Daft Punk', 'The Weeknd, Daft Punk'), 'exact');
    assert.equal(S.artistMatch('Calvin Harris', 'Calvin Harris & Dua Lipa'), 'part');
    assert.equal(S.artistMatch('Calvin Harris & Dua Lipa', 'Calvin Harris'), 'part');
    assert.equal(S.artistMatch('Queen', 'Queen Latifah'), null, 'a longer name is another artist');
    assert.equal(S.artistMatch('', 'Anyone'), null, 'no artist, no replacement');
    assert.equal(S.artistMatch('Beyoncé', 'BEYONCE'), 'exact');
    assert.equal(S.artistMatch('Кино', 'кино'), 'exact', 'non-Latin names keep their letters');
  });

  await check('classify: other version, same title, other title, nothing foreign', () => {
    const wanted = { title: 'Levitating (feat. DaBaby)', artist: 'Dua Lipa', durationMs: 203000 };
    assert.equal(S.classify(entry('a', 'Levitating', 'Dua Lipa', { duration: 203 }), wanted).reason, 'version');
    assert.equal(S.classify(entry('b', 'Levitating (feat. DaBaby)', 'Dua Lipa'), wanted).reason, 'same');
    assert.equal(S.classify(entry('c', 'Physical', 'Dua Lipa'), wanted).reason, 'artist');
    assert.equal(S.classify(entry('d', 'Levitating', 'Some Cover Band'), wanted), null, 'other artist');
    assert.equal(S.classify(entry('e', 'Levitating (Karaoke Version)', 'Dua Lipa'), wanted), null, 'karaoke');
    assert.equal(S.classify(entry('f', 'Levitating', 'Dua Lipa', { album: 'A Tribute to Dua Lipa' }), wanted), null, 'tribute');
    assert.equal(S.classify(entry('g', 'Best of Dua Lipa – Mix', 'Dua Lipa', { duration: 3600 }), wanted), null, 'long mix');
    const duo = { title: 'One Kiss', artist: 'Calvin Harris' };
    assert.equal(S.classify(entry('h', 'One Kiss', 'Calvin Harris & Dua Lipa'), duo).reason, 'same');
    assert.equal(S.classify(entry('i', 'Summer', 'Calvin Harris & Dua Lipa'), duo), null, 'other title needs the exact artist');
    const tribute = { title: 'Tribute', artist: 'Tenacious D' };
    assert.equal(S.classify(entry('j', 'Tribute - Live', 'Tenacious D'), tribute).reason, 'version', 'asked-for word is fine');
  });

  await check('pick prefers the same song and skips excluded entries', () => {
    const wanted = { title: 'Get Lucky (Radio Edit)', artist: 'Daft Punk' };
    const list = [
      entry('x1', 'Around the World', 'Daft Punk'),
      entry('x2', 'Get Lucky', 'Daft Punk'),
      entry('x3', 'Get Lucky', 'Karaoke Stars'),
    ];
    assert.equal(S.pick(list, wanted).entry.id, 'x2');
    const used = new Set(S.keysOf(entry('other-id', 'Get Lucky (Live)', 'Daft Punk')));
    assert.equal(S.pick(list, wanted, { exclude: used }).entry.id, 'x1', 'same artist + loose title counts as duplicate');
    assert.equal(S.pick(list, wanted, { reasons: ['same', 'version'], exclude: used }), null);
    assert.equal(S.pick([], wanted), null);
  });

  await check('search query and lookup targets', () => {
    assert.equal(S.searchQuery({ title: 'Seven (feat. Latto)', artist: 'Jung Kook, Latto' }), 'Jung Kook Seven');
    assert.equal(S.searchQuery({ title: 'Seven', artist: '' }), '');
    const rows = [row('A', 'X', entry('1', 'A', 'X')), row('B', 'X'), row('C', ''), row('D', 'Y')];
    assert.deepEqual(plain(S.lookupTargets(rows)), [1, 3]);
    assert.deepEqual(plain(S.lookupTargets(rows, 1)), [1]);
  });

  await check('runLimited never runs more than the limit and survives errors', async () => {
    let running = 0;
    let peak = 0;
    const seen = [];
    await S.runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5 + (item % 3) * 3));
      running -= 1;
      if (item === 4) throw new Error('boom');
      seen.push(item);
    });
    assert.equal(peak, 3);
    assert.deepEqual(seen.sort(), [1, 2, 3, 5, 6, 7]);
    let calls = 0;
    await S.runLimited([1, 2, 3], 3, async () => { calls += 1; }, () => true);
    assert.equal(calls, 0, 'cancelled before start');
  });

  await check('findSimilar: version first, artist top cached, no duplicates, limits', async () => {
    const rows = [
      row('Get Lucky', 'Daft Punk', entry('d1', 'Get Lucky', 'Daft Punk')),
      row('One More Time (Radio Edit)', 'Daft Punk'),
      row('Unknown B-Side', 'Daft Punk'),
      row('Another Rarity', 'Daft Punk'),
      row('Nothing Here', 'Nobody Known'),
      row('Mystery', ''),
    ];
    const calls = { catalog: [], top: [] };
    let running = 0;
    let peak = 0;
    const slow = async (value) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 4));
      running -= 1;
      return value;
    };
    const sources = {
      catalog: (query) => {
        calls.catalog.push(query);
        if (query === 'Daft Punk One More Time') return slow([entry('c1', 'One More Time', 'Daft Punk')]);
        if (query === 'Nobody Known Nothing Here') return slow([entry('c9', 'Nothing Here', 'Somebody Else')]);
        return slow([]);
      },
      artistTop: (name) => {
        calls.top.push(name);
        if (name === 'Daft Punk') {
          return slow([
            entry('t1', 'Get Lucky', 'Daft Punk'), // already in the playlist
            entry('t2', 'Around the World', 'Daft Punk'),
            entry('t3', 'Harder, Better, Faster, Stronger', 'Daft Punk'),
          ]);
        }
        return slow([entry('t9', 'Hit', 'Somebody Else')]);
      },
    };
    const progress = [];
    const stats = await S.findSimilar(rows, sources, { onProgress: (next) => progress.push(next) });
    assert.equal(rows[1].similar.entry.id, 'c1');
    assert.equal(rows[1].similar.reason, 'version');
    const tops = [rows[2].similar.entry.id, rows[3].similar.entry.id].sort();
    assert.deepEqual(tops, ['t2', 't3'], 'two different top titles, never the one already in the playlist');
    assert.equal(rows[2].similar.reason, 'artist');
    assert.equal(rows[4].similar, undefined, 'nothing foreign');
    assert.equal(rows[5].similar, undefined, 'no artist, no lookup');
    assert.equal(calls.top.filter((name) => name === 'Daft Punk').length, 1, 'artist top titles are cached');
    assert.ok(peak <= 3, `max 3 lookups at once (peak ${peak})`);
    assert.equal(stats.total, 4);
    assert.equal(stats.done, 4);
    assert.equal(stats.similar, 3);
    assert.equal(progress.length, 4);
    assert.ok(stats.requests <= 4 * S.LIMITS.attempts);
  });

  await check('findSimilar: plugin helps, cancel stops, max lookups', async () => {
    const rows = [row('Rare Song', 'Indie Band'), row('Second', 'Indie Band')];
    await S.findSimilar(rows, {
      catalog: async () => [],
      plugin: async (query) => (query === 'Indie Band Rare Song' ? [{ id: 'p:yt:1', kind: 'plugin', title: 'Rare Song (Official Video)', artist: 'Indie Band', duration: 210 }] : []),
    }, { max: 1 });
    assert.equal(rows[0].similar.entry.id, 'p:yt:1');
    assert.equal(rows[0].similar.reason, 'version');
    assert.equal(rows[1].similar, undefined, 'only `max` titles are looked up');

    let asked = 0;
    let stop = false;
    const many = Array.from({ length: 10 }, (_, index) => row(`Song ${index}`, 'Band'));
    const stats = await S.findSimilar(many, {
      catalog: async () => {
        asked += 1;
        stop = true;
        return [];
      },
    }, { cancelled: () => stop });
    assert.ok(asked <= 3, `cancel stops further lookups (asked ${asked})`);
    assert.ok(stats.done <= 3);
  });

  await check('summary and assemble keep order and report unticked titles', () => {
    const rows = [
      row('A', 'X', entry('1', 'A', 'X')),
      { track: { title: 'B', artist: 'X' }, entry: null, similar: { entry: entry('2', 'B (Live)', 'X'), reason: 'version' } },
      row('C', 'X'),
      { track: { title: 'D', artist: 'X' }, entry: null, similar: { entry: entry('4', 'E', 'X'), reason: 'artist' } },
      row('F', 'X', entry('6', 'F', 'X')),
    ];
    assert.deepEqual(plain(S.summary(rows)), { found: 2, similar: 2, missing: 1, offered: 2 });
    const ticked = new Set([1]); // index 3 unticked
    assert.deepEqual(plain(S.summary(rows, ticked)), { found: 2, similar: 1, missing: 2, offered: 2 });
    const result = S.assemble(rows, ticked);
    assert.deepEqual(plain(result.entries.map((item) => item.id)), ['1', '2', '6'], 'original order, unticked left out');
    assert.deepEqual(plain(result.missing), [
      { title: 'C', artist: 'X', skipped: false },
      { title: 'D', artist: 'X', skipped: true },
    ]);
    assert.equal(result.replaced.length, 1);
    assert.equal(result.replaced[0].from.title, 'B');
    assert.deepEqual(plain(S.assemble(rows).entries.map((item) => item.id)), ['1', '2', '4', '6']);
  });

  console.log(`similar: ${checks} checks ok`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
