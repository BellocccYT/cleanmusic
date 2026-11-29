'use strict';

/**
 * Lokaler Prüflauf für den Quellen-Helfer (extras/plugins/source-helper.js).
 *
 *   node extras/plugins/source-helper-check.cjs           # ohne Netz: Vertrag, Token, CORS, Range
 *   node extras/plugins/source-helper-check.cjs --live    # mit yt-dlp: Suche, Auflösen, 4 KB echte Bytes
 *
 * Der Offline-Teil ersetzt yt-dlp durch einen Stub und prüft, dass der Vertrag
 * (docs/CONTRACT-SOURCE-HELPER.md) eingehalten wird. Der Live-Teil ruft das
 * echte yt-dlp auf.
 */

const http = require('node:http');
const crypto = require('node:crypto');
const { createHelperServer, parseRange, streamFromInfo } = require('./source-helper.js');

const LIVE = process.argv.includes('--live');
const TOKEN = crypto.randomBytes(8).toString('hex');
let failed = 0;

function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ' – ' + detail : ''}`);
  }
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

const AUDIO = Buffer.alloc(64 * 1024, 7);

/** Ersatzquelle: antwortet mit Range wie ein echter CDN. */
function fakeUpstream() {
  return http.createServer((req, res) => {
    const range = parseRange(req.headers.range, AUDIO.length);
    if (req.headers.range && !range) {
      res.writeHead(416, { 'content-range': `bytes */${AUDIO.length}` });
      res.end();
      return;
    }
    if (!range) {
      res.writeHead(200, { 'content-type': 'audio/mp4', 'content-length': AUDIO.length });
      res.end(AUDIO);
      return;
    }
    const body = AUDIO.subarray(range.start, range.end + 1);
    res.writeHead(206, {
      'content-type': 'audio/mp4',
      'content-length': body.length,
      'content-range': `bytes ${range.start}-${range.end}/${AUDIO.length}`,
    });
    res.end(body);
  });
}

async function offline() {
  console.log('Offline: Vertrag, Token, CORS, Range');

  const upstreamPort = await listen(fakeUpstream());
  const helper = createHelperServer({
    token: TOKEN,
    resolveStream: async (refId) => ({
      refId,
      url: `http://127.0.0.1:${upstreamPort}/audio.m4a`,
      duration: 214,
      title: 'Testtitel',
      artist: 'Testkanal',
      headers: { 'user-agent': 'CleanMusic-Test' },
      alternates: [],
      expires: 0,
      format: 'm4a · mp4a · 128 kbps',
    }),
    searchItems: async (query, limit) =>
      Array.from({ length: limit || 1 }, (_, index) => ({
        refId: 'dQw4w9WgXcQ',
        title: `${query} ${index + 1}`,
        artist: 'Testkanal',
        duration: 214,
        artwork: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      })),
  });
  const port = await listen(helper.server);
  const base = `http://127.0.0.1:${port}`;

  // 1. Health ohne Token
  let res = await fetch(base + '/health');
  let body = await res.json();
  check('/health ohne Token', res.status === 200 && body.source === 'yt-dlp', `${res.status}`);
  check('CORS auf /health', res.headers.get('access-control-allow-origin') === '*');

  // 2. OPTIONS
  res = await fetch(base + '/search', { method: 'OPTIONS' });
  check('OPTIONS -> 204', res.status === 204, String(res.status));
  check('OPTIONS nennt Range', (res.headers.get('access-control-allow-headers') || '').includes('range'));

  // 3. Token
  res = await fetch(base + '/search?q=test');
  check('ohne Token 401', res.status === 401, String(res.status));
  res = await fetch(base + '/search?q=test', { headers: { 'X-CM-Token': TOKEN } });
  body = await res.json();
  check('Token im Header + Standard-Limit 10', res.status === 200 && body.items.length === 10, `${res.status}/${body.items.length}`);
  res = await fetch(`${base}/search?q=test&limit=3&k=${TOKEN}`);
  body = await res.json();
  check('Token als ?k= + limit', res.status === 200 && body.items.length === 3);
  check('Item-Form', Boolean(body.items[0].refId && body.items[0].title && body.items[0].duration));

  // 4. Resolve
  res = await fetch(`${base}/resolve?ref=dQw4w9WgXcQ&k=${TOKEN}`);
  body = await res.json();
  check('/resolve 200', res.status === 200, String(res.status));
  check('/resolve liefert url', /^http:/.test(body.url || ''), body.url);
  check('/resolve liefert Header', body.headers && body.headers['user-agent'] === 'CleanMusic-Test');
  check('/resolve liefert stream-URL zum Helfer', body.stream === `${base}/stream/dQw4w9WgXcQ?k=${TOKEN}`, body.stream);
  res = await fetch(`${base}/resolve?ref=kurz&k=${TOKEN}`);
  check('/resolve lehnt falsche ref ab', res.status === 400, String(res.status));

  // 5. Stream komplett
  res = await fetch(`${base}/stream/dQw4w9WgXcQ?k=${TOKEN}`);
  let bytes = Buffer.from(await res.arrayBuffer());
  check('/stream 200', res.status === 200, String(res.status));
  check('/stream liefert Audio', (res.headers.get('content-type') || '').includes('audio'));
  check('/stream vollständig', bytes.length === AUDIO.length, `${bytes.length}`);
  check('/stream CORS (Audio-Kette im Browser)', res.headers.get('access-control-allow-origin') === '*');

  // 6. Range
  res = await fetch(`${base}/stream/dQw4w9WgXcQ?k=${TOKEN}`, { headers: { range: 'bytes=100-199' } });
  bytes = Buffer.from(await res.arrayBuffer());
  check('Range -> 206', res.status === 206, String(res.status));
  check('Range 100 Bytes', bytes.length === 100, `${bytes.length}`);
  check('Content-Range', (res.headers.get('content-range') || '').startsWith('bytes 100-199/'));

  // 7. Unbekannt
  res = await fetch(`${base}/nix?k=${TOKEN}`);
  check('unbekannter Pfad 404', res.status === 404, String(res.status));

  // 7b. Seite (ohne Token erreichbar, Token eingesetzt)
  res = await fetch(base + '/');
  const page = await res.text();
  check('/ liefert die Seite', res.status === 200 && (res.headers.get('content-type') || '').includes('text/html'), String(res.status));
  check('Seite trägt den Token', page.includes(TOKEN));
  check('kein Platzhalter übrig', !page.includes('__TOKEN__'));
  check('Seite nennt CleanMusic', /CleanMusic/.test(page) && page.includes('<audio'));
  res = await fetch(base + '/manifest.webmanifest');
  const manifest = await res.json();
  check('Manifest', res.status === 200 && manifest.name === 'CleanMusic Helfer' && manifest.display === 'standalone');
  res = await fetch(base + '/icon.svg');
  check('Icon', res.status === 200 && (res.headers.get('content-type') || '').includes('svg'));
  res = await fetch(`${base}/qr.svg?u=http://evil.example/`);
  check('QR nur für eigene Adresse', res.status === 400, String(res.status));

  // 8. Reine Helfer
  check('parseRange offen', JSON.stringify(parseRange('bytes=10-', 100)) === '{"start":10,"end":99}');
  check('parseRange Suffix', JSON.stringify(parseRange('bytes=-20', 100)) === '{"start":80,"end":99}');
  check('parseRange Unsinn', parseRange('bytes=500-', 100) === null);

  const fixture = {
    title: 'Fixture',
    channel: 'Kanal',
    duration: 200,
    expire_time: 1800000000,
    formats: [
      { url: 'https://x/m.webm', vcodec: 'none', acodec: 'opus', ext: 'webm', abr: 160, protocol: 'https' },
      { url: 'https://x/m.m4a', vcodec: 'none', acodec: 'mp4a', ext: 'm4a', abr: 128, protocol: 'https', http_headers: { 'user-agent': 'UA' } },
      { url: 'https://x/v.mp4', vcodec: 'h264', acodec: 'mp4a', ext: 'mp4', abr: 0, protocol: 'https' },
      { url: 'https://x/hls.m3u8', vcodec: 'none', acodec: 'mp4a', ext: 'm4a', abr: 64, protocol: 'm3u8_native' },
    ],
  };
  const stream = streamFromInfo(fixture, 'dQw4w9WgXcQ');
  check('wählt m4a vor webm', /m\.m4a$/.test(stream.url), stream.url);
  check('wirft Video und HLS raus', stream.alternates.length === 1 && /m\.webm$/.test(stream.alternates[0]), String(stream.alternates));
  check('Ablauf in Millisekunden', stream.expires === 1800000000000, String(stream.expires));
  check('Format-Text', stream.format === 'm4a · mp4a · 128 kbps', stream.format);

  helper.server.close();
  console.log(failed ? `\n${failed} Prüfungen fehlgeschlagen.` : '\nAlle Offline-Prüfungen grün.');
  return failed === 0;
}

