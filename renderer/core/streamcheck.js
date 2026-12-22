'use strict';

/**
 * "Auf Twitch prüfen" – the pure part (window.CMStreamCheck).
 *
 * Twitch and Audible Magic have no public API that says whether a song gets
 * muted. VODs and clips are muted by audio recognition, live streams can get
 * DMCA notices from rights holders. So this is an estimate from what an entry
 * already knows about itself – licence and source – never a guarantee.
 *
 * Levels:
 * - 'free'    everything the stream-safe mode already allows (NCS, CC0,
 *             Public Domain, CC BY, CC BY confirmed by the source plugin);
 *             `credit: true` when the licence asks for a credit line
 * - 'unclear' local files (may be own music), plugin titles without a
 *             licence, CC licences with NC/ND/SA, anything that cannot be
 *             placed
 * - 'risky'   label catalogue music: Deezer/Apple previews, charts, full
 *             plugin titles of catalogue songs; every Spotify title (Spotify
 *             licenses playback for personal, non-commercial use only –
 *             CMEntries.isSpotify, ready for the Phase 2 playback)
 * - 'na'      radio and podcasts (not checkable; they do not belong in
 *             playlists anyway)
 *
 * No second licence logic: the licence comes from CMEntries.licenseCategory
 * (the rule behind streamSafe() in app.js and the CMRecipes.LICENSES filter),
 * and app.js passes its own streamSafe() in `ctx.streamSafe`.
 *
 * Loaded before app.js (after core/entries.js and core/recipes.js).
 * Tested in test/streamcheck.test.js.
 */
(function () {
  const root = typeof window !== 'undefined' ? window : {};

  const LEVELS = ['free', 'unclear', 'risky', 'na'];

  // Upload names that only label/distributor channels use for catalogue songs.
  const CATALOG_ARTIST = /(?:\s[-–]\s?topic|vevo)\s*$/i;
  const CATALOG_TITLE =
    /\b(?:official\s+(?:hd\s+|4k\s+)?(?:music\s+video|video|audio|lyrics?\s+video|visuali[sz]er)|offizielles?\s+(?:musik)?video|clip\s+officiel|videoclip\s+oficial)\b/i;

  const text = (value) => String(value == null ? '' : value).trim();

  /** Licence category id – one of CMRecipes.LICENSES ('free'|'by'|'ncs'|'other'). */
  function categoryOf(entry) {
    const entries = root.CMEntries;
    if (!entry || !entries || typeof entries.licenseCategory !== 'function') return 'other';
    return entries.licenseCategory(entry);
  }

  function isSpotify(entry) {
    const entries = root.CMEntries;
    return Boolean(entries && typeof entries.isSpotify === 'function' && entries.isSpotify(entry));
  }

  // The default free rule: the same as streamSafe() in app.js.
  function defaultFree(entry) {
    return categoryOf(entry) !== 'other' && !isSpotify(entry);
  }

  /** Strong signs in a plugin title that it is a label upload of a catalogue song. */
  function catalogSigns(entry) {
    if (!entry) return false;
    return CATALOG_ARTIST.test(text(entry.artist)) || CATALOG_TITLE.test(text(entry.title));
  }

  /**
   * One entry → { level, reason, license, credit }.
   * ctx.streamSafe(entry)  app.js's stream-safe rule (optional)
   * ctx.catalog(entry)     true if a plugin title is the matched full version
   *                        of a catalogue song (optional)
   */
  function classify(entry, ctx = {}) {
    if (!entry || typeof entry !== 'object') return { level: 'unclear', reason: 'unknown', license: 'other', credit: false };
    const kind = text(entry.kind);
    const license = categoryOf(entry);

    // Spotify first: even a freely licensed song is not free through Spotify.
    if (isSpotify(entry)) return { level: 'risky', reason: 'spotify', license, credit: false };

    if (kind === 'radio') return { level: 'na', reason: 'radio', license, credit: false };
    if (kind === 'podcast') return { level: 'na', reason: 'podcast', license, credit: false };

    const free = typeof ctx.streamSafe === 'function' ? Boolean(ctx.streamSafe(entry)) : defaultFree(entry);
    if (free) {
      if (license === 'ncs') return { level: 'free', reason: 'ncs', license, credit: true };
      if (license === 'by') {
        return { level: 'free', reason: kind === 'plugin' ? 'pluginCc' : 'ccby', license, credit: true };
      }
      if (license === 'free') return { level: 'free', reason: 'cc0', license, credit: false };
      return { level: 'free', reason: 'free', license, credit: false };
    }

    // A CC licence with NC/ND/SA: no free CC BY, but no label catalogue either.
    const entries = root.CMEntries;
    if (entries && typeof entries.licenseRestricted === 'function' && entries.licenseRestricted(entry.license)) {
      return { level: 'unclear', reason: 'restrictedLicense', license, credit: false };
    }
    if (kind === 'local') return { level: 'unclear', reason: 'local', license, credit: false };
    if (kind === 'preview') return { level: 'risky', reason: 'catalog', license, credit: false };
    if (kind === 'plugin') {
      const known = typeof ctx.catalog === 'function' && Boolean(ctx.catalog(entry));
      if (known || catalogSigns(entry)) return { level: 'risky', reason: 'pluginCatalog', license, credit: false };
      return { level: 'unclear', reason: 'pluginUnknown', license, credit: false };
    }
    if (kind === 'stream') return { level: 'unclear', reason: 'unknownLicense', license, credit: false };
    return { level: 'unclear', reason: 'unknown', license, credit: false };
  }

  /** Every entry with its result, in the original order. */
  function check(entries, ctx = {}) {
    return (Array.isArray(entries) ? entries : []).map((entry, index) => ({
      entry,
      index,
      result: classify(entry, ctx),
    }));
  }

  /** Counters: { total, free, unclear, risky, na, credit }. */
  function summary(entries, ctx = {}) {
    const out = { total: 0, free: 0, unclear: 0, risky: 0, na: 0, credit: 0 };
    check(entries, ctx).forEach(({ result }) => {
      out.total += 1;
      out[result.level] += 1;
      if (result.credit) out.credit += 1;
    });
    return out;
  }

  /** Checked rows for one filter chip: 'all' or a level. */
  function filterRows(rows, level) {
    const list = Array.isArray(rows) ? rows : [];
    if (!LEVELS.includes(level)) return list.slice();
    return list.filter((row) => row && row.result && row.result.level === level);
  }

  /** The entries of one level, in order (e.g. 'free' for the copy playlist). */
  function only(entries, level, ctx = {}) {
    return check(entries, ctx)
      .filter(({ result }) => result.level === level)
      .map(({ entry }) => entry);
  }

  /** Positions of the risky entries, highest first (safe to splice in order). */
  function riskyIndexes(entries, ctx = {}) {
    return check(entries, ctx)
      .filter(({ result }) => result.level === 'risky')
      .map(({ index }) => index)
      .sort((a, b) => b - a);
  }

  const api = {
    LEVELS,
    categoryOf,
    catalogSigns,
    classify,
    check,
    summary,
    filterRows,
    only,
    riskyIndexes,
  };

  if (typeof window !== 'undefined') window.CMStreamCheck = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
