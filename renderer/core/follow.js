'use strict';

/**
 * Followed artists and their new releases (window.CMFollow).
 *
 * Pure, DOM-free rules for "Neu von deinen Artists": which artists are
 * followed, which releases count as new (after following, at most 90 days
 * old), when the next check is due and how a backup is merged (only adds).
 * The network lives in the main process (`artist-releases`, Deezer only);
 * the renderer keeps the state in `cleanmusic.follow.v1`.
 *
 * Loaded before app.js, also used by the mobile/web builds, tested in
 * test/follow.test.js.
 */
(function () {
  const LIMITS = Object.freeze({
    artists: 200, // followed artists kept
    perCheck: 20, // artists asked per run (round-robin)
    checkMs: 12 * 60 * 60 * 1000, // every 12 hours
    maxAgeDays: 90, // "new" means at most 90 days old
    seen: 500, // release ids already announced (newest first)
    releasesPerArtist: 50, // matches artist/<id>/albums?limit=50
  });

  const DAY = 24 * 60 * 60 * 1000;

  function text(value, max = 200) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function idOf(value) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : 0;
  }

  function httpsUrl(value) {
    const url = String(value == null ? '' : value).trim();
    if (!/^https:\/\/[^\s"'<>`]+$/i.test(url) || url.length > 600) return '';
    return url;
  }

  function stamp(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
  }

  /* --- Artists ------------------------------------------------------- */

  function normalizeArtist(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = idOf(raw.id != null ? raw.id : raw.deezerId);
    if (!id) return null;
    return {
      id,
      name: text(raw.name, 200) || `Artist ${id}`,
      picture: httpsUrl(raw.picture),
      followedAt: stamp(raw.followedAt),
    };
  }

  function cleanSeen(input) {
    const rows = Object.entries(input && typeof input === 'object' ? input : {})
      .map(([key, value]) => [idOf(String(key).replace(/^(?:deezer|apple):/i, '')), stamp(value)])
      .filter(([id, at]) => id && at)
      .sort((a, b) => b[1] - a[1])
      .slice(0, LIMITS.seen);
    const seen = {};
    rows.forEach(([id, at]) => {
      seen[String(id)] = at;
    });
    return seen;
  }

  /**
   * State: { artists: [{ id, name, picture, followedAt }], seen: { albumId: at },
   *          lastCheck, cursor }, newest artist first.
   */
  function normalize(input) {
    const source = input && typeof input === 'object' ? input : {};
    const byId = new Map();
    (Array.isArray(source.artists) ? source.artists : []).forEach((raw) => {
      const artist = normalizeArtist(raw);
      if (!artist) return;
      const known = byId.get(artist.id);
      if (!known || artist.followedAt > known.followedAt) byId.set(artist.id, artist);
    });
    const artists = Array.from(byId.values())
      .sort((a, b) => b.followedAt - a.followedAt)
      .slice(0, LIMITS.artists);
    return {
      artists,
      seen: cleanSeen(source.seen),
      lastCheck: stamp(source.lastCheck),
      cursor: Number.isInteger(Number(source.cursor)) && Number(source.cursor) >= 0 ? Number(source.cursor) : 0,
    };
  }

  function isFollowing(state, id) {
    const wanted = idOf(typeof id === 'object' && id ? id.id : id);
    if (!wanted) return false;
    return normalize(state).artists.some((artist) => artist.id === wanted);
  }

  function find(state, id) {
    const wanted = idOf(typeof id === 'object' && id ? id.id : id);
    if (!wanted) return null;
    return normalize(state).artists.find((artist) => artist.id === wanted) || null;
  }

  // Follow or unfollow. Returns the new state plus what happened, so the UI
  // can word the toast without comparing again.
  function toggle(state, artist, now) {
    const clean = normalize(state);
    const target = normalizeArtist(artist);
    const at = stamp(now) || Date.now();
    if (!target) return { state: clean, following: false, artist: null };
    const exists = clean.artists.some((row) => row.id === target.id);
    if (exists) {
      clean.artists = clean.artists.filter((row) => row.id !== target.id);
      return { state: clean, following: false, artist: target };
    }
    clean.artists = [Object.assign({}, target, { followedAt: at })]
      .concat(clean.artists)
      .sort((a, b) => b.followedAt - a.followedAt)
      .slice(0, LIMITS.artists);
    return { state: clean, following: true, artist: target };
  }

  function unfollow(state, id) {
    const clean = normalize(state);
    const wanted = idOf(typeof id === 'object' && id ? id.id : id);
    clean.artists = clean.artists.filter((row) => row.id !== wanted);
    return clean;
  }

  /* --- Releases ------------------------------------------------------ */

  // One album from the bridge: { id, artistId, artist, title, cover, date, type, link }.
  function normalizeRelease(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = idOf(raw.id != null ? raw.id : raw.albumId);
    if (!id) return null;
    const date = text(raw.date || raw.releaseDate || '', 10);
    const at = Date.parse(date);
    return {
      id,
      artistId: idOf(raw.artistId),
      artist: text(raw.artist, 200),
      title: text(raw.title, 200) || `Album ${id}`,
      cover: httpsUrl(raw.cover),
      date: Number.isFinite(at) ? date : '',
      at: Number.isFinite(at) ? at : 0,
      type: text(raw.type, 20),
      link: httpsUrl(raw.link),
    };
  }

  /**
   * Releases that are new for the followed artists: published after the artist
   * was followed, at most `maxAgeDays` old, no duplicates by album id, newest
   * first. `seen` is deliberately ignored here – it only silences the Windows
   * notification (see notifyCandidates).
   */
  function newReleases(state, releases, now) {
    const clean = normalize(state);
    const at = stamp(now) || Date.now();
    const followed = new Map(clean.artists.map((artist) => [artist.id, artist]));
    const oldest = at - LIMITS.maxAgeDays * DAY;
    const rows = new Map();
    (Array.isArray(releases) ? releases : []).forEach((raw) => {
      const release = normalizeRelease(raw);
      if (!release || !release.at) return;
      const artist = followed.get(release.artistId);
      if (!artist) return;
      if (release.at <= (artist.followedAt || 0)) return; // only after following
      if (release.at < oldest || release.at > at + DAY) return; // 1 day of slack for time zones
      const row = Object.assign({}, release, { artist: release.artist || artist.name });
      const known = rows.get(row.id);
      if (!known || row.at > known.at) rows.set(row.id, row);
    });
    return Array.from(rows.values()).sort((a, b) => b.at - a.at || String(a.title).localeCompare(String(b.title)));
  }

  // What a notification may mention: new releases that were never announced.
  function notifyCandidates(state, releases, now) {
    const clean = normalize(state);
    const seen = new Set(Object.keys(clean.seen));
    return newReleases(clean, releases, now).filter((release) => !seen.has(String(release.id)));
  }

  // Remember announced releases (keeps the newest `seen` entries).
  function markSeen(state, releases, now) {
    const clean = normalize(state);
    const at = stamp(now) || Date.now();
    (Array.isArray(releases) ? releases : []).forEach((release) => {
      const id = idOf(release && (release.id != null ? release.id : release.albumId));
      if (id) clean.seen[String(id)] = at;
    });
    clean.seen = cleanSeen(clean.seen);
    return clean;
  }

  /* --- Checks -------------------------------------------------------- */

  /**
   * Whether the next check is due and which artists it asks: all 12 hours, at
   * most 20 artists, round-robin from `cursor`. The caller applies
   * `lastCheck`/`cursor` after a successful run.
   */
  function checkPlan(state, now) {
    const clean = normalize(state);
    const at = stamp(now) || Date.now();
    if (!clean.artists.length) return { due: false, artists: [], cursor: 0, lastCheck: clean.lastCheck };
    if (at - (clean.lastCheck || 0) < LIMITS.checkMs) {
      return { due: false, artists: [], cursor: clean.cursor, lastCheck: clean.lastCheck };
    }
    const total = clean.artists.length;
    const count = Math.min(LIMITS.perCheck, total);
    const start = ((clean.cursor % total) + total) % total;
    const artists = [];
    for (let index = 0; index < count; index += 1) artists.push(clean.artists[(start + index) % total]);
    return { due: true, artists, cursor: (start + count) % total, lastCheck: at };
  }

  /* --- Merge (backup import) ----------------------------------------- */

  // Only adds: existing artists stay as they are, missing ones are appended,
  // `seen` keeps the newest timestamp, `lastCheck` the later one.
  function merge(base, incoming) {
    const target = normalize(base);
    const extra = normalize(incoming);
    const known = new Set(target.artists.map((artist) => artist.id));
    extra.artists.forEach((artist) => {
      if (known.has(artist.id)) return;
      known.add(artist.id);
      target.artists.push(artist);
    });
    target.artists = target.artists.sort((a, b) => b.followedAt - a.followedAt).slice(0, LIMITS.artists);
    Object.entries(extra.seen).forEach(([key, at]) => {
      target.seen[key] = Math.max(Number(target.seen[key]) || 0, Number(at) || 0);
    });
    target.seen = cleanSeen(target.seen);
    target.lastCheck = Math.max(target.lastCheck, extra.lastCheck);
    return target;
  }

  const api = {
    LIMITS,
    normalize,
    normalizeArtist,
    normalizeRelease,
    isFollowing,
    find,
    toggle,
    unfollow,
    newReleases,
    notifyCandidates,
    markSeen,
    checkPlan,
    merge,
  };

  if (typeof window !== 'undefined') window.CMFollow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
