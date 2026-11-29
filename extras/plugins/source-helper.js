'use strict';

/* cleanmusic-plugin {
  "apiVersion": 3,
  "name": "Quellen-Helfer (yt-dlp)",
  "version": "0.1.0",
  "description": "Lokaler HTTP-Dienst, der yt-dlp benutzt (Suche, Auflösen, Ton-Weiterleitung). Für Handy/PWA; optional auch als Quelle am Desktop.",
  "permissions": ["source", "network", "server:local", "ui:settings"]
} */

/**
 * CleanMusic Quellen-Helfer (lokal) – yt-dlp
 *
 * Nicht Teil von CleanMusic. Diese Datei liegt in `plugins/` (per .gitignore
 * nicht im Repository, nicht in den Builds) und hat zwei Aufgaben:
 *
 *   1. Sie ist ein ganz normales Quellen-Plugin: `search`, `resolve`, `match`.
 *      Damit spielt der Desktop volle Titel wie mit jedem anderen Plugin.
 *   2. Sie startet einen kleinen HTTP-Dienst, den PWA und Handy fragen können.
 *      Dort läuft die Extraktion – das Gerät bekommt nur eine Abspiel-URL
 *      bzw. den umgeleiteten Ton.
 *
 * Aufruf ohne App:
 *   node plugins/helper-server.js --port 4791 --token GEHEIM [--lan]
 *   node plugins/helper-server.js --port 4791 --print-token
 *
 * Vertrag: docs/CONTRACT-SOURCE-HELPER.md
 *
 * Regeln, die hier absichtlich gelten:
 *   - yt-dlp wird nur aufgerufen, es wird nie etwas heruntergeladen
 *     (kein `-o`, kein Mitschnitt), alles bleibt Streaming.
 *   - execFile mit Argument-Array, nie eine Shell.
 *   - Der Server hört standardmäßig nur auf 127.0.0.1 und braucht einen Token.
 *   - Er leitet nur Adressen weiter, die yt-dlp selbst geliefert hat.
 */

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const IS_WIN = process.platform === 'win32';
const BIN = IS_WIN ? 'yt-dlp.exe' : 'yt-dlp';
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const BASE_ARGS = ['--no-warnings', '--no-progress', '--no-playlist', '--socket-timeout', '20'];

// Zusatzargumente, die createHelperServer setzt (Cookies, Proxy). Steht eine
// Instanz auf einer Cloud-IP, an der YouTube „bot“ ruft, hilft eine
// cookies.txt aus einem Browser.
let extraArgs = [];
// Player-Client (z. B. `tv`, `web_safari`, `ios`). Manche Clients kommen ohne
// Anmeldung durch, andere nicht – deshalb pro Instanz einstellbar und in der
// Diagnose durchprobierbar.
let clientArgs = [];

function setYoutubeClient(name) {
  const value = String(name || '').trim();
  clientArgs = /^[a-z0-9_.,-]{2,60}$/i.test(value) ? ['--extractor-args', `youtube:player_client=${value}`] : [];
  return clientArgs.length > 0;
}

function ytdlpBase() {
  return [...BASE_ARGS, ...extraArgs, ...clientArgs];
}

// Direkte HTTPS-Audio-URLs. HLS/DASH-Manifeste können nicht in <audio>.
// Die Kette wird bewusst breiter: manche Player-Clients (tv, web_safari, mweb)
// liefern andere Codecs/Container als der Web-Client.
const AUDIO_FORMAT = [
  'bestaudio[ext=m4a][protocol^=https]',
  'bestaudio[protocol^=https]',
  'bestaudio[acodec!=none][protocol^=https]',
  'best[protocol^=https][acodec!=none]',
  'bestaudio/best',
].join('/');

const RESOLVE_TTL = 5 * 60 * 1000;

// ---------------------------------------------------------------------------
// yt-dlp

let learnedRuntime = false; // neuere yt-dlp brauchen für nsig eine JS-Laufzeit

function findBinary(configured) {
  const candidates = [];
  if (configured) candidates.push(configured);
  // PATH
  candidates.push(BIN);
  if (IS_WIN) {
    candidates.push(path.join(os.homedir(), 'scoop', 'shims', BIN));
    candidates.push(path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', BIN));
  }
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate === BIN) return candidate; // PATH-Auflösung durch execFile
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* weiter */
    }
  }
  return BIN;
}

function exec(bin, args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const message = String(stderr || error.message || '').trim();
        reject(new Error(message.split('\n').slice(-3).join(' ').trim() || error.message));
        return;
      }
      resolve(String(stdout));
    });
  });
}

/** Ruft yt-dlp auf; lernt einmal, ob `--js-runtimes node` nötig ist. */
async function ytdlp(bin, args, timeout) {
  const withRuntime = async (useRuntime) =>
    exec(bin, useRuntime ? ['--js-runtimes', 'node', ...args] : args, timeout);
  if (learnedRuntime) return withRuntime(true);
  try {
    return await withRuntime(false);
  } catch (error) {
    const text = String(error.message || '').toLowerCase();
    if (!/nsig|javascript runtime|signature|solver/.test(text)) throw error;
    learnedRuntime = true;
    return withRuntime(true);
  }
}

