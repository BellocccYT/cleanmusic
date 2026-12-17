'use strict';

/**
 * Unit tests for sound quality (renderer/core/quality.js): tiers, labels,
 * header values, plugin variants, the remembered measurements and the file
 * header reader with hand-built FLAC/WAV/AIFF/MP3/MP4/Ogg/WebM/ADTS files.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'quality.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const Q = sandbox.window.CMQuality;
assert.ok(Q, 'window.CMQuality fehlt');
// main.js loads the same file with require().
assert.equal(typeof require(file).probe, 'function');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

/* ---------- helpers to build files ---------- */

const ascii = (text) => Buffer.from(text, 'latin1');
const be32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
};
const be16 = (n) => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n);
  return b;
};
const le32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
};
const le16 = (n) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([be32(body.length + 8), ascii(type), body]);
};
const reader = (buffer) => (offset, length) => buffer.subarray(offset, offset + length);
const probeOf = (buffer, size = buffer.length) => Q.probe(reader(buffer), size);

function streamInfo(sampleRate, channels, bits, samples) {
  const s = Buffer.alloc(34);
  s[10] = (sampleRate >> 12) & 0xff;
  s[11] = (sampleRate >> 4) & 0xff;
  s[12] = ((sampleRate & 0x0f) << 4) | (((channels - 1) & 7) << 1) | (((bits - 1) >> 4) & 1);
  s[13] = (((bits - 1) & 0x0f) << 4) | (Math.floor(samples / 0x100000000) & 0x0f);
  s.writeUInt32BE(samples % 0x100000000, 14);
  return s;
}

function flacFile(sampleRate, channels, bits, seconds, audioBytes) {
  const header = Buffer.from([0x80, 0x00, 0x00, 34]); // last block, STREAMINFO, 34 bytes
  return Buffer.concat([ascii('fLaC'), header, streamInfo(sampleRate, channels, bits, sampleRate * seconds), Buffer.alloc(audioBytes)]);
}

function wavFile({ format = 1, channels = 2, rate = 44100, bits = 16, seconds = 2, extensible = false }) {
  const byteRate = (rate * channels * bits) / 8;
  const fmt = Buffer.concat([
    le16(extensible ? 0xfffe : format),
    le16(channels),
    le32(rate),
    le32(byteRate),
    le16((channels * bits) / 8),
    le16(bits),
    ...(extensible ? [le16(22), le16(bits), le32(3), le16(format), Buffer.alloc(14)] : []),
  ]);
  const dataSize = byteRate * seconds;
  return Buffer.concat([
    ascii('RIFF'),
    le32(36 + fmt.length + dataSize),
    ascii('WAVE'),
    ascii('fmt '),
    le32(fmt.length),
    fmt,
    ascii('data'),
    le32(dataSize),
    Buffer.alloc(64),
  ]);
}

function aiffFile() {
  // 44 100 Hz as an 80-bit extended float: 0x400E AC44 0000 0000 0000.
  const rate = Buffer.from([0x40, 0x0e, 0xac, 0x44, 0, 0, 0, 0, 0, 0]);
  const comm = Buffer.concat([be16(2), be32(441000), be16(16), rate]);
  return Buffer.concat([ascii('FORM'), be32(4 + 8 + comm.length), ascii('AIFF'), ascii('COMM'), be32(comm.length), comm]);
}

// MPEG-1 Layer III, 44.1 kHz, joint stereo, bit rate index 9 = 128 kbps.
function mp3Frames(count, { xing = null } = {}) {
  const frames = [];
  for (let i = 0; i < count; i += 1) {
    const frame = Buffer.alloc(417);
    frame[0] = 0xff;
    frame[1] = 0xfb;
    frame[2] = 0x90;
    frame[3] = 0x40;
    if (i === 0 && xing) {
      frame.write('Xing', 36, 'latin1');
      frame.writeUInt32BE(3, 40);
      frame.writeUInt32BE(xing.frames, 44);
      frame.writeUInt32BE(xing.bytes, 48);
    }
    frames.push(frame);
  }
  return Buffer.concat(frames);
}

