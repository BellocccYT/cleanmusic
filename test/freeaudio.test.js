'use strict';

/**
 * Unit tests for the cutter free-audio module (renderer/core/freeaudio.js).
 *
 * The cutter may only offer files whose licence is stated per file as CC0,
 * CC BY or Public Domain. Everything else – NC, ND, SA, sampling licences,
 * own/unclear licences – must be rejected. Never guessed.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'freeaudio.js');
const sandbox = { window: {}, URL, URLSearchParams };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const F = sandbox.window.CMFreeAudio;
assert.ok(F, 'window.CMFreeAudio fehlt');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const BY40 = 'https://creativecommons.org/licenses/by/4.0/';
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const PDM = 'https://creativecommons.org/publicdomain/mark/1.0/';

(async () => {
  /* --- licences ------------------------------------------------------- */

  await check('license accepts CC0 code and name', () => {
    assert.equal(F.license({ code: 'cc0' }).key, 'cc0');
    assert.equal(F.license({ name: 'CC0' }).key, 'cc0');
    assert.equal(F.license({ name: 'CC0 1.0' }).key, 'cc0');
    assert.equal(F.license({ code: 'cc0' }).label, 'CC0');
    assert.equal(F.license({ code: 'cc0' }).url, CC0);
  });

  await check('license accepts CC BY in code, name and URL', () => {
    assert.equal(F.license({ code: 'by', version: '4.0' }).key, 'by');
    assert.equal(F.license({ code: 'by', version: '4.0' }).version, '4.0');
    assert.equal(F.license({ name: 'CC BY 4.0' }).key, 'by');
    assert.equal(F.license({ name: 'CC BY-SA 3.0' }), null, 'SA rejected');
    assert.equal(F.license({ url: BY40 }).key, 'by');
    assert.equal(F.license({ url: BY40 }).version, '4.0');
    assert.equal(F.license({ name: 'Attribution 4.0' }).key, 'by', 'ccMixter form');
    assert.equal(F.license({ name: 'Attribution (3.0)' }).version, '3.0');
  });

  await check('license accepts Public Domain / PDM', () => {
    assert.equal(F.license({ name: 'Public Domain' }).key, 'pd');
    assert.equal(F.license({ code: 'pdm' }).key, 'pd');
    assert.equal(F.license({ code: 'pdm' }).url, PDM);
    assert.equal(F.license({ url: 'https://creativecommons.org/publicdomain/mark/1.0/' }).key, 'pd');
  });

  await check('license rejects NC, ND, SA, sampling and unclear licences', () => {
    assert.equal(F.license({ name: 'CC BY-NC 4.0' }), null);
    assert.equal(F.license({ name: 'CC BY-ND 4.0' }), null);
    assert.equal(F.license({ name: 'CC BY-SA 4.0' }), null);
    assert.equal(F.license({ name: 'CC BY-NC-SA 4.0' }), null);
    assert.equal(F.license({ name: 'CC BY-NC-ND' }), null);
    assert.equal(F.license({ name: 'Sampling Plus 1.0' }), null);
    assert.equal(F.license({ name: 'All rights reserved' }), null);
    assert.equal(F.license({ name: 'Some custom licence' }), null);
    assert.equal(F.license({}), null);
    assert.equal(F.license({ code: 'cc-by-sa' }), null);
    assert.equal(F.license({ code: 'cc0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }), null, 'contradiction');
  });

  await check('restricted flags NC/ND/SA and friends', () => {
    assert.equal(F.restricted('cc-by-nc'), true);
    assert.equal(F.restricted('by-nd'), true);
    assert.equal(F.restricted('cc-by-sa'), true);
    assert.equal(F.restricted('NonCommercial'), true);
    assert.equal(F.restricted('NoDerivatives'), true);
    assert.equal(F.restricted('ShareAlike'), true);
    assert.equal(F.restricted('cc-by'), false);
    assert.equal(F.restricted('cc0'), false);
  });

  await check('license requires an author for CC BY', () => {
    const cc0 = F.license({ code: 'cc0' });
    assert.ok(F.fromOpenverse({ id: 1, license: 'cc0', url: 'https://cdn.freesound.org/a/b.mp3', title: 'X' }, 'sfx'));
    assert.equal(
      F.fromOpenverse({ id: 1, license: 'by', license_version: '4.0', url: 'https://cdn.freesound.org/a/b.mp3', title: 'X' }, 'sfx'),
      null,
      'CC BY without creator cannot be credited'
    );
    assert.ok(F.fromOpenverse({ id: 1, license: 'by', license_version: '4.0', url: 'https://cdn.freesound.org/a/b.mp3', title: 'X', creator: 'Alice' }, 'sfx'));
  });

  /* --- Openverse ------------------------------------------------------ */

  const ov = (extra) => ({
    id: 1,
    title: 'Whoosh',
    creator: 'Alice',
    source: 'freesound',
    license: 'cc0',
    license_version: '1.0',
    license_url: CC0,
    url: 'https://cdn.freesound.org/previews/1/1-hq.mp3',
    foreign_landing_url: 'https://freesound.org/people/alice/sounds/1',
    duration: 1200,
    tags: [{ name: 'whoosh' }],
    ...extra,
  });

  await check('fromOpenverse maps freesound CC0', () => {
    const item = F.fromOpenverse(ov({}), 'sfx');
    assert.ok(item);
    assert.equal(item.sourceLabel, 'Freesound');
    assert.equal(item.license, 'CC0');
    assert.equal(item.duration, 1);
    assert.equal(item.artist, 'Alice');
    assert.equal(item.tags[0], 'whoosh');
  });

  await check('fromOpenverse rejects mature, non-https and NC', () => {
    assert.equal(F.fromOpenverse(ov({ mature: true }), 'sfx'), null);
    assert.equal(F.fromOpenverse(ov({ url: 'http://insecure/f.mp3' }), 'sfx'), null);
    assert.equal(F.fromOpenverse(ov({ license: 'by-nc' }), 'sfx'), null);
    assert.equal(F.fromOpenverse(ov({ license: 'by', license_version: '4.0', creator: '' }), 'music'), null);
  });

  await check('openverseUrl builds the anonymous request', () => {
    const url = F.openverseUrl('sfx', 'whoosh boom', 2);
    assert.ok(url.startsWith('https://api.openverse.org/v1/audio/?'));
    assert.match(url, /source=freesound/);
    assert.match(url, /license=cc0%2Cby%2Cpdm/);
    assert.match(url, /page_size=20/);
    assert.match(url, /page=2/);
    assert.match(url, /length=short/);
  });

  /* --- Wikimedia Commons --------------------------------------------- */

  const commonsPage = (meta, mime = 'audio/ogg', duration = 5) => ({
    pageid: 99,
    title: 'File:Whoosh.ogg',
    imageinfo: [
      {
        url: 'https://upload.wikimedia.org/wikipedia/commons/8/83/Whoosh.ogg',
        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Whoosh.ogg',
        mime,
        duration,
        extmetadata: {
          License: { value: meta.code || '' },
          LicenseShortName: { value: meta.name || '' },
          LicenseUrl: { value: meta.url || '' },
          Artist: { value: 'Alice' },
          ObjectName: { value: 'Whoosh' },
        },
      },
    ],
  });

  await check('fromCommons maps CC0 and CC BY, rejects SA', () => {
    const cc0 = F.fromCommons(commonsPage({ name: 'CC0', url: CC0 }), 'sfx');
    assert.ok(cc0);
    assert.equal(cc0.sourceLabel, 'Wikimedia Commons');
    assert.equal(cc0.license, 'CC0');
    assert.equal(cc0.artist, 'Alice');
    const by = F.fromCommons(commonsPage({ name: 'CC BY 4.0', url: BY40 }, 'audio/ogg', 120), 'music');
    assert.equal(by.license, 'CC BY 4.0');
    assert.equal(F.fromCommons(commonsPage({ name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }), 'sfx'), null);
  });

  await check('fromCommons rejects non-audio and junk', () => {
    assert.equal(F.fromCommons(commonsPage({ name: 'CC0' }, 'image/png'), 'sfx'), null);
    const junk = commonsPage({ name: 'CC0' });
    junk.title = 'File:En-us-happy.ogg';
    assert.equal(F.fromCommons(junk, 'sfx'), null, 'word pronunciation is junk');
    const spoken = commonsPage({ name: 'CC0' });
    spoken.title = 'File:Spoken Wikipedia article - example.ogg';
    assert.equal(F.fromCommons(spoken, 'sfx'), null, 'spoken wikipedia is junk');
  });

  await check('commonsJunk detects Lingua Libre and pronunciation', () => {
    assert.equal(F.commonsJunk('', 'File:Ll-Q123.ogg'), true);
    assert.equal(F.commonsJunk('pronunciation of hello', 'File:Hello.ogg'), true);
    assert.equal(F.commonsJunk('Whoosh', 'File:Whoosh.ogg'), false);
  });

  /* --- Internet Archive ---------------------------------------------- */

  const archiveMeta = (licenseurl) => ({
    metadata: {
      identifier: ['abc-123'],
      mediatype: ['audio'],
      title: ['Album title'],
      creator: ['Band'],
      licenseurl,
    },
    files: [
      { name: '01 - Track.mp3', format: 'VBR MP3', length: '05:16', title: 'Track one' },
      { name: '01 - Track.ogg', format: 'OGG VORBIS', length: '05:16' },
      { name: 'cover.jpg', format: 'JPEG' },
    ],
  });

  await check('fromArchive returns one MP3 per track with CC0', () => {
    const items = F.fromArchive(archiveMeta([CC0]), 'music');
    assert.equal(items.length, 1);
    assert.equal(items[0].license, 'CC0');
    assert.equal(items[0].sourceLabel, 'Internet Archive');
    assert.equal(items[0].duration, 316);
    assert.match(items[0].url, /^https:\/\/archive\.org\/download\/abc-123\//);
  });

  await check('fromArchive accepts CC BY, rejects PD/NC and multiple licences', () => {
    assert.equal(F.fromArchive(archiveMeta([BY40]), 'music').length, 1);
    assert.equal(F.fromArchive(archiveMeta([PDM]), 'music').length, 0, 'uploader PD marks are not trusted');
    assert.equal(F.fromArchive(archiveMeta(['https://creativecommons.org/licenses/by-nc/4.0/']), 'music').length, 0);
    assert.equal(F.fromArchive(archiveMeta([CC0, BY40]), 'music').length, 0, 'conflicting licences rejected');
  });

  await check('archiveIds filters identifiers', () => {
    assert.deepEqual(F.archiveIds({ response: { docs: [{ identifier: 'abc-123' }, { identifier: 'bad id!' }, {}] } }), ['abc-123']);
    assert.equal(F.archiveMore({ response: { numFound: 20 } }, 3), false, '3 pages of 8 cover 24 > 20');
    assert.equal(F.archiveMore({ response: { numFound: 20 } }, 2), true);
  });

  /* --- incompetech ---------------------------------------------------- */

  await check('fromIncompetech maps a piece with CC BY 4.0', () => {
    const item = F.fromIncompetech({ filename: 'Fluffing a Duck.mp3', title: 'Fluffing a Duck', length: '3:11', bpm: 128, genre: '5', feel: 'Comic,Quirky' }, { 5: 'Comedy' });
    assert.ok(item);
    assert.equal(item.license, 'CC BY 4.0');
    assert.equal(item.artist, 'Kevin MacLeod');
    assert.equal(item.duration, 191);
    assert.equal(item.bpm, 128);
    assert.equal(F.fromIncompetech({ filename: '../evil.mp3', title: 'X' }), null, 'path traversal rejected');
  });

  /* --- merging and filters -------------------------------------------- */

  await check('merge interleaves and drops duplicates', () => {
    const a = { id: 'a', title: 'A', artist: 'X', url: 'https://a.com/1.mp3' };
    const b = { id: 'b', title: 'B', artist: 'X', url: 'https://a.com/2.mp3' };
    const dup = { id: 'a2', title: 'A', artist: 'X', url: 'https://a.com/1.mp3' };
    const out = F.merge([[a, b], [dup, b]]);
    assert.equal(out.length, 2);
    assert.equal(out[0].id, 'a');
    assert.equal(out[1].id, 'b');
  });

  await check('filterItems filters by length, licence and source', () => {
    const items = [
      { duration: 5, license: 'CC0', sourceLabel: 'Freesound' },
      { duration: 30, license: 'CC BY 4.0', sourceLabel: 'Wikimedia Commons' },
      { duration: 90, license: 'Public Domain', sourceLabel: 'Internet Archive' },
      { duration: 300, license: 'CC0', sourceLabel: 'Freesound' },
    ];
    assert.equal(F.filterItems(items, { length: 'short' }).length, 1);
    assert.equal(F.filterItems(items, { length: 'medium' }).length, 1);
    assert.equal(F.filterItems(items, { length: 'long' }).length, 1);
    assert.equal(F.filterItems(items, { length: 'xl' }).length, 1);
    assert.equal(F.filterItems(items, { license: 'cc0' }).length, 2);
    assert.equal(F.filterItems(items, { license: 'by' }).length, 1);
    assert.equal(F.filterItems(items, { license: 'pd' }).length, 1);
    assert.equal(F.filterItems(items, { source: 'Wikimedia Commons' }).length, 1);
    assert.equal(F.filterItems(items, { source: 'Freesound', license: 'cc0', length: 'short' }).length, 1);
  });

  await check('sourceLabels and sourcesFor', () => {
    const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
    same(F.sourceLabels([{ sourceLabel: 'Freesound' }, { sourceLabel: 'Freesound' }, { sourceLabel: 'Wikimedia Commons' }]), ['Freesound', 'Wikimedia Commons']);
    same(F.sourcesFor('sfx'), ['openverse', 'commons']);
    same(F.sourcesFor('music'), ['openverse', 'commons', 'archive', 'incompetech']);
    same(F.sourcesFor('music', ['openverse', 'archive']), ['openverse', 'archive']);
  });

  /* --- challenge + helpers ------------------------------------------- */

  await check('isChallenge detects Cloudflare blocks', () => {
    assert.equal(F.isChallenge({ status: 403, contentType: 'text/html' }), true);
    assert.equal(F.isChallenge({ status: 403, contentType: 'application/json' }), false);
    assert.equal(F.isChallenge({ status: 503, contentType: 'text/html' }), true);
    assert.equal(F.isChallenge({ status: 200, cfMitigated: 'challenge' }), true);
    assert.equal(F.isChallenge({ status: 200, cfMitigated: 'block' }), true);
  });

  await check('seconds and text helpers', () => {
    assert.equal(F.seconds('05:16'), 316);
    assert.equal(F.seconds('316.47'), 316.47);
    assert.equal(F.seconds('00:05:07'), 307);
    assert.equal(F.seconds(93.6), 93.6);
    assert.equal(F.seconds(''), 0);
    assert.equal(F.seconds('nope'), 0);
    assert.equal(F.text('<b>Hello</b>&amp; world'), 'Hello & world');
    assert.equal(F.cleanQuery('whoosh -boom: (x)'), 'whoosh boom x');
  });

  await check('hostAllowed only https on known hosts', () => {
    assert.equal(F.hostAllowed('https://cdn.freesound.org/a.mp3'), true);
    assert.equal(F.hostAllowed('https://upload.wikimedia.org/a.ogg'), true);
    assert.equal(F.hostAllowed('https://ia800000.us.archive.org/a.mp3'), true);
    assert.equal(F.hostAllowed('https://archive.org/download/x/a.mp3'), true);
    assert.equal(F.hostAllowed('http://archive.org/x'), false);
    assert.equal(F.hostAllowed('https://evil.example.com/x'), false);
  });

  await check('credit builds a usable attribution line', () => {
    const cc0 = F.credit({ title: 'X', artist: 'A', license: 'CC0', link: 'https://freesound.org/s/1' });
    assert.match(cc0, /CC0 1\.0/);
    const by = F.credit({ title: 'X', artist: 'A', license: 'CC BY 4.0', licenseUrl: BY40 });
    assert.match(by, /CC BY 4\.0/);
    assert.match(by, /licenses\/by\/4\.0/);
  });

  console.log(`\nfreeaudio: ${checks} checks ok`);
})().catch((error) => {
  console.error('\nfreeaudio FAIL:', error);
  process.exit(1);
});
