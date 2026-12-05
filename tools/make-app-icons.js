'use strict';

/**
 * App icon variants for the "App-Symbol" extra (2.12).
 *
 *   node_modules\.bin\electron.cmd tools/make-app-icons.js
 *
 * Writes renderer/assets/app-icons/<id>.png (256 × 256) from the same logo as
 * tools/make-icons.js, only with other colours. "pixel" is the normal logo
 * drawn at 22 px and scaled up without smoothing. The default icon stays
 * renderer/assets/icon.png.
 */

const fs = require('node:fs');
const path = require('node:path');
const { logo } = require('./make-icons.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'renderer', 'assets', 'app-icons');

const VARIANTS = {
  dark: { bg: ['#0b0f17', '#151c2a', '#222c40'], shine: 0.16, note: ['#9db7ff', '#d3e0ff'], eq: ['#3d7bff', '#35e0c0'], rim: 0.18 },
  neon: { bg: ['#05010d', '#1a0630', '#3a0b52'], shine: 0.18, note: ['#ff4fb0', '#ffa3d8'], eq: ['#00e5ff', '#b14dff'], rim: 0.35 },
  frost: { bg: ['#2b6fb3', '#7fc8ff', '#e6f7ff'], shine: 0.6, note: ['#ffffff', '#dff3ff'], eq: ['#ffffff', '#bfe9ff'], rim: 0.45 },
  gold: { bg: ['#3a2a0f', '#a8781e', '#ffe08a'], shine: 0.55, note: ['#2a1d06', '#5a3d0a'], eq: ['#fff2b8', '#ffc83d'], rim: 0.4 },
};

async function main() {
  const { app, BrowserWindow } = require('electron');
  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 300, height: 300, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><html><body></body></html>');

  const render = (svg, size, pixel = 0) =>
    win.webContents
      .executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = ${size};
          canvas.height = ${size};
          const g = canvas.getContext('2d');
          if (${pixel} > 0) {
            const small = document.createElement('canvas');
            small.width = ${pixel};
            small.height = ${pixel};
            small.getContext('2d').drawImage(img, 0, 0, ${pixel}, ${pixel});
            g.imageSmoothingEnabled = false;
            g.drawImage(small, 0, 0, ${size}, ${size});
          } else {
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, 0, 0, ${size}, ${size});
          }
          resolve(canvas.toDataURL('image/png').split(',')[1]);
        };
        img.onerror = () => reject(new Error('svg'));
        img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
      })
    `)
      .then((b64) => Buffer.from(b64, 'base64'));

  fs.mkdirSync(OUT, { recursive: true });
  const written = [];
  for (const [id, colors] of Object.entries(VARIANTS)) {
    fs.writeFileSync(path.join(OUT, `${id}.png`), await render(logo({ colors }), 256));
    written.push(id);
  }
  fs.writeFileSync(path.join(OUT, 'pixel.png'), await render(logo({ small: true }), 256, 22));
  written.push('pixel');
  console.log('APP_ICONS_OK', written.join(' '));
  app.quit();
}

main().catch((error) => {
  console.error('APP_ICONS_FAIL', error.message);
  process.exit(1);
});
