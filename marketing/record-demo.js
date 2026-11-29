'use strict';

// Aufnahme-Modus fuer die Promo-Aufnahmen.
//
//   node_modules\.bin\electron marketing\record-demo.js
//   node_modules\.bin\electron marketing\record-demo.js --online   (fuer den Cutter-Shot)
//   node_modules\.bin\electron marketing\record-demo.js --fresh    (Profil neu aufsetzen)
//
// Startet die echte App mit einem Wegwerf-Profil, damit keine eigenen Playlists,
// Verlaufsdaten oder Konten im Bild landen, und legt daneben einen Ordner mit
// selbst erzeugter Demo-Musik an (eigene Komposition, keine fremden Rechte).
//
// Standardmaessig ist das Netz gesperrt: keine Katalog-Cover, keine fremden
// Bilder. Fuer den Cutter-Shot brauchst du echte freie Musik mit Lizenz - dafuer
// einmal mit --online starten.

const { app, BrowserWindow, shell, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const W = 1920;
const H = 1080;

const args = new Set(process.argv.slice(1).filter((a) => a.startsWith('--')));
const ONLINE = args.has('--online');
const FRESH = args.has('--fresh');
const CHECK = args.has('--check'); // kurz starten, ein Bild sichern, beenden

const PROFILE = path.join(app.getPath('temp'), 'cleanmusic-record-demo');
const DEMO_DIR = path.join(app.getPath('temp'), 'cleanmusic-demo-musik');

if (FRESH && fs.existsSync(PROFILE)) fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });
app.setPath('userData', PROFILE);

// --- Demo-Musik -------------------------------------------------------------
// Vier kurze Stuecke, nur aus Sinus-Toenen und einem Klick gebaut: eigene
// Aufnahme, keine Lizenz fremder Werke noetig.

const TRACKS = [
  { file: 'Nachtfahrt.wav', bpm: 92, root: 146.83, chord: [1, 1.25, 1.5] },
  { file: 'Zweite Spur.wav', bpm: 110, root: 174.61, chord: [1, 1.2, 1.5] },
  { file: 'Halbe Achtel.wav', bpm: 76, root: 130.81, chord: [1, 1.5, 2] },
  { file: 'Letzter Zug.wav', bpm: 128, root: 196.0, chord: [1, 1.25, 1.6] },
];

function demoWav({ bpm, root, chord }, seconds = 20) {
  const rate = 44100;
  const frames = rate * seconds;
  const buf = Buffer.alloc(44 + frames * 2);
  const beat = 60 / bpm;

  for (let i = 0; i < frames; i += 1) {
    const t = i / rate;
    const bar = Math.floor(t / (beat * 4));
    const step = (bar % 2 === 0 ? 1 : 1.122) * root; // zwei Akkorde im Wechsel
    let v = 0;
    for (let k = 0; k < chord.length; k += 1) {
      v += Math.sin(2 * Math.PI * step * chord[k] * t + k) / (k + 2.2);
    }
    // weicher Puls auf der Eins und eine leise Achtel im Hintergrund
    const inBeat = t % beat;
    const pulse = Math.exp(-inBeat * 9) * 0.5;
    const click = Math.exp(-(t % (beat / 2)) * 60) * 0.08;
    const fade = Math.min(1, t / 0.8) * Math.min(1, (seconds - t) / 1.2);
    const sample = Math.max(-1, Math.min(1, (v * 0.22 + pulse * 0.25 + click) * fade));
    buf.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + frames * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(frames * 2, 40);
  return buf;
}

function writeDemoMusic() {
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  for (const track of TRACKS) {
    const target = path.join(DEMO_DIR, track.file);
    if (fs.existsSync(target)) continue;
    fs.writeFileSync(target, demoWav(track));
  }
}

// --- Window -----------------------------------------------------------------

function main() {
  writeDemoMusic();

  if (!ONLINE) {
    // Alles ausser der eigenen Datei blocken: keine Katalog-Cover, keine Fremdbilder.
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_d, done) => done({ cancel: true }));
  }

  const win = new BrowserWindow({
    width: W,
    height: H,
    show: true,
    frame: true,
    backgroundColor: '#080a0e',
    title: 'CleanMusic - Aufnahme-Modus',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });

  win.once('ready-to-show', () => {
    win.setContentSize(W, H);
    win.focus();
  });

  win.webContents.on('did-finish-load', async () => {
    try {
      await win.webContents.executeJavaScript(`(() => {
        document.querySelector('#onboarding')?.setAttribute('hidden', '');
        window.CleanMusic?.setTheme?.('nacht');
        return true;
      })()`);
    } catch (err) {
      console.error('UI-Vorbereitung:', err.message);
    }
    shell.openPath(DEMO_DIR);
    if (CHECK) {
      // capturePage liefert gelegentlich einen leeren Frame, wenn das Fenster
      // noch nicht gezeichnet hat - deshalb warten und mehrfach versuchen.
      let image;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await new Promise((r) => setTimeout(r, attempt ? 700 : 1500));
        image = await win.webContents.capturePage();
        if (!image.isEmpty()) break;
      }
      const out = path.join(app.getPath('temp'), 'cleanmusic-record-demo-check.png');
      if (!image || image.isEmpty()) {
        console.log('CHECK_FAIL leerer Frame');
        app.exit(1);
        return;
      }
      fs.writeFileSync(out, image.toPNG());
      console.log(`CHECK_OK ${out}`);
      app.quit();
      return;
    }
    console.log('');
    console.log('AUFNAHME-MODUS');
    console.log(`  Profil:      ${PROFILE}`);
    console.log(`  Demo-Musik:  ${DEMO_DIR}`);
    console.log(`  Netz:        ${ONLINE ? 'offen (Cutter-Shot)' : 'gesperrt (keine fremden Bilder)'}`);
    console.log('');
    console.log('  So aufnehmen:');
    console.log('   1. Lokale Musik > Ordner hinzufuegen > den geoeffneten Demo-Ordner waehlen.');
    console.log('   2. Titel abspielen, Theme und Stil wie im Bildplan einstellen.');
    console.log('   3. OBS: Fensteraufnahme, 60 fps, keine Desktop-Audio-Ausgabe.');
    console.log('');
    console.log('  Profil bleibt zwischen den Starts erhalten. --fresh setzt es zurueck.');
    console.log('');
  });

  win.loadFile(path.join(ROOT, 'renderer', 'index.html'));
}

app.whenReady().then(main);
app.on('window-all-closed', () => app.quit());
