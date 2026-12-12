'use strict';

/**
 * Performance check of the real app with a big library (not part of the build).
 *
 *   node_modules\.bin\electron.cmd tools\perf-app.js [label]
 *
 * Throwaway profile with 2000 favourites, 50 playlists × 200 titles and 5000
 * history rows (own SVG covers), then measures: start (navigation timing and
 * the cm:* marks from init()), long tasks during start, view switches,
 * JS heap, memory/CPU of all processes after 10 s idle. Prints one JSON line
 * "PERF_RESULT {…}" and writes it to docs/notes/perf/<label>.json.
 * The sound stays muted, no title plays.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LABEL = (process.argv.find((arg) => /^[a-z0-9-]+$/i.test(arg) && !/electron|perf-app/i.test(arg)) || 'run').slice(0, 40);
const PROFILE = path.join(app.getPath('temp'), 'cleanmusic-perf-app');

fs.rmSync(PROFILE, { recursive: true, force: true });
app.setPath('userData', PROFILE);
app.on('will-quit', () => fs.rmSync(PROFILE, { recursive: true, force: true }));
require(path.join(ROOT, 'main.js'));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cover(index) {
  const hue = (index * 37) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" fill="hsl(${hue},60%,45%)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function entry(index) {
  return {
    id: `deezer:${8000000 + index}`,
    kind: 'preview',
    source: 'deezer',
    sourceLabel: 'Deezer',
    title: `Titel ${index} – Probe`,
    artist: `Artist ${index % 300}`,
    album: `Album ${index % 500}`,
    artwork: cover(index),
    duration: 180 + (index % 120),
    url: '',
    link: '',
    addedAt: Date.now() - index * 60000,
  };
}

function seedScript(version) {
  const now = Date.now();
  const favorites = Array.from({ length: 2000 }, (_, i) => entry(i));
  const playlists = Array.from({ length: 50 }, (_, p) => ({
    id: `perf-pl-${p}`,
    name: `Playlist ${p + 1}`,
    createdAt: now,
    updatedAt: now,
    preset: '',
    items: Array.from({ length: 200 }, (_, i) => entry(3000 + p * 200 + i)),
  }));
  const history = Array.from({ length: 5000 }, (_, i) => ({
    entry: entry(20000 + i),
    plays: 1 + (i % 9),
    first: now - 86400000 * 60,
    last: now - i * 600000,
  }));
  const data = {
    'cleanmusic.collection.v1': { favorites, playlists, folders: [] },
    'cleanmusic.history.v1': history,
    'cleanmusic.volume.v2': { level: 0.7, muted: true },
    'cleanmusic.seenversion.v1': version,
  };
  return `(() => {
    const data = ${JSON.stringify(data)};
    Object.keys(data).forEach((key) => localStorage.setItem(key, JSON.stringify(data[key])));
    const settings = JSON.parse(localStorage.getItem('cleanmusic.settings.v1') || '{}');
    settings.onboarded = true;
    localStorage.setItem('cleanmusic.settings.v1', JSON.stringify(settings));
    return true;
  })()`;
}

async function mainWindow() {
  for (let i = 0; i < 300; i += 1) {
    const win = BrowserWindow.getAllWindows().find((item) => /index\.html/.test(item.webContents.getURL()));
    if (win && !win.webContents.isLoading()) {
      const ready = await win.webContents.executeJavaScript('Boolean(window.CleanMusic)').catch(() => false);
      if (ready) return win;
    }
    await wait(100);
  }
  throw new Error('Hauptfenster nicht gefunden');
}

const js = (win, code) => win.webContents.executeJavaScript(code);

// Time a view change until two frames later.
const VIEW = (code) => `(async () => {
  const t0 = performance.now();
  ${code};
  await new Promise((resolve) => {
    const done = setTimeout(resolve, 3000);
    requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(done); resolve(); }));
  });
  return Math.round(performance.now() - t0);
})()`;

const VIEWS = [
  ['home', `window.CleanMusic.showView('home')`],
  ['favorites', `window.CleanMusic.showView('favorites')`],
  ['playlist200', `document.querySelector('#sidebar [data-playlist="perf-pl-0"]').click()`],
  ['history', `window.CleanMusic.showView('history')`],
  ['settings', `window.CleanMusic.openSettings('look')`],
  ['queue', `window.CleanMusic.toggleQueue(true)`],
  ['queueClose', `window.CleanMusic.toggleQueue(false)`],
  ['home2', `window.CleanMusic.showView('home')`],
];

function metrics() {
  const out = {};
  app.getAppMetrics().forEach((item) => {
    const key = item.type;
    const row = out[key] || { count: 0, memMB: 0, cpu: 0 };
    row.count += 1;
    row.memMB += Math.round(((item.memory && item.memory.workingSetSize) || 0) / 1024);
    row.cpu += Number(((item.cpu && item.cpu.percentCPUUsage) || 0).toFixed(2));
    out[key] = row;
  });
  return out;
}

app.whenReady().then(async () => {
  const result = { label: LABEL, at: new Date().toISOString() };
  try {
    let win = await mainWindow();
    win.webContents.setBackgroundThrottling(false);
    win.setContentSize(1440, 900);
    const info = await js(win, 'window.cm.getInfo()').catch(() => ({}));
    await js(win, seedScript(String((info && info.version) || '')));
    const reloadAt = Date.now();
    win.webContents.reload();
    await wait(300);
    win = await mainWindow();
    result.readyMs = Date.now() - reloadAt;
    win.webContents.setBackgroundThrottling(false);
    await wait(4000);
    Object.assign(result, await js(win, `(() => {
      const nav = performance.getEntriesByType('navigation')[0] || {};
      const marks = {};
      performance.getEntriesByType('mark').filter((m) => m.name.startsWith('cm:')).forEach((m) => { const k = m.name.slice(3); if (!(k in marks)) marks[k] = Math.round(m.startTime); });
      const heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      return {
        domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0),
        loadEvent: Math.round(nav.loadEventEnd || 0),
        marks,
        heapMB: heap,
        domNodes: document.getElementsByTagName('*').length,
        songRows: document.querySelectorAll('.song-row').length,
      };
    })()`));
    result.longTasks = await js(win, `new Promise((resolve) => {
      const list = [];
      try {
        const obs = new PerformanceObserver((entries) => entries.getEntries().forEach((e) => list.push(Math.round(e.duration))));
        obs.observe({ type: 'longtask', buffered: true });
        setTimeout(() => { obs.disconnect(); resolve({ count: list.length, total: list.reduce((a, b) => a + b, 0), max: Math.max(0, ...list) }); }, 300);
      } catch (error) { resolve({ error: error.message }); }
    })`);
    result.views = {};
    for (const [name, code] of VIEWS) {
      result.views[name] = await js(win, VIEW(code)).catch((error) => `fehler: ${error.message}`);
      await wait(400);
    }
    result.domNodesAfter = await js(win, `document.getElementsByTagName('*').length`);
    metrics();
    await wait(10000);
    result.idle = metrics();
  } catch (error) {
    result.error = String(error && error.stack ? error.stack : error);
  }
  const line = JSON.stringify(result);
  console.log(`PERF_RESULT ${line}`);
  const dir = path.join(ROOT, 'docs', 'notes', 'perf');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${LABEL}.json`), `${JSON.stringify(result, null, 2)}\n`);
  app.exit(0);
});
