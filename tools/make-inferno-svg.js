'use strict';

/**
 * Baut eine eigenständige SVG-Datei im Look des Songtext-Stils „Inferno“:
 * Flammenwand links, Gewitter rechts, dazwischen eine gleißende Kollision.
 * Ohne Schrift und ohne Text, also als Hintergrund/Poster für Schnittprogramme.
 *
 *   node tools/make-inferno-svg.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'images', 'lyrics', 'inferno.svg');

const W = 1920;
const H = 1080;

// Kollisionspunkt: liegt auf der schrägen Trennlinie (oben x 1150, unten x 750).
const C = { x: 930, y: 560 };

const FLAME_PATH =
  'M50 4 C 61 28 82 40 82 64 C 82 84 68 100 50 100 C 32 100 18 84 18 64 ' +
  'C 18 46 30 34 36 18 C 38 36 45 42 50 48 C 54 34 54 18 50 4 Z';

// Verlauf senkrecht auf der Trennlinie: so blendet die Diagonale weich.
const AXIS = { x1: 274, y1: 300, x2: 1586, y2: 800 };
const AXIS_ATTR = `gradientUnits="userSpaceOnUse" x1="${AXIS.x1}" y1="${AXIS.y1}" x2="${AXIS.x2}" y2="${AXIS.y2}"`;

function prng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (v) => Math.round(v * 10) / 10;
const rad = (deg) => (deg * Math.PI) / 180;
const polar = (cx, cy, r, deg) => [cx + Math.cos(rad(deg)) * r, cy + Math.sin(rad(deg)) * r];

/* --- Flammen ---------------------------------------------------------------- */

// Eine Flamme: lokale Box 100 × 100, Basis bei (50, 100), oben spitz.
function flame(x, y, width, height, angle) {
  return `<path d="${FLAME_PATH}" transform="translate(${n(x)} ${n(y)}) rotate(${n(angle)}) scale(${n(width / 100)} ${n(height / 100)}) translate(-50 -100)"/>`;
}

function flameLayer(seed, count, opts) {
  const rnd = prng(seed);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count;
    const x = opts.x0 + (opts.x1 - opts.x0) * t + (rnd() * 2 - 1) * (opts.spread || 60);
    const y = opts.y0 + rnd() * (opts.y1 - opts.y0);
    const w = opts.w0 + rnd() * (opts.w1 - opts.w0);
    const h = opts.h0 + rnd() * (opts.h1 - opts.h0);
    const a = (opts.a0 || 0) + rnd() * ((opts.a1 || 0) - (opts.a0 || 0));
    out.push(flame(x, y, w, h, a));
  }
  return out.join('');
}

/* --- Blitze ----------------------------------------------------------------- */

function boltPath(angle, seed, opts) {
  const rnd = prng(seed);
  const start = 54 + rnd() * 22;
  const points = [polar(C.x, C.y, start, angle)];
  let r = start;
  const step = opts.step || 70;
  const jitter = opts.jitter || 20;
  while (r < opts.length) {
    r += step * (0.55 + rnd() * 0.9);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = rnd() * jitter * side;
    points.push(polar(C.x, C.y, r, angle + (off / r) * (180 / Math.PI)));
  }
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join(' ');
  const branches = [];
  const branchAt = Math.floor(points.length * (0.35 + rnd() * 0.3));
  if (opts.branch) {
    const [bx, by] = points[Math.max(1, branchAt)];
    const bAngle = angle + (rnd() < 0.5 ? -1 : 1) * (26 + rnd() * 34);
    let br = 0;
    let cur = bAngle;
    const bp = [[bx, by]];
    const blen = 110 + rnd() * 150;
    while (br < blen) {
      br += 30 + rnd() * 34;
      cur += (rnd() * 26 - 13);
      bp.push([bx + Math.cos(rad(cur)) * br, by + Math.sin(rad(cur)) * br]);
    }
    branches.push({
      d: bp.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join(' '),
      width: opts.width * (0.42 + rnd() * 0.2),
    });
  }
  return { d, branches, width: opts.width };
}

