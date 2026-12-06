'use strict';

/**
 * Unit tests for the music alarm (renderer/core/alarm.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'alarm.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const A = sandbox.window.CMAlarm;
assert.ok(A, 'window.CMAlarm fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

// Local dates only (no ISO strings) so the time zone never matters.
const MONDAY_6 = new Date(2026, 11, 7, 6, 0, 0, 0); // Monday, 7 Dec 2026
const MONDAY_8 = new Date(2026, 11, 7, 8, 0, 0, 0);
const local = (date) => ({
  getDay: date.getDay(),
  hours: date.getHours(),
  minutes: date.getMinutes(),
  date: date.getDate(),
});

check('normalize: time, weekdays, snooze, fade and target', () => {
  const conf = A.normalize({
    time: '6:30',
    days: [3, 1, 3, 9, '2'],
    snooze: 5,
    fade: 90,
    enabled: 1,
    target: { kind: 'mix', id: 'daily' },
  });
  assert.equal(conf.time, '06:30');
  assert.equal(JSON.stringify(conf.days), JSON.stringify([1, 2, 3]));
  assert.equal(conf.snooze, 5);
  assert.equal(conf.fade, 90);
  assert.equal(conf.enabled, true);
  assert.equal(JSON.stringify(conf.target), JSON.stringify({ kind: 'mix', id: 'daily' }));

  const junk = A.normalize({ time: '25:99', days: 'x', snooze: 7, fade: 5, target: { kind: 'nope', id: 'x' } });
  assert.equal(junk.time, '07:00');
  assert.equal(JSON.stringify(junk.days), '[]');
  assert.equal(junk.snooze, 10);
  assert.equal(junk.fade, 60);
  assert.equal(JSON.stringify(junk.target), JSON.stringify({ kind: 'favorites', id: '' }));
  assert.equal(A.parseTime('7:05').hours, 7);
  assert.equal(A.parseTime('07:05').minutes, 5);
  assert.equal(A.parseTime('7.05'), null);
  assert.equal(A.formatTime(7, 5), '07:05');
});

check('nextAt: same day, next day, only the chosen weekdays', () => {
  const base = { enabled: true, time: '07:00', days: [] };
  const same = new Date(A.nextAt(base, MONDAY_6.getTime()));
  assert.equal(JSON.stringify(local(same)), JSON.stringify({ getDay: 1, hours: 7, minutes: 0, date: 7 }));

  const tomorrow = new Date(A.nextAt(base, MONDAY_8.getTime()));
  assert.equal(tomorrow.getDate(), 8);
  assert.equal(tomorrow.getHours(), 7);

  const mondays = { enabled: true, time: '07:00', days: [1] };
  const nextMonday = new Date(A.nextAt(mondays, MONDAY_8.getTime()));
  assert.equal(nextMonday.getDate(), 14);
  assert.equal(nextMonday.getDay(), 1);

  const weekend = { enabled: true, time: '09:15', days: [6, 7] };
  const saturday = new Date(A.nextAt(weekend, MONDAY_8.getTime()));
  assert.equal(saturday.getDay(), 6);
  assert.equal(saturday.getDate(), 12);
  assert.equal(saturday.getHours(), 9);
  assert.equal(saturday.getMinutes(), 15);

  assert.equal(A.nextAt({ enabled: false, time: '07:00' }, MONDAY_8.getTime()), 0, 'disabled = never');
  assert.ok(A.nextAt({ enabled: true, time: '07:00', days: [] }, 0) > 0, 'missing now falls back to the clock');
});

check('schedule stores nextAt, dueAt fires once at the time', () => {
  const conf = A.schedule({ enabled: true, time: '07:00' }, MONDAY_6.getTime());
  assert.equal(conf.nextAt, new Date(2026, 11, 7, 7, 0).getTime());
  assert.equal(A.dueAt(conf, MONDAY_6.getTime()), 0);
  assert.equal(A.dueAt(conf, MONDAY_8.getTime()), conf.nextAt, 'time has passed');
  assert.equal(A.dueAt(conf, conf.nextAt), conf.nextAt, 'exact minute counts');

  const rung = A.ring(conf, conf.nextAt);
  assert.equal(rung.lastRungAt, conf.nextAt);
  assert.equal(rung.snoozeUntil, 0);
  assert.equal(rung.nextAt, new Date(2026, 11, 8, 7, 0).getTime(), 'next day planned');
  assert.equal(A.dueAt(rung, conf.nextAt + 1000), 0, 'does not ring twice');
});

check('snooze: 5 or 10 minutes, then due again', () => {
  const conf = A.schedule({ enabled: true, time: '07:00' }, MONDAY_6.getTime());
  const rung = A.ring(conf, conf.nextAt);
  const snoozed = A.snooze(rung, rung.lastRungAt, 5);
  assert.equal(snoozed.snoozeUntil, rung.lastRungAt + 5 * 60 * 1000);
  assert.equal(A.dueAt(snoozed, rung.lastRungAt + 60 * 1000), 0);
  assert.equal(A.dueAt(snoozed, snoozed.snoozeUntil), snoozed.snoozeUntil);

  const ten = A.snooze(rung, rung.lastRungAt, 10);
  assert.equal(ten.snoozeUntil - rung.lastRungAt, 10 * 60 * 1000);
  const fallback = A.snooze(rung, rung.lastRungAt, 7);
  assert.equal(fallback.snoozeUntil - rung.lastRungAt, 10 * 60 * 1000, 'unknown + default 10');
  const again = A.ring(snoozed, snoozed.snoozeUntil);
  assert.equal(again.snoozeUntil, 0);
  assert.equal(again.nextAt, new Date(2026, 11, 8, 7, 0).getTime());
});

check('stop clears the snooze and plans the next day', () => {
  const conf = A.schedule({ enabled: true, time: '07:00' }, MONDAY_6.getTime());
  const rung = A.ring(conf, conf.nextAt);
  const snoozed = A.snooze(rung, rung.lastRungAt, 5);
  const stopped = A.stop(snoozed, rung.lastRungAt + 1000);
  assert.equal(stopped.snoozeUntil, 0);
  assert.equal(A.dueAt(stopped, rung.lastRungAt + 60 * 1000), 0);
  assert.equal(stopped.nextAt, new Date(2026, 11, 8, 7, 0).getTime());
});

check('junk input never throws', () => {
  assert.equal(A.nextAt(null, MONDAY_8.getTime()), 0);
  assert.equal(A.dueAt(null, MONDAY_8.getTime()), 0);
  const conf = A.normalize(null);
  assert.equal(conf.enabled, false);
  assert.equal(A.ring(null, MONDAY_8.getTime()).lastRungAt, MONDAY_8.getTime());
  assert.equal(A.snooze(null, MONDAY_8.getTime()).snoozeUntil, MONDAY_8.getTime() + 10 * 60 * 1000);
  assert.equal(A.isoDay(new Date(2026, 11, 6)), 7, 'Sunday is 7');
  assert.equal(A.isoDay(new Date(2026, 11, 7)), 1, 'Monday is 1');
});

console.log(`${checks} passed, 0 failed`);