function id3(size) {
  const tag = Buffer.alloc(10 + size);
  tag.write('ID3', 0, 'latin1');
  tag[3] = 4;
  tag[6] = (size >> 21) & 0x7f;
  tag[7] = (size >> 14) & 0x7f;
  tag[8] = (size >> 7) & 0x7f;
  tag[9] = size & 0x7f;
  return tag;
}

function mp4File(entry, { timescale = 44100, seconds = 10, sizes = [100000, 100000, 120000] } = {}) {
  const mdhd = box('mdhd', Buffer.alloc(4), Buffer.alloc(8), be32(timescale), be32(timescale * seconds), Buffer.alloc(4));
  const hdlr = box('hdlr', Buffer.alloc(4), Buffer.alloc(4), ascii('soun'), Buffer.alloc(12), Buffer.from([0]));
  const stsd = box('stsd', Buffer.alloc(4), be32(1), entry);
  const stsz = box('stsz', Buffer.alloc(4), be32(0), be32(sizes.length), ...sizes.map(be32));
  const stbl = box('stbl', stsd, stsz);
  const trak = box('trak', box('mdia', mdhd, hdlr, box('minf', stbl)));
  return Buffer.concat([box('ftyp', ascii('M4A '), be32(0), ascii('isomM4A ')), box('moov', trak), box('mdat', Buffer.alloc(32))]);
}

function audioEntry(format, { channels = 2, sampleSize = 16, rate = 44100 } = {}, ...children) {
  return box(
    format,
    Buffer.alloc(6),
    be16(1),
    be16(0),
    be16(0),
    be32(0),
    be16(channels),
    be16(sampleSize),
    be16(0),
    be16(0),
    be32(rate * 65536),
    ...children
  );
}

function esds(avgBitrate) {
  const config = Buffer.concat([Buffer.from([0x40, 0x15, 0, 0, 0]), be32(avgBitrate), be32(avgBitrate)]);
  const decoder = Buffer.concat([Buffer.from([0x04, config.length]), config]);
  const es = Buffer.concat([be16(1), Buffer.from([0]), decoder]);
  return box('esds', Buffer.alloc(4), Buffer.from([0x03, es.length]), es);
}

function alacConfig(bits, channels, rate) {
  return box(
    'alac',
    Buffer.alloc(4),
    be32(4096),
    Buffer.from([0, bits, 40, 10, 14, channels]),
    be16(255),
    be32(0),
    be32(0),
    be32(rate)
  );
}

function oggOpus() {
  const head = Buffer.concat([ascii('OpusHead'), Buffer.from([1, 2]), le16(312), le32(44100), le16(0), Buffer.from([0])]);
  const page = Buffer.alloc(27);
  page.write('OggS', 0, 'latin1');
  page[26] = 1;
  return Buffer.concat([page, Buffer.from([head.length]), head, Buffer.alloc(200)]);
}

function webmOpus() {
  const rate = Buffer.alloc(8);
  rate.writeDoubleBE(48000);
  return Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(40), ascii('A_OPUS'), Buffer.alloc(6), Buffer.from([0xb5, 0x88]), rate, Buffer.alloc(40)]);
}

function adtsFrames(count) {
  const out = [];
  const length = 200;
  for (let i = 0; i < count; i += 1) {
    const frame = Buffer.alloc(length);
    frame[0] = 0xff;
    frame[1] = 0xf1;
    frame[2] = 0x50; // AAC LC, 44.1 kHz
    frame[3] = 0x80 | ((length >> 11) & 3);
    frame[4] = (length >> 3) & 0xff;
    frame[5] = ((length & 7) << 5) | 0x1f;
    frame[6] = 0xfc;
    out.push(frame);
  }
  return Buffer.concat(out);
}

/* ---------- tiers and labels ---------- */