function lightning() {
  const rnd = prng(0x51f7);
  const main = [
    { angle: -16, width: 8.4 },
    { angle: 9, width: 7.2 },
    { angle: 30, width: 5.6 },
  ].map((b, i) =>
    boltPath(b.angle, 0x1000 + i * 37, { length: 1350, width: b.width, jitter: 32, step: 78, branch: true })
  );
  const side = [];
  for (let i = 0; i < 5; i += 1) {
    side.push(
      boltPath(-34 + (i / 4) * 62 + (rnd() * 8 - 4), 0x2000 + i * 41, {
        length: 1050 + rnd() * 280,
        width: 2 + rnd() * 1.2,
        jitter: 16,
        step: 64,
        branch: rnd() < 0.5,
      })
    );
  }
  return { main, side, fine: [] };
}

function boltLayers(list, color) {
  const glow = list
    .map((b) => `<path d="${b.d}" stroke="${color}" stroke-width="${n(b.width * 5)}" opacity="0.24"/>`)
    .join('');
  const mid = list
    .map((b) => `<path d="${b.d}" stroke="${color}" stroke-width="${n(b.width * 2.1)}" opacity="0.55"/>`)
    .join('');
  const core = list.map((b) => `<path d="${b.d}" stroke="#ffffff" stroke-width="${n(b.width)}" opacity="0.95"/>`).join('');
  const branches = list
    .flatMap((b) => b.branches || [])
    .map(
      (b) =>
        `<path d="${b.d}" stroke="#bff4ff" stroke-width="${n(b.width)}" opacity="0.8"/>`
    )
    .join('');
  return { glow, mid, core, branches };
}

/* --- Kollision, Funken ------------------------------------------------------ */

function burstRays() {
  const rnd = prng(0xb175);
  const out = [];
  const count = 30;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * 360 + (rnd() * 6 - 3);
    const inner = 46 + rnd() * 30;
    const length = 80 + rnd() * 210;
    const half = (2 + rnd() * 5) / inner;
    const [ax, ay] = polar(C.x, C.y, inner, angle - half * (180 / Math.PI));
    const [bx, by] = polar(C.x, C.y, inner, angle + half * (180 / Math.PI));
    const [tx, ty] = polar(C.x, C.y, inner + length, angle);
    const warm = angle > 80 && angle < 280;
    const fill = warm ? (rnd() < 0.5 ? '#ffb43d' : '#ffe27a') : rnd() < 0.5 ? '#a8f2ff' : '#5fe3ff';
    out.push(
      `<path d="M${n(ax)} ${n(ay)} L${n(bx)} ${n(by)} L${n(tx)} ${n(ty)} Z" fill="${fill}" opacity="${n(0.1 + rnd() * 0.18)}"/>`
    );
  }
  return out.join('');
}

function shards() {
  const rnd = prng(0x5a4d);
  const out = [];
  for (let i = 0; i < 30; i += 1) {
    const angle = rnd() * 360;
    const distance = 120 + rnd() * 520;
    const length = 10 + rnd() * 26;
    const half = 1.6 + rnd() * 3.4;
    const [x, y] = polar(C.x, C.y, distance, angle);
    const [tx, ty] = polar(x, y, length, angle);
    const [ax, ay] = polar(x, y, half, angle + 90);
    const [bx, by] = polar(x, y, half, angle - 90);
    out.push(
      `<path d="M${n(ax)} ${n(ay)} L${n(tx)} ${n(ty)} L${n(bx)} ${n(by)} Z" fill="${x < C.x ? '#ffb43d' : '#8fe6ff'}" opacity="${n(0.25 + rnd() * 0.45)}"/>`
    );
  }
  return out.join('');
}

