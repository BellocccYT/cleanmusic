'use strict';

/**
 * Playlist export – M3U8, CSV and JSON (window.CMExport).
 *
 * Pure formatting, no DOM, no file access. Expiring preview URLs are never
 * written: M3U8 uses local file paths and public web links, everything else is
 * a comment; JSON keeps the storable fields without the preview `url`.
 *
 * Loaded before app.js, also in mobile/scripts/build-web.js, tested in
 * test/export.test.js.
 */
(function () {
  // Same field list as core/entries.js (used when CMEntries is not loaded).
  const FIELDS = [
    'id', 'kind', 'source', 'sourceLabel', 'title', 'artist', 'album', 'artwork',
    'duration', 'url', 'link', 'artistId', 'pluginId', 'refId', 'path', 'dir', 'meta',
    'license', 'licenseUrl', 'credit', 'category', 'addedAt', 'ytLicense', 'aiHint',
    'feedUrl', 'published',
  ];

  const FORMATS = Object.freeze([
    { id: 'm3u8', ext: 'm3u8', mime: 'audio/x-mpegurl', label: 'M3U8' },
    { id: 'csv', ext: 'csv', mime: 'text/csv;charset=utf-8', label: 'CSV' },
    { id: 'json', ext: 'json', mime: 'application/json;charset=utf-8', label: 'JSON' },
  ]);

  const formatOf = (id) => FORMATS.find((format) => format.id === String(id || '').toLowerCase()) || null;

  function text(value, max = 500) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function fields() {
    const entries = typeof window !== 'undefined' ? window.CMEntries : null;
    return entries && Array.isArray(entries.FIELDS) && entries.FIELDS.length ? entries.FIELDS : FIELDS;
  }

  // Only fields that may be stored – and never the expiring preview URL.
  function clean(entry) {
    const source = entry && typeof entry === 'object' ? entry : {};
    const out = {};
    fields().forEach((key) => {
      const value = source[key];
      if (value === undefined || value === null || value === '') return;
      if (typeof value === 'object') return;
      if (key === 'url' && (source.kind === 'preview' || source.kind === 'plugin')) return;
      out[key] = value;
    });
    return out;
  }

  // A public page for the title (never the preview stream).
  function webLink(entry) {
    const link = String((entry && entry.link) || '').trim();
    return /^https?:\/\//i.test(link) ? link : '';
  }

  function localFile(entry) {
    const path = String((entry && entry.path) || '').trim();
    if (path) return path;
    const url = String((entry && entry.url) || '').trim();
    if (!/^file:\/\//i.test(url)) return '';
    const raw = url.replace(/^file:\/\//i, '');
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      /* keep the raw text */
    }
    // Windows drive letters: /C:/Musik/A.mp3 → C:\Musik\A.mp3.
    if (/^\/[A-Za-z]:[\\/]/.test(decoded)) return decoded.slice(1).replace(/\//g, '\\');
    return decoded;
  }

  function seconds(entry) {
    const value = Number(entry && entry.duration);
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  }

  function clock(secs) {
    const total = Math.max(0, Math.round(Number(secs) || 0));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${minutes}:${String(rest).padStart(2, '0')}`;
  }

  function line(entry) {
    const title = text(entry && entry.title, 200) || 'Unbekannt';
    const artist = text(entry && entry.artist, 200);
    return artist ? `${artist} - ${title}` : title;
  }

  function m3u8(entries, name = '') {
    const list = Array.isArray(entries) ? entries : [];
    const out = ['#EXTM3U'];
    const title = text(name, 120);
    if (title) out.push(`#PLAYLIST:${title}`);
    list.forEach((entry) => {
      const target = localFile(entry) || webLink(entry);
      if (target) {
        out.push(`#EXTINF:${seconds(entry)},${line(entry)}`);
        out.push(target);
      } else {
        // Nothing playable outside the app – keep the title as a comment.
        out.push(`# ${line(entry)}${entry && entry.sourceLabel ? ` (${text(entry.sourceLabel, 60)})` : ''}`);
      }
    });
    return `${out.join('\r\n')}\r\n`;
  }

  function quote(value) {
    const raw = String(value == null ? '' : value);
    if (/[",\r\n;]/.test(raw) || /^\s|\s$/.test(raw)) return `"${raw.replace(/"/g, '""')}"`;
    return raw;
  }

  function csv(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const rows = [['Titel', 'Artist', 'Album', 'Dauer', 'Quelle', 'Link']];
    list.forEach((entry) => {
      rows.push([
        text(entry && entry.title, 200),
        text(entry && entry.artist, 200),
        text(entry && entry.album, 200),
        clock(seconds(entry)),
        text((entry && (entry.sourceLabel || entry.source)) || '', 80),
        webLink(entry),
      ]);
    });
    // UTF-8 BOM so Excel opens umlauts correctly.
    return `\uFEFF${rows.map((row) => row.map(quote).join(',')).join('\r\n')}\r\n`;
  }

  function json(entries) {
    const list = Array.isArray(entries) ? entries : [];
    return `${JSON.stringify(list.map(clean), null, 2)}\n`;
  }

  function render(formatId, entries, options = {}) {
    const format = formatOf(formatId);
    if (!format) return '';
    if (format.id === 'm3u8') return m3u8(entries, options.name);
    if (format.id === 'csv') return csv(entries);
    return json(entries);
  }

  const api = {
    FORMATS,
    formatOf,
    FIELDS,
    clean,
    webLink,
    localFile,
    seconds,
    clock,
    m3u8,
    csv,
    json,
    render,
  };

  if (typeof window !== 'undefined') window.CMExport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
