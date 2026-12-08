'use strict';

/**
 * Albums & soundtracks in the search.
 *
 * A plugin search for a game soundtrack often finds the whole OST as one
 * video that runs for hours. The public catalogues (Apple's iTunes Search API
 * and Deezer's API – the same ones the title search uses) know the album with
 * its track list, so the search shows album cards and the album opens as a
 * list of single titles.
 *
 *   - isSoundtrackQuery(term): "OST", "Soundtrack", "Original Score",
 *     "Game Music" … – then albums come before the single titles,
 *   - searchTerms(term): the term, plus the term without those words
 *     ("Zelda Breath of the Wild OST" → "Zelda Breath of the Wild"),
 *   - fromApple/fromDeezer: one album shape for both catalogues,
 *   - merge(apple, deezer, term): interleave, drop duplicates, drop albums
 *     that share too few words with the term (a number in the term must
 *     match: "Mario Party 8" is not "Mario Party 2"), rank (original
 *     soundtracks first for soundtrack searches, covers/remixes/singles
 *     lower) and mark covers as `derivative`,
 *   - search(term, getJson) / loadAlbum(ref, getJson, normalizers): the whole
 *     request plan for main.js, mobile/src/native.js and web/bridge.js –
 *     every bridge passes its own getJson (fixed hosts itunes.apple.com and
 *     api.deezer.com only),
 *   - isLongVideo(entry) / albumQueryFor(entry) / bestMatch(albums, term):
 *     a plugin hit longer than ~20 minutes is probably the whole OST – the
 *     "Titelliste suchen" button looks up its album. bestMatch never opens
 *     a cover/arrangement as if it were the original soundtrack; then the
 *     album list stays visible instead.
 *
 * Pure logic (no DOM): loaded before app.js as window.CMAlbums, required by
 * main.js, tested in test/albums.test.js.
 *
 * Album: { key: 'deezer:123', source, sourceLabel, id: '123', title, artist,
 *          artistId, cover, tracks, year, type, link, soundtrack, score,
 *          coverage }
 */
