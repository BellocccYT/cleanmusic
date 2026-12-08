'use strict';

/**
 * Kurzer, schneller Trailer: harte Schnitte im Takt, jede Szene mit einer
 * Beschriftung. Gedacht für itch.io, YouTube und alles, wo es in den ersten
 * Sekunden zur Sache gehen muss.
 *
 *   node marketing/build-trailer-hype.js --music "C:\...\track.wav"
 *   node marketing/build-trailer-hype.js --music track.wav --music-start 30 --bpm 128 --lang de
 *
 * Anders als build-trailer.js (ruhig, 30 s) arbeitet diese Fassung mit dem
 * Tempo der Musik: die Szenenlängen sind Beats, nicht Sekunden.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const FPS = 30;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = process.argv[i + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

const MUSIC = arg('music', '');
const MUSIC_START = Number(arg('music-start', '30'));
const LANG = arg('lang', 'en') === 'de' ? 'de' : 'en';
const OUT = path.resolve(ROOT, arg('out', 'marketing/media/trailer-hype-1920x1080.mp4'));
const SHOTS = path.resolve(ROOT, 'marketing/screenshots');
const SOCIAL = path.resolve(ROOT, 'marketing/social');
const LYRICS = path.resolve(ROOT, 'docs/images/lyrics');
const FONT = "'C\\:/Windows/Fonts/segoeuib.ttf'";

if (!MUSIC || !fs.existsSync(MUSIC)) {
  console.error('build-trailer-hype: --music <datei> fehlt oder existiert nicht');
  process.exit(1);
}

/* ---------------------------------------------------------------- Tempo --- */

/** Grobe Tempo-Schätzung über die Energie-Hüllkurve (Onset-Autokorrelation). */
function detectBpm(file, start, seconds) {
  const raw = execFileSync(
    'ffmpeg',
    ['-hide_banner', '-loglevel', 'error', '-ss', String(start), '-t', String(seconds), '-i', file,
      '-ac', '1', '-ar', '11025', '-f', 's16le', '-'],
    { maxBuffer: 256 * 1024 * 1024 },
  );
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
  const frame = 256;
  const env = [];
  for (let i = 0; i + frame < pcm.length; i += frame) {
    let sum = 0;
    for (let j = 0; j < frame; j++) {
      const v = pcm[i + j] / 32768;
      sum += v * v;
    }
    env.push(Math.sqrt(sum / frame));
  }
  const onset = env.map((v, i) => (i ? Math.max(0, v - env[i - 1]) : 0));
  const rate = 11025 / frame;
  let best = { lag: 0, score: -1 };
  for (let lag = Math.round(rate * 0.3); lag <= Math.round(rate * 1.2); lag++) {
    let score = 0;
    for (let i = 0; i + lag < onset.length; i++) score += onset[i] * onset[i + lag];
    if (score > best.score) best = { lag, score };
  }
  let bpm = best.lag ? 60 / (best.lag / rate) : 120;
  while (bpm < 80) bpm *= 2;
  while (bpm > 170) bpm /= 2;
  return Math.round(bpm);
}

/* ---------------------------------------------------------------- Szenen --- */

const LABELS = {
  en: {
    title: '',
    service: 'EVERY SERVICE, ONE WINDOW',
    preview: '30-SECOND PREVIEWS',
    full: 'FULLSCREEN PLAYER',
    lyrics: '28 LYRIC STYLES',
    music: 'CC0 / CC BY MUSIC',
    credits: 'CREDITS INCLUDED',
    obs: 'OBS OVERLAY',
    themes: '16 THEMES',
    vinyl: 'VINYL & VISUALISER',
    end: '',
  },
  de: {
    title: '',
    service: 'ALLE DIENSTE, EIN FENSTER',
    preview: '30-SEKUNDEN-VORSCHAU',
    full: 'VOLLBILD-PLAYER',
    lyrics: '28 SONGTEXT-STILE',
    music: 'CC0-/CC-BY-MUSIK',
    credits: 'CREDIT INKLUSIVE',
    obs: 'OBS-OVERLAY',
    themes: '16 THEMES',
    vinyl: 'PLATTE & VISUALIZER',
    end: '',
  },
};

// Die Songtext-Stile liegen als 1920×1080-Renderings in docs/images/lyrics
// (erzeugt von tools/shoot-lyric.js). Reihenfolge: kräftige Farbwechsel.
const LYRIC_STYLES = [
  { file: 'inferno-1920x1080.png', en: 'INFERNO', de: 'INFERNO' },
  { file: 'synthwave-1920x1080.png', en: 'SYNTHWAVE', de: 'SYNTHWAVE' },
  { file: 'glitch-1920x1080.png', en: 'GLITCH', de: 'STÖRUNG' },
  { file: 'story-1920x1080.png', en: 'STORYBOOK', de: 'BILDERBOGEN' },
  { file: 'cards-1920x1080.png', en: 'CARDS', de: 'KARTEN' },
];

