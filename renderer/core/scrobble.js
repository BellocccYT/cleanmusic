'use strict';

/**
 * ListenBrainz scrobbling – pure rules (window.CMScrobble, 2.12).
 *
 * A title counts after half its length or four minutes (never for titles under
 * 30 seconds, live radio, podcasts or 30-second previews). The payload carries
 * only artist, title, album and duration – no paths, no URLs. The offline
 * buffer keeps at most 500 listens, retries with exponential backoff and
 * respects a server's Retry-After.
 *
 * Loaded before app.js, also in mobile/scripts/build-web.js, tested in
 * test/scrobble.test.js.
 */
(function () {
  const LIMITS = Object.freeze({
    minDuration: 30, // seconds
    ratio: 0.5, // half the title …
    maxSeconds: 240, // … or four minutes, whichever comes first
    buffer: 500,
    batch: 50,
    minDelayMs: 5000,
    maxDelayMs: 5 * 60 * 1000,
  });

  const CLIENT = 'CleanMusic';
  const BLOCKED_KINDS = Object.freeze(['radio', 'podcast', 'preview']);

  function text(value, max = 200) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function durationOf(item) {
    const value = Number(item && item.duration);
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  }

  // Live radio, podcasts and 30-second previews are never scrobbled.
  function allowed(item) {
    if (!item || typeof item !== 'object') return false;
    return !BLOCKED_KINDS.includes(item.kind);
  }

  // Seconds that must play before the title counts (0 = never).
  function threshold(item) {
    const duration = durationOf(item);
    if (!allowed(item) || duration < LIMITS.minDuration) return 0;
    return Math.min(duration * LIMITS.ratio, LIMITS.maxSeconds);
  }

  function qualifies(item, played) {
    const needed = threshold(item);
    return needed > 0 && Number(played) >= needed;
  }

  // Only artist, title, album and duration leave the app.
  function listen(item, now) {
    if (!allowed(item)) return null;
    const title = text(item.title, 200);
    const artist = text(item.artist, 200);
    if (!title || !artist) return null;
    const metadata = { artist_name: artist, track_name: title };
    const album = text(item.album, 200);
    if (album) metadata.release_name = album;
    const duration = durationOf(item);
    metadata.additional_info = { submission_client: CLIENT };
    if (duration) metadata.additional_info.duration_ms = duration * 1000;
    return {
      listened_at: Math.floor((Number(now) || Date.now()) / 1000),
      track_metadata: metadata,
    };
  }

  // Keep the newest `buffer` entries.
  function addToBuffer(buffer, entry) {
    const list = (Array.isArray(buffer) ? buffer : []).filter(Boolean);
    if (entry) list.push(entry);
    return list.slice(-LIMITS.buffer);
  }

  // Split the oldest entries off for one request (ListenBrainz accepts batches).
  function takeBatch(buffer, count = LIMITS.batch) {
    const list = Array.isArray(buffer) ? buffer.filter(Boolean) : [];
    const size = Math.max(1, Math.min(LIMITS.batch, Number(count) || LIMITS.batch));
    return { batch: list.slice(0, size), rest: list.slice(size) };
  }

  // Exponential backoff (5 s, 10 s, 20 s … max 5 min); a Retry-After wins.
  function backoff(failures, retryAfterMs = 0) {
    const count = Math.max(0, Math.min(8, Math.round(Number(failures) || 0)));
    const wait = Math.min(LIMITS.maxDelayMs, LIMITS.minDelayMs * 2 ** count);
    const retry = Number(retryAfterMs);
    return Math.max(wait, Number.isFinite(retry) && retry > 0 ? Math.min(LIMITS.maxDelayMs, retry) : 0);
  }

  // "Retry-After: 30" or an HTTP date → milliseconds (0 when unusable).
  function retryAfterMs(header, now = Date.now()) {
    const value = String(header == null ? '' : header).trim();
    if (!value) return 0;
    if (/^\d+$/.test(value)) return Math.max(0, Number(value) * 1000);
    const at = Date.parse(value);
    return Number.isFinite(at) ? Math.max(0, at - (Number(now) || Date.now())) : 0;
  }

  const api = {
    LIMITS,
    CLIENT,
    BLOCKED_KINDS,
    allowed,
    threshold,
    qualifies,
    listen,
    addToBuffer,
    takeBatch,
    backoff,
    retryAfterMs,
  };

  if (typeof window !== 'undefined') window.CMScrobble = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
