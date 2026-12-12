/**
 * Local music → CleanMusic playlist (2.15) – pure rules, no network, no DOM.
 *
 * Local files cannot be shared: a room ("Gemeinsam hören"), a playlist link or
 * a friend only ever see song references (CMShare.refOf), and a file on this
 * PC has none. This module turns local files into catalogue lookups so the app
 * can build a normal playlist from them – the files themselves stay untouched.
 *
 * - `parse(file)`      file name → { title, artist } (track numbers, "_",
 *                      "(Official Video)", site names and bracketed ids
 *                      removed; "Artist - Title" split once)
 * - `prepare(files)`   the tracks to look up (no unnamed recordings, no
 *                      duplicates, at most LIMITS.tracks) + what was skipped
 * - `alternate(track)` the swapped lookup for "Title - Artist" file names
 * - `isGuess(track)`   a match found only by the title (no artist in the
 *                      file name) – the review lists it for a check
 * - `pick(list, track)` best catalogue hit for bridges without a matcher of
 *                      their own (Android): title words, artist, length
 * - `nameFor(files)`   playlist name: the common folder, else the fallback
 *
 * Loaded before app.js as window.CMLocalMatch (after core/similar.js, whose
 * word and artist helpers it uses). Tested in test/localmatch.test.js.
 */
