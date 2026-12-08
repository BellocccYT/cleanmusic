'use strict';

/**
 * Baut den 16:9-Trailer aus den Standbildern (1920×1080, H.264 + AAC).
 *
 *   node marketing/build-trailer.js --music "C:\...\track.wav"
 *   node marketing/build-trailer.js --music track.wav --music-start 8 --out release/trailer.mp4
 *
 * Ablauf: jede Tafel bekommt einen langsamen Zoom, die Teile werden überblendet,
 * darunter läuft die Musik (auf -16 LUFS normalisiert, wie YouTube es will).
 *
 * Aufbau: Titel → Startseite → Vollbild-Player → Songtext → Cutter → OBS → Themes
 *         → Rückblick → Abspann. Die Tafeln kommen aus tools/make-trailer-cards.js.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = process.argv[i + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

const MUSIC = arg('music', '');
const MUSIC_START = Number(arg('music-start', '8'));
const SHOTS = path.resolve(ROOT, arg('shots', 'marketing/screenshots'));
const SOCIAL = path.resolve(ROOT, 'marketing/social');
const OUT = path.resolve(ROOT, arg('out', 'marketing/media/trailer-1920x1080.mp4'));
const FPS = Number(arg('fps', '30'));
const SHOT_SECONDS = Number(arg('shot-seconds', '3.2'));

if (!MUSIC) {
  console.error('build-trailer: --music <datei> fehlt');
  process.exit(1);
}
if (!fs.existsSync(MUSIC)) {
  console.error(`build-trailer: ${MUSIC} gibt es nicht`);
  process.exit(1);
}

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}

/** Ein Standbild als Clip mit langsamem Zoom. zoomIn=false zoomt heraus. */
function stillSegment(image, seconds, zoomIn, target) {
  const frames = Math.round(seconds * FPS);
  const zoom = zoomIn ? "min(zoom+0.0004,1.045)" : 'if(lte(zoom,1.0),1.045,max(1.001,zoom-0.0004))';
  ffmpeg([
    '-i', image,
    '-vf',
    `scale=2560:1440,zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${FPS},format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-an',
    target,
  ]);
}

function main() {
  const segments = [
    { image: path.join(SOCIAL, 'trailer-title-1920x1080.png'), seconds: 3.5, zoomIn: true },
    { image: path.join(SHOTS, 'startseite.png'), seconds: SHOT_SECONDS, zoomIn: true },
    { image: path.join(SHOTS, 'vollbild-plattenspieler.png'), seconds: SHOT_SECONDS, zoomIn: false },
    { image: path.join(SHOTS, 'songtext-motion.png'), seconds: SHOT_SECONDS, zoomIn: true },
    { image: path.join(SHOTS, 'cutter-wellenform.png'), seconds: SHOT_SECONDS, zoomIn: false },
    { image: path.join(SHOTS, 'obs-overlay.png'), seconds: SHOT_SECONDS, zoomIn: true },
    { image: path.join(SHOTS, 'themes-raster.png'), seconds: SHOT_SECONDS, zoomIn: false },
    { image: path.join(SHOTS, 'dein-rueckblick.png'), seconds: SHOT_SECONDS, zoomIn: true },
    { image: path.join(SOCIAL, 'trailer-end-1920x1080.png'), seconds: 5, zoomIn: false },
  ];

  for (const segment of segments) {
    if (!fs.existsSync(segment.image)) {
      console.error(`build-trailer: ${segment.image} fehlt`);
      process.exit(1);
    }
  }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanmusic-trailer-'));
  console.log(`bauen in ${work}`);

  const clips = segments.map((segment, index) => {
    const target = path.join(work, `seg${String(index).padStart(2, '0')}.mp4`);
    process.stdout.write(`  Clip ${index + 1}/${segments.length} … `);
    stillSegment(segment.image, segment.seconds, segment.zoomIn, target);
    console.log('ok');
    return { file: target, seconds: segment.seconds };
  });

  // Harte Schnitte statt Überblendungen: Bei zwei Screenshots mit viel Text
  // ergibt eine Blende ein unlesbares Doppelbild. Ein Trailer aus UI-Aufnahmen
  // schneidet; nur Anfang und Ende blenden wir über Schwarz.
  const total = clips.reduce((sum, clip) => sum + clip.seconds, 0);
  const fadeIn = 0.4;
  const fadeOut = 0.7;

  const inputs = clips.flatMap((clip) => ['-i', clip.file]);
  const concat = clips.map((_, index) => `[${index}:v]`).join('') + `concat=n=${clips.length}:v=1:a=0`;
  const graph = `${concat},fade=t=in:st=0:d=${fadeIn},fade=t=out:st=${(total - fadeOut).toFixed(3)}:d=${fadeOut}[v]`;

  const silent = path.join(work, 'video.mp4');
  console.log(`  Zusammensetzen (Gesamt ${total.toFixed(1)} s) …`);
  ffmpeg([
    ...inputs,
    '-filter_complex', graph,
    '-map', '[v]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
    '-r', String(FPS),
    silent,
  ]);

  const fadeOutStart = Math.max(0, total - 3);
  const audio = [
    `atrim=duration=${total.toFixed(3)}`,
    'asetpts=N/SR/TB',
    'loudnorm=I=-14:TP=-1.5:LRA=9',
    'afade=t=in:st=0:d=0.8',
    `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=3`,
  ].join(',');

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  console.log('  Ton und Enddatei …');
  ffmpeg([
    '-i', silent,
    '-ss', String(MUSIC_START), '-t', total.toFixed(3), '-i', MUSIC,
    '-map', '0:v:0', '-map', '1:a:0',
    '-af', audio,
    '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest',
    '-movflags', '+faststart',
    OUT,
  ]);

  const mb = (fs.statSync(OUT).size / 1024 / 1024).toFixed(1);
  console.log(`TRAILER_OK ${path.relative(ROOT, OUT)} (${total.toFixed(1)} s, ${mb} MB)`);
  if (!process.argv.includes('--keep-temp')) {
    fs.rmSync(work, { recursive: true, force: true });
  } else {
    console.log(`Temp-Ordner: ${work}`);
  }
}

main();
