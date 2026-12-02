'use strict';

/**
 * ICY metadata for internet radio (2.7.1).
 *
 * Icecast/Shoutcast streams can send the current song title next to the audio
 * when the client asks for it (`Icy-MetaData: 1`). The header `icy-metaint`
 * says after how many audio bytes one metadata block follows; the first byte of
 * that block is the length in 16-byte units, the rest is text such as
 *
 *   StreamTitle='Daft Punk - Get Lucky';StreamUrl='';
 *
 * This module holds the pure parts (header, block, title, "Artist - Title")
 * so they can be tested without a network. Reading the stream lives in main.js.
 */

const META_TITLE = /StreamTitle\s*=\s*'((?:\\'|[^'])*)'/i;
const META_TITLE_DOUBLE = /StreamTitle\s*=\s*"((?:\\"|[^"])*)"/i;

// The values radio stations put in StreamTitle, cleaned up:
// control characters, zero padding and collapsed spaces.
function cleanTitle(value) {
  return String(value == null ? '' : value)
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

// Pulls the title out of a raw metadata block ("StreamTitle='…';").
function parseStreamTitle(raw) {
  const text = String(raw || '');
  if (!text) return '';
  const match = text.match(META_TITLE) || text.match(META_TITLE_DOUBLE);
  if (!match) return '';
  return cleanTitle(match[1]);
}

// "Artist - Title" (also en/em dash). Without a separator the whole line is
// the title and the artist stays empty.
function splitTitle(value) {
  const song = cleanTitle(value);
  if (!song) return { song: '', artist: '', title: '' };
  const match = song.match(/^(.{1,80}?)\s+[-\u2013\u2014]\s+(.+)$/);
  if (!match) return { song, artist: '', title: song };
  return { song, artist: cleanTitle(match[1]), title: cleanTitle(match[2]) || song };
}

// `icy-metaint` is the number of audio bytes between two metadata blocks.
// Servers that send no metadata (or none we understand) return 0.
function metaInterval(headers) {
  const value = headers && (headers['icy-metaint'] || headers['Icy-Metaint'] || headers['ICY-METAINT']);
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number < 1 || number > 1024 * 1024) return 0;
  return number;
}

// Somebody could point the renderer at a local address; radio metadata must
// never turn into a request to the user's own network.
function isPrivateHost(host) {
  const name = String(host || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!name) return true;
  if (name === 'localhost' || name.endsWith('.localhost') || name.endsWith('.local')) return true;
  if (name === '::1' || name === '0:0:0:0:0:0:0:1') return true;
  if (/^0\./.test(name)) return true;
  if (/^127\./.test(name)) return true;
  if (/^10\./.test(name)) return true;
  if (/^192\.168\./.test(name)) return true;
  if (/^169\.254\./.test(name)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(name)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(name)) return true; // CGNAT
  if (name.startsWith('fc') || name.startsWith('fd') || name.startsWith('fe80')) return true; // IPv6 ULA/link-local
  return false;
}

module.exports = {
  cleanTitle,
  parseStreamTitle,
  splitTitle,
  metaInterval,
  isPrivateHost,
};
