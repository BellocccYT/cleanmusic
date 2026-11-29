'use strict';
/* Schreibt die Theme-Hintergründe in renderer/assets/backgrounds/.
   Eigene Vektorgrafik, kein Fremdmaterial. Alles deterministisch (feste Seeds),
   damit ein erneuter Lauf dieselben Dateien erzeugt:

   node tools\make-backgrounds.js            */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const TARGET = path.join(ROOT, 'renderer', 'assets', 'backgrounds');

const W = 1920;
const H = 1080;

/* --- kleine Helfer ---------------------------------------------------- */

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (v) => Math.round(v * 10) / 10;

function makeRand(seed) {
  const r = rng(seed);
  return (min, max) => min + r() * (max - min);
}

// Catmull-Rom → weiche Bézierkurve (geschlossen oder offen).
function smooth(points, close = true) {
  const n = points.length;
  let d = `M${f(points[0][0])},${f(points[0][1])}`;
  const last = close ? n : n - 1;
  for (let i = 0; i < last; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i % n];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return close ? `${d} Z` : d;
}

// Weicher, unregelmäßiger Klecks – Grundlage für Wolken, Plasma, Dunst.
function blob(rand, cx, cy, rx, ry, turns = 9, jitter = 0.3) {
  const points = [];
  for (let i = 0; i < turns; i += 1) {
    const a = (i / turns) * Math.PI * 2;
    const k = 1 + rand(-jitter, jitter);
    points.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smooth(points);
}

// Zufälliger Weg für Blitze (von oben nach unten), optional mit Verzweigung.
function boltPath(rand, x, y, length, steps, drift) {
  const points = [[x, y]];
  let cx = x;
  let cy = y;
  for (let i = 1; i <= steps; i += 1) {
    cy += length / steps;
    cx += rand(-1, 1) * drift;
    points.push([cx, cy]);
  }
  return points.map((p) => [f(p[0]), f(p[1])]);
}
const polyline = (points) => points.map((p) => p.join(',')).join(' ');

// Turbulenz-Filter: verzerrt einfache Formen zu organischen Rändern.
function organic(id, seed, scale, freq = '0.006 0.009', blur = 0) {
  return `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%">
      <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="4" seed="${seed}" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="warp"/>
      ${blur ? `<feGaussianBlur stdDeviation="${blur}"/>` : ''}
    </filter>`;
}

function blurFilter(id, std) {
  return `<filter id="${id}" x="-45%" y="-45%" width="190%" height="190%">
      <feGaussianBlur stdDeviation="${std}"/>
    </filter>`;
}

function glowFilter(id, std) {
  return `<filter id="${id}" x="-70%" y="-70%" width="240%" height="240%">
      <feGaussianBlur stdDeviation="${std}" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>`;
}

const grain = (id) => `<filter id="${id}" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
    </filter>`;

const grainRect = (id) => `<rect width="${W}" height="${H}" filter="url(#${id})" opacity="0.05" style="mix-blend-mode:overlay"/>`;

const vignette = (id, edge = 0.95) => `<radialGradient id="${id}" cx="0.5" cy="0.48" r="0.8">
      <stop offset="0.3" stop-color="#02030a" stop-opacity="0"/>
      <stop offset="0.68" stop-color="#02030a" stop-opacity="0.24"/>
      <stop offset="0.88" stop-color="#02030a" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#010208" stop-opacity="${edge}"/>
    </radialGradient>`;

function doc(label, defs, body) {
  return `<!-- CleanMusic "${label}": eigene Vektorgrafik, erzeugt von tools/make-backgrounds.js. Kein Fremdmaterial. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}">
  <defs>
${defs}
  </defs>
${body}
</svg>
`;
}

/* === 1. Feuer & Eis ===================================================
   Nicht erzeugt: renderer/assets/backgrounds/fv-fire-ice.svg ist die vom
   Nutzer gelieferte Vektorgrafik (Kollision aus Feuer und Blitzen, 1536x1024,
   ohne Text). Dieses Skript überschreibt sie absichtlich nicht.
   ====================================================================== */

/* === 2. Neon-Stadt =================================================== */

function neonCity() {
  const rand = makeRand(4001);
  const horizon = H * 0.66;

  const layers = [
    { y: horizon - 40, h: [120, 260], color: '#0b1224' },
    { y: horizon + 30, h: [80, 220], color: '#070c18' },
  ];
  const skyline = layers
    .map((layer) => {
      let x = -60;
      const rects = [];
      while (x < W + 60) {
        const w = rand(60, 160);
        const h = rand(layer.h[0], layer.h[1]);
        rects.push(`<rect x="${f(x)}" y="${f(layer.y - h)}" width="${f(w)}" height="${f(h)}" fill="${layer.color}"/>`);
        for (let wy = layer.y - h + 14; wy < layer.y - 10; wy += 26) {
          for (let wx = x + 8; wx < x + w - 8; wx += 18) {
            if (rand(0, 1) > 0.82) {
              rects.push(`<rect x="${f(wx)}" y="${f(wy)}" width="5" height="7" fill="${rand(0, 1) > 0.5 ? '#7fe8ff' : '#ffcf7a'}" opacity="${f(rand(0.25, 0.7))}"/>`);
            }
          }
        }
        x += w + rand(4, 22);
      }
      return rects.join('\n      ');
    })
    .join('\n      ');

  const signs = Array.from({ length: 16 }, () => {
    const x = rand(40, W - 160);
    const y = rand(H * 0.3, H * 0.72);
    const color = ['#ff3ea5', '#35e0ff', '#a855ff', '#ffb43c'][Math.floor(rand(0, 3.999))];
    return `<rect x="${f(x)}" y="${f(y)}" width="${f(rand(50, 130))}" height="${f(rand(4, 10))}" fill="${color}" opacity="${f(rand(0.5, 0.95))}" filter="url(#neonGlow)"/>`;
  });

  const rain = Array.from({ length: 180 }, () => {
    const x = f(rand(-20, W + 20));
    const y = f(rand(-20, H));
    return `<line x1="${x}" y1="${y}" x2="${f(x - 5)}" y2="${f(y + rand(14, 34))}" stroke="#bfe9ff" stroke-opacity="${f(rand(0.04, 0.16))}" stroke-width="1"/>`;
  });

  const defs = `
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#070417"/>
      <stop offset="0.42" stop-color="#1b0a35"/>
      <stop offset="0.62" stop-color="#4a0f52"/>
      <stop offset="0.78" stop-color="#130a24"/>
      <stop offset="1" stop-color="#05040c"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffd2ec" stop-opacity="0.95"/>
      <stop offset="0.35" stop-color="#ff4fb0" stop-opacity="0.65"/>
      <stop offset="1" stop-color="#ff2f96" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="street" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#160b22"/>
      <stop offset="1" stop-color="#04030a"/>
    </linearGradient>
    <linearGradient id="reflection" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff4fb0" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#35e0ff" stop-opacity="0"/>
    </linearGradient>
    ${organic('cityHaze', 9, 90, '0.004 0.008', 26)}
    ${glowFilter('neonGlow', 5)}
    ${blurFilter('soft', 18)}
    ${grain('grain')}
    ${vignette('vig', 0.92)}`;

  const body = `  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <ellipse cx="${f(W * 0.5)}" cy="${f(horizon - 30)}" rx="520" ry="300" fill="url(#sun)" opacity="0.65"/>
  <g filter="url(#cityHaze)" opacity="0.75">
    <ellipse cx="${f(W * 0.3)}" cy="${f(horizon - 10)}" rx="420" ry="150" fill="#7b1e7a" opacity="0.5"/>
    <ellipse cx="${f(W * 0.78)}" cy="${f(horizon - 60)}" rx="360" ry="140" fill="#123a7a" opacity="0.5"/>
  </g>
  ${skyline}
  <g>${signs.join('\n  ')}</g>
  <rect x="0" y="${f(horizon)}" width="${W}" height="${f(H - horizon)}" fill="url(#street)"/>
  <rect x="0" y="${f(horizon + 10)}" width="${W}" height="${f(H * 0.28)}" fill="url(#reflection)" filter="url(#soft)"/>
  <g opacity="0.55">${rain.join('\n  ')}</g>
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
  ${grainRect('grain')}`;

  return doc('Neon-Stadt', defs, body);
}

/* === 3. Gewitter ===================================================== */

function thunderstorm() {
  const rand = makeRand(7301);
  const clouds = (count) =>
    Array.from({ length: count }, () =>
      blob(rand, rand(-120, W + 120), rand(H * 0.08, H * 0.56), rand(190, 430), rand(80, 210), 10, 0.34)
    );

  const bolts = [
    { p: boltPath(rand, rand(780, 1120), -80, rand(840, 980), 17, 50), w: 6, o: 0.95 },
    { p: boltPath(rand, rand(1200, 1420), -60, rand(620, 780), 13, 38), w: 2.6, o: 0.6 },
  ];
  const branches = bolts.flatMap((b) => {
    const a = b.p[Math.floor(b.p.length * 0.42)];
    const c = b.p[Math.floor(b.p.length * 0.7)];
    return [boltPath(rand, a[0], a[1], rand(150, 290), 5, 32), boltPath(rand, c[0], c[1], rand(100, 200), 4, 30)];
  });
  const rain = Array.from({ length: 240 }, () => ({
    x: f(rand(-40, W + 40)),
    y: f(rand(-30, H)),
    len: f(rand(16, 40)),
  }));

  const defs = `
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#080b17"/>
      <stop offset="0.42" stop-color="#16203a"/>
      <stop offset="0.72" stop-color="#0b1120"/>
      <stop offset="1" stop-color="#04050b"/>
    </linearGradient>
    <linearGradient id="cloudDeep" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2c3a5c" stop-opacity="0.85"/>
      <stop offset="0.6" stop-color="#141d34" stop-opacity="0.92"/>
      <stop offset="1" stop-color="#070a14" stop-opacity="0.96"/>
    </linearGradient>
    <linearGradient id="cloudLight" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#a9c8f2" stop-opacity="0.5"/>
      <stop offset="0.55" stop-color="#4a6a9c" stop-opacity="0.34"/>
      <stop offset="1" stop-color="#141c30" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="flash" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#f0f9ff" stop-opacity="0.9"/>
      <stop offset="0.35" stop-color="#9ed4ff" stop-opacity="0.4"/>
      <stop offset="1" stop-color="#2a5cff" stop-opacity="0"/>
    </radialGradient>
    ${organic('cloudWarpBack', 21, 95, '0.004 0.007', 24)}
    ${organic('cloudWarpFront', 33, 55, '0.008 0.012', 8)}
    ${glowFilter('boltGlow', 9)}
    ${blurFilter('soft', 20)}
    ${grain('grain')}
    ${vignette('vig', 0.94)}`;

  const body = `  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <ellipse cx="${f(W * 0.55)}" cy="${f(H * 0.34)}" rx="640" ry="340" fill="url(#flash)" opacity="0.55"/>
  <g filter="url(#cloudWarpBack)" opacity="0.95">
    ${clouds(10).map((d) => `<path d="${d}" fill="url(#cloudDeep)"/>`).join('\n    ')}
  </g>
  <g filter="url(#cloudWarpFront)" opacity="0.85">
    ${clouds(8).map((d) => `<path d="${d}" fill="url(#cloudLight)"/>`).join('\n    ')}
  </g>
  <g fill="none" stroke="#eaf8ff" stroke-linecap="round" filter="url(#boltGlow)">
    ${bolts.map((b) => `<polyline points="${polyline(b.p)}" stroke-width="${b.w}" stroke-opacity="${b.o}"/>`).join('\n    ')}
    ${branches.map((b) => `<polyline points="${polyline(b)}" stroke-width="1.5" stroke-opacity="0.5"/>`).join('\n    ')}
  </g>
  <g fill="none" stroke="#ffffff" stroke-linecap="round" opacity="0.9">
    ${bolts.map((b) => `<polyline points="${polyline(b.p)}" stroke-width="${f(b.w * 0.32)}"/>`).join('\n    ')}
  </g>
  <g stroke="#bcd9ff" stroke-linecap="round">
    ${rain.map((d) => `<line x1="${d.x}" y1="${d.y}" x2="${f(d.x - 6)}" y2="${f(d.y + d.len)}" stroke-opacity="${f(rand(0.04, 0.14))}" stroke-width="1"/>`).join('\n    ')}
  </g>
  <rect y="${f(H * 0.8)}" width="${W}" height="${f(H * 0.2)}" fill="#04050b" opacity="0.6"/>
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
  ${grainRect('grain')}`;

  return doc('Gewitter', defs, body);
}

/* === 4. Polarlicht =================================================== */

function polarLight() {
  const rand = makeRand(9109);

  const stars = Array.from({ length: 170 }, () => ({
    x: f(rand(0, W)),
    y: f(rand(0, H * 0.62)),
    r: f(rand(0.6, 2.1)),
    o: f(rand(0.18, 0.9)),
  }));

  // Vorhang aus vielen feinen, unterschiedlich langen Lichtstrahlen.
  const curtain = (x0, x1, baseY, height, color, opacity, phase) => {
    const rays = [];
    const count = 72;
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      const x = x0 + (x1 - x0) * t + Math.sin(t * 9 + phase) * 8;
      const top = baseY + Math.sin(t * 2.6 + phase) * 70 + Math.sin(t * 7.3 + phase * 2) * 22;
      const h = height * (0.35 + 0.65 * Math.sin(t * 3.1 + phase + 1.2) ** 2);
      const w = 2.2 + 3.2 * Math.abs(Math.sin(t * 11 + phase));
      const edge = Math.sin(Math.PI * t);
      rays.push(
        `<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" fill="${color}" opacity="${f(
          opacity * edge * (0.45 + 0.55 * Math.abs(Math.sin(t * 13 + phase)))
        )}" rx="${f(w / 2)}"/>`
      );
    }
    return rays.join('\n      ');
  };

  const ridge = (y, amp) => {
    const pts = [];
    for (let i = 0; i <= 12; i += 1) pts.push([(i / 12) * W, y + Math.sin(i * 0.8) * amp + rand(-24, 24)]);
    return `${smooth(pts, false)} L${W},${H} L0,${H} Z`;
  };

  const defs = `
    <linearGradient id="night" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#03040f"/>
      <stop offset="0.42" stop-color="#06182c"/>
      <stop offset="0.66" stop-color="#07202f"/>
      <stop offset="0.7" stop-color="#04101c"/>
      <stop offset="1" stop-color="#020409"/>
    </linearGradient>
    <linearGradient id="mountain" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#102338"/>
      <stop offset="1" stop-color="#02040a"/>
    </linearGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0d3446" stop-opacity="0.65"/>
      <stop offset="1" stop-color="#020409"/>
    </linearGradient>
    <radialGradient id="moon" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#f6fbff" stop-opacity="0.95"/>
      <stop offset="0.4" stop-color="#cfe8ff" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#8fc6ff" stop-opacity="0"/>
    </radialGradient>
    ${organic('auroraWarp', 15, 60, '0.004 0.01', 12)}
    ${glowFilter('auroraGlow', 14)}
    ${blurFilter('soft', 22)}
    ${blurFilter('softer', 55)}
    ${grain('grain')}
    ${vignette('vig', 0.9)}`;

  const body = `  <rect width="${W}" height="${H}" fill="url(#night)"/>
  <g fill="#eaf6ff">
    ${stars.map((s) => `<circle cx="${s.x}" cy="${s.y}" r="${s.r}" opacity="${s.o}"/>`).join('\n    ')}
  </g>
  <circle cx="${f(W * 0.15)}" cy="${f(H * 0.15)}" r="170" fill="url(#moon)" opacity="0.3"/>
  <g opacity="0.5" filter="url(#softer)">
    <ellipse cx="${f(W * 0.45)}" cy="${f(H * 0.3)}" rx="620" ry="150" fill="#1f9c86" opacity="0.5"/>
    <ellipse cx="${f(W * 0.7)}" cy="${f(H * 0.34)}" rx="460" ry="130" fill="#2a6ec4" opacity="0.4"/>
  </g>
  <g filter="url(#auroraGlow)">
    <g filter="url(#auroraWarp)">
      ${curtain(-40, W + 40, H * 0.2, 360, '#4dffc3', 0.9, 0.4)}
    </g>
    <g filter="url(#auroraWarp)" opacity="0.8">
      ${curtain(-80, W + 60, H * 0.3, 300, '#35d8ff', 0.7, 2.1)}
    </g>
    <g filter="url(#auroraWarp)" opacity="0.55">
      ${curtain(40, W - 20, H * 0.14, 420, '#a06bff', 0.55, 4.3)}
    </g>
  </g>
  <g fill="url(#mountain)">
    <path d="${ridge(H * 0.66, 42)}"/>
    <path d="${ridge(H * 0.74, 58)}" opacity="0.95"/>
  </g>
  <rect x="0" y="${f(H * 0.74)}" width="${W}" height="${f(H * 0.26)}" fill="url(#water)"/>
  <g opacity="0.5" filter="url(#soft)">
    <rect x="${f(W * 0.18)}" y="${f(H * 0.74)}" width="${f(W * 0.16)}" height="${f(H * 0.22)}" fill="#4dffc3" opacity="0.2"/>
    <rect x="${f(W * 0.42)}" y="${f(H * 0.74)}" width="${f(W * 0.12)}" height="${f(H * 0.2)}" fill="#35d8ff" opacity="0.18"/>
    <rect x="${f(W * 0.6)}" y="${f(H * 0.74)}" width="${f(W * 0.1)}" height="${f(H * 0.18)}" fill="#a06bff" opacity="0.14"/>
  </g>
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
  ${grainRect('grain')}`;

  return doc('Polarlicht', defs, body);
}