check('tiers follow the bit rate for lossy codecs', () => {
  const at = (bitrate, codec = 'mp3') => Q.tier({ codec, bitrate });
  assert.equal(at(48, 'aac'), 'low');
  assert.equal(at(95.9), 'low');
  assert.equal(at(96), 'medium');
  assert.equal(at(128), 'medium');
  assert.equal(at(159.9, 'opus'), 'medium');
  assert.equal(at(160, 'opus'), 'high');
  assert.equal(at(255), 'high');
  assert.equal(at(256, 'aac'), 'veryhigh');
  assert.equal(at(320), 'veryhigh');
  assert.equal(Q.tier({ codec: 'mp3' }), '', 'no bit rate, no claim');
  assert.equal(Q.tier({ codec: 'opus', bitrate: 2000 }), 'veryhigh', 'lossy never becomes lossless');
  assert.equal(Q.tier(null), '');
});

check('lossless needs a lossless codec, Hi-Res needs more than 16 bit or 48 kHz', () => {
  assert.equal(Q.tier({ codec: 'flac', bitDepth: 16, sampleRate: 44100 }), 'lossless');
  assert.equal(Q.tier({ codec: 'flac' }), 'lossless', 'remote FLAC without header stays plain lossless');
  assert.equal(Q.tier({ codec: 'alac', bitDepth: 16, sampleRate: 48000 }), 'lossless');
  assert.equal(Q.tier({ codec: 'flac', bitDepth: 24, sampleRate: 44100 }), 'hires');
  assert.equal(Q.tier({ codec: 'pcm', bitDepth: 16, sampleRate: 96000 }), 'hires');
  assert.equal(Q.tier({ codec: 'aac', bitDepth: 24, sampleRate: 96000, bitrate: 256 }), 'veryhigh');
  assert.equal(Q.tier({ codec: 'mp3', lossless: true }), 'lossless', 'explicit flag wins');
  assert.ok(Q.rank('hires') > Q.rank('lossless') && Q.rank('lossless') > Q.rank('veryhigh'));
});

check('bit rates read as kbps or Mbps, sample rates as kHz', () => {
  assert.equal(Q.formatBitrate(128), '128 kbps');
  assert.equal(Q.formatBitrate(127.95), '128 kbps');
  assert.equal(Q.formatBitrate(1411.2, 'de'), '1,4 Mbps');
  assert.equal(Q.formatBitrate(1411.2, 'en'), '1.4 Mbps');
  assert.equal(Q.formatBitrate(999.7, 'de'), '1,0 Mbps');
  assert.equal(Q.formatBitrate(0), '');
  assert.equal(Q.formatBitrate(Infinity), '');
  assert.equal(Q.formatRate(44100, 'de'), '44,1 kHz');
  assert.equal(Q.formatRate(48000, 'en'), '48 kHz');
  assert.equal(Q.detail({ codec: 'flac', bitDepth: 24, sampleRate: 96000 }, 'de'), 'FLAC · 24 bit / 96 kHz');
  assert.equal(Q.detail({ codec: 'opus', sampleRate: 48000, bitDepth: 16 }, 'de'), 'Opus · 48 kHz', 'no bit depth for lossy');
  assert.equal(Q.detail({ codec: 'mp4a.40.2' }), 'AAC');
  const shown = Q.describe({ codec: 'pcm', bitDepth: 16, sampleRate: 44100, bitrate: 1411.2, basis: 'file' }, 'de');
  assert.equal(shown.tier, 'lossless');
  assert.equal(shown.bitrate, '1,4 Mbps');
  assert.equal(shown.detail, 'WAV · 16 bit / 44,1 kHz');
  assert.equal(shown.basis, 'file');
});

