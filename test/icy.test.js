'use strict';

/**
 * Unit tests for ICY (internet radio) metadata: header, block, title and the
 * "Artist - Title" split. Reading the stream is tested in the smoke run.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const path = require('node:path');

const I = require(path.join(__dirname, '..', 'lib', 'icy.js'));

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('reads the metadata interval from icy-metaint', () => {
  assert.equal(I.metaInterval({ 'icy-metaint': '16000' }), 16000);
  assert.equal(I.metaInterval({ 'Icy-Metaint': '8192' }), 8192);
  assert.equal(I.metaInterval({ 'ICY-METAINT': '0' }), 0);
  assert.equal(I.metaInterval({}), 0);
  assert.equal(I.metaInterval({ 'icy-metaint': 'abc' }), 0);
  assert.equal(I.metaInterval({ 'icy-metaint': '-5' }), 0);
  assert.equal(I.metaInterval({ 'icy-metaint': '999999999' }), 0);
});

check('parses StreamTitle with single and double quotes', () => {
  assert.equal(I.parseStreamTitle("StreamTitle='Daft Punk - Get Lucky';"), 'Daft Punk - Get Lucky');
  assert.equal(I.parseStreamTitle('StreamTitle="Nina Simone - Feeling Good";StreamUrl="";'), 'Nina Simone - Feeling Good');
  assert.equal(I.parseStreamTitle("StreamTitle='It\\'s My Life - Bon Jovi';"), "It's My Life - Bon Jovi");
  assert.equal(I.parseStreamTitle('StreamTitle='), '');
  assert.equal(I.parseStreamTitle('no metadata here'), '');
  assert.equal(I.parseStreamTitle("StreamTitle='';"), '');
});

check('cleans zero padding, control bytes and extra spaces', () => {
  assert.equal(I.cleanTitle('  A\u0000B\tC   D \u0001 '), 'A B C D');
  assert.equal(I.cleanTitle("Don\\'t Stop"), "Don't Stop");
  assert.equal(I.cleanTitle('x'.repeat(400)).length, 200);
  assert.equal(I.cleanTitle(null), '');
});

check('splits Artist - Title (hyphen and dashes)', () => {
  assert.deepEqual(I.splitTitle('Daft Punk - Get Lucky'), {
    song: 'Daft Punk - Get Lucky',
    artist: 'Daft Punk',
    title: 'Get Lucky',
  });
  assert.deepEqual(I.splitTitle('Nina Simone \u2013 Feeling Good'), {
    song: 'Nina Simone \u2013 Feeling Good',
    artist: 'Nina Simone',
    title: 'Feeling Good',
  });
  assert.deepEqual(I.splitTitle('Nina Simone \u2014 Feeling Good'), {
    song: 'Nina Simone \u2014 Feeling Good',
    artist: 'Nina Simone',
    title: 'Feeling Good',
  });
});

check('keeps a title without a separator intact', () => {
  assert.deepEqual(I.splitTitle('Just a Song'), { song: 'Just a Song', artist: '', title: 'Just a Song' });
  assert.deepEqual(I.splitTitle(''), { song: '', artist: '', title: '' });
  // A hyphen without spaces is part of the word (AC/DC- Thunderstruck, 24-7).
  assert.deepEqual(I.splitTitle('AC/DC- Thunderstruck'), {
    song: 'AC/DC- Thunderstruck',
    artist: '',
    title: 'AC/DC- Thunderstruck',
  });
});

check('refuses local and private hosts', () => {
  ['localhost', '127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.1.1', '100.64.0.1', '::1', 'fd00::1', 'box.local']
    .forEach((host) => assert.equal(I.isPrivateHost(host), true, host));
  ['stream.example.com', '91.65.1.2', '2a02:8109::1', 'api.radio-browser.info'].forEach((host) =>
    assert.equal(I.isPrivateHost(host), false, host)
  );
  assert.equal(I.isPrivateHost(''), true);
});

console.log(`\n${checks} ICY checks passed.`);
