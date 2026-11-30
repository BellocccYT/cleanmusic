'use strict';

/**
 * Songtext-Werkzeuge (2.7.0): reine Helfer für Zeitversatz pro Titel, den
 * Offline-Cache, LRC-Dateien, Wort-Zeiten (Karaoke) und den Sync-Editor.
 *
 * Geladen vor app.js als window.CMLyrics; getestet in test/lyrics.test.js.
 * Nichts hier greift auf localStorage, DOM oder Netzwerk zu – app.js und
 * main.js reichen die Daten hinein.
 */
(function () {
  const MAX_OFFSET = 10;
  const CACHE_LIMIT = 40;
  const CACHE_CHARS = 240000;
  const MAX_LINES = 1500;

  function clampOffset(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, Math.round(number * 10) / 10));
  }

  function keyOf(item) {
    if (window.CMText && typeof window.CMText.matchKey === 'function') return window.CMText.matchKey(item || {});
    const artist = String((item && item.artist) || '').trim().toLowerCase();
    const title = String((item && item.title) || '').trim().toLowerCase();
    if (artist || title) return `${artist}|${title}`;
    return item && item.id ? `id:${item.id}` : '';
  }

  function offsetMap(raw) {
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  }

  function trackOffset(map, key) {
    if (!key) return 0;
    return clampOffset(offsetMap(map)[key]);
  }

  /**
   * Stores the offset for one title. The map is never mutated; callers keep
   * the returned object. `value` is the offset in seconds (0 removes it).
   */
  function setTrackOffset(map, key, value, limit = 200) {
    const next = Object.assign({}, offsetMap(map));
    if (!key) return next;
    const seconds = clampOffset(value);
    if (!seconds) delete next[key];
    else next[key] = seconds;
    const keys = Object.keys(next);
    if (keys.length > limit) {
      keys
        .sort((a, b) => Math.abs(Number(next[b]) || 0) - Math.abs(Number(next[a]) || 0))
        .slice(limit)
        .forEach((name) => delete next[name]);
    }
    return next;
  }

  function totalOffset(global, local) {
    return clampOffset((Number(global) || 0) + clampOffset(local));
  }

  function cleanLineText(value, max = 300) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function stampSeconds(hoursOrMinutes, seconds, fraction) {
    const minutes = Number(hoursOrMinutes) || 0;
    const whole = Number(seconds) || 0;
    const part = fraction ? Number(`0.${fraction}`) : 0;
    return minutes * 60 + whole + part;
  }

  /**
   * Enhanced LRC and ordinary LRC. Mirrors main.js parseLrc (same rules) so a
   * file imported in the renderer looks exactly like a downloaded one.
   */
  function parseLrc(text) {
    const lines = [];
    String(text || '')
      .split(/\r?\n/)
      .forEach((row) => {
        const stamps = Array.from(row.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g));
        if (!stamps.length) return;
        const raw = row.replace(/\[[^\]]*\]/g, '').trim();
        const marks = Array.from(raw.matchAll(/<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>/g));
        const words = marks
          .map((mark, index) => {
            const start = mark.index + mark[0].length;
            const end = index + 1 < marks.length ? marks[index + 1].index : raw.length;
            const word = cleanLineText(raw.slice(start, end), 60);
            if (!word) return null;
            return { time: stampSeconds(mark[1], mark[2], mark[3]), text: word };
          })
          .filter(Boolean);
        const lineText = cleanLineText(marks.length ? raw.replace(/<[^>]*>/g, '').trim() : raw);
        stamps.forEach((stamp) => {
          const line = { time: stampSeconds(stamp[1], stamp[2], stamp[3]), text: lineText };
          if (words.length) line.words = words.map((word) => Object.assign({}, word));
          lines.push(line);
        });
      });
    return lines.sort((a, b) => a.time - b.time).slice(0, MAX_LINES);
  }

  function pad(value) {
    return String(Math.max(0, Math.floor(Number(value) || 0))).padStart(2, '0');
  }

  function timeTag(seconds, digits = 2) {
    const value = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(value / 60);
    const rest = value - minutes * 60;
    const whole = Math.floor(rest);
    if (digits === 3) {
      const ms = Math.min(999, Math.round((rest - whole) * 1000));
      return `${pad(minutes)}:${pad(whole)}.${String(ms).padStart(3, '0')}`;
    }
    const centi = Math.min(99, Math.round((rest - whole) * 100));
    return `${pad(minutes)}:${pad(whole)}.${String(centi).padStart(2, '0')}`;
  }

  function headerValue(value, max = 120) {
    return cleanLineText(value, max).replace(/[\r\n]/g, ' ');
  }

  /**
   * LRC text for export. Word marks are written back as enhanced LRC when a
   * line carries them; otherwise only the line timestamp is emitted.
   */
  function toLrc(lines, meta = {}) {
    const rows = [];
    if (meta.title) rows.push(`[ti:${headerValue(meta.title)}]`);
    if (meta.artist) rows.push(`[ar:${headerValue(meta.artist)}]`);
    if (meta.album) rows.push(`[al:${headerValue(meta.album)}]`);
    if (meta.by) rows.push(`[by:${headerValue(meta.by)}]`);
    const list = (Array.isArray(lines) ? lines : [])
      .filter((line) => line && Number.isFinite(Number(line.time)))
      .slice()
      .sort((a, b) => Number(a.time) - Number(b.time));
    list.forEach((line) => {
      const tag = `[${timeTag(line.time)}]`;
      const text = cleanLineText(line.text);
      const words = Array.isArray(line.words)
        ? line.words.filter((word) => word && cleanLineText(word.text) && Number.isFinite(Number(word.time)))
        : [];
      if (words.length) {
        const marked = words
          .map((word) => `<${timeTag(word.time)}>${cleanLineText(word.text, 60)}`)
          .join(' ');
        rows.push(`${tag}${marked || text}`);
      } else {
        rows.push(`${tag}${text}`);
      }
    });
    return rows.join('\n');
  }

  function tokenize(text) {
    return String(text || '')
      .split(/\s+/)
      .map((word) => word.trim())
      .filter(Boolean);
  }

  // Vowel groups, at least one – same idea as CMLyricVideo's fallback.
  function syllables(word) {
    const text = String(word || '').toLowerCase().replace(/[^a-zäöüß]/g, '');
    if (!text) return 1;
    const groups = text.match(/[aeiouyäöü]+/g);
    return Math.max(1, groups ? groups.length : Math.round(text.length / 3));
  }

  /**
   * Word timings for a line: real enhanced-LRC marks when present, otherwise
   * a syllable-weighted spread between the line and the next line.
   */
  function wordTimeline(line, nextLineTime) {
    const start = Number(line && line.time) || 0;
    const next = Number.isFinite(Number(nextLineTime)) ? Number(nextLineTime) : start + 4;
    const dur = Math.max(0.6, next - start);
    let words = [];
    if (line && Array.isArray(line.words) && line.words.length) {
      words = line.words
        .filter((word) => word && cleanLineText(word.text))
        .map((word) => ({
          time: Math.max(start, Number(word.time) || start),
          text: cleanLineText(word.text, 60),
        }));
    } else {
      const tokens = tokenize(line && line.text);
      const weights = tokens.map((token) => syllables(token));
      const total = weights.reduce((sum, value) => sum + value, 0) || tokens.length || 1;
      let acc = 0;
      words = tokens.map((token, index) => {
        const time = start + (acc / total) * dur;
        acc += weights[index];
        return { time, text: token };
      });
    }
    words.sort((a, b) => a.time - b.time);
    return words.map((word, index) => ({
      time: word.time,
      end: index + 1 < words.length ? words[index + 1].time : Math.max(word.time + 0.2, next),
      text: word.text,
    }));
  }

  /**
   * Karaoke state at `time` (already includes the offset): which word is
   * active and how much of it has passed (0..1). Works for list and stage.
   */
  function karaokeAt(words, time) {
    const list = Array.isArray(words) ? words : [];
    const now = Number(time) || 0;
    let index = -1;
    for (let at = 0; at < list.length; at += 1) {
      if (Number(list[at].time) <= now + 0.01) index = at;
      else break;
    }
    if (index < 0) return { index: -1, fraction: 0, sung: 0 };
    const word = list[index];
    const end = Number.isFinite(Number(word.end)) ? Number(word.end) : Number(word.time) + 0.4;
    const span = Math.max(0.05, end - Number(word.time));
    const fraction = Math.max(0, Math.min(1, (now - Number(word.time)) / span));
    return { index, fraction, sung: index + 1 };
  }

  /** Replaces one line's time (returns a new array, keeps words). */
  function withLineTime(lines, index, time) {
    const list = Array.isArray(lines) ? lines : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return list.slice();
    return list.map((line, at) =>
      at === index ? Object.assign({}, line, { time: Math.max(0, Math.round((Number(time) || 0) * 100) / 100) }) : line
    );
  }

  /** Shifts one line by `delta` seconds (±0.1 steps in the editor). */
  function shiftLineTime(lines, index, delta) {
    const list = Array.isArray(lines) ? lines : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return list.slice();
    return withLineTime(list, index, Math.max(0, Number(list[index].time) + (Number(delta) || 0)));
  }

  /** Sorted copy; the editor uses this after nudging a line past a neighbour. */
  function sortLines(lines) {
    return (Array.isArray(lines) ? lines : [])
      .filter((line) => line && Number.isFinite(Number(line.time)))
      .map((line) => Object.assign({}, line))
      .sort((a, b) => Number(a.time) - Number(b.time));
  }

  function cleanPlain(value, max = 20000) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, max);
  }

  function cacheEntry(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const lines = Array.isArray(payload.lines) ? payload.lines.slice(0, MAX_LINES) : [];
    const plain = cleanPlain(payload.plain);
    if (!lines.length && !plain) return null;
    return {
      lines,
      plain,
      source: cleanLineText(payload.source, 40) || 'lrclib',
      at: Number(payload.at) || Date.now(),
      id: Number(payload.id) || 0,
      edited: payload.edited === true,
    };
  }

  function cacheGet(store, key) {
    const map = offsetMap(store);
    const entry = key ? cacheEntry(map[key]) : null;
    return entry ? Object.assign({}, entry, { key }) : null;
  }

  /**
   * Adds/replaces one cached lyric. Returns a new store; oldest entries and
   * oversized text are dropped so localStorage stays small.
   */
  function cachePut(store, key, payload, options = {}) {
    const map = Object.assign({}, offsetMap(store));
    if (!key) return map;
    const entry = cacheEntry(payload);
    if (!entry) return map;
    map[key] = entry;
    const limit = Math.max(1, Math.min(200, Number(options.limit) || CACHE_LIMIT));
    const maxChars = Math.max(2000, Number(options.chars) || CACHE_CHARS);
    const stamp = (name) => (map[name] && typeof map[name] === 'object' ? Number(map[name].at) || 0 : 0);
    let keys = Object.keys(map).sort((a, b) => stamp(b) - stamp(a));
    keys.slice(limit).forEach((name) => delete map[name]);
    keys = Object.keys(map).sort((a, b) => stamp(b) - stamp(a));
    let size = JSON.stringify(map).length;
    while (keys.length > 1 && size > maxChars) {
      const drop = keys.pop();
      delete map[drop];
      size = JSON.stringify(map).length;
    }
    return map;
  }

  function cacheRemove(store, key) {
    const map = Object.assign({}, offsetMap(store));
    if (key) delete map[key];
    return map;
  }

  window.CMLyrics = {
    MAX_OFFSET,
    CACHE_LIMIT,
    CACHE_CHARS,
    clampOffset,
    keyOf,
    offsetMap,
    trackOffset,
    setTrackOffset,
    totalOffset,
    parseLrc,
    toLrc,
    timeTag,
    wordTimeline,
    karaokeAt,
    withLineTime,
    shiftLineTime,
    sortLines,
    cacheGet,
    cachePut,
    cacheRemove,
  };
})();
