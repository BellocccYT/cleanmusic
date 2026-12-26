'use strict';

/**
 * Store foundation (2.0, Phase 1) – window.CMState.
 *
 * This is the first step of the "Store" refactor: the settings defaults move
 * out of app.js, and a small store wraps the existing state object BY REFERENCE
 * so the old code keeps reading/writing `state` unchanged while new code gets
 * clear actions, selectors and subscribers. Slices are migrated gradually.
 *
 * Pure and DOM-free, loaded before app.js, tested in test/state.test.js.
 */
(function () {
  // Default settings. Lives here so app.js stays a wiring file and the defaults
  // are testable. When you add a setting, add it here (and to the UI).
  const SETTINGS_DEFAULTS = {
    systemBrowser: false,
    fullTracks: true,
    visualizer: true,
    fsVisualizer: true,
    vizStyle: 'radial',
    miniViz: true,
    performance: 'balanced', // saver | balanced | quality | custom (2.15)
    perfCustom: null, // custom values (core/perf.js normalizeCustom), set on first use

    normalize: false,
    volumeBoost: false,
    bass: 0, // dB, −6 … +9
    treble: 0, // dB, −6 … +6
    theme: 'nacht',
    coverAccent: false,
    autoplay: true, // suggestions after single titles (search)
    followNotify: false, // Windows notification for new releases of followed artists (2.12)
    radioLog: true, // remember what the radio played ("Gerade im Radio gelaufen", 2.12)
    musicRate: 1, // slowed / sped up: 0.8 | 0.9 | 1 | 1.1 | 1.25 (2.12)
    musicRatePitch: true, // true = pitch follows the speed (slowed/nightcore), false = pitch stays
    streamQuality: 'auto', // auto | low | medium | high | max – which version a source with several plays (2.17)
    showQuality: true, // quality badge (tier + kbps/Mbps) in the track lists
    focusWork: 25, // focus timer lengths in minutes (5–90), 2.12
    focusBreak: 5,
    focusLong: 15,
    focusBreakMode: 'quiet', // quiet | pause – what happens to the music during a break
    karaoke: false, // karaoke mode: cancel the centre channel (2.12)
    karaokeAmount: 0.75, // 0–1, how far towards the cancelled signal
    queueLock: false, // lock the queue against autoplay and new additions
    markAi: true, // "KI?" badge on labelled AI songs
    background: 'none',
    bgMotion: false,
    bgPulse: false,
    bgBatteryStop: true,
    fsBackground: 'cover-moving',
    streamSafe: false,
    lyrics: false,
    transition: 'off', // off | gapless | crossfade | fade (one after the other, 2.20)
    fadeInSecs: null, // 0–15 s, null = crossfadeSecs (profiles before 2.20)
    fadeOutSecs: null,
    fadeManual: false, // fade in after a click or "next" as well
    layout: 'advanced', // simple | advanced
    navLayout: 'side', // side | top - primary navigation position
    language: 'de', // de | en – interface language, applies on the next start
    lyricsSize: 'm', // s | m | l | xl
    lyricsAlign: 'left', // left | center
    lyricsOffset: 0, // seconds, + = lines come earlier
    lyricsOffsetPerTrack: true, // C3/2.13: a nudge applies to this title only (never spoils every other song)
    lyricsScroll: true,
    lyricsDim: true,
    lyricsFocus: false, // big lyrics, no cover
    lyricsHeart: false, // "Kino" style: red heart behind loving lines – off unless switched on
    lyricsImages: false, // own photo folder behind the motion lyrics (2.6.3)
    lyricsPhotoInterval: 'line', // line | frame | 5 | 10 | 30 – 2.7 photo settings
    lyricsPhotoRandom: false,
    lyricsPhotoFade: 0.9, // seconds, 0–3
    lyricsPhotoDim: 28, // percent, 0–80
    lyricsPhotoBlur: 0, // px, 0–8
    lyricsPhotoKenBurns: true,
    playlistSort: 'custom', // playlist view: custom | added | oldest | title | artist (view only)
    vinyl: false, // cover as a spinning record + tonearm
    playerFloat: true, // floating, rounded player bar (off = classic full-width bar)
    lyricsEffect: 'pop', // none | pop | karaoke | kinetic
    // 2.12 cosmetic extras (ids in core/cosmetics.js, locks in core/supporter.js)
    playerSkin: 'default', // default | minimal | glass | cassette | radio | gold
    appIcon: 'default', // default | dark | neon | pixel | frost | gold
    avatarFrame: 'none', // none | ring | neon | rainbow | frost | gold | diamond
    avatar: '', // preset profile picture (core/avatars.js), '' = initials
    cardDesign: 'theme', // theme | neon | paper | frost | gold — share images
    crossfadeSecs: 6, // one length for both until 2.20, now only the fallback
    onboarded: false,
    downloads: 'off', // 'off' | 'cutting' – there is deliberately no "everything"
    downloadDir: '',
  };

  // Merge stored settings over the defaults (stored wins). Unknown keys in the
  // stored object are kept, matching the old Object.assign behaviour.
  function normalizeSettings(stored) {
    const input = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    return Object.assign({}, SETTINGS_DEFAULTS, input);
  }

  /**
   * Wrap an existing state object by reference. All mutations go through the
   * store so subscribers hear about them, but direct reads keep working.
   *
   *   const store = CMState.createStore(state);
   *   store.set({ view: 'home' });            // top-level keys
   *   store.patch('settings', { theme: '…' }); // one slice
   *   const off = store.subscribe((state, changed) => { … });
   */
  function createStore(target) {
    const state = target && typeof target === 'object' ? target : {};
    const listeners = new Set();
    let depth = 0;
    const notify = (changed) => {
      if (depth > 0) return;
      depth += 1;
      try {
        listeners.forEach((fn) => {
          try {
            fn(state, changed);
          } catch {
            /* a subscriber must never break the app */
          }
        });
      } finally {
        depth = 0;
      }
    };
    const store = {
      state,
      get: (key) => (key === undefined ? state : state[key]),
      set: (patch, options = {}) => {
        const changed = [];
        Object.keys(patch || {}).forEach((key) => {
          if (state[key] !== patch[key]) {
            state[key] = patch[key];
            changed.push(key);
          }
        });
        if (!options.silent && changed.length) notify(changed);
        return state;
      },
      patch: (key, patch, options = {}) => {
        if (!state[key] || typeof state[key] !== 'object' || Array.isArray(state[key])) state[key] = {};
        const before = Object.assign({}, state[key]);
        Object.assign(state[key], patch || {});
        const sliceChanged = Object.keys(patch || {}).some((field) => before[field] !== state[key][field]);
        if (!options.silent && sliceChanged) notify([key]);
        return state[key];
      },
      subscribe: (fn) => {
        if (typeof fn !== 'function') return () => {};
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      notify: () => notify([]),
      listenerCount: () => listeners.size,
    };
    store.settings = {
      get: () => state.settings,
      set: (patch, options) => store.patch('settings', patch, options),
      subscribe: (fn) =>
        store.subscribe((current, changed) => {
          if (!changed || !changed.length || changed.includes('settings')) fn(current.settings, changed);
        }),
    };
    return store;
  }

  window.CMState = {
    SETTINGS_DEFAULTS,
    normalizeSettings,
    createStore,
  };
})();