// UI-Screenshots liegen als „Platten" vor (gerahmt auf Markenhintergrund,
// erzeugt von tools/make-trailer-plates.js). Songtext-Stile bleiben randlos.
const PLATES = path.join(SOCIAL, 'plates');

function scenes() {
  const L = LABELS[LANG];
  const styles = LYRIC_STYLES.map((style) => ({
    image: path.join(LYRICS, style.file),
    beats: 2,
    label: style[LANG],
  }));

  return [
    { image: path.join(SOCIAL, 'trailer-title-1920x1080.png'), beats: 4, label: L.title },
    { image: path.join(PLATES, 'startseite.png'), beats: 2, label: L.service },
    { image: path.join(PLATES, 'vollbild-plattenspieler.png'), beats: 2, label: L.full },
    { image: path.join(PLATES, 'songtext-motion.png'), beats: 2, label: L.lyrics },
    ...styles,
    { image: path.join(PLATES, 'cutter-wellenform.png'), beats: 2, label: L.music },
    { image: path.join(PLATES, 'obs-overlay.png'), beats: 2, label: L.obs },
    { image: path.join(PLATES, 'themes-raster.png'), beats: 2, label: L.themes },
    { image: path.join(SOCIAL, 'trailer-end-1920x1080.png'), beats: 6, label: L.end },
  ];
}

/* ---------------------------------------------------------------- Render --- */

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}

function buildScene(scene, seconds, zoomIn, target) {
  const frames = Math.max(2, Math.round(seconds * FPS));
  const zoom = zoomIn ? 'min(zoom+0.0012,1.10)' : 'if(lte(zoom,1.0),1.10,max(1.001,zoom-0.0012))';
  const filters = [];

  filters.push('scale=2560:1440');
  filters.push(`zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${FPS}`);

  if (scene.label) {
    filters.push('drawbox=x=88:y=922:w=10:h=86:color=0x5b8cff:t=fill');
    filters.push(
      `drawtext=fontfile=${FONT}:text='${scene.label.replace(/'/g, '')}':fontsize=58:fontcolor=white:x=132:y=940`,
    );
  }

  const inputs = ['-i', scene.image];
  let graph = filters.join(',');
  if (scene.label) {
    // Weicher Verlauf statt harter Kante: label-scrim.png liegt über dem Bild.
    inputs.push('-i', path.join(SOCIAL, 'plates', 'label-scrim.png'));
    graph = `[0:v]${filters.slice(0, 2).join(',')}[bg];[bg][1:v]overlay=0:0,${filters.slice(2).join(',')}[v]`;
    ffmpeg([...inputs, '-filter_complex', graph, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-an', target]);
    return;
  }

  ffmpeg([...inputs, '-vf', graph, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-an', target]);
}

function main() {
  const list = scenes();
  for (const scene of list) {
    if (!fs.existsSync(scene.image)) {
      console.error(`build-trailer-hype: ${scene.image} fehlt`);
      process.exit(1);
    }
  }

  const bpm = Number(arg('bpm', '0')) || detectBpm(MUSIC, MUSIC_START, 60);
  const beat = 60 / bpm;
  const total = list.reduce((sum, scene) => sum + scene.beats * beat, 0);
  console.log(`Tempo: ${bpm} BPM · ${list.length} Szenen · ${total.toFixed(1)} s`);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanmusic-hype-'));
  const clips = list.map((scene, index) => {
    const seconds = scene.beats * beat;
    const target = path.join(work, `s${String(index).padStart(2, '0')}.mp4`);
    process.stdout.write(`  ${index + 1}/${list.length} ${scene.label || '(Tafel)'} … `);
    buildScene(scene, seconds, index % 2 === 0, target);
    console.log('ok');
    return target;
  });

  const graph = clips.map((_, i) => `[${i}:v]`).join('') + `concat=n=${clips.length}:v=1:a=0[v]`;
  const silent = path.join(work, 'video.mp4');
  ffmpeg([
    ...clips.flatMap((file) => ['-i', file]),
    '-filter_complex', graph,
    '-map', '[v]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    silent,
  ]);

  const audio = [
    `atrim=duration=${total.toFixed(3)}`,
    'asetpts=N/SR/TB',
    'loudnorm=I=-14:TP=-1.5:LRA=9',
    'afade=t=in:st=0:d=0.4',
    `afade=t=out:st=${Math.max(0, total - 1.2).toFixed(3)}:d=1.2`,
  ].join(',');

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  ffmpeg([
    '-i', silent,
    '-ss', String(MUSIC_START), '-t', total.toFixed(3), '-i', MUSIC,
    '-map', '0:v:0', '-map', '1:a:0',
    '-af', audio,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest', '-movflags', '+faststart',
    OUT,
  ]);

  const mb = (fs.statSync(OUT).size / 1024 / 1024).toFixed(1);
  console.log(`HYPE_OK ${path.relative(ROOT, OUT)} (${total.toFixed(1)} s, ${mb} MB, ${bpm} BPM)`);
  if (!process.argv.includes('--keep-temp')) fs.rmSync(work, { recursive: true, force: true });
}

main();
