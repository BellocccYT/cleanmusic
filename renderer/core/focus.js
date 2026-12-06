'use strict';

/**
 * Focus timer – Pomodoro (window.CMFocus).
 *
 * Pure, DOM-free state machine: 25 minutes focus, 5 minutes break, after the
 * fourth round a 15 minute long break. Own lengths 5–90 minutes. The app keeps
 * the running timer in memory only (it never survives a restart); the lengths
 * live in the settings.
 *
 * Loaded before app.js, also in mobile/scripts/build-web.js, tested in
 * test/focus.test.js.
 */
(function () {
  const LIMITS = Object.freeze({
    minMinutes: 5,
    maxMinutes: 90,
    rounds: 4,
    duck: 0.3, // break volume factor when the music keeps playing
  });

  const DEFAULTS = Object.freeze({ work: 25, break: 5, long: 15 });

  const MINUTE = 60 * 1000;

  function minutes(value, fallback) {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return fallback;
    return Math.min(LIMITS.maxMinutes, Math.max(LIMITS.minMinutes, number));
  }

  function config(source) {
    const input = source && typeof source === 'object' ? source : {};
    return {
      work: minutes(input.focusWork != null ? input.focusWork : input.work, DEFAULTS.work),
      break: minutes(input.focusBreak != null ? input.focusBreak : input.break, DEFAULTS.break),
      long: minutes(input.focusLong != null ? input.focusLong : input.long, DEFAULTS.long),
    };
  }

  function lengthOf(state, phase) {
    const conf = config(state);
    return (phase === 'long' ? conf.long : phase === 'break' ? conf.break : conf.work) * MINUTE;
  }

  function start(source, now) {
    const conf = config(source);
    const at = Number(now) || Date.now();
    return {
      running: true,
      phase: 'work',
      round: 1,
      startedAt: at,
      endsAt: at + conf.work * MINUTE,
      work: conf.work,
      break: conf.break,
      long: conf.long,
    };
  }

  // work → break (or the long break after the fourth round), break/long → work.
  function nextPhase(state) {
    if (!state) return 'work';
    if (state.phase !== 'work') return 'work';
    return (Number(state.round) || 1) >= LIMITS.rounds ? 'long' : 'break';
  }

  /**
   * Move the timer forward when its phase ended. Several phases can pass at
   * once (laptop asleep for an hour); endsAt chains so the grid never drifts.
   */
  function advance(state, now) {
    if (!state || !state.running) return { state: state || null, changed: false };
    const at = Number(now) || Date.now();
    if (at < state.endsAt) return { state, changed: false };
    let next = Object.assign({}, state);
    let guard = 0;
    while (next.running && at >= next.endsAt && guard < 500) {
      guard += 1;
      const phase = nextPhase(next);
      const round =
        phase === 'work'
          ? next.phase === 'long'
            ? 1
            : ((Number(next.round) || 1) % LIMITS.rounds) + 1
          : Number(next.round) || 1;
      const startedAt = next.endsAt;
      const endsAt = startedAt + lengthOf(next, phase);
      next = Object.assign({}, next, { phase, round, startedAt, endsAt });
    }
    return { state: next, changed: true };
  }

  // Whole seconds left in the running phase (0 when stopped).
  function remaining(state, now) {
    if (!state || !state.running) return 0;
    const at = Number(now) || Date.now();
    return Math.max(0, Math.ceil((state.endsAt - at) / 1000));
  }

  function info(state, now) {
    if (!state || !state.running) return null;
    const phase = state.phase === 'long' ? 'long' : state.phase === 'break' ? 'break' : 'work';
    return {
      running: true,
      phase,
      round: Math.min(LIMITS.rounds, Math.max(1, Number(state.round) || 1)),
      remaining: remaining(state, now),
      total: Math.round(lengthOf(state, phase) / 1000),
      break: phase !== 'work',
      duck: phase === 'work' ? 1 : LIMITS.duck,
    };
  }

  function stop() {
    return null;
  }

  const api = {
    LIMITS,
    DEFAULTS,
    config,
    start,
    nextPhase,
    advance,
    remaining,
    info,
    stop,
  };

  if (typeof window !== 'undefined') window.CMFocus = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