function artworkOf(entry) {
  const list = entry.thumbnails || [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const url = list[i] && list[i].url;
    if (url && /^https:\/\//.test(url)) return url;
  }
  if (entry.id && ID_RE.test(entry.id)) return `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`;
  return '';
}

async function searchItems(bin, query, limit = 10) {
  const count = Math.max(1, Math.min(25, Number(limit) || 10));
  const out = await ytdlp(bin, [...ytdlpBase(), `ytsearch${count}:${query}`, '-J', '--flat-playlist']);
  const json = JSON.parse(out);
  return (json.entries || []).filter(Boolean).map((entry) => ({
    refId: entry.id,
    title: entry.title || '',
    artist: entry.channel || entry.uploader || entry.artist || '',
    duration: Math.round(Number(entry.duration) || 0),
    artwork: artworkOf(entry),
    link: /^https?:/.test(entry.url || '') ? entry.url : `https://www.youtube.com/watch?v=${entry.id}`,
  }));
}

function audioFormats(json) {
  const list = (json.formats || []).filter(
    (format) =>
      format &&
      format.url &&
      /^https:\/\//.test(format.url) &&
      format.vcodec === 'none' &&
      format.acodec !== 'none' &&
      !String(format.protocol || '').startsWith('m3u8') &&
      !String(format.protocol || '').startsWith('http_dash')
  );
  const score = (format) => (format.ext === 'm4a' ? 1000 : 0) + (Number(format.abr) || 0);
  return list.sort((a, b) => score(b) - score(a));
}

/** Aus dem yt-dlp-JSON den Stream bauen, den CleanMusic/PWA versteht. */
function streamFromInfo(info, refId) {
  const formats = audioFormats(info);
  const first = formats[0];
  if (!first) throw new Error('Keine abspielbare Audio-URL in der Antwort.');
  const expires = info.expire_time ? Number(info.expire_time) * 1000 : 0;
  return {
    refId,
    url: first.url,
    duration: Math.round(Number(info.duration) || 0),
    title: info.title || '',
    artist: info.channel || info.uploader || info.artist || '',
    artwork: artworkOf(info),
    headers: normalizeHeaders(first.http_headers || info.http_headers),
    alternates: formats.slice(1, 4).map((format) => format.url),
    expires,
    format: `${first.ext || '?'} · ${first.acodec || '?'} · ${Math.round(Number(first.abr) || 0)} kbps`,
    link: /^https?:/.test(info.webpage_url || '') ? info.webpage_url : `https://www.youtube.com/watch?v=${refId}`,
  };
}

function normalizeHeaders(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!key || key.length > 64 || /[\r\n]/.test(key)) continue;
    if (typeof value !== 'string' || value.length > 2048 || /[\r\n]/.test(value)) continue;
    out[key] = value;
  }
  return out;
}

const BOT_PATTERN = /sign in to confirm|not a bot|bot check|confirm you.re not a bot/i;

/**
 * Holt die Audio-URL zu einer Video-ID.
 *
 * Die Bot-Prüfung von YouTube flackert: dieselbe IP wird mal abgewiesen und
 * Sekunden später durchgelassen. Deshalb wird hier mehrfach probiert:
 *   1. wie eingestellt
 *   2. nach kurzer Pause nochmal (fängt das Flackern)
 *   3. ohne Web-Client (`default,-web`), wenn nichts fest eingestellt ist
 */
// Was zuletzt funktioniert hat (z. B. token-freie Formate). Dann fängt der
// nächste Titel sofort damit an, statt erst in die Sperre zu laufen.
let learnedArgs = null;

async function resolveStream(bin, refId) {
  if (!ID_RE.test(String(refId || ''))) throw new Error('Ungültige Referenz.');
  const url = `https://www.youtube.com/watch?v=${refId}`;
  const configured = clientArgs;
  const configuredArgs = extraArgs;

  const withArgs = async (list, client) => {
    extraArgs = [...configuredArgs, ...list];
    if (client) setYoutubeClient(client);
    try {
      const out = await ytdlp(bin, [...ytdlpBase(), '-f', AUDIO_FORMAT, '-J', url]);
      return streamFromInfo(JSON.parse(out), refId);
    } finally {
      extraArgs = configuredArgs;
      clientArgs = configured;
    }
  };

  const MISSING_POT = ['--extractor-args', 'youtube:formats=missing_pot'];
  // Reihenfolge: bekannt-gut → Standard → token-frei → token-frei ohne Web-Client
  const plan = [];
  const push = (args, client) => {
    const key = JSON.stringify([args, client || '']);
    if (!plan.some((step) => step.key === key)) plan.push({ args, client, key });
  };
  if (learnedArgs) push(learnedArgs.args, learnedArgs.client);
  push([], null);
  push(MISSING_POT, null);
  push(MISSING_POT, configured.length ? null : 'default,-web');

  let lastError = null;
  for (let index = 0; index < plan.length; index += 1) {
    const step = plan[index];
    try {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, index === 1 ? 900 : 400));
      const stream = await withArgs(step.args, step.client);
      learnedArgs = step.args.length || step.client ? { args: step.args, client: step.client } : null;
      return stream;
    } catch (error) {
      lastError = error;
      const text = String((error && error.message) || error);
      // Nur bei der Bot-Prüfung weiterversuchen – andere Fehler sind echt.
      if (!BOT_PATTERN.test(text)) throw error;
    }
  }
  throw lastError || new Error('Nicht abspielbar.');
}

/** Holt die ersten 64 KB einer Stream-URL – so wie es /stream später tut. */
function probeMedia(stream, hop = 0) {
  return new Promise((resolve) => {
    let target;
    try {
      target = new URL(stream.url);
    } catch {
      resolve({ ok: false, error: 'Ungültige Stream-URL.' });
      return;
    }
    const client = target.protocol === 'http:' ? http : https;
    const headers = { ...(stream.headers || {}), range: 'bytes=0-65535' };
    const req = client.get(target, { headers }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hop < 3) {
        res.resume();
        resolve(probeMedia({ ...stream, url: new URL(res.headers.location, target).toString() }, hop + 1));
        return;
      }
      let bytes = 0;
      res.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > 200000) res.destroy();
      });
      const done = () =>
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300 && bytes > 1000,
          status: res.statusCode,
          bytes,
          type: res.headers['content-type'] || '',
        });
      res.on('end', done);
      res.on('close', done);
      res.on('error', (error) => resolve({ ok: false, status: res.statusCode, bytes, error: String(error.message || error) }));
    });
    req.on('error', (error) => resolve({ ok: false, error: String(error.message || error) }));
    req.setTimeout(20000, () => {
      req.destroy();
      resolve({ ok: false, error: 'Zeitüberschreitung beim Ton.' });
    });
  });
}

// ---------------------------------------------------------------------------
// HTTP-Dienst

