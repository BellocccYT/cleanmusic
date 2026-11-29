'use strict';

// Kurzfassung fuer Shorts/Reels/TikTok - ca. 17 s, mit Motion-Lyrics.
//
//   node marketing/build-short.js --source "C:\...\aufnahme.mp4" --stills
//   node marketing/build-short.js --source "C:\...\aufnahme.mp4"
//
// Grundsaetze:
//   1. Die Stimme bleibt unbearbeitet. Kein Highpass, kein Rauschfilter,
//      keine Loudnorm - nur ein linearer Faktor und ein Spitzenbegrenzer.
//   2. Bilder: 4:5-Karte auf gestaltetem Hintergrund. Die Startseite kommt aus
//      marketing/screenshots/ (Demo-Inhalt, keine Plugin-Chips, keine fremden
//      Cover), alles andere aus der Bildschirmaufnahme.
//   3. Uebergaenge zwischen den Abschnitten sind kurze Kreuzblenden waehrend
//      der Sprechpausen - der Ton bleibt dabei unberuehrt.

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MEDIA = path.join(__dirname, 'media');
const WORK = path.join(os.tmpdir(), 'cleanmusic-short');

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};

const SOURCE = arg('source', '');
const VOICE = arg('voice', path.join(os.homedir(), 'Documents', 'Audioaufzeichnungen', 'Aufzeichnung (72).m4a'));
const TRACK = arg('track', path.join(MEDIA, 'music-sugarsweet.wav'));
const OUT = arg('out', path.join(MEDIA, 'short-de-v3.mp4'));
const STILLS = args.includes('--stills');

if (!SOURCE || !fs.existsSync(SOURCE)) {
  console.error('Fehlt: --source "<aufnahme.mp4>"');
  process.exit(1);
}
fs.mkdirSync(WORK, { recursive: true });

const W = 1080;
const H = 1920;
const FPS = 30;
const GAP = 0.30;
const LEAD = 0.30;
const TAIL = 0.45;
const TRANS = 0.14; // Kreuzblende zwischen den Abschnitten

const CARD = { w: 1080, h: 1350, y: 250 };
const HOME = path.join(__dirname, 'screenshots', 'startseite.png');

// --- Aufbau -----------------------------------------------------------------

const BEATS = [
  {
    id: 'setup',
    from: 0.42,
    to: 2.60,
    trans: null,
    shots: [{ image: HOME, crop: { x: 0, y: 0, w: 864, h: 1080 }, pan: 60 }],
    caption: [{ at: 0.42, lines: ['Deine Musik liegt', 'über {fünf Apps} verteilt.'] }],
  },
  {
    id: 'ort',
    from: 3.46,
    to: 5.28,
    trans: 'fade',
    shots: [{ image: HOME, crop: { x: 760, y: 0, w: 864, h: 1080 }, pan: -60 }],
    caption: [{ at: 3.46, lines: ['CleanMusic sammelt sie', 'an {einem Ort.}'] }],
  },
  {
    id: 'lyrics',
    from: 10.28,
    to: 12.78,
    trans: 'fade',
    shots: [{ src: 3.2, crop: { x: 700, y: 0, w: 1152, h: 1440 }, pan: 40 }],
    caption: [{ at: 10.28, lines: ['Alles in {einem Fenster.}'] }],
  },
  {
    id: 'lizenz',
    from: 13.44,
    to: 18.29,
    trans: 'fade',
    shots: [
      { src: 124.2, crop: { x: 520, y: 0, w: 1152, h: 1440 }, pan: 40 },
      { src: 128.2, crop: { x: 760, y: 0, w: 1152, h: 1440 }, pan: -40 },
    ],
    caption: [
      { at: 13.44, lines: ['Und für Videos:', 'freie Musik mit {Lizenz}'] },
      { at: 16.97, lines: ['und {fertigem Credit.}'] },
    ],
  },
  {
    id: 'cta',
    from: 25.74,
    to: 29.68,
    trans: 'fade',
    shots: [{ src: 259.0, crop: { x: 700, y: 0, w: 1152, h: 1440 }, pan: 36 }],
    caption: [
      { at: 25.74, lines: ['{Kostenlos,}'] },
      { at: 26.74, lines: ['kein Konto wird', 'benötigt.'] },
      { at: 28.06, lines: ['{Link} in der Bio.'] },
    ],
  },
];

// --- Zeitachse --------------------------------------------------------------

let cursor = LEAD;
BEATS.forEach((beat, i) => {
  beat.out = cursor;
  beat.offset = beat.out - beat.from;
  beat.dur = Math.round((beat.to - beat.from) * 1000) / 1000;
  beat.shots.forEach((shot, k) => {
    shot.dur = beat.dur / beat.shots.length;
    shot.start = cursor + shot.dur * k;
  });
  cursor += beat.dur + (i < BEATS.length - 1 ? GAP : TAIL);
});
const TOTAL = Math.round(cursor * 1000) / 1000;

