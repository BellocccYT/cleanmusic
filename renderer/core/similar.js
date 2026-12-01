'use strict';

/**
 * Similar titles for playlist imports.
 *
 * When a title from a Spotify link, a CSV/JSON export or a shared playlist is
 * not found as a public preview, the import looks one step further:
 *   1. the catalogue search with a looser title (no "feat.", brackets,
 *      " - Remastered" …) – Apple and Deezer,
 *   2. an active source plugin's search with the same query (optional),
 *   3. the artist's top titles (cached per artist).
 * At most LIMITS.attempts lookups per title, at most LIMITS.concurrency at the
 * same time, at most LIMITS.maxLookups titles per playlist.
 *
 * A replacement is only accepted for the very same artist – a different
 * version of the title ("version"/"same") or another title of that artist
 * ("artist"). Karaoke, tributes, "in the style of" and long mixes are never
 * used. Better no replacement than a wrong one.
 *
 * Pure logic (no DOM, no network): the caller passes the lookups as
 * `sources`. Loaded before app.js as window.CMSimilar, tested in
 * test/similar.test.js.
 *
 * Rows: [{ track: { title, artist, durationMs? }, entry: Entry|null,
 *          similar?: { entry, reason } }]
 */
(function () {
  const LIMITS = Object.freeze({
    concurrency: 3, // lookups running at the same time
    attempts: 3, // lookups per title (catalogue, plugin, artist top titles)
    maxLookups: 150, // titles per playlist that get a lookup at all
    perList: 25, // candidates read from one answer
    longSeconds: 20 * 60, // longer candidates are mixes/compilations
  });

  const REASONS = Object.freeze(['same', 'version', 'artist']);

  // Never a replacement, unless the original title says so itself.
  const REJECT = [
    'karaoke',
    'tribute',
    'made famous',
    'in the style of',
    'originally performed',
    'as made popular',
    'nightcore',
    '8 bit',
    'lullaby',
  ];

  function fold(value) {
    return String(value == null ? '' : value)
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase();
  }

  // Words in any script (titles in Cyrillic, Japanese … keep their letters).
  function words(value) {
    const text = fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return text ? text.split(' ') : [];
  }

  // "Seven (feat. Latto) - Remastered 2011 [Live]" → "Seven".
  function looseTitle(title) {
    const original = String(title == null ? '' : title).trim();
    const loose = original
      .replace(/\s*[([{][^)\]}]*[)\]}]/g, ' ')
      .replace(/\s+[-–—]\s+.*$/, '')
      .replace(/\s+(?:feat\.|ft\.|feat|featuring)\s+.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    return loose || original;
  }

  const NAME_SPLIT = /\s*[,;/]\s*|\s+(?:feat\.?|ft\.?|featuring|vs\.?|x)\s+/i;

  const DUO_SPLIT = /\s*&\s*|\s*\+\s*|\s+(?:and|und)\s+/i;

  // "The Beatles" = "Beatles", "Simon and Garfunkel" = "Simon & Garfunkel".
  function nameKey(value) {
    const list = words(String(value == null ? '' : value).replace(/\s+(?:and|und)\s+/gi, ' & '));
    if (list.length > 1 && list[0] === 'the') list.shift();
    return list.join(' ');
  }

  // The first credited artist as written ("Daft Punk; The Weeknd" → "Daft Punk").
  function primaryArtist(artist) {
    return String(artist == null ? '' : artist).split(NAME_SPLIT)[0].trim().slice(0, 120);
  }

  function artistKey(artist) {
    return nameKey(primaryArtist(artist));
  }

  // All credited names as keys, plus the parts of duos ("Calvin Harris & Dua Lipa").
  function artistNames(artist) {
    const full = [];
    const parts = [];
    String(artist == null ? '' : artist)
      .split(NAME_SPLIT)
      .forEach((name) => {
        const key = nameKey(name);
        if (!key) return;
        full.push(key);
        name.split(DUO_SPLIT).forEach((part) => {
          const partKey = nameKey(part);
          if (partKey && partKey !== key) parts.push(partKey);
        });
      });
    return { full, parts };
  }

  // 'exact' – the wanted artist is credited by name; 'part' – only one half
  // of a duo matches (enough for the same song, never for another title).
  function artistMatch(wanted, candidate) {
    const primary = primaryArtist(wanted);
    const key = nameKey(primary);
    if (!key) return null;
    const names = artistNames(candidate);
    if (names.full.includes(key)) return 'exact';
    if (names.parts.includes(key)) return 'part';
    const half = nameKey(primary.split(DUO_SPLIT)[0]);
    if (half && half !== key && names.full.includes(half)) return 'part';
    return null;
  }

  function overlap(wanted, candidate) {
    if (!wanted.length || !candidate.length) return { cover: 0, back: 0 };
    const have = new Set(candidate);
    const want = new Set(wanted);
    const shared = Array.from(want).filter((word) => have.has(word)).length;
    return { cover: shared / want.size, back: shared / have.size };
  }

  function rejected(candidate, wanted) {
    const own = ` ${words([candidate.title, candidate.album, candidate.artist].join(' ')).join(' ')} `;
    const asked = ` ${words(wanted.title).join(' ')} `;
    return REJECT.some((phrase) => own.includes(` ${phrase} `) && !asked.includes(` ${phrase} `));
  }

  function seconds(track) {
    const ms = Number(track && track.durationMs);
    if (Number.isFinite(ms) && ms > 0) return ms / 1000;
    const s = Number(track && track.duration);
    return Number.isFinite(s) && s > 0 ? s : 0;
  }

  /** How well `candidate` replaces the missing `wanted` title – or null. */
  function classify(candidate, wanted) {
    if (!candidate || !candidate.title || !wanted || !wanted.title) return null;
    const artist = artistMatch(wanted.artist, candidate.artist);
    if (!artist) return null;
    if (rejected(candidate, wanted)) return null;
    const wantedSec = seconds(wanted);
    const candidateSec = seconds(candidate);
    if (candidateSec > LIMITS.longSeconds && !(wantedSec > LIMITS.longSeconds * 0.75)) return null;

    const asked = words(looseTitle(wanted.title));
    const offered = words(looseTitle(candidate.title));
    const { cover, back } = overlap(asked, offered);
    if (asked.length && cover >= 0.75 && back >= 0.5) {
      const same = words(wanted.title).join(' ') === words(candidate.title).join(' ');
      let score = 100 + cover * 20 + back * 10;
      if (wantedSec && candidateSec) {
        const delta = Math.abs(wantedSec - candidateSec);
        score += delta <= 10 ? 8 : delta <= 40 ? 2 : -Math.min(15, delta / 20);
      }
      if (artist === 'part') score -= 5;
      return { reason: same ? 'same' : 'version', score };
    }
    // Another title only for exactly the same artist.
    if (artist !== 'exact') return null;
    return { reason: 'artist', score: 50 + cover * 10 };
  }

  /** Keys that make two entries "the same" (id, artist + loose title). */
  function keysOf(entry) {
    if (!entry) return [];
    const keys = [];
    if (entry.id) keys.push(`id:${entry.id}`);
    const title = words(looseTitle(entry.title)).join(' ');
    if (title) keys.push(`t:${artistKey(entry.artist)}|${title}`);
    return keys;
  }

  /** The best replacement among `candidates` (source order breaks ties). */
  function pick(candidates, wanted, options = {}) {
    const exclude = options.exclude && typeof options.exclude.has === 'function' ? options.exclude : new Set();
    const reasons = Array.isArray(options.reasons) ? options.reasons : REASONS;
    let best = null;
    (Array.isArray(candidates) ? candidates : []).forEach((entry, order) => {
      if (!entry || keysOf(entry).some((key) => exclude.has(key))) return;
      const result = classify(entry, wanted);
      if (!result || !reasons.includes(result.reason)) return;
      const score = result.score - order * 0.01;
      if (!best || score > best.score) best = { entry, reason: result.reason, score };
    });
    return best;
  }

  /** Catalogue query for the looser lookup: "<first artist> <loose title>". */
  function searchQuery(track) {
    const artist = primaryArtist(track && track.artist);
    const title = looseTitle(track && track.title);
    if (!artist || !title || !nameKey(artist)) return '';
    return `${artist} ${title}`.replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  function needsLookup(row) {
    return Boolean(row && !row.entry && row.track && searchQuery(row.track));
  }

  function lookupTargets(rows, max = LIMITS.maxLookups) {
    const out = [];
    (Array.isArray(rows) ? rows : []).forEach((row, index) => {
      if (out.length < max && needsLookup(row)) out.push(index);
    });
    return out;
  }

  /** Runs `worker` for every item, never more than `limit` at the same time. */
  async function runLimited(items, limit, worker, cancelled = () => false) {
    const list = Array.from(items || []);
    const size = Math.max(1, Math.min(Math.floor(Number(limit)) || 1, list.length));
    let next = 0;
    const run = async () => {
      while (next < list.length && !cancelled()) {
        const index = next;
        next += 1;
        try {
          await worker(list[index], index);
        } catch {
          /* one failing item never stops the others */
        }
      }
    };
    await Promise.all(Array.from({ length: list.length ? size : 0 }, run));
  }

  /**
   * Looks for replacements of all missing rows and writes `row.similar`.
   * sources: { catalog(query), plugin?(query), artistTop?(artistName) } –
   * each resolves to a list of entries (title, artist, duration, id).
   */
  async function findSimilar(rows, sources = {}, options = {}) {
    const list = Array.isArray(rows) ? rows : [];
    const cancelled = typeof options.cancelled === 'function' ? options.cancelled : () => false;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
    const limit = Math.max(1, Math.min(LIMITS.concurrency, Number(options.concurrency) || LIMITS.concurrency));
    const max = Math.max(0, Math.min(LIMITS.maxLookups, Number(options.max) || LIMITS.maxLookups));

    const used = new Set();
    list.forEach((row) => {
      if (row && row.entry) keysOf(row.entry).forEach((key) => used.add(key));
    });
    const targets = lookupTargets(list, max);
    const stats = { done: 0, total: targets.length, similar: 0, requests: 0 };
    const tops = new Map();

    const ask = async (fn, arg) => {
      if (typeof fn !== 'function' || cancelled()) return [];
      stats.requests += 1;
      try {
        const answer = await fn(arg);
        return (Array.isArray(answer) ? answer : []).filter(Boolean).slice(0, LIMITS.perList);
      } catch {
        return [];
      }
    };
    const artistTop = (name) => {
      const key = nameKey(name);
      if (!tops.has(key)) tops.set(key, ask(sources.artistTop, name));
      return tops.get(key);
    };
    const claim = (row, best) => {
      keysOf(best.entry).forEach((key) => used.add(key));
      row.similar = { entry: best.entry, reason: best.reason };
      stats.similar += 1;
    };

    await runLimited(
      targets,
      limit,
      async (index) => {
        const row = list[index];
        const track = row.track;
        const query = searchQuery(track);
        const searches = [sources.catalog, sources.plugin].filter((fn) => typeof fn === 'function');
        const pool = [];
        let attempts = 0;
        let best = null;
        for (const search of searches) {
          if (attempts >= LIMITS.attempts || cancelled()) break;
          attempts += 1;
          pool.push(...(await ask(search, query)));
          best = pick(pool, track, { exclude: used, reasons: ['same', 'version'] });
          if (best) break;
        }
        if (!best && typeof sources.artistTop === 'function' && attempts < LIMITS.attempts && !cancelled()) {
          const top = await artistTop(primaryArtist(track.artist));
          best = pick(top, track, { exclude: used });
        }
        if (!best) best = pick(pool, track, { exclude: used });
        if (cancelled()) return;
        if (best) claim(row, best);
        stats.done += 1;
        onProgress(Object.assign({}, stats));
      },
      cancelled
    );
    return stats;
  }

  function checker(selected) {
    if (typeof selected === 'function') return selected;
    if (selected && typeof selected.has === 'function') return (index) => selected.has(index);
    return () => true;
  }

  function trackLabel(track) {
    return {
      title: String((track && track.title) || '').trim() || 'Unbekannt',
      artist: String((track && track.artist) || '').trim(),
    };
  }

  /** Counts for "X gefunden · Y ähnlich · Z fehlen" (unticked replacements are missing). */
  function summary(rows, selected) {
    const isChecked = checker(selected);
    const out = { found: 0, similar: 0, missing: 0, offered: 0 };
    (Array.isArray(rows) ? rows : []).forEach((row, index) => {
      if (!row) return;
      if (row.entry) out.found += 1;
      else if (row.similar && row.similar.entry) {
        out.offered += 1;
        if (isChecked(index)) out.similar += 1;
        else out.missing += 1;
      } else out.missing += 1;
    });
    return out;
  }

  /** Entries for the new playlist in the original order, plus what is missing. */
  function assemble(rows, selected) {
    const isChecked = checker(selected);
    const entries = [];
    const missing = [];
    const replaced = [];
    (Array.isArray(rows) ? rows : []).forEach((row, index) => {
      if (!row) return;
      if (row.entry) entries.push(row.entry);
      else if (row.similar && row.similar.entry && isChecked(index)) {
        entries.push(row.similar.entry);
        replaced.push({ from: trackLabel(row.track), to: row.similar.entry, reason: row.similar.reason });
      } else missing.push(Object.assign(trackLabel(row.track), { skipped: Boolean(row.similar) }));
    });
    return { entries, missing, replaced };
  }

  const api = {
    LIMITS,
    REASONS,
    words,
    looseTitle,
    primaryArtist,
    artistKey,
    artistNames,
    artistMatch,
    classify,
    keysOf,
    pick,
    searchQuery,
    needsLookup,
    lookupTargets,
    runLimited,
    findSimilar,
    summary,
    assemble,
  };

  if (typeof window !== 'undefined') window.CMSimilar = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
