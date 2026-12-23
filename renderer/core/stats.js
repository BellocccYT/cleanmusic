'use strict';

/**
 * Listening statistics (2.0, Phase 1) – window.CMStats.
 *
 * Everything that counts listening time and plays lives here: the month and
 * week buckets in `cleanmusic.stats.v1` and the review totals for "Rückblick".
 * app.js only prepares the values (artist name, storable entry) and saves.
 *
 * A "stats" object looks like:
 *   { months: { '2026-11': { secs, plays, hours[24], tracks, artists, sources } },
 *     weeks:  { '2026-W48': { secs, plays, artists } } }
 *
 * Pure apart from filling in a missing bucket (documented per function), loaded
 * before app.js, tested in test/stats.test.js.
 */
(function () {
  const TRACK_KEEP = 600; // month.tracks keeps the 600 longest-played titles
  const TRACK_TRIM = 700; // … once it grows past 700
  const WEEK_KEEP = 50; // week.artists keeps the 50 longest
  const WEEK_TRIM = 60;
  const WEEKS_KEEP = 8;

  function monthKey(date) {
    const at = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
  }

  function emptyMonth() {
    return { secs: 0, plays: 0, hours: new Array(24).fill(0), tracks: {}, artists: {}, sources: {} };
  }

  function ensure(stats) {
    const target = stats && typeof stats === 'object' ? stats : {};
    if (!target.months || typeof target.months !== 'object') target.months = {};
    if (!target.weeks || typeof target.weeks !== 'object') target.weeks = {};
    return target;
  }

  // Fills in the bucket for `date` if needed and returns it (mutates `stats`).
  function month(stats, date) {
    const target = ensure(stats);
    const key = monthKey(date);
    if (!target.months[key]) target.months[key] = emptyMonth();
    return target.months[key];
  }

  // Same for a week bucket; only the newest 8 weeks are kept (mutates `stats`).
  function week(stats, key) {
    const target = ensure(stats);
    if (key && !target.weeks[key]) {
      target.weeks[key] = { secs: 0, plays: 0, artists: {} };
      Object.keys(target.weeks)
        .sort()
        .slice(0, -WEEKS_KEEP)
        .forEach((old) => delete target.weeks[old]);
    }
    return target.weeks[key];
  }

  function trimTracks(bucket) {
    const ids = Object.keys(bucket.tracks);
    if (ids.length <= TRACK_TRIM) return;
    ids
      .sort((a, b) => (bucket.tracks[a].s || 0) - (bucket.tracks[b].s || 0))
      .slice(0, ids.length - TRACK_KEEP)
      .forEach((id) => delete bucket.tracks[id]);
  }

  function trimWeekArtists(bucket) {
    const names = Object.keys(bucket.artists);
    if (names.length <= WEEK_TRIM) return;
    names
      .sort((a, b) => bucket.artists[a] - bucket.artists[b])
      .slice(0, names.length - WEEK_KEEP)
      .forEach((name) => delete bucket.artists[name]);
  }

  /**
   * Adds listening time for one title.
   * `input` = { secs, entry, id, artist, source, kind, at } – `entry` must be the
   * storable form, `artist` the primary artist. Radio adds time and source only.
   */
  function listen(stats, input) {
    const row = input && typeof input === 'object' ? input : {};
    const secs = Number(row.secs);
    if (!(secs > 0)) return false;
    const at = row.at instanceof Date ? row.at : new Date(row.at == null ? Date.now() : row.at);
    const bucket = month(stats, at);
    bucket.secs += secs;
    bucket.hours[at.getHours()] += secs;

    const weekBucket = week(stats, row.weekKey);
    if (weekBucket) weekBucket.secs += secs;

    const source = String(row.source || (row.kind === 'local' ? 'Lokal' : row.kind) || 'Sonstige');
    bucket.sources[source] = (bucket.sources[source] || 0) + secs;
    if (row.kind === 'radio' || !row.id) return true;

    const track = bucket.tracks[row.id] || (bucket.tracks[row.id] = { s: 0, p: 0, e: row.entry || null });
    track.s += secs;
    if (row.artist) {
      const artistRow = bucket.artists[row.artist] || (bucket.artists[row.artist] = { s: 0, p: 0 });
      artistRow.s += secs;
      if (weekBucket) {
        weekBucket.artists[row.artist] = (weekBucket.artists[row.artist] || 0) + secs;
        trimWeekArtists(weekBucket);
      }
    }
    trimTracks(bucket);
    return true;
  }

  // Counts one play (radio is skipped by the caller as before).
  function play(stats, input) {
    const row = input && typeof input === 'object' ? input : {};
    if (!row.id) return false;
    const at = row.at instanceof Date ? row.at : new Date(row.at == null ? Date.now() : row.at);
    const bucket = month(stats, at);
    bucket.plays += 1;
    const weekBucket = week(stats, row.weekKey);
    if (weekBucket) weekBucket.plays += 1;
    const track = bucket.tracks[row.id] || (bucket.tracks[row.id] = { s: 0, p: 0, e: row.entry || null });
    track.p += 1;
    if (row.artist) {
      const artistRow = bucket.artists[row.artist] || (bucket.artists[row.artist] = { s: 0, p: 0 });
      artistRow.p += 1;
    }
    trimTracks(bucket);
    return true;
  }

  /**
   * Totals for the review view. `period` is 'month' (current month), 'year'
   * (current year) or 'all'. Returns the summed buckets plus the top lists.
   */
  function review(months, options = {}) {
    const all = months && typeof months === 'object' ? months : {};
    // Duck-typed: tests run the module in another realm, where its Date is not
    // the host's Date. A real Date (or a Date-like with getFullYear) works.
    const now = options.now && typeof options.now.getFullYear === 'function' ? options.now : new Date();
    const year = String(now.getFullYear());
    const current = monthKey(now);
    const period = options.period === 'year' || options.period === 'all' ? options.period : 'month';
    const keys = Object.keys(all).filter((key) =>
      period === 'month' ? key === current : period === 'year' ? key.startsWith(`${year}-`) : true
    );
    const out = {
      secs: 0,
      plays: 0,
      hours: new Array(24).fill(0),
      months: new Array(12).fill(0),
      tracks: {},
      artists: {},
      sources: {},
    };
    keys.forEach((key) => {
      const bucket = all[key] || {};
      out.secs += bucket.secs || 0;
      out.plays += bucket.plays || 0;
      (Array.isArray(bucket.hours) ? bucket.hours : []).forEach((value, hour) => {
        out.hours[hour] += value || 0;
      });
      if (key.startsWith(`${year}-`)) out.months[Number(key.slice(5)) - 1] += bucket.secs || 0;
      Object.entries(bucket.tracks || {}).forEach(([id, row]) => {
        const target = out.tracks[id] || (out.tracks[id] = { s: 0, p: 0, e: row.e });
        target.s += row.s || 0;
        target.p += row.p || 0;
      });
      Object.entries(bucket.artists || {}).forEach(([name, row]) => {
        const target = out.artists[name] || (out.artists[name] = { s: 0, p: 0 });
        target.s += row.s || 0;
        target.p += row.p || 0;
      });
      Object.entries(bucket.sources || {}).forEach(([name, value]) => {
        out.sources[name] = (out.sources[name] || 0) + (value || 0);
      });
    });
    out.topTracks = Object.values(out.tracks)
      .filter((row) => row.e)
      .sort((a, b) => b.p - a.p || b.s - a.s)
      .slice(0, 10);
    out.topArtists = Object.entries(out.artists)
      .sort((a, b) => b[1].s - a[1].s || b[1].p - a[1].p)
      .slice(0, 10);
    out.topSource = Object.entries(out.sources).sort((a, b) => b[1] - a[1])[0] || null;
    return out;
  }

  /**
   * Joins two states of the SAME device (snapshot, own record on the sync
   * server). Counters only ever grow, so the larger value is the right one:
   * nothing is added twice and repeating it changes nothing.
   * (Different devices are summed instead, see core/sync.js sumStats.)
   */
  function mergeMax(mine, theirs) {
    const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
    const plain = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
    const larger = (target, source) =>
      Object.entries(plain(source)).forEach(([name, value]) => {
        target[name] = Math.max(num(target[name]), num(value));
      });
    const out = ensure({});
    [mine, theirs].forEach((stats) => {
      Object.entries(plain(plain(stats).months)).forEach(([key, bucket]) => {
        if (!/^\d{4}-\d{2}$/.test(key) || !bucket || typeof bucket !== 'object') return;
        const target = out.months[key] || (out.months[key] = emptyMonth());
        target.secs = Math.max(target.secs, num(bucket.secs));
        target.plays = Math.max(target.plays, num(bucket.plays));
        target.hours = target.hours.map((value, hour) => Math.max(value, num((bucket.hours || [])[hour])));
        larger(target.sources, bucket.sources);
        ['tracks', 'artists'].forEach((group) => {
          Object.entries(plain(bucket[group])).forEach(([id, row]) => {
            if (!row || typeof row !== 'object') return;
            const known = target[group][id];
            target[group][id] = Object.assign({}, row, known, {
              s: Math.max(num(row.s), num(known && known.s)),
              p: Math.max(num(row.p), num(known && known.p)),
            });
          });
        });
        trimTracks(target);
      });
      Object.entries(plain(plain(stats).weeks)).forEach(([key, bucket]) => {
        if (!bucket || typeof bucket !== 'object') return;
        const target = out.weeks[key] || (out.weeks[key] = { secs: 0, plays: 0, artists: {} });
        target.secs = Math.max(target.secs, num(bucket.secs));
        target.plays = Math.max(target.plays, num(bucket.plays));
        larger(target.artists, bucket.artists);
        trimWeekArtists(target);
      });
    });
    Object.keys(out.weeks)
      .sort()
      .slice(0, -WEEKS_KEEP)
      .forEach((old) => delete out.weeks[old]);
    return out;
  }

  /* --- several devices (2.19) ----------------------------------------- */

  const MONTH_RE = /^\d{4}-\d{2}$/;
  const PEER_ROWS = 60; // titles/artists kept per month of another device

  const plainObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
  const amount = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

  function topRows(rows, keep) {
    const list = Object.entries(plainObject(rows)).filter(([, row]) => row && typeof row === 'object');
    if (list.length > keep) list.sort((a, b) => amount(b[1].s) - amount(a[1].s)).splice(keep);
    return list;
  }

  /** Another device's month, small enough to keep a year of them locally. */
  function slimMonth(bucket) {
    const source = plainObject(bucket);
    const out = emptyMonth();
    out.secs = amount(source.secs);
    out.plays = amount(source.plays);
    out.hours = out.hours.map((_, hour) => amount((Array.isArray(source.hours) ? source.hours : [])[hour]));
    Object.entries(plainObject(source.sources)).forEach(([name, value]) => {
      out.sources[name] = amount(value);
    });
    topRows(source.tracks, PEER_ROWS).forEach(([id, row]) => {
      out.tracks[id] = { s: amount(row.s), p: amount(row.p), e: row.e || null };
    });
    topRows(source.artists, PEER_ROWS).forEach(([name, row]) => {
      out.artists[name] = { s: amount(row.s), p: amount(row.p) };
    });
    return out;
  }

  /**
   * Is `part` already in `whole`? Happens when somebody imported a backup of
   * the old PC and then signs in to the account that has the old PC as well.
   * Counters only grow, so a copy is never ahead in any hour or title.
   */
  function covers(whole, part) {
    const big = plainObject(whole);
    const small = plainObject(part);
    if (!(amount(small.secs) > 0) || amount(small.secs) > amount(big.secs) + 1) return false;
    const hours = Array.isArray(big.hours) ? big.hours : [];
    if ((Array.isArray(small.hours) ? small.hours : []).some((value, hour) => amount(value) > amount(hours[hour]) + 1)) return false;
    const tracks = topRows(small.tracks, PEER_ROWS);
    const known = plainObject(big.tracks);
    const same = tracks.filter(([id, row]) => known[id] && amount(known[id].s) + 1 >= amount(row.s)).length;
    // The big one forgets its shortest titles (TRACK_KEEP), so nearly all is enough.
    return tracks.length ? same >= tracks.length * 0.9 : Object.keys(plainObject(small.sources)).length > 0;
  }

  function addBucket(target, source) {
    target.secs += amount(source.secs);
    target.plays += amount(source.plays);
    target.hours = target.hours.map((value, hour) => value + amount((Array.isArray(source.hours) ? source.hours : [])[hour]));
    Object.entries(plainObject(source.sources)).forEach(([name, value]) => {
      target.sources[name] = amount(target.sources[name]) + amount(value);
    });
    ['tracks', 'artists'].forEach((group) => {
      Object.entries(plainObject(source[group])).forEach(([id, row]) => {
        if (!row || typeof row !== 'object') return;
        const known = target[group][id] || (target[group][id] = { s: 0, p: 0, ...(row.e ? { e: row.e } : {}) });
        known.s += amount(row.s);
        known.p += amount(row.p);
      });
    });
    return target;
  }

  /**
   * Months of the whole account: this device plus the others ({ id: { months } }).
   * Without other devices the own object comes back untouched.
   */
  function accountMonths(own, peers) {
    const others = Object.values(plainObject(peers)).filter((peer) => peer && typeof peer === 'object');
    if (!others.length) return plainObject(own);
    const keys = new Set(Object.keys(plainObject(own)));
    others.forEach((peer) => Object.keys(plainObject(peer.months)).forEach((key) => keys.add(key)));
    const out = {};
    keys.forEach((key) => {
      if (!MONTH_RE.test(key)) return;
      const rows = [plainObject(own)[key], ...others.map((peer) => plainObject(peer.months)[key])]
        .filter((bucket) => bucket && typeof bucket === 'object')
        .sort((a, b) => amount(b.secs) - amount(a.secs));
      const used = [];
      rows.forEach((bucket) => {
        if (!used.some((other) => covers(other, bucket))) used.push(bucket);
      });
      out[key] = used.length === 1 ? used[0] : used.reduce(addBucket, emptyMonth());
    });
    return out;
  }

  // Total listening seconds across all months (Ko-fi hint, checks).
  function totalSeconds(months) {
    return Object.values(months && typeof months === 'object' ? months : {}).reduce(
      (sum, bucket) => sum + (Number(bucket && bucket.secs) || 0),
      0
    );
  }

  const api = {
    monthKey,
    emptyMonth,
    month,
    week,
    listen,
    play,
    review,
    mergeMax,
    slimMonth,
    covers,
    accountMonths,
    totalSeconds,
  };

  if (typeof window !== 'undefined') window.CMStats = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
