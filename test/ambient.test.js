'use strict';

/**
 * Unit tests for the ambient sound rules (renderer/core/ambient.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'ambient.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const A = sandbox.window.CMAmbient;
assert.ok(A, 'window.CMAmbient fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const json = (value) => JSON.stringify(value);

check('normalize keeps known sounds, drops zero and junk levels', () => {
  const state = A.normalize({ on: 1, master: 1.4, levels: { rain: 0.5, fire: 0, white: 'x', nope: 0.9, waves: -2 } });
  assert.equal(state.on, true);
  assert.equal(state.master, 1);
  assert.equal(json(state.levels), json({ rain: 0.5 }));
  assert.equal(json(A.normalize(null).levels), '{}');
  assert.equal(A.normalize(null).master, A.DEFAULT_MASTER);
  assert.equal(A.normalize({ master: 'x' }).master, A.DEFAULT_MASTER);
  assert.equal(A.clamp(2), 1);
  assert.equal(A.clamp(-1), 0);
  assert.equal(A.clamp('x', 0.4), 0.4);
  assert.equal(A.clamp(0.12345), 0.123);
});

check('levelOf and activeSounds', () => {
  const state = A.normalize({ levels: { rain: 0.4, fire: 0.8, wind: 0.2 } });
  assert.equal(A.levelOf(state, 'fire'), 0.8);
  assert.equal(A.levelOf(state, 'nope'), 0);
  assert.equal(json(A.activeSounds(state)), json([
    { id: 'fire', level: 0.8 },
    { id: 'rain', level: 0.4 },
    { id: 'wind', level: 0.2 },
  ]));
  assert.equal(A.activeSounds({}).length, 0);
});

check('gain: square curve, mute wins, fade applies', () => {
  const state = A.normalize({ master: 0.5 });
  assert.equal(A.gain(state), 0.25);
  assert.equal(A.gain(state, true), 0);
  assert.equal(A.gain(state, false, 0.5), 0.125);
  assert.equal(A.gain(state, false, 0), 0);
  assert.equal(A.gain(state, false, 2), 0.25, 'fade is capped at 1');
  assert.equal(A.gain(A.normalize({ master: 1 })), 1);
});

check('presets mix into the levels without deleting others', () => {
  const base = A.normalize({ on: true, master: 0.6, levels: { white: 0.3 } });
  const rain = A.withPreset(base, 'rain');
  assert.equal(rain.levels.rain, 0.85);
  assert.equal(rain.levels.wind, 0.2);
  assert.equal(rain.levels.white, 0.3, 'existing sound kept');
  assert.equal(rain.on, true);
  assert.equal(rain.master, 0.6);
  assert.equal(json(A.withPreset(base, 'nope')), json(base));

  const cleared = A.withLevel(rain, 'rain', 0);
  assert.equal(cleared.levels.rain, undefined);
  assert.equal(cleared.levels.wind, 0.2);
  assert.equal(A.withLevel(rain, 'nope', 0.5).levels.nope, undefined);
});

check('sound list and presets are complete', () => {
  assert.equal(json(A.SOUNDS), json(['white', 'pink', 'brown', 'rain', 'fire', 'waves', 'wind']));
  assert.ok(A.PRESETS.length >= 4);
  A.PRESETS.forEach((preset) => {
    assert.ok(preset.id);
    assert.ok(Object.keys(preset.levels).every((id) => A.SOUNDS.includes(id)));
  });
});

console.log(`${checks} passed, 0 failed`);
