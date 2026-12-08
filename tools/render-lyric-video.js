'use strict';

/**
 * Rendert eine Songtext-Szene als Video – ohne Aufnahme und ohne Songtext-Datenbank.
 *
 *   npx electron tools/render-lyric-video.js --style inferno --text "Every sound in one place" --seconds 3.2
 *   npx electron tools/render-lyric-video.js --style synthwave --text "One window, all night" --out marketing/media/lyrics-synthwave.mp4
 *
 * Grundlage ist tools/lyric-preview.html: dieselbe Bühne wie im Vollbild-Player
 * (lyric-stage.css + lyric-stage.js), nur mit hochgezählter Zeit. Die Frames
 * werden einzeln abgegriffen und mit ffmpeg zu H.264 zusammengesetzt.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const FPS = 30;

function arg(name, fallback) {
  const args = process.argv.slice(1);
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = args[i + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

const STYLE = arg('style', 'inferno');
const TEXT = arg('text', 'Every sound in one place');
const NEXT = arg('next', 'One window, all night');
const SECONDS = Number(arg('seconds', '3.2'));
const TITLE = arg('title', 'CleanMusic');
const OUT = path.resolve(ROOT, arg('out', `marketing/media/lyrics-${STYLE}.mp4`));
const WIDTH = 1920;
const HEIGHT = 1080;

const frames = Math.round(SECONDS * FPS);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  await app.whenReady();

  const work = fs.mkdtempSync(path.join(os.tmpdir(), `lyric-${STYLE}-`));

  // Fenster außerhalb des sichtbaren Bereichs: sichtbare Fenster malen
  // zuverlässig, versteckte liefern je nach Plattform leere Bilder.
  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    x: -4000,
    y: -4000,
    frame: false,
    show: true,
    skipTaskbar: true,
    backgroundColor: '#000000',
    webPreferences: { backgroundThrottling: false, offscreen: false },
  });

  const query = new URLSearchParams({
    style: STYLE,
    text: TEXT,
    next: NEXT,
    title: TITLE,
    live: '1',
    colors: '#5b8cff,#35e0c0',
  });
  await win.loadFile(path.join(ROOT, 'tools', 'lyric-preview.html'), { search: query.toString() });
  await sleep(500); // Schriften und erste Layout-Messung abwarten

  const started = Date.now();
  for (let i = 0; i < frames; i++) {
    await win.webContents.executeJavaScript(`window.__stageTime = ${(i / FPS).toFixed(3)}; true;`);
    const image = await win.webContents.capturePage();
    const png = image.toPNG();
    if (i === 0 && png.length < 2000) {
      console.error('RENDER_FAIL: leeres Bild – Fenster malt nicht');
      app.exit(1);
      return;
    }
    fs.writeFileSync(path.join(work, `f${String(i).padStart(4, '0')}.png`), png);
    // Takt halten, damit CSS-Animationen nicht davonlaufen.
    const elapsed = Date.now() - started - i * (1000 / FPS);
    if (elapsed < 0) await sleep(-elapsed);
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-framerate', String(FPS),
    '-i', path.join(work, 'f%04d.png'),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    '-pix_fmt', 'yuv420p',
    OUT,
  ], { stdio: 'inherit' });

  const mb = (fs.statSync(OUT).size / 1024 / 1024).toFixed(2);
  console.log(`LYRIC_OK ${path.relative(ROOT, OUT)} (${SECONDS}s, ${frames} Bilder, ${mb} MB)`);

  fs.rmSync(work, { recursive: true, force: true });
  app.quit();
}

main().catch((error) => {
  console.error('RENDER_FAIL', error.message);
  app.exit(1);
});