function parseRange(header, size) {
  const text = String(header || '').trim();
  const match = /^bytes=(\d*)-(\d*)$/.exec(text);
  if (!match) return null;
  const startText = match[1];
  const endText = match[2];
  if (!startText && !endText) return null;
  let start;
  let end;
  if (!startText) {
    const length = Number(endText);
    if (!Number.isFinite(length) || length <= 0) return null;
    start = Math.max(0, size - length);
    end = size - 1;
  } else {
    start = Number(startText);
    end = endText ? Number(endText) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  end = Math.min(end, size - 1);
  if (start > end || start >= size) return null;
  return { start, end };
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (!left.length || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, HEAD, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'range, x-cm-token, content-type',
    'access-control-expose-headers': 'content-length, content-range, accept-ranges',
    'access-control-max-age': '86400',
  };
}

function createHelperServer(options = {}) {
  const bin = findBinary(options.binPath);
  const token = String(options.token || '');
  // Passwort-Modus: für einen Helfer, den mehrere Leute nutzen. Dann steht der
  // Token NICHT in /helper.json, sondern muss bekannt sein.
  const passwordMode = Boolean(options.passwordMode);
  let cookieFile = String(options.cookieFile || '');
  const proxyUrl = String(options.proxyUrl || '');
  // PO-Token-Geber (bgutil-ytdlp-pot-provider): löst die Bot-Prüfung ohne
  // Konto und ohne Cookies, wenn yt-dlp das Plugin installiert hat.
  const potProvider = String(options.potProvider || '');
  // Für alle yt-dlp-Aufrufe dieser Instanz.
  // Zusatzargumente für den Extraktor (CM_YT_ARGS), z. B.
  // "youtube:formats=missing_pot" – Formate, die ohne PO-Token auskommen.
  const ytArgsRaw = String(options.ytArgs || '');

  const applyExtraArgs = () => {
    extraArgs = [
      ...(cookieFile ? ['--cookies', cookieFile] : []),
      ...(proxyUrl ? ['--proxy', proxyUrl] : []),
      ...(potProvider
        ? ['--extractor-args', `youtubepot-bgutilhttp:base_url=${potProvider}`]
        : []),
      ...(ytArgsRaw ? ['--extractor-args', ytArgsRaw] : []),
    ];
  };
  applyExtraArgs();
  if (options.ytClient) setYoutubeClient(options.ytClient);
  const log = typeof options.log === 'function' ? options.log : () => {};
  const cache = new Map(); // refId -> { at, stream }

  const getStream = async (refId) => {
    const hit = cache.get(refId);
    if (hit && Date.now() - hit.at < RESOLVE_TTL) return hit.stream;
    const stream = await (options.resolveStream || ((id) => resolveStream(bin, id)))(refId);
    cache.set(refId, { at: Date.now(), stream });
    return stream;
  };

  const authed = (req, url) =>
    !token || safeEqual(req.headers['x-cm-token'], token) || safeEqual(url.searchParams.get('k'), token);

  const json = (res, status, body) => {
    const text = JSON.stringify(body);
    res.writeHead(status, {
      ...corsHeaders(),
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(text),
    });
    res.end(text);
  };

  const proxy = (stream, req, res, refId, hop = 0, refreshed = false) => {
    const target = new URL(stream.url);
    const local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(target.hostname);
    if (target.protocol !== 'https:' && !(target.protocol === 'http:' && local)) {
      json(res, 502, { error: 'ziel', message: 'Nur HTTPS (oder HTTP auf diesem Rechner).' });
      return;
    }
    const headers = { ...(stream.headers || {}) };
    if (req.headers.range) headers.range = req.headers.range;
    const client = target.protocol === 'http:' ? http : https;
    const upstream = client.get(target, { headers }, (up) => {
      // googlevideo leitet selten auf einen anderen Cache-Server um.
      if ([301, 302, 303, 307, 308].includes(up.statusCode) && up.headers.location && hop < 3) {
        up.resume();
        log(`stream ${refId}: ${up.statusCode} -> ${new URL(up.headers.location, target).host}`);
        proxy({ ...stream, url: new URL(up.headers.location, target).toString() }, req, res, refId, hop + 1);
        return;
      }
      log(`stream ${refId}: ${up.statusCode} (${Math.round((stream.duration || 0) / 60)} min)`);
      // Abgelaufene oder gedrosselte URL: einmal frisch auflösen.
      if ([403, 410, 429].includes(up.statusCode) && !refreshed) {
        up.resume();
        cache.delete(refId);
        log(`stream ${refId}: neu auflösen nach ${up.statusCode}`);
        Promise.resolve()
          .then(() => getStream(refId))
          .then((fresh) => proxy(fresh, req, res, refId, hop, true))
          .catch(() => {
            if (!res.headersSent) json(res, 502, { error: 'quelle', message: 'Quelle antwortet nicht.' });
          });
        return;
      }
      const status = [200, 206, 416].includes(up.statusCode) ? up.statusCode : 502;
      const out = {
        ...corsHeaders(),
        'content-type': up.headers['content-type'] || 'audio/mp4',
        'accept-ranges': 'bytes',
        'cache-control': 'no-store',
      };
      if (up.headers['content-length']) out['content-length'] = up.headers['content-length'];
      if (up.headers['content-range']) out['content-range'] = up.headers['content-range'];
      res.writeHead(status, out);
      up.pipe(res);
      up.on('error', () => res.destroy());
    });
    upstream.on('error', () => {
      if (!res.headersSent) json(res, 502, { error: 'upstream', message: 'Quelle nicht erreichbar.' });
      else res.destroy();
    });
    res.on('close', () => upstream.destroy());
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // /health/ wie /health behandeln (Tippfehler-Falle), aber /app/ bleibt.
    if (url.pathname.length > 1 && url.pathname.endsWith('/') && !url.pathname.startsWith('/app')) {
      url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders());
      res.end();
      return;
    }
    // Hochladen (Cookies) ist der einzige schreibende Aufruf.
    const isUpload = url.pathname === '/cookies' && (req.method === 'POST' || req.method === 'DELETE');
    if (!isUpload && req.method !== 'GET' && req.method !== 'HEAD') {
      json(res, 405, { error: 'methode', message: 'Nur GET/HEAD.' });
      return;
    }

    try {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const html = readPage().replace(/__TOKEN__/g, token);
        res.writeHead(200, {
          ...corsHeaders(),
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(html),
        });
        res.end(req.method === 'HEAD' ? undefined : html);
        return;
      }

      // Meldet sich die Web-App (site/app) ihre Quelle? Dann spielt sie auch
      // volle Titel. Mit --password steht der Token hier NICHT drin: dann muss
      // ihn jeder selbst kennen (für einen Server, den mehrere nutzen).
      if (url.pathname === '/helper.json') {
        let version = '';
        try {
          version = (await exec(bin, ['--version'], 15000)).trim();
        } catch {
          version = '';
        }
        const body = { helper: true, source: 'yt-dlp', version, ok: Boolean(version) };
        if (passwordMode) body.auth = 'password';
        else body.token = token;
        json(res, 200, body);
        return;
      }

      // Die gebaute Web-App unter /app/ ausliefern (falls vorhanden).
      if (url.pathname === '/app' || url.pathname.startsWith('/app/')) {
        serveApp(res, url.pathname);
        return;
      }

      if (url.pathname === '/manifest.webmanifest') {
        const manifest = JSON.stringify({
          name: 'CleanMusic Helfer',
          short_name: 'CleanMusic',
          start_url: '/',
          display: 'standalone',
          background_color: '#080a0e',
          theme_color: '#080a0e',
          icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
        });
        res.writeHead(200, {
          ...corsHeaders(),
          'content-type': 'application/manifest+json; charset=utf-8',
          'content-length': Buffer.byteLength(manifest),
        });
        res.end(manifest);
        return;
      }

      if (url.pathname === '/icon.svg') {
        const icon = ICON_SVG;
        res.writeHead(200, {
          ...corsHeaders(),
          'content-type': 'image/svg+xml',
          'cache-control': 'public, max-age=86400',
          'content-length': Buffer.byteLength(icon),
        });
        res.end(icon);
        return;
      }

      if (url.pathname === '/qr.svg') {
        // Nur für diese Adresse – kein offener QR-Generator fürs ganze Netz.
        const wanted = url.searchParams.get('u') || '';
        let same = false;
        try {
          const target = new URL(wanted);
          same = target.host === (req.headers.host || '') && /^https?:$/.test(target.protocol);
        } catch {
          same = false;
        }
        if (!same) {
          json(res, 400, { error: 'url', message: 'Nur die eigene Adresse.' });
          return;
        }
        let svg = '';
        try {
          // qrcode liegt im CleanMusic-Projekt; fehlt es, zeigt die Seite nur die Adresse.
          svg = await require('qrcode').toString(wanted, { type: 'svg', margin: 1, width: 260, color: { dark: '#080a0e', light: '#ffffff' } });
        } catch {
          svg = '';
        }
        if (!svg) {
          json(res, 501, { error: 'qrcode', message: 'qrcode nicht verfügbar.' });
          return;
        }
        res.writeHead(200, { ...corsHeaders(), 'content-type': 'image/svg+xml', 'content-length': Buffer.byteLength(svg) });
        res.end(svg);
        return;
      }

      if (url.pathname === '/health') {
        let version = '';
        try {
          version = (await exec(bin, ['--version'], 15000)).trim();
        } catch {
          version = '';
        }
        json(res, 200, {
          ok: Boolean(version),
          source: 'yt-dlp',
          version: version || 'nicht gefunden',
          bin,
          port: server.address() ? server.address().port : 0,
          resolved: cache.size,
        });
        return;
      }

      // Selbsttest: zeigt, was yt-dlp hier wirklich tut (Bot-Sperre, Cookies …).
      // Ohne gültigen Token kommt ein Formular (kein Passwort in der Adresszeile).
      if (url.pathname === '/diag') {
        if (!authed(req, url)) {
          const html = DIAG_PAGE;
          res.writeHead(200, {
            ...corsHeaders(),
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-length': Buffer.byteLength(html),
          });
          res.end(req.method === 'HEAD' ? undefined : html);
          return;
        }
        const report = {
          helper: 'ok',
          source: 'yt-dlp',
          version: '',
          cookies: Boolean(cookieFile),
          proxy: Boolean(proxyUrl),
          pot: Boolean(potProvider),
        };
        try {
          report.version = (await exec(bin, ['--version'], 15000)).trim();
        } catch (error) {
          report.version = '';
          report.versionError = String(error.message || error).slice(0, 300);
        }
        const started = Date.now();
        try {
          const items = await searchItems(bin, 'daft punk', 1);
          report.search = { ok: true, ms: Date.now() - started, hits: items.length, title: items[0] ? items[0].title : '' };
        } catch (error) {
          report.search = { ok: false, ms: Date.now() - started, error: String(error.message || error).slice(0, 600) };
        }
        if (url.searchParams.get('resolve') === '1' && report.search.ok) {
          const wanted = String(url.searchParams.get('client') || '').trim();
          const previous = clientArgs;
          if (wanted) {
            setYoutubeClient(wanted);
            cache.clear(); // sonst liefert die 5-Minuten-Ablage das alte Ergebnis
          }
          report.client = wanted || (clientArgs.length ? 'custom' : 'default');
          const ref = String(url.searchParams.get('ref') || '5NV6Rdv1a3I');
          // Optional: nur Formate ohne PO-Token verlangen (kostenloser Versuch).
          const nopot = url.searchParams.get('nopot') === '1';
          const savedExtra = extraArgs;
          if (nopot) {
            extraArgs = [...extraArgs, '--extractor-args', 'youtube:formats=missing_pot'];
            cache.clear();
            report.nopot = true;
          }
          try {
            const stream = await getStream(ref);
            report.resolve = { ok: true, host: new URL(stream.url).host, duration: stream.duration };
            // Wichtig: die eigentlichen Bytes müssen AUCH durchkommen. Eine
            // gültige URL heißt noch nicht, dass die IP sie laden darf.
            report.media = await probeMedia(stream);
          } catch (error) {
            report.resolve = { ok: false, error: String(error.message || error).slice(0, 900) };
          } finally {
            if (wanted) clientArgs = previous;
            if (nopot) extraArgs = savedExtra;
          }
        }
        json(res, 200, report);
        return;
      }

      if (!authed(req, url)) {
        json(res, 401, { error: 'token', message: 'X-CM-Token oder ?k= fehlt.' });
        return;
      }

      // Cookies hochladen (cookies.txt, Netscape-Format) – bequemer als eine
      // Base64-Variable. Liegt neben dem Helfer, wird bei jedem Aufruf benutzt.
      if (url.pathname === '/cookies' && (req.method === 'POST' || req.method === 'DELETE')) {
        if (req.method === 'DELETE') {
          try {
            if (cookieFile) fs.unlinkSync(cookieFile);
          } catch {
            /* war schon weg */
          }
          cookieFile = '';
          applyExtraArgs();
          json(res, 200, { ok: true, cookies: 0 });
          return;
        }
        let body = '';
        let tooLarge = false;
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2 * 1024 * 1024) {
            tooLarge = true;
            break;
          }
        }
        if (tooLarge) {
          json(res, 413, { error: 'gross', message: 'Datei ist größer als 2 MB.' });
          return;
        }
        const text = body.trim();
        const looksLikeCookies = /youtube\.com|google\.com/i.test(text) && /\t/.test(text);
        if (!looksLikeCookies) {
          json(res, 400, { error: 'format', message: 'Das sieht nicht wie eine cookies.txt aus (Netscape-Format mit Tabs).' });
          return;
        }
        const target = cookieFile || path.join(os.tmpdir(), 'cleanmusic-cookies.txt');
        try {
          fs.writeFileSync(target, text + '\n', { mode: 0o600 });
        } catch (error) {
          json(res, 500, { error: 'schreiben', message: `Konnte nicht speichern: ${error.message}` });
          return;
        }
        cookieFile = target;
        applyExtraArgs();
        const count = text.split('\n').filter((line) => line && !line.startsWith('#')).length;
        log(`Cookies gespeichert (${count} Zeilen) in ${target}`);
        json(res, 200, { ok: true, cookies: count, file: target });
        return;
      }

      // Nur zum Prüfen des Passworts im Verbindungs-Dialog der App.
      if (url.pathname === '/auth') {
        json(res, 200, { ok: true });
        return;
      }


      if (url.pathname === '/search') {
        const query = String(url.searchParams.get('q') || '').trim();
        if (!query) {
          json(res, 400, { error: 'q', message: 'q fehlt.' });
          return;
        }
        const items = await (options.searchItems || ((text, limit) => searchItems(bin, text, limit || 10)))(
          query,
          Number(url.searchParams.get('limit')) || 10
        );
        json(res, 200, { items });
        return;
      }

      if (url.pathname === '/resolve') {
        const refId = String(url.searchParams.get('ref') || '').trim();
        if (!ID_RE.test(refId)) {
          json(res, 400, { error: 'ref', message: 'ref muss eine Video-ID sein.' });
          return;
        }
        const stream = await getStream(refId);
        const base = `${url.protocol}//${req.headers.host || 'localhost:4791'}`;
        json(res, 200, {
          ...stream,
          stream: `${base}/stream/${refId}?k=${encodeURIComponent(token)}`,
        });
        return;
      }

      const match = /^\/stream\/([A-Za-z0-9_-]{11})$/.exec(url.pathname);
      if (match) {
        const stream = await getStream(match[1]);
        proxy(stream, req, res, match[1]);
        return;
      }

      json(res, 404, { error: 'unbekannt', message: 'Unbekannter Pfad.' });
    } catch (error) {
      if (!res.headersSent) json(res, 500, { error: 'fehler', message: error.message || String(error) });
      else res.destroy();
      log('Fehler:', error.message || error);
    }
  });

  return { server, getStream, cache, token, bin };
}