(function () {
  const LIMITS = Object.freeze({
    results: 12, // album cards in the search
    perSource: 25, // albums asked for per catalogue and term
    tracks: 200, // titles per album
    longVideo: 20 * 60, // seconds – longer plugin hits are "the whole OST"
    term: 120,
  });

  const LABELS = Object.freeze({ apple: 'Apple Music', deezer: 'Deezer' });

  // "OST", "O.S.T.", "Soundtrack", "Original Score", "Game Music", "VGM" …
  const SOUNDTRACK_TERM =
    '(?:o\\.?s\\.?t\\.?|soundtracks?|sound\\s*tracks?|' +
    '(?:original|film|movie|game|video\\s*game|videogame)\\s+(?:score|soundtrack|sound\\s*track|music)|' +
    'game\\s+music|videospielmusik|spielmusik|filmmusik|vgm|bgm)';
  const EDGE_START = '(?:^|[^\\p{L}\\p{N}])';
  const EDGE_END = '(?=$|[^\\p{L}\\p{N}])';
  const SOUNDTRACK_QUERY = new RegExp(`${EDGE_START}${SOUNDTRACK_TERM}${EDGE_END}`, 'iu');
  const SOUNDTRACK_STRIP = new RegExp(`${EDGE_START}${SOUNDTRACK_TERM}${EDGE_END}`, 'giu');
  const FULL_WORDS = /(?:^|[^\p{L}\p{N}])(?:full|complete|entire|whole|komplett|ganzer?)(?=$|[^\p{L}\p{N}])/giu;

  // Album titles that are a soundtrack.
  const SOUNDTRACK_ALBUM =
    /(?:^|[^\p{L}\p{N}])(?:o\.?s\.?t\.?|soundtracks?|sound\s*track|score|original\s+(?:game\s+|video\s*game\s+|motion\s+picture\s+|series\s+|television\s+)?(?:music|soundtrack)|music\s+from|game\s+music|video\s*game\s+music|vgm)(?=$|[^\p{L}\p{N}])/iu;
  const SOUNDTRACK_GENRE = /soundtrack|bandes? originales?|film|game|jeux/i;

  // Covers, remixes and tributes – fine, but not the original soundtrack.
  const DERIVATIVE =
    /(?:^|[^\p{L}\p{N}])(?:covers?|remix(?:es|ed)?|nightcore|lo[\s-]?fi|tribute|karaoke|piano|violin|guitar|flute|cello|harp|ukulele|versions?|arrange(?:d|ments?)|orchestrated|8[\s-]?bit|chiptunes?|trap|medley|reimagined|in\s+the\s+style\s+of)(?=$|[^\p{L}\p{N}])/iu;

  // Cover and arrangement projects that fill the catalogues with
  // re-recordings of game and film music. Apple even tags some of them as
  // genre "Soundtracks", so the genre alone says nothing – these names do.
  const COVER_PROJECTS = Object.freeze([
    'arcade player',
    'the greatest bits',
    '8 bit arcade',
    'chiptune punks',
    'streaming music studios',
    'piano cartel',
    'blue brew music',
    'qumu',
    'video game music box',
    'gamechops',
    'daigoro789',
    'atinpiano',
    'crazygrouptrio',
    '8 bit era',
    'super 8 bit era',
    'lofi lia',
    'palkid',
  ]);

  // Video titles that announce the whole album even without a length.
  const LONG_TITLE =
    /(?:^|[^\p{L}\p{N}])(?:(?:full|complete|entire|whole)\s+(?:o\.?s\.?t\.?|soundtrack|album|score|game\s+music)|all\s+(?:songs|tracks|music|themes)|(?:o\.?s\.?t\.?|soundtrack)\s*[([]\s*full)(?=$|[^\p{L}\p{N}])/iu;

  // Noise in video titles ("[HQ]", "3 Hours", "with timestamps" …).
  const VIDEO_NOISE =
    /(?:^|[^\p{L}\p{N}])(?:full|complete|entire|whole|official|original|extended|hq|hd|4k|1080p|720p|60\s*fps|album|playlist|music|game|video|gameplay|with\s+timestamps|timestamps|all\s+(?:songs|tracks|themes)|\d+\s*(?:hours?|hrs?|h|stunden?|minutes?|mins?))(?=$|[^\p{L}\p{N}])/giu;

  const STOP_WORDS = new Set([
    'the', 'a', 'an', 'of', 'and', 'or', 'to', 'in', 'on', 'from', 'for', 'with',
    'der', 'die', 'das', 'und', 'von', 'vom', 'im', 'mit', 'ein', 'eine',
    'le', 'la', 'les', 'de', 'du', 'des', 'el', 'los', 'y',
    'ost', 'soundtrack', 'soundtracks', 'score', 'music', 'game', 'original',
  ]);

  function text(value, max = 200) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function httpsUrl(value) {
    const url = String(value || '').trim();
    if (!/^https:\/\/[^\s"'<>`]+$/i.test(url) || url.length > 600) return '';
    return url;
  }

  function norm(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  function cleanTerm(term) {
    return text(term, LIMITS.term);
  }

  function isSoundtrackQuery(term) {
    return SOUNDTRACK_QUERY.test(String(term || ''));
  }

  function tidy(value) {
    return String(value || '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—:|~/·,.]+|[\s\-–—:|~/·,.]+$/g, '')
      .trim();
  }

  // The term without the soundtrack words ("Hollow Knight full OST" → "Hollow Knight").
  function stripSoundtrackWords(term) {
    const raw = String(term || '');
    if (!isSoundtrackQuery(raw)) return tidy(raw);
    return tidy(raw.replace(SOUNDTRACK_STRIP, ' ').replace(FULL_WORDS, ' '));
  }

  function searchTerms(term) {
    const clean = cleanTerm(term);
    if (!clean) return [];
    if (!isSoundtrackQuery(clean)) return [clean];
    const core = stripSoundtrackWords(clean);
    return core && norm(core) !== norm(clean) ? [clean, core] : [clean];
  }

  function albumsFirst(term) {
    return isSoundtrackQuery(term);
  }

  // Words of the term that an album must share (title or artist).
  function coreWords(term) {
    const seen = new Set();
    return norm(stripSoundtrackWords(term))
      .split(' ')
      .filter((word) => word && (word.length > 1 || /\d/.test(word)) && !STOP_WORDS.has(word))
      .filter((word) => (seen.has(word) ? false : (seen.add(word), true)));
  }

  function hasWord(hay, word) {
    // Latin words match a word start ("wild" → "wilds"); scripts without
    // spaces (Japanese, Chinese …) match anywhere.
    if (/[a-z0-9]/.test(word)) return ` ${hay} `.includes(` ${word}`);
    return hay.includes(word);
  }

  function coverageOf(album, words) {
    if (!words.length) return 1;
    const hay = norm(`${album.title} ${album.artist}`);
    const hits = words.filter((word) => hasWord(hay, word)).length;
    return hits / words.length;
  }

  // How much of the term sits in the album's *main* title (and artist) – the
  // game name only inside brackets ("The Wild (Music from „Zelda …“)") is a
  // different album, not the score itself.
  function outsideCoverage(album, words) {
    if (!words.length) return 1;
    const main = norm(
      `${String(album.title || '').replace(/[([][^)\]]*[)\]]/g, ' ')} ${album.artist}`
    );
    const hits = words.filter((word) => hasWord(main, word)).length;
    return hits / words.length;
  }

  // How much of the album title is the term (1 = nothing but the term).
  function closenessOf(album, words) {
    if (!words.length) return 0;
    const titleWords = norm(stripSoundtrackWords(String(album.title || '').replace(/[([][^)\]]*[)\]]/g, ' ')))
      .split(' ')
      .filter((word) => word && !STOP_WORDS.has(word));
    if (!titleWords.length) return 0;
    const hits = titleWords.filter((word) => words.some((w) => word === w || word.startsWith(w))).length;
    return hits / titleWords.length;
  }

  function isSoundtrackAlbum(album) {
    if (!album) return false;
    if (SOUNDTRACK_ALBUM.test(String(album.title || ''))) return true;
    return Boolean(album.genre && SOUNDTRACK_GENRE.test(String(album.genre)));
  }

  function isDerivative(value) {
    return DERIVATIVE.test(String(value || ''));
  }

  function isCoverProject(artist) {
    const value = norm(artist);
    if (!value) return false;
    return COVER_PROJECTS.some((name) => value === name || value.startsWith(`${name} `));
  }

  // A cover, an arrangement or one of the catalogue's cover projects – fine
  // to listen to, but never the original soundtrack.
  function albumDerivative(album) {
    if (!album) return false;
    return isDerivative(album.title) || isDerivative(album.artist) || isCoverProject(album.artist);
  }

  // A number in the term is a strong discriminator ("Mario Party 8" is not
  // "Mario Party 2"): an album without it is a different game or film.
  function missingNumbers(album, words) {
    const numbers = (Array.isArray(words) ? words : []).filter((word) => /^\d{1,4}$/.test(word));
    if (!numbers.length) return false;
    const hay = norm(`${album.title} ${album.artist}`);
    return numbers.some((word) => !hasWord(hay, word));
  }

  function albumKey(album) {
    const title = norm(String(album.title || '').replace(/\s+-\s+(single|ep)$/i, ''));
    const artist = norm(album.artist);
    return title ? `${title}|${artist}` : `${album.source}:${album.id}`;
  }

  /* --- One album shape for both catalogues ---------------------------- */

  function appleTitle(name) {
    const title = text(name, 200);
    const match = title.match(/^(.*\S)\s+-\s+(Single|EP)$/i);
    return match ? { title: match[1], type: match[2].toLowerCase() } : { title, type: 'album' };
  }

  function fromApple(json) {
    const results = json && Array.isArray(json.results) ? json.results : [];
    return results
      .filter((item) => item && item.wrapperType === 'collection' && item.collectionId)
      .map((item) => {
        const id = String(item.collectionId);
        const { title, type } = appleTitle(item.collectionName);
        return {
          key: `apple:${id}`,
          source: 'apple',
          sourceLabel: LABELS.apple,
          id,
          title: title || 'Album',
          artist: text(item.artistName, 200),
          artistId: null,
          cover: httpsUrl(String(item.artworkUrl100 || '').replace('100x100bb', '600x600bb')),
          tracks: Math.max(0, Number(item.trackCount) || 0),
          year: text(item.releaseDate, 10).slice(0, 4),
          type,
          genre: text(item.primaryGenreName, 60),
          link: httpsUrl(item.collectionViewUrl),
        };
      })
      .filter((album) => /^\d{1,20}$/.test(album.id));
  }

  const DEEZER_PLACEHOLDER = 'd41d8cd98f00b204e9800998ecf8427e';

  function deezerCoverUrl(album) {
    const url = httpsUrl(album && (album.cover_xl || album.cover_big || album.cover_medium || album.cover));
    return url.includes(DEEZER_PLACEHOLDER) ? '' : url;
  }

  function fromDeezer(json) {
    const data = json && Array.isArray(json.data) ? json.data : [];
    return data
      .filter((item) => item && item.id && (!item.type || item.type === 'album'))
      .map((item) => {
        const id = String(item.id);
        const type = text(item.record_type, 20).toLowerCase();
        return {
          key: `deezer:${id}`,
          source: 'deezer',
          sourceLabel: LABELS.deezer,
          id,
          title: text(item.title, 200) || 'Album',
          artist: text(item.artist && item.artist.name, 200),
          artistId: item.artist && item.artist.id ? String(item.artist.id) : null,
          cover: deezerCoverUrl(item),
          tracks: Math.max(0, Number(item.nb_tracks) || 0),
          year: text(item.release_date, 10).slice(0, 4),
          type: ['album', 'single', 'ep', 'compile'].includes(type) ? type : 'album',
          genre: '',
          link: httpsUrl(item.link),
        };
      })
      .filter((album) => /^\d{1,20}$/.test(album.id));
  }

  /* --- Ranking --------------------------------------------------------- */

  function scoreAlbum(album, term, words, soundtrackQuery) {
    const coverage = coverageOf(album, words);
    let score = coverage * 10 + closenessOf(album, words) * 2;
    const derivative = albumDerivative(album) && !isDerivative(term);
    const soundtrack = isSoundtrackAlbum(album) && !derivative;
    if (soundtrackQuery && soundtrack) score += 4;
    if (soundtrackQuery && soundtrack && /(?:^|[^\p{L}])original(?=$|[^\p{L}])/iu.test(album.title)) score += 1;
    if (derivative) score -= soundtrackQuery ? 6 : 2;
    // A soundtrack search wants a track list, not a single.
    if (album.tracks && album.tracks <= 1) score -= soundtrackQuery ? 4 : 2;
    else if (album.tracks && album.tracks < 4) score -= soundtrackQuery ? 2 : 1;
    return {
      score: Math.round(score * 100) / 100,
      coverage: Math.round(coverage * 100) / 100,
      soundtrack,
      derivative,
    };
  }

  function minCoverage(words, soundtrackQuery = false) {
    if (!words.length) return 1;
    // An OST search with up to three words must hit all of them – otherwise
    // "Mario Party 8" happily shows "Mario Party, The Themes".
    if (soundtrackQuery) return words.length <= 3 ? 1 : 0.6;
    return words.length <= 2 ? 1 : 0.5;
  }

  /**
   * Apple and Deezer albums → one ranked list without duplicates. Albums that
   * share too few words with the term are left out – better no album than a
   * wrong one.
   */
  function merge(apple, deezer, term, limit = LIMITS.results) {
    const first = Array.isArray(apple) ? apple : [];
    const second = Array.isArray(deezer) ? deezer : [];
    const words = coreWords(term);
    const soundtrackQuery = isSoundtrackQuery(term);
    const min = minCoverage(words, soundtrackQuery);
    const seen = new Set();
    const pool = [];
    const max = Math.max(first.length, second.length);
    for (let index = 0; index < max; index += 1) {
      for (const album of [first[index], second[index]]) {
        if (!album || !album.id) continue;
        const key = albumKey(album);
        if (seen.has(key)) continue;
        seen.add(key);
        pool.push(album);
      }
    }
    return pool
      .map((album, order) => Object.assign({}, album, scoreAlbum(album, term, words, soundtrackQuery), { order }))
      .filter((album) => album.coverage >= min && !missingNumbers(album, words))
      .sort((a, b) => b.score - a.score || a.order - b.order)
      .slice(0, Math.max(0, Number(limit) || LIMITS.results))
      .map((album) => {
        const out = Object.assign({}, album);
        delete out.order;
        return out;
      });
  }

  /* --- Requests (every bridge passes its own getJson) ------------------ */

  const urls = {
    appleSearch: (term) =>
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=album&limit=${LIMITS.perSource}&country=DE`,
    deezerSearch: (term) =>
      `https://api.deezer.com/search/album?q=${encodeURIComponent(term)}&limit=${LIMITS.perSource}`,
    appleAlbum: (id) => `https://itunes.apple.com/lookup?id=${id}&entity=song&country=DE&limit=${LIMITS.tracks}`,
    deezerAlbum: (id) => `https://api.deezer.com/album/${id}`,
    deezerAlbumTracks: (id) => `https://api.deezer.com/album/${id}/tracks?limit=${LIMITS.tracks}`,
  };

  function emptyResult(query = '') {
    return { query, albums: [], errors: [], sources: { apple: 0, deezer: 0 } };
  }

  function errorText(error) {
    return text((error && error.message) || error || 'nicht erreichbar', 200) || 'nicht erreichbar';
  }

  async function search(term, getJson) {
    const clean = cleanTerm(term);
    if (!clean || typeof getJson !== 'function') return emptyResult('');
    const terms = searchTerms(clean);
    const jobs = [];
    terms.forEach((query) => {
      jobs.push({ source: 'apple', run: () => getJson(urls.appleSearch(query)) });
      jobs.push({ source: 'deezer', run: () => getJson(urls.deezerSearch(query)) });
    });
    const settled = await Promise.allSettled(jobs.map((job) => Promise.resolve().then(job.run)));
    const lists = { apple: [], deezer: [] };
    const failed = { apple: [], deezer: [] };
    settled.forEach((result, index) => {
      const { source } = jobs[index];
      if (result.status === 'fulfilled') {
        const albums = source === 'apple' ? fromApple(result.value) : fromDeezer(result.value);
        lists[source].push(...albums);
      } else {
        failed[source].push(result.reason);
      }
    });
    const errors = ['apple', 'deezer']
      .filter((source) => failed[source].length === terms.length)
      .map((source) => ({ source: LABELS[source], message: errorText(failed[source][0]) }));
    return {
      query: clean,
      albums: merge(lists.apple, lists.deezer, clean),
      errors,
      sources: { apple: lists.apple.length, deezer: lists.deezer.length },
    };
  }

  // 'deezer:123', 'apple:123', 123 (Deezer, as the artist page sends it) or { source, id }.
  function parseAlbumRef(input) {
    let source = 'deezer';
    let id = '';
    if (typeof input === 'number') id = String(Math.trunc(input));
    else if (typeof input === 'string') {
      const match = input.trim().match(/^(?:(deezer|apple):)?(\d{1,20})$/i);
      if (!match) return null;
      source = (match[1] || 'deezer').toLowerCase();
      id = match[2];
    } else if (input && typeof input === 'object') {
      source = String(input.source || 'deezer').toLowerCase();
      id = String(input.id == null ? '' : input.id).trim();
    } else return null;
    if (!['deezer', 'apple'].includes(source) || !/^\d{1,20}$/.test(id) || /^0+$/.test(id)) return null;
    return { source, id };
  }

  // Apple's lookup: the album first, then its songs – by disc and track number.
  function orderAppleTracks(results) {
    return (Array.isArray(results) ? results : [])
      .filter((item) => item && item.wrapperType === 'track' && item.kind === 'song')
      .map((item, order) => ({ item, order }))
      .sort(
        (a, b) =>
          (Number(a.item.discNumber) || 1) - (Number(b.item.discNumber) || 1) ||
          (Number(a.item.trackNumber) || 0) - (Number(b.item.trackNumber) || 0) ||
          a.order - b.order
      )
      .map((row) => row.item);
  }

  /**
   * An album with its titles. `normalizers.deezer`/`normalizers.apple` are the
   * bridge's own track normalisers (the ones the title search uses), so album
   * titles become the same entries as any other catalogue hit.
   */
  async function loadAlbum(input, getJson, normalizers = {}) {
    const ref = parseAlbumRef(input);
    const base = { title: '', artist: '', tracks: [], error: null };
    if (!ref) return Object.assign(base, { error: 'Kein Album.' });
    if (typeof getJson !== 'function') return Object.assign(base, { error: 'Kein Album.' });

    if (ref.source === 'apple') {
      const json = await getJson(urls.appleAlbum(ref.id));
      const results = json && Array.isArray(json.results) ? json.results : [];
      const collection = results.find((item) => item && item.wrapperType === 'collection');
      if (!collection) return Object.assign(base, { error: 'not-found' });
      const { title, type } = appleTitle(collection.collectionName);
      const songs = orderAppleTracks(results).slice(0, LIMITS.tracks);
      const tracks = typeof normalizers.apple === 'function' ? normalizers.apple({ results: songs }) : [];
      return {
        source: 'apple',
        id: ref.id,
        title,
        artist: text(collection.artistName, 200),
        artistId: null,
        cover: httpsUrl(String(collection.artworkUrl100 || '').replace('100x100bb', '600x600bb')),
        year: text(collection.releaseDate, 10).slice(0, 4),
        type,
        total: Math.max(tracks.length, Number(collection.trackCount) || 0),
        link: httpsUrl(collection.collectionViewUrl),
        tracks,
        error: tracks.length ? null : 'empty',
      };
    }

    const album = await getJson(urls.deezerAlbum(ref.id));
    if (!album || album.error || !album.id) return Object.assign(base, { error: 'not-found' });
    let raw = album.tracks && Array.isArray(album.tracks.data) ? album.tracks.data : [];
    const total = Math.max(raw.length, Number(album.nb_tracks) || 0);
    // The album object only carries the first 25 titles.
    if (total > raw.length) {
      try {
        const list = await getJson(urls.deezerAlbumTracks(ref.id));
        if (list && Array.isArray(list.data) && list.data.length > raw.length) raw = list.data;
      } catch {
        /* keep the first titles */
      }
    }
    const cover = {
      id: album.id,
      title: album.title,
      cover: album.cover,
      cover_small: album.cover_small,
      cover_medium: album.cover_medium,
      cover_big: album.cover_big,
      cover_xl: album.cover_xl,
      md5_image: album.md5_image,
    };
    const withCover = raw.slice(0, LIMITS.tracks).map((track) => Object.assign({}, track, { album: cover }));
    const tracks = typeof normalizers.deezer === 'function' ? normalizers.deezer({ data: withCover }) : [];
    return {
      source: 'deezer',
      id: ref.id,
      title: text(album.title, 200),
      artist: text(album.artist && album.artist.name, 200),
      artistId: album.artist && album.artist.id ? String(album.artist.id) : null,
      cover: deezerCoverUrl(album),
      year: text(album.release_date, 10).slice(0, 4),
      type: text(album.record_type, 20).toLowerCase() || 'album',
      total,
      link: httpsUrl(album.link),
      tracks,
      error: tracks.length ? null : 'empty',
    };
  }

  /* --- Long plugin hits ("the whole OST in one video") ----------------- */

  function isLongVideo(entry, min = LIMITS.longVideo) {
    if (!entry || ['radio', 'local', 'stream'].includes(entry.kind)) return false;
    const duration = Number(entry.duration) || 0;
    if (duration >= min) return true;
    return !duration && LONG_TITLE.test(String(entry.title || ''));
  }

  // "Hollow Knight - Full OST [HQ] | 2 Hours" → "Hollow Knight Soundtrack".
  function albumQueryFor(entry) {
    const title = String((entry && entry.title) || '');
    if (!title.trim()) return '';
    const parts = title
      .replace(/[([【「〔][^)\]】」〕]*[)\]】」〕]/g, ' ')
      .split(/\s+[|｜]\s+|\s+[-–—~]\s+|\s*\/\/\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    // Prefer the part that names the game, not "Full OST" or "3 Hours".
    const named = parts
      .map((part) => tidy(stripSoundtrackWords(part).replace(VIDEO_NOISE, ' ')))
      .filter((part) => /[\p{L}\p{N}]{2,}/u.test(part));
    const core = text(named.slice(0, 2).join(' '), 90);
    return core ? `${core} Soundtrack` : '';
  }

  // The album to open straight away for "Titelliste suchen" – or none.
  // An OST search must not auto-open a cover/arrangement album as if it
  // were the original: then the list stays visible and the user decides.
  function bestMatch(albums, term) {
    const words = coreWords(term);
    const soundtrackQuery = isSoundtrackQuery(term);
    const min = soundtrackQuery ? 1 : words.length <= 2 ? 1 : 0.6;
    return (
      (Array.isArray(albums) ? albums : []).find((album) => {
        if (!album || !album.id) return false;
        const coverage = typeof album.coverage === 'number' ? album.coverage : coverageOf(album, words);
        if (coverage < min) return false;
        if (missingNumbers(album, words)) return false;
        if (album.tracks && album.tracks < 2) return false;
        if (soundtrackQuery && (album.derivative === true || albumDerivative(album))) return false;
        // "Mario Party OST" must not open an indie album that happens to be
        // called "Mario Party" – the album itself has to look like a score.
        if (soundtrackQuery && !isSoundtrackAlbum(album)) return false;
        if (soundtrackQuery && outsideCoverage(album, words) < min) return false;
        return true;
      }) || null
    );
  }

  function totalSeconds(entries) {
    return (Array.isArray(entries) ? entries : []).reduce((sum, entry) => sum + (Number(entry && entry.duration) || 0), 0);
  }

  function playlistName(album) {
    const name = [album && album.title, album && album.artist].map((part) => text(part, 80)).filter(Boolean).join(' – ');
    return (name || 'Album').slice(0, 80);
  }

  const api = {
    LIMITS,
    LABELS,
    urls,
    norm,
    cleanTerm,
    isSoundtrackQuery,
    stripSoundtrackWords,
    searchTerms,
    albumsFirst,
    coreWords,
    isSoundtrackAlbum,
    isDerivative,
    isCoverProject,
    albumDerivative,
    missingNumbers,
    albumKey,
    fromApple,
    fromDeezer,
    merge,
    emptyResult,
    search,
    parseAlbumRef,
    orderAppleTracks,
    loadAlbum,
    isLongVideo,
    albumQueryFor,
    bestMatch,
    totalSeconds,
    playlistName,
  };

  if (typeof window !== 'undefined') window.CMAlbums = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
