/*
 * CleanMusic – performance levels (2.15). Pure logic, no DOM.
 *
 * Three presets (Saver, Balanced, Quality) and "custom": every value of a
 * preset can be set by hand. resolve(settings) turns the stored settings into
 * the effective values the app applies:
 *   fps            canvas frame cap (visualizer, live background)
 *   stageFps       frame cap of the fullscreen lyric stage
 *   pixelRatio     internal resolution of the visualizer canvases
 *   liveResolution internal resolution of the live background
 *   detail         particles/dots (0.25–1)
 *   shadow         glow and shadows in the visualizer (0–1)
 *   effects        CSS effect level → html[data-perf] (saver|balanced|quality)
 *   appLoops       endless decoration loops in the app (EQ icons, live dots,
 *                  record label, avatar frames) → html[data-perf-anim]:
 *                  'off' (still picture), 'low' (EQ icons in a few steps –
 *                  CSS loops otherwise redraw at the display rate, up to 240
 *                  times a second –, big fullscreen layers still) or 'full'
 *   stageLoops     decoration loops in the lyric stage → html[data-perf-loops]
 *   idleMotion     visualizer keeps a calm idle motion while paused
 *   pauseInactive  stop all drawing while CleanMusic is not the active window
 *   bgMotion       moving app backgrounds (only Quality/custom, and only with
 *                  the user's own "move background" switch)
 * Used by renderer/app.js (window.CMPerf); test/perf.test.js.
 */
(function (root) {
  'use strict';

  const IDS = ['saver', 'balanced', 'quality', 'custom'];
  const EFFECTS = ['saver', 'balanced', 'quality'];
  const LOOPS = ['off', 'low', 'full'];
  const FPS_OPTIONS = [5, 10, 15, 24, 30, 60];

  const RANGES = {
    pixelRatio: { min: 0.3, max: 1, step: 0.05 },
    liveResolution: { min: 0.3, max: 1, step: 0.05 },
    detail: { min: 0.25, max: 1, step: 0.05 },
    shadow: { min: 0, max: 1, step: 0.05 },
  };

  const PRESETS = {
    saver: {
      fps: 10, stageFps: 15, pixelRatio: 0.5, liveResolution: 0.4, detail: 0.4, shadow: 0,
      effects: 'saver', appLoops: 'off', stageLoops: false, idleMotion: false, pauseInactive: true,
    },
    balanced: {
      fps: 15, stageFps: 24, pixelRatio: 0.65, liveResolution: 0.55, detail: 0.6, shadow: 0.2,
      effects: 'balanced', appLoops: 'low', stageLoops: false, idleMotion: true, pauseInactive: false,
    },
    quality: {
      fps: 30, stageFps: 30, pixelRatio: 1, liveResolution: 1, detail: 1, shadow: 1,
      effects: 'quality', appLoops: 'full', stageLoops: true, idleMotion: true, pauseInactive: false,
    },
  };

  const BOOLEANS = ['stageLoops', 'idleMotion', 'pauseInactive'];

  // Older custom values stored appLoops as true/false.
  function loopsValue(value, fallback) {
    if (value === true) return 'full';
    if (value === false) return 'off';
    return LOOPS.includes(value) ? value : fallback;
  }

  function clampRange(value, range, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    const clamped = Math.max(range.min, Math.min(range.max, number));
    return Number((Math.round(clamped / range.step) * range.step).toFixed(2));
  }

  function nearestFps(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return FPS_OPTIONS.reduce((best, option) => (Math.abs(option - number) < Math.abs(best - number) ? option : best), FPS_OPTIONS[0]);
  }

  function presetId(id) {
    return PRESETS[id] ? id : 'balanced';
  }

  // A clean copy of a preset as the starting point for "custom".
  function customFrom(id) {
    const preset = PRESETS[presetId(id)];
    const out = {};
    ['fps', 'pixelRatio', 'liveResolution', 'detail', 'shadow', 'effects', 'appLoops'].concat(BOOLEANS).forEach((key) => {
      out[key] = preset[key];
    });
    return out;
  }

  function normalizeCustom(input, baseId) {
    const base = customFrom(baseId);
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const out = {
      fps: nearestFps(source.fps, base.fps),
      pixelRatio: clampRange(source.pixelRatio, RANGES.pixelRatio, base.pixelRatio),
      liveResolution: clampRange(source.liveResolution, RANGES.liveResolution, base.liveResolution),
      detail: clampRange(source.detail, RANGES.detail, base.detail),
      shadow: clampRange(source.shadow, RANGES.shadow, base.shadow),
      effects: EFFECTS.includes(source.effects) ? source.effects : base.effects,
      appLoops: loopsValue(source.appLoops, base.appLoops),
    };
    BOOLEANS.forEach((key) => {
      out[key] = typeof source[key] === 'boolean' ? source[key] : base[key];
    });
    return out;
  }

  // The lyric stage never runs slower than 10 fps (words would stutter) and
  // never faster than 30 (more does not look better there).
  function stageFpsFor(fps) {
    return Math.max(10, Math.min(30, fps));
  }

  function resolve(settings) {
    const s = settings && typeof settings === 'object' ? settings : {};
    const id = IDS.includes(s.performance) ? s.performance : 'balanced';
    const userBg = s.bgMotion === true;
    if (id === 'custom') {
      const c = normalizeCustom(s.perfCustom, 'balanced');
      return Object.assign({ id, custom: true, stageFps: stageFpsFor(c.fps), bgMotion: userBg }, c);
    }
    const preset = PRESETS[id];
    return Object.assign({ id, custom: false }, preset, { bgMotion: id === 'quality' && userBg });
  }

  // Change one custom value. Starting from a preset copies that preset first,
  // so the other values do not jump.
  function setCustom(settings, key, value) {
    const s = settings && typeof settings === 'object' ? settings : {};
    const from = s.performance === 'custom' ? s.perfCustom : customFrom(s.performance);
    const next = Object.assign({}, normalizeCustom(from, presetId(s.performance)), { [key]: value });
    return normalizeCustom(next, presetId(s.performance));
  }

  // Which preset (if any) has exactly these values – for the hint "same as …".
  function matchingPreset(custom) {
    const c = normalizeCustom(custom, 'balanced');
    return Object.keys(PRESETS).find((id) => {
      const p = customFrom(id);
      return Object.keys(p).every((key) => p[key] === c[key]);
    }) || '';
  }

  // Data attributes for <html>; CSS and the canvas modules read these.
  function attributes(effective) {
    const e = effective || resolve({});
    return {
      perf: e.effects,
      perfAnim: loopsValue(e.appLoops, 'low'),
      perfLoops: e.stageLoops ? 'on' : 'off',
      perfBg: e.bgMotion ? 'motion' : 'static',
      perfFps: String(e.stageFps),
    };
  }

  const api = {
    IDS,
    EFFECTS,
    LOOPS,
    FPS_OPTIONS,
    RANGES,
    PRESETS,
    BOOLEANS,
    customFrom,
    normalizeCustom,
    resolve,
    setCustom,
    matchingPreset,
    attributes,
    stageFpsFor,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CMPerf = api;
})(typeof window !== 'undefined' ? window : null);