// ---------------------------------------------------------------------------
// Seite, Manifest, Icon

const APP_FILE = path.join(__dirname, 'source-helper.html');
const WEBAPP_ROOT = [path.join(__dirname, '..', 'site', 'app'), path.join(__dirname, '..', '..', 'site', 'app')];
const webAppDir = () => WEBAPP_ROOT.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || WEBAPP_ROOT[0];
const MIME = {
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

/** Die gebaute Web-App (site/app, `npm run build:web`) ausliefern. */
function serveApp(res, pathname) {
  let rel = pathname.replace(/^\/app\/?/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const base = webAppDir();
  const file = path.resolve(base, rel);
  if (!file.startsWith(base)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('verboten');
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      const hint = fs.existsSync(webAppDir())
        ? 'Datei nicht gefunden.'
        : 'Web-App nicht gebaut – im CleanMusic-Ordner einmal `npm run build:web` ausführen.';
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end(hint);
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  });
}

let pageCache = { at: 0, html: '' };

function readPage() {
  try {
    const stat = fs.statSync(APP_FILE);
    if (pageCache.html && pageCache.at === stat.mtimeMs) return pageCache.html;
    const html = fs.readFileSync(APP_FILE, 'utf8');
    pageCache = { at: stat.mtimeMs, html };
    return html;
  } catch {
    return '<!doctype html><meta charset="utf-8"><p style="font:16px system-ui;padding:24px">' +
      'helper-app.html fehlt neben helper-server.js.</p>';
  }
}

/** Formular-Seite für /diag: Passwort eintippen, kein Token in der Adresszeile. */
const DIAG_PAGE = `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CleanMusic Helfer · Diagnose</title>
<style>
:root{color-scheme:dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;
  background:#080a0e;color:#e8ecf3;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.card{width:min(480px,100%);background:#11161f;border:1px solid #232c3a;border-radius:16px;padding:20px}
h1{margin:0 0 4px;font-size:17px}
p{margin:0 0 14px;color:#8d99ac;font-size:13px}
input{width:100%;box-sizing:border-box;padding:11px 13px;border-radius:10px;border:1px solid #232c3a;
  background:#161c27;color:#e8ecf3;font:inherit;margin-bottom:10px}
button{width:100%;padding:11px;border:0;border-radius:10px;background:#5b8cff;color:#06121a;font-weight:700;cursor:pointer}
button[disabled]{opacity:.6;cursor:default}
pre{white-space:pre-wrap;word-break:break-word;background:#0b0e14;border:1px solid #232c3a;border-radius:10px;
  padding:12px;font-size:12.5px;max-height:50vh;overflow:auto;margin:14px 0 0}
.bad{color:#ff9aa5}
.clients{margin-top:14px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;color:#8d99ac}
.clients span{width:100%;margin-bottom:2px}
.clients button{width:auto;padding:6px 10px;border-radius:999px;background:#161c27;color:#e8ecf3;
  border:1px solid #232c3a;font-size:12px;font-weight:500}
.clients button:hover{border-color:#5b8cff}
.clients .all{background:#1f2a3c;border-color:#3a4a63;font-weight:600}
.cookies{margin-top:14px;padding-top:12px;border-top:1px solid #232c3a;font-size:12px;color:#8d99ac}
.cookies span{display:block;margin-bottom:8px;line-height:1.5}
.cookies b{color:#e8ecf3}
.cookies input[type=file]{width:100%;margin-bottom:8px;font-size:12px;color:#8d99ac}
.cookies button{width:auto;padding:8px 12px;border-radius:10px;background:#161c27;border:1px solid #3a4a63;
  color:#e8ecf3;font-size:12.5px;font-weight:600}
.cookies small{display:block;margin-top:8px;color:#8d99ac}
.cookies small.bad{color:#ff9aa5}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;white-space:pre-wrap}
</style></head><body>
<div class="card">
  <h1>CleanMusic · Helfer-Diagnose</h1>
  <p>Passwort eingeben (CM_PASSWORD). Es bleibt hier und steht nicht in der Adresse.</p>
  <input id="pw" type="password" placeholder="Passwort" autocomplete="current-password">
  <button id="go">Prüfen</button>
  <div class="clients" id="clients">
    <span>YouTube-Client testen:</span>
    <button type="button" data-c="">Standard</button>
    <button type="button" data-c="tv">tv</button>
    <button type="button" data-c="web_safari">web_safari</button>
    <button type="button" data-c="mweb">mweb</button>
    <button type="button" data-c="android_vr">android_vr</button>
    <button type="button" data-c="web_embedded">web_embedded</button>
    <button type="button" data-c="default,-web">default,-web</button>
    <button type="button" id="all" class="all">Alle testen</button>
    <button type="button" id="nopot" class="all">Ohne PO-Token testen</button>
  </div>
  <div class="cookies">
    <span>„Sign in to confirm you're not a bot"? Dann eine <b>cookies.txt</b> hochladen
      (Browser-Erweiterung „Get cookies.txt LOCALLY", Wegwerf-Konto).</span>
    <input id="ck" type="file" accept=".txt,text/plain">
    <button type="button" id="ckgo">Cookies speichern</button>
    <small id="ckinfo"></small>
  </div>
  <pre id="out" hidden></pre>
</div>
<script>
var pw=document.getElementById('pw'),go=document.getElementById('go'),out=document.getElementById('out');
function run(client,nopot){
  go.disabled=true; out.hidden=false; out.className=''; out.textContent='prüfe'+(client?' mit Client '+client:'')+(nopot?' ohne PO-Token':'')+' …';
  var q='/diag?resolve=1'+(client?'&client='+encodeURIComponent(client):'')+(nopot?'&nopot=1':'');
  fetch(q,{headers:{'X-CM-Token':pw.value},cache:'no-store'})
    .then(function(r){return r.text().then(function(t){return {s:r.status,t:t};});})
    .then(function(res){
      if(res.s===401){out.className='bad';out.textContent='Passwort falsch.';return;}
      try{out.textContent=JSON.stringify(JSON.parse(res.t),null,2);}catch(e){out.textContent=res.t;}
    })
    .catch(function(e){out.className='bad';out.textContent='Nicht erreichbar: '+e.message;})
    .then(function(){go.disabled=false;});
}
go.addEventListener('click',function(){run('');});
document.getElementById('clients').addEventListener('click',function(e){
  var b=e.target.closest('button[data-c]');
  if(b) run(b.dataset.c);
});

var LIST=['','tv','web_safari','mweb','android_vr','web_embedded','default,-web'];
var lines=[];
function paint(){out.textContent=lines.join('\\n');}
function testAll(){
  go.disabled=true; out.hidden=false; out.className='mono';
  lines=['teste alle Clients … (kann 1 Minute dauern)',''];
  paint();
  var i=0;
  function next(){
    if(i>=LIST.length){lines.push('');lines.push('fertig - der Client mit ok gehoert in CM_YT_CLIENT.');paint();go.disabled=false;return;}
    var c=LIST[i++], label=c||'default (Standard)';
    lines.push(label+' …'); paint();
    var row=lines.length-1;
    fetch('/diag?resolve=1'+(c?'&client='+encodeURIComponent(c):''),{headers:{'X-CM-Token':pw.value},cache:'no-store'})
      .then(function(r){return r.json();})
      .then(function(d){
        var res=d.resolve||{};
        lines[row]=label+'  '+(res.ok?'OK   '+(res.host||''):'X    '+String(res.error||'').split('\\n')[0].slice(0,100));
      })
      .catch(function(e){lines[row]=label+'  X    '+e.message;})
      .then(function(){paint();next();});
  }
  next();
}
document.getElementById('all').addEventListener('click',testAll);
document.getElementById('nopot').addEventListener('click',function(){ run('',true); });
var ckgo=document.getElementById('ckgo'), ckinfo=document.getElementById('ckinfo');
ckgo.addEventListener('click',function(){
  var file=document.getElementById('ck').files[0];
  function say(text,bad){ ckinfo.textContent=text; ckinfo.className=bad?'bad':''; }
  if(!file){ say('Bitte zuerst eine cookies.txt auswaehlen.',true); return; }
  var reader=new FileReader();
  reader.onload=function(){
    say('lade hoch …');
    fetch('/cookies',{method:'POST',headers:{'X-CM-Token':pw.value,'content-type':'text/plain'},body:String(reader.result)})
      .then(function(r){return r.json().then(function(d){return {s:r.status,d:d};});})
      .then(function(x){
        if(x.s===200) say('Gespeichert: '+x.d.cookies+' Cookies. Jetzt „Pruefen" klicken.');
        else say('Fehler: '+(x.d.message||x.s),true);
      })
      .catch(function(e){ say('Nicht erreichbar: '+e.message,true); });
  };
  reader.onerror=function(){ say('Datei konnte nicht gelesen werden.',true); };
  reader.readAsText(file);
});
pw.addEventListener('keydown',function(e){if(e.key==='Enter')run('');});
pw.focus();
</script>
</body></html>`;

const ICON_SVG = [  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">',
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
  '<stop offset="0" stop-color="#5b8cff"/><stop offset="1" stop-color="#35e0c0"/>',
  '</linearGradient></defs>',
  '<rect width="512" height="512" rx="112" fill="#080a0e"/>',
  '<rect x="48" y="48" width="416" height="416" rx="88" fill="url(#g)"/>',
  '<path d="M330 108v190a64 64 0 1 1-40-59V170l-146 32v156a64 64 0 1 1-40-59V188c0-18 12-33 30-37l166-37c16-3 30 9 30 24z" fill="#06121a"/>',
  '</svg>',
].join('');

// ---------------------------------------------------------------------------
// Standalone-Start

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : null;
}