check('codecs from names, content types and file names', () => {
  assert.equal(Q.codecId('mp4a.40.2'), 'aac');
  assert.equal(Q.codecId('mp4a.40.5'), 'aac');
  assert.equal(Q.codecId('mp4a.6B'), 'mp3');
  assert.equal(Q.codecId('OPUS'), 'opus');
  assert.equal(Q.codecId('AAC+'), 'aac');
  assert.equal(Q.codecId('pcm_s24le'), 'pcm');
  assert.equal(Q.codecId('banana'), '');
  assert.equal(Q.codecFromType('audio/mpeg'), 'mp3');
  assert.equal(Q.codecFromType('audio/x-m4p'), 'aac');
  assert.equal(Q.codecFromType('audio/webm; codecs="opus"'), 'opus');
  assert.equal(Q.codecFromType('audio/webm'), 'webm');
  assert.equal(Q.codecFromType('audio/flac'), 'flac');
  assert.equal(Q.codecFromType('text/html'), '');
  assert.equal(Q.codecFromUrl('C:\\Musik\\Album\\01 Song.FLAC'), 'flac');
  assert.equal(Q.codecFromUrl('file:///C:/Musik/song.wav'), 'pcm');
  assert.equal(Q.codecFromUrl('https://cdn.example/x/track.m4a?token=1'), 'm4a', 'm4a may be AAC or ALAC');
  assert.equal(Q.codecFromUrl('https://cdn.example/stream'), '');
  assert.equal(Q.isLossless('flac'), true);
  assert.equal(Q.isLossless('m4a'), false);
});

/* ---------- where the numbers come from ---------- */

check('media headers give the size, codec and a station bit rate', () => {
  const deezer = Q.fromHeaders({ status: 206, range: 'bytes 0-1/479827', type: 'audio/mpeg' });
  assert.equal(deezer.size, 479827);
  assert.equal(deezer.codec, 'mp3');
  const kbps = Q.fromSize(deezer.size, 30);
  assert.equal(kbps, 128);
  assert.equal(Q.tier({ codec: 'mp3', bitrate: kbps }), 'medium');

  assert.equal(Q.fromHeaders({ status: 200, length: '1000' }).size, 1000);
  assert.equal(Q.fromHeaders({ status: 206, length: '1000', range: 'bytes 0-999/*' }).size, undefined, 'no total, no size');
  const radio = Q.fromHeaders({ status: 200, type: 'audio/aacp', icyBr: '128,128' });
  assert.deepEqual([radio.codec, radio.bitrate, radio.basis], ['aac', 128, 'station']);
  const ice = Q.fromHeaders({ type: 'audio/mpeg', iceInfo: 'ice-samplerate=44100;ice-bitrate=192;ice-channels=2' });
  assert.deepEqual([ice.bitrate, ice.sampleRate, ice.channels], [192, 44100, 2]);
  assert.equal(Q.fromSize(0, 30), 0);
  assert.equal(Q.fromSize(1000, Infinity), 0);
});

check('plugin streams report codec and bit rate', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(Q.parseFormatText('m4a · mp4a.40.2 · 129 kbps'))), { bitrate: 129, codec: 'aac' });
  assert.equal(Q.parseFormatText('webm · opus · 135 kbps').codec, 'opus');
  assert.equal(Q.parseFormatText('FLAC 24-bit 96 kHz').bitDepth, 24);
  assert.equal(Q.parseFormatText('1,4 Mbps').bitrate, 1400);
  const info = Q.fromStream({ format: 'webm · opus · 135 kbps', codec: 'webm', sampleRate: 48000 });
  assert.deepEqual([info.codec, info.bitrate, info.sampleRate, info.basis], ['opus', 135, 48000, 'reported']);
  assert.equal(Q.fromStream({}), null);
});

check('merge: later parts win, containers never replace a codec', () => {
  const info = Q.merge(
    { codec: 'aac', bitrate: 256, basis: 'nominal' },
    { codec: 'm4a', size: 10 },
    { bitrate: 266.4, basis: 'measured', sampleRate: 44100 }
  );
  assert.deepEqual([info.codec, info.bitrate, info.basis, info.sampleRate], ['aac', 266.4, 'measured', 44100]);
  assert.equal(Q.merge({ codec: 'webm' }, { codec: 'opus' }).codec, 'opus');
  assert.equal(Q.merge(null, undefined).codec, undefined);
});

