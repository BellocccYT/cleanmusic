'use strict';

/**
 * Radio history – "Gerade im Radio gelaufen" (window.CMRadioLog).
 *
 * Pure, DOM-free rules: which songs a station played, newest first, at most
 * 50 per station and 30 stations, nothing older than seven days. The same song
 * directly after itself counts once. Recording happens in app.js only when ICY
 * metadata exists (state.changed) and the setting `radioLog` is on.
 *
 * Loaded before app.js as window.CMRadioLog, also in mobile/scripts/build-web.js,
 * tested in test/radiolog.test.js.
 */
(function () {
  const LIMITS = Object.freeze({
    perStation: 50,
    stations: 30,
    days: 7,
    recent: 20,
    query: 60,
  });

  const DAY = 24 * 60 * 60 * 1000;

  function text(value, max = 200) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function stamp(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
  }

  // A stable key per station: its entry id when there is one, otherwise its
  // name (stations found by search have no permanent id).
  function stationKey(station) {
    if (station && typeof station === 'object') {
      const id = text(station.id || station.key, 120);
      if (id) return id;
      return text(station.name || station.title, 120);
    }
    return text(station, 120);
  }

  function stationName(station) {
    if (station && typeof station === 'object') return text(station.name || station.title, 120);
    return text(station, 120);
  }

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const at = stamp(raw.at);
    const title = text(raw.title, 200);
    if (!at || !title) return null;
    return {
      title,
      artist: text(raw.artist, 120),
      song: text(raw.song || (raw.artist ? `${raw.artist} – ${title}` : title), 240),
      at,
    };
  }

  function normalizeStation(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const key = stationKey(raw);
    if (!key) return null;
    const entries = (Array.isArray(raw.entries) ? raw.entries : [])
      .map(normalizeEntry)
      .filter(Boolean)
      .sort((a, b) => b.at - a.at)
      .slice(0, LIMITS.perStation);
    if (!entries.length) return null;
    return {
      key,
      name: stationName(raw) || key,
      at: Math.max(stamp(raw.at), entries[0].at),
      entries,
    };
  }

  /**
   * `now` > 0 prunes entries older than seven days (add/recent do this);
   * without it the shape is only repaired and capped.
   */
  function normalize(input, now = 0) {
    const source = input && typeof input === 'object' ? input : {};
    const at = stamp(now);
    const oldest = at ? at - LIMITS.days * DAY : 0;
    const stations = (Array.isArray(source.stations) ? source.stations : [])
      .map(normalizeStation)
      .filter(Boolean)
      .map((station) => {
        const entries = oldest ? station.entries.filter((entry) => entry.at >= oldest && entry.at <= at + 60 * 1000) : station.entries;
        return entries.length
          ? { key: station.key, name: station.name, at: entries[0].at, entries }
          : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.at - a.at)
      .slice(0, LIMITS.stations);
    return { stations };
  }

  function sameSong(a, b) {
    if (!a || !b) return false;
    return (
      a.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
      a.artist.trim().toLowerCase() === b.artist.trim().toLowerCase()
    );
  }

  // Record one song for a station. Same song directly after itself: unchanged.
  function add(log, station, song, now) {
    const at = stamp(now) || Date.now();
    const clean = normalize(log, at);
    const key = stationKey(station);
    const name = stationName(station);
    const title = text(song && song.title, 200);
    if (!key || !title) return clean;
    const entry = normalizeEntry({
      title,
      artist: song && song.artist,
      song: song && song.song,
      at,
    });
    if (!entry) return clean;

    const existing = clean.stations.find((row) => row.key === key);
    if (existing && sameSong(existing.entries[0], entry)) {
      existing.name = name || existing.name;
      existing.at = existing.entries[0].at;
      return clean;
    }
    const row = existing || { key, name: name || key, at, entries: [] };
    if (!existing) clean.stations.unshift(row);
    row.name = name || row.name;
    row.entries.unshift(entry);
    row.entries = row.entries.slice(0, LIMITS.perStation);
    row.at = entry.at;
    // Newest station first, at most 30 stations.
    clean.stations = clean.stations.sort((a, b) => b.at - a.at).slice(0, LIMITS.stations);
    return clean;
  }

  // Every station's songs in one list, newest first.
  function recent(log, limit = LIMITS.recent, now = 0) {
    const clean = normalize(log, now);
    const rows = [];
    clean.stations.forEach((station) => {
      station.entries.forEach((entry) => {
        rows.push(Object.assign({ stationKey: station.key, stationName: station.name }, entry));
      });
    });
    rows.sort((a, b) => b.at - a.at);
    const max = Math.max(1, Math.min(LIMITS.perStation * LIMITS.stations, Number(limit) || LIMITS.recent));
    return rows.slice(0, max);
  }

  function forStation(log, station) {
    const key = stationKey(station);
    const clean = normalize(log);
    const row = clean.stations.find((stationRow) => stationRow.key === key);
    return row ? row.entries.map((entry) => Object.assign({ stationKey: key, stationName: row.name }, entry)) : [];
  }

  // Substring search over title, artist and station name (case-insensitive).
  function search(log, query) {
    const needle = text(query, LIMITS.query).toLowerCase();
    const rows = recent(log, LIMITS.perStation * LIMITS.stations);
    if (!needle) return rows.slice(0, LIMITS.recent);
    return rows
      .filter((row) =>
        `${row.title} ${row.artist} ${row.stationName}`.toLowerCase().includes(needle)
      )
      .slice(0, LIMITS.recent);
  }

  function clear() {
    return { stations: [] };
  }

  const api = {
    LIMITS,
    stationKey,
    normalize,
    add,
    recent,
    forStation,
    search,
    clear,
  };

  if (typeof window !== 'undefined') window.CMRadioLog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