/* === 5. Abendrot über den Dünen ====================================== */

function sunsetDunes() {
  const rand = makeRand(5150);
  const horizon = H * 0.58;

  const dune = (y, amp, color, opacity = 1) => {
    const pts = [];
    for (let i = 0; i <= 9; i += 1) pts.push([(i / 9) * W, y + Math.sin(i * 1.1 + rand(-0.4, 0.4)) * amp + rand(-18, 18)]);
    return `<path d="${smooth(pts, false)} L${W},${H} L0,${H} Z" fill="${color}" opacity="${opacity}"/>`;
  };

  const birds = Array.from({ length: 6 }, () => {
    const x = rand(W * 0.52, W * 0.86);
    const y = rand(H * 0.16, H * 0.34);
    const s = rand(10, 20);
    return `<path d="M${f(x)},${f(y)} q${f(s * 0.5)},${f(-s * 0.55)} ${f(s)},0 q${f(s * 0.5)},${f(-s * 0.55)} ${f(s)},0" fill="none" stroke="#2a1220" stroke-width="2" opacity="0.5"/>`;
  });

  const defs = `
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a1030"/>
      <stop offset="0.34" stop-color="#5b1f4a"/>
      <stop offset="0.55" stop-color="#c0442f"/>
      <stop offset="0.68" stop-color="#f08a2e"/>
      <stop offset="0.78" stop-color="#ffc06a"/>
      <stop offset="1" stop-color="#ffd99a"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#fff6d8" stop-opacity="1"/>
      <stop offset="0.45" stop-color="#ffd27a" stop-opacity="0.75"/>
      <stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="duneFar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8a3a2e"/>
      <stop offset="1" stop-color="#3a1018"/>
    </linearGradient>
    <linearGradient id="duneMid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#54211f"/>
      <stop offset="1" stop-color="#22090f"/>
    </linearGradient>
    <linearGradient id="duneNear" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#240a10"/>
      <stop offset="1" stop-color="#0c0307"/>
    </linearGradient>
    ${organic('haze', 55, 60, '0.003 0.006', 26)}
    ${blurFilter('soft', 18)}
    ${grain('grain')}
    ${vignette('vig', 0.9)}`;

  const body = `  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <circle cx="${f(W * 0.68)}" cy="${f(horizon - 60)}" r="330" fill="url(#sun)"/>
  <circle cx="${f(W * 0.68)}" cy="${f(horizon - 60)}" r="86" fill="#fff6da" opacity="0.95"/>
  <g filter="url(#haze)" opacity="0.7">
    <ellipse cx="${f(W * 0.68)}" cy="${f(horizon - 40)}" rx="520" ry="80" fill="#ffbf6a" opacity="0.5"/>
    <ellipse cx="${f(W * 0.22)}" cy="${f(horizon - 150)}" rx="420" ry="60" fill="#ff8f5a" opacity="0.3"/>
  </g>
  <g>${birds.join('\n  ')}</g>
  ${dune(horizon + 20, 34, 'url(#duneFar)')}
  ${dune(horizon + 130, 46, 'url(#duneMid)')}
  ${dune(horizon + 290, 60, 'url(#duneNear)')}
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
  ${grainRect('grain')}`;

  return doc('Abendrot', defs, body);
}

/* --- schreiben -------------------------------------------------------- */

const SCENES = [
  { file: 'neon-city.svg', build: neonCity },
  { file: 'thunderstorm.svg', build: thunderstorm },
  { file: 'polar-light.svg', build: polarLight },
  { file: 'sunset-dunes.svg', build: sunsetDunes },
];

fs.mkdirSync(TARGET, { recursive: true });
for (const scene of SCENES) {
  const svg = scene.build();
  const target = path.join(TARGET, scene.file);
  fs.writeFileSync(target, svg, 'utf8');
  console.log(`${scene.file}  ${(svg.length / 1024).toFixed(1)} KB`);
}
console.log(`\n${SCENES.length} Hintergründe in ${path.relative(ROOT, TARGET)}`);
