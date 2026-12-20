'use strict';

/**
 * Jede Datei, die der Hauptprozess per require('./…') lädt, muss auch im
 * gepackten Build landen (package.json → build.files). Sonst startet die
 * App aus dem Quellordner und im Smoke-Test, stürzt aber als EXE/AppImage
 * sofort ab („Cannot find module“) – so geschehen mit sync-main.js in 2.12.0.
 *
 * Optional: node test/build-files.test.js <anderer/package.json>
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pkgFile = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8').replace(/^﻿/, ''));
const patterns = (pkg.build && pkg.build.files) || [];

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) {
    passed += 1;
    console.log(`ok   ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` – ${detail}` : ''}`);
  }
}

function escapeRe(text) {
  return text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function included(rel) {
  return patterns.some((pattern) => {
    if (pattern.startsWith('!')) return false;
    if (pattern.endsWith('/**/*')) return rel.startsWith(pattern.slice(0, -4));
    if (pattern.includes('*')) {
      const re = new RegExp(`^${pattern.split('*').map(escapeRe).join('[^/]*')}$`);
      return re.test(rel);
    }
    return rel === pattern;
  });
}

function resolveLocal(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [base, `${base}.js`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.js')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const REQUIRE_RE = /require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
const entries = [pkg.main || 'main.js', 'preload.js', 'preload-mini.js'].filter((file) =>
  fs.existsSync(path.join(root, file))
);

const seen = new Set();
const missing = [];
const unresolved = [];
const queue = entries.map((file) => path.join(root, file));
while (queue.length) {
  const file = queue.shift();
  const rel = path.relative(root, file).split(path.sep).join('/');
  if (seen.has(rel)) continue;
  seen.add(rel);
  if (!included(rel)) missing.push(rel);
  if (!/\.(c?js)$/.test(file)) continue;
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(REQUIRE_RE)) {
    const target = resolveLocal(file, match[1]);
    if (target) queue.push(target);
    else unresolved.push(`${rel} → ${match[1]}`);
  }
}

check('Einstiegspunkte gefunden', entries.length >= 1, entries.join(', '));
check('Hauptprozess lädt mehrere eigene Dateien', seen.size > entries.length, `${seen.size} Dateien`);
check('alle require(\'./…\') lassen sich auflösen', unresolved.length === 0, unresolved.join('; '));
check('alle geladenen Dateien stehen in build.files', missing.length === 0, `fehlt: ${missing.join(', ')}`);
check('sync-main.js ist im Paket', included('sync-main.js'));
check('spotify-main.js ist im Paket', included('spotify-main.js'));
check('preload-spotify.js ist im Paket', included('preload-spotify.js'));

// sync-main.js außerhalb des Smoke-Tests: ohne Test-Adresse muss „sync-status“
// antworten (2.12.0 rief normalizeServer am falschen Modul auf und warf).
(async () => {
  const handlers = {};
  const webContents = {};
  const os = require('os');
  const { createSync } = require(path.join(root, 'sync-main.js'));
  const sync = createSync({
    app: { getPath: () => os.tmpdir() },
    ipcMain: { handle: (name, fn) => (handlers[name] = fn) },
    net: {},
    safeStorage: { isEncryptionAvailable: () => false },
    readConfig: () => ({}),
    isSmoke: false,
    getWindow: () => ({ webContents }),
  });
  sync.register();
  let status = null;
  let error = '';
  try {
    status = await handlers['sync-status']({ sender: webContents });
  } catch (err) {
    error = err && err.message;
  }
  const { DEFAULT_SERVER } = require(path.join(root, 'lib', 'social-protocol.js'));
  check('sync-status antwortet ohne Test-Adresse', Boolean(status) && !error, error);
  check('sync-status nennt den Standard-Server', Boolean(status) && status.server === DEFAULT_SERVER, status && status.server);
  check('ohne sicheren Speicher bleibt der Abgleich aus', Boolean(status) && status.available === false);

  console.log(`${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
