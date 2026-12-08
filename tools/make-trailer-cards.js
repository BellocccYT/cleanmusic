'use strict';

/**
 * Erzeugt die Texttafeln für den 16:9-Trailer (1920×1080):
 *
 *   npx electron tools/make-trailer-cards.js
 *
 * - marketing/social/trailer-title-1920x1080.png   (Vorspann)
 * - marketing/social/trailer-end-1920x1080.png     (Abspann mit Link und Hinweis)
 *
 * Bewusst ohne Schriftdatei im Repo: es wird die Systemschrift gezeichnet.
 * Alles, was im Seitenkontext läuft, steht als Text im Skript (keine Closures).
 */

const fs = require('node:fs');
const path = require('node:path');
const { logo } = require('./make-icons');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'marketing', 'social');
const SVG = logo();

const TITLE = `
  (() => {
    const W = 1920, H = 1080;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';

    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0a0d13');
    bg.addColorStop(1, '#131c2b');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const glow = g.createRadialGradient(W * 0.78, H * 0.1, 0, W * 0.78, H * 0.1, W * 0.6);
    glow.addColorStop(0, 'rgba(91,140,255,.30)');
    glow.addColorStop(1, 'rgba(91,140,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);

    const glow2 = g.createRadialGradient(W * 0.12, H, 0, W * 0.12, H, W * 0.55);
    glow2.addColorStop(0, 'rgba(53,224,192,.20)');
    glow2.addColorStop(1, 'rgba(53,224,192,0)');
    g.fillStyle = glow2; g.fillRect(0, 0, W, H);

    g.drawImage(logoImg, 150, 198, 290, 290);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#eef2f8';
    g.font = '700 168px "Segoe UI", system-ui, sans-serif';
    g.fillText('CleanMusic', 150, 700);

    g.fillStyle = '#9db0cc';
    g.font = '400 62px "Segoe UI", system-ui, sans-serif';
    g.fillText('Every music service in one window', 154, 788);

    g.fillStyle = '#5b8cff';
    g.font = '600 40px "Segoe UI", system-ui, sans-serif';
    g.fillText('Windows & Linux  \\u00b7  free  \\u00b7  open source', 154, 884);

    return c.toDataURL('image/png').split(',')[1];
  })()
`;

const END = `
  (() => {
    const W = 1920, H = 1080;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';

    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0a0d13');
    bg.addColorStop(1, '#131c2b');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const glow = g.createRadialGradient(W * 0.78, H * 0.1, 0, W * 0.78, H * 0.1, W * 0.6);
    glow.addColorStop(0, 'rgba(91,140,255,.30)');
    glow.addColorStop(1, 'rgba(91,140,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);

    const glow2 = g.createRadialGradient(W * 0.12, H, 0, W * 0.12, H, W * 0.55);
    glow2.addColorStop(0, 'rgba(53,224,192,.20)');
    glow2.addColorStop(1, 'rgba(53,224,192,0)');
    g.fillStyle = glow2; g.fillRect(0, 0, W, H);

    g.drawImage(logoImg, 830, 168, 260, 260);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';

    g.fillStyle = '#eef2f8';
    g.font = '700 104px "Segoe UI", system-ui, sans-serif';
    g.fillText('CleanMusic', 960, 548);

    g.fillStyle = '#8fa3c0';
    g.font = '400 46px "Segoe UI", system-ui, sans-serif';
    g.fillText('github.com/BellocccYT/cleanmusic', 960, 634);

    g.fillStyle = '#5b8cff';
    g.font = '600 38px "Segoe UI", system-ui, sans-serif';
    g.fillText('Download for Windows and Linux', 960, 704);

    g.fillStyle = '#5d6b80';
    g.font = '400 27px "Segoe UI", system-ui, sans-serif';
    g.fillText('Unofficial project, not affiliated with the music services.', 960, 800);
    g.fillText('Streaming playback runs in the services\\u2019 official web players.', 960, 844);
    g.fillText('No stream downloads, no DRM bypass.', 960, 888);

    return c.toDataURL('image/png').split(',')[1];
  })()
`;

// Beide Seiten-Skripte brauchen das Logo vorher als Bild im Dokument.
function page(name, script, dataUrl) {
  return `new Promise((resolve, reject) => {
    const logoImg = new Image();
    logoImg.onload = () => { try { resolve(${script}); } catch (error) { reject(error); } };
    logoImg.onerror = () => reject(new Error('svg'));
    logoImg.src = '${dataUrl}';
  })`;
}

async function main() {
  const { app, BrowserWindow } = require('electron');
  fs.mkdirSync(OUT, { recursive: true });

  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 400, height: 400, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><html><body></body></html>');

  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}`;

  const title = await win.webContents.executeJavaScript(page('title', TITLE, dataUrl));
  fs.writeFileSync(path.join(OUT, 'trailer-title-1920x1080.png'), Buffer.from(title, 'base64'));

  const end = await win.webContents.executeJavaScript(page('end', END, dataUrl));
  fs.writeFileSync(path.join(OUT, 'trailer-end-1920x1080.png'), Buffer.from(end, 'base64'));

  console.log(`TRAILER_CARDS_OK title + end in ${path.relative(ROOT, OUT)}`);
  app.quit();
}

main().catch((error) => {
  console.error('TRAILER_CARDS_FAIL', error.message);
  process.exit(1);
});
