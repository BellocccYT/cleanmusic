'use strict';

/**
 * "Dein Jahr 2026" – the year-in-review story (window.CMWrapped).
 *
 * Pure rules only: the time window, the numbers from the local data, the
 * slide plan, the colour palettes and which text variant fits. The story
 * itself (DOM, input, music, PNG) lives in renderer/wrapped-story.js; app.js
 * gathers the data and opens it.
 *
 * Only local data is used: cleanmusic.stats.v1 (through CMStats.review),
 * the listening history, favourites, playlists and the taste profile.
 * Nothing leaves the device.
 *
 * Loaded after core/stats.js and before app.js, tested in test/wrapped.test.js.
 */
(function () {
  const YEAR = 2026;
  const MIN_MINUTES = 30; // below this the story is the friendly short version
  const TOP = 5;
  const DAY = 24 * 60 * 60 * 1000;

  // Shown from 1 December until 31 December, 23:59 (the whole minute), local time.
  function windowTimes(year = YEAR) {
    return {
      start: new Date(year, 11, 1, 0, 0, 0, 0).getTime(),
      end: new Date(year, 11, 31, 23, 59, 59, 999).getTime(),
    };
  }

  // Duck-typed: tests run this file in another realm, where Date differs.
  function toTime(value) {
    if (value == null) return Date.now();
    if (typeof value === 'number') return value;
    if (value && typeof value.getTime === 'function') return value.getTime();
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }

  function availability(now, year = YEAR) {
    const at = toTime(now);
    const { start, end } = windowTimes(year);
    const open = at >= start && at <= end;
    const day = new Date(at);
    return {
      year,
      open,
      before: at < start,
      after: at > end,
      start,
      end,
      daysLeft: open ? Math.max(1, Math.ceil((end - at) / DAY)) : 0,
      lastDay: open && day.getMonth() === 11 && day.getDate() === 31,
    };
  }

  function isOpen(now, year = YEAR) {
    return availability(now, year).open;
  }

  /* --- Numbers ---------------------------------------------------------- */

  // From the biggest unit down; the first that fits at least three times wins.
  const COMPARISONS = [
    { id: 'days', minutes: 24 * 60 },
    { id: 'flights', minutes: 9 * 60 }, // Frankfurt → New York
    { id: 'trains', minutes: 4 * 60 }, // Berlin → München (ICE Sprinter)
    { id: 'movies', minutes: 120 },
    { id: 'matches', minutes: 90 },
    { id: 'songs', minutes: 3.5 },
  ];

  function comparison(minutes) {
    const value = Math.max(0, Number(minutes) || 0);
    for (const row of COMPARISONS) {
      const count = Math.floor(value / row.minutes);
      if (count >= 3) return { id: row.id, count };
    }
    return { id: 'songs', count: Math.max(1, Math.round(value / 3.5)) };
  }

  function minutesTier(minutes) {
    if (minutes < 300) return 'starter';
    if (minutes < 3000) return 'regular';
    if (minutes < 15000) return 'devoted';
    return 'legend';
  }

  function varietyTier(artists) {
    if (artists < 25) return 'focused';
    if (artists < 150) return 'curious';
    return 'explorer';
  }

  // Hours → listening type. The peak of a three-hour window decides; an even
  // spread (no window above 18 % of the time) is "around the clock".
  const DAYTIMES = ['early', 'day', 'evening', 'night', 'allday'];
  function daytimeOf(hour) {
    if (hour >= 5 && hour < 9) return 'early';
    if (hour >= 9 && hour < 17) return 'day';
    if (hour >= 17 && hour < 22) return 'evening';
    return 'night';
  }

  function daytime(hours) {
    const list = Array.isArray(hours) && hours.length === 24 ? hours.map((value) => Number(value) || 0) : null;
    if (!list) return null;
    const total = list.reduce((sum, value) => sum + value, 0);
    if (!(total > 0)) return null;
    let best = 0;
    let bestHour = 0;
    for (let hour = 0; hour < 24; hour += 1) {
      const window = list[(hour + 23) % 24] + list[hour] + list[(hour + 1) % 24];
      if (window > best || (window === best && list[hour] > list[bestHour])) {
        best = window;
        bestHour = hour;
      }
    }
    // Inside the winning window the loudest single hour is the one to name.
    const around = [(bestHour + 23) % 24, bestHour, (bestHour + 1) % 24];
    const peak = around.reduce((top, hour) => (list[hour] > list[top] ? hour : top), bestHour);
    const share = best / total;
    return { type: share < 0.18 ? 'allday' : daytimeOf(peak), hour: peak, share: Math.round(share * 100) / 100 };
  }

  // The stats only know the source label ("Deezer", "Lokal", "Radio", a
  // plugin's name …); map it to a kind for the text.
  const SOURCE_KINDS = {
    lokal: 'local',
    local: 'local',
    radio: 'radio',
    deezer: 'preview',
    'apple music': 'preview',
    itunes: 'preview',
    vorschau: 'preview',
    preview: 'preview',
    incompetech: 'free',
    openverse: 'free',
    ncs: 'free',
    'kevin macleod': 'free',
    stream: 'free',
    download: 'free',
    plugin: 'plugin',
  };

  function sourceKind(label) {
    const key = String(label || '').trim().toLowerCase();
    if (!key || key === 'sonstige' || key === 'diagnose') return 'other';
    return SOURCE_KINDS[key] || 'plugin';
  }

  function inYear(stamp, year) {
    const at = Number(stamp) || 0;
    if (!at) return false;
    return new Date(at).getFullYear() === year;
  }

  // The playlist whose titles you listened to most this year (estimated from
  // the per-title seconds; the stats do not record where a play came from).
  function topPlaylist(playlists, tracks) {
    const list = Array.isArray(playlists) ? playlists : [];
    let best = null;
    list.forEach((playlist) => {
      if (!playlist || !Array.isArray(playlist.items) || !playlist.items.length) return;
      const seen = new Set();
      let secs = 0;
      let matched = 0;
      playlist.items.forEach((entry) => {
        const id = entry && entry.id;
        if (!id || seen.has(id)) return;
        seen.add(id);
        const row = tracks[id];
        if (!row || !(row.s > 0)) return;
        secs += row.s;
        matched += 1;
      });
      if (matched < 2 || secs < 600) return;
      if (!best || secs > best.secs) best = { id: String(playlist.id || ''), name: String(playlist.name || ''), secs, matched };
    });
    return best ? { id: best.id, name: best.name.slice(0, 80), minutes: Math.round(best.secs / 60), matched: best.matched } : null;
  }

  /**
   * Everything the story shows, from local data.
   * input = { review | months, history, favorites, playlists, taste, year }
   * `review` is CMStats.review(..., { period: 'year' }); without it the
   * months are summed through window.CMStats.
   */
  function metrics(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const year = Number(input.year) || YEAR;
    let review = input.review;
    if (!review && typeof window !== 'undefined' && window.CMStats) {
      review = window.CMStats.review(input.months || {}, { period: 'year', now: new Date(year, 6, 1) });
    }
    review = review && typeof review === 'object' ? review : {};
    const secs = Math.max(0, Number(review.secs) || 0);
    const minutes = Math.round(secs / 60);
    const tracks = review.tracks && typeof review.tracks === 'object' ? review.tracks : {};
    const artists = review.artists && typeof review.artists === 'object' ? review.artists : {};

    const topArtists = (Array.isArray(review.topArtists) ? review.topArtists : [])
      .filter((row) => Array.isArray(row) && row[0] && row[1] && row[1].s > 0)
      .slice(0, TOP)
      .map(([name, row]) => ({
        name: String(name).slice(0, 120),
        minutes: Math.round(row.s / 60),
        plays: Number(row.p) || 0,
        share: secs ? Math.round((row.s / secs) * 1000) / 1000 : 0,
      }));

    const topTracks = (Array.isArray(review.topTracks) ? review.topTracks : [])
      .filter((row) => row && row.e && row.e.id && (row.p > 0 || row.s > 0))
      .slice(0, TOP)
      .map((row) => ({
        entry: row.e,
        plays: Number(row.p) || 0,
        minutes: Math.round((Number(row.s) || 0) / 60),
      }));

    const monthSecs = Array.isArray(review.months) && review.months.length === 12 ? review.months.map((v) => Number(v) || 0) : new Array(12).fill(0);
    const peakIndex = monthSecs.reduce((top, value, index) => (value > monthSecs[top] ? index : top), 0);
    const activeMonths = monthSecs.filter((value) => value > 0).length;
    const peakMonth = monthSecs[peakIndex] > 0
      ? { index: peakIndex, minutes: Math.round(monthSecs[peakIndex] / 60), share: secs ? Math.round((monthSecs[peakIndex] / secs) * 100) / 100 : 0, active: activeMonths }
      : null;

    const sourceRow = Array.isArray(review.topSource) ? review.topSource : null;
    const source = sourceRow && sourceRow[1] > 0
      ? {
          label: String(sourceRow[0]).slice(0, 60),
          kind: sourceKind(sourceRow[0]),
          minutes: Math.round(sourceRow[1] / 60),
          share: secs ? Math.round((sourceRow[1] / secs) * 100) / 100 : 0,
        }
      : null;

    const history = Array.isArray(input.history) ? input.history : [];
    const newCount = history.filter((row) => row && row.entry && inYear(row.first, year)).length;

    const favorites = Array.isArray(input.favorites) ? input.favorites : [];
    const favoritesYear = favorites.filter((entry) => entry && inYear(entry.addedAt, year)).length;
    const taste = input.taste && typeof input.taste === 'object' ? input.taste : {};
    const likedOf = (rows) =>
      Object.values(rows && typeof rows === 'object' ? rows : {}).filter((row) => row && row.value === 1 && (!row.at || inYear(row.at, year))).length;
    const liked = likedOf(taste.tracks) + likedOf(taste.artists);

    // 2.10: first and last title of the year (from the listening history) and
    // how often the fast finger won. Only local data, nothing guessed.
    const yearRows = history.filter((row) => row && row.entry);
    const firstRow = yearRows.filter((row) => inYear(row.first, year)).sort((a, b) => (Number(a.first) || 0) - (Number(b.first) || 0))[0] || null;
    const lastRow = yearRows.filter((row) => inYear(row.last, year)).sort((a, b) => (Number(b.last) || 0) - (Number(a.last) || 0))[0] || null;
    const firstTrack = firstRow ? { title: String(firstRow.entry.title || '').slice(0, 120), artist: String(firstRow.entry.artist || '').slice(0, 120), at: Number(firstRow.first) || 0 } : null;
    const lastTrack = lastRow ? { title: String(lastRow.entry.title || '').slice(0, 120), artist: String(lastRow.entry.artist || '').slice(0, 120), at: Number(lastRow.last) || 0 } : null;
    const skips = (Array.isArray(taste.skips) ? taste.skips : []).filter((row) => row && inYear(row.at, year)).length;

    const artistCount = Object.keys(artists).length;
    const trackCount = Object.keys(tracks).length;
    const topArtist = topArtists[0] || null;

    return {
      year,
      secs,
      minutes,
      plays: Math.max(0, Number(review.plays) || 0),
      short: minutes < MIN_MINUTES,
      minutesTier: minutesTier(minutes),
      comparison: comparison(minutes),
      hours: Array.isArray(review.hours) && review.hours.length === 24 ? review.hours.map((v) => Number(v) || 0) : new Array(24).fill(0),
      monthSecs,
      peakMonth,
      daytime: daytime(review.hours),
      topArtists,
      topArtist,
      loyalty: topArtist && topArtist.share >= 0.25 ? 'loyal' : 'mixed',
      topTracks,
      topTrack: topTracks[0] || null,
      artistCount,
      trackCount,
      newCount,
      variety: varietyTier(artistCount),
      source,
      playlist: topPlaylist(input.playlists, tracks),
      heart: { favorites: favoritesYear, liked },
      firstTrack,
      lastTrack,
      skips,
    };
  }

  /* --- Side facts ------------------------------------------------------- *
   * Small, surprising notes about the year ("you skipped 23 titles", "your
   * first song of the year was …"). All derived from local data; each one has
   * a `when` so it only appears when it is actually true.                   */

  const FACTS = [
    { id: 'repeat', weight: 10, when: (m) => Boolean(m.topTrack && m.topTrack.entry && m.topTrack.plays >= 3), params: (m) => ({ title: m.topTrack.entry.title, plays: m.topTrack.plays }) },
    { id: 'share', weight: 9, when: (m) => Boolean(m.topArtist && m.topArtist.share >= 0.08), params: (m) => ({ artist: m.topArtist.name, percent: Math.round(m.topArtist.share * 100) }) },
    { id: 'days', weight: 8, when: (m) => m.minutes >= 600, params: (m) => ({ days: Math.round((m.minutes / 1440) * 10) / 10 }) },
    { id: 'month', weight: 7, when: (m) => Boolean(m.peakMonth && m.peakMonth.minutes >= 20), params: (m) => ({ month: m.peakMonth.index, minutes: m.peakMonth.minutes }) },
    { id: 'first', weight: 7, when: (m) => Boolean(m.firstTrack && m.firstTrack.title), params: (m) => ({ title: m.firstTrack.title, artist: m.firstTrack.artist, year: m.year }) },
    { id: 'artists', weight: 6, when: (m) => m.artistCount >= 3, params: (m) => ({ artists: m.artistCount, tracks: m.trackCount }) },
    { id: 'hour', weight: 6, when: (m) => Boolean(m.daytime), params: (m) => ({ hour: m.daytime.hour }) },
    { id: 'favorites', weight: 5, when: (m) => Boolean(m.heart && m.heart.favorites >= 1), params: (m) => ({ count: m.heart.favorites, year: m.year }) },
    { id: 'playlist', weight: 5, when: (m) => Boolean(m.playlist), params: (m) => ({ name: m.playlist.name, minutes: m.playlist.minutes }) },
    { id: 'last', weight: 4, when: (m) => Boolean(m.lastTrack && m.lastTrack.title), params: (m) => ({ title: m.lastTrack.title, artist: m.lastTrack.artist, year: m.year }) },
    { id: 'skips', weight: 4, when: (m) => m.skips >= 5, params: (m) => ({ count: m.skips }) },
    { id: 'source', weight: 4, when: (m) => Boolean(m.source && m.source.share >= 0.2), params: (m) => ({ percent: Math.round(m.source.share * 100), label: m.source.label }) },
  ];

  /** The facts that fit this year, most interesting first (none for the short version). */
  function facts(data) {
    const m = data && typeof data === 'object' ? data : {};
    if (!m || m.short) return [];
    const sameFirstLast = Boolean(m.firstTrack && m.lastTrack && m.firstTrack.title && m.firstTrack.title === m.lastTrack.title);
    return FACTS.filter((row) => {
      try {
        return row.when(m);
      } catch {
        return false;
      }
    })
      .filter((row) => !(row.id === 'last' && sameFirstLast))
      .map((row) => ({ id: row.id, key: `wr.fact.${row.id}`, params: row.params(m), weight: row.weight }))
      .sort((a, b) => b.weight - a.weight);
  }

  /* --- Slides ----------------------------------------------------------- */

  // duration 0 = stays until the user moves on (the share card).
  // music: 'synth' = generated background music, 'preview' = the 30-s preview
  // of one of your own top titles (`track` = its place in the top list).
  const SLIDES = {
    intro: { duration: 5200, music: 'synth', energy: 0 },
    minutes: { duration: 7500, music: 'synth', energy: 1 },
    daytime: { duration: 7000, music: 'synth', energy: 1 },
    month: { duration: 7000, music: 'synth', energy: 1 },
    variety: { duration: 7000, music: 'synth', energy: 2 },
    facts: { duration: 9500, music: 'synth', energy: 2 },
    source: { duration: 6500, music: 'synth', energy: 2 },
    playlist: { duration: 6500, music: 'synth', energy: 2 },
    heart: { duration: 6500, music: 'synth', energy: 2 },
    artist: { duration: 7500, music: 'synth', energy: 3 },
    artists: { duration: 9000, music: 'synth', energy: 3 },
    song: { duration: 10000, music: 'preview', track: 0 },
    songs: { duration: 10000, music: 'preview', track: 1 },
    short: { duration: 9000, music: 'synth', energy: 1 },
    share: { duration: 0, music: 'synth', energy: 1 },
  };

  function slide(id, extra) {
    return Object.assign({ id }, SLIDES[id], extra || {});
  }

  function plan(data) {
    const m = data && typeof data === 'object' ? data : metrics({});
    if (m.short) return paint([slide('intro'), slide('short'), slide('share')]);
    const out = [slide('intro'), slide('minutes')];
    if (m.daytime) out.push(slide('daytime'));
    if (m.peakMonth) out.push(slide('month'));
    if (m.artistCount > 0 || m.trackCount > 0) out.push(slide('variety'));
    // 2.10: "Side facts" – a whole slide plus one small note on the other slides.
    const factList = facts(m);
    if (factList.length >= 3) out.push(slide('facts', { list: factList.slice(0, 6) }));
    if (m.source) out.push(slide('source'));
    if (m.playlist) out.push(slide('playlist'));
    if (m.heart && m.heart.favorites + m.heart.liked > 0) out.push(slide('heart'));
    if (m.topArtist) out.push(slide('artist'));
    if (m.topArtists.length >= 2) out.push(slide('artists'));
    if (m.topTrack) out.push(slide('song'));
    if (m.topTracks.length >= 2) out.push(slide('songs', { track: 1 }));
    // 2.10: one side note per slide (never the same topic as the slide itself).
    const topic = {
      minutes: 'days',
      daytime: 'hour',
      month: 'month',
      variety: 'artists',
      source: 'source',
      playlist: 'playlist',
      heart: 'favorites',
      artist: 'share',
      artists: 'share',
      song: 'repeat',
      songs: 'repeat',
    };
    let next = 0;
    out.forEach((row) => {
      if (!factList.length || ['intro', 'facts', 'short', 'share'].includes(row.id)) return;
      for (let tries = 0; tries < factList.length; tries += 1) {
        const candidate = factList[next % factList.length];
        next += 1;
        if (candidate.id === topic[row.id]) continue;
        row.side = candidate;
        break;
      }
    });
    out.push(slide('share'));
    return paint(out);
  }

  /* --- Colours ---------------------------------------------------------- */

  // Bold, own palettes (no service branding). Text (`ink`) keeps 4.5:1 on both
  // gradient stops, `accent` (big numbers, shapes) at least 3:1 – see the test.
  const PALETTES = [
    { id: 'volt', bg1: '#2a1cff', bg2: '#7b1fe0', ink: '#ffffff', accent: '#d7ff3a', shape: '#ff4fd8' },
    { id: 'flamingo', bg1: '#ff4fa3', bg2: '#ff8a4c', ink: '#1a0618', accent: '#3a0f8f', shape: '#fff15c' },
    { id: 'lime', bg1: '#c8ff3d', bg2: '#5cf2a0', ink: '#0d1a0a', accent: '#5a1ad6', shape: '#2a1cff' },
    { id: 'midnight', bg1: '#120b33', bg2: '#3d1066', ink: '#ffffff', accent: '#ff6ad5', shape: '#33e6ff' },
    { id: 'sunny', bg1: '#ffc21a', bg2: '#ff8f1f', ink: '#1c0d00', accent: '#7a1060', shape: '#ff3d6e' },
    { id: 'lagoon', bg1: '#38e2e8', bg2: '#4fb8ff', ink: '#03182b', accent: '#5a1ad6', shape: '#fff15c' },
    { id: 'cherry', bg1: '#e8173f', bg2: '#a10f5c', ink: '#ffffff', accent: '#ffe23d', shape: '#ff9a3d' },
    { id: 'forest', bg1: '#0c3b2e', bg2: '#145c3a', ink: '#ffffff', accent: '#c8ff3d', shape: '#ff8a4c' },
  ];

  // A fixed colour per slide kind (so a slide always looks the same) – the
  // plan swaps neighbours that would share one.
  const SLIDE_PALETTE = {
    intro: 0,
    minutes: 1,
    daytime: 3,
    month: 4,
    variety: 2,
    facts: 6,
    source: 5,
    playlist: 7,
    heart: 6,
    artist: 3,
    artists: 1,
    song: 0,
    songs: 4,
    short: 1,
    share: 3,
  };

  function paint(rows) {
    let last = -1;
    return rows.map((row, index) => {
      let palette = SLIDE_PALETTE[row.id] == null ? index % PALETTES.length : SLIDE_PALETTE[row.id];
      if (palette === last) palette = (palette + 1) % PALETTES.length;
      last = palette;
      return Object.assign({}, row, { palette });
    });
  }

  function palette(index) {
    return PALETTES[((Number(index) || 0) % PALETTES.length + PALETTES.length) % PALETTES.length];
  }

  function luminance(hex) {
    const raw = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(raw)) return 0;
    const channel = (offset) => {
      const value = parseInt(raw.slice(offset, offset + 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  }

  function contrast(a, b) {
    const one = luminance(a);
    const two = luminance(b);
    return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
  }

  /* --- Text variants ------------------------------------------------------ */

  const KINDS = ['local', 'radio', 'preview', 'free', 'plugin', 'other'];
  const TIERS = ['starter', 'regular', 'devoted', 'legend'];
  const VARIETY = ['focused', 'curious', 'explorer'];

  // i18n keys for one slide; app.js / wrapped-story.js fill in the numbers.
  function textKeys(id, data) {
    const m = data || {};
    switch (id) {
      case 'intro':
        return { kicker: 'wr.intro.kicker', title: 'wr.intro.title', text: 'wr.intro.text' };
      case 'minutes':
        return { kicker: 'wr.minutes.kicker', title: `wr.minutes.title.${m.minutesTier || 'regular'}`, text: `wr.minutes.cmp.${(m.comparison && m.comparison.id) || 'songs'}` };
      case 'daytime':
        return { kicker: 'wr.daytime.kicker', title: `wr.daytime.title.${(m.daytime && m.daytime.type) || 'allday'}`, text: `wr.daytime.text.${(m.daytime && m.daytime.type) || 'allday'}` };
      case 'month':
        return { kicker: 'wr.month.kicker', title: 'wr.month.title', text: m.peakMonth && m.peakMonth.active <= 1 ? 'wr.month.textOnly' : 'wr.month.text' };
      case 'variety':
        return { kicker: 'wr.variety.kicker', title: `wr.variety.title.${m.variety || 'curious'}`, text: m.newCount > 0 ? 'wr.variety.textNew' : 'wr.variety.text' };
      case 'facts':
        return { kicker: 'wr.facts.kicker', title: 'wr.facts.title', text: 'wr.facts.text' };
      case 'source':
        return { kicker: 'wr.source.kicker', title: `wr.source.title.${(m.source && m.source.kind) || 'other'}`, text: 'wr.source.text' };
      case 'playlist':
        return { kicker: 'wr.playlist.kicker', title: 'wr.playlist.title', text: 'wr.playlist.text' };
      case 'heart':
        return {
          kicker: 'wr.heart.kicker',
          title: 'wr.heart.title',
          text: m.heart && m.heart.favorites ? (m.heart.liked ? 'wr.heart.textBoth' : 'wr.heart.textFav') : 'wr.heart.textLiked',
        };
      case 'artist':
        return { kicker: 'wr.artist.kicker', title: 'wr.artist.title', text: `wr.artist.text.${m.loyalty || 'mixed'}` };
      case 'artists':
        return { kicker: 'wr.artists.kicker', title: 'wr.artists.title', text: 'wr.artists.text' };
      case 'song':
        return { kicker: 'wr.song.kicker', title: 'wr.song.title', text: 'wr.song.text' };
      case 'songs':
        return { kicker: 'wr.songs.kicker', title: 'wr.songs.title', text: 'wr.songs.text' };
      case 'short':
        return { kicker: 'wr.short.kicker', title: m.minutes > 0 ? 'wr.short.title' : 'wr.short.titleEmpty', text: m.minutes > 0 ? 'wr.short.text' : 'wr.short.textEmpty' };
      case 'share':
        return { kicker: 'wr.share.kicker', title: 'wr.share.title', text: 'wr.share.text' };
      default:
        return { kicker: '', title: '', text: '' };
    }
  }

  // Every key textKeys can return (the test checks both catalogs).
  const TEXT_KEYS = (() => {
    const keys = new Set();
    const add = (row) => Object.values(row).forEach((key) => key && keys.add(key));
    Object.keys(SLIDES).forEach((id) => add(textKeys(id, {})));
    TIERS.forEach((tier) => add(textKeys('minutes', { minutesTier: tier, comparison: { id: 'songs' } })));
    COMPARISONS.forEach((row) => add(textKeys('minutes', { comparison: { id: row.id } })));
    DAYTIMES.forEach((type) => add(textKeys('daytime', { daytime: { type } })));
    add(textKeys('month', { peakMonth: { active: 1 } }));
    add(textKeys('month', { peakMonth: { active: 5 } }));
    VARIETY.forEach((tier) => add(textKeys('variety', { variety: tier, newCount: 1 })));
    add(textKeys('variety', { variety: 'curious', newCount: 0 }));
    KINDS.forEach((kind) => add(textKeys('source', { source: { kind } })));
    add(textKeys('heart', { heart: { favorites: 1, liked: 1 } }));
    add(textKeys('heart', { heart: { favorites: 1, liked: 0 } }));
    add(textKeys('heart', { heart: { favorites: 0, liked: 1 } }));
    ['loyal', 'mixed'].forEach((loyalty) => add(textKeys('artist', { loyalty })));
    add(textKeys('short', { minutes: 0 }));
    add(textKeys('short', { minutes: 12 }));
    FACTS.forEach((row) => keys.add(`wr.fact.${row.id}`));
    return Array.from(keys).sort();
  })();

  // Two short labels for the share card ("Nachteule · Entdecker").
  function badges(data) {
    const m = data || {};
    const out = [];
    if (m.daytime) out.push(`wr.badge.${m.daytime.type}`);
    if (!m.short) out.push(`wr.badge.${m.variety || 'curious'}`);
    return out;
  }
  DAYTIMES.forEach((type) => TEXT_KEYS.push(`wr.badge.${type}`));
  VARIETY.forEach((tier) => TEXT_KEYS.push(`wr.badge.${tier}`));

  window.CMWrapped = {
    YEAR,
    MIN_MINUTES,
    SLIDES,
    PALETTES,
    COMPARISONS,
    DAYTIMES,
    FACTS,
    TEXT_KEYS,
    windowTimes,
    availability,
    isOpen,
    comparison,
    minutesTier,
    varietyTier,
    daytime,
    sourceKind,
    topPlaylist,
    metrics,
    facts,
    plan,
    palette,
    contrast,
    textKeys,
    badges,
  };
})();