// Vorlauf, Pausen und Nachlauf gehoeren ins Bild, sonst laufen Bild und Ton
// auseinander bzw. das Video endet vor dem Ton.
BEATS[0].shots[0].dur += LEAD;
BEATS.forEach((beat, i) => {
  beat.shots.at(-1).dur += i < BEATS.length - 1 ? GAP : TAIL;
  beat.visualDur = beat.shots.reduce((sum, s) => sum + s.dur, 0);
  // Die Kreuzblende verbraucht das Ende des vorherigen Abschnitts
  if (i < BEATS.length - 1 && BEATS[i + 1].trans) beat.shots.at(-1).dur += TRANS;
});

const CAPTIONS = BEATS.flatMap((b) => b.caption.map((c) => ({ t: c.at + b.offset, lines: c.lines })));

function ffmpeg(argv, opts = {}) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...argv], { stdio: 'inherit', ...opts });
}

function loudness(file) {
  const r = spawnSync('ffmpeg', ['-v', 'info', '-i', file, '-af', 'loudnorm=print_format=json', '-f', 'null', 'NUL'], {
    encoding: 'utf8',
  });
  const text = `${r.stderr || ''}${r.stdout || ''}`;
  return {
    i: Number((text.match(/"input_i"\s*:\s*"(-?[\d.]+)"/) || [])[1]),
    tp: Number((text.match(/"input_tp"\s*:\s*"(-?[\d.]+)"/) || [])[1]),
  };
}

// --- Hintergrund ------------------------------------------------------------

const BG = path.join(WORK, 'bg.png');

function buildBackground() {
  if (fs.existsSync(BG)) return;
  ffmpeg([
    '-f', 'lavfi', '-i', `gradients=s=${W}x${H}:c0=0x121a29:c1=0x04060a:x0=0:y0=0:x1=0:y1=${H}`,
    '-vf', 'drawgrid=w=60:h=60:t=1:c=white@0.018',
    '-frames:v', '1', BG,
  ]);
}

// --- Stimme -----------------------------------------------------------------

function buildVoice() {
  const parts = BEATS.map((beat, i) => {
    const file = path.join(WORK, `vo-${i}.wav`);
    ffmpeg(['-i', VOICE, '-ss', String(beat.from), '-to', String(beat.to), '-ar', '48000', '-ac', '1', file]);
    return file;
  });

  const silence = (seconds, name) => {
    const file = path.join(WORK, name);
    ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(seconds), '-ar', '48000', file]);
    return file;
  };

  const list = [silence(LEAD, 'sil-lead.wav')];
  parts.forEach((file, i) => {
    list.push(file);
    list.push(silence(i === parts.length - 1 ? TAIL : GAP, `sil-${i}.wav`));
  });

  const concat = path.join(WORK, 'vo-concat.txt');
  fs.writeFileSync(concat, list.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
  const out = path.join(WORK, 'vo-take.wav');
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', concat, '-ar', '48000', '-ac', '1', out]);
  return out;
}

// --- Mischung ---------------------------------------------------------------

function buildMix(vo) {
  const bed = path.join(WORK, 'bed.wav');
  ffmpeg([
    '-ss', '1.0', '-t', String(TOTAL), '-i', TRACK,
    '-af', `afade=t=in:st=0:d=0.25,afade=t=out:st=${(TOTAL - 1.6).toFixed(2)}:d=1.4`,
    '-ar', '48000', '-ac', '1', bed,
  ]);

  const { i: voI } = loudness(vo);
  const { i: bedI } = loudness(bed);
  const voGain = Math.pow(10, (-16 - voI) / 20);
  const bedGain = Math.pow(10, (-34 - bedI) / 20);

  const mix = path.join(WORK, 'mix.wav');
  ffmpeg([
    '-i', vo, '-i', bed,
    '-filter_complex',
    [
      `[0:a]volume=${voGain.toFixed(3)}[vo]`,
      `[1:a]volume=${bedGain.toFixed(3)}[bed]`,
      '[bed][vo]sidechaincompress=threshold=0.02:ratio=4:attack=12:release=260[duck]',
      '[vo][duck]amix=inputs=2:normalize=0[m]',
    ].join(';'),
    '-map', '[m]', '-ar', '48000', '-ac', '2', mix,
  ]);

  const { i: mixI } = loudness(mix);
  const gain = Math.pow(10, (-16 - mixI) / 20);
  const final = path.join(WORK, 'mix-final.wav');
  ffmpeg([
    '-i', mix,
    '-af', `volume=${gain.toFixed(3)},alimiter=limit=0.84:level=0:attack=5:release=60`,
    '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s24le', final,
  ]);
  const check = loudness(final);
  console.log(`  Stimme ${voI.toFixed(1)} LUFS · Musik ${bedI.toFixed(1)} · ${check.i.toFixed(1)} LUFS / ${check.tp.toFixed(1)} dBTP`);
  return final;
}

