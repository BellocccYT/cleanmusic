'use strict';

/**
 * Public community playlists in the search (2.19) – window.CMPlaylists.
 *
 * Deezer's public API finds playlists that people made and published there
 * (no account, no key – the same host as the title search). A card opens the
 * track list like an album; the titles are the usual previews, full tracks
 * come from the source plugin.
 *
 *   - search(term, getJson) / load(id, getJson, normalize): the request plan
 *     for main.js, mobile/src/native.js and web/bridge.js,
 *   - queries(term): what to ask for – a video title full of hashtags finds
 *     nothing as it is, its topic does,
 *   - fromPlugin(items, plugin): playlists a source plugin found, same shape,
 *   - fromDeezer(json): one card shape,
 *   - rank(list, term): only playlists whose title fits, no tiny ones, no
 *     copies, at most a few per person,
 *   - publicName(name): Deezer names are often e-mail addresses – those (and
 *     links or phone numbers) are never shown.
 *
 * Pure logic, loaded before app.js, required by main.js, tested in
 * test/playlists.test.js.
 */
(function () {
  const LIMITS = Object.freeze({
    results: 18, // cards in the search
    asked: 50, // playlists asked for
    minTracks: 5,
    perUser: 3,
    tracks: 500, // titles taken from one playlist
    page: 200,
    term: 120,
    queries: 4, // attempts per search
    enough: 6, // playlists after which no further attempt is made
  });
  const HOST = 'https://api.deezer.com';

  function text(value, max = 200) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  const cleanTerm = (term) => text(term, LIMITS.term);

  function words(value) {
    return text(value, 400)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]+/g, '')
      .replace(/ß/g, 'ss')
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
  }

  // Words that describe a video or a file, not the music.
  const NOISE = new Set(
    ('soundtrack ost official offiziell offizielle offizielles offizieller video musikvideo audio lyrics lyric songtext ' +
      'hd hq 4k full album playlist playlists saison season feat ft prod').split(' ')
  );
  const YEARS = /(?:19|20)\d\d(?:\s*[/–-]\s*(?:(?:19|20)?\d\d))?|\b\d\d\s*\/\s*\d\d\b/g;

  /** The searches to try, best guess first; the first one is also for plugins. */
  function queries(term) {
    const raw = cleanTerm(term);
    if (!raw) return [];
    const tags = Array.from(raw.matchAll(/#([\p{L}\p{N}_]+)/gu), (match) => match[1].toLowerCase());
    const core = words(raw.replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(YEARS, ' ')).filter((word) => !NOISE.has(word));
    const list = [];
    if (!tags.length && words(raw).length <= 6) list.push(raw);
    if (tags.length) {
      list.push(core.slice(0, 3).concat(tags[0]).join(' '), tags.slice(0, 2).join(' '), tags[0]);
    }
    list.push(core.slice(0, 4).join(' '));
    const seen = new Set();
    const out = list.filter((item) => {
      const key = Array.from(new Set(words(item))).join(' ');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return (out.length ? out : [raw]).slice(0, LIMITS.queries);
  }

  function publicName(name) {
    const value = text(name, 60);
    if (/@|https?:|www\.|\.(?:com|de|net|org|fr)\b/i.test(value)) return '';
    return /(?:\d[\s/().-]*){7,}/.test(value) ? '' : value;
  }

  function image(item) {
    const url = String((item && (item.picture_big || item.picture_medium)) || '');
    return /^https:\/\/[a-z0-9-]+\.dzcdn\.net\//i.test(url) ? url : '';
  }

  function fromDeezer(json) {
    return (json && Array.isArray(json.data) ? json.data : [])
      .filter((item) => item && /^\d{1,20}$/.test(String(item.id)) && item.public !== false)
      .map((item) => ({
        key: `playlist:${item.id}`,
        kind: 'playlist',
        source: 'deezer',
        sourceLabel: 'Deezer',
        id: String(item.id),
        title: text(item.title) || 'Playlist',
        user: publicName(item.user && item.user.name),
        userId: item.user && item.user.id ? String(item.user.id) : '',
        cover: image(item),
        tracks: Math.max(0, Number(item.nb_tracks) || 0),
        link: `https://www.deezer.com/playlist/${item.id}`,
      }));
  }

  /** Playlists a source plugin found; the link goes back to its playlist(url). */
  function fromPlugin(items, plugin) {
    const seen = new Set();
    return (Array.isArray(items) ? items : [])
      .map((item) => {
        const id = text(item && item.id, 120);
        const link = String((item && (item.link || item.url)) || '');
        if (!id || !/^https:\/\/[^\s"'<>]{4,2000}$/i.test(link) || seen.has(id)) return null;
        seen.add(id);
        const cover = String(item.cover || item.artwork || '');
        return {
          key: `${plugin.id}:${id}`,
          kind: 'playlist',
          source: 'plugin',
          sourceLabel: text(plugin.label, 40),
          pluginId: String(plugin.id),
          id,
          title: text(item.title) || 'Playlist',
          user: publicName(item.user || item.artist),
          userId: '',
          cover: /^https:\/\/[^\s"'<>]{4,2000}$/i.test(cover) ? cover : '',
          tracks: Math.max(0, Number(item.count) || 0),
          link,
        };
      })
      .filter(Boolean)
      .slice(0, LIMITS.results);
  }

  /** Share of the search words in the title ("lofi" also finds "Lofi-Beats", "Hymnen" also "Hymne"). */
  function coverage(title, wanted) {
    if (!wanted.length) return 0;
    const have = words(title);
    const joined = have.join('');
    const fits = (word) =>
      have.includes(word) || (word.length > 3 && joined.includes(word)) || (word.length > 6 && joined.includes(word.slice(0, -1)));
    return wanted.filter(fits).length / wanted.length;
  }

  const copyKey = (item) => `${words(item.title).join(' ')}|${item.tracks}`;

  function rank(list, term) {
    const wanted = Array.from(new Set(words(term)));
    const need = wanted.length <= 2 ? 1 : 0.6;
    const seen = new Set();
    const users = new Map();
    return (Array.isArray(list) ? list : [])
      .map((item, order) => ({ item, order, fit: coverage(item.title, wanted) }))
      .filter(({ item, fit }) => fit >= need && item.tracks >= LIMITS.minTracks)
      // Deezer's own order is by relevance; very short lists go behind it.
      .sort((a, b) => b.fit - a.fit || Number(a.item.tracks < 15) - Number(b.item.tracks < 15) || a.order - b.order)
      .filter(({ item }) => {
        const copy = copyKey(item);
        const count = users.get(item.userId) || 0;
        if (seen.has(copy) || (item.userId && count >= LIMITS.perUser)) return false;
        seen.add(copy);
        users.set(item.userId, count + 1);
        return true;
      })
      .slice(0, LIMITS.results)
      .map(({ item }) => item);
  }

  async function search(term, getJson) {
    const query = cleanTerm(term);
    const out = { query, used: '', playlists: [], error: null };
    const copies = new Set();
    for (const attempt of queries(query)) {
      let json = null;
      try {
        json = await getJson(`${HOST}/search/playlist?q=${encodeURIComponent(attempt)}&limit=${LIMITS.asked}`);
      } catch (error) {
        if (!out.playlists.length) throw error;
        break; // what is there already is better than nothing
      }
      if (json && json.error) {
        if (!out.playlists.length) out.error = text(json.error.message, 160) || 'Deezer';
        break;
      }
      rank(fromDeezer(json), attempt).forEach((item) => {
        const copy = copyKey(item);
        if (copies.has(copy) || copies.has(item.key) || out.playlists.length >= LIMITS.results) return;
        copies.add(copy).add(item.key);
        out.playlists.push(item);
        out.used = out.used || attempt;
      });
      if (out.playlists.length >= LIMITS.enough) break;
    }
    return out;
  }

  /** Meta data and titles; `normalize` is the bridge's Deezer track mapper. */
  async function load(input, getJson, normalize) {
    const id = String(input == null ? '' : input);
    const empty = { title: '', tracks: [], total: 0, error: null };
    if (!/^\d{1,20}$/.test(id)) return Object.assign(empty, { error: 'not-found' });
    const json = await getJson(`${HOST}/playlist/${id}`);
    if (!json || json.error || !json.id || json.public === false) return Object.assign(empty, { error: 'not-found' });
    let raw = json.tracks && Array.isArray(json.tracks.data) ? json.tracks.data : [];
    const total = Math.max(raw.length, Number(json.nb_tracks) || 0);
    while (raw.length < Math.min(total, LIMITS.tracks)) {
      let page = null;
      try {
        page = await getJson(`${HOST}/playlist/${id}/tracks?index=${raw.length}&limit=${LIMITS.page}`);
      } catch {
        break; // what is there already is better than nothing
      }
      const rows = page && Array.isArray(page.data) ? page.data : [];
      if (!rows.length) break;
      raw = raw.concat(rows);
    }
    const known = new Set();
    const tracks = normalize({ data: raw.slice(0, LIMITS.tracks) }).filter((track) => {
      if (!track || known.has(track.id)) return false;
      known.add(track.id);
      return true;
    });
    return {
      id,
      title: text(json.title) || 'Playlist',
      user: publicName(json.creator && json.creator.name),
      cover: image(json),
      link: `https://www.deezer.com/playlist/${id}`,
      total,
      tracks,
      error: tracks.length ? null : 'empty',
    };
  }

  const api = { LIMITS, publicName, queries, fromDeezer, fromPlugin, rank, search, load };
  if (typeof window !== 'undefined') window.CMPlaylists = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
