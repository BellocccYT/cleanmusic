'use strict';

/**
 * Baut die Web-App nach `site/app/`.
 *
 * Warum `site/`: GitHub Pages liefert genau diesen Ordner aus. Damit ist die
 * App nach einem Push unter `https://bellocccyt.github.io/cleanmusic/app/`
 * erreichbar – installierbar, mit Service Worker, ohne deinen PC.
 *
 * Es wird nur kopiert und die Kopie verändert. `renderer/`, `main.js` und
 * `preload.js` bleiben unangetastet – die Web-App ersetzt `preload.js` durch
 * `web/bridge.js`.
 *
 *   node web/scripts/build.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const RENDERER = path.join(ROOT, 'renderer');
const WEB = path.join(ROOT, 'web');
const TARGET = path.join(ROOT, 'site', 'app');

// Desktop-only: Mini-Player, MusicKit und die Handy-Steuerseite brauchen wir hier nicht.
const SKIP_FILES = new Set(['mini.html', 'mini.js', 'musickit.html', 'musickit.js', 'spotify.html', 'spotify.js']);
const SKIP_DIRS = new Set(['remote']);

// Netzwerkziele der Bridge (müssen in connect-src stehen).
const CONNECT = [
  'https://itunes.apple.com',
  'https://api.deezer.com',
  'https://de1.api.radio-browser.info',
  'https://lrclib.net',
  'https://api.lyrics.ovh',
].join(' ');

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline'",
  // Deezer liefert keinen CORS-Kopf – die Katalogabfragen laufen als JSONP.
  "script-src 'self' https://api.deezer.com",
  "media-src 'self' https: http: blob:",
  // `https:` ist für den Quellen-Helfer im Dauerbetrieb (eigene Domain/Tunnel)
  // nötig; die lokalen Adressen für den Helfer auf diesem Rechner.
  `connect-src 'self' ${CONNECT} https: http://127.0.0.1:* http://localhost:*`,
  "font-src 'self' data:",
  "worker-src 'self'",
  "object-src 'none'",
].join('; ');

const HEAD = `  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#080a0e" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="CleanMusic" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="description" content="CleanMusic als Web-App: Katalogsuche, Vorschauen, Radio, Favoriten, Playlists, Mixes und Songtexte." />
  <link rel="manifest" href="manifest.webmanifest" />
  <link rel="apple-touch-icon" href="icons/icon-180.png" />
  <link rel="apple-touch-startup-image" href="icons/icon-512.png" />
  <link rel="stylesheet" href="mobile.css" media="(max-width: 900px)" />
  <link rel="stylesheet" href="web.css" />
  <link rel="stylesheet" href="core/source-helper.css" />`;

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      copyDir(path.join(from, entry.name), path.join(to, entry.name));
      continue;
    }
    if (SKIP_FILES.has(entry.name)) continue;
    fs.copyFileSync(path.join(from, entry.name), path.join(to, entry.name));
  }
}

function transformIndex(html) {
  if (!html.includes('</head>')) throw new Error('renderer/index.html: </head> fehlt');
  if (!html.includes('<script src="app.js"></script>')) {
    throw new Error('renderer/index.html: app.js-Einbindung nicht gefunden');
  }
  if (!html.includes("Content-Security-Policy")) {
    throw new Error('renderer/index.html: CSP nicht gefunden');
  }
  if (!html.includes('<script src="i18n/en.js"></script>')) {
    throw new Error('renderer/index.html: i18n/en.js-Einbindung nicht gefunden');
  }

  // 1. CSP für die Web-App
  html = html.replace(/content="default-src 'self';[^"]*"/, `content="${CSP}"`);

  // 2. Kopf: PWA-Meta, Manifest, Handy-CSS
  html = html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n${HEAD}`);

  // 3. Brücke statt preload.js. `lyrics-photos.js` muss vor der Brücke stehen:
  //    sie füllt window.CMLyricsPhotos, die Brücke reicht nur weiter. Der
  //    gemeinsame Quellen-Helfer-Client kommt vor der Brücke, damit sie ihn
  //    aufbauen kann.
  html = html.replace(
    '<script src="app.js"></script>',
    '<script src="lyrics-photos.js"></script>\n  <script src="core/source-helper.js"></script>\n  <script src="bridge.js"></script>\n  <script src="app.js"></script>'
  );

  // 4. Englisch nur laden, wenn gewählt (wie in der Android-App) – spart beim
  //    Start ≈ 170 KB JavaScript. en.js bleibt in der Hülle des Service Workers.
  html = html.replace('<script src="i18n/en.js"></script>', '<script src="i18n-pick.js"></script>');

  return html;
}

/** Hülle für den Service Worker: alles, was zum Starten reicht. */
function shellAssets() {
  const wanted = new Set(['.html', '.css', '.js', '.woff2', '.svg', '.json']);
  const list = [];

  function walk(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
        continue;
      }
      if (!wanted.has(path.extname(entry.name).toLowerCase())) continue;
      // Große Bild-/Videosammlungen kommen beim ersten Ansehen in den Cache.
      if (/assets\/(lyric-styles|thumbar|onboarding)/.test(rel) && !rel.endsWith('.svg')) continue;
      list.push(`./${rel}`);
    }
  }

  walk(TARGET, '');
  return list.sort();
}