// --- Bilder -----------------------------------------------------------------

function shotFilter(shot, asImage) {
  const { x, y, w, h } = shot.crop;
  const pan = shot.pan || 0;
  const hold = Math.max(0, shot.dur - (shot.srcDur || shot.dur));
  const pad = hold > 0.01 ? `,tpad=stop_mode=clone:stop_duration=${hold.toFixed(3)}` : '';
  const xExpr = pan ? `${pan > 0 ? Math.round((CARD.w * 0.1) / 2) : 0}+${Math.abs(pan)}*t/${shot.dur.toFixed(3)}` : null;
  const card =
    `scale=${CARD.w}:${CARD.h},setsar=1,` +
    `drawbox=x=0:y=0:w=${CARD.w}:h=${CARD.h}:color=white@0.10:t=2[c]`;

  if (asImage) {
    // Standbild: erst auf 1,1-fach skalieren, dann in der Karte verschieben
    const big = { w: Math.round(CARD.w * 1.1), h: Math.round(CARD.h * 1.1) };
    const px = xExpr === null ? Math.round((big.w - CARD.w) / 2) : `${Math.round((big.w - CARD.w) / 2 - 40)}+80*t/${shot.dur.toFixed(3)}`;
    return (
      `[1:v]crop=${w}:${h}:${x}:${y},scale=${big.w}:${big.h},` +
      `crop=${CARD.w}:${CARD.h}:${px}:${Math.round((big.h - CARD.h) / 2)},${card};` +
      `[0:v][c]overlay=0:${CARD.y}:shortest=1,format=yuv420p[v]`
    );
  }

  const cropX = xExpr === null ? String(x) : `${x}+${pan}*t/${shot.dur.toFixed(3)}`;
  return `[1:v]crop=${w}:${h}:${cropX}:${y}${pad},${card};` +
    `[0:v][c]overlay=0:${CARD.y}:shortest=1,format=yuv420p[v]`;
}

function renderShotClip(beat, shot, index) {
  const file = path.join(WORK, `clip-${beat.id}-${index}.mp4`);
  const asImage = Boolean(shot.image);
  const input = asImage ? ['-loop', '1', '-t', String(shot.dur), '-i', shot.image] : ['-ss', String(shot.src), '-t', String(shot.srcDur || shot.dur), '-i', SOURCE];
  ffmpeg([
    '-loop', '1', '-t', String(shot.dur), '-i', BG,
    ...input,
    '-filter_complex', shotFilter(shot, asImage),
    '-map', '[v]', '-t', String(shot.dur), '-r', String(FPS),
    '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', file,
  ]);
  return file;
}

function renderStills() {
  buildBackground();
  const files = [];
  BEATS.forEach((beat) => {
    beat.shots.forEach((shot, i) => {
      const file = path.join(WORK, `still-${beat.id}-${i}.png`);
      const asImage = Boolean(shot.image);
      const input = asImage ? ['-loop', '1', '-t', String(shot.dur), '-i', shot.image] : ['-ss', String(shot.src), '-i', SOURCE];
      ffmpeg([
        '-loop', '1', '-t', String(shot.dur), '-i', BG,
        ...input,
        '-filter_complex', shotFilter(shot, asImage),
        '-map', '[v]', '-frames:v', '1', file,
      ]);
      files.push(file);
    });
  });
  ffmpeg([
    ...files.flatMap((f) => ['-i', f]),
    '-filter_complex', `${files.map((_, i) => `[${i}:v]`).join('')}hstack=inputs=${files.length}`,
    path.join(WORK, 'stills.png'),
  ]);
  console.log(`STILLS_OK ${path.join(WORK, 'stills.png')}`);
}