async function live() {
  console.log('\nLive: echtes yt-dlp');
  const helper = createHelperServer({ token: TOKEN, log: (...args) => console.log('  [helfer]', ...args) });
  const port = await listen(helper.server);
  const base = `http://127.0.0.1:${port}`;

  const health = await (await fetch(base + '/health')).json();
  console.log(`  yt-dlp: ${health.version}`);
  if (!health.ok) {
    console.log('  FAIL yt-dlp nicht gefunden – Live-Teil übersprungen.');
    helper.server.close();
    return false;
  }

  let started = Date.now();
  const found = await (await fetch(`${base}/search?q=Kevin%20MacLeod&limit=2&k=${TOKEN}`)).json();
  console.log(`  Suche: ${Date.now() - started} ms, ${found.items.length} Treffer`);
  if (!found.items.length) {
    console.log('  FAIL keine Treffer (Netz/Region?).');
    helper.server.close();
    return false;
  }
  const first = found.items[0];
  console.log(`  erster Treffer: ${first.title} — ${first.artist} (${first.duration}s)`);

  started = Date.now();
  const resolved = await (await fetch(`${base}/resolve?ref=${first.refId}&k=${TOKEN}`)).json();
  console.log(`  Auflösen: ${Date.now() - started} ms, ${resolved.format || '?'}`);
  if (!resolved.url) {
    console.log(`  FAIL Auflösen fehlgeschlagen: ${resolved.message || JSON.stringify(resolved).slice(0, 200)}`);
    helper.server.close();
    return false;
  }
  console.log(`  Ziel-Host: ${new URL(resolved.url).host}`);

  started = Date.now();
  const media = await fetch(`${base}/stream/${first.refId}?k=${TOKEN}`, { headers: { range: 'bytes=0-65535' } });
  const bytes = Buffer.from(await media.arrayBuffer());
  console.log(`  Ton: ${media.status} ${media.headers.get('content-type')} ${bytes.length} Bytes in ${Date.now() - started} ms`);
  console.log(`  erste Bytes: ${bytes.subarray(0, 8).toString('hex')}`);

  const ok = media.status === 206 && bytes.length > 1000;
  if (!ok) failed += 1;
  console.log(ok ? '  Live-Teil grün: Ton kommt über den Helfer.' : '  FAIL keine Bytes über den Helfer.');
  helper.server.close();
  return ok;
}

(async () => {
  const pass = await offline();
  if (LIVE) await live();
  process.exit(pass && failed === 0 ? 0 : 1);
})().catch((error) => {
  console.error('Abbruch:', error);
  process.exit(1);
});
