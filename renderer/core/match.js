'use strict';

/**
 * Full titles for catalogue previews (Apple Music / Deezer).
 *
 * A source plugin with `match` finds the full upload of a 30-second preview.
 * When that fails the app used to play the preview at once – and kept failing
 * for the same title, because
 *   - a remembered match whose upload has gone (removed, blocked) was resolved
 *     again and again, and the plugin was never told to skip it,
 *   - the plugin's own match only tries its best candidate: when that one does
 *     not resolve, nothing else is tried,
 *   - uploads the silence guard rejected were excluded forever.
 *
 * This module holds the pure rules (no DOM, no network, no storage):
 *   queries()  search variants after the plugin's own match: original, loose
 *              title + main artist, loose title + album
 *   score()    how well a search result fits (title words, artist, length
 *              with tolerance, unwanted versions)
 *   rank()     acceptable results, best first, without excluded/tried refs
 *              (title words alone are not enough: artist or length must fit)
 *   mentionedRefs() results an error message names (already tried)
 *   decide()   the next step of one attempt: known → match → search/loose → preview
 *   outcome()  why an attempt ended without a full title (notfound/error/timeout)
 *   memory     remembered failures with an expiry: unusable refs
 *              (silent 14 days, failed 2 days) and titles without a full
 *              version (12 h → 2 days → 7 days, errors 15 min)
 *   notice()   toast or quiet (once per title, at most every 10 minutes)
 *   problemText()/hostsOnly() short diagnostic lines, URLs reduced to hosts
 *
 * Loaded before app.js as window.CMMatch (after core/similar.js, whose title
 * and artist helpers it uses). Tested in test/match.test.js.
 */