function renderVideo() {
  buildBackground();
  // 1. Je Abschnitt einen Clip bauen (mehrere Shots intern hart geschnitten)
  const beatClips = BEATS.map((beat) => {
    const shots = beat.shots.map((shot, i) => renderShotClip(beat, shot, i));
    if (shots.length === 1) return shots[0];
    const file = path.join(WORK, `beat-${beat.id}.mp4`);
    const list = path.join(WORK, `beat-${beat.id}.txt`);
    fs.writeFileSync(list, shots.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
    ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', file]);
    return file;
  });

  // 2. Kreuzblenden zwischen den Abschnitten, Offsets liegen in den Pausen
  const inputs = beatClips.flatMap((f) => ['-i', f]);
  const parts = [];
  let prev = '[0:v]';
  let offset = 0;
  beatClips.forEach((_, i) => {
    if (i === 0) return;
    offset += BEATS[i - 1].visualDur;
    const out = i === beatClips.length - 1 ? '[v]' : `[x${i}]`;
    const type = BEATS[i].trans || 'fade';
    parts.push(`${prev}[${i}:v]xfade=transition=${type}:duration=${TRANS}:offset=${offset.toFixed(3)}${out}`);
    prev = out;
  });

  const file = path.join(WORK, 'video.mp4');
  ffmpeg([
    ...inputs,
    '-filter_complex', parts.join(';'),
    '-map', '[v]', '-t', String(TOTAL), '-r', String(FPS),
    '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', file,
  ]);
  return file;
}

// --- Untertitel -------------------------------------------------------------

const assTime = (sec) => {
  const t = Math.max(0, sec);
  const cs = Math.round((t - Math.floor(t)) * 100);
  return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(
    Math.floor(t % 60)
  ).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
};

function buildAss() {
  const TEAL = '{\\c&H00C0E035&}';
  const WHITE = '{\\c&H00FFFFFF&}';

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Line,Segoe UI Black,76,&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,-1,0,0,0,100,100,-1,0,1,7,0,1,56,56,1846,1
Style: Mark,Segoe UI Black,132,&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,-1,0,0,0,100,100,-3,0,1,10,0,5,56,56,0,1
Style: Url,Segoe UI,42,&H00D2DAE6,&H00FFFFFF,&H00101010,&H00000000,0,0,0,0,100,100,2,0,1,5,0,5,56,56,0,1
Style: Brand,Segoe UI Black,42,&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,-1,0,0,0,100,100,3,0,1,6,0,7,56,56,96,1
Style: Hint,Segoe UI,34,&H008A93A3,&H00FFFFFF,&H00101010,&H00000000,0,0,0,0,100,100,0,0,1,4,0,5,56,56,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events = [];
  events.push(`Dialogue: 2,${assTime(0)},${assTime(TOTAL)},Brand,,0,0,0,,{\\fad(300,0)}CleanMusic`);

  CAPTIONS.forEach((cap, i) => {
    const to = i + 1 < CAPTIONS.length ? CAPTIONS[i + 1].t : TOTAL;
    const text = cap.lines.join('\\N').replace(/\{([^}]+)\}/g, `${TEAL}$1${WHITE}`);
    events.push(
      `Dialogue: 1,${assTime(cap.t)},${assTime(to)},Line,,0,0,0,,{\\an1\\pos(56,1690)\\fad(110,60)\\p1\\c&H00C0E035&}m 0 0 l 96 0 l 96 7 l 0 7{\\p0}`
    );
    events.push(
      `Dialogue: 1,${assTime(cap.t)},${assTime(to)},Line,,0,0,0,,{\\an1\\pos(56,1846)\\fad(110,60)\\move(56,1872,56,1846,0,180)}${text}`
    );
  });

  const cta = BEATS[BEATS.length - 1];
  events.push(`Dialogue: 2,${assTime(cta.out + 0.4)},${assTime(TOTAL)},Mark,,0,0,0,,{\\an5\\pos(${W / 2},820)\\fad(220,0)}CleanMusic`);
  events.push(
    `Dialogue: 2,${assTime(cta.out + 1.5)},${assTime(TOTAL)},Url,,0,0,0,,{\\an5\\pos(${W / 2},930)\\fad(220,0)}github.com/BellocccYT/cleanmusic`
  );
  events.push(
    `Dialogue: 2,${assTime(cta.out + 2.0)},${assTime(TOTAL)},Hint,,0,0,0,,{\\an5\\pos(${W / 2},1110)\\fad(220,0)}Inoffiziell · nicht verbunden mit den genannten Diensten`
  );

  const file = path.join(WORK, 'captions.ass');
  fs.writeFileSync(file, header + events.join('\n') + '\n', 'utf8');
  return file;
}

// --- Lauf -------------------------------------------------------------------

if (STILLS) {
  console.log(`  Laenge ${TOTAL} s`);
  renderStills();
  process.exit(0);
}

console.log(`  Laenge ${TOTAL} s, ${CAPTIONS.length} Untertitel`);
const vo = buildVoice();
const mix = buildMix(vo);
const video = renderVideo();
buildAss();

ffmpeg(
  [
    '-i', video,
    '-i', mix,
    '-vf', 'subtitles=captions.ass',
    '-map', '0:v', '-map', '1:a',
    '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
    OUT,
  ],
  { cwd: WORK }
);

console.log(`SHORT_OK ${OUT}`);