function build() {
  const started = Date.now();
  fs.rmSync(TARGET, { recursive: true, force: true });
  copyDir(RENDERER, TARGET);

  // Handy-Oberfläche (dieselbe wie in der Android-App)
  fs.copyFileSync(path.join(ROOT, 'mobile', 'src', 'mobile.css'), path.join(TARGET, 'mobile.css'));
  fs.copyFileSync(path.join(ROOT, 'mobile', 'src', 'i18n-pick.js'), path.join(TARGET, 'i18n-pick.js'));

  // Web-Brücke, Manifest, Icons, Web-Stylesheet
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const bridge = fs.readFileSync(path.join(WEB, 'bridge.js'), 'utf8').replace('__APP_VERSION__', version);
  fs.writeFileSync(path.join(TARGET, 'bridge.js'), bridge, 'utf8');
  fs.copyFileSync(path.join(WEB, 'lyrics-photos.js'), path.join(TARGET, 'lyrics-photos.js'));
  fs.copyFileSync(path.join(WEB, 'web.css'), path.join(TARGET, 'web.css'));
  fs.copyFileSync(path.join(WEB, 'manifest.webmanifest'), path.join(TARGET, 'manifest.webmanifest'));
  const icons = path.join(WEB, 'icons');
  if (fs.existsSync(icons)) {
    fs.mkdirSync(path.join(TARGET, 'icons'), { recursive: true });
    for (const name of fs.readdirSync(icons)) {
      fs.copyFileSync(path.join(icons, name), path.join(TARGET, 'icons', name));
    }
  } else {
    console.warn('  ! web/icons fehlt – bitte `node web/scripts/make-icons.js` ausführen.');
  }

  // index.html
  const indexPath = path.join(TARGET, 'index.html');
  fs.writeFileSync(indexPath, transformIndex(fs.readFileSync(indexPath, 'utf8')), 'utf8');

  // Service Worker mit Version und Dateiliste
  const cacheVersion = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 12);
  const assets = shellAssets();
  const sw = fs
    .readFileSync(path.join(WEB, 'sw.js'), 'utf8')
    .replace('__VERSION__', cacheVersion)
    .replace('__ASSETS__', JSON.stringify(assets, null, 2));
  fs.writeFileSync(path.join(TARGET, 'sw.js'), sw, 'utf8');

  // Kurze Übersicht für die Landingpage/Prüfung
  const bytes = assets.reduce((sum, asset) => {
    try {
      return sum + fs.statSync(path.join(TARGET, asset.replace('./', ''))).size;
    } catch {
      return sum;
    }
  }, 0);

  console.log(`Web-App gebaut: ${path.relative(ROOT, TARGET)}`);
  console.log(`  Hülle:  ${assets.length} Dateien, ${(bytes / 1024 / 1024).toFixed(1)} MB (offline verfügbar)`);
  console.log(`  Cache:  cleanmusic-web-${cacheVersion}`);
  console.log(`  Dauer:  ${Date.now() - started} ms`);
}

build();
