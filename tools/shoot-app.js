'use strict';

/**
 * Screenshots of the main views for the look review – the real app (main.js +
 * preload) in a throwaway profile with sample data (own covers as data: SVG).
 *
 *   node_modules\.bin\electron.cmd tools\shoot-app.js before
 *   node_modules\.bin\electron.cmd tools\shoot-app.js after
 *
 * Writes docs/images/look/<set>/<theme>-<view>-<w>x<h>.jpg: the main views in
 * three themes at 1440 × 900 plus the default theme at 1024 × 700. The sound
 * stays muted. Charts, search and radio come from the network like in the app.
 * Not part of the app build.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SET = process.argv.find((arg) => /^(before|after|v\d+)$/.test(arg)) || 'after';
const ONLY = (process.env.CM_SHOOT_VIEWS || '').split(',').filter(Boolean);
const ONLY_THEMES = (process.env.CM_SHOOT_THEMES || '').split(',').filter(Boolean);
const OUT = path.join(ROOT, 'docs', 'images', 'look', SET);
const PROFILE = path.join(app.getPath('temp'), 'cleanmusic-shoot-app');

fs.rmSync(PROFILE, { recursive: true, force: true });
app.setPath('userData', PROFILE);
app.on('will-quit', () => fs.rmSync(PROFILE, { recursive: true, force: true }));
// main.js registers its switches and its window before "ready", like `electron .`.
require(path.join(ROOT, 'main.js'));

const THEMES = [
  { id: 'nacht', sizes: [[1440, 900], [1024, 700]] },
  { id: 'tag', sizes: [[1440, 900]] },
  { id: 'synthwave', sizes: [[1440, 900]] },
]
  .filter((theme) => !ONLY_THEMES.length || ONLY_THEMES.includes(theme.id))
  // CM_SHOOT_SIZE=1920x1000 replaces the sizes, CM_SHOOT_NAV=top uses the top navigation.
  .map((theme) => (/^\d+x\d+$/.test(process.env.CM_SHOOT_SIZE || '') ? { id: theme.id, sizes: [process.env.CM_SHOOT_SIZE.split('x').map(Number)] } : theme));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cover(hue, letter) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue},70%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,30%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="210" cy="90" r="70" fill="rgba(255,255,255,.14)"/><text x="40" y="250" font-family="Segoe UI, sans-serif" font-size="120" font-weight="800" fill="rgba(255,255,255,.85)">${letter}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SONGS = [
  ['One More Time', 'Daft Punk', 'Discovery', 320],
  ['Midnight City', 'M83', "Hurry Up, We're Dreaming", 243],
  ['Blinding Lights', 'The Weeknd', 'After Hours', 200],
  ['Levitating', 'Dua Lipa', 'Future Nostalgia', 203],
  ['Get Lucky', 'Daft Punk', 'Random Access Memories', 369],
  ['Mr. Brightside', 'The Killers', 'Hot Fuss', 222],
  ['Electric Feel', 'MGMT', 'Oracular Spectacular', 229],
  ['Dancing Queen', 'ABBA', 'Arrival', 230],
  ['Take On Me', 'a-ha', 'Hunting High and Low', 225],
  ['Clocks', 'Coldplay', 'A Rush of Blood to the Head', 307],
  ['Feel Good Inc.', 'Gorillaz', 'Demon Days', 222],
  ['Bad Guy', 'Billie Eilish', 'When We All Fall Asleep', 194],
];

function entry([title, artist, album, duration], index) {
  return {
    id: `deezer:${7100000 + index}`,
    kind: 'preview',
    source: 'deezer',
    sourceLabel: 'Deezer',
    title,
    artist,
    album,
    artwork: cover((index * 37) % 360, title.charAt(0)),
    duration,
    url: '',
    link: '',
    addedAt: Date.now() - index * 3600 * 1000,
  };
}

function seedScript(version) {
  const entries = SONGS.map(entry);
  const now = Date.now();
  const data = {
    'cleanmusic.collection.v1': {
      favorites: entries.slice(0, 9),
      playlists: [
        { id: 'shoot-pl-1', name: 'Roadtrip', createdAt: now, updatedAt: now, preset: '', items: entries.slice(2, 12) },
        { id: 'shoot-pl-2', name: 'Fokus', createdAt: now, updatedAt: now, preset: '', items: entries.slice(0, 5) },
        { id: 'shoot-pl-3', name: 'Party', createdAt: now, updatedAt: now, preset: '', items: entries.slice(5, 11) },
      ],
      folders: [],
    },
    'cleanmusic.history.v1': entries.map((item, index) => ({ entry: item, plays: 12 - index, first: now - 86400000 * 10, last: now - index * 1800000 })),
    'cleanmusic.volume.v2': { level: 0.7, muted: true },
    'cleanmusic.seenversion.v1': version,
  };
  return `(() => {
    const data = ${JSON.stringify(data)};
    Object.keys(data).forEach((key) => localStorage.setItem(key, JSON.stringify(data[key])));
    const settings = JSON.parse(localStorage.getItem('cleanmusic.settings.v1') || '{}');
    settings.onboarded = true;
    settings.navLayout = ${JSON.stringify(process.env.CM_SHOOT_NAV === 'top' ? 'top' : 'side')};
    localStorage.setItem('cleanmusic.settings.v1', JSON.stringify(settings));
    return true;
  })()`;
}

async function mainWindow() {
  for (let i = 0; i < 200; i += 1) {
    const win = BrowserWindow.getAllWindows().find((item) => /index\.html/.test(item.webContents.getURL()));
    if (win && !win.webContents.isLoading()) {
      const ready = await win.webContents.executeJavaScript('Boolean(window.CleanMusic)').catch(() => false);
      if (ready) return win;
    }
    await wait(150);
  }
  throw new Error('Hauptfenster nicht gefunden');
}

async function js(win, code) {
  return win.webContents.executeJavaScript(code);
}

// A hidden, locked or idle screen lets Chromium skip frames, and capturePage
// then returns an older picture. Force a fresh frame and wait for it.
async function freshFrame(win) {
  win.webContents.invalidate();
  await js(win, `new Promise((resolve) => {
    const done = setTimeout(resolve, 1200);
    requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(done); resolve(); }));
  })`).catch(() => {});
  await wait(120);
}

// Closes whatever floats on top so every view starts the same.
const RESET = `(() => {
  const C = window.CleanMusic;
  try { C.closeFullscreen && C.closeFullscreen(); } catch {}
  try { C.toggleQueue && C.toggleQueue(false); } catch {}
  document.querySelectorAll('#dialog:not([hidden]) #dialog-cancel').forEach((b) => b.click());
  document.querySelectorAll('details.more-menu[open]').forEach((menu) => { menu.open = false; });
  const newMenu = document.querySelector('#nav-new-menu.open');
  if (newMenu) { const toggle = newMenu.querySelector('#btn-nav-new'); if (toggle) toggle.click(); }
  const moreToggle = document.querySelector('[data-nav-toggle="more"]');
  if (moreToggle && moreToggle.getAttribute('aria-expanded') === 'true') moreToggle.click();
  ['#onboarding', '#update-notice', '#support-card', '#whatsnew', '#achievement-pop'].forEach((sel) => {
    const el = document.querySelector(sel); if (el) el.hidden = true;
  });
  document.querySelectorAll('.toast.show').forEach((t) => t.classList.remove('show'));
  return true;
})()`;

const VIEWS = [
  ['home', `window.CleanMusic.showView('home')`],
  ['sidebar', `(window.CleanMusic.showView('home'), document.querySelector('#btn-nav-new').click(), document.querySelector('[data-nav-toggle="more"]').click())`],
  ['playermore', `(window.CleanMusic.showView('home'), document.querySelector('#player-more > summary').click())`],
  ['search', `(window.CleanMusic.search('Daft Punk'), window.CleanMusic.showView('search'))`, 2600],
  ['community', `window.CleanMusic.search('Lofi'), window.CleanMusic.showView('search'), new Promise((r) => setTimeout(r, 3000)).then(() => document.querySelector('[data-community-playlist]').click())`, 3000],
  ['favorites', `window.CleanMusic.showView('favorites')`],
  ['history', `window.CleanMusic.showView('history')`],
  ['local', `window.CleanMusic.showView('local')`],
  ['achievements', `window.CleanMusic.showView('achievements')`],
  ['review', `window.CleanMusic.showView('review')`],
  ['creator', `window.CleanMusic.showView('creator')`, 2600],
  ['podcasts', `window.CleanMusic.showView('podcasts')`],
  ['presets', `window.CleanMusic.showView('presets')`],
  ['system', `window.CleanMusic.openSettings('system')`],
  ['playlist', `document.querySelector('#sidebar [data-playlist="shoot-pl-1"]').click()`],
  ['radio', `window.CleanMusic.showView('radio')`, 2600],
  ['mixes', `window.CleanMusic.showView('mixes')`],
  ['settings', `window.CleanMusic.openSettings('look')`],
  ['profile', `window.CleanMusic.openSettings('profil')`],
  ['queue', `(window.CleanMusic.showView('home'), window.CleanMusic.toggleQueue(true))`],
  ['dialog', `(window.CleanMusic.showView('favorites'), document.querySelector('#btn-new-playlist').click())`],
  ['fullscreen', `window.CleanMusic.openFullscreen()`, 1200],
];

app.whenReady().then(async () => {
  try {
    let win = await mainWindow();
    win.webContents.setBackgroundThrottling(false);
    const info = await js(win, 'window.cm.getInfo()').catch(() => ({}));
    await js(win, seedScript(String((info && info.version) || '')));
    win.webContents.reload();
    await wait(800);
    win = await mainWindow();
    win.webContents.setBackgroundThrottling(false);
    win.show();
    await wait(2500); // charts and recommendations
    // A title in the player (muted), so the bar and the fullscreen view show something.
    await js(win, `window.CleanMusic.playList('favorites', 0)`);
    await wait(1500);
    fs.mkdirSync(OUT, { recursive: true });
    for (const theme of THEMES) {
      await js(win, `window.CleanMusic.setTheme(${JSON.stringify(theme.id)})`);
      for (const [width, height] of theme.sizes) {
        win.setContentSize(width, height);
        await wait(400);
        for (const [name, code, settle] of VIEWS) {
          if (ONLY.length && !ONLY.includes(name)) continue;
          await js(win, RESET);
          await wait(150);
          await js(win, code).catch((error) => console.error(name, error.message));
          await wait(settle || 700);
          await freshFrame(win);
          const image = await win.webContents.capturePage();
          const file = path.join(OUT, `${theme.id}-${name}-${width}x${height}.jpg`);
          fs.writeFileSync(file, image.toJPEG(84));
          console.log(`shot ${path.relative(ROOT, file)}`);
        }
      }
    }
    await js(win, RESET);
  } catch (error) {
    console.error('shoot-app:', error && error.stack ? error.stack : error);
  }
  app.exit(0);
});