check('known before playing: previews, stations, files', () => {
  const deezer = Q.nominalFor({ kind: 'preview', source: 'deezer' });
  assert.deepEqual([deezer.codec, deezer.bitrate, deezer.basis], ['mp3', 128, 'nominal']);
  assert.equal(Q.tier(Q.nominalFor({ kind: 'preview', source: 'apple' })), 'veryhigh');
  const station = Q.nominalFor({ kind: 'radio', meta: 'Germany · MP3 · 128 kbps' });
  assert.deepEqual([station.codec, station.bitrate, station.basis], ['mp3', 128, 'station']);
  assert.equal(Q.nominalFor({ kind: 'radio', meta: 'Germany' }), null);
  assert.equal(Q.tier(Q.nominalFor({ kind: 'local', path: 'D:\\a\\b.flac' })), 'lossless');
  assert.equal(Q.tier(Q.nominalFor({ kind: 'local', path: 'D:\\a\\b.mp3' })), '', 'mp3 needs a bit rate');
  assert.equal(Q.nominalFor({ kind: 'plugin', pluginId: 'ytdlp' }), null);
  assert.equal(Q.nominalFor(null), null);
});

/* ---------- versions and the user's choice ---------- */

const YT = {
  url: 'https://media.example/default',
  format: 'm4a · mp4a.40.2 · 129 kbps',
  variants: [
    { url: 'https://media.example/249', codec: 'opus', bitrate: 50 },
    { url: 'https://media.example/250', codec: 'opus', bitrate: 70 },
    { url: 'https://media.example/251', codec: 'opus', bitrate: 135 },
    { url: 'https://media.example/default', codec: 'mp4a.40.2', bitrate: 129 },
    { url: 'https://media.example/139', codec: 'mp4a.40.5', bitrate: 48 },
    { url: 'https://media.example/251', codec: 'opus', bitrate: 135 },
    { url: '', codec: 'opus', bitrate: 999 },
  ],
};

check('variants: unique, with tiers, only when there is a choice', () => {
  const list = Q.variantsOf(YT);
  assert.equal(list.length, 5, 'duplicates and empty URLs are dropped');
  assert.deepEqual(
    Array.from(list, (item) => item.tier),
    ['low', 'low', 'medium', 'medium', 'low']
  );
  assert.equal(Q.variantsOf({ url: 'https://x/a', variants: [{ url: 'https://x/a', bitrate: 128 }] }).length, 0);
  assert.equal(Q.variantsOf({ url: 'https://x/a' }).length, 0);
  const own = Q.variantsOf({ url: 'https://x/own', format: 'aac 128 kbps', variants: [{ url: 'https://x/b', bitrate: 64 }] });
  assert.equal(own.length, 2, 'the stream URL counts as a version');
  assert.equal(own[1].id, 'default');
});

check('pickVariant: best that fits the choice, else the smallest', () => {
  const list = Q.variantsOf(YT);
  const pick = (pref, items = list) => {
    const chosen = Q.pickVariant(items, pref);
    return chosen ? chosen.url.split('/').pop() : null;
  };
  assert.equal(pick('auto'), null, 'auto keeps what the source chose');
  assert.equal(pick('low'), '250');
  assert.equal(pick('medium'), '251');
  assert.equal(pick('high'), '251');
  assert.equal(pick('max'), '251');
  assert.equal(pick('bogus'), null);

  const wide = Q.variantsOf({
    url: 'https://x/flac',
    variants: [
      { url: 'https://x/flac', codec: 'flac', bitDepth: 16, sampleRate: 44100 },
      { url: 'https://x/hires', codec: 'flac', bitDepth: 24, sampleRate: 96000 },
      { url: 'https://x/320', codec: 'mp3', bitrate: 320 },
      { url: 'https://x/128', codec: 'mp3', bitrate: 128 },
    ],
  });
  assert.equal(pick('max', wide), 'hires');
  assert.equal(pick('high', wide), '320');
  assert.equal(pick('medium', wide), '128');
  assert.equal(pick('low', wide), '128', 'nothing low: the smallest version');
  assert.equal(Q.normalizePref('max'), 'max');
  assert.equal(Q.normalizePref('ultra'), 'auto');
});

/* ---------- remembered measurements ---------- */

