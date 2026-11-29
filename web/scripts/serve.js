'use strict';

/**
 * Lokaler Testserver für die Web-App.
 *
 *   node web/scripts/serve.js            # http://localhost:4780/app/
 *
 * Liefert `site/` aus – also genau das, was GitHub Pages veröffentlicht.
 * Damit lässt sich die installierbare App vorher in Ruhe prüfen.
 */

const fs = require('fs');
const http = require('http');
const path = require('path');

const { execFile } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..', 'site');
const ARGS = process.argv.slice(2);
const PORT = Number(ARGS.find((arg) => /^\d+$/.test(arg))) || 4780;
// --lan ist nötig, wenn das Handy im selben WLAN die Seite öffnen soll.
const HOST = ARGS.includes('--lan') ? '0.0.0.0' : '127.0.0.1';

function lanCandidates() {
  const out = [];
  for (const list of Object.values(require('node:os').networkInterfaces())) {
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      out.push(net.address);
    }
  }
  // Richtige Heimnetze zuerst; VPN-/VM-Adapter (z. B. 26.x von Radmin) zuletzt.
  const rank = (ip) => {
    if (/^192\.168\./.test(ip)) return 0;
    if (/^10\./.test(ip)) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
    if (/^169\.254\./.test(ip)) return 9; // Link-Local, unbrauchbar
    return 5;
  };
  return out.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let file = decodeURIComponent(url.pathname);
  if (file.endsWith('/')) file += 'index.html';

  const full = path.join(ROOT, file);
  if (!full.startsWith(ROOT)) {
    res.writeHead(403).end('verboten');
    return;
  }

  fs.stat(full, (error, stat) => {
    if (error || !stat.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('nicht gefunden');
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache',
      'service-worker-allowed': '/',
    });
    fs.createReadStream(full).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`CleanMusic Web: http://localhost:${PORT}/app/`);
  if (HOST === '0.0.0.0') {
    const lan = lanCandidates();
    if (lan.length) {
      console.log(`Im WLAN (Handy):   http://${lan[0]}:${PORT}/app/`);
      if (lan.length > 1) console.log(`  weitere Adressen: ${lan.slice(1, 4).join(', ')}`);
    }
    console.log('Hinweis: über http im WLAN gibt es keinen Service Worker (kein Offline-Modus).');
  } else {
    console.log('Fürs Handy im WLAN: node web/scripts/serve.js --lan');
  }
  console.log('Beenden mit Strg+C.');

  if (ARGS.includes('--open')) {
    const target = `http://localhost:${PORT}/app/`;
    const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const args = process.platform === 'win32' ? ['/c', 'start', '', target] : [target];
    execFile(cmd, args, () => {});
  }
});
