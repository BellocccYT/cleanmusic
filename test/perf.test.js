'use strict';

// Performance levels and custom values (renderer/core/perf.js).
const assert = require('assert');
const path = require('path');

const P = require(path.join(__dirname, '..', 'renderer', 'core', 'perf.js'));

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
}

check('presets keep the 2.14.1 values', () => {
  const saver = P.resolve({ performance: 'saver' });
  assert.strictEqual(saver.fps, 10);
  assert.strictEqual(saver.pixelRatio, 0.5);
  assert.strictEqual(saver.stageFps, 15);
  assert.strictEqual(saver.appLoops, 'off');
  assert.strictEqual(saver.pauseInactive, true);
  const balanced = P.resolve({ performance: 'balanced' });
  assert.strictEqual(balanced.fps, 15);
  assert.strictEqual(balanced.stageFps, 24);
  assert.strictEqual(balanced.stageLoops, false);
  assert.strictEqual(balanced.appLoops, 'low');
  const quality = P.resolve({ performance: 'quality' });
  assert.strictEqual(quality.fps, 30);
  assert.strictEqual(quality.stageLoops, true);
});

check('unknown level falls back to balanced', () => {
  assert.strictEqual(P.resolve({ performance: 'turbo' }).id, 'balanced');
  assert.strictEqual(P.resolve(null).id, 'balanced');
});

check('moving backgrounds only with Quality/custom and the user switch', () => {
  assert.strictEqual(P.resolve({ performance: 'balanced', bgMotion: true }).bgMotion, false);
  assert.strictEqual(P.resolve({ performance: 'saver', bgMotion: true }).bgMotion, false);
  assert.strictEqual(P.resolve({ performance: 'quality', bgMotion: true }).bgMotion, true);
  assert.strictEqual(P.resolve({ performance: 'quality', bgMotion: false }).bgMotion, false);
  assert.strictEqual(P.resolve({ performance: 'custom', bgMotion: true }).bgMotion, true);
});

check('custom values are clamped and snapped', () => {
  const c = P.normalizeCustom({ fps: 7, pixelRatio: 0.12, liveResolution: 3, detail: 0.333, shadow: -1, effects: 'ultra', appLoops: 'yes', idleMotion: 'no' });
  assert.strictEqual(c.fps, 5);
  assert.strictEqual(c.pixelRatio, 0.3);
  assert.strictEqual(c.liveResolution, 1);
  assert.strictEqual(c.detail, 0.35);
  assert.strictEqual(c.shadow, 0);
  assert.strictEqual(c.effects, 'balanced');
  assert.strictEqual(c.appLoops, 'low'); // unknown → base value
  assert.strictEqual(c.idleMotion, true); // not a boolean → base value
  assert.strictEqual(P.normalizeCustom({ appLoops: true }).appLoops, 'full'); // stored as boolean before
  assert.strictEqual(P.normalizeCustom({ appLoops: false }).appLoops, 'off');
  assert.strictEqual(P.normalizeCustom({ fps: 50 }).fps, 60);
});

check('custom starts from the current preset', () => {
  const next = P.setCustom({ performance: 'saver' }, 'fps', 30);
  assert.strictEqual(next.fps, 30);
  assert.strictEqual(next.pixelRatio, 0.5); // the rest stays Saver
  assert.strictEqual(next.appLoops, 'off');
  const again = P.setCustom({ performance: 'custom', perfCustom: next }, 'appLoops', 'full');
  assert.strictEqual(again.fps, 30);
  assert.strictEqual(again.appLoops, 'full');
});

check('custom resolve and stage fps limits', () => {
  const e = P.resolve({ performance: 'custom', perfCustom: { fps: 5 } });
  assert.strictEqual(e.custom, true);
  assert.strictEqual(e.fps, 5);
  assert.strictEqual(e.stageFps, 10);
  assert.strictEqual(P.resolve({ performance: 'custom', perfCustom: { fps: 60 } }).stageFps, 30);
});

check('matching preset and attributes', () => {
  assert.strictEqual(P.matchingPreset(P.customFrom('quality')), 'quality');
  assert.strictEqual(P.matchingPreset(Object.assign(P.customFrom('quality'), { fps: 60 })), '');
  const attrs = P.attributes(P.resolve({ performance: 'saver' }));
  assert.deepStrictEqual(attrs, { perf: 'saver', perfAnim: 'off', perfLoops: 'off', perfBg: 'static', perfFps: '15' });
  assert.strictEqual(P.attributes(P.resolve({ performance: 'balanced' })).perfAnim, 'low');
  assert.strictEqual(P.attributes(P.resolve({ performance: 'quality' })).perfAnim, 'full');
  const custom = P.attributes(P.resolve({ performance: 'custom', perfCustom: { effects: 'quality', appLoops: 'off' } }));
  assert.strictEqual(custom.perf, 'quality');
  assert.strictEqual(custom.perfAnim, 'off');
});

console.log(`perf: ${checks} passed`);
