'use strict';

/**
 * Unit tests for the plain-text Spotify test report (Phase 1).
 * The report must never contain tokens, client IDs, e-mails, usernames,
 * account IDs or device names.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'spotify-report.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const Report = sandbox.window.CMSpotifyReport;

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('report contains version, Widevine, events, connect result and test play result', () => {
  const report = Report.buildReport({
    appVersion: '2.17.1',
    widevine: { found: true, version: '4.10.2891.0' },
    events: [
      { at: '2026-12-20T12:00:00.000Z', type: 'ready', message: '' },
      { at: '2026-12-20T12:00:01.000Z', type: 'playback_error', message: 'Could not play' },
    ],
    connect: { status: 'timeout', ms: 15000 },
    testPlay: { started: true, status: 204, device: true, sound: true, positionMs: 1234, paused: false },
  });
  assert.ok(report.includes('App-Version: 2.17.1'));
  assert.ok(report.includes('Widevine-CDM: gefunden (Version 4.10.2891.0)'));
  assert.ok(report.includes('[2026-12-20T12:00:00.000Z] ready'));
  assert.ok(report.includes('[2026-12-20T12:00:01.000Z] playback_error: Could not play'));
  assert.ok(report.includes('connect(): Timeout nach 15 s'));
  assert.ok(report.includes('Testtitel abspielen: HTTP 204 · Gerät erschienen: ja · Ton laut Player-State: ja · Position 1234 ms · paused=false'));
});

check('report strips tokens, client IDs, e-mails, usernames and device data from free text', () => {
  const fake = {
    token: 'BQB_FakeTokenValue1234567890abcdef',
    refresh: 'AQA_fakeRefreshToken0987654321zyxw',
    clientId: '0123456789abcdef0123456789abcdef',
    mail: 'tester@example.com',
    generic: 'AbCdEf1234567890XyZ',
    device: 'my-personal-device-name',
  };
  const report = Report.buildReport({
    appVersion: '2.17.1',
    widevine: { found: false, version: '' },
    events: [
      {
        at: '2026-12-20T12:00:01.000Z',
        type: 'authentication_error',
        message: `Bearer ${fake.token} access_token=${fake.refresh} client_id=${fake.clientId} ${fake.mail} user=${fake.generic}`,
      },
    ],
    connect: { status: 'error', message: `failed for ${fake.mail} ${fake.token}` },
    testPlay: { started: true, status: 404, device: false, sound: false, error: `device ${fake.device}` },
  });
  Object.values(fake).forEach((value) => {
    if (value === fake.device) return; // the builder never receives a device name field
    assert.equal(report.includes(value), false, `Bericht enthält ${value}`);
  });
  assert.equal(report.includes(fake.device), false);
  assert.ok(report.includes('[entfernt]'));
  assert.ok(report.includes('Widevine-CDM: nicht gefunden'));
  assert.ok(report.includes('HTTP 404'));
  assert.ok(report.includes('Gerät erschienen: nein'));
});

check('report handles idle state and false/error connect results', () => {
  const idle = Report.buildReport({ appVersion: '', widevine: {}, events: [], connect: {}, testPlay: {} });
  assert.ok(idle.includes('App-Version: unbekannt'));
  assert.ok(idle.includes('Widevine-CDM: nicht gefunden'));
  assert.ok(idle.includes('connect(): nicht gestartet'));
  assert.ok(idle.includes('(keine)'));
  assert.ok(idle.includes('Testtitel abspielen: nicht gestartet'));

  assert.ok(Report.buildReport({ connect: { status: 'ok', value: true } }).includes('connect(): Erfolg (true)'));
  assert.ok(Report.buildReport({ connect: { status: 'ok', value: false } }).includes('connect(): Erfolg (false)'));
  assert.ok(Report.buildReport({ connect: { status: 'false' } }).includes('connect(): false'));
  assert.ok(Report.buildReport({ connect: { status: 'error', message: 'kaputt' } }).includes('connect(): Fehler: kaputt'));
});

console.log(`${checks} passed, 0 failed`);
