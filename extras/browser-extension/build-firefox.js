'use strict';

/**
 * Builds the Firefox package of "CleanMusic für YouTube" from the Chrome sources.
 *
 *   node extras/browser-extension/build-firefox.js
 *   node extras/browser-extension/build-firefox.js --out <folder>
 *
 * Writes cleanmusic-youtube-firefox-<version>.zip (manifest.json at the root),
 * usable for about:debugging ("Temporäres Add-on laden") and for upload to
 * addons.mozilla.org. The Chrome folder stays the single source; this script only
 *
 *  - swaps the service worker for an event page (Firefox has no extension
 *    service workers): background.scripts = [shared.js, background.js],
 *  - drops minimum_chrome_version,
 *  - adds browser_specific_settings.gecko (add-on ID, Firefox 140+, and the
 *    data collection declaration "none" that AMO requires for new add-ons),
 *  - rewrites the few page texts that name Chrome or chrome:// pages.
 *
 * Every text patch must match, otherwise the build fails – a changed sentence in
 * the Chrome pages is noticed instead of silently shipping "Chrome" to Firefox.
 * No dependencies: the ZIP writer below uses zlib only.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SRC = path.join(__dirname, 'cleanmusic-youtube');
const EXCLUDE = new Set(['README.md', 'STORE.md']);

/** Fixed once the add-on is on addons.mozilla.org – never change it afterwards. */
const GECKO_ID = 'cleanmusic-youtube@bellocccyt.github.io';
/** data_collection_permissions is only understood from Firefox 140 on. */
const MIN_FIREFOX = '140.0';

const SHORTCUT_PATH = '<code>about:addons</code> → Zahnrad → „Tastenkombinationen für Erweiterungen verwalten“';

/** [file, pattern, replacement] – each pattern has to match at least once. */
const TEXT_PATCHES = [
  [
    'launch.html',
    /fragt Chrome nach der Freigabe für externe Apps\. Wähle\s+<strong>Öffnen<\/strong>\./,
    'fragt Firefox, mit welcher Anwendung der Link geöffnet werden soll.\n' +
      '            Wähle <strong>CleanMusic</strong> und <strong>Link öffnen</strong>.'
  ],
  [
    'onboarding.html',
    /fragt Chrome, ob <code>cleanmusic:\/\/<\/code> geöffnet werden darf\.\s+Einmal erlauben/,
    'fragt Firefox, mit welcher Anwendung <code>cleanmusic://</code> geöffnet werden soll.\n' +
      '            <strong>CleanMusic</strong> wählen und erlauben'
  ],
  ['onboarding.html', /Änderbar unter <code>chrome:\/\/extensions\/shortcuts<\/code>\./, `Änderbar unter ${SHORTCUT_PATH}.`],
  ['onboarding.html', /<code>chrome\.storage\.local<\/code>/g, '<code>storage.local</code>'],
  ['onboarding.html', /<summary>Chrome öffnet die App nicht<\/summary>/, '<summary>Firefox öffnet die App nicht</summary>'],
  [
    'onboarding.html',
    /Fragt Chrome nach der Freigabe für externe Apps\? Wähle <strong>Öffnen<\/strong>\./,
    'Fragt Firefox nach einer Anwendung? Wähle <strong>CleanMusic</strong> und\n' +
      '            <strong>Link öffnen</strong>.'
  ],
  [
    'onboarding.html',
    /<li>Seite einmal neu laden \(F5\)\.<\/li>/,
    '<li>Seite einmal neu laden (F5).</li>\n' +
      '          <li>Unter <code>about:addons</code> → CleanMusic → <strong>Berechtigungen</strong> prüfen,\n' +
      '            ob der Zugriff auf youtube.com erlaubt ist.</li>'
  ],
  [
    'onboarding.html',
    /<summary>Funktioniert die Erweiterung auch in Edge\?<\/summary>\s*<p>[\s\S]*?<\/p>/,
    '<summary>Gibt es die Erweiterung auch für Chrome?</summary>\n' +
      '        <p>\n' +
      '          Ja, im Chrome Web Store – mit denselben Knöpfen und Einstellungen. Diese Fassung\n' +
      '          ist für Firefox.\n' +
      '        </p>'
  ],
  ['options.html', /Kürzel lassen sich jederzeit in Chrome ändern\./, 'Kürzel lassen sich jederzeit in Firefox ändern.'],
  ['options.html', />Kürzel in Chrome ändern</, '>Kürzel in Firefox ändern<'],
  ['options.html', /(id="shortcut-hint">)chrome:\/\/extensions\/shortcuts</, '$1about:addons<'],
  ['options.html', /<code>chrome\.storage\.local<\/code>/g, '<code>storage.local</code>'],
  ['privacy.html', /<code>chrome\.storage\.local<\/code>/g, '<code>storage.local</code>'],
  ['privacy.html', /löscht Chrome(\s+)sie\./, 'löscht Firefox$1sie.'],
  ['privacy.html', /von Chrome wie jedes andere Bild/, 'von Firefox wie jedes andere Bild']
];

