'use strict';

/**
 * Erzeugt die Vorschaubilder für Verzeichnisse:
 *
 *   npx electron tools/make-store-cover.js
 *
 * - marketing/social/itch-cover-630x500.png   (Pflichtbild bei itch.io)
 * - marketing/social/icon-512.png             (AlternativeTo, runde Ecken)
 *
 * Grundlage ist dasselbe Logo wie build/icon.png (tools/make-icons.js).
 */

const fs = require('node:fs');
const path = require('node:path');
const { logo } = require('./make-icons');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'marketing', 'social');
const SVG = logo();

const COVER = { width: 630, height: 500 };

function coverScript(dataUrl, width, height) {
  return `
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = ${width};
        c.height = ${height};
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';

        // Hintergrund: dunkle Fläche mit zwei weichen Farbschleiern.
        const bg = g.createLinearGradient(0, 0, ${width}, ${height});
        bg.addColorStop(0, '#0b0e14');
        bg.addColorStop(1, '#121a28');
        g.fillStyle = bg;
        g.fillRect(0, 0, ${width}, ${height});

        const glow = g.createRadialGradient(${width} * 0.82, 40, 0, ${width} * 0.82, 40, ${width} * 0.7);
        glow.addColorStop(0, 'rgba(91,140,255,.34)');
        glow.addColorStop(1, 'rgba(91,140,255,0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, ${width}, ${height});

        const glow2 = g.createRadialGradient(${width} * 0.1, ${height}, 0, ${width} * 0.1, ${height}, ${width} * 0.6);
        glow2.addColorStop(0, 'rgba(53,224,192,.22)');
        glow2.addColorStop(1, 'rgba(53,224,192,0)');
        g.fillStyle = glow2;
        g.fillRect(0, 0, ${width}, ${height});

        // Logo
        const size = ${Math.round(COVER.height * 0.26)};
        g.drawImage(img, ${Math.round(COVER.width * 0.07)}, ${Math.round(COVER.height * 0.1)}, size, size);

        g.textBaseline = 'alphabetic';
        g.fillStyle = '#e8ecf3';
        g.font = '700 ${Math.round(COVER.height * 0.115)}px "Segoe UI", system-ui, sans-serif';
        g.fillText('CleanMusic', ${Math.round(COVER.width * 0.07)}, ${Math.round(COVER.height * 0.62)});

        g.fillStyle = '#93a3bd';
        g.font = '400 ${Math.round(COVER.height * 0.058)}px "Segoe UI", system-ui, sans-serif';
        g.fillText('Every music service in one window', ${Math.round(COVER.width * 0.072)}, ${Math.round(COVER.height * 0.715)});

        g.fillStyle = '#5b8cff';
        g.font = '600 ${Math.round(COVER.height * 0.042)}px "Segoe UI", system-ui, sans-serif';
        g.fillText('Windows & Linux · free · open source', ${Math.round(COVER.width * 0.072)}, ${Math.round(COVER.height * 0.86)});

        resolve(c.toDataURL('image/png').split(',')[1]);
      };
      img.onerror = () => reject(new Error('svg'));
      img.src = '${dataUrl}';
    })
  `;
}

async function main() {
  const { app, BrowserWindow } = require('electron');
  fs.mkdirSync(OUT, { recursive: true });

  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 400, height: 400, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><html><body></body></html>');

  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}`;

  const cover = await win.webContents.executeJavaScript(coverScript(dataUrl, COVER.width, COVER.height));
  fs.writeFileSync(path.join(OUT, 'itch-cover-630x500.png'), Buffer.from(cover, 'base64'));

  // AlternativeTo nimmt ein quadratisches Icon.
  const icon = await win.webContents.executeJavaScript(`
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 512;
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, 512, 512);
        resolve(c.toDataURL('image/png').split(',')[1]);
      };
      img.onerror = () => reject(new Error('svg'));
      img.src = '${dataUrl}';
    })
  `);
  fs.writeFileSync(path.join(OUT, 'icon-512.png'), Buffer.from(icon, 'base64'));

  console.log(`COVER_OK itch-cover-630x500.png, icon-512.png in ${path.relative(ROOT, OUT)}`);
  app.quit();
}

main().catch((error) => {
  console.error('COVER_FAIL', error.message);
  process.exit(1);
});