function embers() {
  const rnd = prng(0xeb37);
  const out = [];
  for (let i = 0; i < 54; i += 1) {
    const left = rnd() < 0.86;
    const x = left ? rnd() * 1000 : C.x + rnd() * 700;
    const y = left ? 220 + rnd() * 860 : C.y - 320 + rnd() * 640;
    const r = 1.4 + rnd() * 4.2;
    out.push(
      `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${left ? (rnd() < 0.5 ? '#ffd25a' : '#ff8a1f') : '#7fe0ff'}" opacity="${n(0.25 + rnd() * 0.55)}"/>`
    );
  }
  return out.join('');
}

/* --- Bild ------------------------------------------------------------------- */

const bolts = lightning();
const main = boltLayers(bolts.main, '#2f9dff');
const side = boltLayers(bolts.side, '#39b9ff');
const fine = bolts.fine.map((b) => `<path d="${b.d}" stroke="#9fe8ff" stroke-width="${n(b.width)}" opacity="0.3" fill="none"/>`).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Inferno-Hintergrund: Feuer links, Blitze rechts, gleißende Kollision in der Mitte" shape-rendering="geometricPrecision">
  <title>Inferno – Feuer trifft Blitz</title>
  <defs>
    <radialGradient id="fireSide" cx="0.28" cy="0.72" r="0.85">
      <stop offset="0" stop-color="#3a0a03"/>
      <stop offset="0.55" stop-color="#1d0502"/>
      <stop offset="1" stop-color="#0a0302"/>
    </radialGradient>
    <radialGradient id="stormSide" cx="0.86" cy="0.48" r="0.8">
      <stop offset="0" stop-color="#0a2a52"/>
      <stop offset="0.55" stop-color="#041226"/>
      <stop offset="1" stop-color="#02060f"/>
    </radialGradient>

    <linearGradient id="flameDeep" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#b3120a"/>
      <stop offset="0.55" stop-color="#7d0c03"/>
      <stop offset="1" stop-color="#ff4d0a"/>
    </linearGradient>
    <linearGradient id="flameMid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff4d0a"/>
      <stop offset="0.5" stop-color="#ff8a12"/>
      <stop offset="1" stop-color="#ffc247"/>
    </linearGradient>
    <linearGradient id="flameHot" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff9a3c"/>
      <stop offset="0.55" stop-color="#ffd25a"/>
      <stop offset="1" stop-color="#ffe9a8"/>
    </linearGradient>

    <radialGradient id="burstGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.98"/>
      <stop offset="0.22" stop-color="#eafcff" stop-opacity="0.9"/>
      <stop offset="0.45" stop-color="#63cbff" stop-opacity="0.42"/>
      <stop offset="0.72" stop-color="#2f7dff" stop-opacity="0.14"/>
      <stop offset="1" stop-color="#2f7dff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="fireHaze" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ff6a00" stop-opacity="0.4"/>
      <stop offset="1" stop-color="#ff6a00" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="cyanHalo" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#5fe3ff" stop-opacity="0.28"/>
      <stop offset="0.6" stop-color="#2f7dff" stop-opacity="0.1"/>
      <stop offset="1" stop-color="#2f7dff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0.45" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.55"/>
    </radialGradient>

    <linearGradient id="fadeFire" ${AXIS_ATTR}>
      <stop offset="0.34" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="0.64" stop-color="#000000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="fadeStorm" ${AXIS_ATTR}>
      <stop offset="0.34" stop-color="#000000" stop-opacity="0"/>
      <stop offset="0.64" stop-color="#ffffff" stop-opacity="1"/>
    </linearGradient>
    <mask id="fireMask" mask-type="alpha">
      <rect width="${W}" height="${H}" fill="url(#fadeFire)"/>
    </mask>
    <mask id="stormMask" mask-type="alpha">
      <rect width="${W}" height="${H}" fill="url(#fadeStorm)"/>
    </mask>

    <filter id="flameSoft" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="2.2"/>
    </filter>
    <filter id="flameHaze" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="9"/>
    </filter>
    <filter id="boltGlow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="9"/>
    </filter>
    <filter id="coreGlow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="16"/>
    </filter>
    <filter id="emberGlow" x="-200%" y="-200%" width="500%" height="500%">
      <feGaussianBlur stdDeviation="2.6" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <rect width="${W}" height="${H}" fill="#050308"/>

  <!-- Feuer links -->
  <g mask="url(#fireMask)">
    <rect width="${W}" height="${H}" fill="url(#fireSide)"/>
    <ellipse cx="420" cy="900" rx="720" ry="420" fill="url(#fireHaze)"/>
    <ellipse cx="760" cy="640" rx="420" ry="380" fill="url(#fireHaze)" opacity="0.8"/>
    <g fill="url(#flameDeep)" opacity="0.7">
      ${flameLayer(0xf0, 4, { x0: -90, x1: 230, y0: 980, y1: 1200, w0: 210, w1: 300, h0: 640, h1: 900, a0: 2, a1: 18, spread: 40 })}
    </g>
    <g fill="url(#flameDeep)" opacity="0.55" filter="url(#flameSoft)">
      ${flameLayer(0xf1, 9, { x0: -60, x1: 980, y0: 760, y1: 1150, w0: 170, w1: 280, h0: 380, h1: 600, a0: 0, a1: 24, spread: 70 })}
    </g>
    <g fill="url(#flameMid)" opacity="0.95">
      ${flameLayer(0xf2, 16, { x0: -80, x1: 1000, y0: 780, y1: 1170, w0: 100, w1: 190, h0: 300, h1: 520, a0: 3, a1: 30, spread: 55 })}
    </g>
    <g fill="url(#flameMid)" opacity="0.8">
      ${flameLayer(0xf5, 12, { x0: -40, x1: 960, y0: 860, y1: 1180, w0: 28, w1: 60, h0: 200, h1: 420, a0: 6, a1: 34, spread: 60 })}
    </g>
    <g fill="url(#flameHot)" opacity="0.7">
      ${flameLayer(0xf3, 5, { x0: 60, x1: 680, y0: 1040, y1: 1200, w0: 50, w1: 90, h0: 110, h1: 200, a0: 4, a1: 20, spread: 35 })}
    </g>
    <g fill="url(#flameMid)" opacity="0.55" filter="url(#flameHaze)">
      ${flameLayer(0xf4, 6, { x0: 30, x1: 820, y0: 520, y1: 780, w0: 60, w1: 110, h0: 130, h1: 260, a0: 10, a1: 32, spread: 50 })}
    </g>
  </g>

  <!-- Gewitter rechts -->
  <g mask="url(#stormMask)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect width="${W}" height="${H}" fill="url(#stormSide)"/>
    <ellipse cx="1520" cy="230" rx="560" ry="280" fill="#0f3f78" opacity="0.5" filter="url(#flameHaze)"/>
    <ellipse cx="1310" cy="880" rx="620" ry="320" fill="#0b2f5e" opacity="0.45" filter="url(#flameHaze)"/>
    <circle cx="${C.x}" cy="${C.y}" r="560" fill="url(#cyanHalo)"/>
    <g filter="url(#boltGlow)">${main.glow}${side.glow}</g>
    <g opacity="0.9">${main.mid}${side.mid}</g>
    ${main.branches}${side.branches}
    ${main.core}${side.core}
    ${fine}
  </g>

  <!-- Abdunkeln der Ränder -->
  <rect width="${W}" height="${H}" fill="url(#vignette)"/>

  <!-- Glut -->
  <g filter="url(#emberGlow)">${embers()}</g>

  <!-- Kollision: Strahlen, Splitter, Kern -->
  <g>${burstRays()}</g>
  <g>${shards()}</g>
  <circle cx="${C.x}" cy="${C.y}" r="230" fill="url(#burstGlow)"/>
  <circle cx="${C.x}" cy="${C.y}" r="62" fill="#ffffff" opacity="0.8" filter="url(#coreGlow)"/>
  <circle cx="${C.x}" cy="${C.y}" r="24" fill="#ffffff"/>
</svg>
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, svg);
console.log(`${path.relative(ROOT, OUT)} · ${(Buffer.byteLength(svg) / 1024).toFixed(0)} KB`);
