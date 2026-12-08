#!/usr/bin/env node
/*
 * Erzeugt die winget-Manifeste (Version, Installer, Sprachen) für ein Release.
 *
 *   node tools/make-winget.js
 *   node tools/make-winget.js --version 2.12.1
 *   node tools/make-winget.js --file release/CleanMusic-2.12.1-setup.exe
 *   node tools/make-winget.js --version 2.12.1 --url https://… --sha256 <hex>
 *
 * Ohne --file/--url/--sha256 wird SHA-256 aus den Release-Assets von GitHub
 * gelesen (die API liefert `digest`). Ergebnis:
 * packaging/winget/manifests/b/Belloccc/CleanMusic/<version>/
 *
 * Danach: die vier Dateien in einen Fork von microsoft/winget-pkgs legen und
 * "winget validate --manifest <ordner>" laufen lassen (siehe docs/PLAN-DISTRIBUTION.md).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const PACKAGE_ID = 'Belloccc.CleanMusic';
const PUBLISHER = 'Belloccc';
const REPO = 'BellocccYT/cleanmusic';
const BRANCH = 'master'; // Standardzweig im Repository – Release-URLs hängen daran (sonst 404)
const HOMEPAGE = 'https://bellocccyt.github.io/cleanmusic/';
const MANIFEST_VERSION = '1.28.0';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = process.argv[i + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

function fail(message) {
  console.error(`make-winget: ${message}`);
  process.exit(1);
}

function readVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  return String(pkg.version || '').trim();
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function quote(text) {
  return `'${String(text).replace(/'/g, "''")}'`;
}

async function releaseAsset(version) {
  const tag = `v${version}`;
  const url = `https://api.github.com/repos/${REPO}/releases/tags/${tag}`;
  let response;
  try {
    response = await fetch(url, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'CleanMusic winget manifest' },
    });
  } catch (error) {
    fail(`GitHub nicht erreichbar (${error.message}) – --file, --url und --sha256 angeben`);
  }
  if (!response.ok) fail(`Release ${tag} nicht gefunden (HTTP ${response.status})`);
  const release = await response.json();
  const name = `CleanMusic-${version}-setup.exe`;
  const asset = (release.assets || []).find((item) => item.name === name);
  if (!asset) fail(`${name} fehlt in Release ${tag}`);
  const digest = String(asset.digest || '');
  if (!digest.startsWith('sha256:')) fail('Release-Asset ohne sha256-digest – --sha256 angeben');
  return { url: asset.browser_download_url, sha256: digest.slice('sha256:'.length), published: release.published_at };
}

async function headStatus(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: controller.signal });
    return response.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

// winget-pkgs prüft alle URLs im Manifest ("03. URLs Validation"). Ein falscher
// Zweig in der LICENSE-URL hat schon einmal einen PR gekostet – deshalb hier.
async function checkUrls(installerUrl) {
  const urls = [
    installerUrl,
    HOMEPAGE,
    `${HOMEPAGE}privacy/`,
    `https://github.com/${REPO}`,
    `https://github.com/${REPO}/issues`,
    `https://github.com/${REPO}/blob/${BRANCH}/LICENSE`,
  ];
  const bad = [];
  for (const url of urls) {
    const status = await headStatus(url);
    if (status < 200 || status >= 400) bad.push(`${status || 'keine Antwort'} ${url}`);
  }
  return bad;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function versionManifest(version) {
  return `# yaml-language-server: $schema=https://aka.ms/winget-manifest.version.${MANIFEST_VERSION}.schema.json
PackageIdentifier: ${PACKAGE_ID}
PackageVersion: ${version}
DefaultLocale: de-DE
ManifestType: version
ManifestVersion: ${MANIFEST_VERSION}
`;
}

function installerManifest(version, installer, date) {
  return `# yaml-language-server: $schema=https://aka.ms/winget-manifest.installer.${MANIFEST_VERSION}.schema.json
# UpgradeBehavior "install": die App ersetzt sich beim Update selbst (siehe main.js).
PackageIdentifier: ${PACKAGE_ID}
PackageVersion: ${version}
Platform:
  - Windows.Desktop
MinimumOSVersion: 10.0.17763.0
InstallerType: nullsoft
Scope: user
InstallModes:
  - silent
  - silentWithProgress
UpgradeBehavior: install
Protocols:
  - cleanmusic
ReleaseDate: ${date}
Installers:
  - Architecture: x64
    InstallerUrl: ${installer.url}
    InstallerSha256: ${installer.sha256.toUpperCase()}
ManifestType: installer
ManifestVersion: ${MANIFEST_VERSION}
`;
}

function localeManifest(version, lang, isDefault) {
  const de = lang === 'de-DE';
  const type = isDefault ? 'defaultLocale' : 'locale';
  const short = de
    ? 'Alle Musikdienste an einem Ort: Web-Player, eigene Dateien, Playlists, Radio, Podcasts und ein Cutter-Modus mit freier Musik.'
    : 'All music services in one place: official web players, your own files, playlists, radio, podcasts and a cutter mode with free music.';
  const description = de
    ? [
        'CleanMusic startet Spotify, YouTube Music, Deezer, Apple Music, Qobuz, Bandcamp und weitere offizielle Web-Player in einem Fenster und spielt daneben lokale Dateien und 30-Sekunden-Vorschauen ab.',
        'Dazu: Favoriten, Playlists, Smart Mixes, Radio mit Titelanzeige, Podcasts, Songtexte mit Motion-Stilen, Vollbild-Player mit Visualizer, Discord Rich Presence, Streamer.bot- und OBS-Anbindung sowie Geräte-Abgleich ohne Konto.',
        'Cutter-Modus: lizenzierte Musik (CC0, CC BY, Public Domain) zum Mitnehmen in Schnittprogramme - mit Lizenz und Credit. Kein DRM-Bypass, kein Download von Streams.',
        'Kostenlos, quelloffen (MIT), ohne Konto und ohne Telemetrie.',
      ].join(' ')
    : [
        'CleanMusic runs Spotify, YouTube Music, Deezer, Apple Music, Qobuz, Bandcamp and other official web players in one window, and plays local files and 30-second previews beside them.',
        'Plus favourites, playlists, smart mixes, radio with now-playing titles, podcasts, lyrics with motion styles, a fullscreen player with visualiser, Discord Rich Presence, Streamer.bot and OBS integration, and device sync without an account.',
        'Cutter mode: licensed music (CC0, CC BY, public domain) ready for your video editor - with licence and credit. No DRM bypass, no stream downloads.',
        'Free, open source (MIT), no account, no telemetry.',
      ].join(' ');
  return `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${MANIFEST_VERSION}.schema.json
PackageIdentifier: ${PACKAGE_ID}
PackageVersion: ${version}
PackageLocale: ${lang}
Publisher: ${quote(PUBLISHER)}
PublisherUrl: https://github.com/${REPO}
PublisherSupportUrl: https://github.com/${REPO}/issues
PrivacyUrl: ${HOMEPAGE}privacy/
PackageName: CleanMusic
PackageUrl: ${HOMEPAGE}
License: MIT
LicenseUrl: https://github.com/${REPO}/blob/${BRANCH}/LICENSE
Copyright: ${quote(`Copyright © ${new Date().getFullYear()} ${PUBLISHER}`)}
ShortDescription: ${quote(short)}
Description: ${quote(description)}
${isDefault ? 'Moniker: cleanmusic\n' : ''}Tags:
  - music
  - music-player
  - spotify
  - youtube-music
  - deezer
  - apple-music
  - radio
  - podcast
  - local-music
  - lyrics
  - visualizer
  - streamer
  - free-music
ReleaseNotesUrl: https://github.com/${REPO}/releases/tag/v${version}
ManifestType: ${type}
ManifestVersion: ${MANIFEST_VERSION}
`;
}

async function main() {
  const version = String(arg('version', readVersion())).replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`Version "${version}" ist nicht x.y.z`);

  let installer;
  const file = arg('file', '');
  const url = arg('url', '');
  const sha = arg('sha256', '');

  if (file) {
    if (!fs.existsSync(file)) fail(`${file} gibt es nicht`);
    installer = { url: url || `https://github.com/${REPO}/releases/download/v${version}/${path.basename(file)}`, sha256: sha || sha256File(file) };
  } else if (url && sha) {
    installer = { url, sha256: sha };
  } else {
    const asset = await releaseAsset(version);
    installer = { url: asset.url, sha256: asset.sha256 };
  }

  const cleanUrl = String(installer.url).trim();
  const cleanSha = String(installer.sha256).trim().toLowerCase();
  if (!/^https:\/\//.test(cleanUrl)) fail('InstallerUrl muss mit https:// beginnen');
  if (!/\.exe$/i.test(cleanUrl)) fail('InstallerUrl muss auf die Setup-EXE zeigen');
  if (!/^[a-f0-9]{64}$/.test(cleanSha)) fail('SHA-256 muss 64 Hex-Zeichen haben');

  const date = arg('date', today());
  const outDir = arg('out', path.join(ROOT, 'packaging', 'winget', 'manifests', 'b', PUBLISHER, 'CleanMusic', version));
  fs.mkdirSync(outDir, { recursive: true });

  const files = {
    [`${PACKAGE_ID}.yaml`]: versionManifest(version),
    [`${PACKAGE_ID}.installer.yaml`]: installerManifest(version, { url: cleanUrl, sha256: cleanSha }, date),
    [`${PACKAGE_ID}.locale.de-DE.yaml`]: localeManifest(version, 'de-DE', true),
    [`${PACKAGE_ID}.locale.en-US.yaml`]: localeManifest(version, 'en-US', false),
  };
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(outDir, name), body, 'utf8');
  }

  let urlProblems = [];
  if (!process.argv.includes('--no-url-check')) {
    urlProblems = await checkUrls(cleanUrl);
  }

  console.log(`winget-Manifeste für ${version} geschrieben: ${path.relative(ROOT, outDir)}`);
  console.log(`  Installer: ${cleanUrl}`);
  console.log(`  SHA-256:   ${cleanSha}`);
  console.log('');
  console.log('Prüfen:');
  console.log(`  winget validate --manifest "${outDir}"`);
  console.log('');
  if (urlProblems.length) {
    console.log('URLs, die nicht erreichbar sind (winget-pkgs lehnt das ab):');
    for (const problem of urlProblems) console.log(`  ! ${problem}`);
    console.log('  (prüfen und oben im Skript korrigieren; --no-url-check überspringt den Test)');
    console.log('');
  }
  console.log('Einreichen (einfachster Weg, macht Fork + Branch + PR):');
  console.log(`  wingetcreate.exe submit --prtitle "New package: ${PACKAGE_ID} version ${version}" --token <PAT> "${outDir}"`);
  console.log('  wingetcreate: winget install Microsoft.WingetCreate · PAT mit Scope "public_repo"');
  console.log('  (oder von Hand: Fork von microsoft/winget-pkgs, Ordner kopieren, PR gegen master)');
}

main().catch((error) => fail(error && error.message ? error.message : String(error)));