function localIPv4() {
  const found = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      found.push(net.address);
    }
  }
  // Richtige Heimnetze zuerst (VPN-/VM-Adapter wie 26.x erst danach).
  const rank = (ip) => {
    if (/^192\.168\./.test(ip)) return 0;
    if (/^10\./.test(ip)) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
    if (/^169\.254\./.test(ip)) return 9;
    return 5;
  };
  found.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return found[0] || '';
}

// ---------------------------------------------------------------------------
// Token dauerhaft merken (für Dauerbetrieb: Pi, NAS, Server)

const TOKEN_FILE = path.join(os.homedir(), '.cleanmusic-helper.json');

function readStoredToken() {
  try {
    const raw = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
    if (raw && typeof raw.token === 'string' && raw.token.length >= 16) return raw.token;
  } catch {
    /* noch keiner gespeichert */
  }
  return '';
}

function saveStoredToken(value) {
  try {
    fs.writeFileSync(TOKEN_FILE, JSON.stringify({ token: value, at: Date.now() }, null, 2), { mode: 0o600 });
  } catch {
    /* schreibgeschützt – dann eben nur diese Sitzung */
  }
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const env = process.env;
  // Container/Cloud (Railway, Render, Fly …) setzen PORT und wollen 0.0.0.0.
  const port = Number(argValue(argv, '--port') || env.CM_PORT || env.PORT) || 4791;
  // --password: fester Zugang für mehrere Leute (Server im Netz). Der Wert
  // steht dann NICHT in /helper.json – jeder muss ihn kennen.
  const password = argValue(argv, '--password') || env.CM_PASSWORD || '';
  const passwordMode = Boolean(password);
  let token = password || argValue(argv, '--token') || env.CM_TOKEN || '';
  // Ohne eigenen Token den letzten nehmen: sonst wäre nach jedem Neustart des
  // Dauerbetreibers die Verbindung am Handy wieder weg. In Containern ist das
  // Dateisystem flüchtig, deshalb dort besser CM_PASSWORD/CM_TOKEN setzen.
  if (!token) token = readStoredToken();
  if (!token || argv.includes('--print-token')) {
    token = crypto.randomBytes(16).toString('hex');
  }
  if (!passwordMode) saveStoredToken(token);
  const host =
    argv.includes('--lan') || env.CM_HOST === '0.0.0.0' || env.PORT ? '0.0.0.0' : '127.0.0.1';
  const publicUrl = (argValue(argv, '--public') || env.CM_PUBLIC_URL || '').replace(/\/+$/, '');
  const binPath = argValue(argv, '--bin') || '';
  // Cloud-IPs: YouTube ruft „bot“ – eine cookies.txt aus dem Browser hilft.
  // Als Variable geht auch CM_COOKIES_B64 (Base64 der Datei), praktisch für
  // Railway ohne Volume.
  let cookieFile = argValue(argv, '--cookies') || env.CM_COOKIES || '';
  if (!cookieFile && env.CM_COOKIES_B64) {
    try {
      const target = path.join(os.tmpdir(), 'cleanmusic-cookies.txt');
      fs.writeFileSync(target, Buffer.from(env.CM_COOKIES_B64, 'base64').toString('utf8'), { mode: 0o600 });
      cookieFile = target;
    } catch {
      /* dann eben ohne */
    }
  }
  const proxyUrl = argValue(argv, '--proxy') || env.CM_PROXY || '';
  // PO-Token-Geber (ohne Konto, ohne Cookies): CM_POT_PROVIDER=http://127.0.0.1:4416
  const potProvider = argValue(argv, '--pot-provider') || env.CM_POT_PROVIDER || '';
  // Freie Extraktor-Argumente, z. B. CM_YT_ARGS="youtube:formats=missing_pot"
  const ytArgs = argValue(argv, '--yt-args') || env.CM_YT_ARGS || '';
  // Player-Client für YouTube (tv, web_safari, ios …) – hilft, wenn Cloud-IPs
  // „Sign in to confirm you're not a bot“ bekommen.
  const ytClient = argValue(argv, '--yt-client') || env.CM_YT_CLIENT || '';
  const helper = createHelperServer({ port, token, passwordMode, cookieFile, proxyUrl, potProvider, ytArgs, ytClient, binPath, log: (...args) => console.log(...args) });

  helper.server.listen(port, host, () => {
    const lan = localIPv4();
    const local = `http://127.0.0.1:${port}`;
    const inviteBase = publicUrl || local;
    console.log('');
    console.log('  CleanMusic · Helfer läuft');
    console.log(`  Volle Titel:  ${local}/app/     (Web-App mit vollem Ton)`);
    console.log(`  Test-Seite:   ${local}/`);
    if (host === '0.0.0.0' && lan) {
      console.log(`  Handy (WLAN): http://${lan}:${port}/app/`);
    }
    console.log(`  yt-dlp:     ${binPath || BIN}`);
    if (passwordMode) {
      console.log(`  Passwort:   ${token}`);
      console.log('              (steht NICHT in /helper.json – nur wer es kennt, hört mit)');
      console.log(`  Verbinden:  https://bellocccyt.github.io/cleanmusic/app/?helper=${inviteBase}&token=${encodeURIComponent(token)}`);
    } else {
      console.log(`  Token:      ${token}   (steht auch in der Seite, nicht weitergeben)`);
    }
    console.log('');
    console.log('  Beenden mit Strg+C.');
    console.log('');
    if (argv.includes('--open')) {
      const target = `${local}/app/`;
      const args = IS_WIN ? ['/c', 'start', '', target] : [target];
      const cmd = IS_WIN ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
      execFile(cmd, args, () => {});
    }
  });

  helper.server.on('error', (error) => {
    console.error(`Port ${port} ist belegt oder nicht erlaubt: ${error.message}`);
    process.exitCode = 1;
  });
}

