'use strict';

/**
 * Unit tests for the ListenBrainz rules (renderer/core/scrobble.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'scrobble.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const S = sandbox.window.CMScrobble;
assert.ok(S, 'window.CMScrobble fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const json = (value) => JSON.stringify(value);
const track = (duration, extra = {}) => Object.assign({ title: 'Song', artist: 'Band', album: 'Album', duration }, extra);

check('only real titles count: no radio, podcast or preview', () => {
  assert.equal(S.allowed({ kind: 'local', duration: 200 }), true);
  assert.equal(S.allowed({ kind: 'stream', duration: 200 }), true);
  assert.equal(S.allowed({ kind: 'plugin', duration: 200 }), true);
  assert.equal(S.allowed({ kind: 'radio' }), false);
  assert.equal(S.allowed({ kind: 'podcast' }), false);
  assert.equal(S.allowed({ kind: 'preview' }), false);
  assert.equal(S.allowed(null), false);
});

check('threshold: half the length or four minutes, at least 30 seconds', () => {
  assert.equal(S.threshold(track(200)), 100);
  assert.equal(S.threshold(track(300)), 150);
  assert.equal(S.threshold(track(600)), 240, 'capped at four minutes');
  assert.equal(S.threshold(track(29)), 0, 'too short');
  assert.equal(S.threshold(track(30)), 15);
  assert.equal(S.threshold(track(200, { kind: 'preview' })), 0);
  assert.equal(S.threshold(null), 0);
  assert.equal(S.qualifies(track(200), 99), false);
  assert.equal(S.qualifies(track(200), 100), true);
  assert.equal(S.qualifies(track(40), 20), true);
  assert.equal(S.qualifies(track(40, { kind: 'radio' }), 40), false);
});

check('payload carries only artist, title, album and duration', () => {
  const listen = S.listen(
    track(212, { id: 'local:1', url: 'file:///C:/Users/Name/song.mp3', path: 'C:\\Users\\Name', preview: 'https://x/y.mp3' }),
    1700000000000
  );
  assert.equal(listen.listened_at, 1700000000);
  assert.equal(
    json(listen.track_metadata),
    json({
      artist_name: 'Band',
      track_name: 'Song',
      release_name: 'Album',
      additional_info: { submission_client: 'CleanMusic', duration_ms: 212000 },
    })
  );
  assert.equal(json(listen).includes('C:'), false);
  assert.equal(json(listen).includes('http'), false);
  assert.equal(S.listen(track(200, { title: '' })), null);
  assert.equal(S.listen(track(200, { artist: '' })), null);
  assert.equal(S.listen({ kind: 'radio', title: 'x', artist: 'y' }), null);
});

check('buffer keeps the newest 500 and batches in order', () => {
  let buffer = [];
  for (let index = 0; index < 520; index += 1) buffer = S.addToBuffer(buffer, { n: index });
  assert.equal(buffer.length, S.LIMITS.buffer);
  assert.equal(buffer[0].n, 20);
  assert.equal(buffer[buffer.length - 1].n, 519);
  const { batch, rest } = S.takeBatch(buffer, 50);
  assert.equal(batch.length, 50);
  assert.equal(rest.length, 450);
  assert.equal(batch[0].n, 20);
  const all = S.takeBatch(buffer, 1000);
  assert.equal(all.batch.length, 50, 'server batch cap');
  assert.equal(S.takeBatch(null).batch.length, 0);
});

check('backoff doubles, caps at five minutes, respects Retry-After', () => {
  assert.equal(S.backoff(0), 5000);
  assert.equal(S.backoff(1), 10000);
  assert.equal(S.backoff(2), 20000);
  assert.equal(S.backoff(9), 300000);
  assert.equal(S.backoff(1, 45000), 45000, 'server wins');
  assert.equal(S.backoff(0, 600000), 300000, 'still capped');
  assert.equal(S.backoff('x'), 5000);
  assert.equal(S.retryAfterMs('30'), 30000);
  assert.equal(S.retryAfterMs(''), 0);
  assert.equal(S.retryAfterMs('nope'), 0);
  const date = new Date(1700000060000).toUTCString();
  assert.equal(S.retryAfterMs(date, 1700000000000), 60000);
});

console.log(`${checks} passed, 0 failed`);
