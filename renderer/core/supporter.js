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

  // 2.12: giveaway packs. Their codes are random (GW-XXXX-XXXX-XXXX-XXXX)
  // and only their salted SHA-256 hashes ship in core/gift-codes.js, so the
  // source does not reveal a working code. The operator hands them out for
  // free (streams, Discord giveaways) – never for money. Like the item codes
  // above they are never part of the trial or the public supporter code.
  const GIFT_PACKS = [
    {
      id: 'gold',
      name: 'Gold-Paket',
      nameEn: 'Gold pack',
      items: [
        { kind: 'playerSkin', id: 'gold' },
        { kind: 'appIcon', id: 'gold' },
        { kind: 'avatarFrame', id: 'gold' },
        { kind: 'cardDesign', id: 'gold' },
      ],
    },
    { id: 'diamond', name: 'Diamant-Rahmen', nameEn: 'Diamond frame', items: [{ kind: 'avatarFrame', id: 'diamond' }] },
    // 2.15: three more themed packs – each a theme, a player skin, an app
    // icon, an avatar frame and a share-card design. Static looks only (the
    // holo frame turns slowly like the rainbow one; nothing else animates).
    {
      id: 'holo',
      name: 'Holo-Paket',
      nameEn: 'Holo pack',
      items: [
        { kind: 'theme', id: 'holo' },
        { kind: 'playerSkin', id: 'holo' },
        { kind: 'appIcon', id: 'holo' },
        { kind: 'avatarFrame', id: 'holo' },
        { kind: 'cardDesign', id: 'holo' },
      ],
    },
    {
      id: 'ember',
      name: 'Glut-Paket',
      nameEn: 'Ember pack',
      items: [
        { kind: 'theme', id: 'ember' },
        { kind: 'playerSkin', id: 'ember' },
        { kind: 'appIcon', id: 'ember' },
        { kind: 'avatarFrame', id: 'ember' },
        { kind: 'cardDesign', id: 'ember' },
      ],
    },
    {
      id: 'galaxy',
      name: 'Galaxie-Paket',
      nameEn: 'Galaxy pack',
      items: [
        { kind: 'theme', id: 'galaxy' },
        { kind: 'playerSkin', id: 'galaxy' },
        { kind: 'appIcon', id: 'galaxy' },
        { kind: 'avatarFrame', id: 'galaxy' },
        { kind: 'cardDesign', id: 'galaxy' },
      ],
    },
    // Opens every supporter extra for good, like the public code.
    { id: 'vip', name: 'Alle Supporter-Extras', nameEn: 'All supporter extras', items: [], unlockAll: true },
  ];
  // 2.15: the big prize – every pack above in one code (not the VIP extras).
  GIFT_PACKS.splice(GIFT_PACKS.length - 1, 0, {
    id: 'collector',
    name: 'Sammler-Paket',
    nameEn: 'Collector pack',
    items: GIFT_PACKS.filter((pack) => !pack.unlockAll)
      .flatMap((pack) => pack.items)
      .filter((item, index, all) => all.findIndex((other) => other.kind === item.kind && other.id === item.id) === index),
  });
  const GIFT_SALT = 'cleanmusic-gift-v1:';
  const GIFT_PREFIX = 'GW';
  const GIFT_LENGTH = 16;
  const GIFT_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford Base32

  // 2.12: seasonal extras are free for everybody while their season runs
  // (local date, both days included) and an ordinary extra afterwards.
  const SEASONS = [
    {
      id: 'winter',
      name: 'Winter',
      nameEn: 'Winter',
      from: [12, 1],
      to: [1, 6],
      items: [
        { kind: 'theme', id: 'frost' },
        { kind: 'background', id: 'snow' },
        { kind: 'lyricsEffect', id: 'snowglobe' },
        { kind: 'vizStyle', id: 'crystal' },
        { kind: 'appIcon', id: 'frost' },
        { kind: 'avatarFrame', id: 'frost' },
        { kind: 'cardDesign', id: 'frost' },
      ],
    },
  ];

  const LOCKED = {
    theme: ['synthwave', 'ozean', 'sonnenuntergang', 'terminal', 'gold', 'kirschbluete', 'frost', 'holo', 'ember', 'galaxy'],
    background: ['lava', 'waves', 'synthwave', 'nebula', 'rain', 'custom', 'fv', 'snow'],
    lyricsEffect: ['neon', 'wave', 'typer', 'zoom', 'lyricvideo', 'poster', 'brush', 'cinema', 'glitch', 'collage', 'synthwave', 'comic', 'cards', 'revolt', 'story', 'diary', 'news', 'terminal', 'tunnel', 'chat', 'aurora', 'concert', 'swiss', 'inferno', 'warp', 'vinyl', 'confetti', 'film', 'tape', 'polaroid', 'vhs', 'snowglobe', 'reels', 'phone', 'drive', 'arcade', 'aquarium'],
    vizStyle: ['mirror', 'particles', 'spiral', 'pixel', 'ring', 'starfield', 'crystal'],
    // 2.12: player skins, app icons, avatar frames and share-card designs.
    playerSkin: ['glass', 'cassette', 'radio', 'gold', 'holo', 'ember', 'galaxy'],
    appIcon: ['neon', 'pixel', 'frost', 'gold', 'holo', 'ember', 'galaxy'],
    avatarFrame: ['neon', 'rainbow', 'frost', 'gold', 'diamond', 'holo', 'ember', 'galaxy'],
    cardDesign: ['neon', 'paper', 'frost', 'gold', 'holo', 'ember', 'galaxy'],
  };

  // Free defaults (the app's own standards) a running trial falls back to.
  // The keys are the settings keys in app.js.
  const FREE_DEFAULTS = {
    theme: 'nacht',
    background: 'none',
    lyricsEffect: 'pop',
    vizStyle: 'radial',
    playerSkin: 'default',
    appIcon: 'default',
    avatarFrame: 'none',
    cardDesign: 'theme',
  };

  const MAX_ITEMS = 64;

  // Ko-fi hint: after 10 hours of listening, at most once in 30 days.
  const HINT_SECS = 10 * 60 * 60;
  const HINT_GAP_MS = 30 * DAY;

  const HOWS = ['code', 'free', 'legacy', 'gift'];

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
    const match = (item) => item.kind === kind && item.id === String(id);
    return ITEM_CODES.some((entry) => entry.items.some(match)) || GIFT_PACKS.some((pack) => pack.items.some(match));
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
    return Object.assign({}, base, { items: keys.slice(0, MAX_ITEMS) });
  }

  /* --- giveaway codes (2.12) ------------------------------------------ */

  // The 16 code characters (without GW and dashes), typos forgiven like
  // Crockford Base32 does (O → 0, I/L → 1, U → V); '' when it is no gift code.
  function giftKey(value) {
    let text = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (text.length === GIFT_LENGTH + GIFT_PREFIX.length && text.startsWith(GIFT_PREFIX)) text = text.slice(GIFT_PREFIX.length);
    text = text.replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
    if (text.length !== GIFT_LENGTH) return '';
    return [...text].every((char) => GIFT_ALPHABET.includes(char)) ? text : '';
  }

  // GW-XXXX-XXXX-XXXX-XXXX for display and for the code tool.
  function formatGift(key) {
    const clean = giftKey(key);
    return clean ? `${GIFT_PREFIX}-${clean.match(/.{4}/g).join('-')}` : '';
  }

  // The text whose SHA-256 (hex, first 32 characters) is listed in gift-codes.js.
  function giftMessage(key) {
    return GIFT_SALT + key;
  }

  function giftPack(id) {
    return GIFT_PACKS.find((pack) => pack.id === id) || null;
  }

  // A small SHA-256 (UTF-8 in, hex out) so a code is checked the same way
  // everywhere – desktop, web, Android and the tests – without crypto.subtle.
  const SHA_K = [];
  const SHA_H = [];
  (function shaConstants() {
    let found = 0;
    for (let candidate = 2; found < 64; candidate += 1) {
      let prime = true;
      for (let divisor = 2; divisor * divisor <= candidate; divisor += 1) {
        if (candidate % divisor === 0) {
          prime = false;
          break;
        }
      }
      if (!prime) continue;
      if (found < 8) SHA_H[found] = (Math.pow(candidate, 1 / 2) * 4294967296) | 0;
      SHA_K[found] = (Math.pow(candidate, 1 / 3) * 4294967296) | 0;
      found += 1;
    }
  })();

  function ror(value, bits) {
    return (value >>> bits) | (value << (32 - bits));
  }

  function utf8Bytes(text) {
    if (typeof TextEncoder === 'function') return Array.from(new TextEncoder().encode(text));
    const binary = unescape(encodeURIComponent(text));
    return Array.from(binary, (char) => char.charCodeAt(0));
  }

  function sha256Hex(message) {
    const bytes = utf8Bytes(String(message));
    const bitLength = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const high = Math.floor(bitLength / 4294967296);
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((high >>> shift) & 255);
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((bitLength >>> shift) & 255);
    const hash = SHA_H.slice();
    const w = new Array(64);
    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let i = 0; i < 16; i += 1) {
        const j = offset + i * 4;
        w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
      }
      for (let i = 16; i < 64; i += 1) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = ror(x, 7) ^ ror(x, 18) ^ (x >>> 3);
        const s1 = ror(y, 17) ^ ror(y, 19) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = hash;
      for (let i = 0; i < 64; i += 1) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + w[i]) | 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((value, index) => {
        hash[index] = (hash[index] + value) | 0;
      });
    }
    return hash.map((value) => (value >>> 0).toString(16).padStart(8, '0')).join('');
  }

  // First 32 hex characters of SHA-256(GIFT_SALT + key) – the form in gift-codes.js.
  function giftHash(key) {
    return sha256Hex(giftMessage(key)).slice(0, 32);
  }

  // The pack a typed code opens (typos forgiven), or null.
  function giftFind(value, table) {
    const key = giftKey(value);
    return key ? giftLookup(giftHash(key), table) : null;
  }

  // The pack for a hashed code, or null. `table` = window.CM_GIFT_CODES.
  function giftLookup(hashHex, table) {
    const codes = table && table.codes && typeof table.codes === 'object' ? table.codes : {};
    const id = codes[String(hashHex || '').slice(0, 32).toLowerCase()];
    return typeof id === 'string' ? giftPack(id) : null;
  }

  function packOwned(state, pack) {
    if (!pack) return false;
    if (pack.unlockAll && !(state && state.unlocked)) return false;
    return pack.items.every((item) => hasItem(state, item.kind, item.id));
  }

  // New state with the pack's items (and, for the VIP pack, everything open).
  function grantPack(state, pack, now) {
    if (!pack) return null;
    let base = clean(state) || fresh(now);
    if (pack.unlockAll && !base.unlocked) base = unlock('gift', now, base);
    const keys = unlockedItems(base);
    pack.items.forEach((item) => {
      const key = itemKey(item.kind, item.id);
      if (!keys.includes(key)) keys.push(key);
    });
    return Object.assign({}, base, { items: keys.slice(0, MAX_ITEMS) });
  }

  /* --- seasonal extras (2.12) ----------------------------------------- */

  function seasonOf(kind, id) {
    return SEASONS.find((season) => season.items.some((item) => item.kind === kind && item.id === String(id))) || null;
  }

  function seasonRuns(season, now) {
    if (!season) return false;
    const date = new Date(at(now));
    const day = (date.getMonth() + 1) * 100 + date.getDate();
    const from = season.from[0] * 100 + season.from[1];
    const to = season.to[0] * 100 + season.to[1];
    return from <= to ? day >= from && day <= to : day >= from || day <= to;
  }

  function inSeason(kind, id, now) {
    return seasonRuns(seasonOf(kind, id), now);
  }

  // Open exactly one ordinary extra (the achievement key path). Item-only
  // extras keep their own code and are refused here.
  function grantExtra(state, kind, id, now) {
    if (!isExtra(kind, id) || itemOnly(kind, id)) return null;
    const base = clean(state) || fresh(now);
    const keys = unlockedItems(base);
    const key = itemKey(kind, id);
    if (!keys.includes(key)) keys.push(key);
    return Object.assign({}, base, { items: keys.slice(0, MAX_ITEMS) });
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
    if (inSeason(kind, id, now)) return false;
    if (state && state.unlocked) return false;
    if (inTrial(state, now)) return false;
    return isExtra(kind, id);
  }

  // Extras the public code (and the trial) opens – the gift-only and
  // single-code items are not part of it.
  function lockedCount() {
    return Object.entries(LOCKED).reduce((sum, [kind, list]) => sum + list.filter((id) => !itemOnly(kind, id)).length, 0);
  }

  // Every extra that only a code of its own opens (giveaway packs, item codes).
  function giftOnlyCount() {
    return Object.entries(LOCKED).reduce((sum, [kind, list]) => sum + list.filter((id) => itemOnly(kind, id)).length, 0);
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
      items: unlockedItems(stored).slice(0, MAX_ITEMS),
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
      items: unlockedItems(base).slice(0, MAX_ITEMS),
    });
  }

  /* --- account (2.19): unlocked extras on every device of an account ----- */

  /** What belongs to the account; the trial is a matter of each device. */
  function shared(state) {
    const base = clean(state);
    if (!base || (!base.unlocked && !base.items.length)) return null;
    return { unlocked: base.unlocked, how: base.how, at: base.at, items: base.items.slice().sort() };
  }

  /** Adds what another device unlocked, never takes anything away. null = nothing new. */
  function join(state, other) {
    const base = clean(state);
    const add = clean(Object.assign({}, other));
    if (!base || !add) return null;
    const items = Array.from(new Set(base.items.concat(add.items))).slice(0, MAX_ITEMS);
    const open = add.unlocked && !base.unlocked;
    if (!open && items.length === base.items.length) return null;
    return Object.assign(open ? unlock(add.how, add.at, base) : base, { items });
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

  // A season ended: active seasonal extras that are locked again fall back to
  // their free default (only on profiles without the code or a trial).
  function seasonPlan(settings, state, now) {
    const patch = {};
    const current = settings && typeof settings === 'object' ? settings : {};
    Object.keys(FREE_DEFAULTS).forEach((key) => {
      const value = current[key];
      if (seasonOf(key, value) && isLocked(key, value, state, now)) patch[key] = FREE_DEFAULTS[key];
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
    GIFT_PACKS,
    GIFT_SALT,
    GIFT_PREFIX,
    GIFT_ALPHABET,
    SEASONS,
    MAX_ITEMS,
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
    giftKey,
    formatGift,
    giftMessage,
    giftPack,
    sha256Hex,
    giftHash,
    giftFind,
    giftLookup,
    packOwned,
    grantPack,
    seasonOf,
    seasonRuns,
    inSeason,
    seasonPlan,
    isLocked,
    inTrial,
    trialDaysLeft,
    lockedCount,
    giftOnlyCount,
    initial,
    unlock,
    shared,
    join,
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
