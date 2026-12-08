'use strict';

/**
 * Schneidet den Trailer aus einer Bildschirmaufnahme.
 *
 *   node marketing/build-trailer-cut.js --source "<aufnahme.mp4>" --music "<track.wav>"
 *
 * Die Aufnahme läuft in 2560×1440; Fensteraufnahmen haben die Windows-Taskleiste
 * unten, die beim Skalieren wegfällt. Beschriftungen liegen auf einem weichen
 * Verlauf (marketing/social/plates/label-scrim.png).
 *
 * Szenen stehen als Liste in SCENES: Start in Sekunden, Dauer, Beschriftung.
 * Ohne Angabe wird die Aufnahme unverändert genutzt.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const FPS = 30;
const SOCIAL = path.join(ROOT, 'marketing', 'social');
const FONT = "'C\\:/Windows/Fonts/segoeuib.ttf'";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = process.argv[i + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

const SOURCE = arg('source', '');
const MUSIC = arg('music', '');
const MUSIC_START = Number(arg('music-start', '30'));
const OUT = path.resolve(ROOT, arg('out', 'marketing/media/trailer-cut-1920x1080.mp4'));
const TITLE = path.join(SOCIAL, 'trailer-title-1920x1080.png');
const END = path.join(SOCIAL, 'trailer-end-1920x1080.png');
const SCRIM = path.join(SOCIAL, 'plates', 'label-scrim.png');

if (!SOURCE || !fs.existsSync(SOURCE)) {
  console.error('build-trailer-cut: --source <aufnahme.mp4> fehlt');
  process.exit(1);
}
if (!MUSIC || !fs.existsSync(MUSIC)) {
  console.error('build-trailer-cut: --music <datei> fehlt');
  process.exit(1);
}

/*
 * start  – Sekunde in der Aufnahme
 * dur    – Länge im fertigen Video
 * window – true: Fensteraufnahme mit Taskleiste (unten 5 % abschneiden)
 */
const SCENES = [
  { src: 'file', start: 0.5, dur: 3.2, label: 'EVERY SERVICE', window: true },
  { clip: 'marketing/media/lyrics-inferno.mp4', dur: 3.2, label: 'LIVE LYRICS' },
  { clip: 'marketing/media/lyrics-synthwave.mp4', dur: 3.2, label: '28 LYRIC STYLES' },
  { clip: 'marketing/media/lyrics-chat.mp4', dur: 3.2, label: 'IN MOTION' },
  { src: 'file', start: 102.0, dur: 3.2, label: 'CUTTER MODE', window: true },
  { src: 'file', start: 156.0, dur: 3.2, label: '16 THEMES', window: true },
];

const TITLE_SECONDS = 1.4;
const END_SECONDS = 3.5;

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}

function labelGraph() {
  return [
    `drawbox=x=88:y=922:w=10:h=86:color=0x5b8cff:t=fill`,
    `drawtext=fontfile=${FONT}:text='LABEL':fontsize=58:fontcolor=white:x=132:y=940`,
  ];
}