check('cache: remember, recall, typical values and trimming', () => {
  let cache = Q.normalizeCache(null);
  cache = Q.remember(cache, 'deezer:1', { codec: 'mp3', bitrate: 127.95, basis: 'measured' }, { mode: 'preview' }, 10);
  const back = Q.recall(cache, 'deezer:1');
  assert.deepEqual([back.codec, back.bitrate, back.basis, back.mode], ['mp3', 128, 'measured', 'preview']);
  assert.equal(cache.items['deezer:1'].t, 'medium');
  assert.equal(Q.recall(cache, 'nope'), null);
  cache = Q.remember(cache, 'empty', {}, null, 11);
  assert.equal(cache.items.empty, undefined, 'nothing known, nothing stored');

  cache = Q.rememberTypical(cache, 'ytdlp|high', { codec: 'opus', bitrate: 135 }, 12);
  const typical = Q.typicalFor(cache, 'ytdlp|high');
  assert.equal(typical.estimate, true);
  assert.equal(typical.bitrate, 135);
  assert.equal(Q.typicalFor(cache, 'ytdlp|low'), null);

  const big = { items: {}, typical: {} };
  for (let i = 0; i < Q.CACHE_MAX + 201; i += 1) Q.remember(big, `id${i}`, { codec: 'mp3', bitrate: 128 }, null, i);
  assert.equal(Object.keys(big.items).length, Q.CACHE_MAX, 'oldest entries go');
  assert.equal(big.items.id0, undefined);
  assert.ok(big.items[`id${Q.CACHE_MAX + 200}`]);

  const clean = Q.normalizeCache({ items: { a: { c: 'flac', b: 24, r: 96000, at: 1 }, bad: 'x', junk: { z: 1 } }, typical: 5 });
  assert.equal(Object.keys(clean.items).join(), 'a');
  assert.equal(clean.items.a.t, 'hires');
  assert.equal(Object.keys(clean.typical).length, 0);
});

/* ---------- file headers ---------- */

check('FLAC 24/96 is Hi-Res with the real audio bit rate', () => {
  const buffer = flacFile(96000, 2, 24, 10, 3000000);
  const info = probeOf(buffer);
  assert.deepEqual([info.codec, info.sampleRate, info.bitDepth, info.channels, info.lossless], ['flac', 96000, 24, 2, true]);
  assert.equal(info.duration, 10);
  assert.equal(info.bitrate, 2400);
  assert.equal(info.basis, 'file');
  const done = Q.finishProbe(info, 0);
  assert.equal(Q.tier(done), 'hires');
  assert.equal(Q.formatBitrate(done.bitrate, 'de'), '2,4 Mbps');
  assert.equal(Q.tier(probeOf(flacFile(44100, 2, 16, 2, 100))), 'lossless');
});

check('FLAC behind an ID3 tag and with a big picture block', () => {
  const picture = Buffer.concat([Buffer.from([0x06, 0x00, 0x10, 0x00]), Buffer.alloc(4096)]);
  const flac = Buffer.concat([
    ascii('fLaC'),
    Buffer.from([0x00, 0x00, 0x00, 34]),
    streamInfo(48000, 2, 16, 48000 * 4),
    Buffer.from([0x86]), // last block flag on the picture
    picture.subarray(1),
    Buffer.alloc(500),
  ]);
  const info = probeOf(Buffer.concat([id3(30), flac]));
  assert.deepEqual([info.codec, info.sampleRate, info.bitDepth], ['flac', 48000, 16]);
  assert.equal(info.bitrate, 1, '500 audio bytes over 4 s');
});

check('WAV and AIFF: exact PCM bit rates', () => {
  const cd = probeOf(wavFile({}));
  assert.deepEqual([cd.codec, cd.sampleRate, cd.bitDepth, cd.bitrate, cd.duration], ['pcm', 44100, 16, 1411.2, 2]);
  assert.equal(Q.tier(cd), 'lossless');
  const studio = probeOf(wavFile({ rate: 48000, bits: 24, extensible: true }));
  assert.deepEqual([studio.codec, studio.bitDepth, studio.bitrate], ['pcm', 24, 2304]);
  assert.equal(Q.tier(studio), 'hires');
  const float = probeOf(wavFile({ format: 3, bits: 32 }));
  assert.equal(float.lossless, true);
  const adpcm = probeOf(wavFile({ format: 2, bits: 4 }));
  assert.equal(adpcm.lossless, false);
  const aiff = probeOf(aiffFile());
  assert.deepEqual([aiff.codec, aiff.sampleRate, aiff.bitDepth, aiff.bitrate, aiff.duration], ['aiff', 44100, 16, 1411.2, 10]);
});

