'use strict';

/**
 * Renders real screenshots of a songtext motion style (default: inferno)
 * without a song: tools/lyric-preview.html loads lyric-stage.css + the real
 * stage scripts and shows one line at a fixed time.
 *
 *   node_modules\.bin\electron.cmd tools\shoot-lyric.js
 *
 * Writes the picker thumbnail (640 × 360) and the docs screenshots
 * (1920 × 1080 and 430 × 900). Not part of the app build.
 */

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const STYLE = process.env.CM_LYRIC_STYLE || 'inferno';
// Names and sample lines per style: the tape label, the polaroid caption and
// the VHS OSD read them too.
const STYLE_TEXT = {
  film: 'Set the night on fire',
  tape: 'Set the night on fire',
  polaroid: 'Set my heart on fire',
  vhs: 'Set the night on fire',
  snowglobe: 'Let it snow tonight',
};
const STYLE_TITLE = {
  film: 'Filmstreifen',
  tape: 'Kassette',
  polaroid: 'Polaroid',
  vhs: 'VHS',
  snowglobe: 'Schneekugel',
};
const SAMPLE = STYLE_TEXT[STYLE] || 'Burn the night';
const TITLE = STYLE_TITLE[STYLE] || 'CleanMusic';
// Some styles finish their word animations late (delays up to 2.4 s); give a
// caller the option to wait longer before the shot.
const SETTLE = Math.max(300, Number(process.env.CM_LYRIC_WAIT) || 900);

const SHOTS = [
  {
    dir: 'renderer/assets/lyric-styles',
    file: `${STYLE}.png`,
    width: 640,
    height: 360,
    query: { text: SAMPLE, next: 'Lightning in my veins', at: 2.1 },
  },
  {
    dir: 'docs/images/lyrics',
    file: `${STYLE}-1920x1080.png`,
    width: 1920,
    height: 1080,
    query: { text: 'Set the night on fire', next: 'Lightning in my veins', at: 2.6 },
  },
  {
    dir: 'docs/images/lyrics',
    file: `${STYLE}-430x900.png`,
    width: 430,
    height: 900,
    query: { text: 'Set my heart on fire', next: 'Lightning in my veins', at: 2.6 },
  },
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Destroying one window between shots must not quit the app.
app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  for (const shot of SHOTS) {
    const win = new BrowserWindow({
      width: shot.width,
      height: shot.height,
      useContentSize: true,
      frame: false,
      show: true,
      backgroundColor: '#000000',
      webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false },
    });
    win.setContentSize(shot.width, shot.height);
    try {
      await win.loadFile(path.join(ROOT, 'tools', 'lyric-preview.html'), {
        query: Object.assign({ style: STYLE, title: TITLE }, shot.query),
      });
      // Fonts first (refit runs on load), then a settled frame.
      await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => window.CMLyricStage.refit()) : null');
      await wait(SETTLE);
      const image = await win.webContents.capturePage();
      const target = path.join(ROOT, shot.dir, shot.file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, image.toPNG());
      console.log(`shot ${path.relative(ROOT, target)} (${shot.width}×${shot.height})`);
    } finally {
      win.destroy();
    }
  }
  app.quit();
});
