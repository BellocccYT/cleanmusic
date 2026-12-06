'use strict';

/**
 * Unit tests for the playlist export (renderer/core/export.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const entriesFile = path.join(root, 'renderer', 'core', 'entries.js');
const exportFile = path.join(root, 'renderer', 'core', 'export.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(entriesFile, 'utf8'), sandbox, { filename: entriesFile });
vm.runInNewContext(fs.readFileSync(exportFile, 'utf8'), sandbox, { filename: exportFile });
const E = sandbox.window.CMExport;
assert.ok(E, 'window.CMExport fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const preview = {
  id: 'deezer:1',
  kind: 'preview',
  source: 'deezer',
  sourceLabel: 'Deezer',
  title: 'One More Time',
  artist: 'Daft Punk',
  album: 'Discovery',
  duration: 320,
  url: 'https://cdnt-preview.dzcdn.net/expiring.mp3',
  link: 'https://www.deezer.com/track/1',
};
const local = {
  id: 'local:1',
  kind: 'local',
  title: 'Lokaler Song',
  artist: 'Ich',
  duration: 65,
  path: 'C:\\Musik\\lokaler song.mp3',
};
const bare = { id: 'p:yt:abc', kind: 'plugin', title: 'Kein Link', artist: 'Band', duration: 100, url: '' };

check('M3U8: header, name, web link, local path, comment for the rest', () => {
  const text = E.m3u8([preview, local, bare], 'Meine Liste');
  assert.ok(text.startsWith('#EXTM3U\r\n#PLAYLIST:Meine Liste\r\n'));
  assert.ok(text.includes('#EXTINF:320,Daft Punk - One More Time\r\nhttps://www.deezer.com/track/1\r\n'));
  assert.ok(text.includes('#EXTINF:65,Ich - Lokaler Song\r\nC:\\Musik\\lokaler song.mp3\r\n'));
  assert.ok(text.includes('# Band - Kein Link\r\n'), 'no playable target, only a comment');
  assert.ok(!text.includes('cdnt-preview'), 'expiring preview URL never exported');
  assert.ok(text.endsWith('\r\n'));
});

check('M3U8: file:// URLs become local paths', () => {
  const text = E.m3u8([{ id: 'l', kind: 'local', title: 'A', url: 'file:///C:/Musik/A%20B.mp3' }]);
  assert.ok(text.includes('C:\\Musik\\A B.mp3'));
  assert.equal(E.localFile({ url: 'https://x/y.mp3' }), '');
  assert.equal(E.localFile({ path: '/home/u/a.mp3' }), '/home/u/a.mp3');
  assert.equal(E.localFile({ url: 'file:///C:/a%ZZ.mp3' }), 'C:\\a%ZZ.mp3');
});

check('CSV: BOM, header, quoting and no preview URL', () => {
  const text = E.csv([
    Object.assign({}, preview, { title: 'Titel, mit "Zitat"' }),
    Object.assign({}, local, { album: 'Zeile, umbruch' }),
  ]);
  assert.equal(text.charCodeAt(0), 0xfeff, 'UTF-8 BOM');
  const lines = text.slice(1).split('\r\n');
  assert.equal(lines[0], 'Titel,Artist,Album,Dauer,Quelle,Link');
  assert.equal(lines[1], '"Titel, mit ""Zitat""",Daft Punk,Discovery,5:20,Deezer,https://www.deezer.com/track/1');
  assert.equal(lines[2], 'Lokaler Song,Ich,"Zeile, umbruch",1:05,,');
  assert.ok(!text.includes('cdnt-preview'));
  assert.equal(E.clock(0), '0:00');
  assert.equal(E.clock(61), '1:01');
});

check('JSON: storable fields only, no preview url, local path kept', () => {
  const rows = JSON.parse(E.json([preview, local]));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, 'One More Time');
  assert.equal(rows[0].url, undefined, 'expiring preview URL dropped');
  assert.equal(rows[0].link, 'https://www.deezer.com/track/1');
  assert.equal(rows[0].preview, undefined);
  assert.equal(rows[1].path, 'C:\\Musik\\lokaler song.mp3');
  assert.equal(rows[1].url, undefined, 'a local url is not stored twice (path is used)');
});

check('render dispatch, unknown format and empty lists', () => {
  assert.equal(E.formatOf('csv').ext, 'csv');
  assert.equal(E.formatOf('nope'), null);
  assert.equal(E.render('nope', [preview]), '');
  assert.ok(E.render('m3u8', [preview]).startsWith('#EXTM3U'));
  assert.ok(E.render('csv', []).startsWith('\uFEFFTitel,Artist'));
  assert.equal(E.render('json', []).trim(), '[]');
  assert.ok(E.m3u8(null).startsWith('#EXTM3U'), 'junk never throws');
});

check('format list matches the three extensions', () => {
  assert.equal(E.FORMATS.map((format) => format.ext).join(','), 'm3u8,csv,json');
  assert.ok(E.FORMATS.every((format) => format.mime && format.label));
});

console.log(`${checks} passed, 0 failed`);
