'use strict';

/**
 * Sound quality (2.17) – window.CMQuality, also required by main.js.
 *
 * Every title shows what it really plays: a tier (Niedrig … Hi-Res) and the
 * bit rate in kbps or Mbps. The numbers come from the media itself, never
 * from wishful thinking:
 *  - remote files: total size from the media response (Content-Range or
 *    Content-Length) divided by the duration, codec from the Content-Type,
 *  - radio: the station's own bit rate (icy-br, ice-audio-info, station list),
 *  - local files: read from the file header (FLAC, WAV, AIFF, MP3, MP4/M4A,
 *    Ogg, WebM, ADTS) – see probe(),
 *  - source plugins: what the plugin reports (`bitrate`, `codec`, `variants`).
 * Catalogue previews have one fixed quality (NOMINAL, measured once).
 *
 * The user's choice (`settings.streamQuality`) only matters where a source
 * offers several versions of the same title (plugin `variants`): pickVariant
 * chooses one. Nothing here claims more than the file holds – a lossless
 * label needs a lossless codec, Hi-Res needs more than 16 bit or 48 kHz.
 *
 * Pure and DOM-free; tested in test/quality.test.js.
 */
(function () {
  const TIERS = ['low', 'medium', 'high', 'veryhigh', 'lossless', 'hires'];
  const RANK = { low: 1, medium: 2, high: 3, veryhigh: 4, lossless: 5, hires: 6 };
  // Lossy tiers by bit rate (kbps): below 96 low, below 160 medium, below 256 high.
  const STEPS = [
    [96, 'low'],
    [160, 'medium'],
    [256, 'high'],
  ];
  // What the user can choose. 'auto' leaves the choice to the source.
  const PREFS = ['auto', 'low', 'medium', 'high', 'max'];
  // Highest tier each choice accepts ('high' = best lossy).
  const PREF_CAP = { low: 1, medium: 2, high: 4, max: 6 };
  const LOSSLESS = ['flac', 'alac', 'pcm', 'aiff', 'ape', 'wavpack'];
  // Containers only say where the sound sits, not how it was compressed.
  const CONTAINERS = ['ogg', 'webm', 'm4a'];
  const NAMES = {
    mp3: 'MP3',
    mp2: 'MP2',
    mp1: 'MP1',
    aac: 'AAC',
    opus: 'Opus',
    vorbis: 'Vorbis',
    flac: 'FLAC',
    alac: 'ALAC',
    pcm: 'WAV',
    aiff: 'AIFF',
    ape: 'APE',
    wavpack: 'WavPack',
    ac3: 'AC-3',
    wma: 'WMA',
    adpcm: 'ADPCM',
    ogg: 'Ogg',
    webm: 'WebM',
    m4a: 'M4A',
  };
  // Catalogue previews, measured in December 2026: a Deezer preview is an MP3
  // of 479 827 bytes for 30 s (128 kbps), an Apple preview an AAC of ~1 MB.
  const NOMINAL = {
    deezer: { codec: 'mp3', bitrate: 128 },
    apple: { codec: 'aac', bitrate: 256 },
  };
  const CACHE_MAX = 3000;
  const BASES = ['measured', 'file', 'station', 'reported', 'nominal'];

  /* ---------------------------------------------------------------- *
   * Codecs
   * ---------------------------------------------------------------- */

  const CODEC_PATTERNS = [
    [/^(mp4a\.(69|6b|40\.34)|mp3|mpga|mpeg3|mpeg-?1 layer ?3|layer ?iii|a_mpeg\/l3|\.mp3)$/, 'mp3'],
    [/^(mp2|mp2a|mpeg-?1 layer ?2|a_mpeg\/l2)$/, 'mp2'],
    [/^(mp4a(\.40(\.\d+)?)?|aac\+?|aac[-_ ]?lc|he-?aac(v2)?|aacp|a_aac.*)$/, 'aac'],
    [/^(opus|a_opus)$/, 'opus'],
    [/^(vorbis|a_vorbis)$/, 'vorbis'],
    [/^(flac|a_flac)$/, 'flac'],
    [/^alac$/, 'alac'],
    [/^(pcm.*|lpcm|wav|wave|s(16|24|32)[lb]e|f(32|64)[lb]e|a_pcm.*|sowt|twos|in24|in32|fl32|fl64|raw)$/, 'pcm'],
    [/^aiff?$/, 'aiff'],
    [/^(ac-?3|ec-?3|eac-?3|a_e?ac3)$/, 'ac3'],
    [/^wma.*$/, 'wma'],
    [/^ape$/, 'ape'],
    [/^(wv|wavpack)$/, 'wavpack'],
    [/^(ogg|oga)$/, 'ogg'],
    [/^webm$/, 'webm'],
  ];

  function codecId(value) {
    const raw = String(value || '')
      .trim()
      .toLowerCase();
    if (!raw) return '';
    for (const [pattern, id] of CODEC_PATTERNS) if (pattern.test(raw)) return id;
    return '';
  }

  function codecName(value) {
    const id = codecId(value) || String(value || '').toLowerCase();
    return NAMES[id] || '';
  }

  function isContainer(codec) {
    return CONTAINERS.includes(codec);
  }

  function isLossless(codec) {
    return LOSSLESS.includes(codecId(codec));
  }

  const TYPE_CODECS = [
    [/^audio\/(mpeg|mp3|mpeg3|x-mpeg|x-mp3|mpg)$/, 'mp3'],
    [/^(audio\/(mp4|x-m4a|m4a|aac|aacp|x-aac|x-m4p|mp4a-latm)|video\/mp4)$/, 'aac'],
    [/^audio\/opus$/, 'opus'],
    [/^(audio|video)\/webm$/, 'webm'],
    [/^(audio|application)\/(ogg|x-ogg|vorbis|oga)$/, 'ogg'],
    [/^audio\/(flac|x-flac)$/, 'flac'],
    [/^audio\/(wav|x-wav|wave|vnd\.wave|x-pn-wav)$/, 'pcm'],
    [/^audio\/(aiff|x-aiff)$/, 'aiff'],
  ];

  // "audio/webm; codecs=opus" → opus, "audio/mpeg" → mp3.
  function codecFromType(value) {
    const text = String(value || '').toLowerCase();
    const named = text.match(/codecs\s*=\s*"?([a-z0-9.+-]+)/);
    if (named && codecId(named[1]) && !isContainer(codecId(named[1]))) return codecId(named[1]);
    const type = text.split(';')[0].trim();
    for (const [pattern, id] of TYPE_CODECS) if (pattern.test(type)) return id;
    return '';
  }

  const EXT_CODECS = {
    mp3: 'mp3',
    mp2: 'mp2',
    aac: 'aac',
    m4p: 'aac',
    m4a: 'm4a',
    mp4: 'm4a',
    opus: 'opus',
    webm: 'webm',
    weba: 'webm',
    ogg: 'ogg',
    oga: 'ogg',
    flac: 'flac',
    wav: 'pcm',
    aif: 'aiff',
    aiff: 'aiff',
    wma: 'wma',
    alac: 'alac',
    ape: 'ape',
    wv: 'wavpack',
  };

  // A path or URL ending in ".flac" → flac. Ambiguous containers (m4a = AAC or
  // ALAC, ogg = Vorbis or Opus) stay containers until the header is read.
  function codecFromUrl(value) {
    const text = String(value || '').split(/[?#]/)[0];
    const name = text.split(/[\\/]/).pop() || '';
    const dot = name.lastIndexOf('.');
    if (dot < 0) return '';
    return EXT_CODECS[name.slice(dot + 1).toLowerCase()] || '';
  }

  /* ---------------------------------------------------------------- *
   * Tiers and labels
   * ---------------------------------------------------------------- */

  function lossOf(info) {
    if (info && typeof info.lossless === 'boolean') return info.lossless;
    return isLossless(info && info.codec);
  }

  function tier(info) {
    if (!info) return '';
    if (lossOf(info)) {
      return Number(info.bitDepth) > 16 || Number(info.sampleRate) > 48000 ? 'hires' : 'lossless';
    }
    const kbps = Number(info.bitrate);
    if (!(kbps > 0) || !Number.isFinite(kbps)) return '';
    for (const [limit, id] of STEPS) if (kbps < limit) return id;
    return 'veryhigh';
  }

  function rank(id) {
    return RANK[id] || 0;
  }

  function round1(value) {
    return Math.round(Number(value) * 10) / 10;
  }

  function formatBitrate(kbps, locale) {
    const value = Number(kbps);
    if (!(value > 0) || !Number.isFinite(value)) return '';
    if (Math.round(value) >= 1000) {
      return `${(value / 1000).toLocaleString(locale || 'de', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })} Mbps`;
    }
    return `${Math.round(value)} kbps`;
  }

  function formatRate(hz, locale) {
    const value = Number(hz);
    if (!(value > 0)) return '';
    return `${(value / 1000).toLocaleString(locale || 'de', { maximumFractionDigits: 1 })} kHz`;
  }

  // "FLAC · 24 bit / 96 kHz", "Opus · 48 kHz", "MP3".
  function detail(info, locale) {
    if (!info) return '';
    const parts = [];
    const name = codecName(info.codec);
    if (name) parts.push(name);
    const depth = lossOf(info) && Number(info.bitDepth) > 0 ? `${Math.round(info.bitDepth)} bit` : '';
    const shape = [depth, formatRate(info.sampleRate, locale)].filter(Boolean).join(' / ');
    if (shape) parts.push(shape);
    return parts.join(' · ');
  }

  function describe(info, locale) {
    const id = tier(info);
    return {
      tier: id,
      bitrate: formatBitrate(info && info.bitrate, locale),
      detail: detail(info, locale),
      basis: (info && info.basis) || '',
      estimate: Boolean(info && info.estimate),
    };
  }

  /* ---------------------------------------------------------------- *
   * Where the numbers come from
   * ---------------------------------------------------------------- */

  function fromSize(bytes, seconds) {
    const size = Number(bytes);
    const secs = Number(seconds);
    if (!(size > 0) || !(secs > 0) || !Number.isFinite(secs)) return 0;
    return round1((size * 8) / secs / 1000);
  }

  // "bytes 0-1023/4567890" → 4567890 ("*" = unknown → 0).
  function parseContentRange(value) {
    const match = String(value || '').match(/\/\s*(\d+)\s*$/);
    return match ? Number(match[1]) : 0;
  }

  // "ice-samplerate=44100;ice-bitrate=128;ice-channels=2"
  function parseIceInfo(value) {
    const out = {};
    String(value || '')
      .split(/[;&]/)
      .forEach((pair) => {
        const [rawKey, rawValue] = pair.split('=');
        const key = String(rawKey || '')
          .trim()
          .toLowerCase()
          .replace(/^ice-/, '');
        const number = Number(String(rawValue || '').trim());
        if (!(number > 0)) return;
        if (key === 'samplerate') out.sampleRate = number;
        else if (key === 'bitrate') out.bitrate = number;
        else if (key === 'channels') out.channels = number;
      });
    return out;
  }

  // Header values of a media response (main.js records them): total size,
  // codec from the Content-Type, a station's announced bit rate.
  function fromHeaders(input) {
    const h = input || {};
    const out = {};
    const status = Number(h.status) || 0;
    const total = parseContentRange(h.range);
    const length = Number(h.length) || 0;
    if (total > 0) out.size = total;
    else if (status === 200 && length > 0) out.size = length;
    const codec = codecFromType(h.type);
    if (codec) out.codec = codec;
    const ice = parseIceInfo(h.iceInfo);
    const announced = Number(String(h.icyBr || '').split(',')[0]) || ice.bitrate || 0;
    if (announced > 0 && announced < 10000) {
      out.bitrate = announced;
      out.basis = 'station';
    }
    const rate = Number(h.icySr) || ice.sampleRate || 0;
    if (rate > 0) out.sampleRate = rate;
    if (ice.channels) out.channels = ice.channels;
    return out;
  }

  // "m4a · mp4a.40.2 · 129 kbps", "MP3 · 128 kbps", "FLAC 24 bit 96 kHz".
  function parseFormatText(text) {
    const value = String(text || '');
    const out = {};
    const mbps = value.match(/(\d+(?:[.,]\d+)?)\s*mbit|(\d+(?:[.,]\d+)?)\s*mbps/i);
    const kbps = value.match(/(\d+(?:[.,]\d+)?)\s*(kbps|kbit|kb\/s)/i);
    if (mbps) out.bitrate = Number(String(mbps[1] || mbps[2]).replace(',', '.')) * 1000;
    else if (kbps) out.bitrate = Number(kbps[1].replace(',', '.'));
    const khz = value.match(/(\d+(?:[.,]\d+)?)\s*khz/i);
    if (khz) out.sampleRate = Math.round(Number(khz[1].replace(',', '.')) * 1000);
    const bits = value.match(/(\d{1,2})\s*-?\s*bit\b/i);
    if (bits) out.bitDepth = Number(bits[1]);
    const tokens = value.split(/[\s·|,;/()]+/).filter(Boolean);
    let container = '';
    for (const token of tokens) {
      const id = codecId(token) || (EXT_CODECS[token.toLowerCase()] || '');
      if (!id) continue;
      if (isContainer(id)) {
        container = container || id;
        continue;
      }
      out.codec = id;
      break;
    }
    if (!out.codec && container) out.codec = container;
    return out;
  }

  const NUMBER_FIELDS = ['bitrate', 'sampleRate', 'bitDepth', 'channels'];

  // What a source plugin reports about a stream (or one of its variants).
  function fromStream(stream) {
    if (!stream || typeof stream !== 'object') return null;
    const out = parseFormatText(stream.format);
    const codec = codecId(stream.codec);
    if (codec && !(isContainer(codec) && out.codec && !isContainer(out.codec))) out.codec = codec;
    NUMBER_FIELDS.forEach((key) => {
      const value = Number(stream[key]);
      if (value > 0 && Number.isFinite(value)) out[key] = value;
    });
    if (typeof stream.lossless === 'boolean') out.lossless = stream.lossless;
    if (out.bitrate) out.basis = 'reported';
    return Object.keys(out).length ? out : null;
  }

  // Later parts win: nominal → reported → header → measured. A container
  // name never replaces a real codec; `basis` follows the bit rate.
  function merge(...parts) {
    const out = {};
    for (const part of parts) {
      if (!part || typeof part !== 'object') continue;
      const codec = codecId(part.codec) || '';
      if (codec && !(isContainer(codec) && out.codec && !isContainer(out.codec))) out.codec = codec;
      ['sampleRate', 'bitDepth', 'channels'].forEach((key) => {
        const value = Number(part[key]);
        if (value > 0 && Number.isFinite(value)) out[key] = value;
      });
      if (typeof part.lossless === 'boolean') out.lossless = part.lossless;
      const kbps = Number(part.bitrate);
      if (kbps > 0 && Number.isFinite(kbps)) {
        out.bitrate = kbps;
        out.basis = part.basis || out.basis || '';
      }
      if (part.estimate) out.estimate = true;
    }
    return out;
  }

  // What is known before anything plays: previews have one fixed quality,
  // radio stations announce theirs, files name their codec.
  function nominalFor(entry) {
    if (!entry || typeof entry !== 'object') return null;
    if (entry.kind === 'preview' && NOMINAL[entry.source]) {
      return Object.assign({ basis: 'nominal' }, NOMINAL[entry.source]);
    }
    if (entry.kind === 'radio') {
      const out = parseFormatText(entry.meta);
      const announced = Number(entry.bitrate);
      if (announced > 0) out.bitrate = announced;
      if (entry.codec && codecId(entry.codec)) out.codec = codecId(entry.codec);
      if (out.bitrate) out.basis = 'station';
      return Object.keys(out).length ? out : null;
    }
    if (entry.kind === 'plugin') return null;
    const codec = codecFromUrl(entry.path || entry.url);
    return codec ? { codec } : null;
  }

  /* ---------------------------------------------------------------- *
   * Versions of one title (plugin variants) and the user's choice
   * ---------------------------------------------------------------- */

  function variantsOf(stream) {
    if (!stream || typeof stream !== 'object') return [];
    const list = [];
    const seen = new Set();
    const add = (raw, fallbackId) => {
      if (!raw || typeof raw.url !== 'string' || !raw.url || seen.has(raw.url)) return;
      seen.add(raw.url);
      const info = fromStream(raw) || {};
      list.push(
        Object.assign({ url: raw.url, id: String(raw.id || fallbackId || '') }, info, { tier: tier(info) })
      );
    };
    (Array.isArray(stream.variants) ? stream.variants : []).forEach((raw, index) => add(raw, `v${index}`));
    // The stream's own URL is a version, too – but only next to others.
    if (list.length) add(stream, 'default');
    return list.length > 1 ? list.slice(0, 8) : [];
  }

  function better(a, b) {
    return rank(a.tier) - rank(b.tier) || (Number(a.bitrate) || 0) - (Number(b.bitrate) || 0);
  }

  // The best version the choice allows; if none fits, the smallest one.
  function pickVariant(variants, pref) {
    const cap = PREF_CAP[pref];
    if (!cap) return null;
    const known = (Array.isArray(variants) ? variants : []).filter((item) => item && item.url && rank(item.tier));
    if (!known.length) return null;
    const fit = known.filter((item) => rank(item.tier) <= cap);
    if (fit.length) return fit.reduce((best, item) => (better(item, best) > 0 ? item : best));
    return known.reduce((best, item) => (better(item, best) < 0 ? item : best));
  }

  function normalizePref(value) {
    return PREFS.includes(value) ? value : 'auto';
  }

  /* ---------------------------------------------------------------- *
   * Remembered measurements (cleanmusic.quality.v1)
   * ---------------------------------------------------------------- */

  function compact(info, extra, now) {
    const out = { at: Number(now) || 0 };
    const id = tier(info);
    if (id) out.t = id;
    if (Number(info.bitrate) > 0) out.k = round1(info.bitrate);
    const codec = codecId(info.codec);
    if (codec) out.c = codec;
    if (Number(info.sampleRate) > 0) out.r = Math.round(info.sampleRate);
    if (Number(info.bitDepth) > 0) out.b = Math.round(info.bitDepth);
    if (typeof info.lossless === 'boolean') out.l = info.lossless;
    if (BASES.includes(info.basis)) out.s = info.basis;
    const more = extra || {};
    if (more.mode) out.m = String(more.mode).slice(0, 12);
    if (more.pref) out.p = normalizePref(more.pref);
    return out;
  }

  function expand(record) {
    if (!record || typeof record !== 'object') return null;
    const out = {};
    if (record.c) out.codec = record.c;
    if (Number(record.k) > 0) out.bitrate = Number(record.k);
    if (Number(record.r) > 0) out.sampleRate = Number(record.r);
    if (Number(record.b) > 0) out.bitDepth = Number(record.b);
    if (typeof record.l === 'boolean') out.lossless = record.l;
    if (record.s) out.basis = record.s;
    if (record.m) out.mode = record.m;
    if (record.p) out.pref = record.p;
    out.at = Number(record.at) || 0;
    return out.codec || out.bitrate || typeof out.lossless === 'boolean' ? out : null;
  }

  function cleanRecord(record) {
    if (!record || typeof record !== 'object') return null;
    const info = expand(record);
    if (!info) return null;
    return compact(info, { mode: info.mode, pref: info.pref }, info.at);
  }

  function normalizeCache(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const items = {};
    const typical = {};
    Object.keys(input.items && typeof input.items === 'object' ? input.items : {}).forEach((key) => {
      const record = cleanRecord(input.items[key]);
      if (record && key.length <= 400) items[key] = record;
    });
    Object.keys(input.typical && typeof input.typical === 'object' ? input.typical : {}).forEach((key) => {
      const record = cleanRecord(input.typical[key]);
      if (record && key.length <= 200) typical[key] = record;
    });
    return trim({ items, typical });
  }

  function trim(cache) {
    const keys = Object.keys(cache.items);
    if (keys.length <= CACHE_MAX) return cache;
    keys
      .sort((a, b) => (cache.items[b].at || 0) - (cache.items[a].at || 0))
      .slice(CACHE_MAX)
      .forEach((key) => delete cache.items[key]);
    return cache;
  }

  function remember(cache, id, info, extra, now) {
    const base = cache && cache.items ? cache : { items: {}, typical: {} };
    if (!id || !info) return base;
    const record = compact(info, extra, now);
    if (!record.t && !record.k && !record.c) return base;
    base.items[String(id).slice(0, 400)] = record;
    // Trimming sorts – only now and then, not on every song.
    if (Object.keys(base.items).length > CACHE_MAX + 200) trim(base);
    return base;
  }

  function recall(cache, id) {
    return cache && cache.items ? expand(cache.items[id]) : null;
  }

  function rememberTypical(cache, key, info, now) {
    const base = cache && cache.typical ? cache : Object.assign({ items: {}, typical: {} }, cache);
    if (!key || !info) return base;
    const record = compact(info, null, now);
    if (record.t || record.k) base.typical[String(key).slice(0, 200)] = record;
    return base;
  }

  function typicalFor(cache, key) {
    const info = cache && cache.typical ? expand(cache.typical[key]) : null;
    return info ? Object.assign(info, { estimate: true }) : null;
  }

  /* ---------------------------------------------------------------- *
   * Reading a file header – probe(read, size)
   *
   * `read(offset, length)` returns the bytes there (Uint8Array/Buffer,
   * shorter at the end of the file). Only what is needed is read: a few
   * kilobytes for most files, the sample size table for MP4.
   * ---------------------------------------------------------------- */

  function bytesAt(read, offset, length) {
    if (!(offset >= 0) || !(length > 0)) return null;
    try {
      const out = read(offset, length);
      return out && out.length ? out : null;
    } catch {
      return null;
    }
  }

  function str(b, o, n) {
    let out = '';
    for (let i = 0; i < n && o + i < b.length; i += 1) out += String.fromCharCode(b[o + i]);
    return out;
  }

  const u16be = (b, o) => (o + 1 < b.length ? (b[o] << 8) | b[o + 1] : 0);
  const u24be = (b, o) => (o + 2 < b.length ? (b[o] << 16) | (b[o + 1] << 8) | b[o + 2] : 0);
  const u32be = (b, o) => (o + 3 < b.length ? b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) : 0);
  const u16le = (b, o) => (o + 1 < b.length ? b[o] | (b[o + 1] << 8) : 0);
  const u32le = (b, o) => (o + 3 < b.length ? b[o + 3] * 0x1000000 + ((b[o + 2] << 16) | (b[o + 1] << 8) | b[o]) : 0);

  function indexOfText(b, text, from = 0) {
    const first = text.charCodeAt(0);
    for (let i = Math.max(0, from); i + text.length <= b.length; i += 1) {
      if (b[i] !== first) continue;
      let ok = true;
      for (let j = 1; j < text.length; j += 1) {
        if (b[i + j] !== text.charCodeAt(j)) {
          ok = false;
          break;
        }
      }
      if (ok) return i;
    }
    return -1;
  }

  function id3Size(b) {
    if (!b || b.length < 10 || str(b, 0, 3) !== 'ID3') return 0;
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    return 10 + size + (b[5] & 0x10 ? 10 : 0);
  }

  function streamInfo(s, o) {
    if (!s || s.length < o + 18) return null;
    const sampleRate = (s[o + 10] << 12) | (s[o + 11] << 4) | (s[o + 12] >> 4);
    const channels = ((s[o + 12] >> 1) & 7) + 1;
    const bitDepth = (((s[o + 12] & 1) << 4) | (s[o + 13] >> 4)) + 1;
    const samples = (s[o + 13] & 0x0f) * 0x100000000 + u32be(s, o + 14);
    if (!(sampleRate > 0)) return null;
    return { sampleRate, channels, bitDepth, samples };
  }

  function probeFlac(read, start, total) {
    let offset = start + 4;
    let info = null;
    for (let guard = 0; guard < 128; guard += 1) {
      const head = bytesAt(read, offset, 4);
      if (!head || head.length < 4) break;
      const last = (head[0] & 0x80) !== 0;
      const type = head[0] & 0x7f;
      const length = u24be(head, 1);
      if (type === 0) info = streamInfo(bytesAt(read, offset + 4, 18), 0);
      offset += 4 + length;
      if (last) break;
    }
    if (!info) return null;
    const out = {
      codec: 'flac',
      container: 'flac',
      lossless: true,
      sampleRate: info.sampleRate,
      bitDepth: info.bitDepth,
      channels: info.channels,
    };
    if (info.samples) out.duration = info.samples / info.sampleRate;
    if (total > offset) out.audioBytes = total - offset;
    if (out.audioBytes && out.duration) out.bitrate = fromSize(out.audioBytes, out.duration);
    return out;
  }

  function probeWav(read) {
    let offset = 12;
    let fmt = null;
    let dataSize = 0;
    for (let guard = 0; guard < 64; guard += 1) {
      const head = bytesAt(read, offset, 8);
      if (!head || head.length < 8) break;
      const id = str(head, 0, 4);
      const length = u32le(head, 4);
      if (id === 'fmt ') {
        const f = bytesAt(read, offset + 8, Math.min(length, 40));
        if (f && f.length >= 16) {
          let format = u16le(f, 0);
          if (format === 0xfffe && f.length >= 26) format = u16le(f, 24);
          fmt = {
            format,
            channels: u16le(f, 2),
            sampleRate: u32le(f, 4),
            byteRate: u32le(f, 8),
            bitDepth: u16le(f, 14),
          };
        }
      } else if (id === 'data') {
        dataSize = length;
        if (fmt) break;
      }
      offset += 8 + length + (length & 1);
    }
    if (!fmt || !(fmt.sampleRate > 0)) return null;
    const pcm = fmt.format === 1 || fmt.format === 3;
    const out = {
      codec: pcm ? 'pcm' : fmt.format === 0x55 ? 'mp3' : 'adpcm',
      container: 'wav',
      lossless: pcm,
      sampleRate: fmt.sampleRate,
      channels: fmt.channels,
    };
    if (pcm && fmt.bitDepth) out.bitDepth = fmt.bitDepth;
    if (fmt.byteRate > 0) {
      out.bitrate = round1((fmt.byteRate * 8) / 1000);
      if (dataSize > 0 && dataSize < 0xffffffff) out.duration = dataSize / fmt.byteRate;
    }
    return out;
  }

  // 80-bit IEEE extended (AIFF sample rate).
  function extended80(b, o) {
    if (!b || b.length < o + 10) return 0;
    const exponent = ((b[o] & 0x7f) << 8) | b[o + 1];
    const high = u32be(b, o + 2);
    const low = u32be(b, o + 6);
    if (!exponent && !high && !low) return 0;
    return high * 2 ** (exponent - 16383 - 31) + low * 2 ** (exponent - 16383 - 63);
  }

  function probeAiff(read, compressed) {
    let offset = 12;
    for (let guard = 0; guard < 64; guard += 1) {
      const head = bytesAt(read, offset, 8);
      if (!head || head.length < 8) break;
      const length = u32be(head, 4);
      if (str(head, 0, 4) === 'COMM') {
        const c = bytesAt(read, offset + 8, Math.min(length, 40));
        if (!c || c.length < 18) return null;
        const channels = u16be(c, 0);
        const frames = u32be(c, 2);
        const bitDepth = u16be(c, 6);
        const sampleRate = Math.round(extended80(c, 8));
        const kind = compressed && c.length >= 22 ? str(c, 18, 4) : 'NONE';
        const pcm = /^(NONE|sowt|twos|raw |in24|in32|fl32|fl64|FL32|FL64)$/.test(kind);
        const out = {
          codec: pcm ? 'aiff' : 'aifc',
          container: 'aiff',
          lossless: pcm,
          sampleRate,
          channels,
        };
        if (pcm) {
          out.bitDepth = bitDepth;
          out.bitrate = round1((sampleRate * bitDepth * channels) / 1000);
        }
        if (frames && sampleRate) out.duration = frames / sampleRate;
        return sampleRate > 0 ? out : null;
      }
      offset += 8 + length + (length & 1);
    }
    return null;
  }

  function probeOgg(read) {
    const page = bytesAt(read, 0, 4096);
    if (!page || page.length < 28) return null;
    const p = 27 + page[26];
    if (str(page, p, 8) === 'OpusHead') {
      return { codec: 'opus', container: 'ogg', lossless: false, sampleRate: 48000, channels: page[p + 9] || 0 };
    }
    if (page[p] === 1 && str(page, p + 1, 6) === 'vorbis') {
      return { codec: 'vorbis', container: 'ogg', lossless: false, sampleRate: u32le(page, p + 12), channels: page[p + 11] || 0 };
    }
    if (page[p] === 0x7f && str(page, p + 1, 4) === 'FLAC') {
      const info = streamInfo(page, p + 17);
      if (!info) return null;
      return {
        codec: 'flac',
        container: 'ogg',
        lossless: true,
        sampleRate: info.sampleRate,
        bitDepth: info.bitDepth,
        channels: info.channels,
        duration: info.samples ? info.samples / info.sampleRate : undefined,
      };
    }
    return { codec: 'ogg', container: 'ogg' };
  }

  function probeWebm(read) {
    const b = bytesAt(read, 0, 16384);
    if (!b) return null;
    const ids = [
      ['A_OPUS', 'opus'],
      ['A_VORBIS', 'vorbis'],
      ['A_FLAC', 'flac'],
      ['A_AAC', 'aac'],
      ['A_MPEG/L3', 'mp3'],
      ['A_PCM', 'pcm'],
      ['A_AC3', 'ac3'],
    ];
    let codec = '';
    let at = -1;
    for (const [text, id] of ids) {
      const found = indexOfText(b, text);
      if (found >= 0 && (at < 0 || found < at)) {
        at = found;
        codec = id;
      }
    }
    if (!codec) return { codec: 'webm', container: 'webm' };
    const out = { codec, container: 'webm', lossless: isLossless(codec) };
    // SamplingFrequency (0xB5) as a 4- or 8-byte float after the codec id.
    for (let i = at; i + 10 < b.length; i += 1) {
      if (b[i] !== 0xb5 || (b[i + 1] !== 0x88 && b[i + 1] !== 0x84)) continue;
      const wide = b[i + 1] === 0x88;
      const view = new DataView(Uint8Array.from(b.slice(i + 2, i + 2 + (wide ? 8 : 4))).buffer);
      const rate = wide ? view.getFloat64(0) : view.getFloat32(0);
      if (rate >= 8000 && rate <= 768000) out.sampleRate = Math.round(rate);
      break;
    }
    if (out.lossless) {
      const depth = indexOfText(b, '\x62\x64\x81', at);
      if (depth >= 0) out.bitDepth = b[depth + 3];
    }
    return out;
  }

  const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const MPEG_RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  const MPEG_BITRATES = {
    '3-3': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
    '3-2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
    '3-1': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    '2-3': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
    '2-2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
    '2-1': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  };

  function mpegFrame(b, i) {
    if (i + 3 >= b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
    const version = (b[i + 1] >> 3) & 3;
    const layer = (b[i + 1] >> 1) & 3;
    const bitrateIndex = b[i + 2] >> 4;
    const rateIndex = (b[i + 2] >> 2) & 3;
    if (version === 1 || layer === 0 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
    const table = MPEG_BITRATES[`${version === 3 ? 3 : 2}-${layer}`];
    const bitrate = table[bitrateIndex];
    const sampleRate = MPEG_RATES[version][rateIndex];
    const padding = (b[i + 2] >> 1) & 1;
    const samples = layer === 3 ? 384 : layer === 2 || version === 3 ? 1152 : 576;
    const length =
      layer === 3
        ? (Math.floor((12 * bitrate * 1000) / sampleRate) + padding) * 4
        : Math.floor(((samples / 8) * bitrate * 1000) / sampleRate) + padding;
    return {
      version,
      layer,
      bitrate,
      sampleRate,
      samples,
      length,
      mono: b[i + 3] >> 6 === 3,
      codec: layer === 1 ? 'mp3' : layer === 2 ? 'mp2' : 'mp1',
    };
  }

  function isSync(b, i) {
    return i + 1 < b.length && b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0;
  }

  function probeMpegAudio(read, start, total) {
    const b = bytesAt(read, start, 65536);
    if (!b) return null;
    for (let i = 0; i + 4 < b.length; i += 1) {
      if (!isSync(b, i)) continue;
      // ADTS (AAC): 12-bit sync and layer bits 00.
      if ((b[i + 1] & 0xf6) === 0xf0) {
        const rate = AAC_RATES[(b[i + 2] >> 2) & 0x0f];
        const frame = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
        if (!rate || frame < 7 || (i + frame + 1 < b.length && !isSync(b, i + frame))) continue;
        return {
          codec: 'aac',
          container: 'adts',
          lossless: false,
          sampleRate: rate,
          channels: ((b[i + 2] & 1) << 2) | (b[i + 3] >> 6),
        };
      }
      const frame = mpegFrame(b, i);
      if (!frame) continue;
      if (i + frame.length + 1 < b.length && !isSync(b, i + frame.length)) continue;
      const out = {
        codec: frame.codec,
        container: 'mpeg',
        lossless: false,
        sampleRate: frame.sampleRate,
        channels: frame.mono ? 1 : 2,
      };
      const audioBytes = total > start + i ? total - start - i : 0;
      if (audioBytes) out.audioBytes = audioBytes;
      const side = frame.version === 3 ? (frame.mono ? 17 : 32) : frame.mono ? 9 : 17;
      const tagAt = i + 4 + side;
      const tag = str(b, tagAt, 4);
      if (tag === 'Xing' || tag === 'Info') {
        const flags = u32be(b, tagAt + 4);
        let pointer = tagAt + 8;
        let frames = 0;
        let bytes = 0;
        if (flags & 1) {
          frames = u32be(b, pointer);
          pointer += 4;
        }
        if (flags & 2) bytes = u32be(b, pointer);
        if (frames) out.duration = (frames * frame.samples) / frame.sampleRate;
        if (tag === 'Info') out.bitrate = frame.bitrate;
        else if (bytes && out.duration) out.bitrate = fromSize(bytes, out.duration);
        else out.vbr = true;
        return out;
      }
      if (str(b, i + 36, 4) === 'VBRI') {
        const bytes = u32be(b, i + 46);
        const frames = u32be(b, i + 50);
        if (frames) out.duration = (frames * frame.samples) / frame.sampleRate;
        if (bytes && out.duration) out.bitrate = fromSize(bytes, out.duration);
        else out.vbr = true;
        return out;
      }
      // No VBR header: most likely constant bit rate – checked against the
      // real average once the duration is known (finishProbe).
      out.bitrate = frame.bitrate;
      out.cbrGuess = true;
      return out;
    }
    return null;
  }

  function boxAt(read, offset, end) {
    const head = bytesAt(read, offset, 16);
    if (!head || head.length < 8) return null;
    let size = u32be(head, 0);
    let header = 8;
    if (size === 1) {
      size = u32be(head, 8) * 0x100000000 + u32be(head, 12);
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header) return null;
    return { type: str(head, 4, 4), offset, size, start: offset + header, end: offset + size };
  }

  function childBoxes(read, start, end, max = 64) {
    const out = [];
    let offset = start;
    for (let guard = 0; guard < max && offset + 8 <= end; guard += 1) {
      const box = boxAt(read, offset, end);
      if (!box) break;
      out.push(box);
      offset = box.end;
    }
    return out;
  }

  function child(read, box, type) {
    return box ? childBoxes(read, box.start, box.end).find((item) => item.type === type) || null : null;
  }

  // Length of an MPEG-4 descriptor (up to four 7-bit groups).
  function descriptor(d, o) {
    if (o >= d.length) return null;
    const tag = d[o];
    let length = 0;
    let p = o + 1;
    for (let i = 0; i < 4 && p < d.length; i += 1) {
      const byte = d[p];
      p += 1;
      length = (length << 7) | (byte & 0x7f);
      if (!(byte & 0x80)) break;
    }
    return { tag, start: p, end: p + length };
  }

  function esdsInfo(d, at) {
    // `at` = position of "esds"; data (version/flags) follows.
    const es = descriptor(d, at + 8);
    if (!es || es.tag !== 3) return null;
    let p = es.start + 2;
    const flags = d[p];
    p += 1;
    if (flags & 0x80) p += 2;
    if (flags & 0x40) p += 1 + (d[p] || 0);
    if (flags & 0x20) p += 2;
    const config = descriptor(d, p);
    if (!config || config.tag !== 4) return null;
    const object = d[config.start];
    const avg = u32be(d, config.start + 9);
    return {
      codec: object === 0x69 || object === 0x6b ? 'mp3' : object === 0xad ? 'opus' : 'aac',
      avgBitrate: avg > 0 ? avg / 1000 : 0,
    };
  }

  function sampleBytes(read, stsz) {
    if (!stsz) return 0;
    const head = bytesAt(read, stsz.start, 12);
    if (!head || head.length < 12) return 0;
    const fixed = u32be(head, 4);
    const count = u32be(head, 8);
    if (fixed) return fixed * count;
    if (!count || count > 500000) return 0;
    const table = bytesAt(read, stsz.start + 12, count * 4);
    if (!table || table.length < count * 4) return 0;
    let sum = 0;
    for (let i = 0; i < count; i += 1) sum += u32be(table, i * 4);
    return sum;
  }

  function probeMp4(read, total) {
    const end = total > 0 ? total : 2 ** 40;
    const top = childBoxes(read, 0, end, 256);
    const moov = top.find((box) => box.type === 'moov');
    if (!moov) return { codec: 'm4a', container: 'mp4' };
    for (const trak of childBoxes(read, moov.start, moov.end).filter((box) => box.type === 'trak')) {
      const mdia = child(read, trak, 'mdia');
      const hdlr = child(read, mdia, 'hdlr');
      const handler = hdlr ? bytesAt(read, hdlr.start, 12) : null;
      if (!handler || str(handler, 8, 4) !== 'soun') continue;
      const mdhd = child(read, mdia, 'mdhd');
      const time = mdhd ? bytesAt(read, mdhd.start, 32) : null;
      let duration = 0;
      if (time) {
        const v1 = time[0] === 1;
        const scale = u32be(time, v1 ? 20 : 12);
        const length = v1 ? u32be(time, 24) * 0x100000000 + u32be(time, 28) : u32be(time, 16);
        if (scale > 0 && length > 0) duration = length / scale;
      }
      const stbl = child(read, child(read, mdia, 'minf'), 'stbl');
      const stsd = child(read, stbl, 'stsd');
      const d = stsd ? bytesAt(read, stsd.start, Math.min(stsd.size, 4096)) : null;
      if (!d || d.length < 44) continue;
      const e = 8; // first sample entry (after version/flags + entry count)
      const format = str(d, e + 4, 4);
      const version = u16be(d, e + 16);
      const channels = u16be(d, e + 24);
      const sampleSize = u16be(d, e + 26);
      let sampleRate = u16be(d, e + 32);
      const out = { container: 'mp4', channels };
      if (format === 'alac') {
        const inner = indexOfText(d, 'alac', e + 8);
        out.codec = 'alac';
        out.lossless = true;
        if (inner > 0 && d.length >= inner + 32) {
          out.bitDepth = d[inner + 13];
          out.channels = d[inner + 17] || channels;
          sampleRate = u32be(d, inner + 28) || sampleRate;
        } else out.bitDepth = sampleSize;
      } else if (format === 'fLaC') {
        out.codec = 'flac';
        out.lossless = true;
        out.bitDepth = sampleSize;
      } else if (format === 'Opus') {
        out.codec = 'opus';
        out.lossless = false;
      } else if (format === 'ac-3' || format === 'ec-3') {
        out.codec = 'ac3';
        out.lossless = false;
      } else if (format === '.mp3') {
        out.codec = 'mp3';
        out.lossless = false;
      } else if (format === 'mp4a') {
        const at = indexOfText(d, 'esds', e + 28 + (version === 1 ? 16 : version === 2 ? 36 : 0));
        const es = at > 0 ? esdsInfo(d, at) : null;
        out.codec = es ? es.codec : 'aac';
        out.lossless = false;
        if (es && es.avgBitrate) out.bitrate = round1(es.avgBitrate);
      } else continue;
      if (sampleRate > 0) out.sampleRate = sampleRate;
      if (duration) out.duration = duration;
      const bytes = sampleBytes(read, child(read, stbl, 'stsz'));
      if (bytes) {
        out.audioBytes = bytes;
        if (duration) out.bitrate = fromSize(bytes, duration);
      }
      return out;
    }
    return { codec: 'm4a', container: 'mp4' };
  }

  function probe(read, size) {
    if (typeof read !== 'function') return null;
    const total = Number(size) || 0;
    const head = bytesAt(read, 0, 16);
    if (!head || head.length < 4) return null;
    const start = id3Size(head);
    const lead = start ? bytesAt(read, start, 16) : head;
    if (!lead || lead.length < 4) return null;
    const magic = str(lead, 0, 4);
    let out = null;
    if (magic === 'fLaC') out = probeFlac(read, start, total);
    else if (magic === 'RIFF' && str(lead, 8, 4) === 'WAVE') out = probeWav(read);
    else if (magic === 'FORM' && /^AIF[FC]$/.test(str(lead, 8, 4))) out = probeAiff(read, str(lead, 8, 4) === 'AIFC');
    else if (magic === 'OggS') out = probeOgg(read);
    else if (str(lead, 4, 4) === 'ftyp') out = probeMp4(read, total);
    else if (lead[0] === 0x1a && lead[1] === 0x45 && lead[2] === 0xdf && lead[3] === 0xa3) out = probeWebm(read);
    else if (lead[0] === 0x30 && lead[1] === 0x26 && lead[2] === 0xb2 && lead[3] === 0x75) out = { codec: 'wma', container: 'asf', lossless: false };
    else out = probeMpegAudio(read, start, total);
    if (!out) return null;
    if (total) out.size = total;
    if (Number(out.bitrate) > 0) out.basis = 'file';
    return out;
  }

  // After playback knows the duration: fill in the average bit rate where the
  // header had none (and replace a guessed constant rate that does not fit).
  function finishProbe(info, duration) {
    if (!info) return null;
    const out = Object.assign({}, info);
    const secs = Number(info.duration) > 0 ? Number(info.duration) : Number(duration);
    const average = fromSize(Number(info.audioBytes) || Number(info.size) || 0, secs);
    const known = Number(out.bitrate) > 0;
    if (!known && average) {
      out.bitrate = average;
      out.basis = 'measured';
    } else if (known && info.cbrGuess && average && Math.abs(average - out.bitrate) / out.bitrate > 0.2) {
      out.bitrate = average;
      out.basis = 'measured';
    }
    delete out.audioBytes;
    delete out.cbrGuess;
    delete out.vbr;
    delete out.size;
    delete out.duration;
    delete out.container;
    return out;
  }

  const api = {
    TIERS,
    PREFS,
    NOMINAL,
    CACHE_MAX,
    codecId,
    codecName,
    codecFromType,
    codecFromUrl,
    isLossless,
    tier,
    rank,
    formatBitrate,
    formatRate,
    detail,
    describe,
    fromSize,
    parseContentRange,
    parseIceInfo,
    fromHeaders,
    parseFormatText,
    fromStream,
    merge,
    nominalFor,
    variantsOf,
    pickVariant,
    normalizePref,
    normalizeCache,
    remember,
    recall,
    rememberTypical,
    typicalFor,
    id3Size,
    probe,
    finishProbe,
  };

  if (typeof window !== 'undefined') window.CMQuality = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
