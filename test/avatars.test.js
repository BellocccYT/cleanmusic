'use strict';

/**
 * Unit tests for renderer/core/avatars.js - the twelve preset profile pictures.
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'avatars.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const A = sandbox.window.CMAvatars;
assert.ok(A, 'window.CMAvatars fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('twelve pictures, unique ids, every file exists', () => {
  assert.equal(A.LIST.length, 12);
  const ids = A.LIST.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length, 'keine doppelte ID');
  for (const item of A.LIST) {
    assert.match(item.id, A.ID_RE, item.id);
    assert.ok(item.label && item.labelEn, `${item.id} braucht beide Namen`);
    const asset = path.join(__dirname, '..', 'renderer', 'assets', 'avatars', `${item.id}.svg`);
    assert.ok(fs.existsSync(asset), `${item.id}.svg fehlt`);
    assert.match(fs.readFileSync(asset, 'utf8'), /<svg[\s>]/, `${item.id}.svg ist kein SVG`);
  }
});

check('normalize: only the preset ids, trimmed and lower case', () => {
  assert.equal(A.normalize('eclipse'), 'eclipse');
  assert.equal(A.normalize(' ECLIPSE '), 'eclipse');
  assert.equal(A.normalize('vinyl'), 'vinyl');
  assert.equal(A.normalize('fox'), '');
  assert.equal(A.normalize('../../etc/passwd'), '');
  assert.equal(A.normalize('<script>'), '');
  assert.equal(A.normalize(''), '');
  assert.equal(A.normalize(null), '');
  assert.equal(A.has('flare'), true);
  assert.equal(A.has('nope'), false);
});

check('src and labels stay inside assets/avatars', () => {
  assert.equal(A.src('vinyl'), 'assets/avatars/vinyl.svg');
  assert.equal(A.src('nope'), '');
  assert.equal(A.src(null), '');
  assert.equal(A.label('spectrum', 'de'), 'Spektrum');
  assert.equal(A.label('spectrum', 'en'), 'Spectrum');
  assert.equal(A.label('nope', 'en'), '');
  const list = A.list('en');
  assert.equal(list.length, 12);
  assert.equal(list[0].label, 'Eclipse');
  assert.ok(list.every((item) => item.src.startsWith('assets/avatars/')));
});

check('initials: two words, one word, nothing', () => {
  assert.equal(A.initials('Daft Punk'), 'DP');
  assert.equal(A.initials('Lena'), 'L');
  assert.equal(A.initials('  Rob  '), 'R');
  assert.equal(A.initials(''), 'CM');
  assert.equal(A.initials(null), 'CM');
});

console.log(`\n${checks} passed, 0 failed`);
process.exit(0);