(function () {
  const root = typeof window !== 'undefined' ? window : {};
  const S =
    root.CMSimilar ||
    (typeof require === 'function' ? require('./similar.js') : null);

  const LIMITS = Object.freeze({
    tracks: 1000, // files per conversion (lookups are rate limited)
    titleCover: 0.65, // share of the wanted title words in a hit
    minScore: 45, // fallback matcher: below this a hit is not the title
    nameLength: 160,
  });

  const text = (value) => String(value == null ? '' : value).trim();
  const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

  function fold(value) {
    return text(value)
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase();
  }

  function words(value) {
    return S ? S.words(value) : fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  }

  function looseTitle(title) {
    return S ? S.looseTitle(title) : text(title);
  }

  /* ------------------------------------------------------------ *
   * File names
   * ------------------------------------------------------------ */

  const EXTENSION = /\.(mp3|flac|wav|m4a|aac|ogg|oga|opus|wma|aiff?|alac|mp4|webm)$/i;

  // Bracketed parts that only describe the upload, never the song.
  const NOISE =
    /\b(official|offizielle?s?|video|videoclip|clip officiel|musikvideo|audio|lyrics?|lyric video|songtext|visuali[sz]er|hd|hq|4k|1080p|720p|\d{2,3}\s?kbps|mp3|free download|download|full song|explicit|clean)\b/i;
  // …unless they name a version (those are part of the title).
  const KEEP = /\b(feat|ft|featuring|with|remix|mix|live|edit|version|acoustic|unplugged|remaster(?:ed)?|demo|instrumental|cover)\b/i;
  // Only clear upload labels – "India.Arie - Video" stays a song title.
  const TRAILING_NOISE =
    /\s*[-|–—]\s*(?:official\s+(?:music\s+|lyrics?\s+)?(?:video|audio)|music\s+video|lyrics?\s+video|official\s+lyrics?|lyrics|visuali[sz]er)\s*$/i;
  const SITE = /\b(?:www\.)?[a-z0-9-]{2,}\.(?:com|net|org|cc|io|to|ru|info|me|tv|biz|ws)\b/gi;
  // An 11-character video id in brackets that some download tools append.
  const BRACKET_ID = /\s*\[(?=[A-Za-z0-9_-]{11}\])(?=[^\]]*[0-9_-]|[^\]]*[a-z][A-Z])[A-Za-z0-9_-]{11}\]\s*$/;
  // "01 - ", "1. ", "03_", "02) ", "01 Title" (leading zero), "1-03 Title" (disc-track).
  const TRACK_NUMBER = /^(?:\d{1,3}\s*[-._)]\s+|\d{1,3}[._)]\s*(?=\D)|0\d{1,2}\s+(?=\D)|\d{1,2}-\d{1,3}\s+(?=\D))/;
  const SPLIT = /\s+[-–—~]\s+/;
  // Recordings without a name – nothing to look up.
  const UNNAMED =
    /^(?:(?:track|titel|audio|aud|rec|recording|aufnahme|voice|sprachmemo)[\s_-]*\d+(?:[\s_-]+\d+)*|(?:new recording|neue aufnahme|unbekannt|unknown|untitled|ohne titel)(?:[\s_-]*\d+)*|(?:aud|ptt|vid)-\d{8}-wa\d+)$/i;

  function stripBrackets(value) {
    return value.replace(/\s*[([{]([^()[\]{}]*)[)\]}]/g, (whole, inner) =>
      NOISE.test(inner) && !KEEP.test(inner) ? '' : whole
    );
  }

  function tidy(value) {
    return value
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—~|.,_]+|[\s\-–—~|,_]+$/g, '')
      .trim();
  }

  /** Removes everything around the song from a file name (no split yet). */
  function cleanName(value) {
    let out = text(value).replace(EXTENSION, '');
    out = out.replace(BRACKET_ID, '');
    out = out.replace(/_/g, ' ');
    out = out.replace(SITE, ' ');
    out = stripBrackets(out);
    out = out.replace(/[([{]\s*[)\]}]/g, ' ');
    out = out.replace(TRAILING_NOISE, '');
    out = tidy(out);
    // Track numbers can stack ("01 - 03 Title" after an export): two rounds.
    for (let round = 0; round < 2 && TRACK_NUMBER.test(out); round += 1) {
      const next = tidy(out.replace(TRACK_NUMBER, ''));
      if (!next) break;
      out = next;
    }
    return out.slice(0, LIMITS.nameLength);
  }

  const isNumber = (value) => /^\d{1,3}$/.test(text(value));
  const isUnknown = (value) => /^(?:<unknown>|unknown artist|unbekannter? (?:künstler|interpret|artist)|unbekannt|various artists?|va)$/i.test(text(value));

  /**
   * One local file → { title, artist, split }.
   * Input: a library track ({ name }) or a local entry ({ title, artist });
   * the app derives entries from the file name with one "Artist - Title"
   * split, so both lead back to the same name.
   */
  function parse(file) {
    const source = file || {};
    const artistField = isNumber(source.artist) || isUnknown(source.artist) ? '' : text(source.artist);
    let base = text(source.name);
    if (!base) {
      // Rebuild the file name: a leading track number ("01") lands in the
      // artist field when the app splits "01 - Title" on the first dash.
      const title = text(source.title);
      const head = isNumber(source.artist) ? text(source.artist) : artistField;
      base = head ? `${head} - ${title}` : title;
    }
    const name = cleanName(base);
    let artist = '';
    let title = name;
    let split = false;
    const parts = name.split(SPLIT);
    if (parts.length >= 2) {
      const head = tidy(parts[0]);
      const rest = tidy(parts.slice(1).join(' - '));
      if (head && rest && !isNumber(head) && !isUnknown(head)) {
        artist = head;
        title = rest;
        split = true;
      } else if (rest) {
        title = rest;
      }
    }
    title = tidy(stripBrackets(title).replace(TRAILING_NOISE, ''));
    return { title, artist, split };
  }

  function unnamed(title) {
    const value = text(title);
    if (!value) return true;
    if (!/\p{L}/u.test(value)) return true; // only digits/dates ("20240513_101500")
    return UNNAMED.test(value);
  }

  function keyOf(track) {
    return `${words(track && track.artist).join(' ')}|${words(looseTitle(track && track.title)).join(' ')}`;
  }

  /**
   * The tracks to look up, in library order.
   * files: library tracks or local entries ({ name?, title, artist, url, duration }).
   * → { tracks: [{ title, artist, durationMs, url, index, guess, split }],
   *     skipped: [{ index, reason: 'unnamed' | 'duplicate' }], limited }
   */
  function prepare(files, options = {}) {
    const list = Array.isArray(files) ? files : [];
    const max = Math.max(1, Math.min(LIMITS.tracks, Number(options.max) || LIMITS.tracks));
    const tracks = [];
    const skipped = [];
    const seen = new Set();
    let limited = false;
    list.forEach((file, index) => {
      if (!file) return;
      const parsed = parse(file);
      if (unnamed(parsed.title)) {
        skipped.push({ index, reason: 'unnamed' });
        return;
      }
      const key = keyOf(parsed);
      if (seen.has(key)) {
        skipped.push({ index, reason: 'duplicate' });
        return;
      }
      if (tracks.length >= max) {
        limited = true;
        return;
      }
      seen.add(key);
      tracks.push({
        title: parsed.title,
        artist: parsed.artist,
        durationMs: Math.round(Math.max(0, num(file.duration)) * 1000),
        url: typeof file.url === 'string' ? file.url : '',
        index,
        guess: !parsed.artist,
        split: parsed.split,
      });
    });
    return { tracks, skipped, limited };
  }

  /** "Title - Artist" file names: the second lookup with both parts swapped. */
  function alternate(track) {
    if (!track || !track.split || !text(track.artist) || !text(track.title)) return null;
    return Object.assign({}, track, { title: text(track.artist), artist: text(track.title), split: false });
  }

  /** A hit for a file without an artist is only a guess – the review shows it. */
  function isGuess(track) {
    return !text(track && track.artist);
  }

  /* ------------------------------------------------------------ *
   * Fallback matcher (bridges without a catalogue matcher)
   * ------------------------------------------------------------ */

  const REJECT = /\b(karaoke|tribute|nightcore|in the style of|made famous by|originally performed)\b/i;
  const VERSION = /\b(cover|remix|live|acoustic|instrumental|sped up|slowed|8[- ]?bit|lullaby|piano version)\b/i;

  function versionHits(candidate, wanted) {
    const have = fold(`${candidate.title} ${candidate.artist}`);
    const want = fold(wanted.title);
    return (have.match(new RegExp(VERSION.source, 'gi')) || []).filter((word) => !want.includes(word.toLowerCase())).length;
  }

  /** Points for one catalogue hit, or null when it is not the title. */
  function score(candidate, track) {
    if (!candidate || !text(candidate.title)) return null;
    const wanted = words(looseTitle(track.title));
    if (!wanted.length) return null;
    const have = new Set(words(candidate.title));
    const hits = wanted.filter((word) => have.has(word)).length;
    const cover = hits / wanted.length;
    if (cover < LIMITS.titleCover) return null;
    const back = have.size ? hits / have.size : 0;
    if (REJECT.test(`${candidate.title} ${candidate.artist}`) && !REJECT.test(track.title)) return null;
    let points = cover * 45 + Math.min(1, back) * 10;
    const artist = text(track.artist);
    if (artist) {
      const match = S ? S.artistMatch(artist, candidate.artist) : fold(candidate.artist) === fold(artist) ? 'exact' : null;
      if (match === 'exact') points += 30;
      else if (match === 'part') points += 20;
      else {
        const main = words(S ? S.primaryArtist(artist) : artist);
        const titleWords = new Set(words(`${candidate.title} ${candidate.artist}`));
        if (main.length && main.every((word) => titleWords.has(word))) points += 10;
        else return null; // a named artist has to match
      }
    }
    const want = num(track.durationMs) / 1000;
    const got = num(candidate.duration);
    if (want > 0 && got > 0) {
      const diff = Math.abs(want - got);
      points += diff <= 3 ? 15 : diff <= 10 ? 10 : diff <= 30 ? 3 : diff <= 60 ? 0 : -20;
    }
    points -= Math.min(2, versionHits(candidate, track)) * 25;
    return Math.round(points * 10) / 10;
  }

  /** Best hit of a catalogue search for one track → { candidate, score } or null. */
  function pick(candidates, track, options = {}) {
    const min = options.minScore == null ? LIMITS.minScore : Number(options.minScore);
    let best = null;
    (Array.isArray(candidates) ? candidates : []).forEach((candidate, index) => {
      const points = score(candidate, track || {});
      if (points == null || points < min) return;
      if (!best || points > best.score) best = { candidate, score: points, index };
    });
    return best ? { candidate: best.candidate, score: best.score } : null;
  }

  /** Catalogue query for one track. */
  function queryOf(track) {
    const title = looseTitle(text(track && track.title));
    const artist = text(track && track.artist);
    return `${artist} ${title}`.replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  /* ------------------------------------------------------------ *
   * Playlist name
   * ------------------------------------------------------------ */

  function folderName(dir) {
    const parts = text(dir).split(/[\\/]+/).filter(Boolean);
    const last = parts[parts.length - 1] || '';
    return /^[a-z]:$/i.test(last) ? '' : last;
  }

  /** The common folder of all files ("Discovery"), else the fallback. */
  function nameFor(files, fallback = '') {
    const list = (Array.isArray(files) ? files : []).filter(Boolean);
    const dirs = new Set(list.map((file) => text(file.dir)));
    if (dirs.size === 1) {
      const name = folderName(Array.from(dirs)[0]);
      if (name) return name.slice(0, 80);
    }
    return text(fallback).slice(0, 80);
  }

  const api = {
    LIMITS,
    cleanName,
    parse,
    unnamed,
    keyOf,
    prepare,
    alternate,
    isGuess,
    score,
    pick,
    queryOf,
    folderName,
    nameFor,
  };

  if (typeof window !== 'undefined') window.CMLocalMatch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