function firefoxManifest(manifest) {
  const out = {};
  Object.keys(manifest).forEach((key) => {
    if (key === 'minimum_chrome_version') return;
    if (key === 'background') {
      const worker = manifest.background && manifest.background.service_worker;
      out.background = { scripts: ['shared.js', worker || 'background.js'] };
      return;
    }
    out[key] = JSON.parse(JSON.stringify(manifest[key]));
    if (key === 'version') {
      out.browser_specific_settings = {
        gecko: {
          id: GECKO_ID,
          strict_min_version: MIN_FIREFOX,
          data_collection_permissions: { required: ['none'] }
        }
      };
    }
  });
  if (!out.browser_specific_settings) throw new Error('manifest without version');
  return out;
}

function firefoxText(file, text) {
  let next = text;
  TEXT_PATCHES.filter(([name]) => name === file).forEach(([, pattern, replacement]) => {
    pattern.lastIndex = 0;
    if (!pattern.test(next)) throw new Error(`${file}: Textstelle nicht gefunden: ${pattern}`);
    pattern.lastIndex = 0;
    next = next.replace(pattern, replacement);
  });
  return next;
}

/** All package files as { name, data, mtime }, already converted for Firefox. */
function firefoxFiles() {
  const names = fs.readdirSync(SRC, { withFileTypes: true });
  const dirs = names.filter((entry) => entry.isDirectory());
  if (dirs.length) throw new Error(`unerwarteter Unterordner: ${dirs[0].name}`);
  return names
    .filter((entry) => entry.isFile() && !EXCLUDE.has(entry.name))
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const file = path.join(SRC, name);
      const mtime = fs.statSync(file).mtime;
      let data = fs.readFileSync(file);
      if (name === 'manifest.json') {
        const manifest = firefoxManifest(JSON.parse(data.toString('utf8')));
        data = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
      } else if (TEXT_PATCHES.some(([patched]) => patched === name)) {
        data = Buffer.from(firefoxText(name, data.toString('utf8')), 'utf8');
      }
      return { name, data, mtime };
    });
}

/* --- ZIP (store/deflate, no ZIP64 – the package is a few hundred KB) ------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosTime(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.min(Math.max(d.getFullYear(), 1980), 2107);
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}

function zipBuffer(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  files.forEach(({ name, data, mtime }) => {
    if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(name)) throw new Error(`Dateiname: ${name}`);
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const crc = crc32(data);
    const { time, date } = dosTime(mtime);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // made by (MS-DOS)
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  });
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

function buildFirefox(options) {
  const outDir = (options && options.outDir) || __dirname;
  const files = firefoxFiles();
  const manifest = JSON.parse(files.find((file) => file.name === 'manifest.json').data.toString('utf8'));
  const zipPath = path.join(outDir, `cleanmusic-youtube-firefox-${manifest.version}.zip`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(zipPath, zipBuffer(files));
  return { zipPath, files, manifest };
}

if (require.main === module) {
  const outFlag = process.argv.indexOf('--out');
  const outDir = outFlag > -1 && process.argv[outFlag + 1] ? path.resolve(process.argv[outFlag + 1]) : __dirname;
  try {
    const { zipPath, files, manifest } = buildFirefox({ outDir });
    const size = fs.statSync(zipPath).size;
    console.log(`Firefox-Paket ${manifest.version}: ${zipPath}`);
    console.log(`${files.length} Dateien, ${(size / 1024).toFixed(1)} KB, Add-on-ID ${GECKO_ID}, ab Firefox ${MIN_FIREFOX}`);
  } catch (error) {
    console.error(`Firefox-Build fehlgeschlagen: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { GECKO_ID, MIN_FIREFOX, TEXT_PATCHES, firefoxManifest, firefoxText, firefoxFiles, zipBuffer, crc32, buildFirefox };
