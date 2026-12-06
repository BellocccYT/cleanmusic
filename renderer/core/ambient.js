'use strict';

/**
 * Ambient background sounds – pure rules (window.CMAmbient).
 *
 * The sound itself is generated with Web Audio in renderer/ambient.js (no
 * files, no downloads). This module only knows which sounds exist, how loud
 * they are and how the master level behaves (same square curve as the player,
 * mute wins, the sleep timer's fade factor applies).
 *
 * Loaded before app.js, also in mobile/scripts/build-web.js, tested in
 * test/ambient.test.js.
 */
(function () {
  const SOUNDS = Object.freeze(['white', 'pink', 'brown', 'rain', 'fire', 'waves', 'wind']);

  // Mixed starting points for the panel (levels only, nothing is stored).
  const PRESETS = Object.freeze([
    { id: 'rain', levels: { rain: 0.85, wind: 0.2 } },
    { id: 'fire', levels: { fire: 0.85, brown: 0.22 } },
    { id: 'waves', levels: { waves: 0.9, wind: 0.18 } },
    { id: 'night', levels: { brown: 0.4, wind: 0.18 } },
    { id: 'storm', levels: { rain: 0.6, white: 0.25, wind: 0.35 } },
  ]);

  const DEFAULT_MASTER = 0.7;

  function clamp(value, fallback = 0) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(1, Math.max(0, Math.round(number * 1000) / 1000));
  }

  function normalize(input) {
    const source = input && typeof input === 'object' ? input : {};
    const levels = {};
    const raw = source.levels && typeof source.levels === 'object' ? source.levels : {};
    SOUNDS.forEach((id) => {
      const level = clamp(raw[id], 0);
      if (level > 0) levels[id] = level;
    });
    return {
      on: Boolean(source.on),
      master: clamp(source.master, DEFAULT_MASTER),
      levels,
    };
  }

  function levelOf(state, id) {
    if (!SOUNDS.includes(id)) return 0;
    return normalize(state).levels[id] || 0;
  }

  // Everything with a level above zero, strongest first.
  function activeSounds(state) {
    const levels = normalize(state).levels;
    return Object.keys(levels)
      .map((id) => ({ id, level: levels[id] }))
      .sort((a, b) => b.level - a.level);
  }

  // Perceptual (level²) like the player; mute wins, `fade` = sleep timer.
  function gain(input, muted = false, fade = 1) {
    const state = normalize(input);
    if (muted) return 0;
    const fadeFactor = Math.min(1, Math.max(0, Number(fade) || 0));
    return Math.round(state.master * state.master * fadeFactor * 10000) / 10000;
  }

  function withPreset(input, presetId) {
    const state = normalize(input);
    const preset = PRESETS.find((entry) => entry.id === presetId);
    if (!preset) return state;
    return normalize({
      on: state.on,
      master: state.master,
      levels: Object.assign({}, state.levels, preset.levels),
    });
  }

  function withLevel(input, id, level) {
    const state = normalize(input);
    if (!SOUNDS.includes(id)) return state;
    const levels = Object.assign({}, state.levels);
    const clean = clamp(level, 0);
    if (clean > 0) levels[id] = clean;
    else delete levels[id];
    return { on: state.on, master: state.master, levels: normalize({ levels }).levels };
  }

  const api = {
    SOUNDS,
    PRESETS,
    DEFAULT_MASTER,
    clamp,
    normalize,
    levelOf,
    activeSounds,
    gain,
    withPreset,
    withLevel,
  };

  if (typeof window !== 'undefined') window.CMAmbient = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
