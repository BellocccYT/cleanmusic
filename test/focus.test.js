'use strict';

/**
 * Unit tests for the focus timer (renderer/core/focus.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'focus.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const F = sandbox.window.CMFocus;
assert.ok(F, 'window.CMFocus fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const MIN = 60 * 1000;
const NOW = Date.parse('2026-12-06T09:00:00Z');
const json = (value) => JSON.stringify(value);

check('config: defaults, own lengths, clamped to 5-90 minutes', () => {
  assert.equal(json(F.config(null)), json({ work: 25, break: 5, long: 15 }));
  assert.equal(json(F.config({ focusWork: 50, focusBreak: 10, focusLong: 30 })), json({ work: 50, break: 10, long: 30 }));
  assert.equal(json(F.config({ focusWork: 1, focusBreak: 200, focusLong: 'x' })), json({ work: 5, break: 90, long: 15 }));
  assert.equal(json(F.config({ work: 45, break: 15, long: 20 })), json({ work: 45, break: 15, long: 20 }));
});

check('start begins with a 25 minute focus round', () => {
  const state = F.start({}, NOW);
  assert.equal(state.running, true);
  assert.equal(state.phase, 'work');
  assert.equal(state.round, 1);
  assert.equal(state.startedAt, NOW);
  assert.equal(state.endsAt, NOW + 25 * MIN);
  assert.equal(F.remaining(state, NOW), 25 * 60);
  assert.equal(
    json(F.info(state, NOW)),
    json({ running: true, phase: 'work', round: 1, remaining: 1500, total: 1500, break: false, duck: 1 })
  );
});

check('advance does nothing before the phase ends', () => {
  const state = F.start({}, NOW);
  const result = F.advance(state, NOW + 10 * MIN);
  assert.equal(result.changed, false);
  assert.equal(result.state, state);
});

check('work -> break -> work, after the fourth round a long break', () => {
  let state = F.start({ focusWork: 25, focusBreak: 5, focusLong: 15 }, NOW);
  const seen = [];
  for (let step = 0; step < 8; step += 1) {
    seen.push(`${state.phase}${state.phase === 'work' ? state.round : ''}`);
    const next = F.advance(state, state.endsAt);
    assert.equal(next.changed, true);
    state = next.state;
  }
  assert.equal(
    json(seen),
    json(['work1', 'break', 'work2', 'break', 'work3', 'break', 'work4', 'long'])
  );
  assert.equal(state.phase, 'work');
  assert.equal(state.round, 1);
});

check('endsAt chains without drift, several phases can pass at once', () => {
  const state = F.start({ focusWork: 25, focusBreak: 5, focusLong: 15 }, NOW);
  // 25 work + 5 break + 25 work = 55 minutes -> the second break runs 55-60,
  // so a jump to 60 minutes lands on work round 3.
  const result = F.advance(state, NOW + 60 * MIN);
  assert.equal(result.changed, true);
  assert.equal(result.state.phase, 'work');
  assert.equal(result.state.round, 3);
  assert.equal(result.state.startedAt, NOW + 60 * MIN);
  assert.equal(result.state.endsAt, NOW + 85 * MIN);

  const long = F.advance(state, NOW + 1000 * MIN);
  assert.equal(long.state.endsAt % MIN, 0, 'the grid stays on whole minutes');
});

check('info reports break with the quiet factor and remaining seconds', () => {
  let state = F.start({ focusWork: 25, focusBreak: 5 }, NOW);
  state = F.advance(state, state.endsAt).state;
  const info = F.info(state, state.startedAt + 60 * 1000);
  assert.equal(info.phase, 'break');
  assert.equal(info.break, true);
  assert.equal(info.duck, F.LIMITS.duck);
  assert.equal(info.remaining, 240);
  assert.equal(info.total, 300);
  assert.equal(info.round, 1);
});

check('remaining never goes negative, stop and junk input', () => {
  const state = F.start({}, NOW);
  assert.equal(F.remaining(state, NOW + 1000 * MIN), 0, 'a stale timer shows 0, never negative');
  assert.equal(F.remaining(state, NOW + 10 * MIN), 15 * 60);
  assert.equal(F.stop(), null);
  assert.equal(F.info(null, NOW), null);
  assert.equal(F.remaining(null, NOW), 0);
  assert.equal(F.advance(null, NOW).changed, false);
  assert.equal(F.advance({ running: false }, NOW).changed, false);
  assert.equal(F.nextPhase({ phase: 'work', round: 4 }), 'long');
  assert.equal(F.nextPhase({ phase: 'work', round: 2 }), 'break');
  assert.equal(F.nextPhase({ phase: 'break', round: 2 }), 'work');
  assert.equal(F.nextPhase(null), 'work');
});

console.log(`${checks} passed, 0 failed`);
