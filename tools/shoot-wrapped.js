'use strict';

/**
 * Renders screenshots of "Dein Jahr 2026" (the year-in-review story) with
 * real, local sample data: tools/wrapped-preview.html loads the real
 * core/wrapped.js, wrapped-story.js and wrapped.css and opens the story.
 *
 *   node_modules\.bin\electron.cmd tools\shoot-wrapped.js
 *
 * Writes four full-bleed slides to docs/images/wrapped/ (1080 × 1920). One
 * window per slide; the preview lets the story frame fill the window, so each
 * screenshot is a full-bleed slide. Not part of the app build.
 */

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'images', 'wrapped');
const SETTLE = Math.max(300, Number(process.env.CM_WRAPPED_WAIT) || 700);

const SHOTS = [
  { id: 'intro', file: 'intro-1080x1920.png' },
  { id: 'minutes', file: 'minutes-1080x1920.png' },
  { id: 'artist', file: 'artist-1080x1920.png' },
  { id: 'song', file: 'song-1080x1920.png' },
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function shoot(win) {
  const debuggerAttached = new Promise((resolve) => {
    try {
      win.webContents.debugger.attach('1.3');
      resolve(true);
    } catch {
      resolve(false);
    }
  });
  const attached = await debuggerAttached;
  if (!attached) return null;
  try {
    const { data } = await win.webContents.debugger.sendCommand('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
    });
    return Buffer.from(data, 'base64');
  } finally {
    try {
      win.webContents.debugger.detach();
    } catch {
      /* already detached */
    }
  }
}

app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const shot of SHOTS) {
    const win = new BrowserWindow({
      width: 1080,
      height: 1920,
      useContentSize: true,
      frame: false,
      show: true,
      backgroundColor: '#000000',
      webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false },
    });
    win.setContentSize(1080, 1920);
    try {
      await win.loadFile(path.join(ROOT, 'tools', 'wrapped-preview.html'), {
        query: { slide: shot.id },
      });
      await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true');
      await wait(SETTLE);
      const state = await win.webContents.executeJavaScript(
        `({ id: window.__wrapped.story.state().id, heading: (document.querySelector('#wrapped .wr-slide.active h2') || {}).textContent || '' })`
      );
      const png = await shoot(win);
      if (!png || !png.length) throw new Error('empty CDP screenshot');
      const target = path.join(OUT, shot.file);
      fs.writeFileSync(target, png);
      console.log(`shot ${path.relative(ROOT, target)} -> ${state.id} "${state.heading}"`);
    } finally {
      win.destroy();
    }
  }
  app.quit();
});
