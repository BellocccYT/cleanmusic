'use strict';

/**
 * Karaoke mode – pure rules (window.CMKaraoke, 2.12).
 *
 * The sound itself is cancelled in renderer/visualizer.js (channel splitter,
 * L − R removes what both channels have in common, plus the bass below 150 Hz
 * from the original). This module only holds the numbers and the
 * "this title does not work" decision.
 *
 * Loaded before visualizer.js and app.js, also in mobile/scripts/build-web.js,
 * tested in test/karaoke.test.js.
 */
(function () {
  const DEFAULT_AMOUNT = 0.75;
  const LOWPASS_HZ = 150; // voice sits above this – keep the low end intact
  const BASS_SHARE = 0.9;
  const MONO_THRESHOLD = 0.02; // dry signal must be audible …
  const MONO_RATIO = 0.1; // … while the karaoke sum stays below 10 %

  function clampAmount(value) {
    if (value === null || value === undefined || value === '') return DEFAULT_AMOUNT;
    const number = Number(value);
    if (!Number.isFinite(number)) return DEFAULT_AMOUNT;
    return Math.min(1, Math.max(0, Math.round(number * 100) / 100));
  }

  // Crossfade between the original (dry) and the cancelled signal (wet).
  function blend(amount) {
    const wet = clampAmount(amount);
    return {
      dry: Math.round((1 - wet) * 1000) / 1000,
      wet: Math.round(wet * 1000) / 1000,
      bass: Math.round(wet * BASS_SHARE * 1000) / 1000,
    };
  }

  // Both channels carry the same signal (mono-ish) → L − R cancels everything.
  function monoHint(levels, threshold = MONO_THRESHOLD) {
    const dry = Math.max(0, Number(levels && levels.dry) || 0);
    const wet = Math.max(0, Number(levels && levels.wet) || 0);
    const floor = Number.isFinite(Number(threshold)) ? Number(threshold) : MONO_THRESHOLD;
    return dry >= floor && wet < dry * MONO_RATIO;
  }

  // Karaoke works for every source, including radio – a mono stream simply
  // stays as it is and the hint explains why nothing changed.
  function available(item) {
    return Boolean(item);
  }

  const api = {
    DEFAULT_AMOUNT,
    LOWPASS_HZ,
    BASS_SHARE,
    clampAmount,
    blend,
    monoHint,
    available,
  };

  if (typeof window !== 'undefined') window.CMKaraoke = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
