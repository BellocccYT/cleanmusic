'use strict';

/**
 * Unit tests for the karaoke rules (renderer/core/karaoke.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'karaoke.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const K = sandbox.window.CMKaraoke;
assert.ok(K, 'window.CMKaraoke fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const json = (value) => JSON.stringify(value);

check('amount is clamped and falls back to 0.75', () => {
  assert.equal(K.DEFAULT_AMOUNT, 0.75);
  assert.equal(K.clampAmount(1.4), 1);
  assert.equal(K.clampAmount(-1), 0);
  assert.equal(K.clampAmount(0.333), 0.33);
  assert.equal(K.clampAmount('x'), 0.75);
  assert.equal(K.clampAmount(null), 0.75);
});

check('blend crossfades dry and wet and keeps the bass share', () => {
  assert.equal(json(K.blend(0)), json({ dry: 1, wet: 0, bass: 0 }));
  assert.equal(json(K.blend(1)), json({ dry: 0, wet: 1, bass: 0.9 }));
  assert.equal(json(K.blend(0.5)), json({ dry: 0.5, wet: 0.5, bass: 0.45 }));
  assert.equal(json(K.blend('x')), json({ dry: 0.25, wet: 0.75, bass: 0.675 }));
  assert.equal(K.LOWPASS_HZ, 150);
});

check('mono hint: audible dry but (nearly) silent karaoke', () => {
  assert.equal(K.monoHint({ dry: 0.2, wet: 0.005 }), true, 'mono source');
  assert.equal(K.monoHint({ dry: 0.2, wet: 0.08 }), false, 'karaoke works');
  assert.equal(K.monoHint({ dry: 0.005, wet: 0 }), false, 'quiet title, no verdict');
  assert.equal(K.monoHint({ dry: 0.2, wet: 0.015 }), true, 'below 10 %');
  assert.equal(K.monoHint({ dry: 0.2, wet: 0.021 }), false, 'above 10 %');
  assert.equal(K.monoHint({ dry: 0.04, wet: 0 }, 0.05), false, 'own threshold respected');
  assert.equal(K.monoHint(null), false);
  assert.equal(K.monoHint({ dry: 'x', wet: 'y' }), false);
});

check('karaoke stays available for radio and local titles', () => {
  assert.equal(K.available({ kind: 'radio' }), true);
  assert.equal(K.available({ kind: 'local' }), true);
  assert.equal(K.available(null), false);
});

console.log(`${checks} passed, 0 failed`);
