'use strict';

/**
 * Packt ein Bild unverändert in eine eigenständige SVG-Datei (1920 × 1080,
 * Bild als data-URI, per "slice" formatfüllend). Gedacht für eigene Artworks,
 * die pixelgenau weiterverwendet werden sollen.
 *
 *   node tools/embed-image-svg.js <bild.png|jpg|webp> [ziel.svg]
 *
 * Ohne Ziel landet die Datei neben dem Bild als <name>.svg.
 */

const fs = require('fs');
const path = require('path');

const [, , inputArg, outputArg] = process.argv;
if (!inputArg) {
  console.error('Aufruf: node tools/embed-image-svg.js <bild> [ziel.svg]');
  process.exit(2);
}

const input = path.resolve(inputArg);
const mimeOf = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif' };
const mime = mimeOf[path.extname(input).toLowerCase()];
if (!mime) {
  console.error('Nur PNG, JPEG, WebP oder AVIF.');
  process.exit(2);
}

const W = 1920;
const H = 1080;
const bytes = fs.readFileSync(input);
const data = bytes.toString('base64');
const output = path.resolve(outputArg || input.replace(/\.[^.]+$/, '') + '.svg');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${path.basename(input, path.extname(input))}">
  <title>${path.basename(input, path.extname(input))}</title>
  <image x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" xlink:href="data:${mime};base64,${data}" href="data:${mime};base64,${data}"/>
</svg>
`;

fs.writeFileSync(output, svg);
console.log(`${path.relative(process.cwd(), output)} · ${(Buffer.byteLength(svg) / 1024 / 1024).toFixed(2)} MB (Bild ${(bytes.length / 1024).toFixed(0)} KB eingebettet)`);
