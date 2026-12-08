'use strict';

/**
 * Erzeugt die Kachel-Bilder für den Microsoft-Store-Build (electron-builder
 * liest sie aus build/appx/ und legt sie als assets/ ins AppX-Paket).
 *
 *   npx electron tools/make-store-assets.js
 *
 * Ohne diese Dateien nimmt electron-builder die Beispiel-Kacheln von Microsoft
 * mit ("SampleAppx"), was im Store peinlich aussieht.
 */

const fs = require('node:fs');
const path = require('node:path');
const { logo } = require('./make-icons');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'build', 'appx');
const BACKGROUND = '#0e1014';
const SVG = logo();

// name → [width, height, logoSize (null = Bild füllt alles)]
const ASSETS = {
  'StoreLogo.png': [50, 50, null],
  'Square44x44Logo.png': [44, 44, null],
  'SmallTile.png': [71, 71, null],
  'Square150x150Logo.png': [150, 150, null],
  'LargeTile.png': [310, 310, null],
  'Wide310x150Logo.png': [310, 150, 96],
  'SplashScreen.png': [620, 300, 160],
};

async function main() {
  const { app, BrowserWindow } = require('electron');
  fs.mkdirSync(OUT, { recursive: true });

  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 400, height: 400, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><html><body></body></html>');

  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}`;

  for (const [name, [width, height, logoSize]] of Object.entries(ASSETS)) {
    const b64 = await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = ${width};
          canvas.height = ${height};
          const g = canvas.getContext('2d');
          g.imageSmoothingQuality = 'high';
          const size = ${logoSize === null ? 'null' : logoSize};
          if (size === null) {
            g.drawImage(img, 0, 0, ${width}, ${height});
          } else {
            g.fillStyle = '${BACKGROUND}';
            g.fillRect(0, 0, ${width}, ${height});
            g.drawImage(img, (${width} - size) / 2, (${height} - size) / 2, size, size);
          }
          resolve(canvas.toDataURL('image/png').split(',')[1]);
        };
        img.onerror = () => reject(new Error('svg'));
        img.src = '${dataUrl}';
      })
    `);
    fs.writeFileSync(path.join(OUT, name), Buffer.from(b64, 'base64'));
  }

  console.log(`STORE_ASSETS_OK ${Object.keys(ASSETS).length} Dateien in ${path.relative(ROOT, OUT)}`);
  app.quit();
}

main().catch((error) => {
  console.error('STORE_ASSETS_FAIL', error.message);
  process.exit(1);
});
