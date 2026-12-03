'use strict';

/**
 * Supporter extras with an honest code – and a 7-day trial.
 *
 * A few cosmetic extras (themes, live backgrounds, lyric effects, visualizer
 * styles) carry a heart. A fresh profile may use all of them for 7 days; after
 * that they ask for a code once. The code is PUBLIC and free for everybody:
 * it stands openly on the Ko-fi page (About text) and in the Discord – and
 * here in the source. Nobody gets anything exclusive for money, so a donation
 * stays a donation (no sale, no licence keys, no payment check, see LEGAL.md).
 *
 * Whoever used CleanMusic before the extras existed keeps everything
 * (how: 'legacy'). Profiles that 1.27.0 stored as locked (no trial yet) get
 * the 7 days once after the update.
 *
 * The Ko-fi hint after 10 hours of listening lives here as well (hintDue).
 *
 * Loaded before app.js as window.CMSupporter; tested in test/supporter.test.js.
 */
(function () {
  // Public on purpose – change it freely, old codes may stay in CODES.
  const CODE = 'DANKE-CLEANMUSIC';
  const CODES = [CODE];

  const DAY = 24 * 60 * 60 * 1000;
  const TRIAL_DAYS = 7;
  const TRIAL_MS = TRIAL_DAYS * DAY;

  // 2.7: a few single extras carry their own small code (a video, a stream, a
  // Discord drop). They are never part of the public supporter code and never
  // part of the 7-day trial – the code unlocks exactly these items and stays
  // saved for this profile.
  const ITEM_CODES = [
    { code: 'FV-FIRE-ICE', name: 'Feuer & Eis', nameEn: 'Fire & Ice', items: [{ kind: 'background', id: 'fv' }] },
  ];

  const LOCKED = {
    theme: ['synthwave', 'ozean', 'sonnenuntergang', 'terminal', 'gold', 'kirschbluete'],
    background: ['lava', 'waves', 'synthwave', 'nebula', 'rain', 'custom', 'fv'],
    lyricsEffect: ['neon', 'wave', 'typer', 'zoom', 'lyricvideo', 'poster', 'brush', 'cinema', 'glitch', 'collage', 'synthwave', 'comic', 'cards', 'revolt', 'story', 'diary', 'news', 'terminal', 'tunnel', 'chat', 'aurora', 'concert', 'swiss', 'inferno', 'warp', 'vinyl', 'confetti', 'film', 'tape', 'polaroid', 'vhs'],
    vizStyle: ['mirror', 'particles'],
  };

  // Free defaults (the app's own standards) a running trial falls back to.
  // The keys are the settings keys in app.js.
  const FREE_DEFAULTS = {
    theme: 'nacht',
    background: 'none',
    lyricsEffect: 'pop',
    vizStyle: 'radial',
  };

  // Ko-fi hint: after 10 hours of listening, at most once in 30 days.
  const HINT_SECS = 10 * 60 * 60;
  const HINT_GAP_MS = 30 * DAY;

  const HOWS = ['code', 'free', 'legacy'];

  function normalize(value) {
    return String(value || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 64);
  }

  function checkCode(value) {
    const wanted = normalize(value);
    return wanted.length > 0 && CODES.some((code) => normalize(code) === wanted);
  }

  function stamp(value) {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  function at(now) {
    return Number.isFinite(now) ? now : Date.now();
  }

  function isExtra(kind, id) {
    const list = LOCKED[kind];
    return Array.isArray(list) && list.includes(String(id));
  }

  /* --- single extras with their own code ------------------------------ */

  function itemKey(kind, id) {
    return `${String(kind)}:${String(id)}`;
  }

  // Is this extra open only through its own code (never the trial, never the
  // public supporter code)?
  function itemOnly(kind, id) {
    return ITEM_CODES.some((entry) => entry.items.some((item) => item.kind === kind && item.id === String(id)));
  }

  // The matching entry for a typed code, or null.
  function itemCode(value) {
    const wanted = normalize(value);
    if (!wanted) return null;
    return ITEM_CODES.find((entry) => normalize(entry.code) === wanted) || null;
  }

  function unlockedItems(state) {
    const list = state && Array.isArray(state.items) ? state.items : [];
    return list.filter((key) => typeof key === 'string' && key.length > 0 && key.length <= 64);
  }

  function hasItem(state, kind, id) {
    return unlockedItems(state).includes(itemKey(kind, id));
  }

  // New state with the code's items added; null when the code is unknown.
  function grant(state, value, now) {
    const entry = itemCode(value);
    if (!entry) return null;
    const base = clean(state) || fresh(now);
    const keys = unlockedItems(base);
    entry.items.forEach((item) => {
      const key = itemKey(item.kind, item.id);
      if (!keys.includes(key)) keys.push(key);
    });
    return Object.assign({}, base, { items: keys.slice(0, 32) });
  }

  // Open exactly one ordinary extra (the achievement key path). Item-only
  // extras keep their own code and are refused here.
  function grantExtra(state, kind, id, now) {
    if (!isExtra(kind, id) || itemOnly(kind, id)) return null;
    const base = clean(state) || fresh(now);
    const keys = unlockedItems(base);
    const key = itemKey(kind, id);
    if (!keys.includes(key)) keys.push(key);
    return Object.assign({}, base, { items: keys.slice(0, 32) });
  }

  // True while a trial runs (only for profiles that are not unlocked).
  function inTrial(state, now) {
    return Boolean(state && !state.unlocked && stamp(state.trialUntil) > at(now));
  }

  // Whole days left, rounded up (1 on the last day), 0 without a trial.
  function trialDaysLeft(state, now) {
    if (!inTrial(state, now)) return 0;
    return Math.max(1, Math.ceil((state.trialUntil - at(now)) / DAY));
  }

  function isLocked(kind, id, state, now) {
    if (itemOnly(kind, id)) return !hasItem(state, kind, id);
    // An extra can also be opened on its own – achievements hand out single
    // keys. `items` already survives the trial reset and backups.
    if (hasItem(state, kind, id)) return false;
    if (state && state.unlocked) return false;
    if (inTrial(state, now)) return false;
    return isExtra(kind, id);
  }

  function lockedCount() {
    return Object.values(LOCKED).reduce((sum, list) => sum + list.length, 0);
  }

  function clean(stored) {
    if (!stored || typeof stored !== 'object' || Array.isArray(stored) || typeof stored.unlocked !== 'boolean') return null;
    return {
      unlocked: stored.unlocked,
      how: stored.unlocked && HOWS.includes(stored.how) ? stored.how : '',
      at: stamp(stored.at),
      trialUntil: stamp(stored.trialUntil),
      trialReset: stored.trialReset === true,
      trialNotice: stored.trialNotice === true,
      items: unlockedItems(stored).slice(0, 32),
    };
  }

  function fresh(now) {
    return { unlocked: false, how: '', at: 0, trialUntil: at(now) + TRIAL_MS, trialReset: false, trialNotice: false, items: [] };
  }

  // No record yet: a fresh profile starts with the 7-day trial, an existing
  // one keeps everything it had (Bestandsschutz). A locked record without a
  // trial (1.27.0, or the mobile first start) gets the trial once.
  function initial(stored, firstRun, now) {
    const known = clean(stored);
    if (known) {
      if (!known.unlocked && !known.trialUntil) return Object.assign(known, { trialUntil: at(now) + TRIAL_MS, trialReset: false, trialNotice: false });
      return known;
    }
    if (firstRun) return fresh(now);
    return { unlocked: true, how: 'legacy', at: Number(now) || 0, trialUntil: 0, trialReset: false, trialNotice: false, items: [] };
  }

  function unlock(how, now, state) {
    const base = clean(state) || {};
    return Object.assign({}, base, {
      unlocked: true,
      how: HOWS.includes(how) ? how : 'code',
      at: Number(now) || 0,
      trialUntil: 0,
      trialReset: false,
      trialNotice: false,
      items: unlockedItems(base).slice(0, 32),
    });
  }

  // The trial ran out and the active extras have not been reset yet.
  function trialExpired(state, now) {
    return Boolean(state && !state.unlocked && stamp(state.trialUntil) > 0 && at(now) >= state.trialUntil && !state.trialReset);
  }

  // Settings patch that swaps every active locked extra for its free default.
  // `state` (optional) keeps extras that carry their own code and were granted.
  function resetPlan(settings, state) {
    const patch = {};
    const current = settings && typeof settings === 'object' ? settings : {};
    Object.keys(FREE_DEFAULTS).forEach((key) => {
      if (isExtra(key, current[key]) && !hasItem(state, key, current[key])) patch[key] = FREE_DEFAULTS[key];
    });
    return patch;
  }

  function markTrialReset(state) {
    return Object.assign({}, state, { trialReset: true });
  }

  // The friendly "your 7 days are over" card is still owed.
  function trialNoticeDue(state) {
    return Boolean(state && !state.unlocked && state.trialReset && !state.trialNotice);
  }

  function markTrialNotice(state) {
    return Object.assign({}, state, { trialNotice: true });
  }

  /* --- Ko-fi hint after 10 hours -------------------------------------- */

  function cleanHint(stored) {
    const hint = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    return { at: stamp(hint.at), off: hint.off === true };
  }

  // Pure decision; the app adds "never in the smoke test, never on the first start".
  function hintDue(stored, listenedSecs, now) {
    const hint = cleanHint(stored);
    if (hint.off) return false;
    if (!(Number(listenedSecs) >= HINT_SECS)) return false;
    return !hint.at || at(now) - hint.at >= HINT_GAP_MS;
  }

  function hintShown(stored, now) {
    return Object.assign(cleanHint(stored), { at: at(now) });
  }

  function hintOff(stored) {
    return Object.assign(cleanHint(stored), { off: true });
  }

  window.CMSupporter = {
    CODE,
    CODES,
    ITEM_CODES,
    LOCKED,
    FREE_DEFAULTS,
    TRIAL_DAYS,
    TRIAL_MS,
    HINT_SECS,
    HINT_GAP_MS,
    normalize,
    checkCode,
    isExtra,
    itemKey,
    itemOnly,
    itemCode,
    unlockedItems,
    hasItem,
    grant,
    grantExtra,
    isLocked,
    inTrial,
    trialDaysLeft,
    lockedCount,
    initial,
    unlock,
    trialExpired,
    resetPlan,
    markTrialReset,
    trialNoticeDue,
    markTrialNotice,
    cleanHint,
    hintDue,
    hintShown,
    hintOff,
  };
})();