// ---------------------------------------------------------------------------
// Als CleanMusic-Plugin (optional)

let helper = null; // laufender Dienst
let ctxRef = null; // setup-Kontext (Einstellungen, log)

function pluginSettings() {
  try {
    return (ctxRef && ctxRef.config && ctxRef.config.get()) || {};
  } catch {
    return {};
  }
}

async function startHelper() {
  if (helper) return helper;
  const values = pluginSettings();
  const port = Math.min(65535, Math.max(1024, Number(values.port) || 4791));
  const host = values.lan ? '0.0.0.0' : '127.0.0.1';
  const token = crypto.randomBytes(16).toString('hex');
  const instance = createHelperServer({
    token,
    binPath: values.bin || '',
    log: (...args) => {
      if (ctxRef && typeof ctxRef.log === 'function') ctxRef.log(...args);
    },
  });
  await new Promise((resolve, reject) => {
    instance.server.once('error', reject);
    instance.server.listen(port, host, () => {
      instance.server.removeListener('error', reject);
      resolve();
    });
  });
  helper = instance;
  helper.lan = Boolean(values.lan);
  return helper;
}

async function stopHelper() {
  const running = helper;
  helper = null;
  if (!running) return;
  await new Promise((resolve) => running.server.close(() => resolve()));
}

