'use strict';

/**
 * Baut die „Platten" für den Trailer: jeder Screenshot liegt als gerahmtes
 * Fenster auf einem Markenhintergrund, statt randlos das ganze Bild zu füllen.
 *
 *   npx electron tools/make-trailer-plates.js
 *
 * Ergebnis in marketing/social/plates/:
 *   <name>.png           1920×1080, Hintergrund + Schatten + Screenshot
 *   label-scrim.png      1920×1080, Verlauf von transparent nach unten dunkel
 *
 * Nur für UI-Screenshots gedacht. Songtext-Stile bleiben randlos, die sind
 * selbst schon das Bild.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'marketing', 'screenshots');
const OUT = path.join(ROOT, 'marketing', 'social', 'plates');

const PLATES = [
  'startseite',
  'vollbild-plattenspieler',
  'songtext-motion',
  'cutter-wellenform',
  'obs-overlay',
  'themes-raster',
];

const SCRIPT = (b64, inset) => `
  new Promise((resolve, reject) => {
    const W = 1920, H = 1080;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';

    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#080b11');
    bg.addColorStop(0.55, '#0b0e15');
    bg.addColorStop(1, '#121a28');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const glow = g.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, W * 0.62);
    glow.addColorStop(0, 'rgba(91,140,255,.16)');
    glow.addColorStop(1, 'rgba(91,140,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);

    const img = new Image();
    img.onload = () => {
      const scale = ${inset ? '0.895' : '1'};
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const x = Math.round((W - w) / 2);
      const y = Math.round((H - h) / 2);
      const r = ${inset ? '22' : '0'};

      if (${inset ? 'true' : 'false'}) {
        g.save();
        g.shadowColor = 'rgba(0,0,0,.55)';
        g.shadowBlur = 70;
        g.shadowOffsetY = 24;
        g.beginPath();
        g.roundRect(x, y, w, h, r);
        g.fillStyle = '#000';
        g.fill();
        g.restore();
      }

      g.save();
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.clip();
      g.drawImage(img, x, y, w, h);
      g.restore();

      if (${inset ? 'true' : 'false'}) {
        g.beginPath();
        g.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, r);
        g.strokeStyle = 'rgba(255,255,255,.14)';
        g.lineWidth = 1;
        g.stroke();
      }

      resolve(c.toDataURL('image/png').split(',')[1]);
    };
    img.onerror = () => reject(new Error('png'));
    img.src = 'data:image/png;base64,${b64}';
  })
`;

const SCRIM = `
  (() => {
    const W = 1920, H = 1080;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, H * 0.62, 0, H);
    grad.addColorStop(0, 'rgba(4,6,10,0)');
    grad.addColorStop(0.55, 'rgba(4,6,10,.55)');
    grad.addColorStop(1, 'rgba(4,6,10,.86)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    return c.toDataURL('image/png').split(',')[1];
  })()
`;

async function main() {
  const { app, BrowserWindow } = require('electron');
  fs.mkdirSync(OUT, { recursive: true });

  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 400, height: 400, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><html><body></body></html>');

  for (const name of PLATES) {
    const file = path.join(SHOTS, `${name}.png`);
    if (!fs.existsSync(file)) {
      console.error(`fehlt: ${file}`);
      continue;
    }
    const b64 = fs.readFileSync(file).toString('base64');
    // Vollbild-Aufnahmen (Visualizer, Songtext) bleiben randlos.
    const inset = !['vollbild-plattenspieler', 'songtext-motion', 'obs-overlay'].includes(name);
    const png = await win.webContents.executeJavaScript(SCRIPT(b64, inset));
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(png, 'base64'));
    console.log(`  ${name}${inset ? '' : ' (randlos)'}`);
  }

  const scrim = await win.webContents.executeJavaScript(SCRIM);
  fs.writeFileSync(path.join(OUT, 'label-scrim.png'), Buffer.from(scrim, 'base64'));

  console.log(`PLATES_OK ${PLATES.length} Platten + label-scrim in ${path.relative(ROOT, OUT)}`);
  app.quit();
}

main().catch((error) => {
  console.error('PLATES_FAIL', error.message);
  process.exit(1);
});