function sceneClip(scene, target) {
  const fit = scene.window
    ? 'crop=2560:1368:0:0,scale=1920:1080,setsar=1'
    : 'scale=1920:1080,setsar=1';
  const draw = [
    'drawbox=x=88:y=922:w=10:h=86:color=0x5b8cff:t=fill',
    `drawtext=fontfile=${FONT}:text='${scene.label.replace(/'/g, '')}':fontsize=58:fontcolor=white:x=132:y=940`,
  ].join(',');

  // Fertig gerenderte Szene (z. B. Songtext aus tools/render-lyric-video.js).
  if (scene.clip) {
    ffmpeg([
      '-i', path.resolve(ROOT, scene.clip),
      '-i', SCRIM,
      '-filter_complex', `[0:v]scale=1920:1080,setsar=1,fps=${FPS}[a];[a][1:v]overlay=0:0,${draw}[v]`,
      '-t', String(scene.dur),
      '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
      target,
    ]);
    return;
  }

  // Songtexte unkenntlich machen. Drei Fälle:
  //   blur: [x,y,w,h] – nur dieser Bereich wird weichgezeichnet (Textspalte)
  //   blur: 'all'     – ganze Fläche, weich
  //   blur: 'pixel'   – ganze Fläche grob verpixelt (bei riesiger Typografie ist
  //                     Weichzeichnen wirkungslos, die Buchstaben bleiben lesbar)
  if (scene.blur === 'pixel') {
    const block = Number(arg('lyric-pixel', '26'));
    ffmpeg([
      '-ss', String(scene.start), '-t', String(scene.dur), '-i', SOURCE,
      '-i', SCRIM,
      '-filter_complex',
      `[0:v]${fit},scale=iw/${block}:ih/${block}:flags=neighbor,` +
        `scale=1920:1080:flags=neighbor[soft];` +
        `[soft][1:v]overlay=0:0,${draw}[v]`,
      '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
      target,
    ]);
    return;
  }

  if (scene.blur === 'all') {
    const sigma = Number(arg('lyric-blur', '16'));
    ffmpeg([
      '-ss', String(scene.start), '-t', String(scene.dur), '-i', SOURCE,
      '-i', SCRIM,
      '-filter_complex',
      `[0:v]${fit},gblur=sigma=${sigma * 3.8}[soft];` +
        `[soft][1:v]overlay=0:0,${draw}[v]`,
      '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
      target,
    ]);
    return;
  }

  if (Array.isArray(scene.blur)) {
    const [x, y, w, h] = scene.blur;
    const sigma = Number(arg('lyric-blur', '16'));
    ffmpeg([
      '-ss', String(scene.start), '-t', String(scene.dur), '-i', SOURCE,
      '-i', SCRIM,
      '-filter_complex',
      `[0:v]${fit},split=2[base][soft];` +
        `[soft]crop=${w}:${h}:${x}:${y},gblur=sigma=${sigma}[blurred];` +
        `[base][blurred]overlay=${x}:${y}[mixed];` +
        `[mixed][1:v]overlay=0:0,${draw}[v]`,
      '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
      target,
    ]);
    return;
  }

  ffmpeg([
    '-ss', String(scene.start), '-t', String(scene.dur), '-i', SOURCE,
    '-i', SCRIM,
    '-filter_complex', `[0:v]${fit},fps=${FPS}[a];[a][1:v]overlay=0:0,${draw}[v]`,
    '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
    target,
  ]);
}

function stillClip(image, seconds, target, opts = {}) {
  const frames = Math.round(seconds * FPS);
  const zoom = opts.zoom === false ? '1' : 'min(1+0.0004*on,1.045)';
  ffmpeg([
    '-i', image,
    '-vf', `scale=2400:1350,setsar=1,zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${FPS}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-an',
    target,
  ]);
}

function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanmusic-cut-'));
  const clips = [];

  process.stdout.write('  Titeltafel … ');
  const titleClip = path.join(work, 'title.mp4');
  stillClip(TITLE, TITLE_SECONDS, titleClip, { zoom: false });
  clips.push(titleClip);
  console.log('ok');

  SCENES.forEach((scene, index) => {
    process.stdout.write(`  ${index + 1}/${SCENES.length} ${scene.label} … `);
    const target = path.join(work, `s${String(index).padStart(2, '0')}.mp4`);
    sceneClip(scene, target);
    clips.push(target);
    console.log('ok');
  });

  process.stdout.write('  Abspann … ');
  const endClip = path.join(work, 'end.mp4');
  stillClip(END, END_SECONDS, endClip, { zoom: false });
  clips.push(endClip);
  console.log('ok');

  const total = TITLE_SECONDS + SCENES.reduce((sum, s) => sum + s.dur, 0) + END_SECONDS;
  const graph = clips.map((_, i) => `[${i}:v]`).join('') +
    `concat=n=${clips.length}:v=1:a=0,fade=t=in:st=0:d=0.3,fade=t=out:st=${(total - 0.8).toFixed(2)}:d=0.8[v]`;

  const silent = path.join(work, 'video.mp4');
  ffmpeg([
    ...clips.flatMap((file) => ['-i', file]),
    '-filter_complex', graph,
    '-map', '[v]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    silent,
  ]);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  ffmpeg([
    '-i', silent,
    '-ss', String(MUSIC_START), '-t', total.toFixed(3), '-i', MUSIC,
    '-map', '0:v:0', '-map', '1:a:0',
    '-af', `atrim=duration=${total.toFixed(3)},asetpts=N/SR/TB,loudnorm=I=-14:TP=-1.5:LRA=9,afade=t=in:st=0:d=0.5,afade=t=out:st=${(total - 1.5).toFixed(2)}:d=1.5`,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest', '-movflags', '+faststart',
    OUT,
  ]);

  const mb = (fs.statSync(OUT).size / 1024 / 1024).toFixed(1);
  console.log(`CUT_OK ${path.relative(ROOT, OUT)} (${total.toFixed(1)} s, ${mb} MB)`);
  if (!process.argv.includes('--keep-temp')) fs.rmSync(work, { recursive: true, force: true });
}

main();