(function () {
  const root = typeof window !== 'undefined' ? window : {};
  const S =
    root.CMSimilar ||
    (typeof require === 'function' ? require('./similar.js') : null);

  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  const LIMITS = Object.freeze({
    queries: 3, // search variants after the plugin's own match
    perQuery: 10, // results read from one search
    resolves: 3, // candidates the app resolves itself per attempt
    budgetMs: 30000, // the whole second attempt; then the preview plays
    minScore: 55, // a search result below this is not the title
    refs: 300, // remembered unusable refs
    exclude: 100, // refs handed to the plugin
    misses: 500, // remembered titles without a full version
    noticeGapMs: 10 * MINUTE, // at most one "no full title" toast in this time
  });

  const TTL = Object.freeze({
    silent: 14 * DAY, // the upload played only silence
    failed: 2 * DAY, // the upload did not resolve (removed, blocked …)
    notfound: [12 * HOUR, 2 * DAY, 7 * DAY], // 1st, 2nd, 3rd+ miss in a row
    error: 15 * MINUTE, // network/plugin trouble – try again soon
    timeout: 15 * MINUTE,
    keep: 30 * DAY, // expired entries are kept this long to count repeats
  });

  const wordPattern = (word) => ({
    word,
    pattern: new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/ /g, '\\s+')}(?=$|[^\\p{L}\\p{N}])`, 'iu'),
  });

  // Other versions of the title: a penalty, unless the title itself says so.
  const UNWANTED = [
    'live',
    'cover',
    'instrumental',
    'remix',
    'reverb',
    'piano version',
    'acoustic',
    'extended',
    'mashup',
  ].map(wordPattern);

  // Never the title (unless the title itself says so).
  const NEVER = [
    'karaoke',
    'sped up',
    'slowed',
    'nightcore',
    '8d',
    'reaction',
    'tutorial',
    'lesson',
    'bass boosted',
    '1 hour',
    '10 hours',
    'tribute',
    'in the style of',
    'made famous',
    'music box',
    'lullaby',
  ].map(wordPattern);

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

  function primaryArtist(artist) {
    return S ? S.primaryArtist(artist) : text(artist);
  }

  function phrase(value) {
    return words(value).join(' ');
  }

  /* ------------------------------------------------------------ *
   * Search variants
   * ------------------------------------------------------------ */

  // Album names that say nothing about the title.
  const PLAIN_ALBUM = /^(single|ep|greatest hits|best of|the best of|hits|deluxe( edition)?|remastered)$/i;

  /**
   * Search queries for the second attempt, most specific first, without
   * repeats. The plugin's own match already used "artist - title"; its other
   * results are still worth a look (its best one may not resolve).
   */
  function queries(track) {
    const title = text(track && track.title);
    const artist = text(track && track.artist);
    const album = text(track && track.album);
    if (!title) return [];
    const loose = looseTitle(title);
    const main = primaryArtist(artist);
    const list = [];
    const add = (value) => {
      const query = text(value).replace(/\s+/g, ' ').slice(0, 120);
      if (!query) return;
      const key = phrase(query) || query.toLowerCase();
      if (!list.some((item) => (phrase(item) || item.toLowerCase()) === key)) list.push(query);
    };
    add(artist ? `${artist} ${title}` : title);
    if (main) add(`${main} ${loose}`);
    const albumKey = phrase(looseTitle(album));
    if (album && albumKey && albumKey !== phrase(loose) && !PLAIN_ALBUM.test(album.trim())) {
      add(`${loose} ${looseTitle(album)}`);
    }
    if (!main) add(loose);
    return list.slice(0, LIMITS.queries);
  }

  /** The track the plugin's match gets on the second try (no search capability). */
  function looseTrack(track) {
    const title = text(track && track.title);
    const artist = text(track && track.artist);
    const loose = looseTitle(title);
    const main = primaryArtist(artist);
    if (phrase(loose) === phrase(title) && phrase(main) === phrase(artist)) return null;
    return Object.assign({}, track, { title: loose, artist: main });
  }

  /* ------------------------------------------------------------ *
   * Scoring
   * ------------------------------------------------------------ */

  /** Points for the length difference – music videos often run longer. */
  function durationPoints(wanted, got) {
    const a = num(wanted);
    const b = num(got);
    if (a <= 0 || b <= 0) return 0;
    const diff = Math.abs(a - b);
    if (diff <= Math.max(3, a * 0.02)) return 30;
    if (diff <= Math.max(10, a * 0.05)) return 22;
    if (diff <= Math.max(25, a * 0.1)) return 12;
    if (diff <= 60) return 0;
    if (diff <= 120) return -15;
    return -35;
  }

  function hitsOf(list, candidateText, wantedText) {
    return list.filter(({ pattern }) => pattern.test(candidateText) && !pattern.test(wantedText)).map(({ word }) => word);
  }

  /**
   * How well a search result fits the wanted title. Returns
   * { score, title, artist, duration, unwanted, reject } – `reject` names
   * why it can never be the title (then score is -Infinity).
   */
  function score(candidate, wanted) {
    const cand = candidate || {};
    const want = wanted || {};
    const out = { score: -Infinity, title: 0, artist: 0, duration: 0, unwanted: [], reject: '' };
    const candTitle = text(cand.title);
    const candArtist = text(cand.artist);
    const haystack = new Set(words(`${candTitle} ${candArtist}`));

    const loose = looseTitle(want.title);
    let wantWords = Array.from(new Set(words(loose)));
    if (!wantWords.length) wantWords = Array.from(new Set(words(want.title)));
    if (!wantWords.length) {
      out.reject = 'no-title';
      return out;
    }
    const hits = wantWords.filter((word) => haystack.has(word)).length;
    const cover = hits / wantWords.length;
    if (cover < 0.5) {
      out.reject = 'title';
      return out;
    }
    out.title = Math.round(45 * cover * 10) / 10;

    const length = num(cand.duration);
    if (length > 20 * 60 && !(num(want.duration) > 15 * 60)) {
      out.reject = 'long';
      return out;
    }
    const wantedText = `${text(want.title)} ${text(want.album)}`;
    const never = hitsOf(NEVER, `${candTitle} ${candArtist}`, wantedText);
    if (never.length) {
      out.unwanted = never;
      out.reject = 'version';
      return out;
    }

    const wantedArtist = text(want.artist);
    if (wantedArtist) {
      const match = S ? S.artistMatch(wantedArtist, candArtist) : null;
      if (match === 'exact') out.artist = 25;
      else if (match === 'part') out.artist = 18;
      else {
        const mainWords = words(primaryArtist(wantedArtist));
        if (mainWords.length && mainWords.every((word) => haystack.has(word))) out.artist = 15;
      }
    }

    out.duration = durationPoints(want.duration, length);
    out.unwanted = hitsOf(UNWANTED, `${candTitle} ${candArtist}`, wantedText);
    // "(Queen Cover)" names the artist in the title, but it is someone else's
    // version: the artist only counts when it is credited.
    if (out.unwanted.length && out.artist === 15) out.artist = 0;
    const penalty = Math.min(2, out.unwanted.length) * 30;
    out.score = Math.round((out.title + out.artist + out.duration - penalty) * 10) / 10;
    // The title words alone are not enough (a school concert of "Eine kleine
    // Nachtmusik"): the artist or a close length has to back it up.
    if (!out.artist && out.duration < 22) out.reject = 'weak';
    return out;
  }

  /**
   * Refs of search results that an error message names ("abc123: not
   * available") – the plugin's own match tried them already, so they are not
   * resolved again. Only ids of six characters or more, as whole words.
   */
  function mentionedRefs(message, candidates) {
    const said = text(message);
    if (!said) return [];
    const out = [];
    (Array.isArray(candidates) ? candidates : []).forEach((candidate) => {
      const id = text(candidate && candidate.id);
      if (id.length < 6 || out.includes(id)) return;
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^A-Za-z0-9_-])${escaped}(?=$|[^A-Za-z0-9_-])`).test(said)) out.push(id);
    });
    return out;
  }

  /**
   * Acceptable search results, best first. `exclude` and `tried` are refs
   * (array or Set) that must not be used again.
   */
  function rank(candidates, wanted, options = {}) {
    const blocked = new Set([].concat(Array.from(options.exclude || []), Array.from(options.tried || [])));
    const min = options.minScore == null ? LIMITS.minScore : Number(options.minScore);
    const seen = new Set();
    return (Array.isArray(candidates) ? candidates : [])
      .filter((candidate) => candidate && text(candidate.id))
      .filter((candidate) => {
        const id = text(candidate.id);
        if (blocked.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((candidate) => ({ candidate, fit: score(candidate, wanted) }))
      .filter((row) => !row.fit.reject && row.fit.score >= min)
      .sort((a, b) => b.fit.score - a.fit.score);
  }

  /** Best score among results (for the diagnosis), or null. */
  function bestScore(candidates, wanted) {
    let best = null;
    (Array.isArray(candidates) ? candidates : []).forEach((candidate) => {
      const fit = score(candidate, wanted);
      if (Number.isFinite(fit.score) && (best === null || fit.score > best)) best = fit.score;
    });
    return best;
  }

  /* ------------------------------------------------------------ *
   * One attempt: which step comes next
   * ------------------------------------------------------------ */

  /**
   * attempt = {
   *   now, budgetMs?, force,
   *   started,              // when the second attempt began (after 'match')
   *   miss,                 // remembered miss for this title (or null)
   *   known, knownBad,      // remembered ref, and whether it is unusable now
   *   canResolve, canMatch, canSearch,
   *   done: ['known', 'match', 'q0', 'loose', …],
   *   queries: [...],       // from queries()
   *   resolves,             // candidates already resolved by the app
   *   timedOut,             // the plugin's match hit its time limit
   *   loose,                // looseTrack() differs from the original
   * }
   * → { step: 'known' | 'match' | 'search' | 'loose' | 'preview', index?, query?, why? }
   */
  function decide(attempt) {
    const a = attempt || {};
    const done = new Set(Array.isArray(a.done) ? a.done : []);
    const now = num(a.now) || Date.now();

    if (!a.force && missActive(a.miss, now) && a.miss.reason === 'notfound') {
      return { step: 'preview', why: 'known-miss' };
    }
    const budget = num(a.budgetMs) || LIMITS.budgetMs;
    // The budget only limits the second attempt – the first answer of the
    // plugin's own match may take its time.
    if (done.has('match') && num(a.started) && now - num(a.started) >= budget) {
      return { step: 'preview', why: 'timeout' };
    }
    // The plugin's match ran into its time limit: a second try would only
    // keep the player waiting longer.
    if (done.has('match') && a.timedOut) return { step: 'preview', why: 'timeout' };
    if (a.known && !a.knownBad && a.canResolve && !done.has('known')) return { step: 'known' };
    if (a.canMatch && !done.has('match')) return { step: 'match' };

    const list = Array.isArray(a.queries) ? a.queries : [];
    if (a.canSearch && a.canResolve && num(a.resolves) < LIMITS.resolves) {
      for (let index = 0; index < list.length && index < LIMITS.queries; index += 1) {
        if (!done.has(`q${index}`)) return { step: 'search', index, query: list[index] };
      }
    }
    if (!a.canSearch && a.canMatch && a.loose && !done.has('loose')) return { step: 'loose' };
    return { step: 'preview', why: 'exhausted' };
  }

  /**
   * Why an attempt ended without a full title. `log` lists the steps:
   * { step, ok, error, timeout, found (acceptable results), results }.
   *  - timeout: the budget ran out or a step timed out
   *  - error:   something was found but did not resolve, or searching failed
   *  - notfound: nothing acceptable anywhere
   */
  function outcome(log, why) {
    const rows = Array.isArray(log) ? log : [];
    if (why === 'timeout' || rows.some((row) => row && row.timeout)) return 'timeout';
    const found = rows.some((row) => row && num(row.found) > 0);
    const searchFailed = rows.some((row) => row && row.step === 'search' && row.error && !num(row.results));
    if (found || searchFailed) return 'error';
    return 'notfound';
  }

  /* ------------------------------------------------------------ *
   * Remembered failures (with expiry)
   * ------------------------------------------------------------ */

  function emptyMemory() {
    return { refs: {}, misses: {} };
  }

  function refTtl(entry) {
    return entry && entry.why === 'silent' ? TTL.silent : TTL.failed;
  }

  function missTtl(entry) {
    if (!entry) return 0;
    if (entry.reason === 'notfound') {
      const count = Math.max(1, Math.floor(num(entry.count)) || 1);
      return TTL.notfound[Math.min(count, TTL.notfound.length) - 1];
    }
    return entry.reason === 'timeout' ? TTL.timeout : TTL.error;
  }

  function missActive(entry, now) {
    if (!entry || !num(entry.at)) return false;
    const at = num(entry.at);
    const time = num(now) || Date.now();
    return at <= time + MINUTE && time - at < missTtl(entry);
  }

  function refActive(entry, now) {
    if (!entry || !num(entry.at)) return false;
    const time = num(now) || Date.now();
    return time - num(entry.at) < refTtl(entry);
  }

  /**
   * Cleans a stored memory, imports the old silent list (plain refIds without
   * time – they get `now`, so they run out 14 days after the update) and
   * drops what expired more than TTL.keep ago.
   */
  function normalizeMemory(raw, legacySilent, now) {
    const time = num(now) || Date.now();
    const out = emptyMemory();
    const source = raw && typeof raw === 'object' ? raw : {};
    const refs = source.refs && typeof source.refs === 'object' ? source.refs : {};
    Object.keys(refs).forEach((ref) => {
      const entry = refs[ref];
      const id = text(ref).slice(0, 200);
      if (!id || !entry || typeof entry !== 'object') return;
      const at = num(entry.at);
      if (!at || at > time + DAY) return;
      out.refs[id] = { at, why: entry.why === 'silent' ? 'silent' : 'failed' };
    });
    (Array.isArray(legacySilent) ? legacySilent : []).forEach((ref) => {
      const id = typeof ref === "string" ? ref.trim().slice(0, 200) : "";
      if (id && !out.refs[id]) out.refs[id] = { at: time, why: 'silent' };
    });
    const misses = source.misses && typeof source.misses === 'object' ? source.misses : {};
    Object.keys(misses).forEach((key) => {
      const entry = misses[key];
      const id = text(key).slice(0, 400);
      if (!id || !entry || typeof entry !== 'object') return;
      const at = num(entry.at);
      if (!at || at > time + DAY) return;
      const reason = ['notfound', 'error', 'timeout'].includes(entry.reason) ? entry.reason : 'error';
      out.misses[id] = { at, count: Math.max(1, Math.min(99, Math.floor(num(entry.count)) || 1)), reason };
    });
    return prune(out, time);
  }

  function prune(memory, now) {
    const time = num(now) || Date.now();
    const mem = memory && typeof memory === 'object' ? memory : emptyMemory();
    const refs = Object.keys(mem.refs || {})
      .filter((ref) => time - num(mem.refs[ref].at) < refTtl(mem.refs[ref]))
      .sort((a, b) => num(mem.refs[a].at) - num(mem.refs[b].at))
      .slice(-LIMITS.refs);
    const misses = Object.keys(mem.misses || {})
      .filter((key) => time - num(mem.misses[key].at) < missTtl(mem.misses[key]) + TTL.keep)
      .sort((a, b) => num(mem.misses[a].at) - num(mem.misses[b].at))
      .slice(-LIMITS.misses);
    const out = emptyMemory();
    refs.forEach((ref) => {
      out.refs[ref] = Object.assign({}, mem.refs[ref]);
    });
    misses.forEach((key) => {
      out.misses[key] = Object.assign({}, mem.misses[key]);
    });
    return out;
  }

  /** Marks a ref unusable ('silent' or 'failed'); returns a new memory. */
  function markRef(memory, ref, why, now) {
    const id = text(ref).slice(0, 200);
    const mem = prune(memory, now);
    if (!id) return mem;
    const old = mem.refs[id];
    // "silent" is the stronger verdict and stays when a resolve fails later.
    const kind = why === 'silent' || (old && old.why === 'silent' && refActive(old, now)) ? 'silent' : 'failed';
    delete mem.refs[id];
    mem.refs[id] = { at: num(now) || Date.now(), why: kind };
    return prune(mem, now);
  }

  /** Refs the plugin must skip (newest last), at most LIMITS.exclude. */
  function excludeList(memory, now) {
    const mem = memory && memory.refs ? memory : emptyMemory();
    return Object.keys(mem.refs)
      .filter((ref) => refActive(mem.refs[ref], now))
      .sort((a, b) => num(mem.refs[a].at) - num(mem.refs[b].at))
      .slice(-LIMITS.exclude);
  }

  function isBad(memory, ref, now) {
    const id = text(ref);
    return Boolean(id && memory && memory.refs && refActive(memory.refs[id], now));
  }

  /** Records a title without a full version; repeats make it last longer. */
  function recordMiss(memory, key, reason, now) {
    const id = text(key).slice(0, 400);
    const time = num(now) || Date.now();
    const mem = prune(memory, time);
    if (!id) return mem;
    const kind = ['notfound', 'error', 'timeout'].includes(reason) ? reason : 'error';
    const old = mem.misses[id];
    const count = old && old.reason === 'notfound' && kind === 'notfound' ? Math.min(99, num(old.count) + 1) : 1;
    delete mem.misses[id];
    mem.misses[id] = { at: time, count, reason: kind };
    return prune(mem, time);
  }

  function clearMiss(memory, key) {
    const mem = memory && typeof memory === 'object' ? memory : emptyMemory();
    const out = { refs: Object.assign({}, mem.refs), misses: Object.assign({}, mem.misses) };
    delete out.misses[text(key)];
    return out;
  }

  function missFor(memory, key, now) {
    const entry = memory && memory.misses ? memory.misses[text(key)] : null;
    return missActive(entry, now) ? entry : null;
  }

  /** The row shows "30 s" only when a full title was clearly not found. */
  function previewOnly(memory, key, now) {
    const entry = missFor(memory, key, now);
    return Boolean(entry && entry.reason === 'notfound');
  }

  /* ------------------------------------------------------------ *
   * Toast and diagnosis
   * ------------------------------------------------------------ */

  /**
   * 'toast' or 'quiet'. Quiet when the title was already known as preview-only
   * (the row says "30 s", the player says "30-s-Vorschau") or when the last
   * toast was less than LIMITS.noticeGapMs ago.
   */
  function notice(input) {
    const value = input || {};
    if (value.known) return 'quiet';
    const last = num(value.lastAt);
    const now = num(value.now) || Date.now();
    if (last && now - last < LIMITS.noticeGapMs) return 'quiet';
    return 'toast';
  }

  /** URLs in a message are reduced to their host. */
  function hostsOnly(message) {
    return text(message).replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi, (url) => {
      try {
        return new URL(url).host || '[Adresse]';
      } catch {
        return '[Adresse]';
      }
    });
  }

  /** Short line for "Wiedergabe-Probleme": what was tried and why it ended. */
  function problemText(result) {
    const r = result || {};
    const steps = Array.isArray(r.log) ? r.log : [];
    const searches = steps.filter((row) => row && row.step === 'search').length;
    const resolves = steps.filter((row) => row && row.step === 'resolve').length;
    const reason = { notfound: 'nicht gefunden', error: 'Fehler', timeout: 'Zeitlimit', 'known-miss': 'gemerkt' }[
      r.reason
    ] || 'nicht gefunden';
    const parts = [`kein voller Titel (${reason})`];
    if (searches) parts.push(`${searches} Suche${searches === 1 ? '' : 'n'}`);
    if (resolves) parts.push(`${resolves} Treffer geprüft`);
    if (Number.isFinite(r.best)) parts.push(`bester ${Math.round(r.best)}`);
    return parts.join(' · ').slice(0, 90);
  }

  /** First error message of an attempt, hosts only, short. */
  function problemDetail(result) {
    const steps = Array.isArray(result && result.log) ? result.log : [];
    const first = steps.find((row) => row && row.error);
    return first ? hostsOnly(`${first.step}: ${first.error}`).slice(0, 120) : '';
  }

  const api = {
    LIMITS,
    TTL,
    UNWANTED: UNWANTED.map((item) => item.word),
    NEVER: NEVER.map((item) => item.word),
    queries,
    looseTrack,
    durationPoints,
    score,
    rank,
    bestScore,
    mentionedRefs,
    decide,
    outcome,
    emptyMemory,
    normalizeMemory,
    prune,
    markRef,
    excludeList,
    isBad,
    recordMiss,
    clearMiss,
    missFor,
    missActive,
    missTtl,
    previewOnly,
    notice,
    hostsOnly,
    problemText,
    problemDetail,
  };

  if (typeof window !== 'undefined') window.CMMatch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