check('MP3: constant rate from the frame, VBR from the Xing header', () => {
  const cbr = Buffer.concat([id3(120), mp3Frames(20)]);
  const info = probeOf(cbr);
  assert.deepEqual([info.codec, info.sampleRate, info.channels, info.bitrate], ['mp3', 44100, 2, 128]);
  // 20 frames of 1152 samples ≈ 0.52 s – the average fits, the frame value stays.
  const done = Q.finishProbe(info, (20 * 1152) / 44100);
  assert.equal(done.bitrate, 128);
  assert.equal(Q.tier(done), 'medium');
  // A file far bigger than 128 kbps suggests (VBR without header): measured wins.
  const bigger = Q.finishProbe(Object.assign({}, info, { audioBytes: 200000 }), 5);
  assert.equal(bigger.bitrate, 320);
  assert.equal(bigger.basis, 'measured');

  const vbr = probeOf(mp3Frames(5, { xing: { frames: 1000, bytes: 640000 } }));
  assert.equal(Math.round(vbr.duration * 100) / 100, 26.12);
  assert.equal(vbr.bitrate, 196);
  assert.equal(vbr.basis, 'file');
  assert.equal(Q.tier(vbr), 'high');
});

check('MP4: AAC from esds + sample sizes, ALAC with its own config', () => {
  const aac = probeOf(mp4File(audioEntry('mp4a', {}, esds(256000))));
  assert.deepEqual([aac.codec, aac.sampleRate, aac.channels, aac.duration], ['aac', 44100, 2, 10]);
  assert.equal(aac.bitrate, 256, '320 000 sample bytes over 10 s');
  assert.equal(Q.tier(aac), 'veryhigh');

  const esdsOnly = probeOf(mp4File(audioEntry('mp4a', {}, esds(160000)), { sizes: [] }));
  assert.equal(esdsOnly.bitrate, 160);

  const alac = probeOf(mp4File(audioEntry('alac', { sampleSize: 16, rate: 44100 }, alacConfig(24, 2, 96000))));
  assert.deepEqual([alac.codec, alac.lossless, alac.bitDepth, alac.sampleRate], ['alac', true, 24, 96000]);
  assert.equal(Q.tier(alac), 'hires');

  const video = probeOf(Buffer.concat([box('ftyp', ascii('isom')), box('mdat', Buffer.alloc(8))]));
  assert.equal(video.codec, 'm4a', 'no moov: only the container is known');
});

check('Ogg Opus, WebM Opus and ADTS AAC', () => {
  const ogg = probeOf(oggOpus(), 1000000);
  assert.deepEqual([ogg.codec, ogg.sampleRate, ogg.channels], ['opus', 48000, 2]);
  const done = Q.finishProbe(ogg, 60);
  assert.equal(done.bitrate, 133.3);
  assert.equal(done.basis, 'measured');
  assert.equal(Q.tier(done), 'medium');

  const webm = probeOf(webmOpus());
  assert.deepEqual([webm.codec, webm.sampleRate], ['opus', 48000]);

  const adts = probeOf(adtsFrames(4));
  assert.deepEqual([adts.codec, adts.sampleRate, adts.channels], ['aac', 44100, 2]);
});

check('unknown or broken files give nothing instead of a guess', () => {
  assert.equal(probeOf(Buffer.alloc(0)), null);
  assert.equal(probeOf(Buffer.from('hello world, not audio')), null);
  assert.equal(Q.probe(null, 10), null);
  assert.equal(Q.probe(() => {
    throw new Error('read failed');
  }, 10), null);
  assert.equal(Q.id3Size(Buffer.from('ID3')), 0);
  assert.equal(Q.finishProbe(null, 10), null);
});

console.log(`quality: ${checks} passed, 0 failed`);