function helperAddress() {
  if (!helper) return '';
  const port = helper.server.address() ? helper.server.address().port : 0;
  if (helper.lan) {
    const lan = localIPv4();
    if (lan) return `http://${lan}:${port}`;
  }
  return `http://127.0.0.1:${port}`;
}

const plugin = {
  apiVersion: 3,
  name: 'Quellen-Helfer (yt-dlp)',
  version: '0.1.0',
  description:
    'Startet einen lokalen HTTP-Dienst für Suche und Ton (Suche, Auflösen, Weiterleitung). Gedacht für Handy und PWA; am Desktop spielt es auch direkt als Quelle.',
  help:
    'Nur eins von beiden aktivieren – dieses Plugin oder das reine yt-dlp-Plugin –, sonst erscheinen Treffer doppelt. Fürs Handy im WLAN „Auch im LAN erreichbar“ einschalten.',
  notice: 'Inoffiziell. Es wird nichts heruntergeladen, nur gestreamt. Rechte an den Inhalten liegen bei den Rechteinhabern.',
  source: { id: 'ytdlp-helper', label: 'yt-dlp (Helfer)' },
  settings: [
    { id: 'port', type: 'number', label: 'Port', default: 4791, min: 1024, max: 65535 },
    {
      id: 'lan',
      type: 'toggle',
      label: 'Auch im LAN erreichbar',
      default: false,
      help: 'Nötig, damit Handy oder Tablet im selben WLAN den Helfer erreichen.',
    },
    {
      id: 'bin',
      type: 'text',
      label: 'Pfad zu yt-dlp',
      default: '',
      placeholder: 'leer = im PATH suchen',
    },
  ],

  async setup(ctx) {
    ctxRef = ctx;
    await startHelper();
  },

  async onSettings() {
    await stopHelper();
    await startHelper();
  },

  dispose() {
    ctxRef = null;
    stopHelper();
  },

  async status() {
    if (!helper) return { ready: false, text: 'Helfer nicht gestartet', detail: '', flags: {} };
    let version = '';
    try {
      version = (await exec(helper.bin, ['--version'], 15000)).trim();
    } catch {
      version = '';
    }
    const address = helperAddress();
    return {
      ready: Boolean(version),
      text: version ? `Läuft auf ${address}` : 'yt-dlp nicht gefunden',
      detail: version
        ? `yt-dlp ${version} · Token: ${helper.token}\nAdresse für Handy/PWA: ${address}`
        : `Gesucht: ${helper.bin}. Über „Pfad zu yt-dlp“ eintragen.`,
      flags: { running: true },
    };
  },

  async search(query, options) {
    const running = await startHelper();
    return searchItems(running.bin, query, (options && options.limit) || 10);
  },

  async resolve(refId) {
    const running = await startHelper();
    const stream = await running.getStream(refId);
    // Am Desktop direkt abspielen – kein Umweg über den lokalen Proxy nötig.
    return {
      refId,
      url: stream.url,
      duration: stream.duration,
      title: stream.title,
      artist: stream.artist,
      artwork: stream.artwork,
      headers: stream.headers,
      alternates: stream.alternates,
      expires: stream.expires,
      format: stream.format,
    };
  },

  async match(query) {
    const running = await startHelper();
    const text = `${(query && query.artist) || ''} ${(query && query.title) || ''}`.trim();
    if (!text) return null;
    const exclude = (query && query.exclude) || [];
    const items = await searchItems(running.bin, text, 5);
    const hit = items.find((item) => item && item.refId && !exclude.includes(item.refId));
    if (!hit) return null;
    const stream = await running.getStream(hit.refId);
    return {
      refId: hit.refId,
      url: stream.url,
      duration: stream.duration || hit.duration,
      title: hit.title,
      artist: hit.artist,
      artwork: hit.artwork,
      headers: stream.headers,
      alternates: stream.alternates,
      expires: stream.expires,
      format: stream.format,
    };
  },

  // Damit der Prüflauf und spätere Clients dieselben Bausteine nutzen.
  createHelperServer,
  searchItems,
  resolveStream,
  streamFromInfo,
  parseRange,
  findBinary,
  ID_RE,
};

module.exports = plugin;
