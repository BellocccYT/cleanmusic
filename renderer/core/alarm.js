'use strict';

/**
 * Music alarm (window.CMAlarm).
 *
 * Pure, DOM-free rules: when the next alarm is due (local time, weekdays,
 * daylight saving via the JS Date constructor), snoozing, stopping and the
 * stored shape. The app keeps the timer in `cleanmusic.alarm.v1` and only
 * rings while CleanMusic runs – there is no Windows task and no wake timer.
 *
 * Loaded before app.js, also in mobile/scripts/build-web.js, tested in
 * test/alarm.test.js.
 */
(function () {
  const TARGETS = Object.freeze(['favorites', 'radio', 'playlist', 'mix']);
  const SNOOZE_OPTIONS = Object.freeze([5, 10]);
  const FADE_OPTIONS = Object.freeze([30, 60, 90, 120]);
  const DAYS = Object.freeze([1, 2, 3, 4, 5, 6, 7]); // ISO: 1 = Monday … 7 = Sunday

  function text(value, max = 200) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function stamp(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
  }

  function parseTime(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(text(value, 5));
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return { hours, minutes };
  }

  function formatTime(hours, minutes) {
    return `${String(Math.max(0, Math.min(23, Number(hours) || 0))).padStart(2, '0')}:${String(
      Math.max(0, Math.min(59, Number(minutes) || 0))
    ).padStart(2, '0')}`;
  }

  // ISO weekday: Monday 1 … Sunday 7.
  function isoDay(date) {
    const day = date.getDay();
    return day === 0 ? 7 : day;
  }

  function cleanDays(input) {
    const list = (Array.isArray(input) ? input : [])
      .map((day) => Number(day))
      .filter((day) => DAYS.includes(day));
    return Array.from(new Set(list)).sort((a, b) => a - b);
  }

  function normalizeTarget(input) {
    const source = input && typeof input === 'object' ? input : {};
    const kind = TARGETS.includes(source.kind) ? source.kind : 'favorites';
    return { kind, id: kind === 'favorites' ? '' : text(source.id, 120) };
  }

  function normalize(input) {
    const source = input && typeof input === 'object' ? input : {};
    const time = parseTime(source.time) || { hours: 7, minutes: 0 };
    const snooze = SNOOZE_OPTIONS.includes(Number(source.snooze)) ? Number(source.snooze) : 10;
    const fade = Number(source.fade);
    return {
      enabled: Boolean(source.enabled),
      time: formatTime(time.hours, time.minutes),
      days: cleanDays(source.days),
      target: normalizeTarget(source.target),
      snooze,
      fade: FADE_OPTIONS.includes(fade) ? fade : 60,
      keepAwake: Boolean(source.keepAwake),
      nextAt: stamp(source.nextAt),
      lastRungAt: stamp(source.lastRungAt),
      snoozeUntil: stamp(source.snoozeUntil),
    };
  }

  /**
   * Next local occurrence after `now` (or exactly at it). Empty `days` means
   * every day. Local Date construction keeps summer time correct; a time that
   * does not exist on the DST switch day moves to the next valid minute.
   */
  function nextAt(input, now) {
    const conf = normalize(input);
    const at = Number(now) || Date.now();
    if (!conf.enabled) return 0;
    const time = parseTime(conf.time);
    if (!time) return 0;
    const base = new Date(at);
    for (let offset = 0; offset <= 8; offset += 1) {
      const candidate = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate() + offset,
        time.hours,
        time.minutes,
        0,
        0
      );
      if (candidate.getTime() < at) continue;
      if (conf.days.length && !conf.days.includes(isoDay(candidate))) continue;
      return candidate.getTime();
    }
    return 0;
  }

  // Store the next planned ring (call after enabling or changing the time).
  function schedule(input, now) {
    const conf = normalize(input);
    return Object.assign({}, conf, { nextAt: nextAt(conf, now) });
  }

  // Timestamp that is due right now (snooze first), or 0.
  function dueAt(input, now) {
    const conf = normalize(input);
    const at = Number(now) || Date.now();
    if (conf.snoozeUntil && at >= conf.snoozeUntil) return conf.snoozeUntil;
    if (!conf.enabled || !conf.nextAt) return 0;
    if (at >= conf.nextAt && (!conf.lastRungAt || conf.lastRungAt < conf.nextAt)) return conf.nextAt;
    return 0;
  }

  // It rang: remember when and plan the next regular occurrence.
  function ring(input, now) {
    const conf = normalize(input);
    const at = Number(now) || Date.now();
    return Object.assign({}, conf, {
      lastRungAt: at,
      snoozeUntil: 0,
      nextAt: nextAt(conf, at + 60 * 1000),
    });
  }

  // "Schlummern": ring again in 5 or 10 minutes (default: the setting).
  function snooze(input, now, minutes) {
    const conf = normalize(input);
    const at = Number(now) || Date.now();
    const wait = SNOOZE_OPTIONS.includes(Number(minutes)) ? Number(minutes) : conf.snooze;
    return Object.assign({}, conf, { snoozeUntil: at + wait * 60 * 1000, lastRungAt: at });
  }

  // "Aus": stop ringing and plan the next day.
  function stop(input, now) {
    const conf = normalize(input);
    const at = Number(now) || Date.now();
    return Object.assign({}, conf, {
      lastRungAt: at,
      snoozeUntil: 0,
      nextAt: nextAt(conf, at + 60 * 1000),
    });
  }

  const api = {
    TARGETS,
    SNOOZE_OPTIONS,
    FADE_OPTIONS,
    DAYS,
    parseTime,
    formatTime,
    isoDay,
    normalize,
    normalizeTarget,
    nextAt,
    schedule,
    dueAt,
    ring,
    snooze,
    stop,
  };

  if (typeof window !== 'undefined') window.CMAlarm = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
