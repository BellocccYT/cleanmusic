'use strict';

/**
 * "Continue listening" – remembers where long local files stopped.
 *
 * Only local files that are at least MIN_SECONDS long are remembered: songs
 * should always start at the beginning, while DJ sets, live recordings,
 * audiobooks and long mixes are annoying to restart. A position in the first
 * MIN_POS seconds or in the last TAIL seconds counts as "not started" /
 * "finished", so a title that played to the end starts from the beginning.
 *
 * Pure logic (loaded before app.js as window.CMResume), tested in
 * test/resume.test.js. Stored under cleanmusic.resume.v1:
 *   [{ entry, pos, duration, at }]   newest first, at most MAX records.
 */
(function () {
  const MIN_SECONDS = 10 * 60; // shorter tracks always start at 0:00
  const MIN_POS = 20; // clearly past the intro
  const TAIL = 15; // practically at the end
  const MAX = 20;
  const MAX_AGE = 90 * 24 * 60 * 60 * 1000;

  function number(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function validEntry(entry) {
    return Boolean(entry && typeof entry === 'object' && entry.id);
  }

  /** Clean stored data: valid records only, newest first, bounded. */
  function normalize(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (row) =>
          row &&
          validEntry(row.entry) &&
          number(row.duration) > 0 &&
          Number.isFinite(Number(row.pos))
      )
      .map((row) => ({
        entry: row.entry,
        pos: Math.max(0, Math.min(number(row.duration), Number(row.pos) || 0)),
        duration: number(row.duration),
        at: Number(row.at) || 0,
      }))
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX);
  }

  /** Is this entry one that can be continued at all? */
  function resumable(entry, duration) {
    return Boolean(validEntry(entry) && entry.kind === 'local' && number(duration) >= MIN_SECONDS);
  }

  /** A saved position only counts when it is clearly inside the file. */
  function qualifies(pos, duration) {
    const total = number(duration);
    const at = Number(pos) || 0;
    return total >= MIN_SECONDS && at >= MIN_POS && at <= total - TAIL;
  }

  /**
   * Store (or clear) the position of one entry.
   * Returns the new list; a position too close to the start or end removes it.
   */
  function remember(list, entry, pos, duration, now = Date.now()) {
    const rows = normalize(list).filter((row) => row.entry.id !== entry.id);
    if (!resumable(entry, duration) || !qualifies(pos, duration)) return rows;
    rows.unshift({ entry, pos: Number(pos), duration: number(duration), at: Number(now) || Date.now() });
    return rows.slice(0, MAX);
  }

  /** Position to jump to on play, or 0. `duration` may be the media duration. */
  function pointFor(list, entry, duration) {
    if (!validEntry(entry)) return 0;
    const row = normalize(list).find((item) => item.entry.id === entry.id);
    if (!row) return 0;
    return qualifies(row.pos, duration || row.duration) ? row.pos : 0;
  }

  /** Drop one entry (finished, removed, or played from the start). */
  function forget(list, id) {
    return normalize(list).filter((row) => row.entry.id !== id);
  }

  /** Old records disappear after MAX_AGE. */
  function prune(list, now = Date.now()) {
    const stamp = Number(now) || Date.now();
    return normalize(list).filter((row) => !row.at || stamp - row.at <= MAX_AGE);
  }

  /** Whole percent, 0–100. */
  function progress(row) {
    if (!row || !row.duration) return 0;
    return Math.max(0, Math.min(100, Math.round((row.pos / row.duration) * 100)));
  }

  window.CMResume = {
    MIN_SECONDS,
    MIN_POS,
    TAIL,
    MAX,
    MAX_AGE,
    normalize,
    resumable,
    qualifies,
    remember,
    pointFor,
    forget,
    prune,
    progress,
  };
})();
