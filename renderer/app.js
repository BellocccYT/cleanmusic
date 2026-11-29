'use strict';

/* ------------------------------------------------------------------ *
 * CleanMusic – renderer
 * ------------------------------------------------------------------ */

(function () {
  const SERVICES = Array.isArray(window.CM_SERVICES) ? window.CM_SERVICES : [];

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  // Pure helpers live in renderer/core/text.js (loaded before this file).
  const CMText = window.CMText;
  if (!CMText) throw new Error('renderer/core/text.js fehlt');
  const {
    esc,
    fmtTime,
    fmtLong,
    fmtSize,
    formatList,
    uid,
    normKey,
    matchKey,
    shuffled,
    primaryArtist,
    todayKey,
    greetingKey,
    stringSeed,
    seededShuffle,
  } = CMText;

  // Interface language (renderer/core/i18n.js + renderer/i18n/*.js).
  // German is the source language; English falls back to German per key.
  const CMI18n = window.CMI18n;
  if (!CMI18n) throw new Error('renderer/core/i18n.js fehlt');
  const t = CMI18n.t;

  const CMStorage = window.CMStorage;
  if (!CMStorage) throw new Error('renderer/core/storage.js fehlt');
  const { readJSON, writeJSON } = CMStorage;

  const CMQueue = window.CMQueue;
  if (!CMQueue) throw new Error('renderer/audio/queue.js fehlt');
  const { queueGroup } = CMQueue;

  const CMVolume = window.CMVolume;
  if (!CMVolume) throw new Error('renderer/audio/volume.js fehlt');

  const CMPlayback = window.CMPlayback;
  if (!CMPlayback) throw new Error('renderer/audio/playback.js fehlt');

  const CMQueueSlice = window.CMQueueSlice;
  if (!CMQueueSlice) throw new Error('renderer/audio/queue-slice.js fehlt');

  const CMPersist = window.CMPersist;
  if (!CMPersist) throw new Error('renderer/core/persist.js fehlt');
  const { STORAGE } = CMPersist;

  const CMState = window.CMState;
  if (!CMState) throw new Error('renderer/core/state.js fehlt');

  const CMCollection = window.CMCollection;
  if (!CMCollection) throw new Error('renderer/core/collection.js fehlt');

  const CMStats = window.CMStats;
  if (!CMStats) throw new Error('renderer/core/stats.js fehlt');

  const CMEntries = window.CMEntries;
  if (!CMEntries) throw new Error('renderer/core/entries.js fehlt');
  // Entry shape: one object for every playable thing. Bound here, before
  // `state` is built – restoreRecs() needs migrateEntry/validEntry at once
  // (otherwise a stored recs list crashes app.js: temporal dead zone).
  const {
    previewEntry,
    pluginEntry,
    migrateEntry,
    ncsEntry,
    classicEntry,
    openverseEntry,
    licenseKey,
    licenseCategory,
    localEntry,
    radioEntry,
    storable,
    validEntry,
    KINDS: ENTRY_KINDS,
    FIELDS: ENTRY_FIELDS,
  } = CMEntries;

  const CMTaste = window.CMTaste;
  if (!CMTaste) throw new Error('renderer/core/taste.js fehlt');

  const CMMixes = window.CMMixes;
  if (!CMMixes) throw new Error('renderer/core/mixes.js fehlt');

  const CMStudio = window.CMStudio || null;

  const ICONS = {
    search:
      '<svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>',
    folder:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"></path></svg>',
    spark:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6L12 3Z"></path></svg>',
    play:
      '<svg class="ic fill" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"></path></svg>',
    radio:
      '<svg class="ic" viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="11" rx="2"></rect><path d="M7 14h.01"></path><path d="M10.5 14h.01"></path><path d="M14 14h.01"></path><path d="M3 9l14-5"></path></svg>',
    service:
      '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"></circle><path d="M4 12h16"></path><path d="M12 4a14 14 0 0 1 0 16"></path><path d="M12 4a14 14 0 0 0 0 16"></path></svg>',
    heart:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M12 20.2s-7.2-4.4-9.2-8.9C1.5 8.1 3.4 4.6 6.9 4.6c2.2 0 3.9 1.3 5.1 3 1.2-1.7 2.9-3 5.1-3 3.5 0 5.4 3.5 4.1 6.7-2 4.5-9.2 8.9-9.2 8.9Z"></path></svg>',
    lock:
      '<svg class="ic" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path></svg>',
    info:
      '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v6"></path><path d="M12 7h.01"></path></svg>',
    clock:
      '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>',
    like:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M7 10v10H4V10h3Z"></path><path d="M7 10l4-7c1.4 0 2.4 1 2.4 2.4V9h5.1a2 2 0 0 1 2 2.4l-1.2 6A2.5 2.5 0 0 1 16.8 20H7"></path></svg>',
    dislike:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M7 14V4H4v10h3Z"></path><path d="M7 14l4 7c1.4 0 2.4-1 2.4-2.4V15h5.1a2 2 0 0 0 2-2.4l-1.2-6A2.5 2.5 0 0 0 16.8 4H7"></path></svg>',
    plus:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>',
    queueNext:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M4 7h9"></path><path d="M4 12h9"></path><path d="M4 17h5"></path><path d="M15 9.5v9l6-4.5z"></path></svg>',
    list:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M4 6h11"></path><path d="M4 11h11"></path><path d="M4 16h6"></path><path d="M18 18.5V8l3-1"></path><circle cx="16" cy="18.5" r="2"></circle></svg>',
    shuffle:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M16 3h5v5"></path><path d="M4 20 21 3"></path><path d="M21 16v5h-5"></path><path d="M15 15l6 6"></path><path d="M4 4l5 5"></path></svg>',
    edit:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"></path><path d="M13.5 6.5l4 4"></path></svg>',
    trash:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M4 7h16"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M6 7l1 13h10l1-13"></path><path d="M9 7V4h6v3"></path></svg>',
    close:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12"></path><path d="M18 6 6 18"></path></svg>',
    grip:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M9 6h.01"></path><path d="M15 6h.01"></path><path d="M9 12h.01"></path><path d="M15 12h.01"></path><path d="M9 18h.01"></path><path d="M15 18h.01"></path></svg>',
    plug:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M9 3v5"></path><path d="M15 3v5"></path><path d="M6 8h12v3a6 6 0 0 1-12 0V8Z"></path><path d="M12 17v4"></path></svg>',
    refresh:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"></path><path d="M4 4v4h4"></path><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"></path><path d="M20 20v-4h-4"></path></svg>',
    scissors:
      '<svg class="ic" viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M20 4 8.1 15.9"></path><path d="M14.5 14.5 20 20"></path><path d="M8.1 8.1 12 12"></path></svg>',
    expand:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M15 3h6v6"></path><path d="M9 21H3v-6"></path><path d="M21 3l-7 7"></path><path d="M3 21l7-7"></path></svg>',
    bolt:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"></path></svg>',
    star:
      '<svg class="ic" viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"></path></svg>',
    wave:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M2 12h2l2-6 3 12 3-15 3 18 3-12 2 6h2"></path></svg>',
    note:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>',
    download:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M12 4v11"></path><path d="m7 10 5 5 5-5"></path><path d="M5 20h14"></path></svg>',
    file:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path><path d="M14 3v5h5"></path><path d="M10 13.5v4l3.5-2z"></path></svg>',
    copy:
      '<svg class="ic" viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
    discord:
      '<svg class="ic" viewBox="0 0 24 24"><path d="M8 7.5c2.6-.9 5.4-.9 8 0"></path><path d="M7 16.5c3.2 1.2 6.8 1.2 10 0"></path><path d="M6.5 6.5 5 9c-1.2 2.8-1.6 5.6-1 8.5 1.5 1.2 3 1.9 4.5 2.2l1-2"></path><path d="m17.5 6.5 1.5 2.5c1.2 2.8 1.6 5.6 1 8.5-1.5 1.2-3 1.9-4.5 2.2l-1-2"></path><circle cx="9.5" cy="12.5" r="1"></circle><circle cx="14.5" cy="12.5" r="1"></circle></svg>',
  };

  const PLAY_SVG = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"></path></svg>';
  const EQ = '<span class="eq"><span></span></span>';

  const RADIO_TAGS = [
    ['pop', 'Pop'],
    ['rock', 'Rock'],
    ['electronic', 'Electronic'],
    ['jazz', 'Jazz'],
    ['classical', 'Klassik'],
    ['hip hop', 'Hip-Hop'],
    ['chillout', 'Chillout'],
    ['techno', 'Techno'],
    ['house', 'House'],
    ['metal', 'Metal'],
    ['country', 'Country'],
    ['schlager', 'Schlager'],
    ['news', 'News'],
    ['80s', '80s'],
    ['90s', '90s'],
  ];

  const FIRST_RUN = (() => {
    try {
      return [STORAGE.settings, STORAGE.collection, STORAGE.library].every((key) => localStorage.getItem(key) === null);
    } catch {
      return false;
    }
  })();

  const RECS_MAX_AGE = 6 * 60 * 60 * 1000;


  // Smart playlists ("Rezepte"): the rules are stored on the playlist and the
  // items are rebuilt from music that is already on the device. No network.
  // The pure part (rules, filters, interleaving, refresh) lives in
  // renderer/core/recipes.js (window.CMRecipes, tested in test/recipes.test.js).
  const RECIPES = window.CMRecipes;
  const SMART_SOURCES = RECIPES.SOURCES;
  const SMART_DAYS = RECIPES.DAYS;
  const SMART_LIMIT_MIN = RECIPES.LIMIT_MIN;
  const SMART_LIMIT_MAX = RECIPES.LIMIT_MAX;

  const bridge = window.cm || {
    pickFolder: async () => {
      toast('Ordner-Auswahl gibt es nur in der Desktop-App.');
      return null;
    },
    openExternal: async (url) => {
      window.open(url, '_blank', 'noopener');
      return true;
    },
    getInfo: async () => ({ platform: 'browser', widevine: null }),
    clearServiceData: async () => false,
    openMusickit: async () => toast('MusicKit gibt es nur in der Desktop-App.'),
    spotifyPlaylistLink: async () => ({ error: t('mobile.desktopOnly') }),
    pluginPlaylist: async () => ({ name: '', items: [], error: t('mobile.desktopOnly') }),
    playlistImportFile: async () => ({ error: t('mobile.desktopOnly') }),
    playlistMatch: async () => ({ matches: [] }),
    searchCatalog: async () => ({
      tracks: [],
      errors: [{ source: 'Suche', message: t('mobile.desktopOnly') }],
      sources: null,
    }),
    topTracks: async () => ({ tracks: [], errors: [] }),
    radioStations: async () => ({
      stations: [],
      error: 'Radio gibt es nur in der Desktop-App.',
    }),
    refreshPreview: async () => ({ url: null }),
    recommendations: async () => ({ tracks: [], videos: [], seeds: [], errors: [] }),
    pluginsList: async () => ({ dirs: [], plugins: [] }),
    pluginSetEnabled: async () => ({ dirs: [], plugins: [] }),
    pluginAction: async () => ({ dirs: [], plugins: [], error: t('mobile.desktopOnly') }),
    pluginOpenFolder: async () => ({ dir: null, error: t('mobile.desktopOnly') }),
    pluginSearch: async () => ({ results: [], error: t('mobile.desktopOnly') }),
    pluginResolve: async () => ({ ok: false, error: t('mobile.desktopOnly') }),
    pluginMatch: async () => ({ ok: false, error: t('mobile.desktopOnly') }),
    creatorPlaylist: async () => ({ tracks: [], error: t('mobile.desktopOnly') }),
    creatorOpenverse: async () => ({ items: [], more: false, error: t('mobile.desktopOnly') }),
    copyText: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    },
    discordGet: async () => ({ config: { enabled: false, clientId: '', showArtwork: true }, status: {} }),
    discordSet: async () => ({ config: { enabled: false, clientId: '', showArtwork: true }, status: {} }),
    discordUpdate: () => {},
    onDiscordStatus: () => {},
    miniOpen: async () => false,
    taskbarGet: async () => ({ progress: true }),
    taskbarSet: async () => ({ progress: true }),
    shortcutsGet: async () => ({ enabled: false, registered: [] }),
    shortcutsSet: async () => ({ enabled: false, registered: [] }),
    loginGet: async () => ({ enabled: false }),
    loginSet: async () => ({ enabled: false, supported: false }),
    remoteGet: async () => ({ enabled: false, port: 4790, url: '', qr: '' }),
    remoteSet: async () => ({ enabled: false }),
    remoteRotate: async () => ({ enabled: false }),
    diagnosticCopy: async () => '',
    diagnosticError: () => {},
    diagnosticState: () => {},
    backupFolderPick: async () => null,
    backupAutoSave: async () => ({ error: t('mobile.desktopOnly') }),
    projectCreditsSave: async () => ({ error: t('mobile.desktopOnly') }),
    savePng: async () => ({ error: t('mobile.desktopOnly') }),
    copyPng: async () => false,
    liveBgPick: async () => ({ canceled: true }),
    liveBgGet: async () => ({ url: '', kind: '', missing: false }),
  };

  const supportsWebview = bridge.isElectron === true;

  const state = {
    view: 'home',
    currentService: null,
    currentPlaylist: null,
    query: '',
    views: new Map(),
    info: null,
    library: { tracks: [], entries: [], folder: null },
    search: { query: '', tracks: [], loading: false, errors: [], sources: null },
    charts: { tracks: [], loading: false, loaded: false, errors: [] },
    releases: { tracks: [], loading: false, loaded: false, error: null },
    pluginCharts: { pluginId: null, items: [], loading: false, loaded: false, error: null },
    trend: 'charts', // 'charts' | 'releases' on the home page
    radio: { stations: [], entries: [], loading: false, loaded: false, error: null, tag: '', query: '' },
    plugins: { list: [], dirs: [], loading: false, loaded: false },
    pluginSearch: { pluginId: null, query: '', results: [], loading: false, error: null },
    recs: Object.assign(
      { tracks: [], seeds: [], loading: false, loaded: false, error: null, seedKey: '', at: 0 },
      restoreRecs()
    ),
    taste: loadTaste(),
    queue: { items: [], index: -1, kind: 'local', upcoming: -1 },
    nowMode: null,
    nowLabel: null,
    retry: null,
    favFilter: 'all',
    favQuery: '',      // search inside favourites (not stored)
    favSort: 'custom', // custom | added | title | artist – view only
    historyQuery: '', // search inside the listening history (not stored)
    queueQuery: '',   // search inside the queue (not stored)
    selection: { listKey: '', ids: new Set(), anchor: -1 }, // multi-select in song lists
    showRemaining: false, // player time shows time left instead of total duration
    playlistQuery: '', // search inside the open playlist (not stored)
    creator: {
      tab: 'ncs',
      category: { foryou: 'mix', ncs: 'top', classics: 'lustig', sfx: 'whoosh', games: 'retro', free: 'cinematic', youtube: 'gaming' },
      query: { sfx: '', games: '', free: '', youtube: '' },
      tempo: 'all',
      lists: {},
    },
    credits: (readJSON(STORAGE.credits, []) || []).filter(
      (item) => item && typeof item.id === 'string' && typeof item.credit === 'string'
    ),
    discord: { config: { enabled: false, clientId: '', showArtwork: true }, status: {} },
    remote: { enabled: false, port: 4790, requestedPort: 4790, url: '', qr: '', ip: '', error: null },
    globalShortcuts: { enabled: false, registered: [], conflict: null },
    taskbarProgress: true,
    startOnLogin: false,
    fullscreen: false,
    collection: loadCollection(),
    later: (readJSON(STORAGE.later, []) || [])
      .filter((entry) => validEntry(entry))
      .map((entry) => migrateEntry(entry))
      .slice(0, 200),
    laterQuery: '',
    matches: readJSON(STORAGE.matches, {}) || {},
    playback: CMPlayback.normalize(readJSON(STORAGE.playback, {})),
    settings: CMState.normalizeSettings(readJSON(STORAGE.settings, {})),
    resume: window.CMResume ? window.CMResume.prune(readJSON(STORAGE.resume, [])) : [],
    searches: (readJSON(STORAGE.searches, []) || []).filter((item) => typeof item === 'string').slice(0, 8),
    session: loadSession(),
  };

  // 0.5.0 settings → plugin settings.
  if (state.settings.ytFull === false) state.settings.fullTracks = false;
  delete state.settings.ytFull;
  delete state.settings.ytdlp;

  // Store foundation (2.0 Phase 1): wraps `state` by reference so old reads keep
  // working; new code uses store.set/patch + subscribers (see core/state.js).
  const store = CMState.createStore(state);
  // First slice on the store: all queue list changes (see audio/queue-slice.js).
  const queueSlice = CMQueueSlice.create(store);

  const audio = $('#audio');
  let favIds = new Set(state.collection.favorites.map((entry) => entry.id));
  let toastTimer = null;
  let searchRequestId = 0;
  let pluginSearchRequestId = 0;
  let playToken = 0;
  let pendingSeek = null; // { token, at } – one-shot seek for a restored session
  let prefetchTimer = null;
  let recsTimer = null;
  let serviceMenuEntry = null;
  let ctxEntries = [];
  let drag = null;
  // Diagnosis: the last playback failures and the skip guard (max 3 in a row).
  const playbackProblems = [];
  let failedPlayToken = 0;
  const failGuard = { streak: 0, token: 0, timer: null };

  /* ---------------------------------------------------------------- *
   * Helpers
   * ---------------------------------------------------------------- */

  function toast(message, options = {}) {
    const el = $('#toast');
    if (!el) return;
    clearTimeout(toastTimer);
    const action = options.action && typeof options.onAction === 'function' ? options.action : '';
    if (action) {
      el.innerHTML = `<span class="toast-text">${esc(message)}</span><button type="button" class="toast-action">${esc(
        action
      )}</button>`;
      const button = el.querySelector('.toast-action');
      if (button) {
        button.addEventListener('click', () => {
          el.classList.remove('show');
          clearTimeout(toastTimer);
          options.onAction();
        });
      }
      toastTimer = setTimeout(() => el.classList.remove('show'), options.duration || 6500);
    } else {
      el.textContent = message;
      toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
    }
    el.classList.add('show');
  }

  function serviceById(id) {
    return SERVICES.find((service) => service.id === id) || null;
  }

  // Service descriptions are content data in services.js; `note` is German,
  // `noteEn` the English counterpart.
  function serviceNote(service) {
    return CMI18n.lang() === 'en' && service.noteEn ? service.noteEn : service.note;
  }

  function saveSettings() {
    writeJSON(STORAGE.settings, state.settings);
    syncDiagnosticState();
    store.notify();
  }

  function syncDiagnosticState() {
    if (!bridge.diagnosticState) return;
    const viz = window.CMVisualizer;
    const migration = window.CMMigrations ? window.CMMigrations.report() : null;
    const audioContext =
      viz && typeof viz.contextState === 'function' ? viz.contextState() : null;
    const chain = Boolean(viz && typeof viz.hasEngine === 'function' && viz.hasEngine());
    const analysing = Boolean(viz && typeof viz.isAnalysing === 'function' && viz.isAnalysing());
    bridge.diagnosticState({
      audioChain: chain,
      analysis: analysing ? (chain ? 'Audio-Kette' : 'captureStream') : 'keine',
      restricted: viz && typeof viz.restricted === 'function' ? viz.restricted() : 0,
      audioContext: audioContext ? audioContext.state : '',
      sampleRate: audioContext ? audioContext.sampleRate : 0,
      volume: CMVolume.percent(volumeLevel()),
      muted: Boolean(vol.muted),
      layout: state.settings.layout,
      schema: migration ? migration.to : 0,
      quarantined: migration && Array.isArray(migration.quarantined) ? migration.quarantined.length : 0,
      migration: migration ? migration.skipped || (migration.ran && migration.ran.length ? 'migriert' : '') : '',
      problems: playbackProblems.slice(-10),
    });
  }

  /* Data safety (2.0 Phase 2): tell the user once per start what
   * core/migrations.js had to do – nothing is said when all is well. */
  function reportMigrations() {
    const report = window.CMMigrations ? window.CMMigrations.report() : null;
    if (!report) return;
    if (report.skipped === 'newer-schema') {
      toast(t('tst.newerData'));
      return;
    }
    if (report.skipped === 'backup-failed') {
      toast(t('tst.backupFailed'));
    }
    const broken = Array.isArray(report.quarantined) ? report.quarantined : [];
    if (broken.length) {
      const names = formatList(broken.map((item) => item.label));
      toast(t('tst.damaged', { names }));
    }
  }

  function pluginById(id) {
    return state.plugins.list.find((plugin) => plugin.id === id) || null;
  }

  function isPluginReady(plugin) {
    return Boolean(plugin && plugin.enabled && plugin.loaded && plugin.status && plugin.status.ready);
  }

  function pluginReady(id) {
    return isPluginReady(pluginById(id));
  }

  function readyPlugins(capability) {
    return state.plugins.list.filter(
      (plugin) => isPluginReady(plugin) && (!capability || plugin.capabilities[capability])
    );
  }

  function anyPluginReady() {
    return readyPlugins().length > 0;
  }

  function searchPlugin() {
    return readyPlugins('search')[0] || null;
  }

  function matchPlugin() {
    return readyPlugins('match')[0] || null;
  }

  function fullMode() {
    return !roomPreviewOnly() && Boolean(matchPlugin()) && state.settings.fullTracks !== false;
  }

  function currentItem() {
    return state.queue.items[state.queue.index] || null;
  }

  /* ---------------------------------------------------------------- *
   * Entries – one shape for every playable thing
   * ---------------------------------------------------------------- */

  // Entry shape (renderer/core/entries.js): bound right after the module
  // check at the top – `state` below already needs migrateEntry/validEntry
  // (restoreRecs) while it is being built.

  /* ---------------------------------------------------------------- *
   * Collection: favourites + playlists
   * ---------------------------------------------------------------- */

  function normalizeSmartRules(raw) {
    return RECIPES.normalize(raw);
  }

  function loadCollection() {
    const raw = readJSON(STORAGE.collection, null) || {};
    const favorites = Array.isArray(raw.favorites)
      ? raw.favorites.map(migrateEntry).filter(validEntry)
      : [];
    const playlists = Array.isArray(raw.playlists)
      ? raw.playlists
          .filter((playlist) => playlist && typeof playlist.id === 'string')
          .map((playlist) => {
            const entry = {
              id: playlist.id,
              name: String(playlist.name || 'Playlist').slice(0, 80),
              createdAt: Number(playlist.createdAt) || Date.now(),
              updatedAt: Number(playlist.updatedAt) || Date.now(),
              // Preset key ("gaming:safe") when the playlist came from a template.
              preset: typeof playlist.preset === 'string' ? playlist.preset.slice(0, 80) : '',
              folderId: typeof playlist.folderId === 'string' ? playlist.folderId : '',
              items: Array.isArray(playlist.items)
                ? playlist.items.map(migrateEntry).filter(validEntry)
                : [],
            };
            // Smart playlists keep their rules; items are rebuilt from them.
            if (playlist.smart && typeof playlist.smart === 'object') {
              entry.smart = normalizeSmartRules(playlist.smart);
            }
            return entry;
          })
      : [];
    const folders = Array.isArray(raw.folders)
      ? raw.folders
          .filter((folder) => folder && typeof folder.id === 'string' && typeof folder.name === 'string')
          .map((folder) => ({
            id: folder.id,
            name: folder.name.slice(0, 60),
            createdAt: Number(folder.createdAt) || Date.now(),
          }))
      : [];

    return { favorites, playlists, folders };
  }

  // Local taste profile: explicit "mehr/weniger davon", plus skips. Nothing
  // leaves the device; only artist names are used for suggestions, as before.
  function loadTaste() {
    const raw = readJSON(STORAGE.taste, null) || {};
    const taste = { tracks: {}, artists: {}, skips: [], revision: 0 };

    ['tracks', 'artists'].forEach((kind) => {
      const rows = raw[kind] && typeof raw[kind] === 'object' ? raw[kind] : {};
      Object.keys(rows)
        .slice(0, 800)
        .forEach((key) => {
          const row = rows[key];
          if (!row || (row.value !== 1 && row.value !== -1)) return;
          const clean = { value: row.value, at: Number(row.at) || 0 };
          if (typeof row.n === 'string') clean.n = primaryArtist(row.n);
          if (typeof row.a === 'string') clean.a = row.a;
          if (typeof row.dz === 'string' || typeof row.dz === 'number') clean.dz = row.dz;
          taste[kind][key] = clean;
        });
    });

    taste.skips = (Array.isArray(raw.skips) ? raw.skips : [])
      .filter((row) => row && Number(row.at) && (row.a || row.t))
      .slice(-300)
      .map((row) => ({
        a: typeof row.a === 'string' ? row.a : '',
        t: typeof row.t === 'string' ? row.t : '',
        n: typeof row.n === 'string' ? primaryArtist(row.n) : '',
        dz: typeof row.dz === 'string' || typeof row.dz === 'number' ? row.dz : null,
        at: Number(row.at) || 0,
      }));

    taste.revision = Math.max(0, Number(raw.revision) || 0);
    return taste;
  }

  function persistCollection() {
    writeJSON(STORAGE.collection, state.collection);
  }

  function onCollectionChanged(what = {}) {
    favIds = new Set(state.collection.favorites.map((entry) => entry.id));
    persistCollection();
    renderLibraryNav();
    syncFavButtons();
    renderFavorites();
    if (state.currentPlaylist) renderPlaylist();
    invalidateMixes();
    renderHomeMixes();
    renderHomePlaylists();
    if (state.view === 'mixes') renderMixes();
    updateNowPlayingActions();
    updateStatusChips();
    if (what.favorites) scheduleRecsRefresh();
  }

  function toggleFavorite(entry) {
    if (!entry) return;

    if (CMCollection.isFavorite(state.collection.favorites, entry.id)) {
      const result = CMCollection.without(state.collection.favorites, entry.id);
      state.collection.favorites = result.list;
      toast(t('fav.removed', { title: entry.title }));
    } else {
      state.collection.favorites = CMCollection.prepend(
        state.collection.favorites,
        storable(Object.assign({}, entry, { addedAt: 0 }))
      );
      toast(t('fav.added', { title: entry.title }));
    }

    onCollectionChanged({ favorites: true });
  }

  function playlistById(id) {
    return state.collection.playlists.find((playlist) => playlist.id === id) || null;
  }

  function folderById(id) {
    return state.collection.folders.find((folder) => folder.id === id) || null;
  }

  function folderForPlaylist(playlist) {
    return playlist && playlist.folderId ? folderById(playlist.folderId) : null;
  }

  function createFolder(name) {
    const folder = {
      id: uid(),
      name: String(name || t('folder.defaultName')).trim().slice(0, 60) || t('folder.defaultName'),
      createdAt: Date.now(),
    };
    state.collection.folders.push(folder);
    onCollectionChanged({ playlists: true });
    return folder;
  }

  async function promptNewFolder(playlistId = '') {
    const name = await askText({
      title: t('folder.new'),
      text: t('folder.newText'),
      value: t('folder.defaultName'),
      confirm: t('folder.create'),
    });
    if (!name) return null;
    const folder = createFolder(name);
    if (playlistId) setPlaylistFolder(playlistId, folder.id, { quiet: true });
    toast(t('folder.created', { name: folder.name }));
    return folder;
  }

  function setPlaylistFolder(playlistId, folderId, options = {}) {
    const playlist = playlistById(playlistId);
    if (!playlist) return;
    const folder = folderId ? folderById(folderId) : null;
    if (folder) playlist.folderId = folder.id;
    else delete playlist.folderId;
    playlist.updatedAt = Date.now();
    onCollectionChanged({ playlists: true });
    if (!options.quiet) {
      toast(folder ? t('folder.assigned', { name: folder.name, playlist: playlist.name }) : t('folder.removed', { playlist: playlist.name }));
    }
  }

  async function renameFolder(id) {
    const folder = folderById(id);
    if (!folder) return;
    const name = await askText({
      title: t('folder.rename'),
      value: folder.name,
      confirm: t('folder.save'),
    });
    if (!name) return;
    folder.name = String(name).trim().slice(0, 60) || folder.name;
    onCollectionChanged({ playlists: true });
  }

  async function deleteFolder(id) {
    const folder = folderById(id);
    if (!folder) return;
    const ok = await askConfirm({
      title: t('folder.delete'),
      text: t('folder.deleteText', { name: folder.name }),
      confirm: t('folder.delete'),
      danger: true,
    });
    if (!ok) return;
    state.collection.folders = state.collection.folders.filter((item) => item.id !== id);
    state.collection.playlists.forEach((playlist) => {
      if (playlist.folderId === id) delete playlist.folderId;
    });
    onCollectionChanged({ playlists: true });
    toast(t('folder.deleted', { name: folder.name }));
  }

  function openPlaylistFolderMenu(anchor) {
    const playlist = playlistById(state.currentPlaylist);
    if (!playlist) return;
    hideMenus();
    const menu = $('#ctx-menu');
    if (!menu) return;
    const current = playlist.folderId || '';
    menu.innerHTML = `
      <div class="service-menu-label">${t('folder.assign')}</div>
      ${state.collection.folders
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, CMI18n.locale()))
        .map(
          (folder) => `<button class="service-menu-item" data-pl-folder="${esc(folder.id)}">
            <span class="menu-ic">${ICONS.folder}</span>
            <span class="menu-text">${esc(folder.name)}</span>
            ${folder.id === current ? '<span class="menu-count">✓</span>' : ''}
          </button>`
        )
        .join('')}
      <button class="service-menu-item" data-pl-folder="">
        <span class="menu-ic">${ICONS.list}</span>
        <span class="menu-text">${t('folder.none')}</span>
        ${current ? '' : '<span class="menu-count">✓</span>'}
      </button>
      <div class="menu-sep"></div>
      <button class="service-menu-item" data-pl-folder-new>
        <span class="menu-ic">${ICONS.plus}</span>
        <span class="menu-text">${t('folder.new')}</span>
      </button>`;
    positionMenu(menu, anchor);
  }

  function openFolderMenu(anchor, folderId) {
    const folder = folderById(folderId);
    if (!folder) return;
    hideMenus();
    const menu = $('#ctx-menu');
    if (!menu) return;
    menu.innerHTML = `
      <div class="service-menu-label">${esc(folder.name)}</div>
      <button class="service-menu-item" data-folder-rename="${esc(folder.id)}">
        <span class="menu-ic">${ICONS.edit}</span>
        <span class="menu-text">${t('folder.rename')}</span>
      </button>
      <button class="service-menu-item" data-folder-delete="${esc(folder.id)}">
        <span class="menu-ic">${ICONS.trash}</span>
        <span class="menu-text">${t('folder.delete')}</span>
      </button>`;
    positionMenu(menu, anchor);
  }

  function createPlaylist(name, preset = '', smart = null) {
    const playlist = {
      id: uid(),
      name: String(name || 'Playlist').trim().slice(0, 80) || 'Playlist',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      preset: String(preset || '').slice(0, 80),
      items: [],
    };
    if (smart) playlist.smart = normalizeSmartRules(smart);
    state.collection.playlists.push(playlist);
    onCollectionChanged({ playlists: true });
    return playlist;
  }

  function addToPlaylist(id, entries, options = {}) {
    const playlist = playlistById(id);
    if (!playlist) return;
    if (playlist.smart) {
      toast(t('playlist.smartNoDrag'));
      return;
    }

    const fresh = CMCollection.fresh(playlist.items, entries);

    fresh.forEach((entry) => playlist.items.push(storable(Object.assign({}, entry, { addedAt: 0 }))));
    playlist.updatedAt = Date.now();
    onCollectionChanged({ playlists: true });

    if (options.quiet) return;
    if (!fresh.length) toast(t('playlist.alreadyIn', { name: playlist.name }));
    else if (fresh.length === 1) toast(t('playlist.addedOne', { title: fresh[0].title, name: playlist.name }));
    else toast(t('playlist.addedMany', { count: fresh.length, name: playlist.name }));
  }

  function removeFromPlaylist(id, index) {
    const playlist = playlistById(id);
    if (!playlist) return;
    const result = CMCollection.withoutAt(playlist.items, index);
    if (!result.removed) return;
    playlist.items = result.list;
    playlist.updatedAt = Date.now();
    onCollectionChanged({ playlists: true });
    toast(t('playlist.removedOne', { title: result.removed.title }));
  }

  function movePlaylistItem(id, from, to) {
    const playlist = playlistById(id);
    if (!playlist) return;
    if (playlist.smart) {
      toast(t('playlist.smartNoSort'));
      return;
    }
    const result = CMCollection.moved(playlist.items, from, to);
    if (!result.moved) return;
    playlist.items = result.list;
    playlist.updatedAt = Date.now();
    onCollectionChanged({ playlists: true });
  }

  /* Smart playlists: collect what is already here, filter it, interleave the
   * sources so one list cannot dominate, and store a normal playlist. */

  function smartKey(entry) {
    const key = matchKey(entry);
    // normKey() drops non-Latin scripts, so Japanese/Cyrillic titles would all
    // collide on "|". Fall back to the stable id in that case.
    if (key && key.replace(/\|/g, '').trim()) return key;
    return `id:${entry.id}`;
  }

  function smartContext(lastPlayed) {
    return {
      valid: validEntry,
      streamSafe,
      disliked: (entry) => tasteTrackValue(entry) < 0 || tasteArtistValue(entry) < 0,
      lastPlayed: (id) => lastPlayed.get(id) || 0,
      bpm: (entry) => Number(bpmCache[entry.id]) || 0,
      mood: (entry) => moodOf(entry) || '',
      license: (entry) => licenseCategory(entry),
      now: Date.now(),
    };
  }

  function smartAccept(entry, rules, lastPlayed, context) {
    return !RECIPES.rejects(entry, rules, context || smartContext(lastPlayed));
  }

  function smartSourceGroups(rules, selfId, lastPlayed) {
    const groups = [];
    const context = smartContext(lastPlayed);
    const add = (entries, source) => {
      if (!Array.isArray(entries) || !entries.length) return;
      const seen = new Set();
      const list = [];
      entries.forEach((entry) => {
        if (!smartAccept(entry, rules, lastPlayed, context)) return;
        const key = smartKey(entry);
        if (seen.has(key)) return;
        seen.add(key);
        list.push(entry);
      });
      if (!list.length) return;
      // tasteScore() looks into history; score each title once per dialog
      // keystroke instead of once per comparison.
      const scores = new Map();
      const score = (entry) => {
        if (!scores.has(entry.id)) scores.set(entry.id, tasteScore(entry));
        return scores.get(entry.id);
      };
      list.sort(
        (a, b) =>
          score(b) - score(a) ||
          String(a.title || '').localeCompare(String(b.title || ''), CMI18n.locale())
      );
      groups.push({ source, list });
    };

    if (rules.sources.includes('favorites')) add(state.collection.favorites, 'favorites');
    if (rules.sources.includes('local')) add(state.library.entries, 'local');
    if (rules.sources.includes('history')) add(history.map((row) => row.entry), 'history');
    if (rules.sources.includes('playlists')) {
      state.collection.playlists.forEach((playlist) => {
        if (playlist.id !== selfId && !playlist.smart) add(playlist.items, 'playlists');
      });
    }
    if (rules.sources.includes('recs')) add(state.recs.tracks, 'recs');
    if (rules.sources.includes('charts')) add(state.charts.tracks.concat(state.releases.tracks), 'charts');
    return groups;
  }

  function smartCollect(rules, selfId, options = {}) {
    const normalized = normalizeSmartRules(rules);
    const lastPlayed = options.lastPlayed || new Map(history.map((row) => [row.entry.id, row.last]));
    const groups = smartSourceGroups(normalized, selfId, lastPlayed);
    const result = RECIPES.collect(groups, normalized.limit, smartKey);
    return options.withWhy ? result : result.items;
  }

  function smartBuild(playlist) {
    if (!playlist || !playlist.smart) return [];
    return smartCollect(playlist.smart, playlist.id).map((entry) => storable(entry));
  }

  function rebuildSmartPlaylist(playlist, options = {}) {
    if (!playlist || !playlist.smart) return 0;
    const result = smartCollect(playlist.smart, playlist.id, { withWhy: true });
    playlist.items = result.items.map((entry) => storable(entry));
    playlist.smart = normalizeSmartRules(Object.assign({}, playlist.smart, { why: result.why }));
    playlist.smart.updatedAt = Date.now();
    playlist.updatedAt = Date.now();
    if (!options.quiet) {
      onCollectionChanged({ playlists: true });
      if (state.currentPlaylist === playlist.id) renderPlaylist();
    }
    return playlist.items.length;
  }

  function smartRuleChips(smart) {
    return RECIPES.chips(smart)
      .map((label) => `<span class="smart-chip">${esc(label)}</span>`)
      .join('');
  }

  // Recipes with refresh "daily" are rebuilt once per day (start, then hourly
  // check); "onOpen" ones when their playlist is opened.
  function refreshDailyRecipes() {
    let changed = 0;
    state.collection.playlists.forEach((playlist) => {
      if (playlist.smart && playlist.smart.refresh === 'daily' && RECIPES.needsRefresh(playlist.smart, 'start')) {
        rebuildSmartPlaylist(playlist, { quiet: true });
        changed += 1;
      }
    });
    if (changed) onCollectionChanged({ playlists: true });
    return changed;
  }

  function smartUpdatedLabel(value) {
    const at = Number(value) || 0;
    if (!at) return t('playlist.notUpdated');
    const date = new Date(at).toLocaleString(CMI18n.locale() === 'en' ? 'en-GB' : 'de-DE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    return t('playlist.updated', { date });
  }

  /* Automatic playlist extension: Deezer (and the source plugin, if it can
   * suggest related titles) is asked for music that fits the artists already
   * in the playlist. Only new titles are appended – nothing is reordered. */

  const playlistExtendBusy = new Set();

  function chooseExtendTracks(entries, playlist) {
    const rows = entries
      .map((entry, index) => {
        const meta = [entry.artist, entry.duration ? fmtTime(entry.duration) : '', entry.sourceLabel]
          .filter(Boolean)
          .join(' · ');
        const tag =
          entry.kind === 'plugin'
            ? '<span class="extend-tag">Plugin</span>'
            : entry.kind === 'preview'
              ? '<span class="extend-tag">30 s</span>'
              : '';
        return `
          <label class="extend-row">
            <input type="checkbox" data-extend-index="${index}" checked />
            <span class="extend-art">${
              entry.artwork ? `<img src="${esc(entry.artwork)}" alt="" loading="lazy" />` : ICONS.note
            }</span>
            <span class="extend-meta">
              <strong>${esc(entry.title)}</strong>
              <small>${esc(meta)}</small>
            </span>
            ${tag}
          </label>`;
      })
      .join('');

    const html = `
      <div class="extend-toolbar">
        <span>${t('playlist.extendMatches', { count: entries.length, name: esc(playlist.name) })}</span>
        <span class="extend-links">
          <button type="button" class="link-btn" data-extend-all>${t('common.all')}</button>
          <button type="button" class="link-btn" data-extend-none>${t('playlist.none')}</button>
        </span>
      </div>
      <div class="extend-list">${rows}</div>
      <p class="extend-note">${t('playlist.extendNote')}</p>`;

    const promise = openDialog({
      title: t('playlist.extendTitle'),
      html,
      input: false,
      confirm: t('playlist.add'),
      className: 'extend-dialog',
    });

    const root = $('#dialog');
    const ok = $('#dialog-ok');
    const boxes = () => Array.from(root.querySelectorAll('[data-extend-index]'));
    const update = () => {
      const count = boxes().filter((box) => box.checked).length;
      ok.disabled = count === 0;
      ok.textContent = count ? t('playlist.addCount', { count }) : t('playlist.add');
    };
    root.querySelector('[data-extend-all]')?.addEventListener('click', () => {
      boxes().forEach((box) => {
        box.checked = true;
      });
      update();
    });
    root.querySelector('[data-extend-none]')?.addEventListener('click', () => {
      boxes().forEach((box) => {
        box.checked = false;
      });
      update();
    });
    boxes().forEach((box) => box.addEventListener('change', update));
    update();

    return promise.then((accepted) => {
      if (!accepted) return [];
      return boxes()
        .filter((box) => box.checked)
        .map((box) => entries[Number(box.dataset.extendIndex)])
        .filter(Boolean);
    });
  }

  function recommendationSeeds(entries) {
    const scores = new Map();
    entries.forEach((entry) => {
      if (!entry || entry.kind === 'radio') return;
      const name = primaryArtist(entry.artist);
      if (!name || name.length < 2) return;
      const key = name.toLowerCase();
      const seed = scores.get(key) || { name, score: 0, deezerId: null };
      seed.score += 1;
      if (!seed.deezerId && entry.source === 'deezer' && entry.artistId) seed.deezerId = entry.artistId;
      scores.set(key, seed);
    });

    const artists = Array.from(scores.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ name, deezerId }) => ({ name, deezerId }));

    const pluginSeeds = [];
    entries.forEach((entry) => {
      if (!entry || entry.kind !== 'plugin' || !entry.refId) return;
      const plugin = pluginById(entry.pluginId);
      if (!isPluginReady(plugin) || !plugin.capabilities.related) return;
      let seed = pluginSeeds.find((known) => known.id === plugin.id);
      if (!seed) {
        seed = { id: plugin.id, refIds: [] };
        pluginSeeds.push(seed);
      }
      if (seed.refIds.length < 2) seed.refIds.push(entry.refId);
    });

    return { artists, pluginSeeds };
  }

  async function extendPlaylist(id) {
    const playlist = playlistById(id);
    if (!playlist || playlistExtendBusy.has(id)) return;
    if (playlist.smart) {
      toast(t('playlist.smartNoExtend'));
      return;
    }
    if (!bridge.recommendations) {
      toast(t('playlist.extendUnavailable'));
      return;
    }

    const seeds = recommendationSeeds(playlist.items);
    if (!seeds.artists.length && !seeds.pluginSeeds.length) {
      toast(t('playlist.extendNoArtists'));
      return;
    }

    playlistExtendBusy.add(id);
    if (state.currentPlaylist === id) renderPlaylist();
    try {
      const result = await bridge.recommendations({
        artists: seeds.artists,
        pluginSeeds: seeds.pluginSeeds,
      });

      const known = new Set();
      playlist.items.forEach((entry) => {
        known.add(entry.id);
        known.add(matchKey(entry));
      });
      const isNew = (entry) => Boolean(entry) && !known.has(entry.id) && !known.has(matchKey(entry));

      const tracks = (Array.isArray(result.tracks) ? result.tracks : []).map(previewEntry).filter(isNew);
      const videos = (Array.isArray(result.pluginItems) ? result.pluginItems : [])
        .map((item) => {
          const plugin = pluginById(item.pluginId);
          return plugin ? pluginEntry(plugin, item) : null;
        })
        .filter(isNew);
      const picked = mergeRecs(tracks, videos).slice(0, 12);

      if (!picked.length) {
        toast(t('playlist.extendNoNew'));
        return;
      }

      const chosen = await chooseExtendTracks(picked, playlist);
      if (!chosen.length) {
        toast(t('playlist.extendNothingSelected'));
        return;
      }

      addToPlaylist(id, chosen, { quiet: true });
      toast(t('playlist.extended', { count: chosen.length, name: playlist.name }));
    } catch (error) {
      toast(t('playlist.extendFailed', { message: error.message || error }));
    } finally {
      playlistExtendBusy.delete(id);
      if (state.currentPlaylist === id) renderPlaylist();
    }
  }

  async function promptNewPlaylist(entries = []) {
    const name = await askText({
      title: t('nav.newPlaylist'),
      text: entries.length === 1 ? t('playlist.firstTrack', { title: entries[0].title }) : '',
      value: t('playlist.defaultName', { n: state.collection.playlists.length + 1 }),
      confirm: t('playlist.create'),
    });
    if (!name) return null;

    const playlist = createPlaylist(name);
    if (entries.length) addToPlaylist(playlist.id, entries);
    else toast(t('playlist.created', { name: playlist.name }));
    return playlist;
  }

  function smartPlaylistDialog(existing) {
    const rules = normalizeSmartRules(existing ? existing.smart : {});
    const name = existing ? existing.name : uniquePlaylistName(t('nav.smartPlaylist'), t('nav.smartPlaylist'));
    const sourceRows = SMART_SOURCES.map(
      (source) => `
        <label class="smart-check">
          <input type="checkbox" data-smart-source="${source.id}" ${
            rules.sources.includes(source.id) ? 'checked' : ''
          } />
          <span><strong>${esc(RECIPES.labelOf('sources', source.id))}</strong><small>${esc(
            RECIPES.helpOf(source.id)
          )}</small></span>
        </label>`
    ).join('');
    const dayOptions = SMART_DAYS.map(
      (days) =>
        `<option value="${days}" ${rules.notPlayedDays === days ? 'selected' : ''}>${
          days ? t('smart.days', { count: days }) : t('smart.daysAny')
        }</option>`
    ).join('');
    const html = `
      <div class="smart-form">
        <label class="smart-field">
          <span>${t('smart.name')}</span>
          <input id="smart-name" type="text" maxlength="80" value="${esc(name)}" spellcheck="false" />
        </label>
        <fieldset class="smart-group">
          <legend>${t('smart.sources')}</legend>
          <div class="smart-checks">${sourceRows}</div>
        </fieldset>
        <div class="smart-row">
          <label class="smart-field">
            <span>${t('smart.limit')}</span>
            <input id="smart-limit" type="number" min="${SMART_LIMIT_MIN}" max="${SMART_LIMIT_MAX}" step="5" value="${rules.limit}" />
          </label>
          <label class="smart-field">
            <span>${t('smart.notPlayed')}</span>
            <select id="smart-days">${dayOptions}</select>
          </label>
        </div>
        <div class="smart-checks">
          <label class="smart-check">
            <input type="checkbox" id="smart-safe" ${rules.streamSafe ? 'checked' : ''} />
            <span><strong>${t('smart.safeTitle')}</strong><small>${t('smart.safeHelp')}</small></span>
          </label>
          <label class="smart-check">
            <input type="checkbox" id="smart-with-credit" ${rules.withCredit ? 'checked' : ''} />
            <span><strong>${t('smart.creditTitle')}</strong><small>${t('smart.creditHelp')}</small></span>
          </label>
          <label class="smart-check">
            <input type="checkbox" id="smart-no-dislikes" ${rules.excludeDislikes ? 'checked' : ''} />
            <span><strong>${t('smart.noDislikesTitle')}</strong><small>${t('smart.noDislikesHelp')}</small></span>
          </label>
        </div>
        <div class="smart-row">
          <label class="smart-field">
            <span>${t('smart.refresh')}</span>
            <select id="smart-refresh">${RECIPES.REFRESH.map(
              (item) =>
                `<option value="${item.id}" ${rules.refresh === item.id ? 'selected' : ''}>${esc(
                  RECIPES.labelOf('refresh', item.id)
                )}</option>`
            ).join('')}</select>
          </label>
          <label class="smart-field">
            <span>${t('smart.bpm')}</span>
            <span class="smart-bpm">
              <input id="smart-bpm-min" type="number" min="0" max="${RECIPES.BPM_MAX}" step="5" placeholder="${t(
                'smart.bpmFrom'
              )}" value="${rules.bpmMin || ''}" />
              <span aria-hidden="true">–</span>
              <input id="smart-bpm-max" type="number" min="0" max="${RECIPES.BPM_MAX}" step="5" placeholder="${t(
                'smart.bpmTo'
              )}" value="${rules.bpmMax || ''}" />
            </span>
          </label>
        </div>
        <fieldset class="smart-group">
          <legend>${t('smart.mood')}</legend>
          <div class="smart-pills">${RECIPES.MOODS.map(
            (mood) =>
              `<label class="smart-pill"><input type="checkbox" data-smart-mood="${mood.id}" ${
                rules.moods.includes(mood.id) ? 'checked' : ''
              } /><span>${esc(RECIPES.labelOf('moods', mood.id))}</span></label>`
          ).join('')}</div>
          <small class="smart-hint">${t('smart.moodHint')}</small>
        </fieldset>
        <fieldset class="smart-group">
          <legend>${t('smart.kind')}</legend>
          <div class="smart-pills">${RECIPES.KINDS.map(
            (kind) =>
              `<label class="smart-pill"><input type="checkbox" data-smart-kind="${kind.id}" ${
                rules.kinds.includes(kind.id) ? 'checked' : ''
              } /><span>${esc(RECIPES.labelOf('kinds', kind.id))}</span></label>`
          ).join('')}</div>
        </fieldset>
        <fieldset class="smart-group">
          <legend>${t('smart.license')}</legend>
          <div class="smart-pills">${(RECIPES.LICENSES || []).map(
            (lic) =>
              `<label class="smart-pill"><input type="checkbox" data-smart-license="${lic.id}" ${
                rules.licenses.includes(lic.id) ? 'checked' : ''
              } /><span>${esc(RECIPES.labelOf('licenses', lic.id))}</span></label>`
          ).join('')}</div>
          <small class="smart-hint">${t('smart.licenseHint')}</small>
        </fieldset>
        <p class="smart-preview" id="smart-preview"></p>
      </div>`;

    const promise = openDialog({
      title: existing ? t('smart.editTitle') : t('nav.smartPlaylist'),
      html,
      input: false,
      confirm: existing ? t('playlist.save') : t('playlist.create'),
      className: 'smart-dialog',
    });

    const root = $('#dialog');
    const form = $('#dialog-form');
    const ok = $('#dialog-ok');

    const read = () => ({
      name: String((root.querySelector('#smart-name') || {}).value || '').trim().slice(0, 80),
      rules: {
        sources: Array.from(root.querySelectorAll('[data-smart-source]:checked')).map(
          (input) => input.dataset.smartSource
        ),
        limit: Number((root.querySelector('#smart-limit') || {}).value) || 30,
        streamSafe: Boolean((root.querySelector('#smart-safe') || {}).checked),
        withCredit: Boolean((root.querySelector('#smart-with-credit') || {}).checked),
        notPlayedDays: Number((root.querySelector('#smart-days') || {}).value) || 0,
        excludeDislikes: Boolean((root.querySelector('#smart-no-dislikes') || {}).checked),
        refresh: String((root.querySelector('#smart-refresh') || {}).value || 'manual'),
        bpmMin: Number((root.querySelector('#smart-bpm-min') || {}).value) || 0,
        bpmMax: Number((root.querySelector('#smart-bpm-max') || {}).value) || 0,
        moods: Array.from(root.querySelectorAll('[data-smart-mood]:checked')).map((input) => input.dataset.smartMood),
        kinds: Array.from(root.querySelectorAll('[data-smart-kind]:checked')).map((input) => input.dataset.smartKind),
        licenses: Array.from(root.querySelectorAll('[data-smart-license]:checked')).map((input) => input.dataset.smartLicense),
        why: existing && existing.smart ? existing.smart.why : {},
      },
    });

    const update = () => {
      const values = read();
      const hasSources = values.rules.sources.length > 0;
      const count = hasSources
        ? smartCollect(values.rules, existing ? existing.id : '').length
        : 0;
      const safeRules = Object.assign({}, values.rules, { streamSafe: true });
      const safe =
        !hasSources
          ? 0
          : values.rules.streamSafe
            ? count
            : smartCollect(safeRules, existing ? existing.id : '').length;
      const preview = root.querySelector('#smart-preview');
      if (preview) {
        preview.textContent = !hasSources
          ? t('smart.previewChoose')
          : count
            ? t('smart.previewCount', { count, safe: count !== safe ? t('smart.previewSafe', { safe }) : '' })
            : t('smart.previewNone');
      }
      ok.disabled = !values.name || !hasSources;
    };

    form.addEventListener('input', update);
    form.addEventListener('change', update);
    update();
    requestAnimationFrame(() => {
      const field = root.querySelector('#smart-name');
      if (field) {
        field.focus();
        field.select();
      }
    });

    return promise.then((accepted) => {
      form.removeEventListener('input', update);
      form.removeEventListener('change', update);
      return accepted ? read() : null;
    });
  }

  async function promptSmartPlaylist(existing = null) {
    const answer = await smartPlaylistDialog(existing);
    if (!answer) return null;
    if (!answer.name) {
      toast(t('playlist.nameRequired'));
      return null;
    }
    if (!answer.rules.sources.length) {
      toast(t('playlist.sourceRequired'));
      return null;
    }

    let playlist = existing && playlistById(existing.id);
    if (!playlist) {
      playlist = createPlaylist(answer.name, '', answer.rules);
    } else {
      playlist.name = answer.name;
      playlist.smart = normalizeSmartRules(answer.rules);
    }

    rebuildSmartPlaylist(playlist, { quiet: true });
    onCollectionChanged({ playlists: true });
    openPlaylist(playlist.id);
    toast(
      existing
        ? t('playlist.rulesSaved', { count: playlist.items.length })
        : t('playlist.smartCreated', { name: playlist.name, count: playlist.items.length })
    );
    return playlist;
  }

  function refreshSmartPlaylist(id) {
    const playlist = playlistById(id);
    if (!playlist || !playlist.smart) return 0;
    const count = rebuildSmartPlaylist(playlist);
    toast(t('playlist.smartUpdated', { count }));
    return count;
  }

  function editSmartPlaylist(id) {
    const playlist = playlistById(id);
    if (playlist && playlist.smart) promptSmartPlaylist(playlist);
  }

  async function renamePlaylist(id) {
    const playlist = playlistById(id);
    if (!playlist) return;
    const name = await askText({ title: t('playlist.renameTitle'), value: playlist.name, confirm: t('playlist.save') });
    if (!name || name === playlist.name) return;
    playlist.name = name.slice(0, 80);
    playlist.updatedAt = Date.now();
    onCollectionChanged({ playlists: true });
  }

  async function deletePlaylist(id) {
    const playlist = playlistById(id);
    if (!playlist) return;
    const ok = await askConfirm({
      title: t('playlist.deleteTitle', { name: playlist.name }),
      text: t('playlist.deleteText', { count: playlist.items.length }),
      confirm: t('playlist.delete'),
      danger: true,
    });
    if (!ok) return;

    state.collection.playlists = state.collection.playlists.filter((item) => item.id !== id);
    if (state.currentPlaylist === id) {
      state.currentPlaylist = null;
      showView('favorites');
    }
    onCollectionChanged({ playlists: true });
    toast(t('playlist.deleted', { name: playlist.name }));
  }

  function updateStoredUrl(id, url, artwork) {
    let changed = false;
    const apply = (entry) => {
      if (entry.id !== id) return;
      if (entry.url !== url) {
        entry.url = url;
        changed = true;
      }
      if (artwork && !entry.artwork) {
        entry.artwork = artwork;
        changed = true;
      }
    };
    state.collection.favorites.forEach(apply);
    state.collection.playlists.forEach((playlist) => playlist.items.forEach(apply));
    if (changed) persistCollection();
  }

  /* ---------------------------------------------------------------- *
   * Lists – every rendered row points to (list key, index)
   * ---------------------------------------------------------------- */

  function favBase() {
    const all = state.collection.favorites;
    if (state.favFilter === 'radio') return all.filter((entry) => entry.kind === 'radio');
    if (state.favFilter === 'tracks') return all.filter((entry) => entry.kind !== 'radio');
    return all;
  }

  function filteredFavorites() {
    const base = favBase();
    // Search and sort are a view only – the stored favourites keep their order.
    if (CMCollection.playlistViewActive({ sort: state.favSort, query: state.favQuery })) {
      return CMCollection.playlistView(base, { sort: state.favSort, query: state.favQuery }).map((row) => row.entry);
    }
    return base;
  }

  function visibleRecs() {
    return state.recs.tracks.filter(
      (entry) =>
        (entry.kind !== 'plugin' || pluginReady(entry.pluginId)) &&
        tasteTrackValue(entry) >= 0 &&
        tasteArtistValue(entry) >= 0
    );
  }

  /* "Continue listening": long local files resume where they stopped
   * (core/resume.js). Songs stay untouched – only files from 10 minutes on. */
  const RESUME = window.CMResume || null;
  let resumeSaveAt = 0;
  let resumeFor = null;

  function resumeRecords() {
    return RESUME ? state.resume : [];
  }

  function resumeEntries() {
    return resumeRecords().map((row) => row.entry);
  }

  function persistResume() {
    writeJSON(STORAGE.resume, state.resume);
  }

  function rememberResume(item, pos, duration, now = Date.now()) {
    if (!RESUME || !item) return;
    const next = RESUME.remember(state.resume, item, pos, duration, now);
    const same =
      next.length === state.resume.length &&
      next.every((row, index) => {
        const old = state.resume[index];
        return old && row.entry.id === old.entry.id && row.pos === old.pos;
      });
    if (same) return;
    const grew = next.length !== state.resume.length;
    const stillThere = next.some((row) => row.entry.id === item.id);
    state.resume = next;
    persistResume();
    if (grew || !stillThere) renderHomeResume();
    else updateResumeBar(item.id);
  }

  function saveResumeNow() {
    if (!RESUME) return;
    const item = currentItem();
    if (!item || audio.paused) return;
    const duration = Number(audio.duration) || Number(item.duration) || 0;
    if (!RESUME.resumable(item, duration)) return;
    rememberResume(item, audio.currentTime, duration);
    resumeSaveAt = Date.now();
  }

  function forgetResume(id, options = {}) {
    if (!RESUME || !id) return;
    const next = RESUME.forget(state.resume, id);
    if (next.length === state.resume.length) return;
    state.resume = next;
    persistResume();
    if (options.render !== false) renderHomeResume();
  }

  function updateResumeBar(id) {
    const row = state.resume.find((item) => item.entry.id === id);
    if (!row) return;
    const bar = document.querySelector(`[data-resume-bar="${id}"] i`);
    if (bar) bar.style.width = `${RESUME.progress(row)}%`;
    const meta = document.querySelector(`[data-resume-meta="${id}"]`);
    if (meta) {
      meta.textContent = t('resume.percent', {
        percent: RESUME.progress(row),
        left: fmtTime(Math.max(0, row.duration - row.pos)),
      });
    }
  }

  function renderHomeResume() {
    const section = $('#home-resume-section');
    const host = $('#home-resume');
    if (!section || !host) return;
    const records = resumeRecords();
    section.hidden = !records.length;
    if (!records.length) {
      host.innerHTML = '';
      return;
    }
    host.innerHTML = records
      .map((row, index) => {
        const percent = RESUME.progress(row);
        const left = fmtTime(Math.max(0, row.duration - row.pos));
        return `<button class="resume-card" data-resume-play="${index}" title="${esc(
          t('resume.play', { title: row.entry.title })
        )}">
          <span class="resume-cover">${
            row.entry.artwork ? `<img src="${esc(row.entry.artwork)}" alt="" loading="lazy" />` : ICONS.note
          }</span>
          <span class="resume-body">
            <strong>${esc(row.entry.title)}</strong>
            <small>${esc(row.entry.artist || row.entry.album || '')}</small>
            <span class="resume-bar" data-resume-bar="${esc(row.entry.id)}"><i style="width:${percent}%"></i></span>
            <small class="muted" data-resume-meta="${esc(row.entry.id)}">${t('resume.percent', {
              percent,
              left,
            })}</small>
          </span>
        </button>`;
      })
      .join('');
  }

  function playResumeAt(index) {
    const rows = resumeRecords();
    if (!rows[index]) return;
    playList('resume', index);
  }

  function listEntries(key) {
    switch (key) {
      case 'search': return state.search.tracks;
      case 'charts': return state.charts.tracks;
      case 'ext': return state.pluginSearch.results;
      case 'creator': return creatorItems();
      case 'recs': return visibleRecs();
      case 'favorites': return filteredFavorites();
      case 'local': return visibleLocal();
      case 'artist': return artistList('artist');
      case 'album': return artistList('album');
      case 'shared': return state.sharedList || [];
      case 'review': return reviewEntries();
      case 'resume': return resumeEntries();
      case 'downloads': return visibleDownloads();
      case 'radio': return state.radio.entries;
      case 'releases': return state.releases.tracks;
      case 'pcharts': return state.pluginCharts.items;
      case 'rediscover': return rediscoverEntries();
      case 'recent': return recentEntries(50);
      case 'historyview': return historyEntries();
      case 'later': return filteredLater();
      case 'searchlocal': return localSearchEntries(state.query);
      default:
        if (key && key.startsWith('playlist:')) {
          const playlist = playlistById(key.slice(9));
          if (!playlist) return [];
          // The open playlist plays in the order you see (sort/search are a view only).
          return playlistViewOn(playlist) ? playlistViewRows(playlist).map((row) => row.entry) : playlist.items;
        }
        return [];
    }
  }

  function entryAt(key, index) {
    return listEntries(key)[index] || null;
  }

  function playList(key, index) {
    const list = listEntries(key);
    const entry = list[index];
    if (!entry) return;
    // A search hit plays on its own – autoplay continues with suggestions
    // instead of the other search results.
    const single = CMPlayback.singleContext(autoplayOn(), key, SINGLE_CONTEXTS);
    const items = single ? [entry] : list.slice();
    const start = single ? 0 : index;
    // Titles the user queued stay queued when another list starts.
    const pending = state.queue.items.length ? pendingQueued() : [];
    items.splice(start + 1, 0, ...pending);
    state.queue = queueSlice.replace(items, start, key, { shuffleBase: null });
    // Shuffle the rest of the list once; the clicked title keeps playing.
    if (state.playback.shuffle && !single) shuffleQueueTail(true);
    playFromQueue(start);
  }

  function playListShuffled(key) {
    const list = listEntries(key);
    if (!list.length) return;
    if (!state.playback.shuffle) {
      state.playback.shuffle = true;
      writeJSON(STORAGE.playback, state.playback);
      syncPlaybackButtons();
    }
    const pending = state.queue.items.length ? pendingQueued() : [];
    const items = shuffled(list.slice());
    items.splice(1, 0, ...pending);
    state.queue = queueSlice.replace(items, 0, key, { shuffleBase: list.slice() });
    playFromQueue(0);
  }

  /* ---------------------------------------------------------------- *
   * Rows and cards
   * ---------------------------------------------------------------- */

  function isPlayingId(id) {
    const current = currentItem();
    return Boolean(current && id && current.id === id);
  }

  function favButton(entry, className = 'icon-btn') {
    const on = favIds.has(entry.id);
    return `<button class="${className} fav ${on ? 'on' : ''}" data-act="fav" title="${
      on ? t('player.favoriteRemove') : t('player.favorite')
    }">${ICONS.heart}</button>`;
  }

  function lengthBadge(entry) {
    if (entry.kind === 'radio') return '<span class="song-preview live">LIVE</span>';

    if (entry.kind === 'preview') {
      return fullMode()
        ? `<span class="song-preview full" title="${t('row.fullVia', {
            source: esc(matchPlugin().source.label),
          })}">${entry.duration ? fmtTime(entry.duration) : t('row.full')}</span>`
        : `<span class="song-preview" title="${t('row.previewTitle')}">30 s</span>`;
    }

    if (entry.kind === 'stream' && !entry.duration) return `<span class="song-preview full">${t('row.full')}</span>`;

    return `<span class="song-preview">${entry.duration ? fmtTime(entry.duration) : ''}</span>`;
  }

  function songArt(entry) {
    if (entry.artwork) {
      return `<img src="${esc(entry.artwork)}" alt="" loading="lazy" draggable="false" />`;
    }
    if (entry.kind === 'radio') return `<span class="art-ic">${ICONS.radio}</span>`;
    if (entry.license === 'NCS') return `<span class="art-tile" data-tone="ncs">${ICONS.bolt}</span>`;
    if (entry.kind === 'stream') {
      const tone = entry.category || licenseKey(entry.license);
      return `<span class="art-tile" data-tone="${esc(tone)}">${
        entry.source === 'freesound' ? ICONS.wave : ICONS.note
      }</span>`;
    }
    return '<span>♪</span>';
  }

  function licenseBadge(entry) {
    const contentId = entry.contentId
      ? `<span class="lic-badge" data-lic="cid" title="${esc(t('row.contentIdNote'))}">⚠ ${t('row.contentId')}</span>`
      : '';
    if (!entry.license) return contentId;
    const title =
      entry.license === 'NCS'
        ? t('row.ncsNote')
        : entry.contentId
          ? t('row.uploaderNote')
          : t('row.license', { license: entry.license });
    return `<span class="lic-badge" data-lic="${licenseKey(entry.license)}" title="${esc(title)}">${esc(entry.license)}</span>${contentId}`;
  }

  function youtubeCutterEntry(plugin, item) {
    const entry = pluginEntry(plugin, item);
    const licensed = item.license === 'cc-by';
    entry.contentId = true;
    entry.license = licensed ? 'CC BY laut Uploader' : '';
    entry.credit = licensed
      ? `„${entry.title}“ von ${entry.artist || 'YouTube'} (YouTube) – CC BY laut Uploader: ${item.link || entry.link}`
      : '';
    return entry;
  }

  function songRow(entry, index, listKey, options = {}) {
    const playing = isPlayingId(entry.id);
    const selected = isSelected(listKey, entry.id);
    const sub =
      [entry.artist, entry.album].filter(Boolean).join(' · ') ||
      (entry.kind === 'local' ? entry.dir || t('row.localFile') : entry.meta || '');
    const searchable = entry.kind !== 'radio' && entry.kind !== 'stream';

    return `
      <div class="song-row ${playing ? 'playing' : ''} ${selected ? 'selected' : ''} ${options.handle ? 'has-handle' : ''}"
        data-list="${esc(listKey)}" data-index="${index}" data-track-id="${esc(entry.id)}"
        role="button" tabindex="0" draggable="true">
        ${options.handle ? `<span class="drag-handle" title="${t('row.dragToSort')}">${ICONS.grip}</span>` : ''}
        <div class="song-art">${songArt(entry)}</div>
        <div class="song-info">
          <div class="song-title">${esc(entry.title)}</div>
          <div class="song-sub">${
            entry.artist && !['local', 'radio', 'stream'].includes(entry.kind)
              ? `<span class="artist-link" data-artist="${esc(entry.artist)}"${
                  entry.source === 'deezer' && entry.artistId ? ` data-artist-deezer="${esc(entry.artistId)}"` : ''
                } title="${t('row.openArtist')}">${esc(entry.artist)}</span>${entry.album ? ` · ${esc(entry.album)}` : ''}`
              : esc(sub)
          }</div>
        </div>
        <span class="song-badges">
          <span class="song-source" data-source="${esc(entry.source || entry.kind)}">${esc(
            entry.sourceLabel || ''
          )}</span>
          ${licenseBadge(entry)}
          ${aiBadge(entry)}
        </span>
        ${bpmBadge(entry)}
        ${lengthBadge(entry)}
        <div class="song-actions">
          ${downloadButton(entry)}
          ${listKey === 'creator' ? `<button class="btn ghost small project-add" data-act="project" title="${t('row.addToProjectTitle')}">${t('row.addToProject')}</button>` : ''}
          ${
            entry.credit
              ? `<button class="icon-btn credit-btn" data-act="credit" title="${t('row.copyCredit')}">${ICONS.copy}</button>`
              : ''
          }
          ${favButton(entry)}
          <button class="icon-btn" data-act="add" title="${t('player.addToPlaylist')}">${ICONS.plus}</button>
          ${
            searchable
              ? `<button class="icon-btn" data-act="services" title="${t('row.searchService')}">${ICONS.service}</button>`
              : ''
          }
          ${entry.link ? `<button class="icon-btn" data-act="link" title="${t('row.openInService')}">↗</button>` : ''}
          ${
            options.removable
              ? `<button class="icon-btn" data-act="remove" title="${t('row.removeFromPlaylist')}">${ICONS.close}</button>`
              : ''
          }
          <button class="icon-btn song-play" data-act="play" title="${t('row.play')}">${PLAY_SVG}</button>
        </div>
      </div>`;
  }

  function chartCard(entry, index, listKey) {
    const playing = isPlayingId(entry.id);

    return `
      <article
        class="chart-card ${playing ? 'playing' : ''}"
        data-list="${esc(listKey)}" data-index="${index}" data-track-id="${esc(entry.id)}"
        draggable="true"
        title="${esc(entry.title)}${entry.artist ? ` – ${esc(entry.artist)}` : ''}"
      >
        <div class="chart-art">
          ${
            entry.artwork
              ? `<img src="${esc(entry.artwork)}" alt="" loading="lazy" draggable="false" />`
              : '<span class="chart-fallback">♪</span>'
          }
          <div class="chart-play"><span>${ICONS.play}</span></div>
          ${entry.kind === 'plugin' ? `<span class="card-tag">${esc(entry.sourceLabel || 'Plugin')}</span>` : ''}
          ${favButton(entry, 'card-fav')}
        </div>
        <div class="chart-title">${esc(entry.title)}</div>
        <div class="chart-sub">${esc(entry.artist)}</div>
      </article>`;
  }

  function syncFavButtons() {
    $$('[data-act="fav"]').forEach((button) => {
      const holder = button.closest('[data-track-id]');
      const on = Boolean(holder && favIds.has(holder.dataset.trackId));
      button.classList.toggle('on', on);
      button.title = on ? t('player.favoriteRemove') : t('player.favorite');
    });
  }

  /* ---------------------------------------------------------------- *
   * Dialog + popover menus
   * ---------------------------------------------------------------- */

  function openDialog({ title, text = '', html = '', value = '', input = true, confirm = 'OK', danger = false, info = false, className = '' }) {
    return new Promise((resolve) => {
      const root = $('#dialog');
      const form = $('#dialog-form');
      const field = $('#dialog-input');
      const ok = $('#dialog-ok');
      const cancel = $('#dialog-cancel');
      const textEl = $('#dialog-text');

      hideMenus();
      form.className = className ? `dialog ${className}` : 'dialog';
      $('#dialog-title').textContent = title;
      if (html) textEl.innerHTML = html;
      else textEl.textContent = text;
      textEl.hidden = !text && !html;
      textEl.classList.toggle('dialog-rich', Boolean(html));
      cancel.hidden = info;
      field.hidden = !input;
      field.value = value;
      ok.textContent = confirm;
      ok.disabled = false;
      ok.classList.toggle('danger', danger);
      root.hidden = false;

      requestAnimationFrame(() => {
        if (input) {
          field.focus();
          field.select();
        } else {
          ok.focus();
        }
      });

      const finish = (result) => {
        root.hidden = true;
        cancel.hidden = false;
        form.removeEventListener('submit', onSubmit);
        cancel.removeEventListener('click', onCancel);
        root.removeEventListener('mousedown', onBackdrop);
        document.removeEventListener('keydown', onKey, true);
        resolve(result);
      };

      const onSubmit = (event) => {
        event.preventDefault();
        if (!input) return finish(true);
        const result = field.value.trim();
        if (!result) {
          field.focus();
          return undefined;
        }
        return finish(result);
      };
      const onCancel = () => finish(input ? null : false);
      const onBackdrop = (event) => {
        if (event.target === root) onCancel();
      };
      const onKey = (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      };

      form.addEventListener('submit', onSubmit);
      cancel.addEventListener('click', onCancel);
      root.addEventListener('mousedown', onBackdrop);
      document.addEventListener('keydown', onKey, true);
    });
  }

  const SHORTCUTS = [
    'search',
    'quickSearch',
    'fullscreen',
    'mute',
    'like',
    'volume',
    'playPause',
    'seek',
    'volumeFs',
    'track',
    'close',
    'media',
    'gPlay',
    'gTrack',
    'gVolume',
    'gMini',
    'help',
  ];

  function showShortcuts() {
    if (!$('#dialog').hidden) return;
    const rows = SHORTCUTS.map(
      (id) =>
        `<span class="kbd-row"><kbd>${esc(t(`sc.${id}.keys`))}</kbd><span>${esc(t(`sc.${id}.what`))}</span></span>`
    ).join('');
    openDialog({ title: t('sc.title'), html: `<span class="kbd-grid">${rows}</span>`, input: false, confirm: t('sc.close'), info: true });
  }

  function askText(options) {
    return openDialog(Object.assign({ input: true }, options));
  }

  function askConfirm(options) {
    return openDialog(Object.assign({ input: false }, options));
  }

  function isYouTubePlaylistLink(value) {
    try {
      const url = new URL(String(value || ''));
      return ['music.youtube.com', 'www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname.toLowerCase()) &&
        Boolean(url.searchParams.get('list'));
    } catch {
      return false;
    }
  }

  const YOUTUBE_PLAYLIST_PLUGIN_MESSAGE = () => t('import.youtubeNeedsPlugin');

  function uniquePlaylistName(value, fallback) {
    const baseName = String(value || fallback).trim().slice(0, 80) || fallback;
    let name = baseName;
    let suffix = 2;
    const known = new Set(state.collection.playlists.map((playlist) => playlist.name.toLocaleLowerCase()));
    while (known.has(name.toLocaleLowerCase())) {
      const ending = ` (${suffix})`;
      name = `${baseName.slice(0, 80 - ending.length)}${ending}`;
      suffix += 1;
    }
    return name;
  }

  async function importSpotifyPlaylist(data, cancelled = () => false, onProgress = () => {}) {
    const sourceTracks = Array.isArray(data && data.tracks) ? data.tracks.slice(0, 2000) : [];
    const entries = [];
    const missing = [];
    let processed = 0;
    for (let offset = 0; offset < sourceTracks.length; offset += 10) {
      if (cancelled()) return { cancelled: true };
      const batch = sourceTracks.slice(offset, offset + 10);
      const result = await bridge.playlistMatch(batch);
      const matches = Array.isArray(result && result.matches) ? result.matches : [];
      batch.forEach((track, index) => {
        const match = matches[index];
        if (match && match.preview) entries.push(previewEntry(match));
        else missing.push({ title: String(track.title || 'Unbekannt'), artist: String(track.artist || '') });
      });
      processed += batch.length;
      onProgress({ found: entries.length, total: sourceTracks.length, processed });
    }
    if (cancelled()) return { cancelled: true };

    const name = uniquePlaylistName(data && data.name, 'Spotify-Playlist');
    const playlist = createPlaylist(name);
    if (entries.length) addToPlaylist(playlist.id, entries);
    return {
      playlistId: playlist.id,
      name: playlist.name,
      requested: sourceTracks.length,
      imported: playlist.items.length,
      missing,
      limited: Boolean(data && data.limited),
      limitMessage: String((data && data.limitMessage) || ''),
    };
  }

  function importPluginPlaylist(plugin, data) {
    const items = Array.isArray(data && data.items) ? data.items.slice(0, 2000) : [];
    const entries = items.map((item) => pluginEntry(plugin, item)).filter(Boolean);
    const name = uniquePlaylistName(data && data.name, 'YouTube Music Playlist');
    const playlist = createPlaylist(name);
    if (entries.length) addToPlaylist(playlist.id, entries);
    return { playlistId: playlist.id, name: playlist.name, requested: items.length, imported: entries.length };
  }

  function spotifyImportProgressHtml(progress) {
    return `<p class="spotify-progress-head">${t('import.progressFound', {
      found: esc(progress.found),
      total: esc(progress.total),
    })}</p>
      <small class="muted">${t('import.progressChecked', {
        processed: esc(progress.processed),
        total: esc(progress.total),
      })}</small>
      <div class="spotify-progress"><i style="width:${progress.total ? Math.round((progress.processed / progress.total) * 100) : 0}%"></i></div>`;
  }

  function openPlaylistImportDialog() {
    if (!bridge.isElectron) {
      toast(t('import.desktopOnly'));
      return;
    }
    const root = $('#dialog');
    const form = $('#dialog-form');
    const field = $('#dialog-input');
    const ok = $('#dialog-ok');
    const cancel = $('#dialog-cancel');
    const textEl = $('#dialog-text');
    let cancelled = false;
    let done = false;
    let generation = 0;

    const finish = () => {
      if (done) return;
      done = true;
      generation += 1;
      root.hidden = true;
      field.hidden = false;
      ok.hidden = false;
      cancel.hidden = false;
      cancel.textContent = t('common.cancel');
      textEl.classList.remove('dialog-rich');
      textEl.classList.remove('spotify-import-body');
      form.classList.remove('spotify-import-dialog');
      delete textEl._spotifyMissingText;
      delete textEl._spotifyPlaylists;
      textEl.removeEventListener('click', onAction);
      form.removeEventListener('submit', onSubmit);
      cancel.removeEventListener('click', onCancel);
      root.removeEventListener('mousedown', onBackdrop);
      document.removeEventListener('keydown', onKey, true);
    };
    const setView = (title, html, cancelLabel = t('common.close')) => {
      $('#dialog-title').textContent = title;
      textEl.innerHTML = html;
      textEl.hidden = false;
      textEl.classList.add('dialog-rich');
      textEl.classList.add('spotify-import-body');
      form.classList.add('spotify-import-dialog');
      field.hidden = true;
      ok.hidden = true;
      cancel.hidden = false;
      cancel.textContent = cancelLabel;
      root.hidden = false;
    };
    const showStart = (message = '') => setView(t('import.title'), `
      ${message ? `<p class="spotify-import-error">${esc(message)}</p>` : ''}
      <p>${t('import.intro')}</p>
      <label class="spotify-link-label" for="spotify-playlist-link">${t('import.linkLabel')}</label>
      <div class="spotify-link-row"><input id="spotify-playlist-link" type="url" placeholder="https://music.youtube.com/playlist?list=…" autocomplete="off" />
      <button class="btn primary small" data-spotify-action="link">${t('import.transfer')}</button></div>
      <div class="spotify-import-divider">${t('import.or')}</div>
      <button class="btn ghost" data-spotify-action="file">${t('import.chooseFile')}</button>
      <p class="muted small">${t('import.help')}</p>`);

    const showError = (message) => setView(t('import.title'), `
      <p class="spotify-import-error">${esc(message || t('import.failed'))}</p>
      <button class="btn ghost small" data-spotify-action="back">${t('import.back')}</button>`);

    const showResult = (results) => {
      const allMissing = results.flatMap((result) => result.missing || []);
      const reports = results.map((result) => `
        <section class="spotify-import-result">
          <strong>${esc(result.name)}</strong>
          <p>${t('import.transferredOf', { imported: esc(result.imported), requested: esc(result.requested) })}</p>
          ${result.limited ? `<p class="muted small">${esc(result.limitMessage || t('import.limited'))}</p>` : ''}
          ${result.missing.length ? `<details><summary>${t('import.missingCount', { count: result.missing.length })}</summary><ul>${result.missing.map((track) => `<li>${esc(track.title)}${track.artist ? ` · ${esc(track.artist)}` : ''}</li>`).join('')}</ul></details>` : ''}
        </section>`).join('');
      setView(t('import.doneTitle'), `${reports}
        ${allMissing.length ? `<button class="btn ghost small" data-spotify-action="copy-missing">${t('import.copy')}</button>` : ''}
        <button class="btn primary small" data-spotify-action="done">${t('import.done')}</button>`);
      textEl._spotifyMissingText = allMissing.map((track) => `${track.title}${track.artist ? ` – ${track.artist}` : ''}`).join('\n');
    };

    const loadYouTubeLink = async (url) => {
      const plugin = readyPlugins('playlist')[0];
      if (!plugin) {
        showError(YOUTUBE_PLAYLIST_PLUGIN_MESSAGE());
        return;
      }
      const token = ++generation;
      cancelled = false;
      setView(t('import.readingPlaylist'), `<p>${t('import.readingPlaylistText')}</p>`, t('common.cancel'));
      let result;
      try {
        result = await bridge.pluginPlaylist(plugin.id, url);
      } catch (error) {
        if (!done && !cancelled && token === generation) showError(error && error.message || t('import.cannotRead'));
        return;
      }
      if (done || cancelled || token !== generation) return;
      if (!result || result.error || !Array.isArray(result.items) || !result.items.length) {
        showError(result && result.error ? result.error : t('import.noTracks'));
        return;
      }
      const imported = importPluginPlaylist(plugin, result);
      setView(t('import.doneTitle'), `
        <section class="spotify-import-result">
          <strong>${esc(imported.name)}</strong>
          <p>${t('import.transferred', { count: esc(imported.imported) })}</p>
        </section>
        <button class="btn primary small" data-spotify-action="done">${t('import.done')}</button>`);
    };

    const startImport = async (playlists, token) => {
      cancelled = false;
      const results = [];
      for (const data of playlists) {
        if (done || cancelled || token !== generation) return;
        let progress = { found: 0, processed: 0, total: (data.tracks || []).length };
        setView(t('import.transferring', { name: data.name }), `<div class="spotify-progress-box">${spotifyImportProgressHtml(progress)}</div><p class="muted small">${t(
          'import.canCancel'
        )}</p>`, t('common.cancel'));
        let result;
        try {
          result = await importSpotifyPlaylist(data, () => cancelled || done || token !== generation, (next) => {
            progress = next;
            const box = textEl.querySelector('.spotify-progress-box');
            if (box && !done && !cancelled && token === generation) box.innerHTML = spotifyImportProgressHtml(progress);
          });
        } catch (error) {
          if (!done && !cancelled && token === generation) showError(error && error.message || t('import.deezerFailed'));
          return;
        }
        if (result.cancelled || done || cancelled || token !== generation) return;
        results.push(result);
      }
      if (!done && !cancelled && token === generation) showResult(results);
    };

    const loadLink = async () => {
      const input = textEl.querySelector('#spotify-playlist-link');
      const url = input ? input.value.trim() : '';
      if (!url) {
        if (input) input.focus();
        return;
      }
      const token = ++generation;
      cancelled = false;
      if (isYouTubePlaylistLink(url)) {
        await loadYouTubeLink(url);
        return;
      }
      setView(t('import.loadingSpotify'), `<p>${t('import.loadingSpotifyText')}</p>`, t('common.cancel'));
      let result;
      try {
        result = await bridge.spotifyPlaylistLink(url);
      } catch (error) {
        if (!done && !cancelled && token === generation) showError(error && error.message || t('import.spotifyFailed'));
        return;
      }
      if (done || cancelled || token !== generation) return;
      if (!result || result.error || !Array.isArray(result.tracks) || !result.tracks.length) {
        showError(result && result.error ? result.error : t('import.spotifyEmpty'));
        return;
      }
      startImport([result], token);
    };

    const loadFile = async () => {
      const token = ++generation;
      cancelled = false;
      setView(t('import.readingFile'), `<p>${t('import.readingFileText')}</p>`, t('common.cancel'));
      let result;
      try {
        result = await bridge.playlistImportFile();
      } catch (error) {
        if (!done && !cancelled && token === generation) showError(error && error.message || t('import.fileFailed'));
        return;
      }
      if (done || cancelled || token !== generation || (result && result.canceled)) return;
      if (!result || result.error || !Array.isArray(result.playlists) || !result.playlists.length) {
        showError(result && result.error ? result.error : t('import.noPlaylistsInFile'));
        return;
      }
      if (result.playlists.length === 1) {
        startImport(result.playlists, token);
        return;
      }
      const options = result.playlists.map((playlist, index) => `
        <label class="spotify-playlist-choice"><input type="checkbox" value="${index}" checked />
          <span><strong>${esc(playlist.name)}</strong><small>${t('home.trackCount', { count: playlist.tracks.length })}</small></span></label>`).join('');
      setView(t('import.choosePlaylists'), `<p>${t('import.choosePlaylistsText')}</p><div class="spotify-playlist-choices">${options}</div>
        <button class="btn primary small" data-spotify-action="selected">${t('import.transferSelection')}</button>`, t('common.cancel'));
      textEl._spotifyPlaylists = result.playlists;
    };

    function onAction(event) {
      const button = event.target.closest('[data-spotify-action]');
      if (!button) return;
      event.preventDefault();
      const action = button.dataset.spotifyAction;
      if (action === 'link') loadLink();
      else if (action === 'file') loadFile();
      else if (action === 'back') showStart();
      else if (action === 'done') finish();
      else if (action === 'copy-missing') {
        bridge.copyText(textEl._spotifyMissingText || '').then((ok) => toast(ok ? t('import.copiedMissing') : t('import.copyFailed')));
      } else if (action === 'selected') {
        const lists = textEl._spotifyPlaylists || [];
        const selected = Array.from(textEl.querySelectorAll('.spotify-playlist-choice input:checked'))
          .map((checkbox) => lists[Number(checkbox.value)]).filter(Boolean);
        if (!selected.length) {
          toast(t('import.chooseAtLeastOne'));
          return;
        }
        startImport(selected, generation);
      }
    }
    function onSubmit(event) {
      event.preventDefault();
      if (textEl.querySelector('#spotify-playlist-link')) loadLink();
    }
    function onCancel() {
      if (!done) {
        cancelled = true;
        finish();
      }
    }
    function onBackdrop(event) { if (event.target === root) onCancel(); }
    function onKey(event) { if (event.key === 'Escape') { event.stopPropagation(); onCancel(); } }

    hideMenus();
    showStart();
    cancel.textContent = t('common.close');
    textEl.addEventListener('click', onAction);
    form.addEventListener('submit', onSubmit);
    cancel.addEventListener('click', onCancel);
    root.addEventListener('mousedown', onBackdrop);
    document.addEventListener('keydown', onKey, true);
  }

  function positionMenu(menu, anchor) {
    menu.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const left = Math.min(rect.right - menuRect.width, window.innerWidth - menuRect.width - 12);
    let top = rect.bottom + 8;
    if (top + menuRect.height > window.innerHeight - 12) top = rect.top - menuRect.height - 8;
    menu.style.left = `${Math.max(12, left)}px`;
    menu.style.top = `${Math.max(12, top)}px`;
  }

  function openServiceMenu(anchor, entry) {
    if (!entry) return;
    hideMenus();
    serviceMenuEntry = entry;

    const menu = $('#service-menu');
    menu.innerHTML = `
      <div class="service-menu-label">${esc(entry.title)}${entry.artist ? ` · ${esc(entry.artist)}` : ''}</div>
      ${SERVICES.filter((service) => !service.creator).map(
        (service) => `
          <button class="service-menu-item" data-menu-service="${service.id}">
            <span class="svc-badge" style="--svc:${service.color}">${esc(service.short)}</span>
            <span>${esc(service.name)}</span>
          </button>`
      ).join('')}`;

    positionMenu(menu, anchor);
  }

  function openAddMenu(anchor, entries) {
    if (!entries.length) return;
    hideMenus();
    ctxEntries = entries;

    const menu = $('#ctx-menu');
    const label =
      entries.length === 1
        ? t('menu.addOneTo', { title: entries[0].title })
        : t('menu.addManyTo', { count: entries.length });
    const playlists = state.collection.playlists;

    const current = currentItem();
    const queueable = !(entries.length === 1 && current && entries[0].id === current.id);
    const tasteEntry = entries.length === 1 && entries[0].kind !== 'radio' ? entries[0] : null;
    const tasteArtist = tasteEntry ? primaryArtist(tasteEntry.artist) : '';
    const trackLiked = tasteEntry ? tasteTrackValue(tasteEntry) > 0 : false;
    const trackDisliked = tasteEntry ? tasteTrackValue(tasteEntry) < 0 : false;
    const artistLiked = tasteEntry ? tasteArtistValue(tasteEntry) > 0 : false;
    const artistDisliked = tasteEntry ? tasteArtistValue(tasteEntry) < 0 : false;
    menu.innerHTML = `
      ${
        entries.length === 1 && entries[0].title
          ? `<button class="service-menu-item" data-ctx-share>
              <span class="menu-ic">${ICONS.copy}</span>
              <span class="menu-text">${t('menu.copyShare')}</span>
            </button>
            <button class="service-menu-item" data-ctx-details>
              <span class="menu-ic">${ICONS.info}</span>
              <span class="menu-text">${t('menu.details')}</span>
            </button>
            <button class="service-menu-item" data-ctx-later>
              <span class="menu-ic">${ICONS.clock}</span>
              <span class="menu-text">${isLater(entries[0].id) ? t('menu.laterRemove') : t('menu.laterAdd')}</span>
            </button>`
          : ''
      }
      ${
        queueable
          ? `<button class="service-menu-item" data-ctx-queue="next">
              <span class="menu-ic">${ICONS.queueNext}</span>
              <span class="menu-text">${t('menu.playNext')}</span>
            </button>
            <button class="service-menu-item" data-ctx-queue="end">
              <span class="menu-ic">${ICONS.list}</span>
              <span class="menu-text">${t('menu.addToQueue')}</span>
            </button>
            <div class="menu-sep"></div>`
          : ''
      }
      ${
        tasteEntry
          ? `<button class="service-menu-item" data-ctx-radio>
               <span class="menu-ic">${ICONS.radio}</span>
               <span class="menu-text">${t('menu.trackRadio')}</span>
             </button>
             <div class="menu-sep"></div>`
          : ''
      }
      ${
        tasteEntry
          ? `<div class="service-menu-label">${t('menu.taste')}</div>
             <button class="service-menu-item" data-ctx-taste="like">
               <span class="menu-ic">${ICONS.like}</span>
               <span class="menu-text">${t('menu.moreLikeThis')}</span>
               ${trackLiked ? '<span class="menu-count">✓</span>' : ''}
             </button>
             <button class="service-menu-item" data-ctx-taste="dislike">
               <span class="menu-ic">${ICONS.dislike}</span>
               <span class="menu-text">${t('menu.lessLikeThis')}</span>
               ${trackDisliked ? '<span class="menu-count">✓</span>' : ''}
             </button>
             ${
               tasteArtist
                 ? `<button class="service-menu-item" data-ctx-taste="artist-like">
                      <span class="menu-ic">${ICONS.like}</span>
                      <span class="menu-text">${t('menu.moreFrom', { artist: esc(tasteArtist) })}</span>
                      ${artistLiked ? '<span class="menu-count">✓</span>' : ''}
                    </button>
                    <button class="service-menu-item" data-ctx-taste="artist-dislike">
                      <span class="menu-ic">${ICONS.dislike}</span>
                      <span class="menu-text">${t('menu.lessFrom', { artist: esc(tasteArtist) })}</span>
                      ${artistDisliked ? '<span class="menu-count">✓</span>' : ''}
                    </button>`
                 : ''
             }
             <div class="menu-sep"></div>`
          : ''
      }
      <div class="service-menu-label">${esc(label)}</div>
      ${playlists
        .map(
          (playlist) => `
            <button class="service-menu-item" data-ctx-playlist="${esc(playlist.id)}">
              <span class="menu-ic">${ICONS.list}</span>
              <span class="menu-text">${esc(playlist.name)}</span>
              <span class="menu-count">${playlist.items.length}</span>
            </button>`
        )
        .join('')}
      ${playlists.length ? '<div class="menu-sep"></div>' : ''}
      <button class="service-menu-item" data-ctx-new>
        <span class="menu-ic">${ICONS.plus}</span>
        <span class="menu-text">${t('menu.newPlaylist')}</span>
      </button>`;

    positionMenu(menu, anchor);
  }

  function showEntryDetails(entry) {
    if (!entry) return;
    const license = entry.license || (licenseCategory(entry) === 'other' ? '' : licenseCategory(entry));
    const rows = [
      [t('details.title'), entry.title],
      [t('details.artist'), entry.artist],
      [t('details.album'), entry.album],
      [t('details.length'), entry.duration ? fmtTime(entry.duration) : ''],
      [t('details.source'), entry.sourceLabel || entry.kind],
      [t('details.license'), license],
      [t('details.streamSafe'), streamSafe(entry) ? t('details.yes') : t('details.no')],
      [t('details.file'), entry.path],
      [t('details.link'), entry.link],
    ].filter(([, value]) => value);
    const html = `<div class="detail-list">${rows
      .map(([label, value]) =>
        String(value).startsWith('http')
          ? `<div class="detail-row"><span>${esc(label)}</span><a href="${esc(value)}" rel="noopener">${esc(value)}</a></div>`
          : `<div class="detail-row"><span>${esc(label)}</span><strong title="${esc(value)}">${esc(value)}</strong></div>`
      )
      .join('')}</div>`;
    openDialog({
      title: t('details.heading'),
      html,
      input: false,
      confirm: t('common.close'),
      info: true,
    });
  }

  async function startTrackRadio(entry) {
    if (!entry || entry.kind === 'radio') return;
    const seed = queueCopy(entry);
    state.queue = queueSlice.replace([seed], 0, 'track-radio', { shuffleBase: null });
    playFromQueue(0);
    const added = await fetchAutoplay(seed, state.queue, 0).catch(() => 0);
    toast(
      added
        ? t('radio.trackStarted', { title: entry.title, count: added })
        : t('radio.trackStartedSolo', { title: entry.title })
    );
  }

  async function startArtistRadio() {
    const top = listEntries('artist');
    if (!top.length) return;
    playList('artist', 0);
    const added = await fetchAutoplay(top[0], state.queue, state.queue.index).catch(() => 0);
    toast(
      added
        ? t('radio.artistStarted', { count: added })
        : t('radio.artistStartedSolo')
    );
  }

  async function startAlbumRadio() {
    const list = listEntries('album');
    if (!list.length) return;
    playList('album', 0);
    const added = await fetchAutoplay(list[0], state.queue, state.queue.index).catch(() => 0);
    toast(added ? t('radio.albumStarted', { count: added }) : t('radio.albumStartedSolo'));
  }

  function hideMenus() {
    const service = $('#service-menu');
    const ctx = $('#ctx-menu');
    if (service) service.hidden = true;
    if (ctx) ctx.hidden = true;
  }

  /* ---------------------------------------------------------------- *
   * Sidebar
   * ---------------------------------------------------------------- */

  const NAV_STATE_KEY = STORAGE.nav;
  const savedNav = readJSON(NAV_STATE_KEY, {});
  let navState = Object.assign(
    { services: false, creator: false, folders: {} },
    savedNav && typeof savedNav === 'object' ? savedNav : {}
  );
  if (!navState.folders || typeof navState.folders !== 'object') navState.folders = {};

  function saveNavState() {
    writeJSON(NAV_STATE_KEY, {
      services: Boolean(navState.services),
      creator: Boolean(navState.creator),
      folders: navState.folders,
    });
  }

  function serviceButton(service) {
    return `
      <button class="nav-item service-item" data-service="${service.id}">
        <span class="svc-badge" style="--svc:${service.color}">${esc(service.short)}</span>
        <span class="svc-name">${esc(service.name)}</span>
      </button>`;
  }

  function syncServiceActive() {
    $$('#service-nav .service-item, #creator-nav .service-item').forEach((button) => {
      button.classList.toggle('active', button.dataset.service === state.currentService);
    });
  }

  function renderServiceNav() {
    const music = SERVICES.filter((service) => !service.creator);
    const featured = music.filter((service) => service.featured);
    const extra = music
      .filter((service) => !service.featured)
      .sort((a, b) => a.name.localeCompare(b.name, CMI18n.locale()));
    const host = $('#service-nav');
    if (host) {
      host.innerHTML = `
        ${featured.map(serviceButton).join('')}
        <div id="service-extra" class="service-extra" ${navState.services ? '' : 'hidden'}>
          ${extra.map(serviceButton).join('')}
        </div>
        ${
          extra.length
            ? `<button class="nav-more" id="btn-services-more" aria-expanded="${navState.services}">
                 <span class="nav-more-sign">${navState.services ? '−' : '+'}</span>
                 <span>${navState.services ? t('nav.lessServices') : t('nav.moreServices', { count: extra.length })}</span>
                 <span class="nav-chevron ${navState.services ? 'open' : ''}">›</span>
               </button>`
            : ''
        }`;
    }
    const count = $('#service-count');
    if (count) count.textContent = String(music.length);

    const creatorNav = $('#creator-nav');
    if (creatorNav) {
      creatorNav.innerHTML = SERVICES.filter((service) => service.creator).map(serviceButton).join('');
      creatorNav.hidden = !navState.creator;
    }
    const toggle = document.querySelector('[data-nav-toggle="creator"]');
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(Boolean(navState.creator)));
      toggle.classList.toggle('open', Boolean(navState.creator));
    }
  }

  /* ---------------------------------------------------------------- *
   * Navigation position (2.5.1): side is the classic sidebar, top moves
   * the primary views into the title bar and keeps everything else in a
   * slide-over sidebar.
   * ---------------------------------------------------------------- */
  function applyNavLayout(mode, options = {}) {
    const next = mode === 'top' ? 'top' : 'side';
    state.settings.navLayout = next;
    document.documentElement.dataset.nav = next;
    $$('[data-nav-layout]').forEach((btn) => {
      const active = btn.dataset.navLayout === next;
      btn.classList.toggle('active', active);
      if (btn.classList.contains('un-choice-card')) btn.setAttribute('aria-pressed', String(active));
    });
    if (next !== 'top') closeNavDrawer();
    if (options.save !== false) saveSettings();
  }

  function setNavLayout(mode) {
    applyNavLayout(mode);
    renderSettings();
  }

  // Floating player bar (2.6): rounded pill above the window edge. The CSS
  // variable --player-space keeps the grid, sidebar and queue in step.
  function applyPlayerFloat(on, options = {}) {
    const next = Boolean(on);
    state.settings.playerFloat = next;
    document.documentElement.dataset.player = next ? 'float' : 'bar';
    if (options.save !== false) saveSettings();
    if (options.render !== false) renderSettings();
  }

  function openNavDrawer() {
    if (document.documentElement.dataset.nav !== 'top') return;
    $('#sidebar').classList.add('open');
    $('#nav-backdrop').hidden = false;
    $('#btn-nav-drawer').setAttribute('aria-expanded', 'true');
  }

  function closeNavDrawer() {
    $('#sidebar').classList.remove('open');
    $('#nav-backdrop').hidden = true;
    $('#btn-nav-drawer').setAttribute('aria-expanded', 'false');
  }

  function wireNavLayout() {
    $$('#topnav [data-view]').forEach((button) => {
      button.addEventListener('click', () => showView(button.dataset.view));
    });
    $('#btn-nav-drawer').addEventListener('click', (event) => {
      event.stopPropagation();
      if ($('#sidebar').classList.contains('open')) closeNavDrawer();
      else openNavDrawer();
    });
    $('#nav-backdrop').addEventListener('click', closeNavDrawer);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && $('#sidebar').classList.contains('open')) closeNavDrawer();
    });
    $('#btn-top-queue').addEventListener('click', () => toggleQueuePanel());
    $('#btn-top-notice').addEventListener('click', () => showUpdateNotice());
    $('#btn-top-theme').addEventListener('click', () => openSettings('look'));
    $('#btn-top-profile').addEventListener('click', () => openSettings('system'));
    updateTopbarClock();
    setInterval(() => {
      updateTopbarClock();
      if (state.view === 'home') updateHomeGreeting();
    }, 30000);
  }

  function updateHomeGreeting() {
    const el = $('#home-greeting');
    if (el) el.textContent = t(`home.greeting.${greetingKey()}`);
  }

  function updateTopbarClock() {
    const el = $('#topbar-clock');
    if (!el) return;
    const now = new Date();
    el.textContent = new Intl.DateTimeFormat(CMI18n.locale(), {
      hour: '2-digit',
      minute: '2-digit',
    }).format(now);
    el.title = CMI18n.date(now, {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  function navLayoutPanel() {
    const mode = state.settings.navLayout === 'top' ? 'top' : 'side';
    return `
      <div class="panel" id="nav-layout-panel">
        <h3>${t('settings.look.navTitle')}</h3>
        <p class="muted small">${t('settings.look.navHint')}</p>
        <div class="row">
          <button class="radio-tag ${mode === 'side' ? 'active' : ''}" data-nav-layout="side">${t('settings.look.navSide')}</button>
          <button class="radio-tag ${mode === 'top' ? 'active' : ''}" data-nav-layout="top">${t('settings.look.navTop')}</button>
        </div>
        <p class="muted small" style="margin-top:10px"><button class="link-btn" data-show-update-notice>${t('settings.look.navNotice')}</button></p>
      </div>`;
  }

  function showUpdateNotice(version = currentVersion(), previous = '') {
    const card = $('#update-notice');
    if (!card) return;
    const versions = previous ? whatsNewVersions(version, previous) : WHATS_NEW[version] ? [version] : [];
    const notesFor = (entry) =>
      CMI18n.lang() === 'en' && WHATS_NEW_EN[entry] ? WHATS_NEW_EN[entry] : WHATS_NEW[entry] || [];
    const notes = (versions.length ? versions : [version]).flatMap(notesFor);
    const list = $('#un-list');
    if (list) list.innerHTML = notes.map((line) => `<li>${esc(line)}</li>`).join('');
    card.hidden = false;
    applyNavLayout(state.settings.navLayout, { save: false });
  }

  function hideUpdateNotice() {
    const card = $('#update-notice');
    if (card) card.hidden = true;
  }

  function wireUpdateNotice() {
    const card = $('#update-notice');
    if (!card) return;
    card.addEventListener('click', (event) => {
      const action = event.target.closest('[data-un]');
      if (!action) return;
      event.preventDefault();
      const kind = action.dataset.un;
      if (kind === 'kofi') {
        bridge.openExternal(SUPPORT_URL);
        return;
      }
      hideUpdateNotice();
      if (kind === 'settings') openSettings('look');
    });
    document.addEventListener('click', (event) => {
      const nav = event.target.closest('[data-nav-layout]');
      if (nav) {
        setNavLayout(nav.dataset.navLayout);
        return;
      }
      if (event.target.closest('[data-show-update-notice]')) showUpdateNotice();
    });
  }

  function buildSidebar() {
    renderServiceNav();
    renderLibraryNav();
  }

  function renderLibraryNav() {
    const count = $('#fav-count');
    if (count) count.textContent = state.collection.favorites.length || '';
    const laterCount = $('#later-count');
    if (laterCount) laterCount.textContent = state.later.length || '';

    const host = $('#playlist-nav');
    if (!host) return;

    const playlists = state.collection.playlists
      .slice()
      .sort(
        (a, b) =>
          Number(Boolean(b.smart)) - Number(Boolean(a.smart)) ||
          a.name.localeCompare(b.name, CMI18n.locale())
      );
    const playlistButton = (playlist) => `
      <button
        class="nav-item playlist-item ${
          state.view === 'playlist' && state.currentPlaylist === playlist.id ? 'active' : ''
        }"
        data-playlist="${esc(playlist.id)}"
        data-drop="playlist:${esc(playlist.id)}"
        title="${esc(playlist.name)}${playlist.smart ? t('nav.smartSuffix') : ''}"
      >
        <span class="nav-ic">${playlist.smart ? ICONS.spark : ICONS.list}</span>
        <span class="svc-name">${esc(playlist.name)}</span>
        <span class="nav-count">${playlist.items.length || ''}</span>
      </button>`;
    const inFolder = (folderId) => playlists.filter((playlist) => playlist.folderId === folderId);
    const loose = playlists.filter((playlist) => !folderForPlaylist(playlist));
    const folders = state.collection.folders
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, CMI18n.locale()));
    host.innerHTML = `${loose.map(playlistButton).join('')}${folders
      .map((folder) => {
        const items = inFolder(folder.id);
        const open = navState.folders[folder.id] !== false;
        return `<div class="nav-folder" data-folder="${esc(folder.id)}">
          <div class="nav-folder-head">
            <button class="nav-item nav-folder-toggle" data-folder-toggle="${esc(folder.id)}" aria-expanded="${open}">
              <span class="nav-ic nav-folder-chevron">${open ? '▾' : '▸'}</span>
              <span class="svc-name">${esc(folder.name)}</span>
              <span class="nav-count">${items.length || ''}</span>
            </button>
            <button class="nav-folder-menu" data-folder-menu="${esc(folder.id)}" title="${t('folder.menu')}">⋯</button>
          </div>
          <div class="nav-folder-items" ${open ? '' : 'hidden'}>${items.map(playlistButton).join('')}</div>
        </div>`;
      })
      .join('')}`;
  }

  /* ---------------------------------------------------------------- *
   * Home
   * ---------------------------------------------------------------- */

  function updateStatusChips() {
    const row = $('#status-row');
    if (!row) return;

    const widevine = state.info && state.info.widevine;
    // Widevine ist eine Electron-Sache (eingebettete Web-Player). Handy, TV und
    // Web-App laden keine DRM-Module – dort wäre die Warnung nur Lärm.
    const chips = [
      ...(bridge.isElectron
        ? [
            widevine
              ? `<span class="status-chip ok"><i></i>Widevine ${esc(widevine.version)}</span>`
              : `<span class="status-chip warn"><i></i>${t('status.noWidevine')}</span>`,
          ]
        : []),
      `<span class="status-chip ok"><i></i>${
        state.settings.systemBrowser ? t('status.systemBrowser') : t('status.embedded')
      }</span>`,
      `<span class="status-chip"><i></i>${t('status.localTracks', { count: state.library.tracks.length })}</span>`,
      `<span class="status-chip"><i></i>${t('status.favorites', { count: state.collection.favorites.length })}</span>`,
    ];

    readyPlugins().forEach((plugin) => {
      chips.push(`<span class="status-chip ok"><i></i>${t('status.pluginActive', { name: esc(plugin.name) })}</span>`);
    });

    const idle = state.plugins.list.filter((plugin) => !plugin.enabled);
    if (idle.length) {
      chips.push(
        `<button class="status-chip action" data-home-action="settings"><i></i>${
          idle.length === 1
            ? t('status.pluginsIdleOne')
            : t('status.pluginsIdleMany', { count: idle.length })
        }</button>`
      );
    }

    row.innerHTML = chips.join('');
  }

  /* ---------------------------------------------------------------- *
   * Listening history (local only) – feeds suggestions and "Wiederentdecken"
   *
   * A title counts as heard after 20 s (12 s for 30-s previews). Radio is
   * not recorded. Stored in localStorage, max. 300 titles, never sent anywhere
   * except the artist names used for suggestions (same as favourites).
   * ---------------------------------------------------------------- */

  const HISTORY_MAX = 300;
  const DAY = 24 * 60 * 60 * 1000;
  let history = loadHistory();
  const listen = { id: null, secs: 0, last: 0, counted: false };

  function loadHistory() {
    const stored = readJSON(STORAGE.history, []);
    return (Array.isArray(stored) ? stored : [])
      .filter((row) => row && validEntry(row.entry))
      .map((row) => ({
        entry: migrateEntry(row.entry),
        plays: Math.max(1, Number(row.plays) || 1),
        first: Number(row.first) || Date.now(),
        last: Number(row.last) || Date.now(),
      }));
  }

  function recordPlay(entry) {
    if (!entry || entry.kind === 'radio' || !validEntry(entry)) return;
    history = CMCollection.recordHistory(history, storable(entry), Date.now(), HISTORY_MAX);
    writeJSON(STORAGE.history, history);
    invalidateMixes();
    renderHomeRecent();
    statsPlay(entry);
  }

  /* ---------------------------------------------------------------- *
   * Taste profile
   *
   * "Mehr davon / weniger davon" sets an explicit value per title and per
   * artist. Favourites, listening history and early skips add softer signals.
   * Everything is stored locally; artist names are the only thing used for
   * suggestions (same as favourites already were).
   * ---------------------------------------------------------------- */

  // Rules live in renderer/core/taste.js; this is the state wiring.
  const {
    artistKey: tasteArtistKey,
    trackKey: tasteEntryKey,
    trimMap: trimTasteMap,
    feedback: tasteFeedback,
    skip: tasteSkipRaw,
    stats: tasteStatsRaw,
  } = CMTaste;

  function tasteTrackValue(entry) {
    return CMTaste.trackValue(state.taste, entry);
  }

  function tasteArtistValue(entry) {
    return CMTaste.artistValue(state.taste, entry);
  }

  function tasteSkipPenalty(entry) {
    return CMTaste.skipPenalty(state.taste, entry, Date.now());
  }

  function tasteScore(entry) {
    return CMTaste.score(state.taste, entry, { favoriteIds: favIds, history, now: Date.now() });
  }

  function tasteArtists(limit = 5) {
    return CMTaste.artists(
      {
        taste: state.taste,
        favorites: state.collection.favorites,
        playlists: state.collection.playlists,
        history,
        now: Date.now(),
      },
      limit
    );
  }

  function persistTaste() {
    state.taste.revision = (Number(state.taste.revision) || 0) + 1;
    trimTasteMap(state.taste.tracks);
    trimTasteMap(state.taste.artists);
    writeJSON(STORAGE.taste, state.taste);
  }

  function setTasteFeedback(entries, target, value) {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean);
    if (!list.length) return;
    const { changed, toggledOff } = tasteFeedback(state.taste, list, target, value, Date.now());
    if (!changed) return;
    persistTaste();
    invalidateMixes();
    const label = target === 'artist' ? t('tst.artist') : t('tst.title');
    const name =
      target === 'artist'
        ? `„${primaryArtist(list[0].artist) || list[0].title}“`
        : list.length === 1
          ? `„${list[0].title}“`
          : t('tst.trackCount', { count: list.length });
    if (toggledOff === changed) toast(t('tst.tasteReset', { label, name }));
    else toast(t(value > 0 ? 'tst.tasteMore' : 'tst.tasteLess', { name }));
    if (state.view === 'mixes') renderMixes();
    renderHomeMixes();
    scheduleRecsRefresh(1200);
  }

  function noteSkip(entry) {
    const added = tasteSkipRaw(state.taste, entry, {
      played: Number(audio.currentTime) || 0,
      duration: Number(audio.duration) || 0,
      paused: audio.paused,
      now: Date.now(),
    });
    if (!added) return;
    persistTaste();
    invalidateMixes();
  }

  function tasteStats() {
    return tasteStatsRaw(state.taste, {
      favorites: state.collection.favorites,
      playlists: state.collection.playlists,
      history,
      now: Date.now(),
      limit: 6,
    });
  }

  function trackListening() {
    const item = currentItem();
    if (!item || audio.paused) {
      listen.last = 0;
      return;
    }
    if (listen.id !== item.id) {
      listen.id = item.id;
      listen.secs = 0;
      listen.counted = false;
      listen.last = 0;
    }
    const now = performance.now();
    const delta = listen.last ? Math.min(2, (now - listen.last) / 1000) : 0;
    listen.secs += delta;
    statsListen(item, delta);
    listen.last = now;
    const needed = state.nowMode === 'preview' || item.kind === 'preview' ? 12 : 20;
    if (!listen.counted && listen.secs >= needed) {
      listen.counted = true;
      recordPlay(item);
    }
  }

  // Titles you liked (several plays or a favourite) but have not heard for a while.
  function rediscoverEntries() {
    const now = Date.now();
    const seen = new Set();
    const out = [];
    history
      .filter((row) => now - row.last > 10 * DAY && row.plays >= 2)
      .sort((a, b) => b.plays - a.plays || a.last - b.last)
      .forEach((row) => {
        if (seen.has(row.entry.id)) return;
        seen.add(row.entry.id);
        out.push(row.entry);
      });
    const recent = new Map(history.map((row) => [row.entry.id, row.last]));
    state.collection.favorites
      .filter((entry) => entry.kind !== 'radio' && now - (recent.get(entry.id) || entry.addedAt || now) > 21 * DAY)
      .forEach((entry) => {
        if (seen.has(entry.id)) return;
        seen.add(entry.id);
        out.push(entry);
      });
    return out.slice(0, 18);
  }

  // The last titles you heard – newest first, radio excluded.
  function recentEntries(limit = 12) {
    return CMCollection.recent(history, limit);
  }

  function renderHomeRecent() {
    const host = $('#home-recent');
    const section = $('#home-recent-section');
    if (!host || !section) return;
    const list = recentEntries(12);
    section.hidden = !list.length;
    host.innerHTML = list.map((entry, index) => chartCard(entry, index, 'recent')).join('');
  }

  function renderHomePlaylists() {
    const host = $('#home-playlists');
    const section = $('#home-playlists-section');
    if (!host || !section) return;
    const lists = state.collection.playlists.slice(0, 8);
    section.hidden = !lists.length;
    host.innerHTML = lists
      .map(
        (playlist) => `
          <button class="home-playlist" data-home-playlist="${esc(playlist.id)}" title="${esc(playlist.name)}">
            <span class="home-playlist-cover">${coverMosaic(playlist)}</span>
            <span class="home-playlist-name">${esc(playlist.name)}</span>
            <span class="home-playlist-count">${t('cmd.tracks', { count: playlist.items.length })}</span>
          </button>`
      )
      .join('');
  }

  // The last queue (2.6): saved when the app hides/closes, offered on the home
  // page as "Weiterhören" – never started automatically.
  function loadSession() {
    const stored = readJSON(STORAGE.session, null);
    if (!stored || typeof stored !== 'object' || !Array.isArray(stored.items)) return null;
    const at = Number(stored.at) || 0;
    if (at && Date.now() - at > 21 * 24 * 60 * 60 * 1000) return null;
    const items = stored.items.filter(validEntry).map(migrateEntry).slice(0, 60);
    if (!items.length) return null;
    const index = Math.min(Math.max(0, Math.trunc(Number(stored.index)) || 0), items.length - 1);
    return { items, index, pos: Math.max(0, Number(stored.pos) || 0), at };
  }

  function saveSessionNow() {
    const { items, index } = state.queue;
    const current = items[index];
    if (!current || current.kind === 'radio') return;
    const trimmed = items.slice(0, 60).map(storable).filter(validEntry);
    if (!trimmed.length) return;
    writeJSON(STORAGE.session, {
      items: trimmed,
      index: Math.min(index, trimmed.length - 1),
      pos: Number(audio.currentTime) || 0,
      at: Date.now(),
    });
  }

  function renderHomeSession() {
    const section = $('#home-session-section');
    const host = $('#home-session');
    if (!section || !host) return;
    const session = state.session;
    section.hidden = !session;
    if (!session) {
      host.innerHTML = '';
      return;
    }
    const entry = session.items[session.index];
    if (!entry) {
      section.hidden = true;
      return;
    }
    host.innerHTML = `
      <div class="session-card">
        <button class="resume-card" data-session-action="restore" title="${esc(
          t('session.continue', { title: entry.title })
        )}">
          <span class="resume-cover">${
            entry.artwork ? `<img src="${esc(entry.artwork)}" alt="" loading="lazy" />` : ICONS.note
          }</span>
          <span class="resume-body">
            <strong>${esc(entry.title)}</strong>
            <small>${esc(entry.artist || entry.album || '')}</small>
            <small class="muted">${esc(
              t('session.count', { count: session.items.length })
            )}${session.pos > 1 ? ` · ${esc(t('session.at', { time: fmtTime(session.pos) }))}` : ''}</small>
          </span>
          <span class="session-play">${PLAY_SVG}</span>
        </button>
        <button class="icon-btn session-dismiss" data-session-action="dismiss" title="${t('session.dismiss')}">
          ${ICONS.close}
        </button>
      </div>`;
  }

  function restoreSession() {
    const session = state.session;
    if (!session) return;
    state.session = null;
    writeJSON(STORAGE.session, {});
    renderHomeSession();
    state.queue = queueSlice.replace(session.items, session.index, 'session', { shuffleBase: null });
    playFromQueue(session.index, { startAt: session.pos });
  }

  function dismissSession() {
    state.session = null;
    writeJSON(STORAGE.session, {});
    renderHomeSession();
    toast(t('session.dismissed'));
  }

  // Multi-select in song lists (Ctrl/Cmd+click, Shift+click for a range).
  function selectionEntries() {
    if (!state.selection.listKey || !state.selection.ids.size) return [];
    return listEntries(state.selection.listKey).filter((entry) => entry && state.selection.ids.has(entry.id));
  }

  function isSelected(listKey, id) {
    return state.selection.listKey === listKey && state.selection.ids.has(id);
  }

  function clearSelection() {
    state.selection = { listKey: '', ids: new Set(), anchor: -1 };
    paintSelection();
    renderSelectionBar();
  }

  function paintSelection() {
    $$('#content .song-row[data-track-id]').forEach((row) => {
      row.classList.toggle(
        'selected',
        state.selection.listKey === row.dataset.list && state.selection.ids.has(row.dataset.trackId)
      );
    });
  }

  function renderSelectionBar() {
    const bar = $('#selection-bar');
    if (!bar) return;
    const entries = selectionEntries();
    if (!entries.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    bar.innerHTML = `
      <span class="sel-count">${t('sel.count', { count: entries.length })}</span>
      <button class="btn ghost small" data-sel-action="play">${ICONS.play} ${t('sel.play')}</button>
      <button class="btn ghost small" data-sel-action="queue">${ICONS.queueNext} ${t('sel.queue')}</button>
      <button class="btn ghost small" data-sel-action="playlist">${ICONS.plus} ${t('sel.playlist')}</button>
      <button class="btn ghost small" data-sel-action="favorite">${ICONS.heart} ${t('sel.favorite')}</button>
      <button class="btn ghost small" data-sel-action="later">${ICONS.clock} ${t('sel.later')}</button>
      <button class="icon-btn" data-sel-action="clear" title="${t('sel.clear')}">${ICONS.close}</button>`;
  }

  function selectRow(listKey, index, entry, event) {
    const selection = state.selection;
    if (event.shiftKey && selection.listKey === listKey && selection.anchor >= 0) {
      const list = listEntries(listKey);
      const from = Math.min(selection.anchor, index);
      const to = Math.max(selection.anchor, index);
      const ids = new Set();
      for (let i = from; i <= to; i += 1) if (list[i]) ids.add(list[i].id);
      selection.ids = ids;
    } else if (event.ctrlKey || event.metaKey) {
      if (selection.listKey !== listKey) {
        selection.listKey = listKey;
        selection.ids = new Set();
      }
      if (selection.ids.has(entry.id)) selection.ids.delete(entry.id);
      else selection.ids.add(entry.id);
      selection.anchor = index;
    } else {
      selection.listKey = listKey;
      selection.ids = new Set([entry.id]);
      selection.anchor = index;
    }
    paintSelection();
    renderSelectionBar();
  }

  function playSelection() {
    const entries = selectionEntries();
    if (!entries.length) return;
    const items = entries.map((entry) => queueCopy(entry));
    state.queue = queueSlice.replace(items, 0, 'selection', { shuffleBase: null });
    clearSelection();
    playFromQueue(0);
  }

  function queueSelection() {
    const entries = selectionEntries();
    if (!entries.length) return;
    enqueue(entries, 'end');
    clearSelection();
  }

  function favoriteSelection() {
    const entries = selectionEntries();
    if (!entries.length) return;
    const add = CMCollection.fresh(state.collection.favorites, entries.map((entry) => storable(entry)));
    if (add.length) {
      state.collection.favorites = add.concat(state.collection.favorites);
      onCollectionChanged({ favorites: true });
      toast(t('sel.addedFavorites', { count: add.length }));
    } else {
      toast(t('sel.alreadyFavorites'));
    }
    clearSelection();
  }

  function isLater(id) {
    return state.later.some((entry) => entry.id === id);
  }

  function toggleLater(entry) {
    if (!entry || !validEntry(entry)) return false;
    const at = state.later.findIndex((item) => item.id === entry.id);
    if (at >= 0) {
      state.later.splice(at, 1);
      toast(t('later.removed', { title: entry.title }));
    } else {
      state.later = [storable(entry)].concat(state.later).slice(0, 200);
      toast(t('later.added', { title: entry.title }));
    }
    writeJSON(STORAGE.later, state.later);
    renderLibraryNav();
    if (state.view === 'later') renderLater();
    return at < 0;
  }

  function filteredLater() {
    const words = String(state.laterQuery || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/\s+/)
      .filter(Boolean);
    return state.later.filter((entry) => {
      if (!words.length) return true;
      const hay = `${entry.title || ''} ${entry.artist || ''} ${entry.album || ''}`
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '');
      return words.every((word) => hay.includes(word));
    });
  }

  function laterRowsHtml() {
    const list = filteredLater();
    if (list.length) {
      return `<div class="song-list">${list.map((entry, index) => songRow(entry, index, 'later')).join('')}</div>`;
    }
    if (String(state.laterQuery || '').trim()) {
      return `<div class="empty compact">
                <div class="empty-icon">⌕</div>
                <h3>${t('search.noHits')}</h3>
                <p>${t('later.noMatch')}</p>
              </div>`;
    }
    return `<div class="empty compact">
              <div class="empty-icon">◷</div>
              <h3>${t('later.emptyTitle')}</h3>
              <p>${t('later.emptyText')}</p>
              <button class="btn primary" data-later-action="search">${t('home.searchSongs')}</button>
            </div>`;
  }

  function updateLaterRows() {
    const host = $('#later-rows');
    if (host) host.innerHTML = laterRowsHtml();
    const count = $('#later-view-count');
    if (count) {
      count.textContent = String(state.laterQuery || '').trim()
        ? t('playlist.countOf', { shown: filteredLater().length, total: state.later.length })
        : '';
    }
  }

  function renderLater() {
    const host = $('#view-later');
    if (!host) return;
    const total = state.later.length;
    const list = filteredLater();
    host.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('nav.groupLibrary')}</div>
            <h2>${t('nav.later')}</h2>
            <p>${total ? t('later.summary', { count: total }) : t('later.intro')}</p>
          </div>
          <div class="page-actions">
            ${total ? `<button class="btn ghost small" data-later-action="clear">${t('later.clear')}</button>` : ''}
            ${
              list.length
                ? `<button class="btn ghost small" data-later-action="shuffle">${ICONS.shuffle} ${t('player.shuffle')}</button>
                   <button class="btn primary small" data-later-action="play">${ICONS.play} ${t('row.play')}</button>`
                : ''
            }
          </div>
        </div>
        ${
          total > 1
            ? `<div class="playlist-tools">
                 <input id="later-filter" type="search" placeholder="${t('later.searchPlaceholder')}" value="${esc(
                   state.laterQuery
                 )}" spellcheck="false" aria-label="${t('later.searchAria')}" />
                 <span class="muted small" id="later-view-count">${
                   String(state.laterQuery || '').trim()
                     ? esc(t('playlist.countOf', { shown: list.length, total }))
                     : ''
                 }</span>
               </div>`
            : ''
        }
        <div id="later-rows">${laterRowsHtml()}</div>
      </div>`;
  }

  function clearLater() {
    state.later = [];
    writeJSON(STORAGE.later, []);
    renderLibraryNav();
    renderLater();
    toast(t('later.cleared'));
  }

  function laterSelection() {
    const entries = selectionEntries();
    if (!entries.length) return;
    const add = CMCollection.fresh(state.later, entries.map((entry) => storable(entry)));
    if (!add.length) {
      toast(t('later.already'));
    } else {
      state.later = add.concat(state.later).slice(0, 200);
      writeJSON(STORAGE.later, state.later);
      renderLibraryNav();
      if (state.view === 'later') renderLater();
      toast(t('later.addedMany', { count: add.length }));
    }
    clearSelection();
  }

  function renderHomeRediscover() {
    const host = $('#home-rediscover');
    const section = $('#home-rediscover-section');
    if (!host || !section) return;
    const list = rediscoverEntries();
    section.hidden = !list.length;
    host.innerHTML = list.map((entry, index) => chartCard(entry, index, 'rediscover')).join('');
  }

  function chartsPlugin() {
    return readyPlugins('charts')[0] || null;
  }

  async function loadPluginCharts(force = false) {
    const plugin = chartsPlugin();
    if (!plugin || !bridge.pluginCharts) return;
    const current = state.pluginCharts;
    if (current.loading) return;
    if (current.loaded && current.pluginId === plugin.id && !force) return;
    state.pluginCharts = { pluginId: plugin.id, items: current.pluginId === plugin.id ? current.items : [], loading: true, loaded: false, error: null };
    renderHomeCharts();
    try {
      const result = await bridge.pluginCharts(plugin.id, 30);
      state.pluginCharts = {
        pluginId: plugin.id,
        items: (Array.isArray(result.items) ? result.items : []).map((item) => pluginEntry(plugin, item)),
        loading: false,
        loaded: true,
        error: result.error || null,
      };
    } catch (error) {
      state.pluginCharts = { pluginId: plugin.id, items: [], loading: false, loaded: true, error: error.message };
    }
    renderHomeCharts();
    mixesChanged();
  }

  async function loadReleases(force = false) {
    if (!bridge.newReleases || state.releases.loading) return;
    if (state.releases.loaded && !force) return;
    state.releases.loading = true;
    renderHomeCharts();
    try {
      const result = await bridge.newReleases();
      state.releases = {
        tracks: (Array.isArray(result.tracks) ? result.tracks : []).map((track) =>
          Object.assign(previewEntry(track), { released: track.released || '' })
        ),
        loading: false,
        loaded: true,
        error: result.errors && result.errors.length ? result.errors[0].message : null,
      };
    } catch (error) {
      state.releases = { tracks: [], loading: false, loaded: true, error: error.message };
    }
    renderHomeCharts();
    mixesChanged();
  }

  function buildHome() {
    const cards = SERVICES.filter((service) => !service.creator).map(
      (service) => `
        <article class="service-card" style="--svc:${service.color}">
          <div class="service-card-top">
            <span class="svc-badge lg" style="--svc:${service.color}">${esc(service.short)}</span>
            <div>
              <h3>${esc(service.name)}</h3>
              <p>${esc(serviceNote(service))}</p>
            </div>
          </div>
          <div class="service-card-actions">
            <button class="btn primary small" data-open="${service.id}">${t('home.open')}</button>
            <button class="btn ghost small" data-external="${service.id}">${t('topbar.openInBrowser')}</button>
          </div>
        </article>`
    ).join('');

    const full = fullMode();
    const fullPlugin = full ? matchPlugin() : null;

    $('#view-home').innerHTML = `
      <div class="page home-page">
        <section class="hero">
          <div class="hero-copy">
            <div class="eyebrow">The Music Launcher</div>
            <h1 class="home-greeting" id="home-greeting">${t(`home.greeting.${greetingKey()}`)}</h1>
            <p class="home-greeting-sub">${t('home.greetingSub')}</p>
            <div class="quick-actions">
              <button class="quick-action primary" data-home-action="search">
                ${ICONS.search} ${t('home.searchSong')} <kbd>Strg K</kbd>
              </button>
              <button class="quick-action" data-home-action="favorites">
                ${ICONS.heart} ${t('nav.favorites')}
              </button>
              <button class="quick-action" data-home-action="presets">
                ${ICONS.spark} ${t('nav.presets')}
              </button>
              <button class="quick-action" data-home-action="mixes">
                ${ICONS.star} ${t('nav.mixes')}
              </button>
              <button class="quick-action" data-home-action="creator">
                ${ICONS.scissors} ${t('nav.creator')}
              </button>
              <button class="quick-action" data-home-action="add-folder">
                ${ICONS.folder} ${t('home.addFolder')}
              </button>
              <button class="quick-action" data-home-action="radio">
                ${ICONS.radio} ${t('nav.radio')}
              </button>
              <button class="quick-action" data-home-action="musickit">
                ${ICONS.spark} MusicKit
              </button>
            </div>
          </div>
          <div class="hero-art" aria-hidden="true">
            <div class="hero-eq">${'<span></span>'.repeat(14)}</div>
            <span class="hero-badge">${
              full ? t('home.badgeFull', { name: esc(fullPlugin.name) }) : t('home.badgePreview')
            }</span>
          </div>
        </section>

        <div class="status-row" id="status-row"></div>

        <section class="home-section" id="home-resume-section" hidden>
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.resumeTitle')}</h2>
              <span class="muted small">${t('home.resumeSub')}</span>
            </div>
          </div>
          <div id="home-resume" class="resume-row"></div>
        </section>

        <section class="home-section" id="home-session-section" hidden>
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.sessionTitle')}</h2>
              <span class="muted small">${t('home.sessionSub')}</span>
            </div>
          </div>
          <div id="home-session" class="resume-row"></div>
        </section>

        <section class="home-section" id="home-recent-section" hidden>
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.recentTitle')}</h2>
              <span class="muted small">${t('home.recentSub')}</span>
            </div>
            <button class="btn ghost small" data-home-action="open-history">${t('home.openHistory')}</button>
            <button class="btn ghost small" data-home-action="play-recent">${ICONS.play} ${t('home.playRecent')}</button>
          </div>
          <div id="home-recent" class="charts-row"></div>
        </section>

        <section class="home-section" id="home-playlists-section" hidden>
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.playlistsTitle')}</h2>
              <span class="muted small">${t('home.playlistsSub')}</span>
            </div>
            <button class="btn ghost small" data-home-action="new-playlist">${ICONS.plus} ${t('home.newPlaylist')}</button>
          </div>
          <div id="home-playlists" class="playlist-row"></div>
        </section>

        <section class="home-section" id="home-friends" hidden></section>

        <section class="home-section">
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.mixesTitle')}</h2>
              <span class="muted small" id="home-mixes-sub">${t('home.mixesSub')}</span>
            </div>
            <button class="btn ghost small" data-home-action="mixes">${ICONS.star} ${t('home.allMixes')}</button>
          </div>
          <div id="home-mixes" class="mix-row"></div>
        </section>

        <section class="home-section">
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.recsTitle')}</h2>
              <span class="muted small" id="home-recs-sub">${t('home.recsSub')}</span>
            </div>
            <button class="btn ghost small" data-home-action="recs">${ICONS.refresh} ${t('home.remix')}</button>
          </div>
          <div id="home-recs" class="charts-row"></div>
        </section>

        <section class="home-section">
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.trendTitle')}</h2>
              <span class="muted small">${
                full
                  ? t('home.trendSubFull', { source: esc(fullPlugin.source.label) })
                  : t('home.trendSubPreview')
              }</span>
            </div>
            <div class="row trend-tabs">
              <button class="radio-tag ${state.trend === 'charts' ? 'active' : ''}" data-home-action="trend-charts">${t(
                'home.charts'
              )}</button>
              <button class="radio-tag ${state.trend === 'releases' ? 'active' : ''}" data-home-action="trend-releases">${t(
                'home.releases'
              )}</button>
              ${
                chartsPlugin()
                  ? `<button class="radio-tag ${state.trend === 'plugin' ? 'active' : ''}" data-home-action="trend-plugin">${esc(
                      chartsPlugin().chartsLabel || `${chartsPlugin().source.label} Charts`
                    )}</button>`
                  : ''
              }
              <button class="btn ghost small" data-home-action="refresh">${t('home.reload')}</button>
            </div>
          </div>
          <div id="home-charts" class="charts-row"></div>
        </section>

        <section class="home-section" id="home-rediscover-section" hidden>
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.rediscoverTitle')}</h2>
              <span class="muted small">${t('home.rediscoverSub')}</span>
            </div>
          </div>
          <div id="home-rediscover" class="charts-row"></div>
        </section>

        <section class="home-section">
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('home.servicesTitle')}</h2>
              <span class="muted small">${t('home.servicesSub')}</span>
            </div>
          </div>
          <div class="grid services-grid">${cards}</div>
        </section>

        <section class="home-split">
          <div class="panel home-local" id="home-local"></div>
          <div class="panel">
            <h3>${t('home.howTitle')}</h3>
            <ul class="how-list">
              <li><span>${t('home.how1')}</span></li>
              <li><span>${t('home.how2')}</span></li>
              <li><span>${t('home.how3', { plugin: full ? t('home.how3Plugin') : '' })}</span></li>
              <li><span>${t('home.how4')}</span></li>
            </ul>
            <p class="muted small" style="margin-top:12px">
              ${t('home.legal')}
            </p>
          </div>
        </section>
      </div>`;

    updateStatusChips();
    renderHomeResume();
    renderHomeSession();
    renderHomeRecent();
    renderHomePlaylists();
    renderHomeRecs();
    renderHomeMixes();
    renderHomeFriends();
    renderHomeCharts();
    renderHomeRediscover();
    renderHomeLocal();
    renderHomePanels();
    if (!state.charts.loaded) loadCharts();
  }

  async function loadCharts(force = false) {
    if (state.charts.loading) return;
    if (state.charts.loaded && !force) return;

    const previous = state.charts.tracks;
    state.charts = { tracks: previous, loading: true, loaded: false, errors: [] };
    renderHomeCharts();
    renderSearchResults();

    try {
      const result = await bridge.topTracks();
      state.charts = {
        tracks: (Array.isArray(result.tracks) ? result.tracks : []).map(previewEntry),
        loading: false,
        loaded: true,
        errors: Array.isArray(result.errors) ? result.errors : [],
      };
    } catch (error) {
      state.charts = {
        tracks: [],
        loading: false,
        loaded: true,
        errors: [{ source: 'Charts', message: error.message }],
      };
    }

    renderHomeCharts();
    renderSearchResults();
    mixesChanged();
  }

  function skeletonCards(count, className = 'chart-card', artClass = 'chart-art') {
    return Array.from(
      { length: count },
      () => `
        <div class="${className}">
          <div class="${artClass} skeleton-art"></div>
          <div class="sk-line"></div>
          <div class="sk-line short"></div>
        </div>`
    ).join('');
  }

  function renderHomeCharts() {
    const host = $('#home-charts');
    if (!host) return;
    $$('[data-home-action^="trend-"]').forEach((button) =>
      button.classList.toggle('active', button.dataset.homeAction === `trend-${state.trend}`)
    );

    if (state.trend === 'plugin' && !chartsPlugin()) state.trend = 'charts';
    if (state.trend === 'plugin') {
      const charts = state.pluginCharts;
      const plugin = chartsPlugin();
      if (charts.pluginId !== plugin.id || (!charts.loaded && !charts.loading)) {
        host.innerHTML = skeletonCards(8);
        loadPluginCharts();
        return;
      }
      if (charts.loading && !charts.items.length) {
        host.innerHTML = skeletonCards(8);
        return;
      }
      if (!charts.items.length) {
        host.innerHTML = `
          <div class="charts-empty">
            <span>${esc(charts.error || t('home.chartsErrorPlugin'))}</span>
            <button class="btn ghost small" data-home-action="refresh">${t('home.retry')}</button>
          </div>`;
        return;
      }
      host.innerHTML = charts.items.map((entry, index) => chartCard(entry, index, 'pcharts')).join('');
      return;
    }

    if (state.trend === 'releases') {
      const releases = state.releases;
      if (!releases.loaded || (releases.loading && !releases.tracks.length)) {
        host.innerHTML = skeletonCards(8);
        if (!releases.loading) loadReleases();
        return;
      }
      if (!releases.tracks.length) {
        host.innerHTML = `
          <div class="charts-empty">
            <span>${esc(releases.error || t('home.releasesError'))}</span>
            <button class="btn ghost small" data-home-action="refresh">${t('home.retry')}</button>
          </div>`;
        return;
      }
      host.innerHTML = releases.tracks.map((entry, index) => chartCard(entry, index, 'releases')).join('');
      return;
    }

    const charts = state.charts;

    if (charts.loading && !charts.tracks.length) {
      host.innerHTML = skeletonCards(8);
      return;
    }

    if (!charts.tracks.length) {
      host.innerHTML = `
        <div class="charts-empty">
          <span>${t('home.chartsError')}</span>
          <button class="btn ghost small" data-home-action="refresh">${t('home.retry')}</button>
        </div>`;
      return;
    }

    host.innerHTML = charts.tracks.map((entry, index) => chartCard(entry, index, 'charts')).join('');
  }

  function renderHomeRecs() {
    const host = $('#home-recs');
    const sub = $('#home-recs-sub');
    if (!host) return;

    const seeds = recSeeds();
    const recs = visibleRecs();

    if (!seeds.artists.length && !seeds.pluginSeeds.length) {
      if (sub) sub.textContent = t('home.recsSubPersonal');
      host.innerHTML = `
        <div class="charts-empty">
          <span>${t('home.recsEmpty')}</span>
          <button class="btn ghost small" data-home-action="search">${t('home.searchSongs')}</button>
        </div>`;
      return;
    }

    if (sub) sub.textContent = recsSubtitle();

    if (state.recs.loading && !recs.length) {
      host.innerHTML = skeletonCards(8);
      return;
    }

    if (!recs.length) {
      host.innerHTML = `
        <div class="charts-empty">
          <span>${esc(state.recs.error || t('home.recsError'))}</span>
          <button class="btn ghost small" data-home-action="recs">${t('home.retry')}</button>
        </div>`;
      return;
    }

    host.innerHTML = recs
      .slice(0, 24)
      .map((entry, index) => chartCard(entry, index, 'recs'))
      .join('');
  }

  function renderHomeLocal() {
    const host = $('#home-local');
    if (!host) return;

    const all = state.library.entries;
    // The cards resolve their clicks through visibleLocal() (sort + mood), so
    // they must be built from the same order – otherwise a click plays a
    // different file than the one shown.
    const entries = visibleLocal();

    if (!all.length) {
      host.innerHTML = `
        <div class="home-local-head">
          <div>
            <h3>${t('home.yourMusic')}</h3>
            <p>${t('home.localRuns')}</p>
          </div>
          <span class="home-local-badge">${t('home.trackCount', { count: 0 })}</span>
        </div>
        <div class="home-local-empty">
          <button class="btn primary small" data-home-action="add-folder">${t('home.addFolder')}</button>
          <span class="muted small">MP3, FLAC, WAV, M4A …</span>
        </div>`;
      return;
    }

    const rows = entries
      .slice(0, 5)
      .map((entry, index) => {
        const playing = isPlayingId(entry.id);

        return `
          <button class="home-local-row ${playing ? 'playing' : ''}"
            data-list="local" data-index="${index}" data-track-id="${esc(entry.id)}" draggable="true">
            <span class="home-local-idx">${playing ? EQ : index + 1}</span>
            <span class="home-local-meta">
              <span class="home-local-title">${esc(entry.title)}</span>
              <span class="home-local-sub">${esc(entry.artist || entry.dir || t('row.localFile'))}</span>
            </span>
            <span class="home-local-play">${ICONS.play}</span>
          </button>`;
      })
      .join('');

    host.innerHTML = `
      <div class="home-local-head">
        <div>
          <h3>${t('home.yourMusic')}</h3>
          <p>${t('home.localTracks', { count: all.length })}</p>
        </div>
        <button class="btn ghost small" data-home-action="open-local">${t('home.seeAll')}</button>
      </div>
      <div class="home-local-list">${rows || `<p class="muted small home-local-note">${t('home.noMoodTracks')}</p>`}</div>
      <div class="home-local-foot">
        <span class="muted small">${esc(state.library.folder || '')}</span>
        <button class="btn ghost small" data-home-action="add-folder">${t('home.addFolderShort')}</button>
      </div>`;
  }

  /* ---------------------------------------------------------------- *
   * Recommendations
   * ---------------------------------------------------------------- */

  function restoreRecs() {
    const stored = readJSON(STORAGE.recs, null);
    if (!stored || !Array.isArray(stored.tracks)) return {};
    return {
      tracks: stored.tracks.map(migrateEntry).filter(validEntry),
      seeds: Array.isArray(stored.seeds) ? stored.seeds.slice(0, 5) : [],
      seedKey: String(stored.seedKey || ''),
      at: Number(stored.at) || 0,
      loaded: true,
    };
  }

  function recSeeds() {
    // Explicit taste + favourites + plays + playlists − skips, computed once.
    const artists = tasteArtists(5);

    // Favourites from a source plugin: the plugin can suggest related titles.
    const pluginSeeds = [];
    state.collection.favorites.forEach((entry) => {
      if (entry.kind !== 'plugin' || !entry.refId) return;
      const plugin = pluginById(entry.pluginId);
      if (!isPluginReady(plugin) || !plugin.capabilities.related) return;

      let seed = pluginSeeds.find((known) => known.id === plugin.id);
      if (!seed) {
        seed = { id: plugin.id, refIds: [] };
        pluginSeeds.push(seed);
      }
      if (seed.refIds.length < 2) seed.refIds.push(entry.refId);
    });

    const key = `${artists.map((artist) => artist.name.toLowerCase()).join('|')}#${pluginSeeds
      .map((seed) => `${seed.id}:${seed.refIds.join(',')}`)
      .join(';')}`;
    return { artists, pluginSeeds, key };
  }

  function recsSubtitle() {
    if (state.recs.loading) return t('recs.mixing');
    if (state.recs.seeds.length) return t('recs.because', { list: formatList(state.recs.seeds.slice(0, 3)) });
    return t('recs.basedOnFavorites');
  }

  function scheduleRecsRefresh(delay = 2500) {
    clearTimeout(recsTimer);
    recsTimer = setTimeout(() => loadRecs(false), delay);
  }

  function mergeRecs(tracks, videos) {
    const out = [];
    const seen = new Set();
    let videoIndex = 0;

    const push = (entry) => {
      const key = matchKey(entry);
      if (seen.has(entry.id) || seen.has(key)) return;
      seen.add(entry.id);
      seen.add(key);
      out.push(entry);
    };

    tracks.forEach((entry, index) => {
      push(entry);
      if (index % 3 === 2 && videos[videoIndex]) push(videos[videoIndex++]);
    });
    while (videos[videoIndex]) push(videos[videoIndex++]);

    return out;
  }

  let recsTask = null;

  function loadRecs(force = false) {
    if (recsTask) {
      if (force) state.recs.pending = 'force';
      else if (!state.recs.pending) state.recs.pending = true;
      return recsTask;
    }

    recsTask = runRecs(force).finally(() => {
      recsTask = null;
      const pending = state.recs.pending;
      state.recs.pending = false;
      if (pending) return loadRecs(pending === 'force');
      return undefined;
    });
    return recsTask;
  }

  async function runRecs(force) {
    const seeds = recSeeds();

    if (!seeds.artists.length && !seeds.pluginSeeds.length) {
      state.recs = Object.assign(state.recs, {
        tracks: [], seeds: [], loading: false, loaded: true, error: null, seedKey: seeds.key, at: 0,
      });
      invalidateMixes();
      renderRecsViews();
      return;
    }

    const fresh = Date.now() - state.recs.at < RECS_MAX_AGE;
    if (!force && state.recs.seedKey === seeds.key && state.recs.tracks.length && fresh) {
      renderRecsViews();
      return;
    }

    state.recs.loading = true;
    renderRecsViews();

    try {
      const result = await bridge.recommendations({
        artists: seeds.artists,
        pluginSeeds: seeds.pluginSeeds,
      });

      const exclude = new Set();
      state.collection.favorites.forEach((entry) => {
        exclude.add(entry.id);
        exclude.add(matchKey(entry));
      });
      const recentCut = Date.now() - 7 * DAY;
      history.forEach((row) => {
        if (row.last > recentCut) {
          exclude.add(row.entry.id);
          exclude.add(matchKey(row.entry));
        }
      });
      const keep = (entry) => !exclude.has(entry.id) && !exclude.has(matchKey(entry));

      let tracks = (Array.isArray(result.tracks) ? result.tracks : []).map(previewEntry).filter(keep);
      let videos = (Array.isArray(result.pluginItems) ? result.pluginItems : [])
        .map((item) => {
          const plugin = pluginById(item.pluginId);
          return plugin ? pluginEntry(plugin, item) : null;
        })
        .filter((entry) => entry && keep(entry));
      if (force) {
        tracks = shuffled(tracks);
        videos = shuffled(videos);
      }

      const errors = Array.isArray(result.errors) ? result.errors : [];
      Object.assign(state.recs, {
        tracks: mergeRecs(tracks, videos).slice(0, 40),
        seeds: Array.isArray(result.seeds) ? result.seeds : [],
        loading: false,
        loaded: true,
        error: errors.length ? errors.map((error) => error.message).join(' · ') : null,
        seedKey: seeds.key,
        at: Date.now(),
      });

      writeJSON(STORAGE.recs, {
        tracks: state.recs.tracks.map(storable),
        seeds: state.recs.seeds,
        seedKey: state.recs.seedKey,
        at: state.recs.at,
      });
      invalidateMixes();
    } catch (error) {
      Object.assign(state.recs, { loading: false, loaded: true, error: error.message });
    }

    renderRecsViews();
  }

  function renderRecsViews() {
    renderHomeRecs();
    renderFavRecs();
    renderHomeMixes();
  }

  /* ---------------------------------------------------------------- *
   * Smart mixes (local taste engine)
   *
   * A mix is a stable set for the current day: built from favourites,
   * playlists, history, local files, charts and fresh recommendations, scored
   * by explicit taste, plays, skips and novelty. No server profile,
   * nothing is uploaded; only artist names go to the public catalogue API.
   * ---------------------------------------------------------------- */

  // Definitions and scoring: renderer/core/mixes.js
  const MIX_DEFS = CMMixes.DEFS;
  const MIX_LIMIT = CMMixes.LIMIT;

  const mixState = { day: '', revision: -1, nonce: 0, lists: null };

  function invalidateMixes() {
    mixState.lists = null;
  }

  // Data that feeds the mixes changed: rebuild and refresh visible cards.
  function mixesChanged() {
    invalidateMixes();
    renderHomeMixes();
    if (state.view === 'mixes') renderMixes();
  }

  function mixPool() {
    const out = [];
    const seen = new Set();
    const add = (entry) => {
      if (!entry || !validEntry(entry) || entry.kind === 'radio') return;
      if (entry.kind === 'plugin' && !pluginReady(entry.pluginId)) return;
      const key = matchKey(entry);
      if (seen.has(entry.id) || (key && seen.has(key))) return;
      seen.add(entry.id);
      if (key) seen.add(key);
      out.push(entry);
    };

    state.recs.tracks.forEach(add);
    state.collection.favorites.forEach(add);
    state.collection.playlists.forEach((playlist) => playlist.items.forEach(add));
    history.forEach((row) => add(row.entry));
    state.library.entries.forEach(add);
    state.charts.tracks.forEach(add);
    state.releases.tracks.forEach(add);
    state.pluginCharts.items.forEach(add);
    return out;
  }

  function mixContext(pool = []) {
    const favoriteIds = new Set();
    const favoriteKeys = new Set();
    state.collection.favorites.forEach((entry) => {
      favoriteIds.add(entry.id);
      favoriteKeys.add(matchKey(entry));
    });

    const playlistIds = new Set();
    state.collection.playlists.forEach((playlist) =>
      playlist.items.forEach((entry) => playlistIds.add(entry.id))
    );

    const recIds = new Set(state.recs.tracks.map((entry) => entry.id));
    const last = new Map();
    const played = new Map();
    const knownArtists = new Set();
    history.forEach((row) => {
      last.set(row.entry.id, row.last);
      played.set(row.entry.id, row.plays);
      const key = tasteArtistKey(row.entry.artist);
      if (key) knownArtists.add(key);
    });
    state.collection.favorites.forEach((entry) => {
      const key = tasteArtistKey(entry.artist);
      if (key) knownArtists.add(key);
    });

    const days = (entry) => {
      const at = last.get(entry.id);
      return at ? (Date.now() - at) / DAY : 999;
    };
    const plays = (entry) => played.get(entry.id) || 0;
    const base = new Map();
    pool.forEach((entry) => base.set(entry, tasteScore(entry)));

    return {
      favoriteIds,
      favoriteKeys,
      playlistIds,
      recIds,
      knownArtists,
      days,
      plays,
      baseScore: (entry) => base.get(entry) || 0,
    };
  }

  function mixExcluded(entry) {
    return tasteTrackValue(entry) < 0 || tasteArtistValue(entry) < 0;
  }

  function mixNoise(entry, id) {
    return CMMixes.noise(entry, id, mixState.day, mixState.nonce);
  }

  // Mix context for renderer/core/mixes.js (it owns scoring and filters).
  function mixRules(ctx) {
    return Object.assign({}, ctx, { artistKey: tasteArtistKey, excluded: mixExcluded });
  }

  function mixSeed() {
    return { day: mixState.day, nonce: mixState.nonce };
  }

  function mixScore(entry, id, ctx) {
    return CMMixes.score(entry, id, mixRules(ctx), mixSeed());
  }

  function buildMixList(id, pool, ctx) {
    return CMMixes.build(id, pool, mixRules(ctx), mixSeed(), MIX_LIMIT);
  }

  function ensureMixes(force = false) {
    const day = todayKey();
    const revision = Number(state.taste.revision) || 0;
    if (!force && mixState.lists && mixState.day === day && mixState.revision === revision) {
      return mixState.lists;
    }

    mixState.day = day;
    mixState.revision = revision;
    const pool = mixPool();
    const ctx = mixContext(pool);
    const lists = {};
    MIX_DEFS.forEach((def) => {
      lists[def.id] = buildMixList(def.id, pool, ctx);
    });
    mixState.lists = lists;
    return lists;
  }

  function mixById(id) {
    const lists = ensureMixes();
    return Array.isArray(lists[id]) ? lists[id] : [];
  }

  function mixDef(id) {
    return MIX_DEFS.find((def) => def.id === id) || null;
  }

  // Mix definitions live in core/mixes.js; `title`/`subtitle`/`desc` are German,
  // the `…En` fields are the English counterparts.
  function mixText(def, field) {
    const key = `${field}En`;
    return CMI18n.lang() === 'en' && def[key] ? def[key] : def[field];
  }

  function mixArt(list, def) {
    const arts = [];
    list.forEach((entry) => {
      if (entry.artwork && arts.length < 4 && !arts.includes(entry.artwork)) arts.push(entry.artwork);
    });
    if (arts.length >= 4) {
      return `<div class="cover-grid">${arts
        .map((src) => `<img src="${esc(src)}" alt="" loading="lazy" />`)
        .join('')}</div>`;
    }
    if (arts.length) return `<img src="${esc(arts[0])}" alt="" loading="lazy" />`;
    return `<span class="mix-glyph">${ICONS[def.icon] || ICONS.spark}</span>`;
  }

  function mixCard(def, list, compact = false) {
    const empty = !list.length;
    return `
      <article class="mix-card ${compact ? 'compact' : ''}" data-mix-tone="${esc(def.tone)}">
        <div class="mix-art">
          ${mixArt(list, def)}
          <button class="mix-play" data-mix-action="play" data-mix-id="${esc(def.id)}" ${
            empty ? 'disabled' : ''
          } title="${empty ? t('mixes.tooLittle') : t('mixes.playMix')}">${ICONS.play}</button>
          <span class="mix-count">${list.length}</span>
        </div>
        <div class="mix-info">
          <div class="mix-heading">
            <span class="mix-ic">${ICONS[def.icon] || ICONS.spark}</span>
            <h3>${esc(mixText(def, 'title'))}</h3>
          </div>
          <p>${esc(mixText(def, 'desc'))}</p>
          <span class="mix-sub">${
            empty ? t('mixes.emptyHint') : `${t('home.trackCount', { count: list.length })} · ${esc(mixText(def, 'subtitle'))}`
          }</span>
        </div>
        ${
          compact
            ? ''
            : `<div class="mix-actions">
                 <button class="btn primary small mix-play-btn" data-mix-action="play" data-mix-id="${esc(def.id)}" ${
                   empty ? 'disabled' : ''
                 }>${t('row.play')}</button>
                 <button class="btn ghost small mix-icon-btn" data-mix-action="shuffle" data-mix-id="${esc(def.id)}" ${
                   empty ? 'disabled' : ''
                 } title="${t('mixes.shuffleTitle')}">${ICONS.shuffle}</button>
                 <button class="btn ghost small mix-icon-btn" data-mix-action="save" data-mix-id="${esc(def.id)}" ${
                   empty ? 'disabled' : ''
                 } title="${t('mixes.saveTitle')}">${ICONS.plus}</button>
                 <button class="btn ghost small mix-icon-btn" data-mix-action="recipe" data-mix-id="${esc(def.id)}" title="${t(
                   'mixes.recipeTitle'
                 )}" aria-label="${t('mixes.recipeTitle')}">${ICONS.spark}</button>
               </div>`
        }
      </article>`;
  }

  function renderHomeMixes() {
    const host = $('#home-mixes');
    if (!host) return;
    const lists = ensureMixes();
    const visible = MIX_DEFS.filter((def) => (lists[def.id] || []).length);
    host.innerHTML = visible.length
      ? visible.map((def) => mixCard(def, lists[def.id] || [], true)).join('')
      : `<p class="muted small">${t('mixes.homeEmpty')}</p>`;
  }

  function renderMixes() {
    const host = $('#view-mixes');
    if (!host) return;

    const lists = ensureMixes();
    const stats = tasteStats();
    const hasTaste = stats.likes + stats.dislikes + stats.skips > 0;
    const tasteCopy = hasTaste
      ? t('mixes.tasteStats', { likes: stats.likes, dislikes: stats.dislikes, skips: stats.skips })
      : stats.artists.length
        ? t('mixes.tasteArtists')
        : t('mixes.tasteNone');
    const cards = MIX_DEFS.map((def) => mixCard(def, lists[def.id] || [])).join('');

    host.innerHTML = `
      <div class="page mixes-page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('mixes.eyebrow')}</div>
            <h2>${t('home.mixesTitle')}</h2>
            <p>
              ${t('mixes.intro')}
            </p>
          </div>
          <div class="page-actions">
            <button class="btn ghost small" data-mix-action="refresh">${ICONS.refresh} ${t('home.remix')}</button>
          </div>
        </div>

        <div class="mix-taste">
          <div class="mix-taste-copy">
            <strong>${t('mixes.tasteTitle')}</strong>
            <p>${tasteCopy}</p>
          </div>
          ${
            stats.artists.length
              ? `<div class="mix-chips">${stats.artists
                  .map((name) => `<span class="mix-chip">${esc(name)}</span>`)
                  .join('')}</div>`
              : ''
          }
          <button class="btn ghost small" data-mix-action="reset" ${hasTaste ? '' : 'disabled'}>
            ${t('mixes.reset')}
          </button>
        </div>

        <div class="mix-grid">${cards}</div>
        <p class="muted small">
          ${t('mixes.footer')}
        </p>
      </div>`;
  }

  function playMix(id, shuffleOrder = false) {
    const list = mixById(id);
    if (!list.length) {
      toast(t('mixes.notEnough'));
      return;
    }
    const def = mixDef(id);
    const mixed = shuffleOrder || state.playback.shuffle;
    const items = mixed ? shuffled(list.slice()) : list.slice();

    if (shuffleOrder && !state.playback.shuffle) {
      state.playback.shuffle = true;
      writeJSON(STORAGE.playback, state.playback);
      syncPlaybackButtons();
    }

    state.queue = queueSlice.replace(items, 0, `mix:${id}`, { shuffleBase: mixed ? list.slice() : null });
    playFromQueue(0);
    toast(`${def ? def.title : 'Mix'} · ${items.length} Titel`);
  }

  function saveMix(id) {
    const list = mixById(id);
    const def = mixDef(id);
    if (!list.length || !def) {
      toast(t('status.mixEmpty'));
      return;
    }
    const date = new Date();
    const name = `${def.title} · ${String(date.getDate()).padStart(2, '0')}.${String(
      date.getMonth() + 1
    ).padStart(2, '0')}.`;
    const existing = state.collection.playlists.find((playlist) => playlist.name === name);
    const playlist = existing || createPlaylist(name);
    addToPlaylist(playlist.id, list, { quiet: true });
    toast(
      existing
        ? t('mixes.updatedToast', { name, count: list.length })
        : t('mixes.savedToast', { name, count: list.length })
    );
  }

  async function resetTasteProfile() {
    const ok = await askConfirm({
      title: t('taste.resetTitle'),
      message: t('taste.resetText'),
      confirm: t('taste.resetConfirm'),
      danger: true,
    });
    if (!ok) return;
    state.taste = { tracks: {}, artists: {}, skips: [], revision: (Number(state.taste.revision) || 0) + 1 };
    writeJSON(STORAGE.taste, state.taste);
    invalidateMixes();
    renderMixes();
    renderHomeMixes();
    scheduleRecsRefresh(600);
    toast(t('mixes.resetDone'));
  }

  function handleMixAction(action, id) {
    if (action === 'refresh') {
      mixState.nonce += 1;
      invalidateMixes();
      renderMixes();
      renderHomeMixes();
      toast('Mixes neu gemischt');
      return;
    }
    if (action === 'reset') {
      resetTasteProfile();
      return;
    }
    if (!mixDef(id)) return;
    if (action === 'play') playMix(id, false);
    else if (action === 'shuffle') playMix(id, true);
    else if (action === 'save') saveMix(id);
    else if (action === 'recipe') saveMixAsRecipe(id);
  }

  // System recipe → own smart playlist with the Mix's rules (renews daily, editable).
  function saveMixAsRecipe(id) {
    const def = mixDef(id);
    const rules = RECIPES.system(id);
    if (!def || !rules) return null;
    const name = `${mixText(def, 'title')} (${t('mixes.recipeSuffix')})`;
    const existing = state.collection.playlists.find((playlist) => playlist.smart && playlist.name === name);
    if (existing) {
      openPlaylist(existing.id);
      toast(t('mixes.recipeExists', { name }));
      return existing;
    }
    const playlist = createPlaylist(name, '', rules);
    rebuildSmartPlaylist(playlist, { quiet: true });
    onCollectionChanged({ playlists: true });
    openPlaylist(playlist.id);
    toast(t('mixes.recipeCreated', { name, count: playlist.items.length }));
    return playlist;
  }

  /* ---------------------------------------------------------------- *
   * Favourites + playlist views
   * ---------------------------------------------------------------- */

  const FAV_SORT_LABELS = [
    ['custom', 'playlist.sortCustom'],
    ['added', 'playlist.sortAdded'],
    ['oldest', 'playlist.sortOldest'],
    ['title', 'playlist.sortTitle'],
    ['artist', 'playlist.sortArtist'],
  ];

  function favCountText() {
    if (!String(state.favQuery || '').trim()) return '';
    return t('playlist.countOf', { shown: filteredFavorites().length, total: favBase().length });
  }

  function favoritesRowsHtml() {
    const list = filteredFavorites();
    if (list.length) {
      return `<div class="song-list">${list.map((entry, index) => songRow(entry, index, 'favorites')).join('')}</div>`;
    }
    if (String(state.favQuery || '').trim() || state.favSort !== 'custom') {
      return `<div class="empty compact">
                <div class="empty-icon">⌕</div>
                <h3>${t('search.noHits')}</h3>
                <p>${t('fav.noMatch')}</p>
              </div>`;
    }
    return `<div class="empty compact">
              <div class="empty-icon">♥</div>
              <h3>${t('fav.emptyTitle')}</h3>
              <p>${t('fav.emptyText')}</p>
              <button class="btn primary" data-fav-action="search">${t('home.searchSongs')}</button>
            </div>`;
  }

  // Typing in the search field: only the rows change, the field keeps its focus.
  function updateFavoritesRows() {
    const host = $('#fav-rows');
    if (host) host.innerHTML = favoritesRowsHtml();
    const count = $('#fav-view-count');
    if (count) count.textContent = favCountText();
  }

  function renderFavorites() {
    const host = $('#view-favorites');
    if (!host) return;

    const all = state.collection.favorites;
    const radioCount = all.filter((entry) => entry.kind === 'radio').length;
    const trackCount = all.length - radioCount;
    if ((state.favFilter === 'radio' && !radioCount) || (state.favFilter === 'tracks' && !trackCount)) {
      state.favFilter = 'all';
    }
    const list = filteredFavorites();

    const filters =
      trackCount && radioCount
        ? `<div class="radio-tags">
            ${[
              ['all', t('fav.filterAll', { count: all.length })],
              ['tracks', t('fav.filterTracks', { count: trackCount })],
              ['radio', t('fav.filterRadio', { count: radioCount })],
            ]
              .map(
                ([value, label]) =>
                  `<button class="radio-tag ${state.favFilter === value ? 'active' : ''}" data-fav-filter="${value}">${label}</button>`
              )
              .join('')}
          </div>`
        : '';

    host.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('nav.groupLibrary')}</div>
            <h2>${t('nav.favorites')}</h2>
            <p>${
              all.length
                ? t('fav.summary', { tracks: trackCount, radio: radioCount })
                : t('fav.intro')
            }</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost small" data-fav-action="spotify-import">${t('nav.importPlaylist')}</button>
            ${
              list.length
                ? `<button class="btn ghost small" data-fav-action="add-all">${ICONS.plus} ${t('fav.toPlaylist')}</button>
                   <button class="btn ghost small" data-fav-action="shuffle">${ICONS.shuffle} ${t('player.shuffle')}</button>
                   <button class="btn primary small" data-fav-action="play">${ICONS.play} ${t('row.play')}</button>`
                : ''
            }
          </div>
        </div>

        ${filters}

        ${
          favBase().length > 1
            ? `<div class="playlist-tools fav-tools">
                 <input id="fav-search" type="search" placeholder="${t('fav.searchPlaceholder')}" value="${esc(
                   state.favQuery
                 )}" spellcheck="false" aria-label="${t('fav.searchAria')}" />
                 <span class="muted small" id="fav-view-count">${esc(favCountText())}</span>
                 <div class="radio-tags" role="group" aria-label="${t('playlist.sortAria')}">${FAV_SORT_LABELS.map(
                   ([id, key]) =>
                     `<button class="radio-tag ${state.favSort === id ? 'active' : ''}" data-fav-sort="${id}">${t(key)}</button>`
                 ).join('')}</div>
               </div>`
            : ''
        }

        <div id="fav-rows">${favoritesRowsHtml()}</div>

        <section class="home-section">
          <div class="home-section-head">
            <div class="home-section-title">
              <h2>${t('fav.moreTitle')}</h2>
              <span class="muted small" id="fav-recs-sub"></span>
            </div>
            <button class="btn ghost small" data-fav-action="recs">${ICONS.refresh} ${t('home.remix')}</button>
          </div>
          <div id="fav-recs"></div>
        </section>
      </div>`;

    renderFavRecs();
  }

  function historyRowsHtml() {
    const rows = historyViewRows();
    if (rows.length) {
      let lastDay = '';
      let index = 0;
      const parts = rows.map((row) => {
        const day = dayKeyOf(row.last);
        const head = day !== lastDay ? `<div class="history-day">${esc(historyDayLabel(row.last))}</div>` : '';
        lastDay = day;
        return head + songRow(row.entry, index++, 'historyview');
      });
      return `<div class="song-list history-list">${parts.join('')}</div>`;
    }
    if (String(state.historyQuery || '').trim()) {
      return `<div class="empty compact">
                <div class="empty-icon">⌕</div>
                <h3>${t('search.noHits')}</h3>
                <p>${t('history.noMatch')}</p>
              </div>`;
    }
    return `<div class="empty compact">
              <div class="empty-icon">↺</div>
              <h3>${t('history.emptyTitle')}</h3>
              <p>${t('history.emptyText')}</p>
              <button class="btn primary" data-history-action="search">${t('home.searchSongs')}</button>
            </div>`;
  }

  function updateHistoryRows() {
    const host = $('#history-rows');
    if (host) host.innerHTML = historyRowsHtml();
    const count = $('#history-count');
    if (count) {
      count.textContent = String(state.historyQuery || '').trim()
        ? t('playlist.countOf', { shown: historyEntries().length, total: historyEntries('').length })
        : '';
    }
  }

  function renderHistory() {
    const host = $('#view-history');
    if (!host) return;
    const total = historyEntries('').length;
    const list = historyEntries();
    host.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('nav.groupLibrary')}</div>
            <h2>${t('nav.history')}</h2>
            <p>${total ? t('history.summary', { count: total }) : t('history.intro')}</p>
          </div>
          <div class="page-actions">
            ${total ? `<button class="btn ghost small" data-history-action="clear">${t('history.clear')}</button>` : ''}
            ${
              list.length
                ? `<button class="btn ghost small" data-history-action="save">${ICONS.plus} ${t('history.toPlaylist')}</button>
                   <button class="btn ghost small" data-history-action="shuffle">${ICONS.shuffle} ${t('player.shuffle')}</button>
                   <button class="btn primary small" data-history-action="play">${ICONS.play} ${t('row.play')}</button>`
                : ''
            }
          </div>
        </div>

        ${
          total > 1
            ? `<div class="playlist-tools">
                 <input id="history-filter" type="search" placeholder="${t('history.searchPlaceholder')}" value="${esc(
                   state.historyQuery
                 )}" spellcheck="false" aria-label="${t('history.searchAria')}" />
                 <span class="muted small" id="history-count">${
                   String(state.historyQuery || '').trim()
                     ? esc(t('playlist.countOf', { shown: list.length, total }))
                     : ''
                 }</span>
               </div>`
            : ''
        }

        <div id="history-rows">${historyRowsHtml()}</div>
      </div>`;
  }

  function clearHistory() {
    history = [];
    writeJSON(STORAGE.history, []);
    invalidateMixes();
    renderHomeRecent();
    renderHistory();
    toast(t('history.cleared'));
  }

  function renderFavRecs() {
    const host = $('#fav-recs');
    const sub = $('#fav-recs-sub');
    if (!host) return;

    const seeds = recSeeds();
    const recs = visibleRecs();

    if (!seeds.artists.length && !seeds.pluginSeeds.length) {
      if (sub) sub.textContent = '';
      host.innerHTML = `<p class="muted small">${t('fav.recsEmpty')}</p>`;
      return;
    }

    if (sub) sub.textContent = recsSubtitle();

    if (state.recs.loading && !recs.length) {
      host.innerHTML = `
        <div class="search-status">
          <span class="spinner small"></span>
          <span>${t('fav.mixing')}</span>
        </div>`;
      return;
    }

    if (!recs.length) {
      host.innerHTML = `<p class="muted small">${esc(state.recs.error || t('home.recsError'))}</p>`;
      return;
    }

    host.innerHTML = `<div class="song-list">${recs
      .slice(0, 12)
      .map((entry, index) => songRow(entry, index, 'recs'))
      .join('')}</div>`;
  }

  function coverMosaic(playlist) {
    const arts = [];
    playlist.items.forEach((entry) => {
      if (entry.artwork && arts.length < 4 && !arts.includes(entry.artwork)) arts.push(entry.artwork);
    });

    if (arts.length >= 4) {
      return `<div class="cover-grid">${arts
        .map((src) => `<img src="${esc(src)}" alt="" draggable="false" />`)
        .join('')}</div>`;
    }
    if (arts.length) return `<img src="${esc(arts[0])}" alt="" draggable="false" />`;
    return `<span class="cover-ic">${ICONS.list}</span>`;
  }

  function openPlaylist(id) {
    const playlist = playlistById(id);
    if (!playlist) return;
    if (state.selection.ids.size) clearSelection();
    if (state.currentPlaylist !== id) state.playlistQuery = '';
    state.currentPlaylist = id;
    if (playlist.smart && RECIPES.needsRefresh(playlist.smart, 'open')) {
      rebuildSmartPlaylist(playlist, { quiet: true });
      onCollectionChanged({ playlists: true });
    }
    renderPlaylist();
    showView('playlist');
  }

  /* Playlist view: sort ("Zuletzt hinzugefügt" …) and search – the stored order
   * never changes; rows keep the stored index for removing (core/collection.js). */
  const PLAYLIST_SORT_LABELS = [
    ['custom', 'playlist.sortCustom'],
    ['added', 'playlist.sortAdded'],
    ['oldest', 'playlist.sortOldest'],
    ['title', 'playlist.sortTitle'],
    ['artist', 'playlist.sortArtist'],
  ];

  function playlistViewOptions() {
    return { sort: state.settings.playlistSort, query: state.playlistQuery };
  }

  function playlistViewRows(playlist) {
    return CMCollection.playlistView(playlist.items, playlistViewOptions());
  }

  function playlistViewOn(playlist) {
    return Boolean(playlist) && playlist.id === state.currentPlaylist && CMCollection.playlistViewActive(playlistViewOptions());
  }

  // Row index in the view → index in the stored list.
  function playlistStoredIndex(id, index) {
    const playlist = playlistById(id);
    if (!playlist || !playlistViewOn(playlist)) return index;
    const row = playlistViewRows(playlist)[index];
    return row ? row.index : -1;
  }

  function playlistRowsHtml(playlist) {
    const key = `playlist:${playlist.id}`;
    const smart = Boolean(playlist.smart);
    const active = playlistViewOn(playlist);
    const rows = playlistViewRows(playlist);
    if (!rows.length) return `<p class="muted small playlist-nohit">${t('playlist.noMatch', { query: esc(state.playlistQuery.trim()) })}</p>`;
    return `<div class="song-list playlist-list">${rows
      .map((row, index) => songRow(row.entry, index, key, { handle: !smart && !active, removable: !smart }))
      .join('')}</div>`;
  }

  function playlistHintText(playlist) {
    if (playlist.smart) return t('playlist.hintSmart');
    if (playlistViewOn(playlist)) return t('playlist.hintView');
    return t('playlist.hintDrag');
  }

  function playlistCountText(playlist) {
    if (!String(state.playlistQuery || '').trim()) return '';
    return t('playlist.countOf', { shown: playlistViewRows(playlist).length, total: playlist.items.length });
  }

  // Typing in the search field: only the rows change, the field keeps its focus.
  function updatePlaylistRows() {
    const playlist = playlistById(state.currentPlaylist);
    const host = $('#pl-rows');
    if (!playlist || !host) return;
    host.innerHTML = playlistRowsHtml(playlist);
    const hint = $('#pl-hint');
    if (hint) hint.textContent = playlistHintText(playlist);
    const count = $('#pl-count');
    if (count) count.textContent = playlistCountText(playlist);
  }

  function renderPlaylist() {
    const host = $('#view-playlist');
    if (!host) return;
    const typing = document.activeElement && document.activeElement.id === 'pl-filter' ? document.activeElement.selectionStart : -1;

    const playlist = playlistById(state.currentPlaylist);
    if (!playlist) {
      host.innerHTML = '';
      return;
    }

    const key = `playlist:${playlist.id}`;
    const items = playlist.items;
    const smart = Boolean(playlist.smart);
    const total = items.reduce((sum, entry) => sum + (Number(entry.duration) || 0), 0);
    const kinds = new Set(items.map((entry) => entry.sourceLabel).filter(Boolean));
    const sortId = CMCollection.PLAYLIST_SORTS.includes(state.settings.playlistSort) ? state.settings.playlistSort : 'custom';

    host.innerHTML = `
      <div class="page">
        <div class="page-head playlist-head">
          <div class="playlist-cover">${coverMosaic(playlist)}</div>
          <div class="playlist-meta">
            <div class="eyebrow">${smart ? t('nav.smartPlaylist') : playlist.preset ? t('presets.eyebrow') : t('playlist.eyebrow')}</div>
            <h2>${esc(playlist.name)}</h2>
            <p>${t('home.trackCount', { count: items.length })}${total ? ` · ${t('playlist.approx', { time: fmtLong(total) })}` : ''}${
              kinds.size ? ` · ${esc(Array.from(kinds).join(', '))}` : ''
            }${smart ? ` · ${esc(smartUpdatedLabel(playlist.smart.updatedAt))}` : ''}</p>
            ${smart ? `<div class="smart-chips">${smartRuleChips(playlist.smart)}</div>` : ''}
          </div>
          <div class="page-actions">
            ${
              smart
                ? `<button class="btn ghost small" data-pl-action="smart-rules">${ICONS.edit} ${t('playlist.rules')}</button>
                   <button class="btn ghost small" data-pl-action="smart-refresh">${ICONS.refresh} ${t('playlist.refresh')}</button>`
                : ''
            }
            ${items.length ? `<button class="btn ghost small" data-pl-action="share" title="${t('playlist.shareTitle')}">${ICONS.copy} ${t('playlist.share')}</button>` : ''}
            <button class="btn ghost small" data-pl-action="rename">${ICONS.edit} ${t('playlist.rename')}</button>
            <button class="btn ghost small" data-pl-action="folder">${ICONS.folder} ${t('folder.button')}</button>
            ${smart ? '' : `<button class="btn ghost small" data-pl-action="duplicate">${ICONS.copy} ${t('playlist.duplicate')}</button>`}
            <button class="btn ghost small danger" data-pl-action="delete">${ICONS.trash} ${t('playlist.delete')}</button>
            ${
              items.length
                ? `${
                    smart
                      ? ''
                      : `<button class="btn ghost small" data-pl-action="extend" ${
                          playlistExtendBusy.has(playlist.id) ? 'disabled' : ''
                        }>${ICONS.plus} ${playlistExtendBusy.has(playlist.id) ? t('playlist.extending') : t('playlist.extend')}</button>`
                  }
                   <button class="btn ghost small" data-pl-action="shuffle">${ICONS.shuffle} ${t('player.shuffle')}</button>
                   <button class="btn primary small" data-pl-action="play">${ICONS.play} ${t('row.play')}</button>`
                : ''
            }
          </div>
        </div>

        ${
          items.length > 1
            ? `<div class="playlist-tools">
                 <input id="pl-filter" type="search" placeholder="${t('playlist.searchIn', {
                   name: esc(playlist.name),
                 })}" value="${esc(state.playlistQuery)}" spellcheck="false" aria-label="${t('playlist.searchAria')}" />
                 <span class="muted small" id="pl-count">${esc(playlistCountText(playlist))}</span>
                 <div class="radio-tags" role="group" aria-label="${t('playlist.sortAria')}">${PLAYLIST_SORT_LABELS.map(
                   ([id, key]) => `<button class="radio-tag ${sortId === id ? 'active' : ''}" data-pl-sort="${id}">${t(key)}</button>`
                 ).join('')}</div>
               </div>`
            : ''
        }

        ${
          items.length
            ? `<div id="pl-rows">${playlistRowsHtml(playlist)}</div>
               <p class="muted small" id="pl-hint">${esc(playlistHintText(playlist))}</p>`
            : smart
              ? `<div class="empty compact">
                   <div class="empty-icon">${ICONS.spark}</div>
                   <h3>${t('search.noHits')}</h3>
                   <p>${t('playlist.emptySmart')}</p>
                   <button class="btn primary" data-pl-action="smart-rules">${t('playlist.editRules')}</button>
                 </div>`
              : `<div class="empty compact">
                   <div class="empty-icon">${ICONS.list}</div>
                   <h3>${t('playlist.emptyTitle')}</h3>
                   <p>${t('playlist.emptyText', { name: esc(playlist.name) })}</p>
                   <button class="btn primary" data-pl-action="search">${t('home.searchSongs')}</button>
                 </div>`
        }
      </div>`;
    if (typing >= 0) {
      const field = $('#pl-filter');
      if (field) {
        field.focus();
        field.setSelectionRange(typing, typing);
      }
    }
  }

  /* ---------------------------------------------------------------- *
   * Pre-made playlists ("Vorlagen")
   *
   * Every template exists as "stream-safe" (free licences only: NCS,
   * CC BY, CC0/Public Domain) and as "normal" (catalogue previews).
   * Creating one makes a real playlist – editable, sortable, backed up.
   * ---------------------------------------------------------------- */

  const PLAYLIST_PRESETS = window.CM_PLAYLIST_PRESETS || { presets: [], limit: 40 };
  let presetBusy = false;

  function presetById(id) {
    return (PLAYLIST_PRESETS.presets || []).find((preset) => preset.id === id) || null;
  }

  function presetPlaylist(id, kind) {
    const key = `${id}:${kind}`;
    return state.collection.playlists.find((playlist) => playlist.preset === key) || null;
  }

  // Round-robin so no single source fills the whole playlist.
  function mixPresetEntries(groups, limit) {
    const seen = new Set();
    const out = [];
    const queues = groups.map((group) => group.slice());

    while (out.length < limit) {
      let added = false;
      for (const queue of queues) {
        while (queue.length) {
          const entry = queue.shift();
          if (!entry || !entry.id || seen.has(entry.id)) continue;
          seen.add(entry.id);
          out.push(entry);
          added = true;
          break;
        }
        if (out.length >= limit) break;
      }
      if (!added) break;
    }
    return out;
  }

  async function streamSafePresetEntries(preset) {
    const variant = preset.safe || {};
    const groups = [];

    const classicsTab = CREATOR.tabs.find((tab) => tab.id === 'classics');
    if (classicsTab && variant.classics) {
      groups.push(
        classicsTab.tracks
          .filter((track) => variant.classics === 'all' || track.category === variant.classics)
          .map(classicEntry)
      );
    }

    const ncsIds = Array.isArray(variant.ncs) ? variant.ncs : variant.ncs ? [variant.ncs] : [];
    const ncsTab = CREATOR.tabs.find((tab) => tab.id === 'ncs');
    if (ncsTab) {
      for (const categoryId of ncsIds) {
        const category = ncsTab.categories.find((entry) => entry.id === categoryId);
        if (!category) continue;
        try {
          const result = await bridge.creatorPlaylist(category.playlist);
          groups.push(
            (Array.isArray(result.tracks) ? result.tracks : [])
              .map(ncsEntry)
              .filter(streamSafe)
          );
        } catch {
          /* next source */
        }
      }
    }

    if (variant.openverse) {
      try {
        const result = await bridge.creatorOpenverse({ kind: 'music', query: variant.openverse, page: 1 });
        groups.push(
          (Array.isArray(result.items) ? result.items : [])
            .map(openverseEntry)
            .filter(streamSafe)
        );
      } catch {
        /* nothing */
      }
    }

    return mixPresetEntries(groups, PLAYLIST_PRESETS.limit || 40);
  }

  async function normalPresetEntries(preset) {
    const query = preset.normal && preset.normal.query;
    if (!query) return [];
    try {
      const result = await bridge.searchCatalog(query);
      return (Array.isArray(result.tracks) ? result.tracks : [])
        .map(previewEntry)
        .filter((entry) => entry && entry.url)
        .slice(0, PLAYLIST_PRESETS.limit || 40);
    } catch {
      return [];
    }
  }

  async function createPresetPlaylist(presetId, kind, button) {
    const preset = presetById(presetId);
    if (!preset || presetBusy) return;

    const safe = kind === 'safe';
    const key = `${preset.id}:${safe ? 'safe' : 'normal'}`;
    const name = `${preset.title} · ${safe ? 'Stream-sicher' : 'Normal'}`;
    let playlist = presetPlaylist(preset.id, safe ? 'safe' : 'normal');
    const created = !playlist;
    if (!playlist) playlist = createPlaylist(name, key);

    presetBusy = true;
    const label = button ? button.innerHTML : '';
    if (button) {
      button.disabled = true;
      button.textContent = safe ? t('presets.collectingSafe') : t('presets.collecting');
    }

    try {
      const entries = safe ? await streamSafePresetEntries(preset) : await normalPresetEntries(preset);
      if (!entries.length) {
        if (created) {
          state.collection.playlists = state.collection.playlists.filter((item) => item.id !== playlist.id);
          onCollectionChanged({ playlists: true });
        }
        toast(safe ? t('presets.noneFree') : t('presets.noneTracks'));
        if (state.view === 'presets') renderPresets();
        return;
      }

      const known = new Set(playlist.items.map((entry) => entry.id));
      const fresh = entries.filter((entry) => !known.has(entry.id));
      addToPlaylist(playlist.id, entries, { quiet: true });
      onCollectionChanged({ playlists: true });
      openPlaylist(playlist.id);

      const hint = !safe && streamSafeOn() ? t('presets.notSafeHint') : '';
      if (created) toast(t('presets.created', { name: playlist.name, count: entries.length, hint }));
      else if (fresh.length) toast(t('presets.added', { count: fresh.length, name: playlist.name, hint }));
      else toast(t('presets.complete', { name: playlist.name, hint }));
    } finally {
      presetBusy = false;
      if (button) {
        button.disabled = false;
        button.innerHTML = label;
      }
    }
  }

  function renderPresets() {
    const host = $('#view-presets');
    if (!host) return;

    const presets = PLAYLIST_PRESETS.presets || [];
    if (!presets.length) {
      host.innerHTML = `<div class="page"><p class="muted small">${t('presets.none')}</p></div>`;
      return;
    }

    const cards = presets
      .map((preset) => {
        const safe = presetPlaylist(preset.id, 'safe');
        const normal = presetPlaylist(preset.id, 'normal');
        return `
          <article class="preset-card" style="--preset:${esc(preset.color || 'var(--accent)')}">
            <div class="preset-top">
              <span class="preset-icon">${ICONS[preset.icon] || ICONS.note}</span>
              <div class="preset-heading">
                <h3>${esc(preset.title)}</h3>
                <span>${esc(preset.subtitle || '')}</span>
              </div>
            </div>
            <p class="preset-desc">${esc(preset.description || '')}</p>
            <div class="preset-sources">
              <span>${t('presets.streamSafeSources')}</span>
              <span>${t('presets.normalSources')}</span>
            </div>
            ${
              safe || normal
                ? `<div class="preset-saved">${[
                    safe ? t('presets.savedSafe', { count: safe.items.length }) : '',
                    normal ? t('presets.savedNormal', { count: normal.items.length }) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}</div>`
                : ''
            }
            <div class="preset-actions">
              <button class="btn primary small" data-preset-id="${esc(preset.id)}" data-preset-kind="safe">
                ${ICONS.plus} ${safe ? t('presets.addSafe') : t('presets.createSafe')}
              </button>
              <button class="btn ghost small" data-preset-id="${esc(preset.id)}" data-preset-kind="normal">
                ${ICONS.plus} ${normal ? t('presets.addNormal') : t('presets.createNormal')}
              </button>
            </div>
          </article>`;
      })
      .join('');

    host.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('nav.presets')}</div>
            <h2>${t('presets.title')}</h2>
            <p>
              ${t('presets.text')}
            </p>
          </div>
          <div class="page-actions">
            <button class="btn ${streamSafeOn() ? 'primary' : 'ghost'} small" data-preset-action="streamsafe">
              ${streamSafeOn() ? t('presets.modeOn') : t('presets.modeOff')}
            </button>
          </div>
        </div>

        <div class="preset-legend">
          <span>${t('presets.legendSafe')}</span>
          <span>${t('presets.legendNormal')}</span>
        </div>

        <div class="grid preset-grid">${cards}</div>
      </div>`;
  }

  /* ---------------------------------------------------------------- *
   * Radio
   * ---------------------------------------------------------------- */

  function buildRadio() {
    const tagKeys = { classical: 'radio.tagClassical' };
    const tags = RADIO_TAGS.map(
      ([value, label]) =>
        `<button class="radio-tag" data-radio-tag="${value}">${
          tagKeys[value] ? t(tagKeys[value]) : label
        }</button>`
    ).join('');

    $('#view-radio').innerHTML = `
      <div class="page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('player.liveRadio')}</div>
            <h2>${t('radio.title')}</h2>
            <p>
              ${t('radio.intro')}
            </p>
          </div>
          <div class="page-actions">
            <div class="radio-search">
              <input
                id="radio-search-input"
                type="search"
                placeholder="${t('radio.searchPlaceholder')}"
                autocomplete="off"
                spellcheck="false"
              />
              <button class="btn primary small" id="btn-radio-search">${t('radio.search')}</button>
            </div>
          </div>
        </div>

        <div class="radio-tags" id="radio-tags">
          <button class="radio-tag active" data-radio-tag="">Top</button>
          ${tags}
        </div>

        <div id="radio-grid" class="radio-grid"></div>
      </div>`;

    renderRadioGrid();
  }

  async function loadRadio(options = {}) {
    if (state.radio.loading) return;

    const tag = typeof options.tag === 'string' ? options.tag : state.radio.tag;
    const query =
      typeof options.query === 'string' ? options.query : state.radio.query;

    if (
      state.radio.loaded &&
      !options.force &&
      tag === state.radio.tag &&
      query === state.radio.query
    ) {
      renderRadioGrid();
      return;
    }

    state.radio = {
      stations: [],
      entries: [],
      loading: true,
      loaded: false,
      error: null,
      tag,
      query,
    };
    renderRadioGrid();

    try {
      const result = await bridge.radioStations({ tag, query });
      const stations = Array.isArray(result.stations) ? result.stations : [];
      state.radio = {
        stations,
        entries: stations.map(radioEntry),
        loading: false,
        loaded: true,
        error: result.error || null,
        tag,
        query,
      };
    } catch (error) {
      state.radio = {
        stations: [],
        entries: [],
        loading: false,
        loaded: true,
        error: error.message,
        tag,
        query,
      };
    }

    renderRadioGrid();
  }

  function renderRadioGrid() {
    const host = $('#radio-grid');
    if (!host) return;

    const radio = state.radio;

    if (radio.loading) {
      host.innerHTML = skeletonCards(12, 'radio-card', 'radio-logo');
      return;
    }

    if (!radio.entries.length) {
      host.innerHTML = `
        <div class="panel empty-search">
          <h3>${t('radio.emptyTitle')}</h3>
          <p>${
            radio.error
              ? esc(radio.error)
              : t('radio.emptyText')
          }</p>
          <div class="row">
            <button class="btn ghost small" id="btn-radio-retry">${t('home.retry')}</button>
          </div>
        </div>`;
      return;
    }

    host.innerHTML = radio.entries
      .map((entry, index) => {
        const playing = isPlayingId(entry.id);

        return `
          <article
            class="radio-card ${playing ? 'playing' : ''}"
            data-list="radio" data-index="${index}" data-track-id="${esc(entry.id)}"
            draggable="true"
            title="${esc(entry.title)}"
          >
            <div class="radio-logo">
              ${
                entry.artwork
                  ? `<img src="${esc(entry.artwork)}" alt="" loading="lazy" draggable="false" />`
                  : `<span class="radio-fallback">${ICONS.radio}</span>`
              }
              <span class="radio-live">LIVE</span>
              <div class="chart-play"><span>${ICONS.play}</span></div>
              ${favButton(entry, 'card-fav')}
            </div>
            <div class="radio-name">${esc(entry.title)}</div>
            <div class="radio-meta">${esc(entry.meta || '')}</div>
          </article>`;
      })
      .join('');

    host.querySelectorAll('.radio-logo img').forEach((image) => {
      image.addEventListener('error', () => image.remove(), { once: true });
    });
  }

  /* ---------------------------------------------------------------- *
   * Search
   * ---------------------------------------------------------------- */

  // The whole listening history for the "Verlauf" view – newest first, with an
  // optional search over title, artist and album.
  function historyViewRows(term = state.historyQuery) {
    const words = String(term || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/\s+/)
      .filter(Boolean);
    return history
      .filter((row) => row && row.entry && row.entry.kind !== 'radio')
      .filter((row) => {
        if (!words.length) return true;
        const hay = `${row.entry.title || ''} ${row.entry.artist || ''} ${row.entry.album || ''}`
          .toLowerCase()
          .normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '');
        return words.every((word) => hay.includes(word));
      });
  }

  function historyEntries(term = state.historyQuery) {
    return historyViewRows(term).map((row) => row.entry);
  }

  function dayKeyOf(value) {
    const date = new Date(Number(value) || Date.now());
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate()
    ).padStart(2, '0')}`;
  }

  function historyDayLabel(value) {
    const key = dayKeyOf(value);
    if (key === dayKeyOf(Date.now())) return t('history.today');
    if (key === dayKeyOf(Date.now() - 24 * 60 * 60 * 1000)) return t('history.yesterday');
    return CMI18n.date(new Date(Number(value) || Date.now()), {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    });
  }

  // Titles from your own library (favourites, history, playlists, local files)
  // that match the search term – shown above the catalogue results.
  function localSearchEntries(term) {
    const words = String(term || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return [];
    const seen = new Set();
    const out = [];
    const add = (entry) => {
      if (!entry || !validEntry(entry) || seen.has(entry.id)) return;
      const hay = `${entry.title || ''} ${entry.artist || ''} ${entry.album || ''}`
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '');
      if (!words.every((word) => hay.includes(word))) return;
      seen.add(entry.id);
      out.push(entry);
    };
    state.collection.favorites.forEach(add);
    history.forEach((row) => add(row.entry));
    state.collection.playlists.forEach((playlist) => (playlist.items || []).forEach(add));
    visibleLocal().forEach(add);
    return out.slice(0, 12);
  }

  function buildSearch(query) {
    state.query = String(query || '').trim();
    if (state.query) rememberSearch(state.query);
    renderSearchShell();

    if (state.query) {
      fetchCatalog(state.query);
      if (searchPlugin()) fetchPluginSearch(state.query);
    } else {
      renderSearchResults();
      if (!state.charts.loaded) loadCharts();
    }
  }

  function renderSearchShell() {
    const term = state.query;
    const full = fullMode();
    const fullPlugin = matchPlugin();
    const finder = searchPlugin();

    const targets = SERVICES.filter((service) => !service.creator).map(
      (service) => `
        <button class="search-target" data-search-service="${service.id}" style="--svc:${service.color}">
          <span class="svc-badge" style="--svc:${service.color}">${esc(service.short)}</span>
          <span class="st-name">${esc(service.name)}</span>
          <span class="st-go">${t('search.goTo')}</span>
        </button>`
    ).join('');

    const idle = state.plugins.list.filter((plugin) => !plugin.enabled);
    const pluginHint =
      idle.length && !anyPluginReady()
        ? `<div class="panel plugin-hint">
            <div>
              <strong>${
                idle.length === 1
                  ? t('search.pluginFoundOne', { name: esc(idle[0].name) })
                  : t('search.pluginsFound', { count: idle.length })
              }</strong>
              <p>${t('search.pluginsOff')}</p>
            </div>
            <button class="btn ghost small" data-search-action="plugins">${ICONS.plug} ${t('search.toPlugins')}</button>
          </div>`
        : '';

    const sources = finder
      ? t('search.sourcesWithPlugin', { plugin: esc(finder.source.label) })
      : t('search.sources');

    const recent =
      !term && state.searches.length
        ? `<div class="panel search-recent">
            <div class="search-recent-head"><h3>${t('search.recentTitle')}</h3><button class="link-btn" data-clear-searches>${t('search.clearRecent')}</button></div>
            <div class="row">${state.searches
              .map((item) => `<button class="radio-tag" data-recent-search="${esc(item)}">${esc(item)}</button>`)
              .join('')}</div>
          </div>`
        : '';

    const local = term ? localSearchEntries(term) : [];
    const localSection = local.length
      ? `<div class="panel search-local">
          <div class="search-recent-head"><h3>${t('search.inLibrary', { count: local.length })}</h3></div>
          <div class="song-list">${local
            .map((entry, index) => songRow(entry, index, 'searchlocal'))
            .join('')}</div>
        </div>`
      : '';

    $('#view-search').innerHTML = `
      <div class="page">
        <div class="page-head">
          <div>
            <div class="eyebrow">Unified Search</div>
            <h2>${term ? t('search.title', { term: esc(term) }) : t('search.titleIdle')}</h2>
            <p>
              ${
                full
                  ? t('search.subFull', {
                      sources,
                      plugin: esc(fullPlugin.name),
                    })
                  : term
                    ? t('search.subPreview')
                    : t('search.subIdle')
              }
            </p>
          </div>
          <div class="page-actions">
            ${term ? `<button class="btn ghost small" id="btn-refresh-search">${t('home.reload')}</button>` : ''}
            <button class="btn primary small" id="btn-musickit-search">MusicKit</button>
          </div>
        </div>

        ${recent}

        ${localSection}

        ${pluginHint}

        <div id="plugin-results" class="search-results" hidden></div>

        <div id="search-results" class="search-results"></div>

        <div class="panel">
          <h3>${t('search.moreTitle')}</h3>
          <p>${t('search.moreText')}</p>
          <div class="search-targets" style="margin-top:12px">${targets}</div>
        </div>

        <div class="panel hint">
          <strong>${full ? t('search.whyFullTitle') : t('search.whyPreviewTitle')}</strong>
          <p>
            ${
              full
                ? t('search.whyFullText', {
                    plugin: esc(fullPlugin.name),
                    source: esc(fullPlugin.source.label),
                  })
                : t('search.whyPreviewText')
            }
          </p>
        </div>
      </div>`;

    renderPluginResults();
  }

  async function fetchCatalog(query) {
    const term = String(query || '').trim();
    if (!term) return;

    const requestId = ++searchRequestId;
    state.search = { query: term, tracks: [], loading: true, errors: [], sources: null };
    renderSearchResults();

    try {
      const result = await bridge.searchCatalog(term);
      if (requestId !== searchRequestId) return;

      state.search = {
        query: term,
        tracks: (Array.isArray(result.tracks) ? result.tracks : []).map(previewEntry),
        loading: false,
        errors: Array.isArray(result.errors) ? result.errors : [],
        sources: result.sources || null,
      };
    } catch (error) {
      if (requestId !== searchRequestId) return;

      state.search = {
        query: term,
        tracks: [],
        loading: false,
        errors: [{ source: t('search.source'), message: error.message }],
        sources: null,
      };
    }

    renderSearchResults();
  }

  async function fetchPluginSearch(query) {
    const term = String(query || '').trim();
    const plugin = searchPlugin();
    if (!term || !plugin) return;

    const requestId = ++pluginSearchRequestId;
    Object.assign(state.pluginSearch, {
      pluginId: plugin.id,
      query: term,
      results: [],
      loading: true,
      error: null,
    });
    renderPluginResults();

    try {
      const result = await bridge.pluginSearch(plugin.id, term);
      if (requestId !== pluginSearchRequestId) return;
      Object.assign(state.pluginSearch, {
        results: (Array.isArray(result.results) ? result.results : []).map((item) =>
          pluginEntry(plugin, item)
        ),
        loading: false,
        error: result.error || null,
      });
      // The first hit is the likely click – start loading it now.
      if (state.pluginSearch.results[0]) prefetchEntry(state.pluginSearch.results[0]);
    } catch (error) {
      if (requestId !== pluginSearchRequestId) return;
      Object.assign(state.pluginSearch, { results: [], loading: false, error: error.message });
    }

    renderPluginResults();
  }

  function renderPluginResults() {
    const host = $('#plugin-results');
    if (!host) return;

    const plugin = searchPlugin();
    if (!plugin || !state.query) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }

    host.hidden = false;
    const result = state.pluginSearch;

    if (result.query !== state.query && !result.loading) {
      host.innerHTML = '';
      return;
    }

    if (result.loading) {
      host.innerHTML = `
        <div class="search-status">
          <span class="spinner small"></span>
          <span>${t('search.pluginSearching', { name: esc(plugin.name) })}</span>
        </div>`;
      return;
    }

    if (!result.results.length) {
      host.innerHTML = `
        <div class="results-head">
          <span>${esc(plugin.source.label)}</span>
          <span class="muted small">${esc(result.error ? `${plugin.name}: ${result.error}` : t('search.noHits'))}</span>
        </div>`;
      return;
    }

    host.innerHTML = `
      <div class="results-head">
        <span class="results-title">${ICONS.plug} ${esc(plugin.source.label)}</span>
        <span class="muted small">${t('search.hits', {
          count: result.results.length,
          name: esc(plugin.name),
        })}</span>
      </div>
      <div class="song-list">
        ${result.results.map((entry, index) => songRow(entry, index, 'ext')).join('')}
      </div>`;
  }

  function renderSearchResults() {
    const host = $('#search-results');
    if (!host) return;

    const usingCharts = !state.query;
    const listKey = usingCharts ? 'charts' : 'search';
    const search = state.search;
    const tracks = usingCharts ? state.charts.tracks : search.tracks;
    const loading = usingCharts ? state.charts.loading : search.loading;
    const errors = usingCharts ? state.charts.errors : search.errors;
    const sources = usingCharts
      ? tracks.length
        ? { apple: 0, deezer: tracks.length }
        : null
      : search.sources;

    if (loading) {
      host.innerHTML = `
        <div class="search-status">
          <span class="spinner small"></span>
          <span>${usingCharts ? t('search.loadingCharts') : t('search.loading')}</span>
        </div>`;
      return;
    }

    const errorText = (errors || [])
      .map((error) => `${error.source}: ${error.message}`)
      .join(' · ');

    if (!tracks.length) {
      host.innerHTML = `
        <div class="panel empty-search">
          <h3>${t('search.emptyTitle')}</h3>
          <p>
            ${
              usingCharts
                ? t('search.emptyCharts')
                : t('search.emptyTerm', { term: esc(search.query) })
            }
          </p>
          ${errorText ? `<p class="muted small">${esc(errorText)}</p>` : ''}
          <div class="row">
            ${
              usingCharts
                ? `<button class="btn ghost small" data-home-action="refresh">${t('search.reloadCharts')}</button>`
                : ''
            }
            <span class="muted small">${t('search.emptyHint')}</span>
          </div>
        </div>`;
      return;
    }

    const sourceText = sources
      ? `${sources.apple} Apple Music · ${sources.deezer} Deezer`
      : '';

    host.innerHTML = `
      <div class="results-head">
        <span class="results-title">${usingCharts ? t('home.charts') : 'Apple Music & Deezer'}</span>
        ${sourceText ? `<span class="muted small">${esc(sourceText)}</span>` : ''}
        <span class="muted small">${
          fullMode() ? t('home.trendSubFull', { source: esc(matchPlugin().source.label) }) : t('home.trendSubPreview')
        }</span>
      </div>
      <div class="song-list">
        ${tracks.map((entry, index) => songRow(entry, index, listKey)).join('')}
      </div>
      ${errorText ? `<p class="muted small">Teilweise fehlgeschlagen: ${esc(errorText)}</p>` : ''}`;
  }

  /* ---------------------------------------------------------------- *
   * Embedded service views
   * ---------------------------------------------------------------- */

  function ensureServiceView(service, initialUrl) {
    if (state.views.has(service.id)) return state.views.get(service.id);

    const view = document.createElement('webview');
    view.className = 'service-view';
    view.dataset.service = service.id;
    view.setAttribute('partition', `persist:cm-${service.id}`);
    view.setAttribute('allowpopups', '');
    view.setAttribute('src', initialUrl || service.url);

    view.addEventListener('did-start-loading', () => {
      if (state.currentService === service.id && state.view === 'service') {
        showLoading(true, service.name);
      }
    });

    view.addEventListener('did-stop-loading', () => {
      if (state.currentService === service.id) showLoading(false);
    });

    view.addEventListener('did-fail-load', (event) => {
      if (event.errorCode === -3 || event.isMainFrame === false) return;
      showLoading(false);
      if (state.currentService === service.id && state.view === 'service') {
        showServiceBanner(service);
      }
    });

    $('#service-host').appendChild(view);
    state.views.set(service.id, view);
    return view;
  }

  function openService(id, options = {}) {
    const service = serviceById(id);
    if (!service) return;

    if (state.settings.systemBrowser || !supportsWebview) {
      openExternalService(id);
      return;
    }

    const isNew = !state.views.has(service.id);
    const searchUrl = options.query && typeof service.search === 'function' ? service.search(options.query) : null;
    const view = ensureServiceView(service, searchUrl || undefined);

    // A freshly attached webview must get its URL through `src`; loadURL()
    // only works once the guest is attached.
    if (!isNew && searchUrl) {
      Promise.resolve(view.loadURL(searchUrl)).catch(() => {});
    }

    state.currentService = id;
    hideServiceBanner();
    showView('service');
  }

  function openExternalService(id) {
    const service = serviceById(id);
    if (!service) return;

    let url = service.url;
    const view = state.views.get(id);
    if (view && typeof view.getURL === 'function') {
      try {
        const current = view.getURL();
        if (current && /^https?:/i.test(current)) url = current;
      } catch {
        /* not attached yet */
      }
    }

    bridge.openExternal(url);
  }

  function setActiveService(id) {
    state.views.forEach((view, serviceId) => {
      view.classList.toggle('active', serviceId === id);
    });
  }

  function showLoading(show, name) {
    const el = $('#loading');
    if (!el) return;
    if (show && name) $('#loading-text').textContent = t('common.loadingService', { name });
    el.classList.toggle('hidden', !show);
  }

  function showServiceBanner(service) {
    const el = $('#service-banner');
    el.dataset.service = service.id;
    el.innerHTML = `
      <span>${esc(t('svc.loadFailed', { name: service.name }))}</span>
      <button class="btn ghost small" data-banner-reload>${t('svc.reload')}</button>
      <button class="btn ghost small" data-banner-external>${t('svc.openBrowser')}</button>
      <button class="icon-btn" data-banner-close title="${esc(t('common.close'))}">×</button>`;
    el.classList.add('show');
  }

  function hideServiceBanner() {
    const el = $('#service-banner');
    if (el) el.classList.remove('show');
  }

  /* ---------------------------------------------------------------- *
   * Local library
   * ---------------------------------------------------------------- */

  function rebuildLocalEntries() {
    state.library.entries = state.library.tracks.map(localEntry);
    mixesChanged();
  }

  function restoreLibrary() {
    const stored = readJSON(STORAGE.library, null);
    if (!stored || !Array.isArray(stored.tracks)) return;

    state.library.tracks = stored.tracks
      .filter((track) => track && typeof track.url === 'string')
      .map((track) => ({
        name: track.name || '',
        path: track.path || '',
        dir: track.dir || '',
        url: track.url,
        size: Number(track.size) || 0,
        title: track.title || track.name || 'Unbekannt',
        artist: track.artist || '',
      }));
    state.library.folder = stored.folder || null;
    rebuildLocalEntries();
  }

  function persistLibrary() {
    // New files are appended, so the newest ones must survive the cap (a
    // folder can hold up to MAX_TRACKS = 5000 files in main.js).
    writeJSON(STORAGE.library, {
      folder: state.library.folder,
      tracks: state.library.tracks.slice(-5000),
    });
  }

  async function addFolder() {
    const result = await bridge.pickFolder();
    if (!result) return;

    const known = new Set(state.library.tracks.map((track) => track.path));
    const added = result.files
      .filter((file) => !known.has(file.path))
      .map((file) => {
        const base = file.name.replace(/\.[^.]+$/, '');
        const match = base.match(/^(.+?)\s+-\s+(.+)$/);
        return {
          name: file.name,
          path: file.path,
          dir: file.dir,
          url: file.url,
          size: file.size,
          title: match ? match[2].trim() : base,
          artist: match ? match[1].trim() : '',
        };
      });

    state.library.tracks = state.library.tracks.concat(added);
    state.library.folder = result.folder;
    rebuildLocalEntries();
    persistLibrary();
    renderLocal();
    renderHomeLocal();
    updateStatusChips();
    toast(added.length ? t('tst.folderAdded', { count: added.length }) : t('tst.folderNone'));
  }

  function clearLibrary() {
    const current = currentItem();
    state.library = { tracks: [], entries: [], folder: null };
    persistLibrary();

    if (current && current.kind === 'local') {
      state.queue = queueSlice.replace([], -1, 'local');
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      state.nowMode = null;
      setNowPlaying(null);
      setTransportEnabled(false);
    }

    renderLocal();
    renderHomeLocal();
    updateStatusChips();
  }

  function renderLocal() {
    const allEntries = state.library.entries;
    const order = localOrder();
    const entries = order.map((original) => allEntries[original]);
    const tracks = order.map((original) => state.library.tracks[original]);
    const folder = state.library.folder;
    let lastDir = null;

    const rows = entries
      .map((entry, index) => {
        let group = '';
        if (localSort === 'folder' && entry.dir !== lastDir) {
          lastDir = entry.dir;
          const count = entries.filter((item) => item.dir === entry.dir).length;
          group = `<tr class="local-group"><td colspan="5"><span class="local-group-name">📁 ${esc(
            entry.dir || t('local.folder')
          )}</span><span class="muted small">${t('home.trackCount', { count })}</span>${moodSelect(entry.dir || '')}</td></tr>`;
        }
        const playing = isPlayingId(entry.id);
        const fav = favIds.has(entry.id);
        return group + `
          <tr data-list="local" data-index="${index}" data-track-id="${esc(entry.id)}"
            class="${playing ? 'playing' : ''}" draggable="true">
            <td class="col-idx">${playing ? EQ : index + 1}</td>
            <td class="col-title">
              <span class="t-title">${esc(entry.title)}</span>
              ${entry.artist ? `<span class="t-artist">${esc(entry.artist)}</span>` : ''}
            </td>
            <td class="col-dir">${esc(entry.dir)}</td>
            <td class="col-size">${fmtSize(tracks[index] ? tracks[index].size : 0)}</td>
            <td class="col-act">
              <span class="row-actions">
                <button class="icon-btn fav ${fav ? 'on' : ''}" data-act="fav" title="${
                  fav ? t('player.favoriteRemove') : t('player.favorite')
                }">${ICONS.heart}</button>
                <button class="icon-btn" data-act="add" title="${t('player.addToPlaylist')}">${ICONS.plus}</button>
              </span>
            </td>
          </tr>`;
      })
      .join('');

    const body = allEntries.length
      ? `<div class="table-wrap">
           <table class="track-table">
             <thead>
               <tr><th class="col-idx">#</th><th class="col-title">${t('local.colTitle')}</th><th class="col-dir">${t(
                 'local.colFolder'
               )}</th><th class="col-size">${t('local.colSize')}</th><th class="col-act"></th></tr>
             </thead>
             <tbody>${rows}</tbody>
           </table>
         </div>`
      : `<div class="empty">
           <div class="empty-icon">♪</div>
           <h3>${t('local.emptyTitle')}</h3>
           <p>${t('local.emptyText')}</p>
           <button class="btn primary" id="btn-empty-add">${t('local.chooseFolder')}</button>
         </div>`;

    $('#view-local').innerHTML = `
      <div class="page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('nav.groupLibrary')}</div>
            <h2>${t('nav.local')}</h2>
            <p>${
              entries.length
                ? `${t('home.trackCount', { count: entries.length })}${folder ? ` · ${esc(folder)}` : ''}`
                : t('local.intro')
            }</p>
          </div>
          <div class="page-actions">
            ${entries.length ? `<button class="btn ghost" data-local-action="shuffle">${ICONS.shuffle} ${t('player.shuffle')}</button>` : ''}
            <button class="btn primary" id="btn-add-folder">${t('home.addFolder')}</button>
            ${entries.length ? `<button class="btn ghost" id="btn-clear-lib">${t('local.clear')}</button>` : ''}
          </div>
        </div>
        ${allEntries.length ? localToolbar() : ''}
        ${body}
      </div>`;
  }

  /* ---------------------------------------------------------------- *
   * Playback – resolving a playable URL for every kind of entry
   * ---------------------------------------------------------------- */

  function previewExpired(url) {
    const match = /exp=(\d+)/.exec(url || '');
    return match ? Number(match[1]) * 1000 < Date.now() + 60 * 1000 : false;
  }

  async function freshPreview(item, force) {
    if (item.url && !force && !previewExpired(item.url)) return item.url;

    try {
      const result = await bridge.refreshPreview(item.id, { title: item.title, artist: item.artist });
      if (result && result.url) {
        item.url = result.url;
        if (!item.artwork && result.artwork) item.artwork = result.artwork;
        updateStoredUrl(item.id, result.url, item.artwork);
        return result.url;
      }
    } catch {
      /* keep the old URL */
    }

    return item.url || null;
  }

  // Matches that only played silence (e.g. a re-upload whose sound was muted
  // over a copyright claim). The plugin is asked to skip them next time.
  const silentRefs = new Set(
    (readJSON(STORAGE.silentRefs, []) || []).filter((ref) => typeof ref === 'string' && ref).slice(-300)
  );

  function markSilentRef(refId) {
    if (!refId) return;
    silentRefs.delete(refId);
    silentRefs.add(refId);
    writeJSON(STORAGE.silentRefs, Array.from(silentRefs).slice(-300));
  }

  function forgetMatch(item) {
    const plugin = matchPlugin();
    if (!plugin || !item) return;
    const key = `${plugin.id}|${matchKey(item)}`;
    if (!state.matches[key]) return;
    delete state.matches[key];
    writeJSON(STORAGE.matches, state.matches);
  }

  function rememberMatch(key, refId) {
    state.matches[key] = refId;
    const keys = Object.keys(state.matches);
    if (keys.length > 800) {
      keys.slice(0, keys.length - 800).forEach((old) => delete state.matches[old]);
    }
    writeJSON(STORAGE.matches, state.matches);
  }

  async function resolveFull(item, force) {
    const plugin = matchPlugin();
    if (!plugin) throw new Error(t('status.noPluginFull'));

    const key = `${plugin.id}|${matchKey(item)}`;
    const known = state.matches[key];
    const label = plugin.source.label;

    if (known && plugin.capabilities.resolve && !silentRefs.has(known)) {
      const result = await bridge.pluginResolve(plugin.id, known, force);
      if (result && result.ok) {
        return { url: result.stream.url, mode: 'matched', stream: result.stream, label };
      }
    }

    const result = await bridge.pluginMatch(plugin.id, {
      title: item.title,
      artist: item.artist,
      album: item.album,
      duration: item.duration,
      force: Boolean(force && (!known || silentRefs.has(known))),
      exclude: Array.from(silentRefs).slice(-100),
    });

    if (!result || !result.ok) {
      throw new Error((result && result.error) || t('status.noFullFound'));
    }
    // An older plugin ignores `exclude` and may hand the muted upload back.
    if (result.stream.refId && silentRefs.has(result.stream.refId)) {
      throw new Error(t('status.noFullAudible'));
    }

    if (result.stream.refId) rememberMatch(key, result.stream.refId);
    return { url: result.stream.url, mode: 'matched', stream: result.stream, label };
  }

  async function resolveSource(item, force) {
    if (item.kind === 'local' || item.kind === 'radio' || item.kind === 'stream') {
      return { url: item.url, mode: item.kind };
    }

    if (item.kind === 'plugin') {
      // In a room with "only previews" the host deliberately uses the catalogue
      // preview, so guests without a plugin hear the same thing.
      if (roomPreviewOnly() && (item.title || item.artist)) {
        const found = await findRequestTrack(`${item.artist || ''} ${item.title || ''}`.trim(), 'preview', 0).catch(() => null);
        const preview = found ? await freshPreview(found, force).catch(() => null) : null;
        if (preview) return { url: preview, mode: 'preview', notice: t('status.roomPreview') };
      }
      const plugin = pluginById(item.pluginId);
      if (!isPluginReady(plugin) || !plugin.capabilities.resolve) {
        // Without the plugin the catalogue preview is still better than silence.
        const preview = await findRequestTrack(`${item.artist || ''} ${item.title || ''}`.trim(), 'preview', 0).catch(() => null);
        const url = preview ? await freshPreview(preview, force).catch(() => null) : null;
        if (url) {
          return {
            url,
            mode: 'preview',
            notice: t('status.pluginInactive', { name: plugin ? plugin.name : item.pluginId }),
          };
        }
        throw new Error(t('status.pluginNeeded', { name: plugin ? plugin.name : item.pluginId }));
      }
      const result = await bridge.pluginResolve(plugin.id, item.refId, force);
      if (!result || !result.ok) {
        // The plugin found no stream (or it expired): still play the catalogue
        // preview instead of leaving the player silent.
        const preview = await freshPreview(item, force).catch(() => null);
        if (preview) {
          return {
            url: preview,
            mode: 'preview',
            notice: t('status.pluginPreview', {
              plugin: plugin.name,
              error: (result && result.error) || t('status.streamUnavailable'),
            }),
          };
        }
        throw new Error(
          t('status.pluginError', {
            plugin: plugin.name,
            error: (result && result.error) || t('status.streamUnavailable'),
          })
        );
      }
      return { url: result.stream.url, mode: 'plugin', stream: result.stream, label: plugin.source.label };
    }

    let notice = null;
    if (fullMode()) {
      try {
        return await resolveFull(item, force);
      } catch (error) {
        notice = t('status.noFullTrack');
      }
    }

    const url = await freshPreview(item, force);
    if (!url) throw new Error(t('status.noPreview'));
    return { url, mode: 'preview', notice };
  }

  function needsSlowResolve(item) {
    return (
      item.kind === 'plugin' ||
      // Expired preview URLs are refreshed through the catalog – that takes
      // a moment, so the old title must not keep playing underneath.
      (item.kind === 'preview' && (fullMode() || !item.url || previewExpired(item.url)))
    );
  }

  function prefetchPluginEntry(entry) {
    if (entry.kind === 'plugin') {
      if (roomPreviewOnly()) return null;
      const plugin = pluginById(entry.pluginId);
      if (!isPluginReady(plugin) || !plugin.capabilities.resolve) return null;
      return Promise.resolve(bridge.pluginResolve(plugin.id, entry.refId, false));
    }
    if (entry.kind === 'preview' && fullMode()) return resolveFull(entry, false);
    return null;
  }

  function setPlayLoading(on) {
    $('#btn-play').classList.toggle('loading', Boolean(on));
    $('#fs-play').classList.toggle('loading', Boolean(on));
  }

  // Clicking the total time switches to the remaining time (and back).
  function currentDuration() {
    if (Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration;
    const item = state.queue.items[state.queue.index];
    return Number(item && item.duration) || 0;
  }

  function updateDurationLabel(total) {
    const el = $('#t-dur');
    if (!el) return;
    if (state.nowMode === 'radio') {
      el.textContent = 'LIVE';
      el.title = '';
      return;
    }
    const secs = Number(total) > 0 ? Number(total) : currentDuration();
    el.textContent = secs
      ? state.showRemaining
        ? `-${fmtTime(Math.max(0, secs - audio.currentTime))}`
        : fmtTime(secs)
      : '0:00';
    el.title = state.showRemaining ? t('player.timeTotal') : t('player.timeLeft');
  }

  // The now-playing card in the queue mirrors the player progress without
  // rebuilding the panel on every timeupdate.
  function updateQueueNowProgress() {
    const bar = document.querySelector('#queue-now-progress i');
    if (!bar) return;
    const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
    const pos = Number(audio.currentTime) || 0;
    bar.style.width = dur ? `${Math.min(100, (pos / dur) * 100)}%` : '0%';
    const cur = $('#queue-now-cur');
    if (cur) cur.textContent = fmtTime(pos);
    const total = $('#queue-now-dur');
    if (total) total.textContent = dur ? fmtTime(dur) : state.nowMode === 'radio' ? 'LIVE' : '0:00';
  }

  function toggleRemainingTime() {
    state.showRemaining = !state.showRemaining;
    updateDurationLabel(currentDuration());
    updateFsProgress();
    const label = $('#fs-dur');
    if (label) label.title = state.showRemaining ? t('player.timeTotal') : t('player.timeLeft');
  }

  async function playFromQueue(index, options = {}) {
    const item = state.queue.items[index];
    if (!item) return;
    cancelSleepFade();
    previewStop();
    if (state.session) {
      state.session = null;
      renderHomeSession();
    }
    pendingSeek = Number(options.startAt) > 0 ? { token: playToken + 1, at: Number(options.startAt) } : null;

    state.queue.index = index;
    state.queue.upcoming = -1;
    state.fallbackUrls = [];
    if (!options.retry) state.retry = { id: item.id, count: 0 };
    const token = ++playToken;

    const live = item.kind === 'radio';
    const seek = $('#seek');
    seek.disabled = live;
    seek.max = '0';
    seek.value = '0';
    setSeekFill(seek, 0, 1);
    $('#t-cur').textContent = live ? 'LIVE' : '0:00';
    if (live) $('#t-dur').textContent = 'LIVE';
    else updateDurationLabel(item.duration);

    const seekRow = seek.closest('.seek-row');
    if (seekRow) seekRow.hidden = live;
    const liveIndicator = $('#live-indicator');
    if (liveIndicator) liveIndicator.hidden = !live;

    const slow = needsSlowResolve(item);
    if (slow) {
      // Unload the previous title: otherwise Play (or a media key) would
      // resume the old song under the new title, and a failed resolve would
      // leave it playable.
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }

    state.nowMode = slow ? 'loading' : null;
    state.nowLabel = null;
    setNowPlaying(item);
    setTransportEnabled(true);
    setPlayLoading(slow);
    updatePlayingHighlights();

    let source;
    try {
      source = await resolveSource(item, Boolean(options.force));
    } catch (error) {
      if (token !== playToken) return;
      setPlayLoading(false);
      failPlayback(item, error.message || t('status.loadFailed'));
      return;
    }

    if (token !== playToken) return;

    setPlayLoading(false);
    state.nowMode = source.mode;
    state.nowLabel = source.label || null;
    state.nowRef = (source.stream && source.stream.refId) || '';
    state.fallbackUrls =
      source.stream && Array.isArray(source.stream.alternates) ? source.stream.alternates.slice(0, 3) : [];
    if (source.stream && !item.duration && source.stream.duration) {
      item.duration = source.stream.duration;
    }

    audio.src = source.url;
    // Only local files can continue where they stopped (core/resume.js).
    resumeFor = source.mode === 'local' ? item.id : null;
    audio.play().catch((error) => {
      if (error && (error.name === 'AbortError' || error.name === 'NotSupportedError')) return;
      toast(t('status.cannotPlay', { error: error.message }));
    });

    setNowPlaying(item);
    refreshRowArt(item);
    if (source.notice) toast(source.notice);
    planUpcoming();
    schedulePrefetch();
  }

  // Covers can arrive with the stream (e.g. NCS via Apple's catalog).
  function refreshRowArt(item) {
    if (!item.artwork) return;
    $$('#content .song-row[data-track-id]').forEach((row) => {
      if (row.dataset.trackId !== item.id) return;
      const art = row.querySelector('.song-art');
      if (art && !art.querySelector('img')) art.innerHTML = songArt(item);
    });
  }

  /* Shuffle works on the real queue order: the running title stays, everything
   * after it is mixed once. Titles the user queued or requested stay in front;
   * no title repeats before the whole list has played. Turning shuffle off
   * restores the order saved when it was switched on. */

  function shuffleQueueTail(snapshot = false) {
    queueSlice.shuffle(snapshot);
  }

  function restoreQueueTail() {
    queueSlice.restore();
  }

  function planUpcoming() {
    const { items, index } = state.queue;
    // Titles the user queued always come next – also with shuffle.
    if (items[index + 1] && items[index + 1].queued) {
      state.queue.upcoming = index + 1;
      if (state.fullscreen) renderUpNext();
      return;
    }
    if (autoplayEligible()) maybeAutoplay();
    if (items.length < 2) {
      state.queue.upcoming = -1;
      return;
    }

    state.queue.upcoming = CMQueue.upcomingIndex(items, index, state.playback.repeat);
    if (state.fullscreen) renderUpNext();
  }

  function schedulePrefetch() {
    clearTimeout(prefetchTimer);
    pushPlayerState(); // the queue changed – overlays show "Als Nächstes"
    if (!anyPluginReady()) return;

    // Resolve the next track while this one plays – plugins may need a few
    // seconds per title, the next one should start instantly.
    // The next two at once – the plugin bundles them into one start.
    prefetchTimer = setTimeout(() => {
      const { items, upcoming } = state.queue;
      const targets = [items[upcoming]];
      // The queue is in real playback order (shuffle included), so the title
      // after the next one can be prepared as well.
      if (upcoming >= 0) targets.push(items[upcoming + 1]);
      targets.filter(Boolean).forEach((entry) => {
        const task = prefetchPluginEntry(entry);
        if (task) task.catch(() => {});
      });
    }, 1500);
  }

  // Hover intent: resolving takes seconds, so start when the pointer rests
  // on a row – the click that usually follows then plays almost at once.
  let hoverTimer = null;
  let hoverRunning = 0;
  const hoverPrefetched = new Set();

  function prefetchEntry(entry) {
    if (!entry || hoverPrefetched.has(entry.id) || hoverRunning >= 2) return;

    const task = prefetchPluginEntry(entry);
    if (!task) return;

    hoverPrefetched.add(entry.id);
    hoverRunning += 1;
    task
      .catch(() => hoverPrefetched.delete(entry.id))
      .finally(() => {
        hoverRunning -= 1;
      });
  }

  function onRowHover(event) {
    const row = event.target.closest && event.target.closest('[data-list][data-index]');
    clearTimeout(hoverTimer);
    if (!row || !anyPluginReady()) return;
    hoverTimer = setTimeout(() => {
      prefetchEntry(entryAt(row.dataset.list, Number(row.dataset.index)));
    }, 450);
  }

  function stepQueue(direction) {
    const items = state.queue.items;
    if (!items.length) return;

    if (direction > 0) noteSkip(currentItem());

    if (direction > 0 && autoplayEligible()) {
      const queue = state.queue;
      // Remember where the user was: if they pick another title while the
      // recommendations load, the queue index changes and we must not jump
      // ahead afterwards.
      const at = queue.index;
      const task = maybeAutoplay();
      if (task) {
        task.then(() => {
          if (state.queue === queue && queue.index === at && at < queue.items.length - 1) {
            playFromQueue(at + 1);
          }
        });
        return;
      }
    }

    const next = CMQueue.nextIndex(items.length, state.queue.index, direction, state.queue.upcoming);

    // A new round with shuffle gets a freshly mixed order.
    if (
      direction > 0 &&
      next === 0 &&
      state.playback.shuffle &&
      state.playback.repeat === 'all' &&
      items.length > 1
    ) {
      state.queue.items = shuffled(items);
      state.queue.index = 0;
      playFromQueue(0);
      return;
    }

    playFromQueue(next);
  }

  function updatePlayingHighlights() {
    const current = currentItem();
    const currentId = current ? current.id : null;

    $$('#content [data-track-id]').forEach((el) => {
      el.classList.toggle('playing', Boolean(currentId) && el.dataset.trackId === currentId);
    });

    $$('#view-local tbody tr[data-index]').forEach((row) => {
      const cell = row.querySelector('.col-idx');
      if (cell) {
        cell.innerHTML = row.classList.contains('playing') ? EQ : String(Number(row.dataset.index) + 1);
      }
    });

    $$('#view-home .home-local-row').forEach((row) => {
      const idx = row.querySelector('.home-local-idx');
      if (idx) {
        idx.innerHTML = row.classList.contains('playing') ? EQ : String(Number(row.dataset.index) + 1);
      }
    });
  }

  function setNowPlaying(item) {
    const fallbackArtist = {
      local: t('player.localPlayback'),
      radio: t('player.liveRadio'),
      plugin: 'Plugin',
      preview: t('player.preview'),
    };

    $('#np-title').textContent = item ? item.title : t('player.nothingSelected');
    $('#np-artist').textContent = item
      ? item.artist || fallbackArtist[item.kind] || ''
      : t('player.localPlayback');

    const letter = $('#np-art-letter');
    const image = $('#np-art-img');

    if (item && item.artwork) {
      image.src = item.artwork;
      image.hidden = false;
      letter.hidden = true;
    } else {
      image.removeAttribute('src');
      image.hidden = true;
      letter.hidden = false;
      letter.textContent = item
        ? (item.title || '♪').trim().charAt(0).toUpperCase() || '♪'
        : '♪';
    }

    const badge = $('#np-badge');
    const mode = state.nowMode;
    let text = '';
    let tone = '';

    if (item) {
      if (mode === 'loading') {
        const plugin = item.kind === 'plugin' ? pluginById(item.pluginId) : null;
        text = plugin ? t('status.loadingPlugin', { name: plugin.name }) : t('status.loadingFull');
        tone = 'loading';
      } else if (mode === 'error') {
        text = t('status.unavailable');
        tone = 'error';
      } else if (item.kind === 'radio') {
        text = 'Radio · LIVE';
      } else if (item.kind === 'stream') {
        text = t('status.full', { label: item.license || item.sourceLabel || t('status.free') });
        tone = 'free';
      } else if (mode === 'plugin' || mode === 'matched') {
        text = t('status.full', { label: state.nowLabel || item.sourceLabel || t('status.plugin') });
        tone = 'ext';
      } else if (mode === 'preview' || item.kind === 'preview') {
        text = t('status.preview30');
      }
    }

    badge.textContent = text;
    badge.dataset.tone = tone;
    badge.hidden = !text;
    updateNowPlayingActions();
    applyArtworkColors(item ? item.artwork : '');
    syncFullscreen();
    pushPresence();
    pushPlayerState();
    updateMediaSession();
    renderQueuePanel();
  }

  function updateNowPlayingActions() {
    const item = currentItem();
    const fav = $('#btn-np-fav');
    const add = $('#btn-np-add');
    const why = $('#btn-np-why');
    if (!fav || !add) return;

    fav.disabled = !item;
    add.disabled = !item;
    if (why) why.disabled = !item;
    const on = Boolean(item && favIds.has(item.id));
    fav.classList.toggle('on', on);
    fav.title = on ? t('player.favoriteRemove') : t('player.favorite');
  }

  function whyOrigin(item) {
    if (item.requestedBy) return t('why.requestedBy', { name: item.requestedBy });
    if (item.autoplay) return t('why.autoplay');
    if (item.queued) return t('why.queued');
    const kind = String(state.queue.kind || '');
    if (kind.startsWith('playlist:')) {
      const playlist = playlistById(kind.slice('playlist:'.length));
      return playlist
        ? `${t('why.fromPlaylist', { name: playlist.name })}${playlist.smart ? t('why.smartSuffix') : ''}`
        : t('why.fromAPlaylist');
    }
    if (kind.startsWith('mix:')) {
      const id = kind.slice('mix:'.length);
      const mix = (typeof MIX_DEFS !== 'undefined' ? MIX_DEFS : []).find((entry) => entry.id === id);
      return mix ? t('why.fromMix', { name: mixText(mix, 'title') }) : t('why.fromAMix');
    }
    if (kind === 'charts') return t('why.charts');
    if (kind === 'search') return t('why.search');
    if (kind === 'radio') return t('why.radio');
    if (kind === 'creator') return t('why.creator');
    if (kind === 'local') return t('why.local');
    if (kind === 'queue') return t('why.queue');
    return t('why.current');
  }

  function whyCurrent() {
    const item = currentItem();
    if (!item) return;
    const kindLabel =
      {
        preview: t('why.kindPreview'),
        plugin: t('why.kindPlugin'),
        stream: t('why.kindStream'),
        local: t('why.kindLocal'),
        radio: t('why.kindRadio'),
      }[item.kind] || item.sourceLabel || item.kind;
    const license = item.license || (item.ytLicense === 'cc-by' ? t('why.ccByPlugin') : '');
    const safe = streamSafe(item);
    const rows = [
      [t('why.origin'), whyOrigin(item)],
      [t('why.source'), [item.sourceLabel, kindLabel].filter(Boolean).join(' · ')],
      [t('why.license'), license || t('why.noLicense')],
      [t('why.streamSafe'), safe ? t('why.safeYes') : t('why.safeNo')],
    ];
    const recipeList = String(state.queue.kind || '').startsWith('playlist:')
      ? playlistById(state.queue.kind.slice('playlist:'.length))
      : null;
    if (recipeList && recipeList.smart) {
      rows.push([t('why.recipe'), RECIPES.explain(recipeList.smart, item.id, {
        bpm: Number(bpmCache[item.id]) || 0,
        mood: moodOf(item) || '',
      })]);
    }
    if (item.duration) rows.push([t('why.length'), fmtLong(item.duration)]);
    if (item.path) rows.push([t('why.file'), item.path]);

    const credit = item.credit
      ? `<div class="why-block"><span>${t('why.credit')}</span><pre class="why-credit">${esc(item.credit)}</pre></div>`
      : '';
    const actions = [
      item.credit
        ? `<button type="button" class="btn ghost small" data-why-copy>${t('why.copyCredit')}</button>`
        : '',
      item.link
        ? `<button type="button" class="btn ghost small" data-why-link>${t('why.openInService')}</button>`
        : '',
    ]
      .filter(Boolean)
      .join('');
    const html = `
      <div class="why-grid">
        ${rows
          .map(
            ([label, value]) =>
              `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`
          )
          .join('')}
      </div>
      ${
        state.queue.kind.startsWith('playlist:') &&
        playlistById(state.queue.kind.slice('playlist:'.length))?.smart
          ? `<div class="why-chips">${smartRuleChips(
              playlistById(state.queue.kind.slice('playlist:'.length)).smart
            )}</div>`
          : ''
      }
      ${credit}
      ${actions ? `<div class="why-actions">${actions}</div>` : ''}`;

    const promise = openDialog({
      title: t('why.title'),
      html,
      input: false,
      confirm: t('why.close'),
      info: true,
      className: 'why-dialog',
    });
    const root = $('#dialog');
    root.querySelector('[data-why-copy]')?.addEventListener('click', async () => {
      const copied = await bridge.copyText(item.credit);
      toast(copied ? t('why.creditCopied') : t('why.creditCopyFailed'));
    });
    root.querySelector('[data-why-link]')?.addEventListener('click', () => {
      if (item.link) bridge.openExternal(item.link);
    });
    return promise;
  }

  function setTransportEnabled(enabled) {
    ['#btn-prev', '#btn-play', '#btn-next', '#btn-shuffle', '#btn-repeat'].forEach(
      (selector) => {
        $(selector).disabled = !enabled;
      }
    );
  }

  /* ---------------------------------------------------------------- *
   * Player wiring
   * ---------------------------------------------------------------- */

  function syncPlaybackButtons() {
    const shuffleButton = $('#btn-shuffle');
    const repeatButton = $('#btn-repeat');
    const repeat = CMPlayback.repeatMode(state.playback.repeat);

    shuffleButton.classList.toggle('active', Boolean(state.playback.shuffle));
    shuffleButton.title = CMPlayback.shuffleTitle(state.playback.shuffle);

    repeatButton.classList.toggle('active', CMPlayback.repeatActive(repeat));
    repeatButton.classList.toggle('repeat-one', CMPlayback.repeatOne(repeat));
    const fsShuffle = $('#fs-shuffle');
    const fsRepeat = $('#fs-repeat');
    if (fsShuffle) {
      fsShuffle.classList.toggle('active', Boolean(state.playback.shuffle));
      fsShuffle.title = CMPlayback.shuffleTitle(state.playback.shuffle);
    }
    if (fsRepeat) {
      fsRepeat.classList.toggle('active', CMPlayback.repeatActive(repeat));
      fsRepeat.classList.toggle('repeat-one', CMPlayback.repeatOne(repeat));
      fsRepeat.title = CMPlayback.repeatLabel(repeat);
    }

    repeatButton.title = CMPlayback.repeatLabel(repeat);
  }

  /* ---------------------------------------------------------------- *
   * Playback failures: shared by the element's error event and the
   * stall guard. The retry chain stays as it was (alternate URL, same
   * URL again, fresh resolve, preview, give up); what is new is that a
   * title that really failed is skipped after 1.5 s instead of leaving
   * the queue silent – at most three failures in a row.
   * ---------------------------------------------------------------- */

  function mediaHost(url) {
    try {
      return new URL(String(url || '')).host.slice(0, 120);
    } catch {
      return '';
    }
  }

  // One entry per title (playToken), never the full URL. The main process
  // cleans and limits the list again before it lands in the diagnostic text.
  // The silence guard notes each of its steps (`detail`) – a title that runs
  // without sound has no error, so nothing else would show up.
  function notePlaybackProblem(reason, detail = '') {
    const silent = reason === 'silence';
    if (!silent) {
      if (failedPlayToken === playToken) return;
      failedPlayToken = playToken;
    }
    const item = currentItem();
    const source = audio.currentSrc || audio.getAttribute('src') || '';
    const error = audio.error;
    const viz = window.CMVisualizer;
    const chain = Boolean(viz && typeof viz.hasEngine === 'function' && viz.hasEngine());
    const art = silent
      ? `ohne Ton → ${detail || 'Hinweis'}${chain ? ' · Audio-Kette an' : ''}`
      : reason === 'stall'
        ? 'hängt 12 s'
        : error
          ? `Fehlercode ${error.code}`
          : 'Fehler';
    playbackProblems.push({
      at: new Date().toISOString(),
      art,
      mode: state.nowMode || '',
      readyState: Number(audio.readyState) || 0,
      networkState: Number(audio.networkState) || 0,
      host: mediaHost(source),
      title: String((item && item.title) || '').slice(0, 120),
    });
    if (playbackProblems.length > 10) playbackProblems.splice(0, playbackProblems.length - 10);
    syncDiagnosticState();
  }

  function scheduleNextAfterFailure(item) {
    const token = playToken;
    if (failGuard.token === token) return true;
    failGuard.token = token;
    if (roomHolds()) return false;

    const { items, index } = state.queue;
    const atEnd = index >= items.length - 1;
    if (state.playback.repeat === 'off' && atEnd && !autoplayEligible()) return false;

    failGuard.streak += 1;
    if (failGuard.streak >= 3) {
      clearTimeout(failGuard.timer);
      failGuard.timer = null;
      try {
        audio.pause();
      } catch {
        /* nothing was loaded */
      }
      toast(t('tst.severalUnplayable'));
      return true;
    }

    toast(t('tst.nextTrack', { title: (item && item.title) || t('tst.title') }));
    clearTimeout(failGuard.timer);
    failGuard.timer = setTimeout(() => {
      failGuard.timer = null;
      if (token !== playToken || roomHolds()) return;
      stepQueue(1);
    }, 1500);
    return true;
  }

  function failPlayback(item, message) {
    state.nowMode = 'error';
    setNowPlaying(item);
    if (!scheduleNextAfterFailure(item) && message) toast(message);
  }

  function playbackFailed(reason) {
    if (!audio.getAttribute('src')) return;
    const item = currentItem();
    if (!item) return;

    notePlaybackProblem(reason);

    if (reason !== 'stall' && audio.error) {
      console.warn(`Audio error ${audio.error.code} (${item.kind}): ${audio.error.message || ''}`);
    }

    // Streams: 0) try another URL the plugin offered, 1) same URL again
    // after a moment (some CDNs reject the first request), 2) resolve a
    // fresh URL, 3) fall back to the catalogue preview, 4) give up.
    if (!state.retry || state.retry.id !== item.id) state.retry = { id: item.id, count: 0 };
    const retry = state.retry;
    const streamed = state.nowMode === 'plugin' || state.nowMode === 'matched';

    if (streamed && state.fallbackUrls.length) {
      const next = state.fallbackUrls.shift();
      const token = playToken;
      setTimeout(() => {
        if (token !== playToken) return;
        audio.src = next;
        audio.play().catch(() => {});
      }, 300);
      return;
    }

    if (item.kind !== 'local' && item.kind !== 'radio' && retry.count < 2) {
      retry.count += 1;

      if (retry.count === 1 && streamed) {
        const src = audio.getAttribute('src');
        const token = playToken;
        setTimeout(() => {
          if (token !== playToken) return;
          audio.src = src;
          audio.play().catch(() => {});
        }, 1200);
        return;
      }

      playFromQueue(state.queue.index, { force: true, retry: true });
      return;
    }

    // A full title that still fails after a fresh resolve: play the 30 s
    // preview instead of leaving the queue silent.
    if (streamed && !retry.preview) {
      retry.preview = true;
      const token = playToken;
      freshPreview(item, true)
        .then((url) => {
          if (token !== playToken) return;
          if (url) {
            state.nowMode = 'preview';
            state.nowLabel = null;
            setNowPlaying(item);
            audio.src = url;
            audio.play().catch(() => {});
            toast(t('tst.previewFallback'));
            return;
          }
          failPlayback(item, t('status.playFailed'));
        })
        .catch(() => {
          if (token !== playToken) return;
          failPlayback(item, t('status.playFailed'));
        });
      return;
    }

    failPlayback(
      item,
      item.kind === 'radio'
        ? t('status.stationOffline')
        : item.kind === 'local'
          ? t('status.fileUnreadable')
          : t('status.playFailed')
    );
  }

  // A media request redirected to another origin (main.js onMediaRedirect):
  // Chromium then hands Web Audio only zeros – with the audio chain on the
  // title runs silent and the visualizer stays flat. Load the target URL
  // directly instead (same position, same play state); see
  // CMPlayback.redirectDecision for what is left alone.
  const redirectFollow = { token: 0, hops: 0, push: true };

  // Second path: the visualizer was refused the data (cross-origin) – ask the
  // main process whether it saw a redirect for this URL and load the target.
  async function pullMediaRedirect() {
    syncDiagnosticState();
    if (!bridge.mediaRedirectTarget) return false;
    const from = audio.getAttribute('src') || '';
    if (!from) return false;
    const token = playToken;
    const to = await Promise.resolve(bridge.mediaRedirectTarget(from)).catch(() => '');
    if (!to || token !== playToken) return false;
    return followMediaRedirect({ from, to });
  }

  function onMediaRedirectEvent(info) {
    // The smoke switches the event off to prove the second path on its own.
    if (redirectFollow.push) followMediaRedirect(info);
  }

  function followMediaRedirect(info) {
    const from = String((info && info.from) || '');
    const to = String((info && info.to) || '');
    if (redirectFollow.token !== playToken) {
      redirectFollow.token = playToken;
      redirectFollow.hops = 0;
    }
    const item = currentItem();
    const decision = CMPlayback.redirectDecision({
      from,
      to,
      src: [audio.getAttribute('src') || '', audio.currentSrc || ''],
      kind: item ? item.kind : '',
      hops: redirectFollow.hops,
    });
    if (decision !== 'follow') return false;
    redirectFollow.hops += 1;

    const token = playToken;
    const at = Number(audio.currentTime) || 0;
    const resume = !audio.paused;
    audio.src = to;
    if (at > 0.5) {
      audio.addEventListener(
        'loadedmetadata',
        () => {
          if (token !== playToken) return;
          try {
            audio.currentTime = at;
          } catch {
            /* keep the start */
          }
        },
        { once: true }
      );
    }
    if (resume) audio.play().catch(() => {});
    return true;
  }

  // A title that never moves on is treated like a failed one. Polling is
  // deliberate: a stalled element stops firing timeupdate entirely.
  const stallWatch = { token: 0, position: 0, at: 0, handledToken: 0 };

  function tickStallGuard() {
    const token = playToken;
    const position = Number(audio.currentTime) || 0;
    if (stallWatch.token !== token) {
      stallWatch.token = token;
      stallWatch.position = position;
      stallWatch.at = Date.now();
      stallWatch.handledToken = 0;
    }

    const idle = audio.paused || audio.ended || audio.seeking || !audio.getAttribute('src');
    if (idle || Math.abs(position - stallWatch.position) > 0.25) {
      stallWatch.position = position;
      stallWatch.at = Date.now();
    }

    const item = currentItem();
    const decision = CMPlayback.stallDecision({
      hasSrc: Boolean(audio.getAttribute('src')),
      paused: audio.paused,
      ended: audio.ended,
      seeking: audio.seeking,
      kind: item ? item.kind : '',
      mode: state.nowMode,
      stalledFor: Date.now() - stallWatch.at,
      handled: stallWatch.handledToken === token,
    });
    if (decision !== 'fail') return;

    stallWatch.handledToken = token;
    playbackFailed('stall');
  }

  function wirePlayer() {
    const playButton = $('#btn-play');

    playButton.addEventListener('click', () => {
      cancelSleepFade();
      if (!audio.src) return;
      if (audio.paused) audio.play().catch(() => {});
      else {
        // A running crossfade keeps the old title alive in a second element –
        // Pause must silence that too.
        stopGhost();
        audio.pause();
      }
    });

    $('#btn-prev').addEventListener('click', () => {
      if (audio.currentTime > 4 && Number.isFinite(audio.duration)) {
        audio.currentTime = 0;
        return;
      }
      stepQueue(-1);
    });
    $('#btn-next').addEventListener('click', () => stepQueue(1));
    $('#btn-mini').addEventListener('click', async () => {
      const opened = await bridge.miniOpen();
      if (!opened) toast(t('tst.miniFailed'));
    });

    $('#btn-shuffle').addEventListener('click', () => {
      const on = !state.playback.shuffle;
      state.playback.shuffle = on;
      writeJSON(STORAGE.playback, state.playback);
      if (state.queue.items.length) {
        if (on) shuffleQueueTail(true);
        else restoreQueueTail();
      }
      syncPlaybackButtons();
      planUpcoming();
      schedulePrefetch();
      renderQueuePanel();
    });

    $('#btn-repeat').addEventListener('click', () => {
      state.playback.repeat = CMPlayback.nextRepeat(state.playback.repeat);
      writeJSON(STORAGE.playback, state.playback);
      syncPlaybackButtons();
    });

    syncPlaybackButtons();

    $('#btn-np-why').addEventListener('click', whyCurrent);
    $('#btn-np-fav').addEventListener('click', () => toggleFavorite(currentItem()));
    $('#btn-np-add').addEventListener('click', (event) => {
      event.stopPropagation();
      const item = currentItem();
      if (item) openAddMenu(event.currentTarget, [item]);
    });

    audio.addEventListener('play', () => {
      playButton.classList.add('playing');
      $('#fs-play').classList.add('playing');
      pushPresence();
      fsActivity();
      if (queuePanelOpen) renderQueuePanel();
    });
    audio.addEventListener('pause', () => {
      playButton.classList.remove('playing');
      $('#fs-play').classList.remove('playing');
      $('#fullscreen').classList.remove('idle');
      pushPresence();
      if (queuePanelOpen) renderQueuePanel();
    });
    audio.addEventListener('seeked', () => pushPresence());

    audio.addEventListener('ended', () => {
      const endedItem = currentItem();
      if (endedItem) forgetResume(endedItem.id);
      if (sleepTimer.endOfTrack) {
        setSleepTimer(null);
        toast(t('sleep.stopped'));
        return;
      }
      // "Gemeinsam hören": the host decides what comes next.
      if (roomHolds()) return;
      if (state.playback.repeat === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }

      const { items, index } = state.queue;
      const atEnd = index >= items.length - 1;
      if (state.playback.repeat === 'off' && atEnd) {
        // Autoplay keeps going after the last title – also after song requests.
        if (autoplayEligible()) stepQueue(1);
        return;
      }

      stepQueue(1);
    });

    audio.addEventListener('error', () => playbackFailed('error'));

    audio.addEventListener('loadedmetadata', () => {
      pushPresence();
      const item = currentItem();
      // "Continue listening": jump to the saved spot once per title.
      if (RESUME && resumeFor && item && item.id === resumeFor) {
        const point = RESUME.pointFor(state.resume, item, audio.duration);
        resumeFor = null;
        if (point && point < audio.duration - RESUME.TAIL) {
          audio.currentTime = point;
          toast(t('resume.continued', { time: fmtTime(point) }));
        }
      }
      // A restored session resumes at the saved position once.
      if (pendingSeek) {
        const seekTo = pendingSeek;
        pendingSeek = null;
        if (seekTo.token === playToken && Number.isFinite(audio.duration) && seekTo.at > 1) {
          audio.currentTime = Math.min(seekTo.at, Math.max(0, audio.duration - 1));
        }
      }
      if ((item && item.kind === 'radio') || !Number.isFinite(audio.duration)) {
        $('#seek').disabled = true;
        $('#seek').max = '0';
        $('#t-dur').textContent = 'LIVE';
        $('#t-cur').textContent = 'LIVE';

        const row = $('#seek').closest('.seek-row');
        if (row) row.hidden = true;
        const indicator = $('#live-indicator');
        if (indicator) indicator.hidden = false;
        return;
      }

      $('#seek').disabled = false;
      $('#seek').max = String(audio.duration);
      setSeekFill($('#seek'), audio.currentTime, audio.duration);
      updateDurationLabel(audio.duration);

      const row = $('#seek').closest('.seek-row');
      if (row) row.hidden = false;
      const indicator = $('#live-indicator');
      if (indicator) indicator.hidden = true;
    });

    audio.addEventListener('timeupdate', () => {
      if (!Number.isFinite(audio.duration)) return;
      const seek = $('#seek');
      if (document.activeElement !== seek) {
        seek.value = String(audio.currentTime);
      }
      setSeekFill(seek, audio.currentTime, audio.duration);
      $('#t-cur').textContent = fmtTime(audio.currentTime);
      if (state.showRemaining) updateDurationLabel(audio.duration);
      updateQueueNowProgress();
      updateFsProgress();
    });

    // Once a title has really played, a later mid-stream error gets the full
    // retry chain again (fresh URL, alternates) instead of jumping straight
    // to the 30 s preview.
    audio.addEventListener('timeupdate', () => {
      if (state.retry && audio.currentTime > 5 && state.retry.count > 0) {
        state.retry = { id: state.retry.id, count: 0 };
      }
      // A title that really played for a while ends the failure streak.
      if (failGuard.streak && !audio.paused && audio.currentTime > 5) {
        failGuard.streak = 0;
        clearTimeout(failGuard.timer);
        failGuard.timer = null;
      }
    });

    audio.addEventListener('timeupdate', checkSilence);

    // "Continue listening": remember the spot of a long local file while it plays.
    audio.addEventListener('timeupdate', () => {
      if (!RESUME || audio.paused) return;
      if (Date.now() - resumeSaveAt < 5000) return;
      saveResumeNow();
    });
    window.addEventListener('beforeunload', () => {
      saveResumeNow();
      saveSessionNow();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        saveResumeNow();
        saveSessionNow();
      }
    });

    // The stall guard needs its own clock: a stuck title sends no timeupdate.
    setInterval(tickStallGuard, 2000);

    $('#seek').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      if (Number.isFinite(value)) audio.currentTime = value;
      setSeekFill(event.target, value, audio.duration);
      $('#t-cur').textContent = fmtTime(value);
      if (state.showRemaining) updateDurationLabel(audio.duration);
    });

    const durationLabel = $('#t-dur');
    if (durationLabel) {
      durationLabel.addEventListener('click', toggleRemainingTime);
      durationLabel.title = t('player.timeLeft');
    }
    const fsDuration = $('#fs-dur');
    if (fsDuration) {
      fsDuration.addEventListener('click', toggleRemainingTime);
      fsDuration.title = t('player.timeLeft');
    }

    const volume = $('#volume');
    Object.assign(vol, loadVolume());
    applyVolume();

    volume.addEventListener('input', () => setVolume(Number(volume.value)));
    $('#btn-mute').addEventListener('click', () => setMuted(!vol.muted));
    $('#btn-sleep').addEventListener('click', (event) => {
      event.stopPropagation();
      openSleepMenu($('#btn-sleep'));
    });
    const sleepChip = $('#sleep-chip');
    if (sleepChip) {
      sleepChip.addEventListener('click', (event) => {
        event.stopPropagation();
        openSleepMenu(sleepChip);
      });
    }
    [volume, $('#btn-mute'), $('#volume-pct')].forEach((el) => {
      if (el) el.addEventListener('wheel', onVolumeWheel, { passive: false });
    });
  }

  /* ---------------------------------------------------------------- *
   * First steps (onboarding) + "Neu in dieser Version"
   *
   * The assistant opens on the very first start (nothing stored yet) and
   * can be opened again from the settings. Existing users get a short
   * "what's new" card once after an update instead.
   * ---------------------------------------------------------------- */

  const WHATS_NEW = {
    '2.6.2': [
      'Der Hintergrund „Feuer & Eis“ zeigt jetzt die gelieferte Grafik: Flammen links, Blitze rechts, die weiße Kollision in der Mitte – weich abgedunkelt und leicht unscharf, damit Text und Listen ruhig bleiben.',
      'Seitenleiste aufgeräumt: einheitliche Icons für Home, Suche, Radio und Einstellungen, engere Abstände und die Erstellen-Aktionen (Ordner, Playlist, Smart-Playlist, Übertragen) klar vom Rest abgesetzt.',
    ],
    '2.6.1': [
      'Neuer Songtext-Stil „Inferno“: Links lodert eine Flammenwand mit aufsteigenden Glutfunken, rechts zucken Blitze durch ein Gewitter – dazwischen fliegen die Wörter von beiden Seiten ein.',
      'Fette Buchstaben mit dicker schwarzer Kontur und Farbverlauf aus Feuer oder Eis (je nach Cover), ein Schlüsselwort mit Schockwelle, Flammen und Blitze im Takt der Musik.',
      'Theme-Hintergrund „Feuer & Eis“: ein echtes Bild als Hintergrund, langsam fahrend, mit dunklem Schleier hinter der ganzen App. Er hat einen eigenen Code – Einstellungen → Darstellung → Hintergrund.',
      'Vier weitere Bilder-Hintergründe zur freien Auswahl: Neon-Stadt, Gewitter, Polarlicht und Abendrot – als Vorschau-Karten in den Einstellungen.',
    ],
    '2.6.0': [
      'Der Player schwebt jetzt abgerundet über dem Fensterrand – und lässt sich unter Einstellungen → Darstellung wieder als klassische Leiste zeigen.',
      'Letzte Sitzung: Beim Schließen merkt sich CleanMusic Warteschlange und Stelle; nach dem Start geht es mit einem Klick weiter.',
      'Warteschlange: Jetzt-läuft-Karte mit Fortschritt, Suche, Sortieren, Duplikate entfernen, Sperren, Rückgängig, Teilen und Speichern als Playlist.',
      'Mehrfachauswahl mit Aktionsleiste, Titel-Info, Später hören, Verlauf nach Tagen und Playlist-Ordner in der Seitenleiste.',
      'Radio für Titel, Künstler und Alben – dazu der Tageszeit-Gruß auf der Startseite.',
      'Bedienung: Leertaste überall, L für Favoriten, / für die Suche; Rechtsklick auf den Player und Klick auf die Zeit.',
    ],
    '2.5.3': [
      'Befehlspalette: Strg K öffnet Suche und Aktionen an einem Ort – Bereiche, Wiedergabe, Schlaf-Timer und Einstellungen. Pfeiltasten wählen, Enter führt aus; mit Text wird daraus direkt eine Suche.',
      'Die obere Leiste ist etwas höher, damit Uhrzeit und Symbole bequem Platz haben.',
    ],
    '2.5.2': [
      'Obere Leiste im Flow-Stil: Marke, Pill-Navigation, Suchfeld, Warteschlange, Neuigkeiten, Darstellung, Uhrzeit und Avatar – wie im Interface-Prototyp.',
      'Seitenleiste ohne Blur: Beim Öffnen des Menüs bleibt der Drawer scharf, der Hintergrund wird nur leicht abgedunkelt.',
    ],
    '2.5.1': [
      'Navigation nach Wahl: Oben oder seitlich – umschaltbar in der neuen Update-Box und unter Einstellungen → Darstellung. Oben liegen die Hauptbereiche in der Titelleiste, der Rest im Menü; seitlich bleibt die gewohnte Leiste.',
      'Unterstützen: Die Update-Box und die Einstellungen führen direkt zu Ko-fi. Freiwillig – Extras bleiben kostenlos.',
      'Die Update-Box erscheint nach dem Update einmal groß und lässt sich in den Einstellungen erneut öffnen.',
    ],
    '2.5.0': [
      'Englisch komplett (Beta): Cutter-Modus, Studio, Plugins, Freunde/Gruppen/Räume, Rückblick, Erste Schritte, „Neu in dieser Version“, Tastenkürzel, Support-, Update-, Discord- und System-Panels sind jetzt übersetzt – inklusive Relativzeiten („vor 5 Min.“), Datumsformaten, Kategorie-Namen im Cutter und den Rückblick-Bildern.',
      'Auch die kleinen Texte folgen der Sprache: Player-Status und Fehlermeldungen, Dienst-Banner, Zufallsnamen, Melde-Gründe und alle Toasts (Schlaf-Timer, Backup, Startmenü, Plugins, Freunde).',
      'Und außerhalb des Fensters: Systemdialoge (Datei- und Ordnerauswahl, Plugin überschreiben), Tray-Menü, Taskleisten-Knöpfe, Windows-Update-Benachrichtigung, Mini-Player und die Handy-Fernbedienung folgen der Sprache.',
      'Weiterhören: Lange lokale Titel (ab 10 Minuten) starten dort, wo du aufgehört hast – die Startseite zeigt sie mit Fortschritt und Restzeit. Normale Songs beginnen weiterhin von vorn.',
      'Schlaf-Timer: Die Musik blendet vor dem Stoppen 12 Sekunden lang sanft aus, und im Timer-Menü gibt es „5 Minuten mehr“. Play oder ein neuer Titel bricht das Ausblenden ab.',
    ],
    '2.4.0': [
      'Englische Oberfläche (Beta): Unter Einstellungen → System → Sprache stellst du die App auf Englisch um – nach einem Neustart. Seitenleiste, Player, Startseite, Suche, Bibliothek, Einstellungen, Songtext-Werkzeuge, Effekt-Menü und „Warum läuft das?“ sind übersetzt; Cutter, Plugins, Social und einige Systemdialoge bleiben vorerst deutsch.',
      'Stabiles Spektrum: Mit Klang-Kette (EQ, Bass/Höhen, Angleichen, Boost) verbindet sich der Visualizer nach einem Gerätewechsel oder einer Weiterleitung jetzt selbst neu. OBS-Overlays bekommen auch im Hintergrund frische Werte, und eine hängende Zeichenschleife startet nach dem Zurückkehren wieder.',
      'Songtexte: Findet LRCLIB nichts, fragt CleanMusic die freie Ausweichquelle lyrics.ovh und zeigt den Klartext ohne Zeitangaben an – mit Quellenangabe.',
    ],
    '2.3.2': [
      'Playlists sortieren und durchsuchen: „Zuletzt hinzugefügt“, „Älteste zuerst“, Titel oder Artist A–Z und ein Suchfeld. Das ist nur eine Ansicht – deine eigene Reihenfolge bleibt gespeichert, Abspielen folgt der Ansicht.',
      'Songtext-Stil „Kino“: Das rote Herz hinter Liebes-Zeilen ist jetzt standardmäßig aus und lässt sich in den Songtext-Einstellungen oder im Vollbild („♥ Herz“) einschalten.',
    ],
    '2.3.1': [
      'Vier neue Motion-Songtexte: „Chat“ (der Songtext als Nachrichtenverlauf mit Sprechblasen und Tipp-Punkten, jede Zeile antwortet von der anderen Seite), „Aurora“ (weiche Farbschleier aus dem Cover, Wörter tauchen aus der Unschärfe auf), „Bühne“ (Lichtkegel schwenken im Takt über ein Publikum) und „Raster“ (Schweizer Plakat-Typografie mit Raster, Zeilennummer und roter Form).',
      'Die vier neuen Stile sind wie die übrigen Motion-Stile Supporter-Extras (♥) und erscheinen mit Vorschaubild im Effekt-Menü.',
      'Das Effekt-Menü ist nach Kategorien sortiert – Typo & Plakat, Verspielt, Neon & Nacht, Szenen & Licht und Einfach. Ein Chip oben zeigt nur diese Gruppe, der Punkt markiert, wo dein aktueller Effekt liegt.',
      'Songtext antippen: Im Vollbild-Player springt das Lied zu der Zeile, die du anklickst – wie bei Spotify. Der Zeitversatz wird dabei berücksichtigt.',
      'Behoben: Manche Titel liefen mit eingeschalteter Klang-Kette (EQ, Bass/Höhen, Angleichen, Boost) stumm oder mit stehendem Spektrum, wenn der Server sie an einen anderen Server weiterleitete. CleanMusic lädt das Ziel jetzt direkt.',
      'Behoben: Die Hintergründe unter Einstellungen → Darstellung (Aurora, Verlauf, Ozean, Synthwave-Gitter, Partikel-Nebel, Regen auf Glas, eigenes Video) waren verdeckt – jetzt sind sie wieder zu sehen.',
    ],
    '2.3.0': [
      'Drei Stile, die den Songtext lesen: „Karten“ legt Tarot-/Spielkarten mit Herz für Liebe, Münze für Geld oder Mond für die Nacht; „Revolte“ wird bei Feuer-, Kampf- und Liebeszeilen zum roten Poster mit Stern; „Bilderbogen“ zeichnet eine flache Szene aus der Zeile (Stadt und Auto bei „Drive“, Mond bei „Night“, Herz bei „Love“).',
      'Vier weitere Motion-Stile: „Tagebuch“ (liniertes Papier, Handschrift, eingeklebtes Cover und eine Kritzelei), „Zeitung“ (Schlagzeile, Spalten, Rasterfoto), „Terminal“ (CRT-Fenster mit Prompt und Befehl) und „Tunnel“ (Neonringe in die Tiefe). Auch sie nehmen ihr Motiv aus der Zeile.',
      'Der Effekt-Knopf öffnet jetzt ein Menü mit Vorschaubildern aller Motion-Stile – ein Klick übernimmt den Stil, statt sich durchzuklicken. Auch in den Einstellungen gibt es die Auswahl mit Bild.',
      'Alle fünfzehn Motion-Stile nehmen Farben aus dem Cover, wenn sie zum Stil passen, und haben sonst eine feste Palette. Sie füllen den ganzen Bildschirm, funktionieren im Hochformat, respektieren „Bewegung reduzieren“ und den Sparmodus und lassen sich mit A−/A+ skalieren.',
      'Die neuen Stile zählen wie Poster, Pinsel und Kino zu den Supporter-Extras (♥): in der Probezeit frei, danach mit dem kostenlosen Code. Eine Spende ist weiterhin freiwillig.',
      'Unter Windows lässt sich CleanMusic jetzt zuverlässig an Start und Taskleiste anheften: Einstellungen → System → „Im Startmenü anlegen“ schreibt die Verknüpfung (auch bei der portablen EXE, die sonst gar nicht im Startmenü steht) und zeigt sie im Explorer – dort Rechtsklick → „An Start anheften“.',
      'Gemeinsam hören mit Jam: Im Raum darf jetzt jede Person Titel in eine gemeinsame Warteschlange legen, der Host spielt sie der Reihe nach. „Algorithmus aus“ stoppt im Raum den Autoplay, „Im Raum nur Vorschauen“ sorgt dafür, dass alle ohne Plugin dasselbe hören, und die Freundesliste aktualisiert sich im offenen Tab alle 10 Sekunden.',
      'XENEON EDGE: Das iCUE-Widget hat sechs Stile – Automatisch (Coverfarben), Nacht, Neon, Glas, Hell und Retro – einstellbar in iCUE unter den Widget-Eigenschaften. Neue Widget-Datei beim Release auf GitHub.',
    ],
    '2.2.0': [
      'Vier neue Motion-Songtexte für den Vollbild-Player: „Störung“ (Glitch mit RGB-Versatz, Scanlines und Zeitcode – ruhig statt flackernd), „Collage“ (jeder Buchstabe ein eigener Papierschnipsel mit Klebeband), „Synthwave“ (Chromschrift über Rasterhorizont und gestreifter Sonne) und „Comic“ (Pop-Art-Lettern mit Sprechblase, Stern und Rasterpunkten).',
      'Alle acht Motion-Stile nehmen Farben aus dem Cover, wenn sie zum Stil passen, und haben sonst eine feste Palette. Sie füllen den ganzen Bildschirm, funktionieren im Hochformat, respektieren „Bewegung reduzieren“ und den Sparmodus und lassen sich mit A−/A+ skalieren.',
      'Die vier neuen Stile zählen wie Poster, Pinsel und Kino zu den Supporter-Extras (♥): in der Probezeit frei, danach mit dem kostenlosen Code. Eine Spende ist weiterhin freiwillig.',
      'Neu als optionales Plugin: CleanMusic auf dem CORSAIR XENEON EDGE (inoffiziell). Das iCUE-Widget zeigt Cover, Titel, Songtext und große Touch-Knöpfe; gekoppelt wird mit einem 4-stelligen Code unter Einstellungen → Plugins. Widget und Plugin-Datei liegen beim Release auf GitHub.',
    ],
    '2.1.1': [
      'Freunde, die gerade hören, erscheinen jetzt als große Karten mit Cover – mit „Mithören“ und den Emoji-Reaktionen direkt auf der Karte, dazu kleine Live-Effekte (bei „Bewegung reduzieren“ und im Sparmodus ohne Bewegung).',
      'Motion-Songtexte im ganzen Bildschirm: Mit „Lyric Video“ und den neuen Stilen füllt der Songtext im Vollbild-Player den kompletten Bildschirm – Steuerung, Titel und „Als Nächstes“ blenden sich aus und kommen bei Mausbewegung, Tippen oder Taste zurück.',
      'Drei neue Songtext-Stile: „Poster“ (pastellige Riesen-Schrift mit Formen, Farben wechseln je Wortgruppe), „Pinsel“ (gemalte Buchstaben auf kräftigem Grund) und „Kino“ (dunkles Glühen, Wörter gleiten mit Bewegungsunschärfe herein, echtes Spektrum unten). Farben kommen nach Möglichkeit aus dem Cover; A−/A+ ändert die Größe.',
    ],
    '2.1.0': [
      'Freundschaftsanfragen: Wer deinen Freundescode einlöst, schickt dir jetzt eine Anfrage – erst wenn du „Annehmen“ drückst, seid ihr Freunde. Ablehnen ist still, offene Anfragen laufen nach 7 Tagen ab.',
      'Online-Status (freiwillig): Mit „Mir online zeigen“ sehen deine Freunde, wenn CleanMusic bei dir gerade aktiv ist. Standardmäßig aus – der Server merkt sich dafür nur einen auf die Minute gerundeten Zeitpunkt.',
      'Kurze Meldung „… ist jetzt online“, wenn ein Freund online kommt – höchstens einmal pro Freund in 30 Minuten und nie für alle auf einmal beim Start. In den Einstellungen der Freunde-Ansicht abschaltbar.',
      'Neue Freunde-Ansicht: Anfragen oben mit Zähler, „Online · hört gerade“, alle Freunde mit Online zuerst und ein Menü „⋯“ je Freund (Entfernen, Blockieren, Melden). Offene Anfragen zählt auch „Freunde“ in der Seitenleiste.',
      'Gemeinsam hören: Starte unter „Freunde“ einen Raum und schick den Code an bis zu 19 Leute. Was du abspielst, läuft bei allen – Titelwechsel, Pause und Spulen inklusive.',
      'Jedes Gerät sucht die Songs selbst und spielt sie ab: volle Titel laufen sekundengenau mit, 30-Sekunden-Vorschauen ungefähr. Über den Server geht nur, welcher Song wo läuft – nie Audio, nie lokale Dateien oder Radio.',
      'Im Raum gibt es nur Emoji-Reaktionen, keinen Chat. Pausierst oder spulst du selbst, hörst du für dich weiter – „Wieder synchron“ holt dich zurück. Verlässt der Host den Raum, übernimmt das älteste Mitglied.',
      'Titel, die hängen oder nicht laden, werden übersprungen – nach drei Fehlschlägen in Folge hält CleanMusic an und bittet dich, Plugin und Internet zu prüfen.',
    ],
    '2.0.1': [
      'Behoben: CleanMusic 2.0.0 blieb bei vielen bestehenden Profilen leer – Startseite, Suche und Player reagierten nicht. Deine Daten waren nie betroffen, sie sind alle wieder da.',
      'Behoben: Der Visualizer konnte bei sehr schmalem Fenster stehen bleiben.',
    ],
    '2.0.0': [
      'Freunde: Du siehst jetzt, was deine Freunde gerade hören, und reagierst mit einem Emoji. Kontakt nur per Freundescode – kein Chat, keine Suche nach Personen.',
      'Gruppen: Eine gemeinsame Wochenkarte (wer hört am meisten?) und eine geteilte Gruppen-Playlist – beitreten nur per Gruppencode.',
      'Ganz ohne Konto mit E-Mail oder Passwort: Dein Gerät erzeugt einen Schlüssel, der private Teil bleibt verschlüsselt auf diesem PC. Mehr dazu unter „Datenschutz für Social“ – abschaltbar.',
      'Studio im Cutter-Modus: Das Cutting-Projekt ist jetzt eine Timeline mit mehreren Clips – Start/Ende, Fades, Normalisieren, Loop und Übergänge je Clip, Vorschau und Export als WAV samt Credit-.txt. Die Originale bleiben unverändert.',
      'Rezepte mit Lizenz-Filter: Smart-Playlists filtern jetzt auch nach Lizenz (CC0/Public Domain, CC BY, NCS, andere).',
      'Neuer Songtext-Effekt „Lyric Video“: Kinetic Typography im TikTok-/Shorts-Stil – gestapelte Wörter in Condensed-Großbuchstaben, ein Schlüsselwort in der Coverfarbe, Hell/Dunkel-Wechsel auf den Beat.',
      'Supporter-Extras zum Ausprobieren: Neue Installationen haben alle mit ♥ markierten Extras 7 Tage frei. Wer in 1.27.0 noch nicht freigeschaltet hatte, bekommt die 7 Tage ab jetzt.',
      'Nach der Probezeit springen Theme, Hintergrund, Songtext-Effekt und Visualizer-Stil auf den Standard zurück. Den Freischalt-Code gibt es kostenlos auf Ko-fi und im Discord – eine Spende ist freiwillig und kauft nichts Exklusives.',
      'Neu in der Seitenleiste: „Unterstützen“ mit ♥ – führt zu Ko-fi bzw. zum Freischalt-Dialog.',
    ],
    '1.27.0': [
      'Stumme Titel: Hat ein automatisch gefundener voller Titel keinen Ton (zum Beispiel ein stummgeschalteter Upload), sucht CleanMusic nach wenigen Sekunden selbst einen anderen – jetzt auch bei ausgeschaltetem Visualizer.',
      'Supporter-Extras: Ein paar optische Extras sind mit ♥ markiert und fragen einmal nach einem Code. Den bekommt jeder kostenlos – er steht auf Ko-fi und im Discord. Wer CleanMusic schon genutzt hat, hat alles frei.',
      'CleanMusic unterstützen: Unter Einstellungen → System gibt es jetzt einen Ko-fi-Link. Freiwillig – eine Spende kauft nichts Exklusives.',
      'OBS-Audio-Visualizer 1.3.0 (optionales Plugin): sechs neue Stile, Farbverläufe, Glättung, Frequenzbereich und Pegelanzeige.',
    ],
    '1.26.0': [
      'Playlists teilen: Der neue Knopf „Teilen“ in jeder Playlist kopiert einen Link. Deine Freunde tippen drauf, sehen die Titelliste und übernehmen die Playlist in ihr CleanMusic – ohne Konto, ohne Server.',
      'Discord: Wer dein Profil ansieht, bekommt den Knopf „In CleanMusic anhören“ und öffnet den Song direkt bei sich. Lokale Dateien und Radio werden nie geteilt; abschaltbar unter Einstellungen → Verbindungen.',
      'Songtexte: Bei 30-Sekunden-Vorschauen steht jetzt dran, warum der Text nicht mitläuft – vorher blieb die Liste manchmal einfach stehen.',
    ],
    '1.25.0': [
      'Plugins mit Berechtigungen: Bevor du ein Plugin aktivierst, zeigt CleanMusic, was es darf – z. B. Wiedergabe steuern, Live-Spektrum lesen oder ins Internet. Riskante Rechte stehen ganz oben.',
      'Was ein neues Plugin nicht angibt, bekommt es über CleanMusic auch nicht. Ältere Plugins (wie OBS-Overlay und Streamer.bot) laufen unverändert weiter.',
      'Plugins können Auswahllisten in ihren Einstellungen jetzt selbst füllen, z. B. mit einer Geräteliste.',
    ],
    '1.24.0': [
      'Wochenkarte mit Link: Deine Karte enthält jetzt einen Link – deine Freunde tippen drauf, CleanMusic öffnet sich und fragt, ob die Karte in die Gruppe soll.',
      'Mixes als Rezept: Der neue Funken-Knopf an jedem Mix legt eine eigene Smart-Playlist mit denselben Regeln an, die sich täglich erneuert und die du anpassen kannst.',
    ],
    '1.23.0': [
      'Neu im Rückblick: Gruppe – wer hört diese Woche am meisten? Kopiere deine Wochenkarte, schick sie in eure WhatsApp- oder Discord-Gruppe und füge die Codes der anderen ein.',
      'Die Rangliste entsteht nur bei dir: kein Konto, kein Server. Geteilt wird nur, was in der Karte steht (Name, Hörzeit, Titelzahl, Top-Künstler).',
      'CleanMusic zählt dafür ab jetzt auch deine Hörzeit pro Woche.',
    ],
    '1.22.0': [
      'Smart-Playlists aktualisieren sich auf Wunsch selbst: beim Öffnen oder einmal am Tag – oder wie bisher nur per Knopf.',
      'Neue Filter: Tempo (BPM von–bis), Stimmung (Chill, Party, Workout, Fokus, Gaming, Traurig) und Art (lokal, Vorschau, volle Titel, freie Musik).',
      '„Warum läuft das?“ zeigt bei Smart-Playlists, aus welcher Quelle und nach welcher Regel ein Titel ausgewählt wurde.',
    ],
    '1.21.0': [
      'Datensicherung bei Updates: Muss ein Update deine gespeicherten Daten umbauen, legt CleanMusic vorher automatisch eine Sicherung an (die letzten fünf bleiben).',
      'Beschädigte Einträge werden nicht mehr stillschweigend überschrieben, sondern beiseitegelegt – CleanMusic sagt dir, was betroffen war.',
      'Backups merken sich ihre Datenversion; Sicherungen aus einer neueren CleanMusic-Version werden nicht versehentlich eingespielt.',
      'Die Diagnose zeigt jetzt Daten-Schema und Quarantäne.',
    ],
    '1.20.1': [
      'Neuer Info-Knopf im Player: „Warum läuft das?“ zeigt Herkunft, Quelle, Lizenz, Stream-sicher-Status und Länge – bei lokalen Titeln auch die Datei.',
      'Credits lassen sich dort direkt kopieren, Links im Dienst öffnen; Smart-Playlists zeigen ihre Regel-Chips.',
      'Der Assistent merkt sich, ob du die Hintergrundmusik willst, und startet sie beim nächsten Öffnen entsprechend.',
      'Das Dienstemenü an Titeln scrollt jetzt, wenn viele Dienste verfügbar sind.',
    ],
    '1.20.0': [
      'Erste Schritte mit leiser Hintergrundmusik: „Thinking Music“ von Kevin MacLeod (CC BY 4.0), mit Musik-Knopf und sauberem Ausblenden beim Schließen.',
      'Dienste in der Seitenleiste aufgeräumt: vier häufige Dienste sichtbar, der Rest hinter „Weitere Dienste“; Creator lässt sich separat ausklappen.',
      'Neu: Qobuz, Bandcamp und Audius als offizielle Web-Player – zusammen mit YouTube Music, Spotify, Apple Music, SoundCloud, Deezer, TIDAL und Amazon Music.',
      'Start und Bibliothek neu sortiert, Playlists alphabetisch (Smart-Playlists zuerst).',
      'Die Update-Karte zeigt jetzt alle Änderungen seit deiner vorherigen Version, nicht nur die neueste.',
    ],
    '1.19.0': [
      'Smart-Playlists: Regeln aus Favoriten, lokaler Musik, Verlauf, anderen Playlists, Vorschlägen und Charts – mit Live-Vorschau und einem Klick aktualisieren.',
      'Filter nach stream-sicher, Credit, „seit X Tagen nicht gehört“ und Dislikes; Limit von 5 bis 100 Titeln.',
      'Neuer Seitenleisten-Knopf „Smart-Playlist“: smarte Listen tragen ein Funken-Symbol und zeigen ihre Regeln im Kopf.',
      'Titel in japanischer, kyrillischer oder griechischer Schreibweise werden nicht mehr fälschlich zusammengefasst – das gilt auch für „Mehr/Weniger davon“.',
      'Alles bleibt lokal: Smart-Playlists lösen keine neuen Suchen oder Netzwerkabfragen aus.',
    ],
    '1.18.1': [
      'Wiedergabe: Vorschauen mit abgelaufener Adresse laden im Hintergrund nach – „Play“ startet nie mehr den vorherigen Titel.',
      'Crossfade: Pause und Stummschalten wirken sofort, auch mitten in der Überblendung.',
      'Startseite: „Deine Musik“ zeigt und spielt dieselben Titel, auch mit Ordner-Sortierung und Stimmungen.',
      'Cutter: Die Wellenform bleibt nach schnellem Titelwechsel nicht mehr hängen, und die Tempo-Messung lässt sich nach einem Fehler wiederholen.',
      'OBS-Visualizer bleibt live, auch wenn der Visualizer in der App ausgeschaltet ist.',
      'Katalogsuche findet auch Titel in japanischer, kyrillischer oder griechischer Schreibweise.',
      'Sicherer und robuster: Einstellungen werden crash-sicher gespeichert, hängende Update-Downloads brechen ab, große Cutter-Downloads schonen den Speicher.',
      'Chrome-Erweiterung 2.0 (Zip im Release): Knöpfe auf YouTube, Rechtsklick-Menüs, drei Tastenkürzel, Einstellungen und eine Einrichtungsseite.',
    ],
    '1.18.0': [
      'Chrome-Erweiterung „CleanMusic für YouTube“: Knopf im Player und Toolbar-Popup – Video zur Warteschlange hinzufügen oder direkt in CleanMusic abspielen.',
      'Neue Deep-Link-Aktion cleanmusic://add: Ein Titel landet in der Warteschlange, ohne die laufende Wiedergabe zu unterbrechen.',
      'Spielt, aber kein Ton? CleanMusic prüft die Wiedergabe selbst: Volle Plugin-Titel werden einmal neu geladen, danach läuft die 30-s-Vorschau – Vorschauen und lokale Titel bekommen einen Hinweis.',
      'Crossfade abgesichert: Ein abgebrochener Übergang kann die Lautstärke nicht mehr auf 0 hängen lassen.',
    ],
    '1.17.0': [
      'Taste Engine: „Mehr davon“ und „Weniger davon“ per Rechtsklick oder +-Menü an jedem Titel – wird lokal gespeichert und für Vorschläge, Autoplay und Mixes genutzt.',
      'Fünf Smart Mixes: Dein Mix, Neu für dich, Entdecken, Nochmal und Tiefe Schnitte – auf der Startseite und in der neuen Mixes-Ansicht.',
      'Mixes lassen sich als Playlist speichern, täglich neu mischen und reagieren auch auf frühe Skips. Alles bleibt auf deinem Gerät.',
      'Einstellungen jetzt in sechs Kategorien (Wiedergabe, Klang, Darstellung, Plugins, Verbindungen, System) statt einer langen Seite.',
      'Playlist „Erweitern“ zeigt die gefundenen Titel vorher in einem Dialog – alle vorausgewählt, einzeln abwählbar.',
      'OBS-Visualizer: Anzahl der Balken, Breite in Prozent und Abstand sind einstellbar.',
      'Robustere Quellen-Plugins: alternative Stream-URLs, Request-Header und automatischer Fallback auf die 30-s-Vorschau, wenn ein voller Titel nicht abspielbar ist.',
    ],
    '1.16.0': [
      'Shuffle mischt jetzt die echte Warteschlange: kein Titel kommt doppelt, bevor alle dran waren; Ausschalten stellt die alte Reihenfolge wieder her.',
      'Autoplay läuft, wenn die Warteschlange endet – auch nach Songwünschen. Abschaltbar in der Warteschlange und unter Einstellungen → Wiedergabe.',
      'Playlists lassen sich mit einem Klick erweitern: passende neue Titel zu den Künstlern, die schon drin sind.',
    ],
    '1.15.0': [
      'OBS-Audio-Visualizer als optionales Plugin: echte Spektren als Balken, Spiegel, Kreis oder Welle – mit den Farben des Covers.',
      'Plugin-API: Overlays können jetzt das Live-Spektrum abonnieren (visualizer: true) – nur bei Bedarf, ohne die Wiedergabe umzuleiten.',
      'Anleitung und fertiges Plugin: extras/plugins/README.md.',
    ],
    '1.14.0': [
      'Vorlagen (Seitenleiste): acht fertige Playlists für Gaming, Chill, Episch, Fokus, Workout und mehr – mit einem Klick als echte Playlist.',
      'Jede Vorlage gibt es stream-sicher (nur NCS, CC BY und CC0, mit Credit nutzbar) und normal (Katalogtitel als 30-s-Vorschau).',
      'Vorlagen lassen sich erneut anklicken: CleanMusic ergänzt neue Titel und zeigt die Playlist danach direkt an.',
    ],
    '1.13.1': [
      'Vollbild-Leistung: neue Stufen Sparmodus, Ausgewogen und Qualität begrenzen Bildrate, Auflösung und Blur-Effekte.',
      'Der Vollbild-Visualizer lässt sich jetzt getrennt abschalten; der Mini-Visualizer bleibt unabhängig.',
      'Ausgewogen ist Standard und reduziert die GPU-Last deutlich, ohne Ton oder EQ-Kette zu verändern.',
    ],
    '1.13.0': [
      '10-Band-Equalizer mit neun Presets und bis zu zehn eigenen Presets; Bass und Höhen bleiben erhalten.',
      'Cutter-Projekte sammeln Musik-Credits; WAV-Ausschnitte können Fades, Normalisierung und Loop-Übergang enthalten.',
      'Dein Rückblick lässt sich als Story/Post-Bild ohne Cover speichern oder kopieren; wöchentliche Backups sind optional.',
      'Neue Live-Hintergründe, eigenes stummes Video/GIF und bewegte Vollbild-Hintergründe mit Leistungs- und Akku-Optionen.',
    ],
    '1.12.0': [
      'Handy-Fernbedienung im privaten WLAN: Wiedergabe, Lautstärke, Warteschlange und Vorschau-Suche – standardmäßig aus, mit Schlüssel und QR-Code.',
      'Mini-Player, Windows-Taskleistenknöpfe und Fortschritt, optionale globale Tastenkürzel sowie Start mit Windows.',
      'Windows zeigt neue Versionen sofort als Systembenachrichtigung, auch wenn CleanMusic im Infobereich minimiert ist.',
      '„Diagnose kopieren“ für Fehlerberichte; der Text bleibt im Arbeitsspeicher und ersetzt den Benutzerordner durch ~.',
    ],
    '1.11.2': [
      'Plugin-Einstellungen: neuer Knopf „Speichern“ übernimmt alle Felder auf einmal – Änderungen gehen nicht mehr verloren, wenn man direkt ins nächste Feld klickt.',
    ],
    '1.11.1': [
      'Playlist-Import: CSV-Dateien mit Spalte „Song“ statt „Track Name“ und Längen wie 3:45 werden jetzt erkannt (z. B. Exporte von Playlist-Analyse-Seiten).',
    ],
    '1.11.0': [
      'Neue Songtext-Effekte: Neon (flackerndes Leuchten), Welle (Wörter wippen im Takt), Schreibmaschine (Buchstabe für Buchstabe) und Zoom.',
      'Neue Spektrum-Stile: Spiegel (wächst aus der Mitte nach oben und unten) und Partikel (leuchtende Punkte steigen mit der Musik auf).',
    ],
    '1.10.1': [
      'Updates auch im Hintergrund: CleanMusic sucht alle 2 Stunden, solange es läuft – mit Windows-Benachrichtigung.',
      'Neuer, deutlich hörbarer Update-Gong (nur stumm, wenn du CleanMusic stummgeschaltet hast).',
    ],
    '1.10.0': [
      'Songtext-Effekte: Pop (Zeile springt hoch), Karaoke (füllt sich im Takt) und Motion (große Zeile, Wörter poppen einzeln rein – wie in Lyric-Videos).',
      'Umschalten im Vollbild-Player („Effekt: …“) oder unter Einstellungen → Wiedergabe → Songtexte.',
    ],
    '1.9.1': [
      'Schärfere Cover: Apple Music und Deezer liefern jetzt die großen Bilder – vor allem im Vollbild-Player und beim Plattenspieler zu sehen.',
      'Visualizer: verbindet sich zuverlässiger mit dem Ton und reagiert lebendiger auf leise Songs.',
    ],
    '1.9.0': [
      'Plattenspieler: Das Cover dreht sich als Schallplatte, im Vollbild-Player setzt der Tonarm beim Abspielen auf und hebt bei Pause ab.',
      'Einschalten: Einstellungen → Aussehen → Plattenspieler, oder im Vollbild oben rechts das Platten-Symbol.',
      'Visualizer: Friert er ein (z. B. nach einem Wechsel des Ausgabegeräts), verbindet er sich nach wenigen Sekunden von selbst neu.',
    ],
    '1.8.0': [
      'Downloads-Liste (Seitenleiste): alles aus deinem Cutting-Ordner – abspielen, ins Schnittprogramm ziehen, Credit kopieren, im Ordner zeigen.',
      'Suchleiste dort: findet Downloads nach Wörtern in Titel, Künstler, Ordner, Lizenz und Credit. Wunschordner direkt dort wählbar.',
      'Ansicht Einfach/Erweitert (Einstellungen → Aussehen): Einfach blendet Profi-Funktionen aus.',
      'Songtexte: Schriftgröße, Ausrichtung, Zeitversatz, Mitscrollen, Abdunkeln und Großansicht – in den Einstellungen und direkt im Vollbild-Player. Der Bildlauf hält die aktuelle Zeile jetzt in der Mitte.',
    ],
    '1.7.0': [
      'Übergänge: Crossfade (2–12 s) oder lückenlos – Einstellungen → Wiedergabe.',
      'Dein Rückblick (Seitenleiste): Hörminuten, Top-Künstler, Top-Titel und wann du hörst – nur lokal gezählt.',
      'Cutter-Modus: Tempo-Filter (BPM wird gemessen) und Wellenform mit Start/Ende, Schleife und WAV-Export für freie Titel.',
    ],
    '1.6.0': [
      'Künstlerseiten: Klick auf einen Künstlernamen – Top-Titel, Alben & Singles und ähnliche Künstler.',
      'Songs teilen: im +-Menü „Link zum Teilen kopieren“. Wer den Link öffnet, landet direkt in CleanMusic – oder bei Deezer, Spotify bzw. YouTube.',
    ],
    '1.5.0': [
      'Hintergründe (Aurora, Verlauf, Farbwolken, Cover, Sternenhimmel) und sechs neue Themes – Einstellungen → Aussehen.',
      'Stream-sicher-Modus: zeigt, ob der Titel frei lizenziert ist; Songwünsche kommen dann nur aus freier Musik.',
      'Songtexte im Vollbild-Player (Knopf mit den drei Linien) – auch als OBS-Overlay-Stil.',
      'Cutter-Modus „Für dich“ und Lokale Musik nach Ordner und Stimmung.',
      'OBS-Overlay 1.1: sieben neue Stile und „Als Nächstes“ mit den Songwünschen.',
    ],
    '1.4.0': [
      'Songwünsche per Link: Spotify, Deezer, Apple Music und YouTube (mit Quellen-Plugin) – als Nächstes und in einer Playlist gespeichert (Streamer.bot-Plugin 1.2.0).',
      'KI-Filter: gekennzeichnete KI-Songs (z. B. „AI Cover“, „Suno“) lassen sich bei Songwünschen ablehnen und bekommen ein „KI?“.',
      'Cutter-Modus: YouTube-Tab über dein Quellen-Plugin – mit Hinweis „Content ID möglich“, ohne Download.',
      'Schnelleres Laden über das Quellen-Plugin: die nächsten Titel werden früher und gebündelt vorgeladen.',
    ],
    '1.3.0': [
      'Neue Game-Sounds-Kategorien von Freesound über Openverse – mit CC0-/CC-BY-Lizenzfilter.',
      'Freie Musik hat jetzt Chiptune/8-Bit, Videospiel und Boss-Kampf; Kevin MacLeod zusätzlich Gaming & Retro.',
      'Der Mini-Visualizer zeigt das Spektrum jetzt auch mit aktiver optionaler Audio-Kette.',
    ],
    '1.2.0': [
      'YouTube-Music-Playlists lassen sich jetzt per Link mit einem aktiven Quellen-Plugin übertragen.',
      'Spotify-Links und CSV-/JSON-Dateien funktionieren weiterhin wie bisher.',
    ],
    '1.1.0': [
      'Spotify-Playlists per öffentlichem Link oder CSV-/JSON-Datei übertragen.',
      'Titel werden mit Deezer-Vorschauen abgeglichen; nicht gefundene Titel kannst du kopieren.',
    ],
    '1.0.2': [
      'Installierte Version: Updates brechen nicht mehr ab, wenn du direkt nach dem Start auf „Updaten“ klickst.',
      'Klappt ein Update-Download nicht, gibt es jetzt „Nochmal versuchen“.',
    ],
    '1.0.1': [
      'Songwünsche für Plugins: Mit dem Streamer.bot-Plugin (ab 1.1.0) wünscht sich dein Twitch-Chat per !sr Titel – optional, mit Limits.',
      'Wünsche stehen in der Warteschlange unter „Songwünsche aus dem Chat“ mit Namen.',
    ],
    '1.0.0': [
      'CleanMusic 1.0 – jetzt auch als Installer (Startmenü, Deinstallation, Updates mit einem Klick).',
      'Tastenkürzel-Übersicht: einfach ? drücken (oder Einstellungen → System → „Tastenkürzel“).',
      'Seit 0.10–0.12: Warteschlange + Autoplay, Epidemic Sound und Artlist, Erste-Schritte-Assistent.',
    ],
    '0.12.0': [
      'Erste-Schritte-Assistent – jederzeit unter Einstellungen → System → „Erste Schritte“.',
      'Seit 0.11: Epidemic Sound und Artlist im Cutter-Modus, Abo-Downloads im Cutting-Ordner.',
      'Seit 0.10: Warteschlange, „Als Nächstes“ und Autoplay nach Suchtreffern.',
    ],
  };

  // English release notes for the versions since the English interface became
  // part of the app (2.0.0). Older entries fall back to German – they describe
  // versions that only ever existed in German.
  const WHATS_NEW_EN = {
    '2.6.2': [
      'The “Fire & Ice” background now uses the supplied artwork: flames on the left, lightning on the right, the white collision in the middle – softly dimmed and slightly blurred so text and lists stay calm.',
      'Sidebar tidied up: matching icons for Home, Search, Radio and Settings, tighter spacing, and the create actions (folder, playlist, smart playlist, transfer) clearly set apart.',
    ],
    '2.6.1': [
      'New lyric style “Inferno”: a wall of flames with glowing embers on the left, lightning crackling through a storm on the right – the words fly in from both sides in between.',
      'Chunky letters with a thick black rim and a fire or ice gradient (from the cover), a keyword that lands with a shockwave, flames and lightning pulsing with the music.',
      'Theme background “Fire & Ice”: a real picture behind the whole app, drifting slowly under a dark veil. It has its own code – Settings → Appearance → Background.',
      'Four more picture backgrounds to pick freely: Neon city, Thunderstorm, Aurora and Sunset – shown as preview cards in Settings.',
    ],
    '2.6.0': [
      'The player now floats rounded above the window edge – and can be switched back to the classic bar under Settings → Appearance.',
      'Last session: on close CleanMusic remembers the queue and position; after start one click continues.',
      'Queue: now-playing card with progress, search, sorting, duplicate removal, locking, undo, sharing and saving as a playlist.',
      'Multi-select with an action bar, track info, Listen later, history grouped by day and playlist folders in the sidebar.',
      'Radio for tracks, artists and albums – plus the time-of-day greeting on the home page.',
      'Controls: Space everywhere, L for favourites, / for search; right-click the player and click the time.',
    ],
    '2.5.3': [
      'Command palette: Ctrl K opens search and actions in one place – areas, playback, sleep timer and settings. Arrow keys choose, Enter runs; with text it becomes a search.',
      'The top bar is a little taller so the clock and icons have room.',
    ],
    '2.5.2': [
      'Top bar in the Flow style: brand, pill navigation, search, queue, news, appearance, clock and avatar – like the interface prototype.',
      'Sidebar without blur: opening the menu keeps the drawer crisp and only dims the background slightly.',
    ],
    '2.5.1': [
      'Navigation of your choice: top or side – switchable in the new update box and under Settings → Appearance. On top the main areas sit in the title bar and the rest in the menu; on the side the familiar bar stays.',
      'Support: the update box and the settings lead straight to Ko-fi. Voluntary – extras stay free.',
      'The update box appears once after an update and can be opened again from the settings.',
    ],
    '2.5.0': [
      'English complete (beta): cutter mode, studio, plugins, friends/groups/rooms, recap, first steps, “New in this version”, keyboard shortcuts, support, update, Discord and system panels are translated now – including relative times (“5 min ago”), date formats, cutter category names and the recap images.',
      'The small texts follow the language too: player status and error messages, service banners, random names, report reasons and every toast (sleep timer, backup, Start menu, plugins, friends).',
      'And outside the window: system dialogs (file and folder pickers, plugin overwrite), tray menu, taskbar buttons, the Windows update notification, the mini player and the phone remote follow the language.',
      'Continue listening: long local tracks (10 minutes and up) pick up where you stopped – the home page shows them with progress and time left. Normal songs still start from the beginning.',
      'Sleep timer: the music fades out gently for 12 seconds before it stops, and the timer menu offers “5 more minutes”. Play or a new track cancels the fade.',
    ],
    '2.4.0': [
      'English interface (beta): under Settings → System → Language you can switch the app to English – after a restart. Sidebar, player, home, search, library, settings, lyric tools, effect menu and “Why is this playing?” are translated; cutter, plugins, social and some system dialogs stay German for now.',
      'Stable spectrum: with the audio chain (EQ, bass/treble, levelling, boost) the visualizer now reconnects by itself after a device change or a redirect. OBS overlays also get fresh values in the background, and a stuck drawing loop starts again when you return.',
      'Lyrics: when LRCLIB has nothing, CleanMusic asks the free fallback lyrics.ovh and shows plain text without timings – with the source named.',
    ],
    '2.3.2': [
      'Sort and search playlists: “Recently added”, “Oldest first”, title or artist A–Z and a search field. This is only a view – your own order stays saved, playback follows the view.',
      '“Cinema” lyric style: the red heart behind love lines is now off by default and can be switched on in the lyric settings or in fullscreen (“♥ Heart”).',
    ],
    '2.3.1': [
      'Four new motion lyrics: “Chat” (the lyrics as a message thread with bubbles and typing dots, each line answers from the other side), “Aurora” (soft colour veils from the cover, words emerge from blur), “Stage” (light beams sweep over a crowd to the beat) and “Grid” (Swiss poster typography with grid, line number and red shape).',
      'Like the other motion styles, the four new ones are supporter extras (♥) and appear with a preview image in the effect menu.',
      'The effect menu is sorted by categories – type & poster, playful, neon & night, scenes & light and simple. A chip at the top shows only that group; the dot marks where your current effect lives.',
      'Tap lyrics: in the fullscreen player the song jumps to the line you click – like Spotify. The time offset is taken into account.',
      'Fixed: some tracks played silently or with a frozen spectrum with the audio chain on (EQ, bass/treble, levelling, boost) when the server redirected them to another server. CleanMusic now loads the target directly.',
      'Fixed: the backgrounds under Settings → Appearance (Aurora, gradient, ocean, synthwave grid, particle nebula, rain on glass, own video) were covered – now they are visible again.',
    ],
    '2.3.0': [
      'Three styles that read the lyrics: “Cards” lays out tarot/playing cards with a heart for love, a coin for money or a moon for the night; “Revolt” turns fire, fight and love lines into a red poster with a star; “Storyboard” draws a flat scene from the line (city and car for “Drive”, moon for “Night”, heart for “Love”).',
      'Four more motion styles: “Diary” (lined paper, handwriting, a glued-in cover and a doodle), “Newspaper” (headline, columns, halftone photo), “Terminal” (CRT window with prompt and command) and “Tunnel” (neon rings into the depth). They also take their motif from the line.',
      'The effect button now opens a menu with preview images of all motion styles – one click applies a style instead of clicking through. The settings offer the same picture picker.',
      'All fifteen motion styles take colours from the cover when they fit the style and otherwise use a fixed palette. They fill the whole screen, work in portrait, respect “reduce motion” and the saver mode and can be scaled with A−/A+.',
      'Like poster, brush and cinema, the new styles count as supporter extras (♥): free during the trial, afterwards with the free code. A donation is still voluntary.',
      'On Windows, CleanMusic can now be pinned to Start and the taskbar reliably: Settings → System → “Create in Start menu” writes the shortcut (also for the portable EXE, which otherwise has no Start menu entry) and shows it in Explorer – right-click → “Pin to Start”.',
      'Listen together with Jam: in a room everyone can now put tracks into a shared queue, the host plays them in order. “Algorithm off” stops autoplay in the room, “Only previews in the room” makes everyone without a plugin hear the same, and the friend list refreshes every 10 seconds in the open tab.',
      'XENEON EDGE: the iCUE widget has six styles – automatic (cover colours), night, neon, glass, light and retro – selectable in iCUE under the widget properties. New widget file with the release on GitHub.',
    ],
    '2.2.0': [
      'Four new motion lyrics for the fullscreen player: “Glitch” (RGB offset, scanlines and timecode – calm instead of flickering), “Collage” (every letter its own paper scrap with tape), “Synthwave” (chrome type over a grid horizon and striped sun) and “Comic” (pop-art letters with speech bubble, star and halftone dots).',
      'All eight motion styles take colours from the cover when they fit the style and otherwise use a fixed palette. They fill the whole screen, work in portrait, respect “reduce motion” and the saver mode and can be scaled with A−/A+.',
      'Like poster, brush and cinema, the four new styles count as supporter extras (♥): free during the trial, afterwards with the free code. A donation is still voluntary.',
      'New as an optional plugin: CleanMusic on the CORSAIR XENEON EDGE (unofficial). The iCUE widget shows cover, title, lyrics and large touch buttons; pairing works with a 4-digit code under Settings → Plugins. Widget and plugin file ship with the release on GitHub.',
    ],
    '2.1.1': [
      'Friends who are listening now appear as big cards with a cover – with “Listen along” and the emoji reactions right on the card, plus small live effects (none with “reduce motion” and in saver mode).',
      'Motion lyrics across the whole screen: with “Lyric video” and the new styles the lyrics fill the entire screen in the fullscreen player – controls, title and “Up next” fade out and return on mouse movement, a tap or a key.',
      'Three new lyric styles: “Poster” (pastel giant type with shapes, colours change per word group), “Brush” (painted letters on a strong background) and “Cinema” (dark glow, words glide in with motion blur, a real spectrum at the bottom). Colours come from the cover where possible; A−/A+ changes the size.',
    ],
    '2.1.0': [
      'Friend requests: whoever redeems your friend code now sends you a request – you are friends only when you press “Accept”. Declining is silent, open requests expire after 7 days.',
      'Online status (voluntary): with “Show me as online” your friends see when CleanMusic is active on your device. Off by default – the server only stores a timestamp rounded to the minute.',
      'A short “ … is now online” message when a friend comes online – at most once per friend in 30 minutes and never for everyone at once on start. Can be switched off in the friends view settings.',
      'New friends view: requests at the top with a counter, “Online · listening now”, all friends with online first and a “⋯” menu per friend (remove, block, report). Open requests are also counted by “Friends” in the sidebar.',
      'Listen together: start a room under “Friends” and send the code to up to 19 people. What you play runs for everyone – including track changes, pause and seeking.',
      'Every device looks the songs up itself and plays them: full tracks follow to the second, 30-second previews roughly. Only which song plays where goes through the server – never audio, local files or radio.',
      'In a room there are only emoji reactions, no chat. If you pause or seek yourself, you keep listening on your own – “Sync again” brings you back. If the host leaves, the oldest member takes over.',
      'Tracks that hang or fail to load are skipped – after three failures in a row CleanMusic stops and asks you to check the plugin and the internet.',
    ],
    '2.0.1': [
      'Fixed: CleanMusic 2.0.0 stayed empty for many existing profiles – home, search and player did not respond. Your data was never affected, it is all back.',
      'Fixed: the visualizer could freeze in a very narrow window.',
    ],
    '2.0.0': [
      'Friends: you now see what your friends are listening to and react with an emoji. Contact only by friend code – no chat, no searching for people.',
      'Groups: a shared week card (who listens the most?) and a shared group playlist – join only with a group code.',
      'No account with email or password at all: your device creates a key, the private part stays encrypted on this PC. More under “Privacy for social” – can be switched off.',
      'Studio in the cutter mode: the cutting project is now a timeline with several clips – start/end, fades, normalising, loop and transitions per clip, preview and export as WAV with a credit .txt. The originals stay untouched.',
      'Recipes with a licence filter: smart playlists now also filter by licence (CC0/public domain, CC BY, NCS, others).',
      'New “Lyric video” effect: kinetic typography in TikTok/Shorts style – stacked words in condensed capitals, a keyword in the cover colour, light/dark changes on the beat.',
      'Try the supporter extras: new installations have all extras marked with ♥ free for 7 days. Anyone who had not unlocked in 1.27.0 gets the 7 days from now.',
      'After the trial, theme, background, lyric effect and visualizer style jump back to the default. The unlock code is free on Ko-fi and in Discord – a donation is voluntary and buys nothing exclusive.',
      'New in the sidebar: “Support” with ♥ – leads to Ko-fi or to the unlock dialog.',
    ],
  };

  const ONBOARDING_STEPS = 5;
  let onboardingStep = 0;
  const onboardingMusic = window.CMOnboardingMusic || null;
  const ONBOARDING_MUSIC_KEY = STORAGE.onboardingMusic;
  let onboardingMusicOn = readJSON(ONBOARDING_MUSIC_KEY, true) !== false;

  function onboardingMusicPlaying() {
    return Boolean(onboardingMusic && onboardingMusic.isPlaying());
  }

  function onboardingThemes() {
    const active = currentTheme();
    // Supporter themes are offered later in the settings, not in the first steps.
    return THEMES.filter((theme) => !extraLocked('theme', theme.id) && !extraInTrial('theme', theme.id)).map((theme) => {
      const c = theme.colors;
      const style = `--t-bg:${c.bg};--t-panel:${c.panel3};--t-text:${c.text};--t-accent:${c.accent};--t-accent-2:${c.accent2};--t-border:${c.border}`;
      return `
        <button class="theme-card ${active && active.id === theme.id ? 'active' : ''}" data-ob-theme="${esc(theme.id)}" style="${style}" title="${esc(theme.name)}">
          <span class="theme-preview" aria-hidden="true">
            <i class="tp-side"></i><i class="tp-line"></i><i class="tp-line short"></i><i class="tp-dot"></i><i class="tp-dot two"></i>
          </span>
          <strong>${esc(theme.name)}</strong>
        </button>`;
    }).join('');
  }

  function onboardingToggle(id, title, text, on) {
    return `
      <label class="toggle-row">
        <span><strong>${title}</strong><small>${text}</small></span>
        <input type="checkbox" data-ob-option="${id}" ${on ? 'checked' : ''} />
      </label>`;
  }

  function onboardingBody(step) {
    switch (step) {
      case 0:
        return `
          <div class="ob-hero">
            <img class="ob-logo" src="assets/logo.svg" alt="" />
            <div>
              <h2>${t('ob.welcomeTitle')}</h2>
              <p>${t('ob.welcomeText')}</p>
            </div>
          </div>
          <div class="theme-grid ob-themes">${onboardingThemes()}</div>
          <p class="ob-credit">${t('ob.musicCredit')}</p>`;
      case 1: {
        const count = state.library.entries.length;
        return `
          <h2>${t('ob.localTitle')}</h2>
          <p>${t('ob.localText')}</p>
          <div class="ob-folder">
            <button class="btn primary" data-ob-action="folder">${ICONS.folder} ${t('ob.addFolder')}</button>
            <span class="muted small" id="ob-folder-count">${count ? t('ob.libraryCount', { count }) : t('ob.localOptional')}</span>
          </div>`;
      }
      case 2:
        return `
          <h2>${t('ob.playTitle')}</h2>
          <div class="ob-tiles">
            <div class="ob-tile">${ICONS.search}<strong>${t('ob.tileSearchTitle')}</strong><span>${t('ob.tileSearchText')}</span></div>
            <div class="ob-tile">${ICONS.radio}<strong>${t('ob.tileRadioTitle')}</strong><span>${t('ob.tileRadioText')}</span></div>
            <div class="ob-tile">${ICONS.spark}<strong>${t('ob.tileServicesTitle')}</strong><span>${t('ob.tileServicesText')}</span></div>
            <div class="ob-tile">${ICONS.scissors}<strong>${t('ob.tileCutterTitle')}</strong><span>${t('ob.tileCutterText')}</span></div>
          </div>`;
      case 3:
        return `
          <h2>${t('ob.settingsTitle')}</h2>
          <p>${t('ob.settingsText')}</p>
          <div class="ob-options">
            ${onboardingToggle('autoplay', t('ob.optAutoplayTitle'), t('ob.optAutoplayText'), autoplayOn())}
            ${onboardingToggle('updates', t('ob.optUpdatesTitle'), t('ob.optUpdatesText'), updateInfo ? updateInfo.auto : true)}
            ${onboardingToggle('downloads', t('ob.optDownloadsTitle'), t('ob.optDownloadsText'), state.settings.downloads === 'cutting')}
            ${onboardingToggle('visualizer', t('ob.optVisualizerTitle'), t('ob.optVisualizerText'), state.settings.visualizer)}
            ${onboardingToggle('tray', t('ob.optTrayTitle'), t('ob.optTrayText'), Boolean(state.closeToTray))}
          </div>`;
      default:
        return `
          <h2>${t('ob.pluginsTitle')}</h2>
          <p>${t('ob.pluginsText')}</p>
          <ul class="ob-tips">
            <li>${t('ob.tip1')}</li>
            <li>${t('ob.tip2')}</li>
            <li>${t('ob.tip3')}</li>
          </ul>`;
    }
  }

  function renderOnboarding() {
    const root = $('#onboarding');
    if (!root) return;
    const step = onboardingStep;
    const last = step === ONBOARDING_STEPS - 1;
    root.innerHTML = `
      <div class="ob-card" role="dialog" aria-modal="true" aria-label="${esc(t('ob.aria'))}">
        <div class="ob-progress">${Array.from({ length: ONBOARDING_STEPS }, (_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
        <div class="ob-body">${onboardingBody(step)}</div>
        <div class="ob-actions">
          <button class="btn ghost small ob-music ${onboardingMusicPlaying() ? 'on' : ''}" data-ob-action="music" title="${esc(t('ob.musicToggle'))}">
            ${ICONS.note}<span>${onboardingMusicPlaying() ? t('ob.musicOn') : t('ob.musicOff')}</span>
          </button>
          <button class="btn ghost small" data-ob-action="skip">${last ? t('ob.skipLast') : t('ob.skip')}</button>
          <span class="ob-spacer"></span>
          ${step > 0 ? `<button class="btn ghost small" data-ob-action="back">${t('ob.back')}</button>` : ''}
          <button class="btn primary small" data-ob-action="next">${last ? t('ob.start') : t('ob.next')}</button>
        </div>
      </div>`;
  }

  function openOnboarding() {
    const root = $('#onboarding');
    if (!root) return;
    onboardingStep = 0;
    root.hidden = false;
    renderOnboarding();
    if (onboardingMusic && onboardingMusicOn && !(state.info && state.info.smoke)) {
      onboardingMusic.start();
    }
  }

  function closeOnboarding(target) {
    const root = $('#onboarding');
    if (!root || root.hidden) return;
    if (onboardingMusic) onboardingMusic.stop();
    root.hidden = true;
    root.innerHTML = '';
    state.settings.onboarded = true;
    saveSettings();
    markVersionSeen();
    if (target === 'settings') showView('settings');
  }

  function applyOnboardingOption(id, on) {
    switch (id) {
      case 'autoplay':
        state.settings.autoplay = on;
        saveSettings();
        renderQueuePanel();
        break;
      case 'updates':
        if (bridge.updateSet) bridge.updateSet({ auto: on }).then(onUpdateState).catch(() => {});
        break;
      case 'downloads':
        state.settings.downloads = on ? 'cutting' : 'off';
        saveSettings();
        refreshDownloadButtons();
        break;
      case 'visualizer':
        setVisualizerEnabled(on);
        break;
      case 'tray':
        if (bridge.traySet) {
          bridge
            .traySet({ closeToTray: on })
            .then((result) => {
              state.closeToTray = Boolean(result && result.closeToTray);
            })
            .catch(() => {});
        }
        break;
      default:
    }
    renderSettings();
  }

  async function onOnboardingClick(event) {
    const theme = event.target.closest('[data-ob-theme]');
    if (theme) {
      state.settings.theme = theme.dataset.obTheme;
      saveSettings();
      applyTheme();
      renderOnboarding();
      return;
    }
    const action = event.target.closest('[data-ob-action]');
    if (!action) return;
    switch (action.dataset.obAction) {
      case 'music':
        if (onboardingMusic) {
          onboardingMusic.toggle();
          onboardingMusicOn = Boolean(onboardingMusic.state().wanted);
          writeJSON(ONBOARDING_MUSIC_KEY, onboardingMusicOn);
        }
        return;
      case 'folder':
        await addFolder();
        renderOnboarding();
        return;
      case 'back':
        onboardingStep = Math.max(0, onboardingStep - 1);
        renderOnboarding();
        return;
      case 'next':
        if (onboardingStep >= ONBOARDING_STEPS - 1) {
          closeOnboarding();
          return;
        }
        onboardingStep += 1;
        renderOnboarding();
        return;
      case 'skip':
        closeOnboarding(onboardingStep >= ONBOARDING_STEPS - 1 ? 'settings' : null);
        return;
      default:
    }
  }

  function currentVersion() {
    return (state.info && state.info.version) || '';
  }

  function markVersionSeen() {
    const version = currentVersion();
    if (version) writeJSON(STORAGE.seenVersion, version);
  }

  function versionParts(value) {
    return String(value || '')
      .split('.')
      .map((part) => parseInt(part, 10) || 0);
  }

  function versionCompare(left, right) {
    const a = versionParts(left);
    const b = versionParts(right);
    for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
      const diff = (a[index] || 0) - (b[index] || 0);
      if (diff) return diff;
    }
    return 0;
  }

  function whatsNewVersions(current, previous = '') {
    const target = current || currentVersion();
    if (!target) return [];
    if (!previous) return WHATS_NEW[target] ? [target] : [];
    if (versionCompare(previous, target) >= 0) return [];
    return Object.keys(WHATS_NEW).filter(
      (version) =>
        versionCompare(version, previous) > 0 && versionCompare(version, target) <= 0
    );
  }

  function showWhatsNew(version, previous = '') {
    const target = version || currentVersion();
    const versions = whatsNewVersions(target, previous);
    const card = $('#whatsnew-card');
    if (!versions.length || !card) return false;
    const since = previous && versionCompare(previous, target) < 0 ? previous : '';
    const notesFor = (entry) =>
      CMI18n.lang() === 'en' && WHATS_NEW_EN[entry] ? WHATS_NEW_EN[entry] : WHATS_NEW[entry] || [];
    const groups = versions
      .map(
        (entry) => `
          <div class="whatsnew-group">
            ${since ? `<div class="whatsnew-version">${t('wn.version', { version: esc(entry) })}</div>` : ''}
            <ul class="whatsnew-list">${notesFor(entry)
              .map((line) => `<li>${esc(line)}</li>`)
              .join('')}</ul>
          </div>`
      )
      .join('');
    card.innerHTML = `
      <span class="update-icon">${ICONS.spark}</span>
      <div class="update-text">
        <strong>${since ? t('wn.since', { version: esc(since) }) : t('wn.title', { version: esc(target) })}</strong>
        ${groups}
        <p class="whatsnew-kofi">${ICONS.heart} ${t('wn.kofi')}</p>
      </div>
      <div class="update-actions">
        <button class="btn primary small" data-whatsnew="ok">${t('wn.ok')}</button>
        <button class="btn ghost small" data-whatsnew="tour">${t('wn.tour')}</button>
      </div>`;
    card.hidden = false;
    return true;
  }

  // Called once the app version is known (getInfo).
  function startupGuide() {
    if (state.info && state.info.smoke) return;
    if (FIRST_RUN && !state.settings.onboarded) {
      openOnboarding();
      return;
    }
    const version = currentVersion();
    const seen = readJSON(STORAGE.seenVersion, '');
    if (version && seen !== version) {
      if (versionCompare(version, '2.5.1') >= 0) showUpdateNotice(version, seen);
      else showWhatsNew(version, seen);
      markVersionSeen();
    }
  }

  function wireOnboarding() {
    if (onboardingMusic) {
      onboardingMusic.setListener((playing) => {
        const button = document.querySelector('#onboarding [data-ob-action="music"]');
        if (!button) return;
        button.classList.toggle('on', playing);
        const label = button.querySelector('span');
        if (label) label.textContent = playing ? t('ob.musicOn') : t('ob.musicOff');
      });
    }
    $('#onboarding').addEventListener('click', onOnboardingClick);
    $('#onboarding').addEventListener('change', (event) => {
      const option = event.target.closest('[data-ob-option]');
      if (option) applyOnboardingOption(option.dataset.obOption, option.checked);
    });
    $('#whatsnew-card').addEventListener('click', (event) => {
      const button = event.target.closest('[data-whatsnew]');
      if (!button) return;
      if (button.dataset.whatsnew === 'kofi') {
        bridge.openExternal(SUPPORT_URL);
        return;
      }
      $('#whatsnew-card').hidden = true;
      if (button.dataset.whatsnew === 'tour') openOnboarding();
      else setTimeout(supportTick, 1500);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !$('#onboarding').hidden) closeOnboarding();
    });
  }

  /* ---------------------------------------------------------------- *
   * 1.5: backgrounds, stream-safe mode, lyrics, Cutter "Für dich",
   * local moods/folders
   * ---------------------------------------------------------------- */

  const BACKGROUNDS = [
    // 2.7: real picture backgrounds ("Theme-Hintergründe"). The picture lives
    // in renderer/assets/backgrounds/; `theme` is the file name.
    { id: 'fv', label: 'Feuer & Eis', labelEn: 'Fire & Ice', theme: 'fv-fire-ice.svg' },
    { id: 'neon', label: 'Neon-Stadt', labelEn: 'Neon city', theme: 'neon-city.svg' },
    { id: 'storm', label: 'Gewitter', labelEn: 'Thunderstorm', theme: 'thunderstorm.svg' },
    { id: 'polar', label: 'Polarlicht', labelEn: 'Aurora', theme: 'polar-light.svg' },
    { id: 'sunset', label: 'Abendrot', labelEn: 'Sunset', theme: 'sunset-dunes.svg' },
    { id: 'none', label: 'Keiner', labelEn: 'None' },
    { id: 'aurora', label: 'Aurora', labelEn: 'Aurora' },
    { id: 'gradient', label: 'Verlauf', labelEn: 'Gradient' },
    { id: 'mesh', label: 'Farbwolken', labelEn: 'Color clouds' },
    { id: 'cover', label: 'Cover', labelEn: 'Cover' },
    { id: 'stars', label: 'Sternenhimmel', labelEn: 'Starry sky' },
    { id: 'lava', label: 'Lava-Lampe', labelEn: 'Lava lamp', live: true },
    { id: 'waves', label: 'Wellen', labelEn: 'Waves', live: true },
    { id: 'synthwave', label: 'Synthwave-Gitter', labelEn: 'Synthwave grid', live: true },
    { id: 'nebula', label: 'Partikel-Nebel', labelEn: 'Particle nebula', live: true },
    { id: 'rain', label: 'Regen auf Glas', labelEn: 'Rain on glass', live: true },
    { id: 'custom', label: 'Eigenes Video …', labelEn: 'Custom video …', live: true, custom: true },
  ];

  function backgroundLabel(bg) {
    return CMI18n.lang() === 'en' && bg.labelEn ? bg.labelEn : bg.label;
  }

  let bgCoverUrl = '';

  let customBg = { url: '', kind: '' };

  function syncLiveBackground() {
    const live = window.CMLiveBackground;
    if (!live || typeof live.configure !== 'function') return;
    const profile = performanceProfile();
    live.configure({
      id: state.settings.background || 'none',
      motion: state.settings.bgMotion !== false,
      pulse: Boolean(state.settings.bgPulse),
      batteryStop: state.settings.bgBatteryStop !== false,
      fsMode: state.fullscreen ? (state.settings.fsBackground || 'cover-moving') : 'cover-moving',
      fsLiveId: state.settings.background || 'none',
      mediaUrl: state.settings.background === 'custom' ? customBg.url : '',
      mediaKind: state.settings.background === 'custom' ? customBg.kind : '',
      maxFps: profile.fps,
      resolution: profile.liveResolution,
      detail: profile.detail,
      onError: (message) => {
        state.settings.background = 'none';
        saveSettings();
        applyBackground();
        renderSettings();
        toast(message || 'Hintergrundvideo konnte nicht geladen werden.');
      },
    });
  }

  function applyBackground() {
    const bg = BACKGROUNDS.find((entry) => entry.id === state.settings.background) || BACKGROUNDS.find((entry) => entry.id === 'none') || { id: 'none' };
    const id = bg && bg.id ? bg.id : 'none';
    const root = document.documentElement;
    if (id === 'none') delete root.dataset.bg;
    else root.dataset.bg = id;
    // 2.7: picture backgrounds are drawn by #app-bg via --bg-theme.
    const layer = $('#app-bg');
    if (layer) {
      if (bg && bg.theme) {
        // A picture plus optional fallback: the browser takes the first file
        // that loads, so a dropped-in photo wins over the drawn version.
        const urls = [bg.theme, bg.fallback].filter(Boolean).map((file) => `url("assets/backgrounds/${file}")`);
        layer.style.setProperty('--bg-theme', urls.join(', '));
        root.dataset.bgTheme = id;
      } else {
        layer.style.removeProperty('--bg-theme');
        delete root.dataset.bgTheme;
      }
    }
    root.classList.toggle('bg-still', state.settings.bgMotion === false);
    bgCoverUrl = '';
    updateBackgroundCover();
    syncLiveBackground();
  }

  function updateBackgroundCover() {
    if (state.settings.background !== 'cover') return;
    const item = currentItem();
    const art = item && item.artwork ? String(item.artwork) : '';
    const url = /^(https:|data:image\/|blob:)/i.test(art) ? art : '';
    if (url === bgCoverUrl) return;
    bgCoverUrl = url;
    const layer = $('#app-bg');
    if (layer) layer.style.setProperty('--bg-cover', url ? `url("${url.replace(/"/g, '%22')}")` : 'none');
  }

  function setBackground(id) {
    if (id === 'custom') { chooseCustomBackground(); return; }
    state.settings.background = id;
    saveSettings();
    applyBackground();
    renderSettings();
  }

  function backgroundPanelHtml() {
    const active = state.settings.background || 'none';
    const themes = BACKGROUNDS.filter((bg) => bg.theme);
    const flats = BACKGROUNDS.filter((bg) => !bg.theme);
    const themeCard = (bg) => {
      const locked = lockedTitle('background', bg.id);
      return `<button class="bg-card ${bg.id === active ? 'active' : ''}${lockedClass('background', bg.id)}" data-bg-id="${bg.id}"${locked ? ` title="${esc(locked)}"` : ''}>
          <span class="bg-card-img"><img src="assets/backgrounds/${esc(bg.fallback || bg.theme)}" alt="" loading="lazy" /></span>
          <span class="bg-card-name">${esc(backgroundLabel(bg))}</span>
        </button>`;
    };
    return `
        <div class="bg-picker">
          <strong>${t('settings.look.background')}</strong>
          <div class="bg-gallery">${themes.map(themeCard).join('')}</div>
          <div class="radio-tags">${flats.map((bg) => {
            const locked = lockedTitle('background', bg.id);
            return `<button class="radio-tag ${bg.id === active ? 'active' : ''}${lockedClass('background', bg.id)}" data-bg-id="${bg.id}"${locked ? ` title="${esc(locked)}"` : ''}>${esc(backgroundLabel(bg))}</button>`;
          }).join('')}</div>
        </div>
        <label class="toggle-row advanced-only" style="margin-top:10px">
          <span>
            <strong>${t('settings.look.bgMotion')}</strong>
            <small>${t('settings.look.bgMotionHelp')}</small>
          </span>
          <input type="checkbox" id="opt-bg-motion" ${state.settings.bgMotion !== false ? 'checked' : ''} />
        </label>
        <label class="toggle-row advanced-only" style="margin-top:10px">
          <span><strong>${t('settings.look.bgPulse')}</strong><small>${t('settings.look.bgPulseHelp')}</small></span>
          <input type="checkbox" id="opt-bg-pulse" ${state.settings.bgPulse ? 'checked' : ''} />
        </label>
        <label class="toggle-row advanced-only" style="margin-top:10px">
          <span><strong>${t('settings.look.bgBattery')}</strong><small>${t('settings.look.bgBatteryHelp')}</small></span>
          <input type="checkbox" id="opt-bg-battery" ${state.settings.bgBatteryStop !== false ? 'checked' : ''} />
        </label>
        <label class="toggle-row advanced-only" style="margin-top:10px"><span><strong>${t('settings.look.fsBackground')}</strong><small>${t('settings.look.fsBackgroundHelp')}</small></span>
          <select id="opt-fs-background" class="select-input">
            <option value="cover-static" ${state.settings.fsBackground === 'cover-static' ? 'selected' : ''}>${t('settings.look.fsCoverStatic')}</option>
            <option value="cover-moving" ${(!state.settings.fsBackground || state.settings.fsBackground === 'cover-moving') ? 'selected' : ''}>${t('settings.look.fsCoverMoving')}</option>
            <option value="live" ${state.settings.fsBackground === 'live' ? 'selected' : ''}>${t('settings.look.fsLive')}</option>
            <option value="off" ${state.settings.fsBackground === 'off' ? 'selected' : ''}>${t('settings.look.fsOff')}</option>
          </select>
        </label>`;
  }

  /* --- Stream-safe mode ------------------------------------------------ */

  function streamSafeOn() {
    return Boolean(state.settings.streamSafe);
  }

  // Free licence known: NCS, CC0, CC BY, Public Domain, CC BY confirmed by the source plugin.
  function streamSafe(entry) {
    if (!entry) return false;
    const key = licenseKey(entry.license);
    return key === 'free' || key === 'by' || key === 'ncs' || entry.ytLicense === 'cc-by';
  }

  function updateStreamBadge() {
    const badge = $('#stream-badge');
    if (!badge) return;
    const item = currentItem();
    const on = streamSafeOn() && Boolean(item);
    badge.hidden = !on;
    if (!on) return;
    const safe = streamSafe(item);
    badge.dataset.safe = safe ? 'yes' : 'no';
    badge.textContent = safe ? t('streamSafe.safeBadge') : t('streamSafe.unsafeBadge');
    badge.title = safe ? t('streamSafe.safeTitle') : t('streamSafe.unsafeTitle');
  }

  function setStreamSafe(on) {
    state.settings.streamSafe = Boolean(on);
    saveSettings();
    updateStreamBadge();
    renderSettings();
    toast(on ? t('tst.streamSafeOn') : t('tst.streamSafeOff'));
  }

  // Song requests while streaming: only free music (CC on the source plugin, Openverse).
  async function findSafeRequestTrack(query) {
    const pool = [];
    const plugin = searchPlugin();
    if (plugin) {
      try {
        const found = await bridge.pluginSearch(plugin.id, query, { creativeCommons: true, limit: 15 });
        (Array.isArray(found.results) ? found.results : [])
          .filter((item) => item.license === 'cc-by')
          .forEach((item) => pool.push(youtubeCutterEntry(plugin, item)));
      } catch {
        /* next source */
      }
    }
    if (bridge.creatorOpenverse) {
      try {
        const found = await bridge.creatorOpenverse({ kind: 'music', query, page: 1 });
        (Array.isArray(found.items) ? found.items : []).forEach((item) => pool.push(openverseEntry(item)));
      } catch {
        /* nothing */
      }
    }
    const wanted = requestWords(query);
    const fitting = pool.filter((entry) => {
      if (!streamSafe(entry)) return false;
      const words = new Set([...requestWords(entry.artist), ...requestWords(entry.title)]);
      return wanted.some((word) => words.has(word));
    });
    return bestRequestHit(fitting, query);
  }

  /* --- Lyrics (LRCLIB) ------------------------------------------------- */

  // shownSynced: which view renderLyrics drew last (running list or static preview text).
  const lyricsState = {
    key: '',
    lines: [],
    plain: '',
    source: '',
    loading: false,
    error: null,
    index: -1,
    shownSynced: null,
  };
  // Plugin-API v3, "stage": figures from a plugin (only in memory, never saved).
  let stageScene = null;

  function applyStageScene(scene) {
    stageScene = scene && Array.isArray(scene.characters) && scene.characters.length ? scene : null;
    if (window.CMLyricStage && window.CMLyricStage.setScene) window.CMLyricStage.setScene(stageScene);
  }
  let lyricsHold = false; // smoke test only: keep injected lines

  function lyricsOn() {
    return Boolean(state.settings.lyrics);
  }

  async function ensureLyrics(refresh = false) {
    if (lyricsHold) return;
    const item = currentItem();
    // Radio, local "no lyrics" or switched off: drop the previous title's
    // lyrics instead of leaving them (and the remote's lyric) on screen.
    if (!lyricsOn() || !item || item.kind === 'radio' || !bridge.lyricsGet) {
      if (lyricsState.key) {
        Object.assign(lyricsState, {
          key: '',
          lines: [],
          plain: '',
          source: '',
          loading: false,
          error: null,
          index: -1,
        });
        renderLyrics();
      }
      return;
    }
    const key = matchKey(item);
    if (!key || (!refresh && key === lyricsState.key)) return;
    Object.assign(lyricsState, { key, lines: [], plain: '', source: '', loading: true, error: null, index: -1 });
    renderLyrics();
    let result;
    try {
      result = await bridge.lyricsGet({
        title: item.title || '',
        artist: item.artist || '',
        album: item.album || '',
        duration: Math.round(item.duration || (Number.isFinite(audio.duration) ? audio.duration : 0) || 0),
        refresh,
      });
    } catch (error) {
      result = { error: error.message };
    }
    if (lyricsState.key !== key) return;
    Object.assign(lyricsState, {
      lines: Array.isArray(result.lines) ? result.lines : [],
      plain: result.plain || '',
      source: result.source || '',
      loading: false,
      error: result.error || null,
      index: -1,
    });
    renderLyrics();
    pushPlayerState();
  }

  // A 30-second preview is a cut from the middle of the song – the line times do not fit.
  function lyricsSynced() {
    return state.nowMode !== 'preview';
  }

  function renderLyrics() {
    lyricsState.shownSynced = lyricsSynced();
    const host = $('#fs-lyrics');
    const button = $('#fs-lyrics-btn');
    if (button) button.classList.toggle('active', lyricsOn());
    const barButton = $('#btn-lyrics');
    if (barButton) barButton.classList.toggle('active', lyricsOn());
    if (!host) return;
    host.hidden = !lyricsOn();
    applyLyricsStyle(host);
    renderLyricsTools();
    if (host.hidden) return;
    if (lyricsState.loading) {
      host.innerHTML = `<p class="lyrics-note">${t('lyrics.searching')}</p>`;
      return;
    }
    if (lyricsState.lines.length && !lyricsSynced()) {
      host.innerHTML =
        `<p class="lyrics-note">${t('lyrics.previewNote')}</p>` +
        lyricsState.lines.map((line) => `<p class="static">${esc(line.text) || '♪'}</p>`).join('') +
        `<p class="lyrics-note">${t('lyrics.sourceLabel', { source: 'LRCLIB' })}</p>`;
      return;
    }
    if (lyricsState.lines.length && BIG_EFFECTS.includes(lyricsEffect())) {
      host.innerHTML = `<div class="ly-kinetic"></div><p class="lyrics-note">${t('lyrics.sourceLabel', {
        source: 'LRCLIB',
      })}</p>`;
      lyricsState.index = -2;
      updateLyricLine(true);
      return;
    }
    if (lyricsState.lines.length) {
      host.innerHTML =
        lyricsState.lines.map((line, index) => `<p data-ly="${index}">${esc(line.text) || '♪'}</p>`).join('') +
        `<p class="lyrics-note">${t('lyrics.tapHint', { source: 'LRCLIB' })}</p>`;
      lyricsState.index = -1;
      updateLyricLine(true);
      return;
    }
    if (lyricsState.plain) {
      host.innerHTML =
        lyricsState.plain
          .split('\n')
          .map((line) => `<p>${esc(line) || '&nbsp;'}</p>`)
          .join('') +
        `<p class="lyrics-note">${t('lyrics.sourceNote', {
          source: lyricsState.source === 'ovh' ? 'lyrics.ovh' : 'LRCLIB',
        })}</p>`;
      return;
    }
    host.innerHTML = `<p class="lyrics-note">${esc(lyricsState.error || t('lyrics.none'))}</p>`;
  }

  function lyricsOffset() {
    return Math.max(-10, Math.min(10, Number(state.settings.lyricsOffset) || 0));
  }

  function updateLyricLine(force = false) {
    if (!lyricsOn() || !lyricsState.lines.length) return;
    // The lyrics often arrive before the source is known (cache, slow resolve).
    // If the title then turns out to be a preview (or a full title after all),
    // redraw: otherwise a running list stands still without any hint.
    if (lyricsState.shownSynced !== lyricsSynced()) {
      renderLyrics();
      return;
    }
    if (!lyricsSynced()) return;
    const time = (audio.currentTime || 0) + lyricsOffset();
    let index = -1;
    for (let at = 0; at < lyricsState.lines.length; at += 1) {
      if (lyricsState.lines[at].time <= time + 0.2) index = at;
      else break;
    }
    if (index === lyricsState.index && !force) return;
    lyricsState.index = index;
    showLyricLine(index, force);
    pushPlayerState();
  }

  function showLyricLine(index, force) {
    const host = $('#fs-lyrics');
    if (host && !host.hidden && BIG_EFFECTS.includes(lyricsEffect()) && host.querySelector('.ly-kinetic')) {
      if (MOTION_EFFECTS.includes(lyricsEffect())) renderMotionLyric(host, index);
      else renderKinetic(host, index);
      return;
    }
    const current = host && host.querySelector(`[data-ly="${index}"]`);
    if (current) current.style.setProperty('--dur', `${lineDuration(index)}s`);
    if (host && !host.hidden && state.fullscreen) {
      host.querySelectorAll('p[data-ly]').forEach((line) => {
        const at = Number(line.dataset.ly);
        line.classList.toggle('on', at === index);
        line.classList.toggle('past', at < index);
      });
      const line = host.querySelector(`[data-ly="${index}"]`);
      if (line && state.settings.lyricsScroll !== false) {
        // Measured inside the box (not via offsetTop, which counts from the whole player).
        const box = host.getBoundingClientRect();
        const rect = line.getBoundingClientRect();
        const top = host.scrollTop + (rect.top - box.top) - host.clientHeight / 2 + rect.height / 2;
        host.scrollTo({ top: Math.max(0, top), behavior: force ? 'auto' : 'smooth' });
      }
    }
  }

  const LYRIC_SIZES = ['s', 'm', 'l', 'xl'];
  const LYRIC_EFFECTS = [
    ['none', 'Keiner'],
    ['pop', 'Pop'],
    ['karaoke', 'Karaoke'],
    ['kinetic', 'Motion'],
    ['neon', 'Neon'],
    ['wave', 'Welle'],
    ['typer', 'Schreibmaschine'],
    ['zoom', 'Zoom'],
    ['lyricvideo', 'Lyric Video'],
    ['poster', 'Poster'],
    ['brush', 'Pinsel'],
    ['cinema', 'Kino'],
    ['glitch', 'Störung'],
    ['collage', 'Collage'],
    ['synthwave', 'Synthwave'],
    ['comic', 'Comic'],
    ['cards', 'Karten'],
    ['revolt', 'Revolte'],
    ['story', 'Bilderbogen'],
    ['diary', 'Tagebuch'],
    ['news', 'Zeitung'],
    ['terminal', 'Terminal'],
    ['tunnel', 'Tunnel'],
    ['chat', 'Chat'],
    ['aurora', 'Aurora'],
    ['concert', 'Bühne'],
    ['swiss', 'Raster'],
    ['inferno', 'Inferno'],
  ];
  // Effects that show one big line instead of the scrolling list.
  const BIG_EFFECTS = ['kinetic', 'wave', 'typer', 'zoom', 'lyricvideo', 'poster', 'brush', 'cinema', 'glitch', 'collage', 'synthwave', 'comic', 'cards', 'revolt', 'story', 'diary', 'news', 'terminal', 'tunnel', 'chat', 'aurora', 'concert', 'swiss', 'inferno'];
  // Motion styles (lyric-stage.js): fill the whole fullscreen player.
  const MOTION_EFFECTS = ['lyricvideo', 'poster', 'brush', 'cinema', 'glitch', 'collage', 'synthwave', 'comic', 'cards', 'revolt', 'story', 'diary', 'news', 'terminal', 'tunnel', 'chat', 'aurora', 'concert', 'swiss', 'inferno'];

  function lyricsEffect() {
    return LYRIC_EFFECTS.some(([id]) => id === state.settings.lyricsEffect) ? state.settings.lyricsEffect : 'pop';
  }

  /* --- Effect picker with preview images --------------------------------- */

  let lyPickerOpen = false;
  let lyPickerCat = 'all';
  const LYRIC_THUMB_DIR = 'assets/lyric-styles/';

  // Effect names are German in LYRIC_EFFECTS; only the differing ones have an
  // English label here (the rest are the same word in both languages).
  const FX_LABELS_EN = {
    none: 'None',
    pop: 'Pop',
    karaoke: 'Karaoke',
    kinetic: 'Motion',
    neon: 'Neon',
    wave: 'Wave',
    typer: 'Typewriter',
    zoom: 'Zoom',
    lyricvideo: 'Lyric video',
    poster: 'Poster',
    brush: 'Brush',
    cinema: 'Cinema',
    glitch: 'Glitch',
    collage: 'Collage',
    synthwave: 'Synthwave',
    comic: 'Comic',
    cards: 'Cards',
    revolt: 'Revolt',
    story: 'Storyboard',
    diary: 'Diary',
    news: 'Newspaper',
    terminal: 'Terminal',
    tunnel: 'Tunnel',
    chat: 'Chat',
    aurora: 'Aurora',
    concert: 'Stage',
    swiss: 'Grid',
    inferno: 'Inferno',
  };

  function lyricEffectLabel(id) {
    const entry = LYRIC_EFFECTS.find(([effect]) => effect === id);
    if (CMI18n.lang() === 'en' && FX_LABELS_EN[id]) return FX_LABELS_EN[id];
    return entry ? entry[1] : id;
  }

  function lyricThumb(id) {
    return MOTION_EFFECTS.includes(id) ? `${LYRIC_THUMB_DIR}${id}.png` : '';
  }

  function lyricLockBadge(id) {
    // During the trial every motion style is open – no hearts in the gallery.
    if (extraLocked('lyricsEffect', id)) {
      return `<span class="ly-pick-lock" title="${t('lyrics.supporterExtra')}">♥</span>`;
    }
    return '';
  }

  // 2.3.1: motion styles grouped by look (CMLyricVideo.PICKER_GROUPS); the
  // chips narrow the menu to one group, "Alle" shows every group with a heading.
  function lyricPickerGroups() {
    const english = CMI18n.lang() === 'en';
    const groups = (window.CMLyricVideo.PICKER_GROUPS || [])
      .map((group) => ({
        id: group.id,
        label: english && group.labelEn ? group.labelEn : group.label,
        hint: english && group.hintEn ? group.hintEn : group.hint,
        styles: group.styles.filter((id) => MOTION_EFFECTS.includes(id)),
      }))
      .filter((group) => group.styles.length);
    const placed = new Set(groups.flatMap((group) => group.styles));
    const rest = MOTION_EFFECTS.filter((id) => !placed.has(id));
    if (rest.length) groups.push({ id: 'more', label: t('lyrics.pickerMore'), hint: '', styles: rest });
    return groups;
  }

  function lyricPickerHtml() {
    const current = lyricsEffect();
    const groups = lyricPickerGroups();
    const known = ['all', 'basic', ...groups.map((group) => group.id)];
    if (!known.includes(lyPickerCat)) lyPickerCat = 'all';
    const card = (id) => {
      const active = id === current;
      return `<button type="button" class="ly-pick${active ? ' is-active' : ''}" data-ly-pick="${id}" aria-pressed="${active}">
        <span class="ly-pick-art"><img src="${lyricThumb(id)}" alt="" loading="lazy" /></span>
        <span class="ly-pick-name">${esc(lyricEffectLabel(id))}</span>
        ${lyricLockBadge(id)}
      </button>`;
    };
    const shown = (id) => lyPickerCat === 'all' || lyPickerCat === id;
    const motion = groups
      .map(
        (group) => `<section class="ly-picker-group" data-ly-group="${group.id}"${shown(group.id) ? '' : ' hidden'}>
        <h3>${esc(group.label)}${group.hint ? `<small>${esc(group.hint)}</small>` : ''}</h3>
        <div class="ly-picker-grid">${group.styles.map(card).join('')}</div>
      </section>`
      )
      .join('');
    const basicCount = LYRIC_EFFECTS.filter(([id]) => !MOTION_EFFECTS.includes(id)).length;
    const tab = (id, label, count) => {
      const active = lyPickerCat === id;
      const mark =
        id !== 'all' &&
        (id === 'basic' ? !MOTION_EFFECTS.includes(current) : groups.some((group) => group.id === id && group.styles.includes(current)));
      return `<button type="button" class="ly-picker-tab${active ? ' is-active' : ''}${mark ? ' has-current' : ''}" data-ly-cat="${id}" aria-pressed="${active}">${esc(label)}<span>${count}</span></button>`;
    };
    const tabs =
      tab('all', t('lyrics.pickerAll'), MOTION_EFFECTS.length + basicCount) +
      groups.map((group) => tab(group.id, group.label, group.styles.length)).join('') +
      tab('basic', t('lyrics.pickerBasic'), basicCount);
    const basic = LYRIC_EFFECTS.filter(([id]) => !MOTION_EFFECTS.includes(id))
      .map(([id, label]) => {
        const active = id === current;
        return `<button type="button" class="ly-pick-text${active ? ' is-active' : ''}" data-ly-pick="${id}" aria-pressed="${active}">${esc(label)}${lyricLockBadge(id)}</button>`;
      })
      .join('');
    return `<div class="ly-picker-card" role="dialog" aria-modal="true" aria-labelledby="ly-picker-title">
      <header class="ly-picker-head">
        <div><strong id="ly-picker-title">${t('lyrics.pickerTitle')}</strong><small>${t('lyrics.pickerHint')}</small></div>
        <button type="button" class="ly-picker-close" data-ly-picker-close aria-label="${t('lyrics.pickerClose')}">×</button>
      </header>
      <div class="ly-picker-tabs" role="group" aria-label="${t('lyrics.pickerCategories')}">${tabs}</div>
      <div class="ly-picker-groups">${motion}</div>
      <div class="ly-picker-basic" data-ly-group="basic"${shown('basic') ? '' : ' hidden'}><span>${t(
        'lyrics.pickerBasic'
      )}</span><div>${basic}</div></div>
    </div>`;
  }

  function setLyricPickerCat(cat) {
    const picker = $('#ly-picker');
    if (!picker) return;
    lyPickerCat = cat;
    picker.querySelectorAll('[data-ly-cat]').forEach((button) => {
      const active = button.dataset.lyCat === cat;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    picker.querySelectorAll('[data-ly-group]').forEach((group) => {
      group.hidden = !(cat === 'all' || group.dataset.lyGroup === cat);
    });
    const card = picker.querySelector('.ly-picker-card');
    if (card) card.scrollTop = 0;
  }

  function openLyricPicker() {
    const picker = $('#ly-picker');
    if (!picker) return;
    lyPickerOpen = true;
    picker.innerHTML = lyricPickerHtml();
    picker.hidden = false;
    document.body.classList.add('ly-picker-open');
    const fullscreen = $('#fullscreen');
    if (fullscreen) {
      fullscreen.classList.add('picker-open');
      fsActivity();
    }
    const active = picker.querySelector('.ly-pick.is-active, .ly-pick-text.is-active');
    (active || picker.querySelector('.ly-picker-close')).focus({ preventScroll: true });
  }

  function closeLyricPicker() {
    const picker = $('#ly-picker');
    if (!picker || !lyPickerOpen) return;
    lyPickerOpen = false;
    picker.hidden = true;
    picker.innerHTML = '';
    document.body.classList.remove('ly-picker-open');
    const fullscreen = $('#fullscreen');
    if (fullscreen) fullscreen.classList.remove('picker-open');
    const back = document.querySelector('#fs-lyrics-tools [data-ly-tool="effect"], [data-ly-open-picker]');
    if (back) back.focus({ preventScroll: true });
  }

  async function chooseLyricEffect(id) {
    if (!LYRIC_EFFECTS.some(([effect]) => effect === id)) return;
    const ok = await guardExtra('lyricsEffect', id, t('lyrics.effectName', { name: lyricEffectLabel(id) }));
    if (!ok) return;
    setLyricsOption({ lyricsEffect: id });
    closeLyricPicker();
  }

  function wireLyricPicker() {
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-ly-open-picker]')) {
        event.preventDefault();
        openLyricPicker();
        return;
      }
      if (event.target.closest('[data-ly-picker-close]')) {
        event.preventDefault();
        closeLyricPicker();
        return;
      }
      const cat = event.target.closest('[data-ly-cat]');
      if (cat) {
        event.preventDefault();
        event.stopPropagation();
        setLyricPickerCat(cat.dataset.lyCat);
        return;
      }
      const pick = event.target.closest('[data-ly-pick]');
      if (pick) {
        event.preventDefault();
        event.stopPropagation();
        chooseLyricEffect(pick.dataset.lyPick);
        return;
      }
      if (lyPickerOpen && event.target.id === 'ly-picker') {
        event.preventDefault();
        closeLyricPicker();
      }
    });
    document.addEventListener(
      'keydown',
      (event) => {
        if (!lyPickerOpen) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeLyricPicker();
        }
      },
      true
    );
  }

  function lineDuration(index) {
    const line = lyricsState.lines[index];
    const next = lyricsState.lines[index + 1];
    const value = line && next ? next.time - line.time : 4;
    return Math.max(0.6, Math.min(10, value || 4));
  }

  // Motion: one big line, the words pop in one after another (lyric-video style).
  function renderKinetic(host, index) {
    const stage = host.querySelector('.ly-kinetic');
    if (!stage) return;
    const line = lyricsState.lines[index];
    const next = lyricsState.lines[index + 1];
    const effect = lyricsEffect();
    const text = String((line && line.text) || '♪');
    const typer = effect === 'typer';
    const units = typer ? Array.from(text) : text.split(/\s+/).filter(Boolean);
    const span = Math.min(lineDuration(index) * (typer ? 0.8 : 0.7), typer ? 3.5 : 2.6) * 1000;
    const step = units.length > 1 ? span / units.length : 0;
    stage.className = `ly-kinetic ly-k-${effect}`;
    stage.innerHTML = `
      <p class="ly-k-line">${units
        .map((unit, at) => {
          const delay = Math.round(at * step);
          const timing = effect === 'wave' ? `animation-delay:${delay}ms, ${delay + 550 + at * 90}ms` : `animation-delay:${delay}ms`;
          const cls = !typer && unit.replace(/[^\p{L}]/gu, '').length > 6 ? 'hl' : '';
          return `<span class="${cls}" style="${timing};--tilt:${(at % 2 ? 1 : -1) * (2 + (at % 3))}deg">${unit === ' ' ? '&nbsp;' : esc(unit)}</span>`;
        })
        .join(typer ? '' : ' ')}</p>
      <p class="ly-k-next">${esc((next && next.text) || '')}</p>`;
  }

  // Motion styles (Lyric Video, Poster, Pinsel, Kino): drawn by lyric-stage.js,
  // full screen via #fullscreen.lyrics-stage (lyric-stage.css).
  function renderMotionLyric(host, index) {
    const stage = host.querySelector('.ly-kinetic');
    if (!stage || !window.CMLyricStage) return;
    const item = currentItem();
    window.CMLyricStage.render(stage, {
      style: lyricsEffect(),
      lines: lyricsState.lines,
      index,
      time: () => (audio.currentTime || 0) + lyricsOffset(),
      colors: state.coverColors || null,
      artwork: item && item.artwork ? item.artwork : '',
      title: item ? item.title || '' : '',
      size: state.settings.lyricsSize,
      scene: stageScene,
      heart: state.settings.lyricsHeart === true,
    });
  }

  function lyricsStageOn() {
    return (
      lyricsOn() && lyricsSynced() && !lyricsState.loading && lyricsState.lines.length > 0 && MOTION_EFFECTS.includes(lyricsEffect())
    );
  }

  function applyLyricsStyle(host) {
    const size = LYRIC_SIZES.includes(state.settings.lyricsSize) ? state.settings.lyricsSize : 'm';
    host.dataset.size = size;
    host.dataset.align = state.settings.lyricsAlign === 'center' ? 'center' : 'left';
    host.dataset.effect = lyricsSynced() ? (BIG_EFFECTS.includes(lyricsEffect()) ? 'kinetic' : lyricsEffect()) : 'none';
    host.dataset.fx = lyricsSynced() ? lyricsEffect() : 'none';
    host.classList.toggle('dim-past', state.settings.lyricsDim !== false);
    const fullscreen = $('#fullscreen');
    if (fullscreen) {
      fullscreen.classList.toggle('lyrics-focus', lyricsOn() && Boolean(state.settings.lyricsFocus));
      fullscreen.classList.toggle('lyrics-stage', lyricsStageOn());
    }
  }

  function offsetLabel() {
    const value = lyricsOffset();
    const sep = CMI18n.locale() === 'en' ? '.' : ',';
    return value
      ? `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(1).replace('.', sep)} s`
      : '±0 s';
  }

  function renderLyricsTools() {
    const tools = $('#fs-lyrics-tools');
    if (!tools) return;
    tools.hidden = !lyricsOn();
    if (tools.hidden) return;
    tools.innerHTML = `
      <button data-ly-tool="smaller" title="${t('lyrics.smaller')}">A−</button>
      <button data-ly-tool="bigger" title="${t('lyrics.bigger')}">A+</button>
      <button data-ly-tool="align" title="${t('lyrics.align')}">${
        state.settings.lyricsAlign === 'center' ? t('lyrics.center') : t('lyrics.left')
      }</button>
      <button data-ly-tool="earlier" title="${t('lyrics.earlierTitle')}">${t('lyrics.earlier')}</button>
      <span class="ly-offset" title="${t('lyrics.offsetTitle')}">${offsetLabel()}</span>
      <button data-ly-tool="later" title="${t('lyrics.laterTitle')}">${t('lyrics.later')}</button>
      <button data-ly-tool="effect" title="${t('lyrics.effectTitle')}">${t('lyrics.effect', {
        name: lyricEffectLabel(lyricsEffect()),
      })}</button>
      <button data-ly-tool="focus" class="${state.settings.lyricsFocus ? 'on' : ''}" title="${t(
        'lyrics.focusTitle'
      )}">${t('lyrics.focus')}</button>
      ${
        lyricsEffect() === 'cinema'
          ? `<button data-ly-tool="heart" class="${state.settings.lyricsHeart === true ? 'on' : ''}" title="${t(
              'lyrics.heartTitle'
            )}">${t('lyrics.heart', { state: state.settings.lyricsHeart === true ? t('lyrics.on') : t('lyrics.off') })}</button>`
          : ''
      }
      <button data-ly-tool="refresh" title="${t('lyrics.refreshTitle')}">${t('lyrics.refresh')}</button>`;
  }

  function setLyricsOption(patch) {
    Object.assign(state.settings, patch);
    saveSettings();
    renderLyrics();
    if (state.view === 'settings') renderSettings();
  }

  function lyricsTool(tool) {
    const size = LYRIC_SIZES.indexOf(LYRIC_SIZES.includes(state.settings.lyricsSize) ? state.settings.lyricsSize : 'm');
    switch (tool) {
      case 'smaller':
        setLyricsOption({ lyricsSize: LYRIC_SIZES[Math.max(0, size - 1)] });
        return;
      case 'bigger':
        setLyricsOption({ lyricsSize: LYRIC_SIZES[Math.min(LYRIC_SIZES.length - 1, size + 1)] });
        return;
      case 'align':
        setLyricsOption({ lyricsAlign: state.settings.lyricsAlign === 'center' ? 'left' : 'center' });
        return;
      case 'earlier':
        setLyricsOption({ lyricsOffset: Math.round((lyricsOffset() + 0.5) * 10) / 10 });
        return;
      case 'later':
        setLyricsOption({ lyricsOffset: Math.round((lyricsOffset() - 0.5) * 10) / 10 });
        return;
      case 'focus':
        setLyricsOption({ lyricsFocus: !state.settings.lyricsFocus });
        return;
      case 'heart':
        setLyricsOption({ lyricsHeart: state.settings.lyricsHeart !== true });
        return;
      case 'effect':
        openLyricPicker();
        return;
      case 'refresh':
        ensureLyrics(true);
        return;
      default:
    }
  }

  function lyricsSettingsHtml() {
    const size = LYRIC_SIZES.includes(state.settings.lyricsSize) ? state.settings.lyricsSize : 'm';
    const sizes = [
      ['s', t('lyrics.settings.sizeSmall')],
      ['m', t('lyrics.settings.sizeNormal')],
      ['l', t('lyrics.settings.sizeLarge')],
      ['xl', t('lyrics.settings.sizeXl')],
    ];
    return `
          <div class="lyrics-settings ${lyricsOn() ? '' : 'is-off'}">
            <div class="setting-line">
              <strong>${t('lyrics.settings.size')}</strong>
              <div class="radio-tags">${sizes
                .map(([id, label]) => `<button class="radio-tag ${size === id ? 'active' : ''}" data-ly-size="${id}">${label}</button>`)
                .join('')}</div>
            </div>
            <div class="setting-line">
              <strong>${t('lyrics.settings.effect')}</strong>
              <button type="button" class="ly-effect-open${lockedClass('lyricsEffect', lyricsEffect())}" data-ly-open-picker>
                <span class="ly-effect-thumb">${lyricThumb(lyricsEffect()) ? `<img src="${lyricThumb(lyricsEffect())}" alt="" loading="lazy" />` : '<i></i>'}</span>
                <span class="ly-effect-text"><strong>${esc(lyricEffectLabel(lyricsEffect()))}</strong><small>${t(
                  'lyrics.pickerFromMenu'
                )}</small></span>
                <span class="ly-effect-change">${t('common.change')}</span>
              </button>
            </div>
            <div class="setting-line">
              <strong>${t('lyrics.settings.align')}</strong>
              <div class="radio-tags">
                <button class="radio-tag ${state.settings.lyricsAlign !== 'center' ? 'active' : ''}" data-ly-align="left">${t('lyrics.left')}</button>
                <button class="radio-tag ${state.settings.lyricsAlign === 'center' ? 'active' : ''}" data-ly-align="center">${t('lyrics.center')}</button>
              </div>
            </div>
            <label class="toggle-row">
              <span>
                <strong>${t('lyrics.settings.offset', { value: offsetLabel() })}</strong>
                <small>${t('lyrics.settings.offsetHelp')}</small>
              </span>
              <input type="range" id="opt-ly-offset" min="-5" max="5" step="0.1" value="${lyricsOffset()}" />
            </label>
            <label class="toggle-row">
              <span><strong>${t('lyrics.settings.scrollTitle')}</strong><small>${t('lyrics.settings.scrollHelp')}</small></span>
              <input type="checkbox" id="opt-ly-scroll" ${state.settings.lyricsScroll !== false ? 'checked' : ''} />
            </label>
            <label class="toggle-row">
              <span><strong>${t('lyrics.settings.dimTitle')}</strong><small>${t('lyrics.settings.dimHelp')}</small></span>
              <input type="checkbox" id="opt-ly-dim" ${state.settings.lyricsDim !== false ? 'checked' : ''} />
            </label>
            <label class="toggle-row">
              <span><strong>${t('lyrics.settings.focusTitle')}</strong><small>${t('lyrics.settings.focusHelp')}</small></span>
              <input type="checkbox" id="opt-ly-focus" ${state.settings.lyricsFocus ? 'checked' : ''} />
            </label>
            ${lyricsEffect() === 'cinema' ? `<label class="toggle-row">
              <span><strong>${t('lyrics.settings.heartTitle')}</strong><small>${t('lyrics.settings.heartHelp')}</small></span>
              <input type="checkbox" id="opt-ly-heart" ${state.settings.lyricsHeart === true ? 'checked' : ''} />
            </label>` : ''}
          </div>`;
  }

  function wireLyricsTools() {
    const fullscreen = $('#fullscreen');
    if (fullscreen) {
      fullscreen.addEventListener('click', (event) => {
        const tool = event.target.closest('[data-ly-tool]');
        if (!tool) return;
        event.stopPropagation();
        lyricsTool(tool.dataset.lyTool);
      });
    }
    // 2.3.1: tap a synced line → the song jumps there (like Spotify).
    const host = $('#fs-lyrics');
    if (host) host.addEventListener('click', (event) => {
      const line = event.target.closest('p[data-ly]');
      if (!line || !host.contains(line)) return;
      const selection = window.getSelection && window.getSelection();
      if (selection && String(selection).trim()) return; // selecting text, not seeking
      seekToLyric(Number(line.dataset.ly));
    });
  }

  function seekToLyric(index) {
    const line = lyricsState.lines[index];
    if (!line || !lyricsSynced() || !audio.src) return false;
    const item = currentItem();
    if (item && item.kind === 'radio') return false;
    const target = CMPlayback.lyricSeekTime(line.time, lyricsOffset(), audio.duration);
    if (target === null) return false;
    audio.currentTime = target;
    if (audio.paused) $('#btn-play').click();
    updateLyricLine(true);
    updateFsProgress();
    return true;
  }

  function currentLyric() {
    if (!lyricsOn() || !lyricsState.lines.length || lyricsState.index < 0 || !lyricsSynced()) return null;
    const line = lyricsState.lines[lyricsState.index];
    const next = lyricsState.lines[lyricsState.index + 1];
    return { line: line ? line.text : '', next: next ? next.text : '' };
  }

  function toggleLyrics(force) {
    state.settings.lyrics = typeof force === 'boolean' ? force : !lyricsOn();
    saveSettings();
    if (lyricsOn()) {
      lyricsState.key = '';
      ensureLyrics();
    }
    renderLyrics();
    pushPlayerState();
  }

  function upNextSnapshot() {
    const { items, index } = state.queue;
    return items.slice(index + 1, index + 11).map((entry) => ({
      title: entry.title || '',
      artist: entry.artist || '',
      by: entry.requestedBy || '',
    }));
  }

  /* --- Cutter: "Für dich" ---------------------------------------------- */

  function bumpCreatorUsage(key, amount = 1) {
    if (!key) return;
    const usage = readJSON(STORAGE.creatorUsage, {}) || {};
    usage[key] = (Number(usage[key]) || 0) + amount;
    const keys = Object.keys(usage);
    if (keys.length > 80) keys.sort((a, b) => usage[a] - usage[b]).slice(0, keys.length - 80).forEach((name) => delete usage[name]);
    writeJSON(STORAGE.creatorUsage, usage);
  }

  function isSfxTab(tab) {
    return Boolean(tab && (tab.kind === 'sfx' || tab.id === 'sfx' || tab.id === 'games'));
  }

  async function fetchCreatorCategory(tabId, catId) {
    const tab = CREATOR.tabs.find((item) => item.id === tabId);
    if (!tab || tab.kind === 'plugin' || tab.kind === 'foryou') return [];
    const cached = state.creator.lists[`${tabId}:${catId}`];
    if (cached && Array.isArray(cached.items) && cached.items.length) return shuffled(cached.items);
    if (tab.id === 'classics') {
      return shuffled(tab.tracks.filter((track) => catId === 'all' || track.category === catId).map(classicEntry));
    }
    const category = (tab.categories || []).find((item) => item.id === catId);
    if (!category) return [];
    if (tab.id === 'ncs') {
      const result = await bridge.creatorPlaylist(category.playlist);
      return shuffled((Array.isArray(result.tracks) ? result.tracks : []).map(ncsEntry));
    }
    if (!category.query) return [];
    const kind = isSfxTab(tab) ? 'sfx' : 'music';
    const cacheKey = `${kind}|${category.query.toLowerCase()}|1`;
    let result = cachedOpenverse(cacheKey);
    if (!result) {
      result = await bridge.creatorOpenverse({ kind, query: category.query, page: 1 });
      if (!result.error) storeOpenverse(cacheKey, { items: result.items, more: result.more });
    }
    return shuffled((Array.isArray(result.items) ? result.items : []).map(openverseEntry));
  }

  async function creatorForYou(filter) {
    const usage = readJSON(STORAGE.creatorUsage, {}) || {};
    let keys = Object.entries(usage)
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => key);
    const defaults = ['ncs:gaming', 'classics:lustig', 'free:upbeat', 'sfx:whoosh', 'classics:chill', 'free:cinematic'];
    keys = keys.concat(defaults.filter((key) => !keys.includes(key)));
    keys = keys
      .filter((key) => {
        const tab = CREATOR.tabs.find((item) => item.id === key.split(':')[0]);
        if (!tab || tab.kind === 'plugin' || tab.kind === 'foryou') return false;
        if (filter === 'music') return !isSfxTab(tab);
        if (filter === 'sfx') return isSfxTab(tab);
        return true;
      })
      .slice(0, 4);
    const credited = new Set(state.credits.map((item) => item.id));
    const lists = await Promise.all(keys.map((key) => fetchCreatorCategory(...key.split(':')).catch(() => [])));
    const out = [];
    const seen = new Set();
    for (let round = 0; out.length < 30 && round < 60; round += 1) {
      let more = false;
      lists.forEach((list) => {
        const entry = list[round];
        if (!entry) return;
        more = true;
        if (out.length < 30 && !seen.has(entry.id) && !credited.has(entry.id)) {
          seen.add(entry.id);
          out.push(entry);
        }
      });
      if (!more) break;
    }
    return out;
  }

  /* --- Local music: folders + moods ---------------------------------- */

  const LOCAL_MOODS = [
    { id: 'chill', label: 'Chill', words: ['chill', 'lofi', 'lo-fi', 'relax', 'ambient', 'calm', 'sleep', 'entspann', 'acoustic', 'jazz'] },
    { id: 'party', label: 'Party', words: ['party', 'dance', 'club', 'edm', 'house', 'techno', 'hits', 'feier', 'remix', 'mallorca'] },
    { id: 'workout', label: 'Workout', words: ['workout', 'gym', 'training', 'sport', 'running', 'cardio', 'power', 'hardstyle'] },
    { id: 'fokus', label: 'Fokus', labelEn: 'Focus', words: ['focus', 'fokus', 'study', 'lernen', 'homework', 'arbeit', 'concentration', 'piano', 'classical', 'klassik'] },
    { id: 'gaming', label: 'Gaming', words: ['game', 'gaming', 'ost', 'soundtrack', '8bit', '8-bit', 'chiptune', 'phonk'] },
    { id: 'traurig', label: 'Traurig', labelEn: 'Sad', words: ['sad', 'traurig', 'melanchol', 'heartbreak', 'emotional', 'ballad'] },
  ];

  // Mood names are display data; `labelEn` only exists where the word differs.
  function moodLabel(mood) {
    return CMI18n.lang() === 'en' && mood.labelEn ? mood.labelEn : mood.label;
  }

  let localSort = readJSON(STORAGE.localView, {}).sort === 'folder' ? 'folder' : 'list';
  let localMood = 'all';
  let localMoods = readJSON(STORAGE.localMoods, {}) || {};

  function guessMood(entry) {
    const text = `${entry.dir || ''} ${entry.title || ''} ${entry.artist || ''}`.toLowerCase();
    const mood = LOCAL_MOODS.find((item) => item.words.some((word) => text.includes(word)));
    return mood ? mood.id : '';
  }

  function moodOf(entry) {
    return localMoods[entry.dir] || guessMood(entry);
  }

  // Original indices of the local titles in display order (mood filter, folder grouping).
  function localOrder() {
    const entries = state.library.entries;
    let order = entries.map((_entry, index) => index);
    if (localMood !== 'all') {
      order = order.filter((index) => (moodOf(entries[index]) || 'none') === localMood);
    }
    if (localSort === 'folder') {
      order = order.slice().sort((a, b) => {
        const dir = String(entries[a].dir || '').localeCompare(String(entries[b].dir || ''), CMI18n.locale());
        return dir || a - b;
      });
    }
    return order;
  }

  function visibleLocal() {
    return localOrder().map((index) => state.library.entries[index]);
  }

  function localToolbar() {
    const entries = state.library.entries;
    const counts = { all: entries.length, none: 0 };
    entries.forEach((entry) => {
      const mood = moodOf(entry) || 'none';
      counts[mood] = (counts[mood] || 0) + 1;
    });
    const chips = [{ id: 'all', label: t('common.all') }, ...LOCAL_MOODS, { id: 'none', label: t('local.noMood') }]
      .filter((mood) => mood.id === 'all' || counts[mood.id])
      .map(
        (mood) =>
          `<button class="radio-tag ${localMood === mood.id ? 'active' : ''}" data-local-mood="${mood.id}">${esc(
            mood.id === 'all' || mood.id === 'none' ? mood.label : moodLabel(mood)
          )} <small>${counts[mood.id] || 0}</small></button>`
      )
      .join('');
    return `
      <div class="local-toolbar">
        <div class="radio-tags">${chips}</div>
        <div class="local-sort">
          <button class="radio-tag ${localSort === 'list' ? 'active' : ''}" data-local-sort="list">${t('local.list')}</button>
          <button class="radio-tag ${localSort === 'folder' ? 'active' : ''}" data-local-sort="folder">${t('local.byFolder')}</button>
        </div>
      </div>`;
  }

  function moodSelect(dir) {
    const current = localMoods[dir] || '';
    return `<select class="local-mood-select" data-local-mood-dir="${esc(dir)}" title="${t('local.moodTitle')}">
      <option value="" ${current ? '' : 'selected'}>${t('local.moodAuto')}</option>
      ${LOCAL_MOODS.map((mood) => `<option value="${mood.id}" ${current === mood.id ? 'selected' : ''}>${t(
        'local.moodOption',
        { label: esc(moodLabel(mood)) }
      )}</option>`).join('')}
    </select>`;
  }

  function wireLocalExtras() {
    document.addEventListener('click', (event) => {
      const mood = event.target.closest('#view-local [data-local-mood]');
      if (mood) {
        localMood = mood.dataset.localMood;
        renderLocal();
        renderHomeLocal();
        return;
      }
      const sort = event.target.closest('#view-local [data-local-sort]');
      if (sort) {
        localSort = sort.dataset.localSort === 'folder' ? 'folder' : 'list';
        writeJSON(STORAGE.localView, { sort: localSort });
        renderLocal();
        renderHomeLocal();
      }
    });
    document.addEventListener('change', (event) => {
      const select = event.target.closest && event.target.closest('#view-local [data-local-mood-dir]');
      if (!select) return;
      const dir = select.dataset.localMoodDir;
      if (select.value) localMoods[dir] = select.value;
      else delete localMoods[dir];
      writeJSON(STORAGE.localMoods, localMoods);
      renderLocal();
      renderHomeLocal();
    });
  }

  /* ---------------------------------------------------------------- *
   * 1.6: artist pages, sharing, shared links
   * ---------------------------------------------------------------- */

  const SHARE_PAGE = 'https://bellocccyt.github.io/cleanmusic/s/';

  function artistList(key) {
    const page = state.artistPage;
    if (!page || !page.data) return [];
    if (key === 'album') return page.album ? page.album.tracks : [];
    return page.data.top;
  }

  async function openArtist(query) {
    const raw = String((query && query.name) || '').trim();
    const name = primaryArtist(raw) || raw;
    const deezerId = Number(query && query.deezerId) || 0;
    if (!name && !deezerId) return;
    if (state.selection.ids.size) clearSelection();
    const from = state.view === 'artist' ? (state.artistPage && state.artistPage.from) || 'home' : state.view;
    state.artistPage = { name, deezerId, data: null, loading: true, error: null, album: null, from };
    if (state.fullscreen) closeFullscreen();
    showView('artist');
    renderArtist();
    let result;
    try {
      result = await bridge.artistPage({ name, deezerId });
    } catch (error) {
      result = { error: error.message };
    }
    if (!state.artistPage || state.artistPage.name !== name || state.artistPage.deezerId !== deezerId) return;
    state.artistPage.loading = false;
    state.artistPage.error = (result && result.error) || null;
    state.artistPage.data =
      result && !result.error
        ? {
            artist: result.artist,
            top: (result.top || []).map(previewEntry),
            albums: result.albums || [],
            related: result.related || [],
          }
        : null;
    renderArtist();
  }

  function renderArtist() {
    const host = $('#view-artist');
    if (!host) return;
    const page = state.artistPage || {};
    if (page.loading) {
      host.innerHTML = `<div class="page"><div class="search-status"><span class="spinner small"></span><span>${t(
        'artist.loading',
        { name: esc(page.name || t('artist.eyebrow')) }
      )}</span></div></div>`;
      return;
    }
    if (page.error || !page.data) {
      host.innerHTML = `
        <div class="page">
          <div class="panel empty-search">
            <h3>${esc(page.name || t('artist.eyebrow'))}</h3>
            <p>${esc(page.error || t('artist.notFound'))}</p>
            <div class="row"><button class="btn ghost small" data-artist-action="back">${t('common.back')}</button></div>
          </div>
        </div>`;
      return;
    }
    const { artist, top, albums, related } = page.data;
    const album = page.album;
    const artistTaste = tasteArtistValue(top[0] || { artist: artist.name, kind: 'preview' });
    const kind = (type) =>
      type === 'single'
        ? t('artist.kindSingle')
        : type === 'ep'
          ? t('artist.kindEp')
          : type === 'compile'
            ? t('artist.kindCompilation')
            : t('artist.kindAlbum');
    host.innerHTML = `
      <div class="page artist-page">
        <div class="artist-hero">
          ${artist.picture ? `<img class="artist-photo" src="${esc(artist.picture)}" alt="" />` : '<div class="artist-photo">♪</div>'}
          <div class="artist-head">
            <button class="link-btn artist-back" data-artist-action="back">${t('artist.back')}</button>
            <div class="eyebrow">${t('artist.eyebrow')}</div>
            <h2>${esc(artist.name)}</h2>
            <p>${[
              artist.fans ? t('artist.fans', { count: artist.fans.toLocaleString(CMI18n.locale() === 'en' ? 'en-GB' : 'de-DE') }) : '',
              artist.albums ? t('artist.releases', { count: artist.albums }) : '',
            ]
              .filter(Boolean)
              .join(' · ')}</p>
            <div class="row">
              ${top.length ? `<button class="btn primary" data-artist-action="play">${ICONS.play} ${t('artist.playTop')}</button>` : ''}
              ${top.length ? `<button class="btn ghost" data-artist-action="radio">${ICONS.radio} ${t('artist.radio')}</button>` : ''}
              ${top.length ? `<button class="btn ghost" data-artist-action="shuffle">${ICONS.shuffle} ${t('player.shuffle')}</button>` : ''}
              <button class="btn ghost small" data-artist-action="taste-like">${ICONS.like} ${t(
                'menu.moreLikeThis'
              )}${artistTaste > 0 ? ' ✓' : ''}</button>
              <button class="btn ghost small" data-artist-action="taste-dislike">${ICONS.dislike} ${t(
                'menu.lessLikeThis'
              )}${artistTaste < 0 ? ' ✓' : ''}</button>
            </div>
          </div>
        </div>
        ${
          album
            ? `<div class="artist-section-head" id="artist-album"><h3>${esc(
                album.title
              )}</h3>
              <div class="row">
                <button class="btn ghost small" data-artist-action="album-radio">${ICONS.radio} ${t('artist.albumRadio')}</button>
                <button class="btn ghost small" data-artist-action="album-play">${ICONS.play} ${t('row.play')}</button>
                <button class="link-btn" data-artist-action="close-album">${t('common.close')}</button>
              </div>
            </div>
               <div class="song-list">${
                 album.tracks.map((entry, index) => songRow(entry, index, 'album')).join('') ||
                 `<p class="muted">${t('artist.noPreviews')}</p>`
               }</div>`
            : ''
        }
        <div class="artist-section-head"><h3>${t('artist.topTracks')}</h3></div>
        <div class="song-list">${
          top.map((entry, index) => songRow(entry, index, 'artist')).join('') ||
          `<p class="muted">${t('artist.noPreviewsFound')}</p>`
        }</div>
        ${
          albums.length
            ? `<div class="artist-section-head"><h3>${t('artist.albums')}</h3></div>
               <div class="artist-albums">${albums
                 .map(
                   (item) => `<button class="artist-album" data-album-id="${item.id}" title="${esc(item.title)}">
                     ${item.cover ? `<img src="${esc(item.cover)}" alt="" loading="lazy" />` : '<span class="artist-album-blank">♪</span>'}
                     <strong>${esc(item.title)}</strong>
                     <small>${esc([item.year, kind(item.type)].filter(Boolean).join(' · '))}</small>
                   </button>`
                 )
                 .join('')}</div>`
            : ''
        }
        ${
          related.length
            ? `<div class="artist-section-head"><h3>${t('artist.relatedArtists')}</h3></div>
               <div class="artist-related">${related
                 .map(
                   (item) => `<button class="artist-chip" data-artist-id="${item.id}" data-artist-name="${esc(item.name)}">
                     ${item.picture ? `<img src="${esc(item.picture)}" alt="" loading="lazy" />` : ''}<span>${esc(item.name)}</span>
                   </button>`
                 )
                 .join('')}</div>`
            : ''
        }
        <p class="muted small artist-note">${t('artist.note')}</p>
      </div>`;
  }

  async function openArtistAlbum(id) {
    const page = state.artistPage;
    if (!page || !page.data || !bridge.albumTracks) return;
    if (state.selection.ids.size) clearSelection();
    page.album = { id, title: t('artist.albumLoading'), tracks: [] };
    renderArtist();
    let result;
    try {
      result = await bridge.albumTracks(id);
    } catch (error) {
      result = { tracks: [], error: error.message };
    }
    if (state.artistPage !== page || !page.album || page.album.id !== id) return;
    page.album = { id, title: result.title || 'Album', tracks: (result.tracks || []).map(previewEntry) };
    renderArtist();
    const head = $('#artist-album');
    if (head) head.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function wireArtistPage() {
    const view = $('#view-artist');
    if (view) {
      view.addEventListener('click', (event) => {
        const action = event.target.closest('[data-artist-action]');
        const page = state.artistPage;
        if (action) {
          switch (action.dataset.artistAction) {
            case 'back':
              showView(page && page.from && page.from !== 'artist' ? page.from : 'home');
              return;
            case 'play':
              playList('artist', 0);
              return;
            case 'radio':
              startArtistRadio();
              return;
            case 'album-radio':
              startAlbumRadio();
              return;
            case 'album-play':
              playList('album', 0);
              return;
            case 'shuffle':
              playListShuffled('artist');
              return;
            case 'taste-like':
            case 'taste-dislike': {
              const entries = page && page.data && page.data.top && page.data.top.length
                ? [page.data.top[0]]
                : [{ title: page && page.data ? page.data.artist.name : 'Artist', artist: page && page.data ? page.data.artist.name : '', kind: 'preview' }];
              setTasteFeedback(entries, 'artist', action.dataset.artistAction === 'taste-dislike' ? -1 : 1);
              renderArtist();
              return;
            }
            case 'close-album':
              if (page) page.album = null;
              renderArtist();
              return;
            default:
              return;
          }
        }
        const albumButton = event.target.closest('[data-album-id]');
        if (albumButton) {
          openArtistAlbum(Number(albumButton.dataset.albumId));
          return;
        }
        const chip = event.target.closest('[data-artist-id]');
        if (chip) openArtist({ name: chip.dataset.artistName, deezerId: Number(chip.dataset.artistId) });
      });
    }
    // Artist name in the player bar and the fullscreen player.
    ['#np-artist', '#fs-artist'].forEach((selector) => {
      const el = $(selector);
      if (!el) return;
      el.addEventListener('click', () => {
        const item = currentItem();
        if (!item || !item.artist || item.kind === 'radio' || item.kind === 'stream') return;
        openArtist({ name: item.artist, deezerId: item.source === 'deezer' && item.artistId ? Number(item.artistId) : 0 });
      });
    });
    if (bridge.onDeepLink) bridge.onDeepLink((link) => openDeepLink(link));
    const lyricsButton = $('#btn-lyrics');
    if (lyricsButton) {
      lyricsButton.addEventListener('click', () => {
        lyricsButton.blur();
        if (lyricsOn() && state.fullscreen) {
          toggleLyrics(false);
          return;
        }
        if (!currentItem()) {
          toast('Spiel zuerst einen Titel ab.');
          return;
        }
        if (!lyricsOn()) toggleLyrics(true);
        if (!state.fullscreen) openFullscreen();
        else renderLyrics();
      });
    }
  }

  /* --- Sharing ---------------------------------------------------------- */

  function shareParams(entry) {
    const params = new URLSearchParams();
    const id = String(entry.id || '');
    if (/^deezer:\d+$/.test(id)) {
      params.set('src', 'deezer');
      params.set('id', id.slice(7));
    } else if (/^apple:\d+$/.test(id)) {
      params.set('src', 'apple');
      params.set('id', id.slice(6));
    } else if (entry.kind === 'plugin' && /^[A-Za-z0-9_-]{11}$/.test(String(entry.refId || ''))) {
      params.set('src', 'youtube');
      params.set('id', entry.refId);
    } else {
      params.set('src', 'search');
    }
    params.set('t', String(entry.title || '').slice(0, 120));
    if (entry.artist) params.set('a', String(entry.artist).slice(0, 120));
    return params;
  }

  function shareUrl(entry) {
    return `${SHARE_PAGE}?${shareParams(entry)}`;
  }

  async function shareEntry(entry) {
    if (!entry || !entry.title) return;
    const text = t('share.songText', {
      title: entry.title,
      artist: entry.artist ? t('share.songBy', { artist: entry.artist }) : '',
      link: shareUrl(entry),
    });
    const ok = await bridge.copyText(text);
    toast(ok ? t('share.songCopied') : t('common.copyFailed'));
  }

  // A shared link was opened (cleanmusic://play?…): find the song and play it.
  async function openDeepLink(link) {
    if (link && link.action === 'friend') {
      importFriendLink(link.code);
      return;
    }
    if (link && link.action === 'group') {
      importGroupLink(link.code);
      return;
    }
    if (link && link.action === 'playlist') {
      importPlaylistLink(link.code);
      return;
    }
    if (!link || !link.src) return;
    toast(`${link.action === 'add' ? 'Song' : 'Geteilter Song'} „${link.title || 'Titel'}“ wird geladen …`);
    const entry = await findSharedEntry(link);
    if (!entry) {
      toast('Der geteilte Song wurde nicht gefunden.');
      return;
    }
    if (link.action === 'add') {
      enqueue([entry], 'end');
      return;
    }
    state.sharedList = [entry];
    playList('shared', 0);
  }

  // Find a shared title again: Deezer/Apple by id, YouTube via plugin, else by name.
  // `preview` keeps a guest on the catalogue preview when the host plays one.
  async function findSharedEntry(link, options = {}) {
    const previewOnly = options && options.preview === true;
    let entry = null;
    try {
      if ((link.src === 'deezer' || link.src === 'apple') && bridge.requestLink) {
        const url = link.src === 'deezer' ? `https://www.deezer.com/track/${link.id}` : `https://music.apple.com/song/${link.id}`;
        const result = await bridge.requestLink(url);
        if (result && result.track) entry = previewEntry(result.track);
      } else if (link.src === 'youtube' && !previewOnly) {
        const plugin = readyPlugins('lookup')[0];
        if (plugin && bridge.pluginLookup) {
          const result = await bridge.pluginLookup(plugin.id, `https://www.youtube.com/watch?v=${link.id}`);
          if (result && result.item) entry = pluginEntry(plugin, result.item);
        }
        // A plugin may be able to play the video id without implementing lookup.
        if (!entry) {
          const resolver = readyPlugins('resolve')[0];
          if (resolver) entry = pluginEntry(resolver, { id: link.id, title: link.title, artist: link.artist });
        }
      }
      if (!entry && link.title) {
        const found = await findRequestTrack(`${link.artist || ''} ${link.title}`.trim(), previewOnly ? 'preview' : 'auto', 0);
        if (found && !found.tooLong) entry = found;
      }
    } catch {
      entry = null;
    }
    return entry;
  }

  /* --- Playlists per link (no server: the code sits in the #fragment) --- */
  const PLAYLIST_PAGE = 'https://bellocccyt.github.io/cleanmusic/p/';
  // Voluntary support. A donation unlocks nothing – no paywall (see LEGAL.md).
  const SUPPORT_URL = 'https://ko-fi.com/belloccc';
  const DISCORD_URL = 'https://discord.gg/XqYMZJXJjA';

  /* --- Supporter extras: honest code + 7-day trial, see core/supporter.js */
  let supporter = null;

  function supporterState() {
    if (!supporter) {
      const S = window.CMSupporter;
      supporter = S
        ? S.initial(readJSON(STORAGE.supporter, null), FIRST_RUN, Date.now())
        : { unlocked: true, how: 'legacy', at: 0 };
      writeJSON(STORAGE.supporter, supporter);
    }
    return supporter;
  }

  function extraLocked(kind, id) {
    return Boolean(window.CMSupporter && window.CMSupporter.isLocked(kind, id, supporterState(), Date.now()));
  }

  // An extra that is open only for the trial (the heart stays visible).
  function extraInTrial(kind, id) {
    const S = window.CMSupporter;
    return Boolean(S && S.isExtra(kind, id) && !S.itemOnly(kind, id) && S.inTrial(supporterState(), Date.now()));
  }

  function lockedClass(kind, id) {
    if (extraLocked(kind, id)) return ' extra-locked';
    return extraInTrial(kind, id) ? ' extra-trial' : '';
  }

  // Extras that carry their own code say so in the tooltip.
  function lockedTitle(kind, id) {
    const S = window.CMSupporter;
    if (!S || !S.itemOnly(kind, id) || !extraLocked(kind, id)) return '';
    return t('sup.itemNeedsCode');
  }

  function setSupporter(next) {
    supporter = next;
    writeJSON(STORAGE.supporter, supporter);
    renderSettings();
    if (state.fullscreen) syncFullscreen();
  }

  // The code is public and free for everybody: on the Ko-fi page (About text)
  // and in the Discord. A donation never buys anything exclusive.
  async function askUnlockExtras(label) {
    const S = window.CMSupporter;
    if (!S) return true;
    const form = $('#dialog-form');
    const field = $('#dialog-input');
    const placeholder = field.placeholder;
    const below = document.createElement('div');
    below.className = 'unlock-below';
    below.innerHTML = `
      <p>${t('sup.findCode')}</p>
      <p class="unlock-links">
        <button type="button" class="link-btn" data-unlock="code">${t('sup.codeOnKofi')}</button>
        <span aria-hidden="true">·</span>
        <button type="button" class="link-btn" data-unlock="discord">${t('sup.toDiscord')}</button>
      </p>`;
    const onClick = (event) => {
      const button = event.target.closest('[data-unlock]');
      if (!button) return;
      event.preventDefault();
      bridge.openExternal(button.dataset.unlock === 'discord' ? DISCORD_URL : SUPPORT_URL);
    };
    form.addEventListener('click', onClick);
    field.insertAdjacentElement('afterend', below);
    field.placeholder = t('sup.codePlaceholder');
    const intro = label
      ? `<p>${t('sup.introExtra', { label: esc(label) })}</p>`
      : `<p>${t('sup.introAll')}</p>`;
    let answer = null;
    try {
      answer = await openDialog({
        title: label ? t('sup.titleExtra') : t('sup.titleSupport'),
        className: 'dialog-unlock',
        html: `
          ${intro}
          <p>${t('sup.body')}</p>
          <button type="button" class="btn primary unlock-kofi" data-unlock="kofi">${ICONS.heart} ${t('sup.kofi')}</button>`,
        value: '',
        confirm: t('sup.unlock'),
      });
    } finally {
      form.removeEventListener('click', onClick);
      below.remove();
      field.placeholder = placeholder;
    }
    if (answer === null) return false;
    if (S.checkCode(answer)) {
      setSupporter(S.unlock('code', Date.now(), supporterState()));
      if ($('#support-card').dataset.kind === 'trial') hideSupportCard();
      toast(t('sup.unlocked'));
      return true;
    }
    // A single extra with its own code (e.g. a theme background) works here too.
    const item = S.itemCode(answer);
    if (item) {
      setSupporter(S.grant(supporterState(), answer, Date.now()));
      toast(t('sup.itemUnlocked', { name: itemName(item) }));
      return true;
    }
    toast(t('sup.wrongCode'));
    return false;
  }

  function itemName(entry) {
    if (!entry) return '';
    return CMI18n.lang() === 'en' && entry.nameEn ? entry.nameEn : entry.name || '';
  }

  // Theme backgrounds have their own small code – not the public supporter
  // code and never part of the trial.
  async function askUnlockItem(kind, id, label) {
    const S = window.CMSupporter;
    if (!S) return true;
    const entry = (S.ITEM_CODES || []).find((item) => (item.items || []).some((it) => it.kind === kind && it.id === String(id)));
    const name = itemName(entry) || label || '';
    let answer = null;
    try {
      answer = await openDialog({
        title: t('sup.itemTitle'),
        className: 'dialog-unlock',
        html: `
          <p>${t('sup.itemIntro', { label: esc(name) })}</p>
          <p class="muted small">${t('sup.itemHint')}</p>`,
        value: '',
        confirm: t('sup.unlock'),
      });
    } catch {
      return false;
    }
    if (answer === null) return false;
    const next = S.grant(supporterState(), answer, Date.now());
    if (!next) {
      toast(t('sup.itemWrong'));
      return false;
    }
    setSupporter(next);
    toast(t('sup.itemUnlocked', { name }));
    return true;
  }

  async function guardExtra(kind, id, label) {
    if (!extraLocked(kind, id)) return true;
    const S = window.CMSupporter;
    if (S && S.itemOnly(kind, id)) return askUnlockItem(kind, id, label);
    return askUnlockExtras(label);
  }

  function supportStatusText() {
    const S = window.CMSupporter;
    const current = supporterState();
    if (current.unlocked) return current.how === 'legacy' ? t('sup.statusLegacy') : t('sup.statusUnlocked');
    const days = S ? S.trialDaysLeft(current, Date.now()) : 0;
    if (days)
      return t('sup.statusTrial', {
        days: days === 1 ? t('sup.dayOne') : t('sup.days', { count: days }),
      });
    return t('sup.statusLocked', { count: S ? S.lockedCount() : 0 });
  }

  // ♥ in the sidebar: unlocked → straight to Ko-fi, otherwise the dialog.
  function openSupport() {
    if (supporterState().unlocked) bridge.openExternal(SUPPORT_URL);
    else askUnlockExtras('');
  }

  // Trial over: active extras go back to the free standards (once). At boot
  // the lyrics and the fullscreen visualizer are not built yet – they read
  // state.settings later anyway.
  function resetLockedExtras(boot = false) {
    const S = window.CMSupporter;
    const patch = S ? S.resetPlan(state.settings, supporterState()) : {};
    if (!Object.keys(patch).length) return patch;
    Object.assign(state.settings, patch);
    saveSettings();
    if ('theme' in patch) applyTheme();
    if ('background' in patch) applyBackground();
    if (boot) return patch;
    if ('lyricsEffect' in patch) renderLyrics();
    if ('vizStyle' in patch) {
      window.CMVisualizer.setStyle($('#fs-viz'), patch.vizStyle);
      syncVisualizerEngine();
    }
    return patch;
  }

  function checkTrialReset(now = Date.now(), boot = false) {
    const S = window.CMSupporter;
    if (!S || !S.trialExpired(supporterState(), now)) return null;
    const patch = resetLockedExtras(boot);
    setSupporter(S.markTrialReset(supporterState()));
    return Object.keys(patch);
  }

  /* --- Ko-fi cards: trial over, 10 hours of listening ----------------- */
  let supportCardSeen = false; // at most one support card per app start

  function totalListenSecs() {
    return Object.values(stats.months || {}).reduce((sum, month) => sum + (Number(month && month.secs) || 0), 0);
  }

  function supportCardBlocked() {
    return !$('#whatsnew-card').hidden || !$('#onboarding').hidden || !$('#support-card').hidden;
  }

  function hideSupportCard() {
    const card = $('#support-card');
    card.hidden = true;
    card.dataset.kind = '';
  }

  function showSupportCard(kind, { secs = 0 } = {}) {
    const card = $('#support-card');
    if (supportCardBlocked()) return false;
    const hours = Math.floor(secs / 3600);
    const content =
      kind === 'trial'
        ? {
            title: t('sup.cardTrialTitle'),
            text: t('sup.cardTrialText'),
            actions: `
              <button class="btn primary small" data-support-card="kofi">${ICONS.heart} ${t('sup.cardTrialKofi')}</button>
              <button class="btn ghost small" data-support-card="code">${t('sup.cardCode')}</button>
              <button class="btn ghost small" data-support-card="close">${t('sup.cardClose')}</button>`,
          }
        : {
            title: t('sup.cardHintTitle', { hours }),
            text: t('sup.cardHintText'),
            actions: `
              <button class="btn primary small" data-support-card="kofi">${ICONS.heart} ${t('sup.cardSupport')}</button>
              <button class="btn ghost small" data-support-card="close">${t('sup.cardLater')}</button>
              <button class="btn ghost small" data-support-card="never">${t('sup.cardNever')}</button>`,
          };
    card.innerHTML = `
      <span class="update-icon">${ICONS.heart}</span>
      <div class="update-text">
        <strong>${esc(content.title)}</strong>
        <small>${esc(content.text)}</small>
      </div>
      <div class="update-actions">${content.actions}</div>`;
    card.dataset.kind = kind;
    card.hidden = false;
    supportCardSeen = true;
    return true;
  }

  function checkTrialNotice() {
    const S = window.CMSupporter;
    if (!S || !S.trialNoticeDue(supporterState())) return false;
    if (!showSupportCard('trial')) return false;
    setSupporter(S.markTrialNotice(supporterState()));
    return true;
  }

  // Never in the smoke test, never on the very first start; `force` (smoke
  // hook) skips only those guards, not the 10 hours or the 30 days.
  function maybeKofiHint({ force = false, secs, now = Date.now() } = {}) {
    const S = window.CMSupporter;
    if (!S) return false;
    if (!force && ((state.info && state.info.smoke) || FIRST_RUN || supportCardSeen)) return false;
    const listened = Number.isFinite(secs) ? secs : totalListenSecs();
    const hint = readJSON(STORAGE.kofiHint, null);
    if (!S.hintDue(hint, listened, now)) return false;
    if (!showSupportCard('hint', { secs: listened })) return false;
    writeJSON(STORAGE.kofiHint, S.hintShown(hint, now));
    return true;
  }

  function supportTick() {
    if (state.info && state.info.smoke) return;
    checkTrialReset();
    if (!supportCardSeen) checkTrialNotice();
    maybeKofiHint();
  }

  function wireSupport() {
    $('#nav-support').addEventListener('click', openSupport);
    $('#support-card').addEventListener('click', (event) => {
      const button = event.target.closest('[data-support-card]');
      if (!button) return;
      const action = button.dataset.supportCard;
      if (action === 'kofi') bridge.openExternal(SUPPORT_URL);
      if (action === 'never') writeJSON(STORAGE.kofiHint, window.CMSupporter.hintOff(readJSON(STORAGE.kofiHint, null)));
      hideSupportCard();
      if (action === 'code') askUnlockExtras('');
    });
    // The trial may end while CleanMusic runs; once an hour is plenty.
    setTimeout(supportTick, 8000);
    setInterval(supportTick, 60 * 60 * 1000);
  }

  async function shareQueue() {
    if (!window.CMShare) return;
    const { items, index } = state.queue;
    const list = items.slice(index >= 0 ? index : 0);
    if (!list.length) {
      toast(t('share.nothing'));
      return;
    }
    const name = t('queue.shareName');
    const result = await window.CMShare.encodePlaylist(name, list);
    if (!result.code) {
      toast(t('share.nothing'));
      return;
    }
    const link = `${PLAYLIST_PAGE}#${result.code}`;
    const text = t('share.text', { name, count: result.shared, link });
    const ok = await bridge.copyText(text);
    toast(
      ok
        ? t('share.copied', {
            count: result.shared,
            skipped: result.skipped ? t('share.skipped', { count: result.skipped }) : '',
          })
        : t('common.copyFailed')
    );
  }

  async function sharePlaylist(id) {
    const playlist = playlistById(id);
    if (!playlist || !window.CMShare) return null;
    const result = await window.CMShare.encodePlaylist(playlist.name, playlist.items);
    if (!result.code) {
      toast(t('share.nothing'));
      return result;
    }
    const link = `${PLAYLIST_PAGE}#${result.code}`;
    const text = t('share.text', { name: playlist.name, count: result.shared, link });
    const ok = await bridge.copyText(text);
    toast(
      ok
        ? t('share.copied', {
            count: result.shared,
            skipped: result.skipped ? t('share.skipped', { count: result.skipped }) : '',
          })
        : t('common.copyFailed')
    );
    return Object.assign({ link }, result);
  }

  async function importPlaylistLink(code, options = {}) {
    if (!window.CMShare) return null;
    const data = await window.CMShare.decodePlaylist(code);
    if (data.error) {
      toast(data.error);
      return null;
    }
    if (!options.confirm) {
      const ok = await askConfirm({
        title: t('share.importTitle'),
        message: t('share.importText', { name: data.name, count: data.tracks.length }),
        confirm: t('share.importConfirm'),
      });
      if (!ok) return null;
    }
    toast(t('share.importing', { name: data.name }));
    const found = new Array(data.tracks.length).fill(null);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < data.tracks.length) {
        const index = next;
        next += 1;
        found[index] = await findSharedEntry(data.tracks[index]);
        done += 1;
        if (done % 10 === 0 && done < data.tracks.length) {
          toast(t('share.progress', { done, total: data.tracks.length }));
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const entries = found.filter(Boolean);
    if (!entries.length) {
      toast(t('share.noneFound'));
      return { id: null, count: 0, total: data.tracks.length };
    }
    const playlist = createPlaylist(uniquePlaylistName(data.name, t('share.defaultName')));
    addToPlaylist(playlist.id, entries, { quiet: true });
    openPlaylist(playlist.id);
    toast(t('share.imported', { name: playlist.name, found: entries.length, total: data.tracks.length }));
    return { id: playlist.id, count: entries.length, total: data.tracks.length };
  }

  /* --- Social (Weg B): friends, "hört gerade", reactions -------------------- *
   * Off by default. The main process (social-main.js) holds the key and signs
   * every request; this part only shows what the server answers. Contact only
   * per friend code, fixed emoji reactions, no free text. Shared is a song
   * reference (CMShare.refOf) – never local files or radio – and only with
   * "Meine Aktivität zeigen" switched on. Logic in core/social.js.
   * 2.1: friend requests (Annehmen/Ablehnen) and the opt-in online status
   * ("Mir online zeigen", toast "<Name> ist jetzt online" – never on start). */
  const SOC = window.CMSocial;
  const SOCIAL_PRIVACY_URL = 'https://bellocccyt.github.io/cleanmusic/privacy/social/';
  const SOCIAL_MIN_AGE = 16; // vom Betreiber zu bestätigen (docs/PLAN-SOCIAL.md, „Datenschutz“)
  let socialLocal = SOC ? SOC.normalizeState(readJSON(STORAGE.social, {})) : { enabled: false, showActivity: false, showOnline: false, onlineToasts: true, seenReactions: 0 };
  const socialRt = {
    info: null,
    me: null,
    friends: [],
    reactions: [],
    blocked: [],
    requests: [], // 2.1: friend requests to you
    sent: [], // 2.1: your requests that still wait
    features: { requests: false, presence: false }, // what the server knows (older servers: neither)
    onlineSeen: null, // { id: online } of the last poll – null until the first one (no toasts on start)
    onlineNotified: {},
    requestIds: null,
    notes: [], // last notices (smoke test reads them; toasts are not shown there)
    skew: 0,
    code: null,
    busy: '',
    error: '',
    loaded: 0,
    groupsLoaded: 0,
    last: null,
    nameMsg: '',
    groups: [],
    groupWeek: '',
    groupCodes: {},
    lastWeek: null,
    tick: 0,
    poll: 0,
  };

  // 2.1.1: covers for "hört gerade" – this app looks them up itself (catalog
  // link lookup, catalog search, YouTube thumbnail), never via the social
  // server; kept in memory only.
  const socialCovers = new Map(); // coverId → https URL, '' = nothing found
  const coverQueue = [];
  const coverPending = new Set();
  let coverBusy = 0;
  // 2.1.1: what was drawn last time – only new cards, requests and reactions animate.
  const socialFx = { cards: null, requests: null, reactionsAt: -1 };

  function socialAvailable() {
    return Boolean(SOC && bridge.socialRequest && bridge.socialInfo && bridge.socialSetup);
  }

  function persistSocial() {
    writeJSON(STORAGE.social, socialLocal);
  }

  async function refreshSocialInfo() {
    if (!socialAvailable()) return null;
    try {
      socialRt.info = await bridge.socialInfo();
    } catch {
      socialRt.info = null;
    }
    return socialRt.info;
  }

  async function socialCall(method, path, body, options = {}) {
    if (!socialAvailable()) return null;
    let result;
    try {
      result = await bridge.socialRequest(method, path, body || null);
    } catch {
      result = null;
    }
    if (!result || !result.ok) {
      const message = (result && result.message) || t('soc.callFailed');
      socialRt.error = message;
      if (result && result.error === 'kein-konto') {
        // The server no longer knows this key (deleted after 12 months without use).
        socialLocal.enabled = false;
        persistSocial();
        stopSocialTimers();
      }
      if (!options.quiet) toast(message);
      return null;
    }
    socialRt.error = '';
    return result.data || {};
  }

  function socialIntroHtml(host) {
    return `
      <p>${t('soc.introLead')}</p>
      <ul class="social-facts">
        <li>${t('soc.introNoAccount')}</li>
        <li>${t('soc.introName')}</li>
        <li>${t('soc.introCode')}</li>
        <li>${t('soc.introActivity')}</li>
        <li>${t('soc.introStored', { host: esc(host) })}</li>
      </ul>
      <p class="muted small">${t('soc.introAge', { age: SOCIAL_MIN_AGE, link: SOCIAL_PRIVACY_URL })}</p>`;
  }

  async function enableSocial(options = {}) {
    if (!socialAvailable()) {
      toast(t('soc.onlyDesktop'));
      return false;
    }
    const info = await refreshSocialInfo();
    if (!info || !info.server) {
      toast(t('soc.noServerSet'));
      if (state.view !== 'friends') showView('friends');
      return false;
    }
    if (!info.available) {
      toast(t('soc.noKeychain'));
      return false;
    }
    if (!options.confirm) {
      const ok = await openDialog({
        title: t('soc.enableTitle'),
        input: false,
        confirm: t('soc.enableConfirm'),
        html: socialIntroHtml(info.server.replace(/^https?:\/\//, '')),
      });
      if (!ok) return false;
    }
    socialRt.busy = 'setup';
    renderFriends();
    toast(t('soc.enableSetup'));
    let result = null;
    try {
      result = await bridge.socialSetup();
    } catch {
      result = null;
    }
    socialRt.busy = '';
    if (!result || !result.ok) {
      toast((result && result.message) || t('soc.enableFailed'));
      renderFriends();
      return false;
    }
    socialLocal.enabled = true;
    persistSocial();
    await refreshSocialInfo();
    await refreshFriends({ quiet: true });
    startSocialTimers();
    toast(socialRt.me ? t('soc.enabledAs', { name: SOC.display(socialRt.me) }) : t('soc.enabled'));
    renderFriends();
    return true;
  }

  async function clearSocialActivity() {
    if (!socialRt.last || socialRt.last.cleared) return;
    const ok = await socialCall('POST', '/v1/activity', { clear: true }, { quiet: true });
    if (ok) socialRt.last = { key: '', at: Date.now(), cleared: true };
  }

  async function disableSocial() {
    if (roomRt.room) await leaveRoom({ confirm: true });
    await clearSocialActivity();
    socialLocal.enabled = false;
    persistSocial();
    stopSocialTimers();
    renderFriends();
    renderHomeFriends();
    updateFriendsCount();
    toast(t('soc.disabled'));
  }

  async function refreshFriends(options = {}) {
    if (!socialLocal.enabled || !socialAvailable()) return null;
    const data = await socialCall('GET', '/v1/friends', null, { quiet: options.quiet });
    if (!data) {
      if (state.view === 'friends') renderFriends();
      return null;
    }
    const clean = SOC.normalizeFriends(data, Date.now());
    const newReqs = SOC.newRequests(socialRt.requestIds, clean.requests);
    const notices = SOC.onlineNotices({ prev: socialRt.onlineSeen, friends: clean.friends, now: Date.now(), notified: socialRt.onlineNotified });
    Object.assign(socialRt, clean, { loaded: Date.now(), onlineSeen: notices.seen, onlineNotified: notices.notified, requestIds: clean.requests.map((row) => row.from.id) });
    // The server is the truth for "Mir online zeigen" (null = older server without it).
    if (clean.me && typeof clean.me.showOnline === 'boolean' && clean.me.showOnline !== socialLocal.showOnline) {
      socialLocal.showOnline = clean.me.showOnline;
      persistSocial();
    }
    if (newReqs.length) {
      socialNote(newReqs.length === 1 ? `Neue Freundschaftsanfrage von ${SOC.display(newReqs[0].from)}` : `${newReqs.length} neue Freundschaftsanfragen`);
    }
    if (notices.ids.length && socialLocal.onlineToasts) {
      socialNote(SOC.onlineText(notices.ids.map((id) => clean.friends.find((friend) => friend.id === id)).filter(Boolean)));
    }
    // S2: groups (an older server without groups simply answers 404 – nothing breaks).
    if (options.groups !== false) await refreshGroups(clean.me ? clean.me.id : '');
    const fresh = SOC.newReactions(clean.reactions, socialLocal.seenReactions);
    if (fresh.length && socialLocal.seenReactions) {
      toast(
        fresh.length === 1
          ? `${fresh[0].emoji} von ${SOC.display(fresh[0].from)}${fresh[0].title ? ` zu „${fresh[0].title}“` : ''}`
          : `${fresh.length} neue Reaktionen von Freunden`
      );
    }
    if (clean.reactions.length && clean.reactions[0].at > socialLocal.seenReactions) {
      socialLocal.seenReactions = clean.reactions[0].at;
      persistSocial();
    }
    updateFriendsCount();
    if (state.view === 'friends') renderFriends();
    renderHomeFriends();
    return clean;
  }

  // Friend requests and "ist jetzt online": a toast – except in the smoke test,
  // which only reads socialRt.notes.
  function socialNote(text) {
    if (!text) return;
    socialRt.notes = socialRt.notes.concat(text).slice(-10);
    if (!(state.info && state.info.smoke)) toast(text);
  }

  // S2: GET /v1/groups – called from refreshFriends (and, rarely, on its own).
  async function refreshGroups(myId) {
    const groupData = await socialCall('GET', '/v1/groups', null, { quiet: true });
    if (groupData) {
      const parsed = SOC.normalizeGroups(groupData, myId || '');
      socialRt.groups = parsed.groups;
      socialRt.groupWeek = parsed.week;
      socialRt.groupsLoaded = Date.now();
    }
    return socialRt.groups;
  }

  // The 30 s poll: only fetch what pollPlan allows (never while hidden).
  async function socialPoll() {
    if (!socialLocal.enabled || !socialAvailable()) return null;
    const plan = SOC.pollPlan({
      now: Date.now(),
      hidden: document.hidden,
      friendsOpen: state.view === 'friends',
      lastFriends: socialRt.loaded,
      lastGroups: socialRt.groupsLoaded,
      groupCount: socialRt.groups.length,
    });
    if (!plan.friends) return null;
    return refreshFriends({ quiet: true, groups: plan.groups });
  }

  // Every 15 s: send the own song when it changed (or as a heartbeat), if allowed.
  async function socialTick() {
    if (!socialLocal.enabled || !socialAvailable()) return null;
    const entry = currentItem();
    const ref = entry && window.CMShare ? window.CMShare.refOf(entry) : null;
    const plan = SOC.activityPlan({
      enabled: socialLocal.enabled,
      show: socialLocal.showActivity,
      playing: Boolean(entry) && !audio.paused,
      ref,
      last: socialRt.last,
      now: Date.now(),
    });
    if (plan.action === 'post') {
      const ok = await socialCall('POST', '/v1/activity', { ref, playing: true }, { quiet: true });
      if (ok) socialRt.last = { key: plan.key, at: Date.now(), cleared: false };
    } else if (plan.action === 'clear') {
      await clearSocialActivity();
    }
    // S2: the own week card for the group ranking (only while in a group).
    const card = socialRt.groups.length ? ownWeekCard() : null;
    if (SOC.weekPlan({ inGroups: socialRt.groups.length > 0, card, last: socialRt.lastWeek, now: Date.now() })) {
      const sent = await socialCall('POST', '/v1/week', { week: card.week, secs: card.secs, plays: card.plays, artists: card.artists }, { quiet: true });
      if (sent) socialRt.lastWeek = { week: card.week, secs: card.secs, at: Date.now() };
    }
    return plan.action;
  }

  // Relative times ("vor 2 Min.") stay fresh between polls – no extra request.
  function socialAgoTick() {
    if (!socialLocal.enabled || !SOC) return;
    const now = Date.now() + socialRt.skew;
    document.querySelectorAll('[data-ago]').forEach((node) => {
      const at = Number(node.dataset.ago) || 0;
      const text = SOC.ago(at, now);
      if (node.textContent !== text) node.textContent = text;
    });
  }

  function startSocialTimers() {
    stopSocialTimers();
    socialRt.tick = setInterval(() => {
      socialTick();
      socialAgoTick();
    }, 15000);
    socialRt.poll = setInterval(socialPoll, 10000);
    setTimeout(socialTick, 3000);
  }

  function stopSocialTimers() {
    clearInterval(socialRt.tick);
    clearInterval(socialRt.poll);
    socialRt.tick = 0;
    socialRt.poll = 0;
  }

  async function setShowActivity(on) {
    socialLocal.showActivity = Boolean(on);
    persistSocial();
    if (!socialLocal.showActivity) await clearSocialActivity();
    else await socialTick();
    renderFriends();
  }

  // 2.1 "Mir online zeigen": off by default; the server keeps one coarse timestamp only while it is on.
  async function setShowOnline(on) {
    const want = Boolean(on);
    const data = await socialCall('POST', '/v1/presence', { show: want }, { quiet: true });
    if (!data) {
      toast(socialRt.features.presence ? socialRt.error || 'Das hat nicht geklappt.' : 'Dein Social-Server kennt den Online-Status noch nicht.');
      renderFriends();
      return false;
    }
    socialLocal.showOnline = data.showOnline === true;
    if (socialRt.me) socialRt.me.showOnline = socialLocal.showOnline;
    persistSocial();
    renderFriends();
    return true;
  }

  function setOnlineToasts(on) {
    socialLocal.onlineToasts = Boolean(on);
    persistSocial();
    renderFriends();
  }

  async function saveSocialName(value) {
    const field = $('#social-name');
    const name = value != null ? value : field ? field.value : '';
    const check = await bridge.socialNameCheck(name);
    if (!check || !check.ok) {
      socialRt.nameMsg = (check && check.reason) || t('soc.nameInvalid');
      renderFriends();
      return false;
    }
    const data = await socialCall('POST', '/v1/name', { name: check.name });
    if (!data || !data.account) return false;
    socialRt.me = SOC.normalizeFriends({ me: data.account }, Date.now()).me;
    socialRt.nameMsg = '';
    toast(t('tst.nowNamed', { name: SOC.display(socialRt.me) }));
    renderFriends();
    return true;
  }

  async function randomSocialName() {
    const data = await socialCall('POST', '/v1/name', { random: true });
    if (!data || !data.account) return false;
    socialRt.me = SOC.normalizeFriends({ me: data.account }, Date.now()).me;
    socialRt.nameMsg = '';
    renderFriends();
    return true;
  }

  async function createFriendCode() {
    // 2.1: ask for a code that needs a "yes" (older servers ignore the flag – then it stays instant).
    const data = await socialCall('POST', '/v1/friend-code', { requests: true });
    if (!data || !SOC.CODE_RE.test(String(data.code || ''))) return null;
    socialRt.code = { code: data.code, link: data.link || SOC.friendLink(data.code), qr: data.qr || '', expires: Number(data.expires) || 0, requests: data.requests === true };
    renderFriends();
    const text = t('soc.inviteText', { link: socialRt.code.link, code: data.code });
    const copied = await bridge.copyText(text);
    toast(copied ? t('soc.copiedCode') : t('soc.createdCode'));
    return socialRt.code;
  }

  async function redeemFriendCode(text, options = {}) {
    if (SOC.parseRoomCode(text) && !SOC.parseFriendCode(text) && !SOC.parseGroupCode(text)) return joinRoomCode(text, options);
    if (SOC.parseGroupCode(text) && !SOC.parseFriendCode(text)) return joinGroupCode(text, options);
    const code = SOC.parseFriendCode(text);
    if (!code) {
      toast(t('tst.badFriendCode'));
      return null;
    }
    if (!socialLocal.enabled && !(await enableSocial({ confirm: options.confirm }))) return null;
    const data = await socialCall('POST', '/v1/friend/redeem', { code, requests: true });
    if (!data || !data.friend) return null;
    const friend = SOC.normalizeFriends({ me: data.friend }, Date.now()).me;
    if (data.pending) {
      toast(`Anfrage an ${SOC.display(friend)} gesendet – sobald die Person annimmt, seid ihr Freunde.`);
      friend.pending = true;
    } else {
      toast(data.already ? `${SOC.display(friend)} ist schon dein Freund.` : `${SOC.display(friend)} ist jetzt dein Freund.`);
    }
    const field = $('#social-redeem');
    if (field) field.value = '';
    await refreshFriends({ quiet: true });
    return friend;
  }

  // cleanmusic://friend?c=… (from the page site/f/#F1-…): ask first, then redeem.
  async function importFriendLink(code, options = {}) {
    if (SOC.parseRoomCode(code)) return joinRoomCode(code, options);
    if (SOC.parseGroupCode(code)) return joinGroupCode(code, options);
    if (!socialAvailable()) {
      toast(t('soc.onlyDesktop'));
      return null;
    }
    if (!options.confirm) {
      const ok = await askConfirm({
        title: t('soc.addFriendTitle'),
        text: t('soc.addFriendText', { code }),
        confirm: t('soc.redeem'),
      });
      if (!ok) return null;
    }
    showView('friends');
    return redeemFriendCode(code, options);
  }

  /* 2.1: friend requests – only the person who made the code answers. */
  function socialRequest(id) {
    return socialRt.requests.find((row) => row.from.id === id) || null;
  }

  async function acceptFriendRequest(id) {
    const data = await socialCall('POST', '/v1/friend/accept', { id });
    if (!data || !data.friend) {
      await refreshFriends({ quiet: true });
      return false;
    }
    toast(`${SOC.display(SOC.normalizeFriends({ me: data.friend }, Date.now()).me)} ist jetzt dein Freund.`);
    await refreshFriends({ quiet: true });
    return true;
  }

  async function declineFriendRequest(id, options = {}) {
    const request = socialRequest(id);
    if (!options.confirm && !(await askConfirm({ title: t('soc.declineTitle'), text: t('soc.declineText', { name: SOC.display(request && request.from) }), confirm: t('soc.decline') }))) return false;
    if (!(await socialCall('POST', '/v1/friend/decline', { id }))) return false;
    await refreshFriends({ quiet: true });
    return true;
  }

  async function withdrawFriendRequest(id) {
    if (!(await socialCall('POST', '/v1/friend/decline', { id, withdraw: true }))) return false;
    toast(t('tst.requestWithdrawn'));
    await refreshFriends({ quiet: true });
    return true;
  }

  /* S2: groups – invite code (G1-…), week cards that update themselves, shared playlist. */
  function socialGroup(gid) {
    return socialRt.groups.find((group) => group.id === gid) || null;
  }

  async function createSocialGroup(value) {
    const field = $('#social-group-name');
    const name = value != null ? value : field ? field.value : '';
    const check = await bridge.socialNameCheck(name);
    if (!check || !check.ok) {
      toast((check && check.reason) || 'Dieser Gruppenname geht nicht.');
      return null;
    }
    const data = await socialCall('POST', '/v1/group', { name: check.name });
    if (!data || !data.group) return null;
    if (field) {
      field.value = '';
      delete field.dataset.touched;
    }
    toast(`Gruppe „${data.group.name}“ erstellt – lade jetzt Leute mit einem Gruppencode ein.`);
    socialRt.lastWeek = null;
    await refreshFriends({ quiet: true });
    return data.group;
  }

  async function createGroupCode(gid) {
    const group = socialGroup(gid);
    const data = await socialCall('POST', '/v1/group/code', { group: gid });
    if (!data || !SOC.GROUP_CODE_RE.test(String(data.code || ''))) return null;
    const link = SOC.friendLink(data.code);
    socialRt.groupCodes[gid] = { code: data.code, link, expires: Number(data.expires) || 0 };
    renderFriends();
    const copied = await bridge.copyText(`🎧 Komm in meine CleanMusic-Gruppe „${group ? group.name : 'Gruppe'}“ (Code gilt 24 Stunden):\n${link}\n${data.code}`);
    toast(copied ? 'Gruppencode kopiert – in eure Gruppe schicken.' : 'Gruppencode erstellt.');
    return socialRt.groupCodes[gid];
  }

  async function joinGroupCode(text, options = {}) {
    const code = SOC.parseGroupCode(text);
    if (!code) {
      toast(t('tst.badGroupCode'));
      return null;
    }
    if (!socialAvailable()) {
      toast(t('soc.onlyDesktop'));
      return null;
    }
    if (!options.confirm) {
      const ok = await askConfirm({
        title: t('soc.joinGroupTitle'),
        text: t('soc.joinGroupText', { code }),
        confirm: t('soc.join'),
      });
      if (!ok) return null;
    }
    if (!socialLocal.enabled && !(await enableSocial({ confirm: options.confirm }))) return null;
    const data = await socialCall('POST', '/v1/group/join', { code });
    if (!data || !data.group) return null;
    const field = $('#social-group-code');
    if (field) {
      field.value = '';
      delete field.dataset.touched;
    }
    toast(data.already ? `Du bist schon in „${data.group.name}“.` : `Du bist jetzt in „${data.group.name}“.`);
    socialRt.lastWeek = null;
    await refreshFriends({ quiet: true });
    await socialTick();
    if (state.view !== 'friends') showView('friends');
    return data.group;
  }

  async function leaveSocialGroup(gid, options = {}) {
    const group = socialGroup(gid);
    if (!options.confirm && !(await askConfirm({ title: t('soc.leaveGroupTitle'), text: t('soc.leaveGroupText', { name: group ? group.name : t('soc.groupFallback'), owner: group && group.isOwner ? t('soc.leaveGroupOwner') : '' }), confirm: t('soc.leaveGroup') }))) return false;
    if (!(await socialCall('POST', '/v1/group/leave', { group: gid }))) return false;
    delete socialRt.groupCodes[gid];
    await refreshFriends({ quiet: true });
    return true;
  }

  async function kickGroupMember(gid, id, options = {}) {
    const group = socialGroup(gid);
    const member = group ? group.members.find((row) => row.id === id) : null;
    if (!options.confirm && !(await askConfirm({ title: t('soc.kickGroupTitle'), text: t('soc.kickGroupText', { name: SOC.display(member), group: group ? group.name : t('soc.groupFallback') }), confirm: t('soc.remove'), danger: true }))) return false;
    if (!(await socialCall('POST', '/v1/group/kick', { group: gid, id }))) return false;
    await refreshFriends({ quiet: true });
    return true;
  }

  async function addCurrentToGroup(gid) {
    const entry = currentItem();
    const ref = entry && window.CMShare ? window.CMShare.refOf(entry) : null;
    if (!ref) {
      toast(entry ? t('tst.cannotShare') : t('tst.noSong'));
      return false;
    }
    const data = await socialCall('POST', '/v1/group/track', { group: gid, ref });
    if (!data) return false;
    toast(data.already ? `„${ref.title}“ ist schon in der Gruppen-Playlist.` : `„${ref.title}“ ist jetzt in der Gruppen-Playlist.`);
    await refreshFriends({ quiet: true });
    return true;
  }

  async function removeGroupTrack(gid, rid) {
    if (!(await socialCall('POST', '/v1/group/track/remove', { group: gid, rid: Number(rid) }))) return false;
    await refreshFriends({ quiet: true });
    return true;
  }

  async function playGroupTrack(gid, rid) {
    const group = socialGroup(gid);
    const track = group ? group.tracks.find((row) => row.rid === Number(rid)) : null;
    if (!track) return false;
    toast(`„${track.ref.title}“ wird geladen …`);
    const entry = await findSharedEntry(track.ref);
    if (!entry) {
      toast('Der Song wurde nicht gefunden.');
      return false;
    }
    state.sharedList = [entry];
    playList('shared', 0);
    return true;
  }

  // The group playlist as an own playlist (titles are looked up like a shared playlist).
  async function importGroupPlaylist(gid) {
    const group = socialGroup(gid);
    if (!group || !group.tracks.length) {
      toast('Die Gruppen-Playlist ist noch leer.');
      return null;
    }
    toast(t('tst.groupImporting', { name: group.name }));
    const refs = group.tracks.slice().reverse();
    const found = new Array(refs.length).fill(null);
    let next = 0;
    const worker = async () => {
      while (next < refs.length) {
        const index = next;
        next += 1;
        found[index] = await findSharedEntry(refs[index].ref);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const entries = found.filter(Boolean);
    if (!entries.length) {
      toast('Keiner der Titel wurde gefunden.');
      return null;
    }
    const playlist = createPlaylist(uniquePlaylistName(group.name, 'Gruppen-Playlist'));
    addToPlaylist(playlist.id, entries, { quiet: true });
    openPlaylist(playlist.id);
    toast(t('tst.playlistImported', { name: playlist.name, found: entries.length, total: refs.length }));
    return { id: playlist.id, count: entries.length, total: refs.length };
  }

  function groupsPanelHtml() {
    const now = Date.now() + socialRt.skew;
    const groups = socialRt.groups
      .map((group) => {
        const open = socialRt.groupCodes[group.id];
        const code = open && open.expires > now ? open : null;
        const ranking = SOC.groupRanking(group.members)
          .map((row) => `<li class="${row.self ? 'self' : ''}">
            <span class="rv-rank">${row.rank}</span>
            <span class="rv-who"><strong>${esc(row.name)}${row.self ? ` ${t('soc.you')}` : ''}</strong> <span class="social-tag">· ${esc(row.tag)}</span>${row.owner ? ` <span class="chip">${t('soc.leads')}</span>` : ''}
              <small>${row.week
                ? t('soc.weekRow', {
                    secs: esc(hoursMinutes(row.week.secs)),
                    plays: row.week.plays.toLocaleString(CMI18n.locale()),
                    artists: row.week.artists.length ? ` · ${esc(row.week.artists[0])}` : '',
                  })
                : t('soc.noWeek')}</small></span>
            ${group.isOwner && !row.self ? `<button class="icon-btn small" data-social="group-kick" data-gid="${esc(group.id)}" data-id="${esc(row.id)}" title="${esc(t('soc.kickTitle'))}" aria-label="${esc(t('soc.removeName', { name: row.name }))}">×</button>` : ''}
          </li>`)
          .join('');
        const tracks = group.tracks
          .slice(0, 50)
          .map((track) => `<li class="social-friend">
            <button class="social-listen-play" data-social="group-play" data-gid="${esc(group.id)}" data-rid="${track.rid}" title="${esc(t('soc.play'))}"><strong>${esc(track.ref.title)}</strong><small>${track.ref.artist ? `${esc(track.ref.artist)} · ` : ''}${t('soc.byName', { name: esc(track.by.name) })}</small></button>
            ${group.isOwner || track.mine ? `<button class="icon-btn small" data-social="group-untrack" data-gid="${esc(group.id)}" data-rid="${track.rid}" title="${esc(t('soc.untrackTitle'))}" aria-label="${esc(t('soc.remove'))}">×</button>` : ''}
          </li>`)
          .join('');
        const week = socialRt.groupWeek.replace(/^(\d{4})-W0?(\d+)$/, CMI18n.lang() === 'en' ? 'Wk $2/$1' : 'KW $2/$1');
        return `<div class="social-group" data-group="${esc(group.id)}">
          <div class="home-section-head"><h4>${esc(group.name)} <span class="muted small">· ${group.members.length}/30</span></h4>
            <span class="social-friend-actions">
              <button class="btn ghost small" data-social="group-code" data-gid="${esc(group.id)}">${t('soc.inviteGroup')}</button>
              <button class="btn ghost small" data-social="group-leave" data-gid="${esc(group.id)}">${t('soc.leaveGroup')}</button>
            </span></div>
          ${code ? `<p class="small">${t('soc.groupCode', { code: esc(code.code), link: esc(code.link) })}</p>` : ''}
          <h5>${t('soc.thisWeek')}${week ? ` · ${esc(week)}` : ''}</h5>
          <ol class="rv-group-list">${ranking}</ol>
          <div class="home-section-head"><h5>${t('soc.groupPlaylist', { count: group.tracks.length })}</h5>
            <span class="social-friend-actions">
              <button class="btn ghost small" data-social="group-add" data-gid="${esc(group.id)}">${t('soc.addCurrent')}</button>
              ${group.tracks.length ? `<button class="btn ghost small" data-social="group-import" data-gid="${esc(group.id)}">${t('soc.importPlaylist')}</button>` : ''}
            </span></div>
          <ul class="social-list">${tracks || `<li class="muted small">${t('soc.groupEmpty')}</li>`}</ul>
        </div>`;
      })
      .join('');
    return `<div class="panel social-groups">
        <h3>${t('soc.groups')}</h3>
        <p class="muted small">${t('soc.groupsHint')}</p>
        ${groups}
        <div class="rv-group-row" style="margin-top:10px">
          <input id="social-group-name" type="text" maxlength="20" placeholder="${esc(t('soc.newGroupPlaceholder'))}" spellcheck="false" />
          <button class="btn ghost small" data-social="group-create">${t('soc.createGroup')}</button>
        </div>
        <div class="rv-group-row">
          <input id="social-group-code" type="text" placeholder="${esc(t('soc.groupCodePlaceholder'))}" spellcheck="false" />
          <button class="btn ghost small" data-social="group-join">${t('soc.join')}</button>
        </div>
      </div>`;
  }

  function socialFriend(id) {
    const request = socialRequest(id);
    return socialRt.friends.find((friend) => friend.id === id) || socialRt.blocked.find((friend) => friend.id === id) || (request && request.from) || null;
  }

  // "⋯" per friend or request: the shared popover (#ctx-menu), items are data-social buttons.
  function openFriendMenu(anchor, id, kind) {
    const who = socialFriend(id);
    if (!who) return;
    hideMenus();
    const menu = $('#ctx-menu');
    const item = (action, text, extra = '') => `<button class="service-menu-item${extra}" data-social="${action}" data-id="${esc(id)}"><span class="menu-text">${text}</span></button>`;
    const friend = kind === 'friend' ? socialRt.friends.find((row) => row.id === id) : null;
    menu.innerHTML = `<div class="service-menu-label">${esc(SOC.display(who))}</div>
      ${friend && friend.activity ? item('play', `„${esc(friend.activity.ref.title)}“ abspielen`) + '<div class="menu-sep"></div>' : ''}
      ${friend ? item('remove', 'Aus Freunden entfernen') : ''}
      ${kind === 'request' ? item('accept', 'Annehmen') + item('decline', 'Ablehnen') + '<div class="menu-sep"></div>' : ''}
      ${item('block', 'Blockieren')}
      ${item('report', 'Melden …', ' danger')}`;
    positionMenu(menu, anchor);
  }

  async function playFriend(id) {
    const friend = socialFriend(id);
    if (!friend || !friend.activity) {
      toast(t('tst.friendSilent'));
      return false;
    }
    const ref = friend.activity.ref;
    toast(`„${ref.title}“ wird geladen …`);
    const entry = await findSharedEntry(ref);
    if (!entry) {
      toast('Der Song wurde nicht gefunden.');
      return false;
    }
    state.sharedList = [entry];
    playList('shared', 0);
    return true;
  }

  async function reactToFriend(id, emoji) {
    if (!SOC.EMOJIS.includes(emoji)) return false;
    const ok = await socialCall('POST', '/v1/react', { to: id, emoji });
    if (ok) toast(t('soc.reactionSent', { emoji, name: SOC.display(socialFriend(id)) }));
    return Boolean(ok);
  }

  async function removeFriend(id, options = {}) {
    const friend = socialFriend(id);
    if (!options.confirm && !(await askConfirm({ title: t('soc.removeFriendTitle'), text: t('soc.removeFriendText', { name: SOC.display(friend) }), confirm: t('soc.remove') }))) return false;
    if (!(await socialCall('POST', '/v1/friend/remove', { id }))) return false;
    await refreshFriends({ quiet: true });
    return true;
  }

  async function blockFriend(id, options = {}) {
    const friend = socialFriend(id);
    if (!options.confirm && !(await askConfirm({ title: t('soc.blockTitle'), text: t('soc.blockText', { name: SOC.display(friend) }), confirm: t('soc.block'), danger: true }))) return false;
    if (!(await socialCall('POST', '/v1/block', { id, block: true }))) return false;
    toast(t('soc.blockedToast', { name: SOC.display(friend) }));
    await refreshFriends({ quiet: true });
    return true;
  }

  async function unblockFriend(id) {
    if (!(await socialCall('POST', '/v1/block', { id, block: false }))) return false;
    await refreshFriends({ quiet: true });
    return true;
  }

  async function reportFriend(id, options = {}) {
    const friend = socialFriend(id);
    let reason = options.reason;
    let alsoBlock = Boolean(options.block);
    if (!reason) {
      const ok = await openDialog({
        title: t('soc.reportTitle', { name: SOC.display(friend) }),
        input: false,
        confirm: t('soc.report'),
        danger: true,
        html: `<div class="social-report">${SOC.reportReasons().map((item, index) => `<label><input type="radio" name="social-reason" value="${item.id}" ${index ? '' : 'checked'} /> ${esc(item.label)}</label>`).join('')}
          <label><input type="checkbox" id="social-report-block" checked /> ${t('soc.reportBlock')}</label>
          <p class="muted small">${t('soc.reportNote')}</p></div>`,
      });
      if (!ok) return false;
      const picked = document.querySelector('input[name="social-reason"]:checked');
      const block = document.getElementById('social-report-block');
      reason = picked ? picked.value : 'other';
      alsoBlock = Boolean(block && block.checked);
    }
    if (!(await socialCall('POST', '/v1/report', { id, reason }))) return false;
    toast('Danke – die Meldung ist eingegangen.');
    if (alsoBlock) await blockFriend(id, { confirm: true });
    return true;
  }

  async function deleteSocialAccount(options = {}) {
    if (!options.confirm && !(await askConfirm({ title: t('soc.deleteTitle'), text: t('soc.deleteText'), confirm: t('soc.deleteConfirm'), danger: true }))) return false;
    if (!(await socialCall('DELETE', '/v1/account', null))) return false;
    stopSocialTimers();
    roomForget();
    socialLocal = SOC.normalizeState({});
    persistSocial();
    Object.assign(socialRt, { me: null, friends: [], reactions: [], blocked: [], requests: [], sent: [], features: { requests: false, presence: false }, onlineSeen: null, onlineNotified: {}, requestIds: null, code: null, last: null, nameMsg: '', loaded: 0, groupsLoaded: 0, groups: [], groupWeek: '', groupCodes: {}, lastWeek: null });
    await refreshSocialInfo();
    renderFriends();
    renderHomeFriends();
    updateFriendsCount();
    toast(t('tst.accountDeleted'));
    return true;
  }

  async function saveSocialServer(value) {
    const field = $('#social-server');
    const info = await bridge.socialServerSet(value != null ? value : field ? field.value : '');
    if (!info) return null;
    if (info.error) toast(info.message);
    else if (!info.cancelled) {
      toast(info.custom ? `Eigener Social-Server: ${info.server}` : info.server ? 'Social nutzt den CleanMusic-Server.' : 'Social-Server entfernt.');
      if (!info.registered && socialLocal.enabled) {
        socialLocal.enabled = false;
        persistSocial();
        stopSocialTimers();
      }
    }
    socialRt.info = info;
    renderFriends();
    return info;
  }

  function updateFriendsCount() {
    const nav = $('#nav-friends');
    // Until a Social server is live (none built in, none entered) "Freunde"
    // stays out of the sidebar – the view itself still works once one is set.
    if (nav) nav.hidden = !socialAvailable() || !(socialRt.info && socialRt.info.server);
    const count = $('#friends-count');
    if (!count) return;
    const live = socialLocal.enabled ? SOC.listening(socialRt.friends, Date.now(), socialRt.skew).length : 0;
    const badge = SOC.navBadge(socialLocal.enabled ? socialRt.requests : [], live);
    count.textContent = badge.text;
    count.title = badge.title;
    count.classList.toggle('requests', badge.kind === 'requests');
  }

  function socialAvatar(person, status) {
    const letters = String((person && person.name) || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase() || '?';
    return `<span class="social-avatar" aria-hidden="true">${esc(letters)}${status ? `<i class="social-dot ${status}"></i>` : ''}</span>`;
  }

  function socialCoverHtml(ref) {
    const id = SOC.coverId(ref);
    const url = socialCovers.get(id);
    if (url === undefined) queueCover(id, ref);
    return `<span class="social-cover${url ? ' has-cover' : ''}" data-cover="${id}" aria-hidden="true">${url ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" />` : '<span class="social-cover-note">♪</span>'}</span>`;
  }

  function queueCover(id, ref) {
    if (socialCovers.has(id) || coverPending.has(id)) return;
    coverPending.add(id);
    coverQueue.push({ id, ref });
    pumpCovers();
  }

  // At most two lookups at a time; every result (also "nothing") is kept for this session.
  function pumpCovers() {
    while (coverBusy < 2 && coverQueue.length) {
      const { id, ref } = coverQueue.shift();
      coverBusy += 1;
      resolveCover(ref)
        .catch(() => '')
        .then((url) => {
          socialCovers.set(id, url || '');
          if (socialCovers.size > 200) socialCovers.delete(socialCovers.keys().next().value);
          paintCover(id, url);
        })
        .finally(() => {
          coverBusy -= 1;
          coverPending.delete(id);
          pumpCovers();
        });
    }
  }

  async function resolveCover(ref) {
    const source = SOC.coverSource(ref);
    if (!source) return '';
    if (source.type === 'image') return SOC.safeImage(source.url);
    if (source.type === 'link' && bridge.requestLink) {
      const result = await bridge.requestLink(source.url);
      return SOC.safeImage(result && result.track && result.track.artwork);
    }
    if (source.type === 'search' && source.query && bridge.searchCatalog) {
      const result = await bridge.searchCatalog(source.query);
      return SOC.pickCover(result && result.tracks, ref);
    }
    return '';
  }

  // Fill covers that arrive later in place – no full redraw.
  function paintCover(id, url) {
    if (!url) return;
    document.querySelectorAll(`.social-cover[data-cover="${id}"]`).forEach((node) => {
      node.classList.add('has-cover');
      node.innerHTML = `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" />`;
    });
  }

  function socialMotionOk() {
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return !reduced && document.documentElement.dataset.perf !== 'saver';
  }

  // A sent reaction rises from its button (skipped with reduced motion / Sparmodus).
  function socialFly(anchor, emoji) {
    if (!anchor || !socialMotionOk()) return;
    const rect = anchor.getBoundingClientRect();
    const node = document.createElement('span');
    node.className = 'social-fly';
    node.textContent = emoji;
    node.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    node.style.top = `${Math.round(rect.top)}px`;
    document.body.appendChild(node);
    const done = () => node.remove();
    node.addEventListener('animationend', done, { once: true });
    setTimeout(done, 1600);
  }

  const SOCIAL_EQ = '<span class="social-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';

  // Home: a compact row with a small cover. Friends view: a big card with cover,
  // "Mithören" and the fixed reactions. Shown is only what the activity says:
  // title, artist, when it was last reported – no progress, no guessed start.
  function socialListenCard(friend, compact, fresh) {
    const act = friend.activity;
    const ago = SOC.ago(act.at, Date.now() + socialRt.skew);
    const emojis = SOC.EMOJIS.map((emoji) => `<button class="social-emoji" data-social="react" data-id="${esc(friend.id)}" data-emoji="${esc(emoji)}" title="${esc(t('soc.reactWith', { emoji }))}" aria-label="${esc(t('soc.reactWith', { emoji }))}">${emoji}</button>`).join('');
    if (compact) {
      return `<div class="social-listen compact">
        <button class="social-listen-play" data-social="play" data-id="${esc(friend.id)}" title="${esc(t('soc.playSong'))}">
          ${socialCoverHtml(act.ref)}
          <span class="social-listen-text">
            <span class="social-who">${esc(friend.name)} <span class="social-tag">· ${esc(friend.tag)}</span>${act.playing ? SOCIAL_EQ : ''}</span>
            <strong>${esc(act.ref.title)}</strong>
            <small>${act.ref.artist ? `${esc(act.ref.artist)} · ` : ''}<span data-ago="${act.at}">${esc(ago)}</span></small>
          </span>
        </button>
        <div class="social-emojis">${emojis}</div>
      </div>`;
    }
    return `<article class="social-listen social-card${fresh ? ' is-new' : ''}" data-card="${esc(friend.id)}">
        <button class="social-card-cover" data-social="play" data-id="${esc(friend.id)}" title="${esc(t('soc.listenAlongAction', { title: act.ref.title }))}" aria-label="${esc(t('soc.listenAlongAria', { title: act.ref.title }))}">
          ${socialCoverHtml(act.ref)}
          <span class="social-card-badge">${act.playing ? `${SOCIAL_EQ} ${t('soc.hearingNow')}` : t('soc.lastHeard')}</span>
          <span class="social-card-play" aria-hidden="true">${ICONS.play || '▶'}</span>
        </button>
        <div class="social-card-body">
          <div class="social-card-who">
            ${socialAvatar(friend, 'listening')}
            <span class="social-card-name"><strong>${esc(friend.name)}</strong> <span class="social-tag">· ${esc(friend.tag)}</span><small title="${esc(t('soc.lastReported'))}" data-ago="${act.at}">${esc(ago)}</small></span>
            <button class="icon-btn small social-more" data-social="menu" data-kind="friend" data-id="${esc(friend.id)}" title="${esc(t('soc.more'))}" aria-label="${esc(t('soc.moreAbout', { name: friend.name }))}">⋯</button>
          </div>
          <strong class="social-card-title" title="${esc(act.ref.title)}">${esc(act.ref.title)}</strong>
          <span class="social-card-artist">${esc(act.ref.artist || '\u00a0')}</span>
          <div class="social-card-actions">
            <button class="btn primary small" data-social="play" data-id="${esc(friend.id)}">${t('soc.listenAlong')}</button>
            <div class="social-emojis">${emojis}</div>
          </div>
        </div>
      </article>`;
  }

  function renderHomeFriends() {
    const host = $('#home-friends');
    if (!host) return;
    const live = socialLocal.enabled && SOC ? SOC.listening(socialRt.friends, Date.now(), socialRt.skew) : [];
    host.hidden = !live.length;
    host.innerHTML = live.length
      ? `<div class="home-section-head">
          <div class="home-section-title"><h2>${t('soc.homeTitle')}</h2><span class="muted small">${t('soc.homeHint')}</span></div>
          <button class="btn ghost small" data-social="open">${t('soc.allFriends')}</button>
        </div>
        <div class="social-listen-row">${live.slice(0, 8).map((friend) => socialListenCard(friend, true)).join('')}</div>`
      : '';
  }

  function renderFriends() {
    const host = $('#view-friends');
    if (!host) return;
    const keep = {};
    ['social-name', 'social-redeem', 'social-server', 'social-group-name', 'social-group-code', 'social-room-code', 'social-room-add'].forEach((id) => {
      const field = document.getElementById(id);
      if (field && field.dataset.touched) keep[id] = field.value;
    });
    const focused = document.activeElement && document.activeElement.id;
    host.innerHTML = friendsHtml();
    if (socialLocal.enabled && SOC) {
      socialFx.cards = new Set(SOC.listening(socialRt.friends, Date.now(), socialRt.skew).map(SOC.cardKey));
      socialFx.requests = new Set(socialRt.requests.map((row) => row.from.id));
      socialFx.reactionsAt = socialRt.reactions.reduce((max, row) => Math.max(max, row.at), Math.max(0, socialFx.reactionsAt));
    }
    Object.entries(keep).forEach(([id, value]) => {
      const field = document.getElementById(id);
      if (field) {
        field.value = value;
        field.dataset.touched = '1';
      }
    });
    if (focused && keep[focused] != null) {
      const field = document.getElementById(focused);
      if (field) field.focus();
    }
    updateFriendsCount();
  }

  function friendsHtml() {
    const info = socialRt.info || {};
    const head = `<div class="page-head"><div><div class="eyebrow">${t('soc.eyebrow')}</div><h2>${t('soc.title')}</h2>
      <p>${t('soc.headText')}</p></div></div>`;
    if (!socialAvailable()) {
      return `<div class="page narrow social-page">${head}<div class="panel"><p>${t('soc.onlyDesktop')}</p></div></div>`;
    }
    // Normal case: the built-in CleanMusic server, nothing to set. The address
    // field is only for developers (own worker / local test) and stays folded.
    const hostOf = (url) => String(url || '').replace(/^https?:\/\//, '');
    const serverStatus = info.custom
      ? `<p class="social-server-status custom">${t('soc.customServer', { host: esc(hostOf(info.server)) })}</p>
        <p class="muted small">${t('soc.customText')}${
          info.defaultServer
            ? ` <button class="btn ghost small" data-social="server-reset">${t('soc.backToServer')}</button>`
            : ''
        }</p>`
      : info.server
        ? `<p class="social-server-status ok">${t('soc.connected', { host: esc(hostOf(info.server)) })}</p>
        <p class="muted small">${t('soc.nothingToSet')}</p>`
        : '';
    const serverPanel = `<div class="panel advanced-only social-server-panel">
        <h3>${t('soc.serverPanel')}</h3>
        ${serverStatus}
        <details class="social-server-custom"${info.custom || !info.server ? ' open' : ''}>
          <summary>${t('soc.developer')}</summary>
          <p class="muted small">${t('soc.developerText', {
            reset: info.defaultServer ? t('soc.developerReset') : '',
          })}</p>
          <div class="rv-group-row">
            <input id="social-server" type="url" placeholder="https://mein-server.example.workers.dev" value="${esc(info.custom ? info.server : '')}" spellcheck="false" />
            <button class="btn ghost small" data-social="server">${t('soc.save')}</button>
          </div>
        </details>
      </div>`;
    if (!info.server) {
      return `<div class="page narrow social-page">${head}
        <div class="panel"><h3>${t('soc.noServerTitle')}</h3><p>${t('soc.noServerText')}</p></div>
        ${serverPanel.replace('advanced-only ', '')}</div>`;
    }
    if (!socialLocal.enabled) {
      return `<div class="page narrow social-page">${head}
        <div class="panel social-intro">
          <h3>${t('soc.enable')}</h3>
          ${socialIntroHtml(info.server.replace(/^https?:\/\//, ''))}
          <div class="row" style="margin-top:12px">
            <button class="btn primary" data-social="enable" ${socialRt.busy ? 'disabled' : ''}>${
              socialRt.busy === 'setup' ? t('soc.enableBusy') : t('soc.enable')
            }</button>
            ${info.registered ? `<button class="btn ghost small danger" data-social="delete">${t('soc.delete')}</button>` : ''}
          </div>
        </div>
        ${serverPanel}</div>`;
    }
    const me = socialRt.me;
    const now = Date.now() + socialRt.skew;
    const live = SOC.listening(socialRt.friends, Date.now(), socialRt.skew);
    const sorted = SOC.sortFriends(socialRt.friends, Date.now(), socialRt.skew);
    const statusOf = (friend) => SOC.friendStatus(friend, Date.now(), socialRt.skew);
    const nameLocked = me && me.nameChangeAt > now;
    const code = socialRt.code && socialRt.code.expires > now ? socialRt.code : null;
    const tag = (person) => `<span class="social-tag">· ${esc(person.tag)}</span>`;
    const more = (person, kind) => `<button class="icon-btn small social-more" data-social="menu" data-kind="${kind}" data-id="${esc(person.id)}" title="${esc(t('soc.more'))}" aria-label="${esc(t('soc.moreAbout', { name: person.name }))}">⋯</button>`;

    const freshRequests = new Set(SOC.freshKeys(socialFx.requests, socialRt.requests.map((row) => row.from.id)));
    const requestRows = socialRt.requests.map((request) => `<li class="social-friend social-request${freshRequests.has(request.from.id) ? ' is-new' : ''}">
        ${socialAvatar(request.from)}
        <span class="social-friend-name"><strong>${esc(request.from.name)}</strong> ${tag(request.from)}
          <small>${t('soc.wantsFriend')} · <span data-ago="${request.at}">${esc(SOC.ago(request.at, now))}</span></small></span>
        <span class="social-friend-actions">
          <button class="btn primary small" data-social="accept" data-id="${esc(request.from.id)}">${t('soc.accept')}</button>
          <button class="btn ghost small" data-social="decline" data-id="${esc(request.from.id)}">${t('soc.decline')}</button>
          ${more(request.from, 'request')}
        </span>
      </li>`).join('');
    const requestsPanel = requestRows
      ? `<div class="panel social-requests">
          <h3>${t('soc.requests')} <span class="social-count">${socialRt.requests.length}</span></h3>
          <p class="muted small">${t('soc.requestsHint')}</p>
          <ul class="social-list">${requestRows}</ul>
        </div>`
      : '';

    // 2.1.1: who is listening gets a big card; everyone else a compact row (online first).
    const freshCards = new Set(SOC.freshKeys(socialFx.cards, live.map(SOC.cardKey)));
    const livePanel = live.length
      ? `<div class="panel social-live">
          <div class="home-section-head"><h3><span class="social-live-dot" aria-hidden="true"></span>${t('soc.listening')} <span class="muted small">· ${live.length}</span></h3>
            <span class="muted small">${t('soc.listenHint')}</span></div>
          <div class="social-cards">${live.map((friend) => socialListenCard(friend, false, freshCards.has(SOC.cardKey(friend)))).join('')}</div>
        </div>`
      : '';
    const others = sorted.filter((friend) => statusOf(friend) !== 'listening');
    const onlineCount = others.filter((friend) => statusOf(friend) === 'online').length;
    const friendRows = !socialRt.friends.length
      ? `<li class="muted small social-empty">${t('soc.noFriends')}</li>`
      : others
          .map((friend) => {
            const status = statusOf(friend);
            return `<li class="social-friend compact ${status}">
            ${socialAvatar(friend, status)}
            <span class="social-friend-name"><strong>${esc(friend.name)}</strong> ${tag(friend)}${status === 'online' ? '<small>online</small>' : ''}</span>
            <span class="social-friend-actions">${more(friend, 'friend')}</span>
          </li>`;
          })
          .join('') || `<li class="muted small social-empty">${t('soc.allListening')}</li>`;
    const quiet = socialRt.friends.length && !live.length
      ? `<p class="muted small">${t('soc.nobody')}</p>`
      : '';

    const sentRows = socialRt.sent.map((row) => `<li class="social-friend compact">${socialAvatar(row.to)}
        <span class="social-friend-name"><strong>${esc(row.to.name)}</strong> ${tag(row.to)}<small>${t('soc.awaiting')} · ${esc(SOC.expiresIn(row.expires, now))}</small></span>
        <span class="social-friend-actions"><button class="btn ghost small" data-social="withdraw" data-id="${esc(row.to.id)}">${t('soc.withdraw')}</button></span></li>`).join('');
    const reactions = socialRt.reactions.slice(0, 12).map((reaction) => `<li class="social-reaction${socialFx.reactionsAt >= 0 && reaction.at > socialFx.reactionsAt ? ' is-new' : ''}"><span class="social-big-emoji">${reaction.emoji}</span> <strong>${esc(reaction.from.name)}</strong> ${tag(reaction.from)}${reaction.title ? t('soc.aboutTitle', { title: esc(reaction.title) }) : ''} <small class="muted" data-ago="${reaction.at}">${esc(SOC.ago(reaction.at, now))}</small></li>`).join('');
    const blocked = socialRt.blocked.map((person) => `<li class="social-friend"><span class="social-friend-name"><strong>${esc(person.name)}</strong> ${tag(person)}</span>
        <span class="social-friend-actions"><button class="btn ghost small" data-social="unblock" data-id="${esc(person.id)}">${t('soc.unblock')}</button></span></li>`).join('');
    const chip = (on, yes, no) => `<span class="chip social-chip${on ? ' on' : ''}">${on ? yes : no}</span>`;
    const presenceNote = socialRt.features.presence ? '' : ` <em>${t('soc.presenceOld').trim()}</em>`;
    return `<div class="page narrow social-page">${head}
      <div class="panel social-me-bar">
        ${me ? socialAvatar(me, socialLocal.showOnline ? 'online' : '') : ''}
        <div class="social-me-text">
          <div class="social-me">${me ? `<strong>${esc(me.name)}</strong> ${tag(me)}${me.random ? ` <span class="chip">${t('soc.randomName')}</span>` : ''}` : `<span class="muted">${t('soc.loading')}</span>`}</div>
          <div class="social-chips">${chip(socialLocal.showActivity, t('soc.activityVisible'), t('soc.activityPrivate'))}${chip(socialLocal.showOnline, t('soc.onlineVisible'), t('soc.onlineHidden'))}</div>
        </div>
        <div class="social-me-actions">
          <button class="btn primary small" data-social="code">${t('soc.invite')}</button>
          <button class="btn ghost small" data-social="goto-settings">${t('soc.settings')}</button>
        </div>
      </div>

      ${requestsPanel}

      ${livePanel}

      ${reactions ? `<div class="panel social-reactions"><h3>${t('soc.reactionsTitle')}</h3><ul class="social-list">${reactions}</ul></div>` : ''}

      <div class="panel social-all">
        <div class="home-section-head"><h3>${t('soc.friendsCount', { count: socialRt.friends.length })}${
          onlineCount ? ` <span class="chip social-chip on">${t('soc.onlineCount', { count: onlineCount })}</span>` : ''
        }</h3><button class="btn ghost small" data-social="refresh">${t('soc.refresh')}</button></div>
        ${quiet}
        <ul class="social-list">${friendRows}</ul>
        ${socialRt.error ? `<p class="muted small">${esc(socialRt.error)}</p>` : ''}
      </div>

      <div class="panel" id="social-add">
        <h3>${t('soc.addTitle')}</h3>
        <p class="muted small">${t('soc.addHint')}</p>
        <div class="row">
          <button class="btn primary small" data-social="code">${t('soc.createCode')}</button>
          ${code ? `<button class="btn ghost small" data-social="copy-code">${t('soc.copyCode')}</button><button class="btn ghost small" data-social="revoke">${t('soc.revoke')}</button>` : ''}
        </div>
        ${code ? `<div class="social-code">${code.qr ? `<img src="${esc(code.qr)}" alt="${esc(t('soc.qrAlt'))}" width="132" height="132" />` : ''}
          <div><strong class="social-code-text">${esc(code.code)}</strong><p class="small"><a href="${esc(code.link)}" target="_blank" rel="noreferrer">${esc(code.link)}</a></p>
          <p class="muted small">${t('soc.validUntil', {
            time: esc(new Date(code.expires).toLocaleString(CMI18n.locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' })),
          })}${code.requests ? '' : t('soc.noRequestsYet')}</p></div></div>` : ''}
        <div class="rv-group-row" style="margin-top:10px">
          <input id="social-redeem" type="text" placeholder="${esc(t('soc.redeemPlaceholder'))}" spellcheck="false" />
          <button class="btn ghost small" data-social="redeem">${t('soc.redeem')}</button>
        </div>
        ${sentRows ? `<h4 class="social-sub">${t('soc.sentTitle')}</h4><ul class="social-list">${sentRows}</ul>` : ''}
      </div>

      ${roomPanelHtml()}

      ${groupsPanelHtml()}

      <div class="panel social-me-panel" id="social-settings">
        <h3>${t('soc.youPrivacy')}</h3>
        <p class="muted small">${t('soc.privacyHint')}</p>
        <div class="rv-group-row">
          <input id="social-name" type="text" maxlength="20" placeholder="${esc(t('soc.namePlaceholder'))}" spellcheck="false" ${nameLocked ? 'disabled' : ''} />
          <button class="btn primary small" data-social="name" ${nameLocked ? 'disabled' : ''}>${t('soc.save')}</button>
          <button class="btn ghost small" data-social="random">${t('soc.newRandom')}</button>
        </div>
        <p class="muted small" id="social-name-msg">${esc(
          socialRt.nameMsg ||
            (nameLocked
              ? t('soc.nameLocked', {
                  time: new Date(me.nameChangeAt).toLocaleString(CMI18n.locale(), {
                    weekday: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                })
              : t('soc.nameHint'))
        )}</p>
        <label class="toggle-row">
          <span><strong>${t('soc.showActivityTitle')}</strong><small>${t('soc.showActivityText')}</small></span>
          <input type="checkbox" id="social-show-activity" ${socialLocal.showActivity ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <span><strong>${t('soc.showOnlineTitle')}</strong><small>${t('soc.showOnlineText', {
            note: presenceNote,
          })}</small></span>
          <input type="checkbox" id="social-show-online" ${socialLocal.showOnline ? 'checked' : ''} ${socialRt.features.presence ? '' : 'disabled'} />
        </label>
        <label class="toggle-row">
          <span><strong>${t('soc.onlineToastsTitle')}</strong><small>${t('soc.onlineToastsText')}</small></span>
          <input type="checkbox" id="social-online-toasts" ${socialLocal.onlineToasts ? 'checked' : ''} />
        </label>
      </div>

      ${blocked ? `<div class="panel"><h3>${t('soc.blocked')}</h3><ul class="social-list">${blocked}</ul></div>` : ''}

      <div class="panel">
        <h3>${t('soc.account')}</h3>
        <p class="muted small">${t('soc.accountText', { server: esc(info.server) })} <a href="${SOCIAL_PRIVACY_URL}" target="_blank" rel="noreferrer">${t('soc.privacyLink')}</a></p>
        <div class="row">
          <button class="btn ghost small" data-social="disable">${t('soc.disable')}</button>
          <button class="btn ghost small danger" data-social="delete">${t('soc.delete')}</button>
        </div>
      </div>
      ${serverPanel}
    </div>`;
  }

  let socialNameTimer = 0;
  function wireSocial() {
    // Live effects pause while the window is hidden; broken covers fall back to the gradient.
    document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('doc-hidden', document.hidden));
    document.addEventListener('error', (event) => {
      const img = event.target;
      const node = img && img.tagName === 'IMG' && img.parentElement;
      if (!node || !node.classList.contains('social-cover')) return;
      socialCovers.set(node.dataset.cover, '');
      node.classList.remove('has-cover');
      node.innerHTML = '<span class="social-cover-note">♪</span>';
    }, true);
    document.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-social]');
      if (!button || button.disabled) return;
      const id = button.dataset.id || '';
      if (button.closest('#ctx-menu')) hideMenus();
      switch (button.dataset.social) {
        case 'menu':
          // The global popover handler would close the menu right away.
          event.stopImmediatePropagation();
          openFriendMenu(button, id, button.dataset.kind || 'friend');
          break;
        case 'accept':
          acceptFriendRequest(id);
          break;
        case 'decline':
          declineFriendRequest(id);
          break;
        case 'withdraw':
          withdrawFriendRequest(id);
          break;
        case 'goto-settings': {
          const panel = $('#social-settings');
          if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        }
        case 'open':
          showView('friends');
          break;
        case 'enable':
          enableSocial();
          break;
        case 'disable':
          disableSocial();
          break;
        case 'name':
          saveSocialName();
          break;
        case 'random':
          randomSocialName();
          break;
        case 'code':
          createFriendCode();
          break;
        case 'copy-code':
          if (socialRt.code) toast((await bridge.copyText(`${socialRt.code.link}\n${socialRt.code.code}`)) ? t('tst.friendCodeCopied') : t('tst.copyNotPossible'));
          break;
        case 'revoke':
          if (await socialCall('POST', '/v1/friend-code', { revoke: true })) {
            socialRt.code = null;
            toast(t('tst.codesRevoked'));
            renderFriends();
          }
          break;
        case 'redeem': {
          const field = $('#social-redeem');
          redeemFriendCode(field ? field.value : '');
          break;
        }
        case 'refresh':
          refreshFriends();
          break;
        case 'play':
          playFriend(id);
          break;
        case 'react':
          socialFly(button, button.dataset.emoji);
          reactToFriend(id, button.dataset.emoji);
          break;
        case 'remove':
          removeFriend(id);
          break;
        case 'block':
          blockFriend(id);
          break;
        case 'unblock':
          unblockFriend(id);
          break;
        case 'report':
          reportFriend(id);
          break;
        case 'delete':
          deleteSocialAccount();
          break;
        case 'server':
          saveSocialServer();
          break;
        case 'server-reset':
          saveSocialServer('');
          break;
        case 'group-create':
          createSocialGroup();
          break;
        case 'group-join': {
          const field = $('#social-group-code');
          joinGroupCode(field ? field.value : '');
          break;
        }
        case 'group-code':
          createGroupCode(button.dataset.gid);
          break;
        case 'group-leave':
          leaveSocialGroup(button.dataset.gid);
          break;
        case 'group-kick':
          kickGroupMember(button.dataset.gid, id);
          break;
        case 'group-add':
          addCurrentToGroup(button.dataset.gid);
          break;
        case 'group-play':
          playGroupTrack(button.dataset.gid, button.dataset.rid);
          break;
        case 'group-untrack':
          removeGroupTrack(button.dataset.gid, button.dataset.rid);
          break;
        case 'group-import':
          importGroupPlaylist(button.dataset.gid);
          break;
        case 'room-create':
          createRoom();
          break;
        case 'room-join': {
          const field = $('#social-room-code');
          joinRoomCode(field ? field.value : '');
          break;
        }
        case 'room-copy':
          if (roomLocal.code) toast((await bridge.copyText(roomInviteText(roomLocal.code))) ? t('tst.inviteCopied') : t('tst.copyNotPossible'));
          break;
        case 'room-leave':
          leaveRoom();
          break;
        case 'room-close':
          leaveRoom({ close: true });
          break;
        case 'room-kick':
          kickRoomMember(id);
          break;
        case 'room-react':
          reactInRoom(button.dataset.emoji);
          break;
        case 'room-follow':
          followRoomAgain();
          break;
        case 'room-retry':
          retryRoomTitle();
          break;
        case 'room-jam':
          toggleRoomJam(button.dataset.on === '1');
          break;
        case 'room-add': {
          const field = $('#social-room-add');
          addRoomQueue(field ? field.value : '');
          break;
        }
        case 'room-add-current':
          addRoomQueue('');
          break;
        case 'room-unqueue':
          removeRoomQueue(button.dataset.rid);
          break;
        case 'room-jam-clear':
          bridge.socialRoom('send', { t: 'queue-clear' });
          break;
        case 'room-connect':
          if (roomRt.room) roomEnter({ id: roomRt.room.id, host: roomRt.room.host, members: roomRt.room.members, state: roomRt.state });
          break;
        default:
          break;
      }
    });
    document.addEventListener('input', (event) => {
      const field = event.target;
      if (!field || !['social-name', 'social-redeem', 'social-server', 'social-group-name', 'social-group-code', 'social-room-code', 'social-room-add'].includes(field.id)) return;
      field.dataset.touched = '1';
      if (field.id !== 'social-name' || !bridge.socialNameCheck) return;
      clearTimeout(socialNameTimer);
      socialNameTimer = setTimeout(async () => {
        const message = $('#social-name-msg');
        if (!message || !field.value.trim()) return;
        const check = await bridge.socialNameCheck(field.value);
        message.textContent = check && check.ok ? t('soc.nameOk', { name: check.name }) : (check && check.reason) || '';
      }, 250);
    });
    document.addEventListener('change', (event) => {
      if (event.target && event.target.id === 'social-show-activity') setShowActivity(event.target.checked);
      if (event.target && event.target.id === 'social-show-online') setShowOnline(event.target.checked);
      if (event.target && event.target.id === 'social-online-toasts') setOnlineToasts(event.target.checked);
      if (event.target && event.target.id === 'social-room-noauto') setRoomNoAuto(event.target.checked);
      if (event.target && event.target.id === 'social-room-preview') setRoomPreviewOnly(event.target.checked);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !event.target) return;
      if (event.target.id === 'social-redeem') redeemFriendCode(event.target.value);
      if (event.target.id === 'social-room-add') addRoomQueue(event.target.value);
      if (event.target.id === 'social-name') saveSocialName();
      if (event.target.id === 'social-group-code') joinGroupCode(event.target.value);
      if (event.target.id === 'social-group-name') createSocialGroup();
      if (event.target.id === 'social-room-code') joinRoomCode(event.target.value);
    });
  }

  async function initSocial() {
    updateFriendsCount();
    if (!socialAvailable()) return;
    wireSocial();
    wireRoom();
    await refreshSocialInfo();
    updateFriendsCount();
    if (socialLocal.enabled && socialRt.info && socialRt.info.registered) {
      startSocialTimers();
      refreshFriends({ quiet: true }).then(() => refreshRoom());
    } else if (socialLocal.enabled) {
      socialLocal.enabled = false;
      persistSocial();
    }
    if (state.view === 'friends') renderFriends();
  }

  function openFriendsView() {
    // Opening the view again: cards fade in, open requests light up once more.
    socialFx.cards = null;
    socialFx.requests = null;
    renderFriends();
    refreshSocialInfo().then(() => {
      if (state.view !== 'friends') return;
      if (socialLocal.enabled) refreshFriends({ quiet: true });
      else renderFriends();
      if (socialLocal.enabled && roomRt.status === 'off') refreshRoom();
    });
  }

  /* --- Social S3: "Gemeinsam hören" (listening rooms) ---------------------- *
   * A room per code (R1-…), up to 20 people. The host steers; the server only
   * passes on { ref, pos, at, playing, full } – every device looks the song
   * up itself (findSharedEntry) and plays it. Full titles follow to the second
   * (clock offset from the room socket), previews only title and play/pause.
   * Own pause/seek/song as a guest = "du hörst selbst" until "Wieder synchron".
   * The socket lives in the main process (social-main.js); rules in
   * core/social.js (roomSyncPlan, roomHostPlan, roomDeviation). */
  let roomLocal = SOC ? SOC.normalizeRoomLocal(readJSON(STORAGE.room, {})) : { code: '', room: '', at: 0, noAuto: false };
  const roomRt = {
    supported: true,
    room: null,
    state: null,
    status: 'off',
    skew: null,
    following: true,
    lastSent: null,
    lastSeekAt: 0,
    applyUntil: 0,
    loading: '',
    loadedKey: '',
    loadedEntryId: '',
    missingKey: '',
    missingAt: 0,
    reason: '',
    reactions: [],
    // 2.2 Jam: shared queue from the server, applied on the host's player.
    jam: false,
    queue: [],
    jamApplied: new Set(),
    jamApplying: new Set(),
    jamMissing: new Set(),
    jamStarted: new Set(),
    jamRetryAt: 0,
    jamChain: Promise.resolve(),
    addError: '',
    entries: new Map(),
    timer: 0,
    wired: false,
  };

  function roomAvailable() {
    return socialAvailable() && Boolean(bridge.socialRoom && bridge.onSocialRoom && SOC.roomSyncPlan);
  }

  function socialMyId() {
    return (socialRt.info && socialRt.info.id) || (socialRt.me && socialRt.me.id) || '';
  }

  function persistRoomLocal() {
    writeJSON(STORAGE.room, roomLocal);
  }

  function roomNow() {
    return Date.now() + (roomRt.skew == null ? socialRt.skew : roomRt.skew);
  }

  function roomHostName() {
    const room = roomRt.room;
    const host = room && room.members.find((member) => member.host);
    return host ? SOC.display(host) : 'dem Host';
  }

  // Full title (plugin / matched) or a 30-second preview?
  function roomFull() {
    return state.nowMode === 'matched' || state.nowMode === 'plugin';
  }

  function roomLocalKey() {
    const entry = currentItem();
    if (!entry) return '';
    if (roomRt.loadedEntryId && entry.id === roomRt.loadedEntryId) return roomRt.loadedKey;
    return SOC.refKey(window.CMShare ? window.CMShare.refOf(entry) : null);
  }

  function roomPlayer() {
    return {
      key: roomLocalKey(),
      position: audio.currentTime || 0,
      playing: !audio.paused,
      full: roomFull(),
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      ended: audio.ended,
      loading: Boolean(roomRt.loading) || state.nowMode === 'loading',
    };
  }

  // A guest who follows: the queue holds at the end of a title, no autoplay.
  function roomHolds() {
    try {
      return Boolean(roomRt.room && !roomRt.room.isHost && roomRt.following);
    } catch {
      return false; // called before this section ran (start-up)
    }
  }

  // 2.2: "Algorithmus aus" – no autoplay while in a room (per account).
  function roomAutoBlocked() {
    try {
      return Boolean(roomRt.room && roomLocal.noAuto);
    } catch {
      return false;
    }
  }

  // 2.2: "Nur Vorschauen im Raum" – the host intentionally plays the 30-second
  // catalogue preview, so every guest can join without a plugin.
  function roomPreviewOnly() {
    try {
      return Boolean(roomRt.room && roomLocal.previewOnly);
    } catch {
      return false;
    }
  }

  function roomApply(run) {
    roomRt.applyUntil = Date.now() + 1500;
    try {
      run();
    } catch {
      /* the player was not ready */
    }
  }

  async function roomLoad(ref, key) {
    roomRt.loading = key;
    const preview = Boolean(roomRt.state && roomRt.state.ref && SOC.refKey(roomRt.state.ref) === key && roomRt.state.full === false);
    const cacheKey = `${key}|${preview ? 'p' : 'f'}`;
    let entry = roomRt.entries.get(cacheKey) || null;
    if (!entry) {
      entry = await findSharedEntry(ref, { preview });
      if (entry) {
        roomRt.entries.set(cacheKey, entry);
        if (roomRt.entries.size > 40) roomRt.entries.delete(roomRt.entries.keys().next().value);
      }
    }
    if (roomRt.loading !== key || !roomRt.room) return false;
    roomRt.loading = '';
    if (!entry) {
      roomRt.missingKey = key;
      roomRt.missingAt = Date.now();
      if (roomRt.missingToast !== key) {
        roomRt.missingToast = key;
        toast(t('tst.roomTitleMissing', { title: ref.title }));
      }
      renderRoomViews();
      return false;
    }
    roomRt.missingKey = '';
    roomRt.missingAt = 0;
    roomRt.missingToast = '';
    roomRt.applyUntil = Date.now() + 4000;
    roomRt.loadedKey = key;
    roomRt.loadedEntryId = entry.id;
    roomRt.lastSeekAt = 0;
    state.sharedList = [entry];
    playList('shared', 0);
    renderRoomViews();
    return true;
  }

  /* --- 2.2 Jam: everyone may add titles to the shared queue ---------------- *
   * The server keeps the queue (refs only, never audio). The host resolves each
   * entry and appends it to its own queue; when it starts, the host removes it
   * from the shared queue. Guests only see the list and add titles. */
  function removeJamEntry(rid) {
    const q = state.queue;
    const current = currentItem();
    if (current && current.jamRid === rid) return;
    for (let index = q.index + 1; index < q.items.length; index += 1) {
      if (q.items[index] && q.items[index].jamRid === rid) {
        queueSlice.remove(index);
        planUpcoming();
        schedulePrefetch();
        renderQueuePanel();
        return;
      }
    }
  }

  // Entries someone removed from the shared queue disappear from the host's queue too.
  function pruneJamQueue() {
    const live = new Set(roomRt.queue.map((item) => item.rid));
    Array.from(roomRt.jamApplied).forEach((rid) => {
      if (live.has(rid)) return;
      removeJamEntry(rid);
      roomRt.jamApplied.delete(rid);
    });
  }

  function applyRoomQueue() {
    if (!roomRt.room || !roomRt.room.isHost || !SOC) return;
    if (state.settings.queueLock) return;
    roomRt.queue.forEach((item) => {
      if (roomRt.jamApplied.has(item.rid) || roomRt.jamApplying.has(item.rid) || roomRt.jamMissing.has(item.rid)) return;
      roomRt.jamApplying.add(item.rid);
      const key = SOC.refKey(item.ref);
      // One after another: the shared queue keeps its order, even when a
      // plugin needs longer for one title than for the next.
      const run = async () => {
        try {
          let entry = roomRt.entries.get(key) || null;
          if (!entry) {
            entry = await findSharedEntry(item.ref);
            if (entry) {
              roomRt.entries.set(key, entry);
              if (roomRt.entries.size > 40) roomRt.entries.delete(roomRt.entries.keys().next().value);
            }
          }
          if (!roomRt.room || !roomRt.room.isHost || !roomRt.queue.some((row) => row.rid === item.rid)) return;
          if (!entry) {
            roomRt.jamMissing.add(item.rid);
            renderRoomViews();
            return;
          }
          roomRt.jamApplied.add(item.rid);
          roomRt.jamMissing.delete(item.rid);
          enqueue([Object.assign({}, entry, { jamRid: item.rid })], 'end', { jam: true, quiet: true });
          renderRoomViews();
        } finally {
          roomRt.jamApplying.delete(item.rid);
        }
      };
      roomRt.jamChain = roomRt.jamChain.then(run, run);
    });
  }

  // The host just started a shared title: it leaves the server queue. If the
  // message got lost (reconnect), retry while the entry is still listed.
  function roomJamStarted(entry) {
    try {
      const rid = entry && entry.jamRid;
      if (!rid || !roomRt.room || !roomRt.room.isHost) return;
      if (!roomRt.jamStarted.has(rid)) {
        roomRt.jamStarted.add(rid);
        bridge.socialRoom('send', { t: 'unqueue', rid });
        return;
      }
      if (!roomRt.queue.some((item) => item.rid === rid)) return;
      if (Date.now() - (roomRt.jamRetryAt || 0) < 5000) return;
      roomRt.jamRetryAt = Date.now();
      bridge.socialRoom('send', { t: 'unqueue', rid });
    } catch {
      /* called before the section was ready */
    }
  }

  function setRoomNoAuto(on) {
    roomLocal.noAuto = Boolean(on);
    persistRoomLocal();
    if (roomLocal.noAuto) toast('Algorithmus im Raum aus – nach der Warteschlange ist Schluss.');
    renderRoomViews();
  }

  function setRoomPreviewOnly(on) {
    roomLocal.previewOnly = Boolean(on);
    persistRoomLocal();
    toast(roomLocal.previewOnly ? t('soc.roomPreviewOn') : t('soc.roomPreviewOff'));
    renderRoomViews();
  }

  async function toggleRoomJam(on) {
    if (!roomRt.room || !roomRt.room.isHost) return false;
    const result = await bridge.socialRoom('send', { t: 'jam', on: Boolean(on) });
    if (!result || !result.ok) {
      toast((result && result.message) || t('soc.jamUnknown'));
      return false;
    }
    return true;
  }

  async function addRoomQueue(text) {
    if (!roomRt.room) return false;
    if (!roomRt.jam) {
      roomRt.addError = 'kein-jam';
      toast('Der Host hat keinen Jam gestartet.');
      return false;
    }
    const query = String(text || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
    let ref = null;
    let title = '';
    if (query) {
      const entry = await findRequestTrack(query, 'auto', 0);
      if (!entry || entry.tooLong) {
        roomRt.addError = 'nicht-gefunden';
        toast(`„${query}“ wurde nicht gefunden.`);
        return false;
      }
      ref = window.CMShare ? window.CMShare.refOf(entry) : null;
      title = entry.title;
    } else {
      const entry = currentItem();
      ref = entry && window.CMShare ? window.CMShare.refOf(entry) : null;
      title = entry ? entry.title : '';
    }
    if (!ref) {
      roomRt.addError = 'nicht-teilbar';
      toast(t('tst.cannotShareTitle'));
      return false;
    }
    const result = await bridge.socialRoom('send', { t: 'add', ref });
    if (!result || !result.ok) {
      roomRt.addError = `senden:${(result && result.error) || 'offline'}`;
      toast((result && result.message) || 'Der Titel kam nicht in die Warteschlange.');
      return false;
    }
    roomRt.addError = '';
    toast(`„${title || ref.title}“ steht in der Warteschlange.`);
    const field = $('#social-room-add');
    if (field && query) {
      field.value = '';
      delete field.dataset.touched;
    }
    return true;
  }

  async function removeRoomQueue(rid) {
    if (!rid) return false;
    const result = await bridge.socialRoom('send', { t: 'unqueue', rid });
    if (!result || !result.ok) toast((result && result.message) || 'Das hat nicht geklappt.');
    return Boolean(result && result.ok);
  }

  // Guest: bring the own player to the host's state.
  function roomFollow() {
    if (!roomHolds() || !roomRt.state) return 'none';
    const current = currentItem();
    // The user picked another song while the host's one is unchanged → they listen themselves.
    if (roomRt.loadedEntryId && current && current.id !== roomRt.loadedEntryId && !roomRt.loading &&
      roomRt.state.ref && SOC.refKey(roomRt.state.ref) === roomRt.loadedKey && Date.now() > roomRt.applyUntil) {
      roomStopFollowing();
      return 'eigen';
    }
    const plan = SOC.roomSyncPlan({ state: roomRt.state, now: roomNow(), clock: Date.now(), lastSeekAt: roomRt.lastSeekAt, local: roomPlayer() });
    roomRt.reason = plan.reason;
    const key = roomRt.state.ref ? SOC.refKey(roomRt.state.ref) : '';
    if (plan.action === 'load') {
      const retry = roomRt.missingKey === key && Date.now() - (roomRt.missingAt || 0) > 30000;
      if (roomRt.missingKey !== key || retry) roomLoad(roomRt.state.ref, key);
    } else if (plan.action === 'seek') {
      roomRt.lastSeekAt = Date.now();
      roomApply(() => {
        audio.currentTime = plan.position;
      });
    } else if (plan.action === 'play') {
      roomApply(() => {
        if (plan.position != null) {
          roomRt.lastSeekAt = Date.now();
          audio.currentTime = plan.position;
        }
        audio.play().catch(() => {});
      });
    } else if (plan.action === 'pause') {
      roomApply(() => {
        audio.pause();
        if (plan.position != null) audio.currentTime = plan.position;
      });
    }
    return plan.action;
  }

  // Host: send the own state when something changed (or as a heartbeat).
  async function roomHostTick(force) {
    if (!roomRt.room || !roomRt.room.isHost || roomRt.status !== 'open' || state.nowMode === 'loading') return false;
    const entry = currentItem();
    if (entry) roomJamStarted(entry);
    const ref = entry && window.CMShare ? window.CMShare.refOf(entry) : null;
    const key = SOC.refKey(ref);
    const playing = Boolean(ref) && !audio.paused;
    const position = audio.currentTime || 0;
    const full = roomFull();
    const plan = SOC.roomHostPlan({ key, position, playing, full, clock: Date.now(), last: force ? null : roomRt.lastSent });
    if (!plan.send) return false;
    roomRt.lastSent = { key, pos: position, playing, full, at: Date.now() };
    const result = await bridge.socialRoom('send', { t: 'state', ref, pos: position, at: roomNow(), playing, full });
    if (!result || !result.ok) roomRt.lastSent = null;
    roomRt.state = SOC.roomState({ ref, pos: position, at: roomNow(), playing, full });
    return Boolean(result && result.ok);
  }

  function roomTick() {
    if (!roomRt.room) return null;
    if (roomRt.room.isHost) return roomHostTick();
    return roomFollow();
  }

  function startRoomTimer() {
    clearInterval(roomRt.timer);
    roomRt.timer = setInterval(roomTick, 1000);
  }

  function roomStopFollowing() {
    if (!roomRt.following) return;
    roomRt.following = false;
    toast(t('tst.listeningSelf'));
    renderRoomViews();
  }

  function followRoomAgain() {
    if (!roomRt.room) return false;
    roomRt.following = true;
    roomRt.lastSeekAt = 0;
    roomRt.missingKey = '';
    roomRt.missingAt = 0;
    roomRt.loadedEntryId = '';
    roomRt.loadedKey = '';
    roomFollow();
    renderRoomViews();
    return true;
  }

  function retryRoomTitle() {
    roomRt.missingKey = '';
    roomRt.missingAt = 0;
    roomRt.missingToast = '';
    roomRt.loadedEntryId = '';
    roomRt.loadedKey = '';
    roomFollow();
    renderRoomViews();
    return true;
  }

  // Audio events: the host reports at once, a guest may take over.
  function roomOnAudio(event) {
    if (!roomRt.room || !SOC) return;
    if (roomRt.room.isHost) {
      roomHostTick();
      return;
    }
    if (!roomRt.following || Date.now() < roomRt.applyUntil) return;
    if (SOC.roomDeviation(event, { state: roomRt.state, now: roomNow(), local: roomPlayer() })) roomStopFollowing();
  }

  function roomEnter(raw, code) {
    const room = SOC.normalizeRoom(raw, socialMyId());
    if (!room) return null;
    const same = roomRt.room && roomRt.room.id === room.id;
    Object.assign(roomRt, {
      room,
      state: room.state,
      following: same ? roomRt.following : true,
      lastSent: null,
      missingKey: '',
      reactions: same ? roomRt.reactions : [],
      jam: room.jam,
      queue: room.queue,
    });
    if (!same) {
      Object.assign(roomRt, { loadedKey: '', loadedEntryId: '', lastSeekAt: 0, jamApplied: new Set(), jamApplying: new Set(), jamMissing: new Set(), jamStarted: new Set(), jamRetryAt: 0, jamChain: Promise.resolve() });
    }
    if (code) roomLocal = { code, room: room.id, at: Date.now(), noAuto: roomLocal.noAuto };
    else if (roomLocal.room !== room.id) roomLocal = { code: '', room: room.id, at: Date.now(), noAuto: roomLocal.noAuto };
    persistRoomLocal();
    startRoomTimer();
    bridge.socialRoom('connect');
    if (room.isHost) applyRoomQueue();
    else pruneJamQueue();
    renderRoomViews();
    return room;
  }

  function roomForget(message) {
    clearInterval(roomRt.timer);
    roomRt.timer = 0;
    if (bridge.socialRoom) bridge.socialRoom('disconnect');
    Object.assign(roomRt, {
      room: null,
      state: null,
      status: 'off',
      following: true,
      lastSent: null,
      loading: '',
      loadedKey: '',
      loadedEntryId: '',
      missingKey: '',
      reactions: [],
      jam: false,
      queue: [],
      jamApplied: new Set(),
      jamApplying: new Set(),
      jamMissing: new Set(),
      jamStarted: new Set(),
      jamRetryAt: 0,
      jamChain: Promise.resolve(),
    });
    roomLocal = { code: '', room: '', at: 0, noAuto: roomLocal.noAuto };
    persistRoomLocal();
    if (message) toast(message);
    renderRoomViews();
  }

  async function roomCall(method, path, body, options = {}) {
    let result = null;
    try {
      result = await bridge.socialRequest(method, path, body || null);
    } catch {
      result = null;
    }
    if (result && result.ok) return result.data || {};
    if (result && result.error === 'unbekannt') {
      roomRt.supported = false;
      if (!options.quiet) toast(t('tst.roomNeedsUpdate'));
    } else if (!options.quiet) toast((result && result.message) || t('soc.roomFailed'));
    return null;
  }

  function roomInviteText(code) {
    return t('soc.roomInviteText', { link: SOC.friendLink(code), code });
  }

  async function createRoom(options = {}) {
    if (!roomAvailable()) return null;
    if (!socialLocal.enabled && !(await enableSocial({ confirm: options.confirm }))) return null;
    if (roomRt.room && !options.confirm && !(await askConfirm({ title: t('soc.newRoomTitle'), text: t('soc.newRoomText'), confirm: t('soc.newRoomConfirm') }))) return null;
    const data = await roomCall('POST', '/v1/room', {});
    if (!data || !data.room || !SOC.ROOM_CODE_RE.test(String(data.code || ''))) return null;
    const room = roomEnter(data.room, data.code);
    const copied = await bridge.copyText(roomInviteText(data.code));
    toast(copied ? t('tst.roomStartedCopied') : t('tst.roomStarted'));
    if (state.view !== 'friends') showView('friends');
    return room ? { id: room.id, code: data.code } : null;
  }

  async function joinRoomCode(text, options = {}) {
    const code = SOC ? SOC.parseRoomCode(text) : '';
    if (!code) {
      toast(t('tst.badRoomCode'));
      return null;
    }
    if (!roomAvailable()) {
      toast(t('tst.roomDesktopOnly'));
      return null;
    }
    if (!options.confirm) {
      const ok = await askConfirm({
        title: t('soc.joinRoomTitle'),
        text: t('soc.joinRoomText', { code }),
        confirm: t('soc.roomJoin'),
      });
      if (!ok) return null;
    }
    if (!socialLocal.enabled && !(await enableSocial({ confirm: options.confirm }))) return null;
    const data = await roomCall('POST', '/v1/room/join', { code });
    if (!data || !data.room) return null;
    const field = $('#social-room-code');
    if (field) {
      field.value = '';
      delete field.dataset.touched;
    }
    const room = roomEnter(data.room, code);
    toast(data.already ? t('tst.alreadyInRoom') : t('tst.listeningWith', { name: roomHostName() }));
    if (state.view !== 'friends') showView('friends');
    return room;
  }

  async function leaveRoom(options = {}) {
    if (!roomRt.room) return false;
    const host = roomRt.room.isHost;
    if (!options.confirm) {
      const ok = await askConfirm(options.close
        ? { title: t('soc.closeRoomTitle'), text: t('soc.closeRoomText'), confirm: t('soc.endRoom'), danger: true }
        : { title: t('soc.leaveRoomTitle'), text: host ? t('soc.leaveRoomHostText') : t('soc.leaveRoomGuestText'), confirm: t('soc.roomLeave') });
      if (!ok) return false;
    }
    const data = await roomCall('POST', '/v1/room/leave', options.close ? { close: true } : {}, { quiet: true });
    roomForget(data && data.closed ? t('soc.roomEnded') : t('soc.roomLeft'));
    return true;
  }

  async function kickRoomMember(id, options = {}) {
    const member = roomRt.room ? roomRt.room.members.find((row) => row.id === id) : null;
    if (!member) return false;
    if (!options.confirm && !(await askConfirm({ title: t('soc.kickRoomTitle'), text: t('soc.kickRoomText', { name: SOC.display(member) }), confirm: t('soc.remove'), danger: true }))) return false;
    return Boolean(await roomCall('POST', '/v1/room/kick', { id }));
  }

  async function reactInRoom(emoji) {
    if (!roomRt.room || !SOC.EMOJIS.includes(emoji)) return false;
    const result = await bridge.socialRoom('send', { t: 'react', emoji });
    if (result && result.ok) {
      roomRt.reactions = [{ from: { name: 'Du', tag: '' }, emoji, at: Date.now() }].concat(roomRt.reactions).slice(0, 8);
      renderRoomViews();
    } else toast((result && result.message) || 'Keine Verbindung zum Raum.');
    return Boolean(result && result.ok);
  }

  async function refreshRoom() {
    if (!roomAvailable() || !socialLocal.enabled) return null;
    const data = await roomCall('GET', '/v1/room', null, { quiet: true });
    if (!data) return null;
    if (!data.room) {
      if (roomRt.room) roomForget('Der Raum ist zu.');
      else if (roomLocal.room) {
        roomLocal = { code: '', room: '', at: 0 };
        persistRoomLocal();
      }
      return null;
    }
    const status = await bridge.socialRoom('status');
    const live = status && ['open', 'connecting', 'retry'].includes(status.status);
    if (roomRt.room || live) return roomEnter(data.room, roomLocal.room === data.room.id ? roomLocal.code : '');
    // After a restart: still in the room, but nothing starts by itself.
    roomRt.room = SOC.normalizeRoom(data.room, socialMyId());
    roomRt.state = roomRt.room && roomRt.room.state;
    roomRt.status = 'off';
    renderRoomViews();
    return roomRt.room;
  }

  function roomCloseMessage(reason) {
    return {
      raus: t('soc.roomReasonKicked'),
      host: t('soc.roomReasonClosed'),
      'kein-host': t('soc.roomReasonNoHost'),
      leer: t('soc.roomReasonGone'),
      alt: t('soc.roomReasonGone'),
      weg: t('soc.roomReasonGone'),
    }[reason] || '';
  }

  function onRoomEvent(event) {
    if (!event || typeof event !== 'object' || !SOC) return;
    if (event.type === 'status') {
      roomRt.status = String(event.status || 'off');
      renderRoomViews();
      return;
    }
    if (event.type === 'skew') {
      if (Number.isFinite(event.skew)) roomRt.skew = event.skew;
      return;
    }
    if (event.type === 'closed') {
      if (!event.final || !roomRt.room) return;
      if (event.code === 4409) return; // replaced by a newer connection of this device
      if (event.code === 4000 || event.error === 'kein-raum' || event.code === 4404 || event.code === 4403) {
        roomForget(event.code === 4403 ? roomCloseMessage('raus') : event.code === 4000 ? '' : 'Der Raum ist zu.');
      }
      return;
    }
    if (event.type !== 'message' || !event.data) return;
    const data = event.data;
    const myId = socialMyId();
    if (data.t === 'hello') {
      if (roomRt.skew == null && Number.isFinite(data.now)) roomRt.skew = data.now - Date.now();
      const room = SOC.normalizeRoom(data.room, myId);
      if (!room) return;
      const was = roomRt.room;
      roomRt.room = room;
      roomRt.state = room.state;
      roomRt.jam = room.jam;
      roomRt.queue = room.queue;
      if (!was || was.id !== room.id) roomRt.following = true;
      if (room.isHost) {
        applyRoomQueue();
        roomHostTick(true);
      } else {
        pruneJamQueue();
        roomFollow();
      }
      renderRoomViews();
    } else if (data.t === 'state') {
      roomRt.state = SOC.roomState(data.state);
      roomRt.missingKey = roomRt.state && roomRt.state.ref && SOC.refKey(roomRt.state.ref) === roomRt.missingKey ? roomRt.missingKey : '';
      roomFollow();
      renderRoomViews();
    } else if (data.t === 'members' && roomRt.room) {
      const wasHost = roomRt.room.isHost;
      roomRt.room.host = String(data.host || '');
      roomRt.room.isHost = Boolean(myId) && roomRt.room.host === myId;
      roomRt.room.members = SOC.roomMembers(data.members, roomRt.room.host, myId);
      if (roomRt.room.isHost && !wasHost) {
        toast(t('tst.nowHost'));
        roomRt.lastSent = null;
        applyRoomQueue();
        roomHostTick(true);
      }
      renderRoomViews();
    } else if (data.t === 'jam') {
      roomRt.jam = data.jam === true;
      roomRt.queue = SOC.normalizeRoomQueue(data.queue);
      if (roomRt.room) roomRt.room.jam = roomRt.jam;
      if (roomRt.room) roomRt.room.queue = roomRt.queue;
      if (roomRt.room && roomRt.room.isHost) applyRoomQueue();
      renderRoomViews();
    } else if (data.t === 'queue') {
      roomRt.queue = SOC.normalizeRoomQueue(data.queue);
      if (roomRt.room) roomRt.room.queue = roomRt.queue;
      if (roomRt.room && roomRt.room.isHost) {
        pruneJamQueue();
        applyRoomQueue();
      }
      renderRoomViews();
    } else if (data.t === 'react') {
      const from = SOC.normalizeFriends({ me: data.from }, Date.now()).me;
      if (!from || !SOC.EMOJIS.includes(data.emoji)) return;
      roomRt.reactions = [{ from, emoji: data.emoji, at: Date.now() }].concat(roomRt.reactions).slice(0, 8);
      toast(`${data.emoji} von ${SOC.display(from)}`);
      renderRoomViews();
    } else if (data.t === 'closed') {
      const message = roomCloseMessage(data.reason);
      if (message) roomForget(message);
    } else if (data.t === 'error') {
      if (['zu-oft', 'kein-jam', 'voll', 'doppelt'].includes(data.error)) {
        toast(String(data.message || 'Zu viele Nachrichten – bitte kurz warten.'));
      }
    }
  }

  function renderRoomViews() {
    if (state.view === 'friends') renderFriends();
    updateFriendsCount();
  }

  function roomPanelHtml() {
    if (!roomAvailable() || !roomRt.supported) return '';
    const room = roomRt.room;
    if (!room) {
      return `<div class="panel social-room">
          <h3>${t('soc.roomTitle')}</h3>
          <p class="muted small">${t('soc.roomIntro')}</p>
          <div class="row"><button class="btn primary small" data-social="room-create">${t('soc.roomCreate')}</button></div>
          <div class="rv-group-row" style="margin-top:10px">
            <input id="social-room-code" type="text" placeholder="${esc(t('soc.roomCodePlaceholder'))}" spellcheck="false" />
            <button class="btn ghost small" data-social="room-join">${t('soc.roomJoin')}</button>
          </div>
        </div>`;
    }
    const st = roomRt.state;
    const statusText = {
      open: t('soc.roomOpen'),
      connecting: t('soc.roomConnecting'),
      retry: t('soc.roomRetry'),
      off: t('soc.roomOff'),
    }[roomRt.status] || roomRt.status;
    const role = room.isHost
      ? t('soc.roomHost')
      : roomRt.following
        ? t('soc.roomFollowing', { name: esc(roomHostName()) })
        : t('soc.roomSelf');
    const now = st && st.ref
      ? `<p class="social-room-now">${st.playing ? '▶' : '❚❚'} <strong>${esc(st.ref.title)}</strong>${st.ref.artist ? ` <span class="muted">· ${esc(st.ref.artist)}</span>` : ''}${roomRt.missingKey && roomRt.missingKey === SOC.refKey(st.ref) ? ` <span class="muted small">${t('soc.roomMissing')}</span> <button class="btn ghost small" data-social="room-retry">${t('soc.roomSearchAgain')}</button>` : ''}</p>`
      : `<p class="muted small">${st ? t('soc.roomHostSilent') : t('soc.roomNothing')}</p>`;
    const previewHint = !room.isHost && st && st.full && !roomPlayer().full
      ? `<p class="muted small">${t('soc.roomPreviewHint')}</p>`
      : '';
    const members = room.members
      .map((member) => `<li class="social-friend${member.online ? '' : ' offline'}">
          <span class="social-friend-name"><strong>${esc(member.name)}${member.self ? ` ${t('soc.you')}` : ''}</strong> <span class="social-tag">· ${esc(member.tag)}</span>${member.host ? ' <span class="chip">Host</span>' : ''}
            <small>${member.online ? t('soc.roomHere') : t('soc.roomAway')}</small></span>
          ${room.isHost && !member.self ? `<span class="social-friend-actions"><button class="icon-btn small" data-social="room-kick" data-id="${esc(member.id)}" title="${esc(t('soc.roomKick'))}" aria-label="${esc(t('soc.removeName', { name: member.name }))}">×</button></span>` : ''}
        </li>`)
      .join('');
    const emojis = SOC.EMOJIS.map((emoji) => `<button class="social-emoji" data-social="room-react" data-emoji="${esc(emoji)}" title="${esc(t('soc.roomReact', { emoji }))}" aria-label="${esc(t('soc.roomReaction', { emoji }))}">${emoji}</button>`).join('');
    const reactions = roomRt.reactions.map((reaction) => `<span class="social-room-react" title="${esc(reaction.from.name)}">${reaction.emoji} <small>${esc(reaction.from.name)}</small></span>`).join('');
    const code = roomLocal.room === room.id ? roomLocal.code : '';
    const jamRows = roomRt.queue
      .map((item) => {
        const mine = item.by.id === socialMyId();
        const note = room.isHost
          ? roomRt.jamMissing.has(item.rid)
            ? t('soc.roomQueueMissing')
            : roomRt.jamApplied.has(item.rid)
              ? t('soc.roomQueueNext')
              : t('soc.roomQueueLoading')
          : t('soc.roomQueueHostPlays');
        return `<li class="social-room-queue-item">
            <span class="social-friend-name"><strong>${esc(item.ref.title)}</strong>${item.ref.artist ? ` <span class="social-tag">· ${esc(item.ref.artist)}</span>` : ''}
              <small>${t('soc.roomQueueBy', { name: esc(SOC.display(item.by)) })}${note}</small></span>
            ${room.isHost || mine ? `<span class="social-friend-actions"><button class="icon-btn small" data-social="room-unqueue" data-rid="${esc(item.rid)}" title="${esc(t('soc.roomQueueRemove'))}" aria-label="${esc(t('soc.roomQueueRemove'))}">×</button></span>` : ''}
          </li>`;
      })
      .join('');
    const jamPanel = room.supportsJam
      ? `<div class="social-room-jam">
          <div class="home-section-head"><h4>${t('soc.roomJam')} <span class="muted small">· ${roomRt.queue.length}/${SOC.ROOM_MAX_QUEUE}</span></h4>
            ${room.isHost ? `<button class="btn ${roomRt.jam ? 'ghost' : 'primary'} small" data-social="room-jam" data-on="${roomRt.jam ? '0' : '1'}">${roomRt.jam ? t('soc.roomJamEnd') : t('soc.roomJamStart')}</button>` : ''}</div>
          ${roomRt.jam
            ? `<p class="muted small">${room.isHost ? t('soc.roomJamHost') : t('soc.roomJamGuest')}</p>
              <div class="rv-group-row">
                <input id="social-room-add" type="text" maxlength="200" placeholder="${esc(t('soc.roomAddPlaceholder'))}" spellcheck="false" />
                <button class="btn ghost small" data-social="room-add">${t('soc.roomAdd')}</button>
              </div>
              <div class="row" style="margin-top:6px"><button class="btn ghost small" data-social="room-add-current">${t('soc.addCurrent')}</button>${room.isHost && roomRt.queue.length ? `<button class="btn ghost small danger" data-social="room-jam-clear">${t('soc.roomClearQueue')}</button>` : ''}</div>
              ${jamRows ? `<ul class="social-list social-room-queue">${jamRows}</ul>` : `<p class="muted small">${t('soc.roomQueueEmpty')}</p>`}`
            : `<p class="muted small">${room.isHost ? t('soc.roomJamStartHint') : t('soc.roomJamGuestHint')}</p>`}
        </div>`
      : '';
    return `<div class="panel social-room active">
        <div class="home-section-head"><h3>${t('soc.roomTitle')} <span class="muted small">· ${room.members.length}/${SOC.ROOM_MAX}</span></h3><span class="chip social-room-status ${esc(roomRt.status)}">${esc(statusText)}</span></div>
        <p>${role}${!room.isHost && !roomRt.following ? ` <button class="btn primary small" data-social="room-follow">${t('soc.roomSync')}</button>` : ''}</p>
        ${now}
        ${previewHint}
        <label class="social-room-auto"><input type="checkbox" id="social-room-noauto" ${roomLocal.noAuto ? 'checked' : ''} /> ${t('soc.roomNoAuto')}</label>
        <label class="social-room-auto"><input type="checkbox" id="social-room-preview" ${roomLocal.previewOnly ? 'checked' : ''} /> ${t('soc.roomPreviewOnly')}</label>
        ${code ? `<p class="small">${t('soc.roomCode', { code: esc(code) })} · <a href="${esc(SOC.friendLink(code))}" target="_blank" rel="noreferrer">Link</a> <button class="btn ghost small" data-social="room-copy">${t('soc.roomCopyInvite')}</button></p>` : ''}
        ${jamPanel}
        <div class="social-emojis">${emojis}</div>
        ${reactions ? `<div class="social-room-reactions">${reactions}</div>` : ''}
        <ul class="social-list">${members}</ul>
        <div class="row" style="margin-top:10px">
          ${roomRt.status === 'off' ? `<button class="btn primary small" data-social="room-connect">${t('soc.roomConnect')}</button>` : ''}
          <button class="btn ghost small" data-social="room-leave">${t('soc.roomLeave')}</button>
          ${room.isHost ? `<button class="btn ghost small danger" data-social="room-close">${t('soc.roomClose')}</button>` : ''}
        </div>
      </div>`;
  }

  function wireRoom() {
    if (roomRt.wired || !roomAvailable()) return;
    roomRt.wired = true;
    bridge.onSocialRoom(onRoomEvent);
    ['play', 'pause', 'seeked'].forEach((name) => audio.addEventListener(name, () => roomOnAudio(name)));
    audio.addEventListener('loadedmetadata', () => {
      if (roomRt.room && roomRt.room.isHost) roomHostTick();
      else if (roomRt.room) roomFollow();
    });
  }

  /* ---------------------------------------------------------------- *
   * 1.7: transitions (crossfade / gapless), listening review,
   * Cutter BPM + waveform with cut markers
   * ---------------------------------------------------------------- */

  /* --- Transitions ------------------------------------------------------ */

  let fadeFactor = 1; // multiplies the volume while a crossfade runs
  let transition = null; // { ghost, timer, mainBegin }
  const warmed = new Set();
  let warmAudio = null;

  function transitionMode() {
    return ['off', 'gapless', 'crossfade'].includes(state.settings.transition) ? state.settings.transition : 'off';
  }

  function crossfadeSecs() {
    return Math.max(2, Math.min(12, Math.round(Number(state.settings.crossfadeSecs) || 6)));
  }

  function nextQueueEntry() {
    const { items, index, upcoming } = state.queue;
    if (state.playback.repeat === 'one') return null;
    if (upcoming >= 0 && items[upcoming]) return items[upcoming];
    return items[index + 1] || null;
  }

  function stopGhost() {
    const running = transition;
    transition = null;
    if (running) {
      clearInterval(running.timer);
      clearTimeout(running.hardStop);
      try {
        running.ghost.pause();
        running.ghost.removeAttribute('src');
        running.ghost.load();
      } catch {
        /* gone */
      }
    }
    // Always restore the level: a half-finished crossfade must never leave the
    // main player silent – that looks exactly like "it plays, but you hear
    // nothing".
    if (fadeFactor !== 1) {
      fadeFactor = 1;
      applyVolume();
    }
  }

  // Gapless: get the next title ready while this one ends.
  function warmNext(entry) {
    const task = prefetchPluginEntry(entry);
    if (task) task.catch(() => {});
    const url = entry.url && /^(https:|blob:|file:)/i.test(entry.url) ? entry.url : '';
    if (!url) return;
    if (!warmAudio) warmAudio = new Audio();
    warmAudio.preload = 'auto';
    warmAudio.muted = true;
    warmAudio.src = url;
  }

  // Crossfade: a second, temporary player keeps the old title running and
  // fades it out, while the main player starts the next one and fades it in.
  function startCrossfade(secs) {
    const src = audio.currentSrc || audio.src;
    if (!src) return;
    const ghost = new Audio();
    ghost.preload = 'auto';
    transition = { ghost, timer: null, mainBegin: 0, index: state.queue.index };
    const level = volumeLevel();
    ghost.volume = vol.muted ? 0 : Math.min(1, level * level);
    ghost.muted = vol.muted;
    ghost.src = src;
    const giveUp = setTimeout(() => {
      if (transition && transition.ghost === ghost && !transition.timer) stopGhost();
    }, 3000);
    ghost.addEventListener(
      'loadedmetadata',
      () => {
        if (!transition || transition.ghost !== ghost) return;
        try {
          ghost.currentTime = audio.currentTime + 0.2;
        } catch {
          /* keep position */
        }
        ghost.play().catch(() => stopGhost());
      },
      { once: true }
    );
    ghost.addEventListener(
      'playing',
      () => {
        clearTimeout(giveUp);
        if (!transition || transition.ghost !== ghost) return;
        // The title already ended (or the user paused/picked another one) while
        // the ghost was loading: do not advance a second time.
        if (audio.paused || audio.ended || transition.index !== state.queue.index) {
          stopGhost();
          return;
        }
        fadeFactor = 0;
        applyVolume();
        const from = ghost.volume;
        const begin = performance.now();
        // Whatever happens: the fade ends after 30 s at the latest and the
        // level is restored, even if the next title never starts.
        transition.hardStop = setTimeout(() => {
          if (transition && transition.ghost === ghost) stopGhost();
        }, 30000);
        transition.timer = setInterval(() => {
          if (!transition) return;
          const now = performance.now();
          const ghostT = Math.min(1, (now - begin) / (secs * 1000));
          ghost.volume = Math.max(0, from * (1 - ghostT));
          // Fade in only once the next title was handed over – until then the
          // old one still runs through the ghost.
          if (transition.started && !audio.paused && !transition.mainBegin) transition.mainBegin = now;
          const mainT = transition.mainBegin ? Math.min(1, (now - transition.mainBegin) / (secs * 1000)) : 0;
          if (fadeFactor !== mainT) {
            fadeFactor = mainT;
            applyVolume();
          }
          if ((ghostT >= 1 && mainT >= 1) || now - begin > 30000) stopGhost();
        }, 60);
        try {
          stepQueue(1);
        } catch {
          /* the ticker above restores the level anyway */
        } finally {
          if (transition && transition.ghost === ghost) transition.started = true;
        }
      },
      { once: true }
    );
  }

  function maybeTransition() {
    const mode = transitionMode();
    if (mode === 'off' || transition || audio.paused) return;
    const item = currentItem();
    if (!item || item.kind === 'radio' || !Number.isFinite(audio.duration) || audio.duration < 20) return;
    if (sleepTimer.endOfTrack) return;
    const next = nextQueueEntry();
    if (!next) return;
    const left = audio.duration - audio.currentTime;
    if (left <= 10 && !warmed.has(next.id)) {
      warmed.add(next.id);
      warmNext(next);
    }
    if (mode !== 'crossfade') return;
    const secs = crossfadeSecs();
    if (left <= secs && left > 1) startCrossfade(secs);
  }

  function transitionSettingsHtml() {
    const mode = transitionMode();
    return `
          <label class="toggle-row">
            <span>
              <strong>${t('settings.transition.title')}</strong>
              <small>${t('settings.transition.help')}</small>
            </span>
            <select id="opt-transition" class="select-input">
              <option value="off" ${mode === 'off' ? 'selected' : ''}>${t('settings.transition.off')}</option>
              <option value="gapless" ${mode === 'gapless' ? 'selected' : ''}>${t('settings.transition.gapless')}</option>
              <option value="crossfade" ${mode === 'crossfade' ? 'selected' : ''}>${t('settings.transition.crossfade')}</option>
            </select>
          </label>
          <label class="toggle-row" ${mode === 'crossfade' ? '' : 'hidden'}>
            <span>
              <strong>${t('settings.transition.lengthLabel')} <span id="crossfade-value">${crossfadeSecs()} s</span></strong>
              <small>${t('settings.transition.lengthHelp')}</small>
            </span>
            <input type="range" id="opt-crossfade" min="2" max="12" step="1" value="${crossfadeSecs()}" />
          </label>`;
  }

  /* --- Listening review ("Dein Jahr") ---------------------------------- */

  let stats = readJSON(STORAGE.stats, null) || { months: {} };
  if (!stats.months || typeof stats.months !== 'object') stats = { months: {} };
  // 1.23: weeks for the group week card – { "2026-W48": { secs, plays, artists: { name: secs } } }
  if (!stats.weeks || typeof stats.weeks !== 'object' || Array.isArray(stats.weeks)) stats.weeks = {};
  const GROUP = window.CMGroup;
  let group = GROUP.normalizeGroup(readJSON(STORAGE.group, {}));

  function statsWeek() {
    return CMStats.week(stats, GROUP.weekKey());
  }

  function persistGroup() {
    writeJSON(STORAGE.group, group);
  }

  function ownWeekCard() {
    const week = GROUP.weekKey();
    const row = stats.weeks[week] || { secs: 0, plays: 0, artists: {} };
    const artists = Object.entries(row.artists || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name);
    return GROUP.normalizeCard({ name: group.name, week, secs: row.secs, plays: row.plays, artists, at: Date.now() });
  }

  function weekLabel(week) {
    const match = /^(\d{4})-W(\d{2})$/.exec(String(week || ''));
    return match
      ? `${CMI18n.lang() === 'en' ? 'Wk' : 'KW'} ${Number(match[2])}/${match[1]}`
      : String(week || '');
  }

  function hoursMinutes(secs) {
    const total = Math.round((Number(secs) || 0) / 60);
    const hours = Math.floor(total / 60);
    return hours ? `${hours} h ${total % 60} min` : `${total} min`;
  }
  let statsTimer = null;
  let reviewPeriod = 'year';

  function monthKey(date = new Date()) {
    return CMStats.monthKey(date);
  }

  function statsMonth() {
    return CMStats.month(stats, new Date());
  }

  function saveStatsSoon() {
    if (statsTimer) return;
    statsTimer = setTimeout(() => {
      statsTimer = null;
      writeJSON(STORAGE.stats, stats);
    }, 20000);
  }

  function statsListen(item, secs) {
    if (!item || !(secs > 0)) return;
    CMStats.listen(stats, {
      secs,
      id: item.id,
      kind: item.kind,
      artist: primaryArtist(item.artist || ''),
      source: item.sourceLabel || (item.kind === 'local' ? 'Lokal' : item.kind) || 'Sonstige',
      entry: storable(item),
      at: new Date(),
      weekKey: GROUP.weekKey(),
    });
    saveStatsSoon();
  }

  function statsPlay(entry) {
    if (!entry || entry.kind === 'radio') return;
    CMStats.play(stats, {
      id: entry.id,
      artist: primaryArtist(entry.artist || ''),
      entry: storable(entry),
      at: new Date(),
      weekKey: GROUP.weekKey(),
    });
    saveStatsSoon();
  }

  function reviewData(period) {
    return CMStats.review(stats.months, { period, now: new Date() });
  }

  function reviewEntries() {
    return reviewData(reviewPeriod).topTracks.map((row) => row.e);
  }

  function minutes(secs) {
    return Math.round((secs || 0) / 60).toLocaleString(CMI18n.locale());
  }

  function barList(rows, unit) {
    const max = Math.max(1, ...rows.map((row) => row.value));
    return rows
      .map(
        (row) => `
          <div class="rv-row" title="${esc(row.label)}: ${esc(row.text)}">
            <span class="rv-label">${row.html || esc(row.label)}</span>
            <span class="rv-track"><i style="width:${Math.max(2, Math.round((row.value / max) * 100))}%"></i></span>
            <span class="rv-value">${esc(row.text)}</span>
          </div>`
      )
      .join('');
  }

  function columns(values, labels) {
    const max = Math.max(1, ...values);
    return `<div class="rv-columns">${values
      .map(
        (value, index) =>
          `<span class="rv-col" title="${esc(t('rv.barTitle', { label: labels[index], minutes: minutes(value) }))}"><i style="height:${value ? Math.max(4, Math.round((value / max) * 100)) : 0}%"></i><small>${esc(
            labels[index].length > 3 ? labels[index].slice(0, 3) : labels[index]
          )}</small></span>`
      )
      .join('')}</div>`;
  }

  function renderReview() {
    const host = $('#view-review');
    if (!host) return;
    const data = reviewData(reviewPeriod);
    const year = new Date().getFullYear();
    const heading =
      reviewPeriod === 'month'
        ? t('rv.headingMonth')
        : reviewPeriod === 'year'
          ? t('rv.headingYear', { year })
          : t('rv.headingAll');
    const empty = !data.secs && !data.plays;
    const monthNames = Array.from({ length: 12 }, (_value, month) =>
      new Intl.DateTimeFormat(CMI18n.locale(), { month: 'long' }).format(new Date(2024, month, 1))
    );
    const hourLabels = Array.from({ length: 24 }, (_value, hour) => t('rv.hour', { hour }));
    const periods = [
      ['month', t('rv.periodMonth')],
      ['year', t('rv.periodYear', { year })],
      ['all', t('rv.periodAll')],
    ];
    host.innerHTML = `
      <div class="page review-page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('rv.eyebrow')}</div>
            <h2>${t('rv.title', { heading: esc(heading) })}</h2>
            <p>${t('rv.note')}</p>
          </div>
          <div class="page-actions">
            <div class="radio-tags">${periods
              .map(([id, label]) => `<button class="radio-tag ${reviewPeriod === id ? 'active' : ''}" data-review-period="${id}">${esc(label)}</button>`)
              .join('')}</div>
            ${
              empty
                ? ''
                : `<select id="review-image-format" class="select-input" aria-label="${esc(t('rv.imageFormat'))}"><option value="story">${t('rv.story')}</option><option value="post">${t('rv.post')}</option></select><button class="btn ghost small" data-review-action="share-image">${t('rv.saveImage')}</button><button class="btn ghost small" data-review-action="copy-image">${t('rv.copyImage')}</button><button class="btn ghost small" data-review-action="copy">${t('rv.copySummary')}</button>`
            }
          </div>
        </div>
        ${
          empty
            ? `<div class="panel empty-search"><h3>${t('rv.emptyTitle')}</h3><p>${t('rv.emptyText')}</p></div>`
            : `
        <div class="rv-tiles">
          <div class="panel rv-tile"><strong>${minutes(data.secs)}</strong><span>${t('rv.minutesHeard')}</span></div>
          <div class="panel rv-tile"><strong>${data.plays.toLocaleString(CMI18n.locale())}</strong><span>${t('rv.tracksPlayed')}</span></div>
          <div class="panel rv-tile"><strong>${Object.keys(data.tracks).length.toLocaleString(CMI18n.locale())}</strong><span>${t('rv.differentTracks')}</span></div>
          <div class="panel rv-tile"><strong>${Object.keys(data.artists).length.toLocaleString(CMI18n.locale())}</strong><span>${t('rv.artists')}</span></div>
        </div>
        <div class="rv-grid">
          <div class="panel">
            <h3>${t('rv.topArtists')}</h3>
            ${
              data.topArtists.length
                ? barList(
                    data.topArtists.map(([name, row]) => ({
                      label: name,
                      html: `<span class="artist-link" data-artist="${esc(name)}">${esc(name)}</span>`,
                      value: row.s,
                      text: t('rv.minShort', { count: minutes(row.s) }),
                    }))
                  )
                : `<p class="muted">${t('rv.noArtists')}</p>`
            }
          </div>
          <div class="panel">
            <h3>${t('rv.when')}</h3>
            ${columns(data.hours, hourLabels)}
            ${
              data.topSource
                ? `<p class="muted small">${t('rv.mostly', {
                    source: esc(data.topSource[0]),
                    minutes: minutes(data.topSource[1]),
                  })}</p>`
                : ''
            }
          </div>
        </div>
        ${reviewPeriod === 'year' ? `<div class="panel rv-months"><h3>${t('rv.minutesPerMonth')}</h3>${columns(data.months, monthNames)}</div>` : ''}
        <div class="artist-section-head"><h3>${t('rv.topTracks')}</h3>${
          data.topTracks.length ? `<button class="link-btn" data-review-action="play">${t('rv.playAll')}</button>` : ''
        }</div>
        <div class="song-list">${data.topTracks.map((row, index) => songRow(row.e, index, 'review')).join('') || `<p class="muted">${t('rv.noTracks')}</p>`}</div>`
        }
        ${groupPanel()}
      </div>`;
  }

  /* Group week card: "Wer hört diese Woche am meisten?" – codes are shared by
   * the users themselves (WhatsApp, Discord …); nothing goes to a server. */
  function groupPanel() {
    const week = GROUP.weekKey();
    const own = ownWeekCard();
    const rows = GROUP.ranking(group, group.name ? own : Object.assign({}, own, { name: t('rv.you') }), week);
    const older = Object.values(group.members).filter((card) => card.week !== week).length;
    const list = rows.length
      ? rows
          .map(
            (row) => `<li class="${row.self ? 'self' : ''}">
              <span class="rv-rank">${row.rank}</span>
              <span class="rv-who"><strong>${
                row.self ? (group.name ? `${esc(row.name)} ${t('soc.you')}` : t('rv.you')) : esc(row.name)
              }</strong><small>${t('soc.weekRow', {
                secs: esc(hoursMinutes(row.secs)),
                plays: row.plays.toLocaleString(CMI18n.locale()),
                artists: row.artists.length ? ` · ${esc(row.artists[0])}` : '',
              })}</small></span>
              ${
                row.self
                  ? ''
                  : `<button class="icon-btn small" data-group-remove="${esc(GROUP.memberKey(row.name))}" title="${esc(
                      t('rv.removeFromGroup')
                    )}" aria-label="${esc(t('rv.removeName', { name: row.name }))}">×</button>`
              }
            </li>`
          )
          .join('')
      : '';
    return `
      <div class="panel rv-group" id="rv-group">
        <h3>${t('rv.groupTitle', { week: esc(weekLabel(week)) })}</h3>
        <p class="muted small">${t('rv.groupText')}</p>
        <div class="rv-group-row">
          <input id="rv-group-name" type="text" maxlength="${GROUP.NAME_MAX}" placeholder="${esc(t('rv.yourName'))}" value="${esc(group.name)}" spellcheck="false" />
          <button class="btn primary small" data-review-action="group-copy">${t('rv.copyCard')}</button>
        </div>
        <div class="rv-group-row">
          <input id="rv-group-code" type="text" placeholder="${esc(t('rv.pasteCode'))}" spellcheck="false" />
          <button class="btn ghost small" data-review-action="group-add">${t('rv.add')}</button>
        </div>
        <ol class="rv-group-list">${list}</ol>
        ${older ? `<p class="muted small">${t('rv.olderCards', { count: older })}</p>` : ''}
      </div>`;
  }

  function saveGroupName() {
    const field = $('#rv-group-name');
    if (!field) return group.name;
    const name = GROUP.normalizeCard({ name: field.value }).name;
    if (name !== group.name) {
      group = GROUP.normalizeGroup(Object.assign({}, group, { name }));
      persistGroup();
    }
    return group.name;
  }

  async function copyWeekCard() {
    if (!saveGroupName()) {
      toast(t('tst.groupNameFirst'));
      const field = $('#rv-group-name');
      if (field) field.focus();
      return '';
    }
    const card = ownWeekCard();
    const code = GROUP.encode(card);
    const top = card.artists.length ? t('rv.shareWeekTop', { artists: card.artists.join(', ') }) : '';
    const link = `https://bellocccyt.github.io/cleanmusic/g/#${code}`;
    const text = t('rv.shareWeek', {
      week: weekLabel(card.week),
      time: hoursMinutes(card.secs),
      plays: card.plays,
      top,
      link,
    });
    const ok = await bridge.copyText(text);
    toast(ok ? t('tst.weekCopied') : t('tst.copyNotPossible'));
    return code;
  }

  function addWeekCard() {
    const field = $('#rv-group-code');
    const result = GROUP.decode(field ? field.value : '');
    if (result.error) {
      toast(result.error);
      return false;
    }
    return addDecodedCard(result.card);
  }

  // cleanmusic://group?c=… (from the web page /g/#CM1-…): ask first, then add.
  async function importGroupLink(code, options = {}) {
    const result = GROUP.decode(code);
    if (result.error) {
      toast(result.error);
      return false;
    }
    const card = result.card;
    if (!options.confirm) {
      const ok = await askConfirm({
        title: t('rv.addCardTitle'),
        message: t('rv.addCardMessage', {
          name: card.name,
          time: hoursMinutes(card.secs),
          week: weekLabel(card.week),
          plays: card.plays,
        }),
        confirm: t('rv.add'),
      });
      if (!ok) return false;
    }
    const added = addDecodedCard(card);
    if (added) {
      showView('review');
      requestAnimationFrame(() => {
        const panel = $('#rv-group');
        if (panel) panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    }
    return added;
  }

  function addDecodedCard(card) {
    if (group.name && GROUP.memberKey(card.name) === GROUP.memberKey(group.name)) {
      toast(t('tst.ownCard'));
      return false;
    }
    const added = GROUP.addMember(group, card);
    if (!added.added) {
      toast(added.older ? t('tst.newerCard', { name: card.name }) : t('tst.cardFailed'));
      return false;
    }
    group = added.group;
    persistGroup();
    renderReview();
    const week = GROUP.weekKey();
    toast(
      card.week === week
        ? `${card.name} ist dabei: ${hoursMinutes(card.secs)} diese Woche.`
        : t('rv.olderCard', { name: card.name, week: weekLabel(card.week) })
    );
    return true;
  }

  async function copyReview() {
    const data = reviewData(reviewPeriod);
    const year = new Date().getFullYear();
    const label =
      reviewPeriod === 'month'
        ? t('rv.shareLabelMonth')
        : reviewPeriod === 'year'
          ? t('rv.shareLabelYear', { year })
          : t('rv.shareLabelAll');
    const artists = data.topArtists.slice(0, 3).map(([name]) => name).join(', ');
    const track = data.topTracks[0];
    const text = t('rv.shareText', {
      label,
      minutes: minutes(data.secs),
      plays: data.plays,
      artists: artists ? t('rv.shareArtists', { artists }) : '',
      top: track
        ? t('rv.shareTop', {
            title: track.e.title,
            artist: track.e.artist ? t('rv.shareTopArtist', { artist: track.e.artist }) : '',
          })
        : '',
    });
    const ok = await bridge.copyText(text);
    toast(ok ? t('tst.summaryCopied') : t('tst.copyNotPossible'));
  }

  async function reviewImageDataUrl(format = 'story') {
    const data = reviewData(reviewPeriod);
    if (!data.secs && !data.plays) return '';
    const story = format !== 'post';
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = story ? 1920 : 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const root = getComputedStyle(document.documentElement);
    const bg = root.getPropertyValue('--bg').trim();
    const panel = root.getPropertyValue('--panel-2').trim();
    const text = root.getPropertyValue('--text').trim();
    const muted = root.getPropertyValue('--muted').trim();
    const accent = root.getPropertyValue('--accent').trim();
    const accentRgb = root.getPropertyValue('--accent-rgb').trim();
    const accent2Rgb = root.getPropertyValue('--accent-2-rgb').trim();
    const height = canvas.height;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, height);
    ctx.fillStyle = `rgba(${accentRgb}, .17)`;
    ctx.beginPath(); ctx.ellipse(920, story ? 230 : 90, 340, 270, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${accent2Rgb}, .13)`;
    ctx.beginPath(); ctx.ellipse(120, height - 80, 350, 260, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = text;
    ctx.textBaseline = 'alphabetic';
    let logo = null;
    try {
      logo = new Image();
      logo.src = new URL('assets/logo.svg', location.href).href;
      await new Promise((resolve, reject) => { logo.onload = resolve; logo.onerror = reject; });
      ctx.drawImage(logo, 72, 68, 70, 70);
    } catch { logo = null; }
    ctx.font = '700 32px Segoe UI, sans-serif';
    ctx.fillText('CleanMusic', logo ? 160 : 72, 116);
    ctx.font = '600 26px Segoe UI, sans-serif';
    ctx.fillStyle = muted;
    ctx.fillText(t('rv.imageKicker'), 72, story ? 252 : 205);
    ctx.fillStyle = text;
    ctx.font = '700 52px Segoe UI, sans-serif';
    const yearTitle =
      reviewPeriod === 'month'
        ? t('rv.headingMonth')
        : reviewPeriod === 'year'
          ? t('rv.headingYear', { year: new Date().getFullYear() })
          : t('rv.headingAll');
    ctx.fillText(yearTitle, 72, story ? 330 : 275);
    ctx.fillStyle = panel;
    const summaryY = story ? 390 : 315;
    const summaryH = story ? 260 : 190;
    ctx.beginPath(); ctx.roundRect(72, summaryY, 936, summaryH, 28); ctx.fill();
    ctx.fillStyle = accent;
    ctx.font = '700 88px Segoe UI, sans-serif';
    ctx.fillText(minutes(data.secs), 112, summaryY + (story ? 128 : 115));
    ctx.fillStyle = text;
    ctx.font = '600 28px Segoe UI, sans-serif';
    ctx.fillText(t('rv.minutesHeard'), 116, summaryY + (story ? 174 : 154));
    ctx.fillStyle = muted;
    ctx.font = '500 24px Segoe UI, sans-serif';
    ctx.fillText(t('rv.imagePlays', {
      plays: data.plays.toLocaleString(CMI18n.locale()),
      source: data.topSource ? data.topSource[0] : '–',
    }), 116, summaryY + (story ? 220 : 170));

    const section = (title, rows, y, rowGap, maxRows) => {
      ctx.fillStyle = text;
      ctx.font = '700 30px Segoe UI, sans-serif';
      ctx.fillText(title, 80, y);
      rows.slice(0, maxRows).forEach((row, index) => {
        const label = Array.isArray(row) ? row[0] : row.title || '';
        const sub = Array.isArray(row) ? t('rv.imageSubArtists', { minutes: minutes(row[1].s) }) : row.artist || '';
        const rowY = y + 52 + index * rowGap;
        ctx.fillStyle = `rgba(${accentRgb}, .15)`;
        ctx.beginPath(); ctx.roundRect(72, rowY - 31, 936, rowGap - 5, 14); ctx.fill();
        ctx.fillStyle = accent;
        ctx.font = '700 22px Segoe UI, sans-serif';
        ctx.fillText(String(index + 1).padStart(2, '0'), 92, rowY + 1);
        ctx.fillStyle = text;
        ctx.font = '600 22px Segoe UI, sans-serif';
        ctx.fillText(String(label).slice(0, story ? 48 : 50), 150, rowY + 1);
        ctx.fillStyle = muted;
        ctx.font = '400 17px Segoe UI, sans-serif';
        ctx.fillText(String(sub).slice(0, 58), 150, rowY + 24);
      });
    };
    if (story) {
      section(t('rv.imageTopArtists'), data.topArtists.slice(0, 5), 735, 66, 5);
      section(t('rv.imageTopTracks'), data.topTracks.slice(0, 5).map((row) => row.e), 1200, 72, 5);
    } else {
      section(t('rv.imageTopArtists'), data.topArtists.slice(0, 5), 570, 47, 5);
      section(t('rv.imageTopTracks'), data.topTracks.slice(0, 5).map((row) => row.e), 820, 43, 5);
    }
    ctx.fillStyle = muted;
    ctx.font = '400 20px Segoe UI, sans-serif';
    ctx.fillText(t('rv.imageFooter'), 72, height - 42);
    try { return canvas.toDataURL('image/png'); } catch { return ''; }
  }

  async function shareReviewImage(copy = false) {
    const format = $('#review-image-format')?.value || 'story';
    const dataUrl = await reviewImageDataUrl(format);
    if (!dataUrl) { toast(t('tst.reviewImageFailed')); return; }
    const result = copy ? await bridge.copyPng(dataUrl) : await bridge.savePng(dataUrl);
    if (copy) toast(result ? t('tst.reviewCopied') : t('tst.copyFailed'));
    else if (result && result.ok) toast(t('tst.reviewSaved', { path: result.path }));
    else if (result && result.error) toast(result.error);
  }

  /* --- Cutter: BPM + waveform ------------------------------------------ */

  let bpmCache = readJSON(STORAGE.bpm, {}) || {};
  const bpmRunning = new Set();
  let bpmQueue = [];
  let bpmBusy = 0;
  let bpmRenderTimer = null;
  const TEMPOS = [
    { id: 'all', labelKey: 'cut.tempoAll' },
    { id: 'slow', labelKey: 'cut.tempoSlow', min: 0, max: 90 },
    { id: 'mid', labelKey: 'cut.tempoMid', min: 90, max: 120 },
    { id: 'fast', labelKey: 'cut.tempoFast', min: 120, max: 140 },
    { id: 'veryfast', labelKey: 'cut.tempoVeryFast', min: 140, max: 999 },
  ];

  function analysable(entry) {
    return Boolean(entry && entry.url && /^https:\/\//i.test(entry.url) && (entry.kind === 'stream' || entry.kind === 'preview'));
  }

  let decodeRate = 22050;
  async function decodeEntry(entry, options = {}) {
    if (!bridge.audioBytes) throw new Error(t('status.unavailable'));
    const result = await bridge.audioBytes(entry.url, { full: Boolean(options.full) });
    if (!result || result.error || !result.bytes) throw new Error((result && result.error) || t('status.audioUnavailable'));
    const bytes = result.bytes instanceof Uint8Array ? result.bytes : new Uint8Array(result.bytes);
    const context = new OfflineAudioContext(2, 1, options.rate || decodeRate);
    return context.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }

  // Tempo from the energy envelope (10 ms frames) by autocorrelation, 70–180 BPM.
  function estimateBpm(buffer) {
    const rate = buffer.sampleRate;
    const data = buffer.getChannelData(0);
    const start = Math.min(Math.max(0, data.length - rate * 20), Math.floor(rate * 3));
    const end = Math.min(data.length, start + Math.floor(rate * 30));
    const hop = Math.max(1, Math.floor(rate / 100));
    const env = [];
    let previous = 0;
    for (let at = start; at + hop <= end; at += hop) {
      let sum = 0;
      for (let k = at; k < at + hop; k += 2) sum += data[k] * data[k];
      const energy = Math.sqrt(sum / (hop / 2));
      env.push(Math.max(0, energy - previous));
      previous = energy;
    }
    if (env.length < 400) return 0;
    const score = (lag) => {
      let total = 0;
      for (let k = 0; k + lag < env.length; k += 1) total += env[k] * env[k + lag];
      return total;
    };
    let bestLag = 0;
    let best = 0;
    const scores = {};
    for (let lag = 33; lag <= 86; lag += 1) {
      scores[lag] = score(lag);
      if (scores[lag] > best) {
        best = scores[lag];
        bestLag = lag;
      }
    }
    if (!bestLag) return 0;
    // Octave check: music often repeats every half beat too – prefer the
    // double tempo when it fits almost as well (72 → 144 BPM).
    const half = Math.round(bestLag / 2);
    if (half >= 33) {
      const halfScore = Math.max(score(half - 1), score(half), score(half + 1));
      if (halfScore >= best * 0.55) {
        bestLag = [half - 1, half, half + 1].reduce((pick, lag) => (score(lag) > score(pick) ? lag : pick), half);
        best = score(bestLag);
      }
    }
    const left = scores[bestLag - 1] || score(bestLag - 1);
    const right = scores[bestLag + 1] || score(bestLag + 1);
    const curve = left - 2 * best + right;
    const shift = curve ? (0.5 * (left - right)) / curve : 0;
    let bpm = 6000 / (bestLag + Math.max(-0.5, Math.min(0.5, shift)));
    while (bpm < 70) bpm *= 2;
    while (bpm >= 180) bpm /= 2;
    return Math.round(bpm);
  }

  function bpmBadge(entry) {
    const bpm = bpmCache[entry.id];
    return bpm ? `<span class="song-preview bpm-badge" title="${esc(t('row.measuredTempo'))}">${bpm} BPM</span>` : '';
  }

  function queueBpm(entries) {
    entries
      .filter((entry) => analysable(entry) && !bpmCache[entry.id] && !bpmRunning.has(entry.id))
      .forEach((entry) => {
        bpmRunning.add(entry.id);
        bpmQueue.push(entry);
      });
    pumpBpm();
  }

  function pumpBpm() {
    while (bpmBusy < 2 && bpmQueue.length) {
      const entry = bpmQueue.shift();
      bpmBusy += 1;
      decodeEntry(entry)
        .then((buffer) => {
          const bpm = estimateBpm(buffer);
          if (bpm) {
            bpmCache[entry.id] = bpm;
            const ids = Object.keys(bpmCache);
            if (ids.length > 3000) ids.slice(0, ids.length - 3000).forEach((id) => delete bpmCache[id]);
            writeJSON(STORAGE.bpm, bpmCache);
          }
        })
        .catch(() => {})
        .finally(() => {
          // A failed decode must not block the title forever: bpmCache alone
          // decides whether it is measured again on the next try.
          bpmRunning.delete(entry.id);
          bpmBusy -= 1;
          clearTimeout(bpmRenderTimer);
          bpmRenderTimer = setTimeout(() => {
            if (state.view === 'creator') renderCreatorList();
          }, 400);
          pumpBpm();
        });
    }
  }

  function tempoOf(id) {
    return TEMPOS.find((tempo) => tempo.id === id) || TEMPOS[0];
  }

  function filterByTempo(items) {
    const tempo = tempoOf(state.creator.tempo);
    if (tempo.id === 'all') return items;
    return items.filter((entry) => {
      const bpm = bpmCache[entry.id];
      return bpm && bpm >= tempo.min && bpm < tempo.max;
    });
  }

  function tempoRow(tab) {
    if (!tab || tab.kind === 'plugin' || isSfxTab(tab)) return '';
    const list = creatorList();
    const items = list ? list.items : [];
    const open = items.filter((entry) => analysable(entry) && !bpmCache[entry.id]).length;
    const active = state.creator.tempo || 'all';
    return `
      <div class="radio-tags tempo-row">
        <span class="muted small">${t('cut.tempoLabel')}</span>
        ${TEMPOS.map((tempo) => `<button class="radio-tag ${active === tempo.id ? 'active' : ''}" data-tempo="${tempo.id}">${esc(t(tempo.labelKey))}</button>`).join('')}
        ${open ? `<button class="link-btn" data-tempo-measure>${bpmQueue.length || bpmBusy ? t('cut.tempoMeasuring', { count: open }) : t('cut.tempoMeasure', { count: open })}</button>` : ''}
      </div>`;
  }

  // Waveform + cut markers for the creator title that is playing.
  const cut = { id: null, peaks: null, duration: 0, in: 0, out: 0, loop: false, exportOptions: { fadeIn: 0, fadeOut: 0, normalize: false, loop: false, loopMs: 150 }, loading: false, error: null };

  function cutEntry() {
    const item = currentItem();
    return item && analysable(item) ? item : null;
  }

  async function loadWaveform(entry) {
    cut.id = entry.id;
    cut.peaks = null;
    cut.loading = true;
    cut.error = null;
    cut.in = 0;
    cut.out = 0;
    cut.loop = false;
    cut.exportOptions = { fadeIn: 0, fadeOut: 0, normalize: false, loop: false, loopMs: 150 };
    renderCutPanel();
    try {
      const buffer = await decodeEntry(entry, { full: true });
      if (cut.id !== entry.id) return;
      const data = buffer.getChannelData(0);
      const bars = 480;
      const size = Math.max(1, Math.floor(data.length / bars));
      const peaks = [];
      for (let bar = 0; bar < bars; bar += 1) {
        let peak = 0;
        const from = bar * size;
        for (let k = from; k < from + size && k < data.length; k += 4) peak = Math.max(peak, Math.abs(data[k]));
        peaks.push(peak);
      }
      const top = Math.max(0.01, ...peaks);
      cut.peaks = peaks.map((value) => value / top);
      cut.duration = buffer.duration;
      cut.out = buffer.duration;
      if (!bpmCache[entry.id]) {
        const bpm = estimateBpm(buffer);
        if (bpm) {
          bpmCache[entry.id] = bpm;
          writeJSON(STORAGE.bpm, bpmCache);
        }
      }
    } catch (error) {
      if (cut.id === entry.id) cut.error = error.message;
    }
    if (cut.id === entry.id) {
      cut.loading = false;
      renderCutPanel();
    }
  }

  function canExportCut(entry) {
    const key = licenseKey(entry && entry.license);
    return Boolean(entry && (key === 'free' || key === 'by') && state.settings.downloads === 'cutting' && bridge.cutSave);
  }

  function renderCutPanel() {
    const host = $('#cut-panel');
    if (!host) return;
    const entry = cutEntry();
    if (!entry) {
      host.innerHTML = '';
      host.hidden = true;
      return;
    }
    host.hidden = false;
    if (cut.id !== entry.id) {
      loadWaveform(entry);
      return;
    }
    const length = Math.max(0, cut.out - cut.in);
    host.innerHTML = `
      <div class="panel cut-panel">
        <div class="cut-head">
          <strong>${t('cut.waveTitle', { title: esc(entry.title) })}</strong>
          <span class="muted small">${t('cut.waveInfo', {
            bpm: bpmCache[entry.id] ? `${bpmCache[entry.id]} BPM · ` : '',
            start: fmtTime(cut.in),
            end: fmtTime(cut.out),
            length: fmtTime(length),
          })}</span>
        </div>
        ${
          cut.loading
            ? `<div class="search-status"><span class="spinner small"></span><span>${t('cut.waveLoading')}</span></div>`
            : cut.error
              ? `<p class="muted small">${esc(cut.error)}</p>`
              : '<canvas id="cut-wave" class="cut-wave" height="84"></canvas>'
        }
        <div class="row cut-actions">
          <button class="btn ghost small" data-cut="in" title="${esc(t('cut.setInTitle'))}">${t('cut.setIn')}</button>
          <button class="btn ghost small" data-cut="out" title="${esc(t('cut.setOutTitle'))}">${t('cut.setOut')}</button>
          <button class="btn ${cut.loop ? 'primary' : 'ghost'} small" data-cut="loop">${cut.loop ? t('cut.loopOn') : t('cut.loopOff')}</button>
          <button class="btn ghost small" data-cut="reset">${t('cut.reset')}</button>
          <button class="btn ghost small" data-cut="copy" title="${esc(t('cut.copyMarksTitle'))}">${t('cut.copyMarks')}</button>
          ${canExportCut(entry) ? `<button class="btn ghost small" data-cut="save" title="${esc(t('cut.saveWavTitle'))}">${t('cut.saveWav')}</button>` : ''}
        </div>
        ${canExportCut(entry) ? `<div class="cut-export-options">
          <label>${t('st.fadeIn')} <output id="cut-fade-in-label">${Number(cut.exportOptions.fadeIn).toFixed(1)} s</output><input type="range" min="0" max="5" step="0.1" id="cut-fade-in" value="${cut.exportOptions.fadeIn}" /></label>
          <label>${t('st.fadeOut')} <output id="cut-fade-out-label">${Number(cut.exportOptions.fadeOut).toFixed(1)} s</output><input type="range" min="0" max="5" step="0.1" id="cut-fade-out" value="${cut.exportOptions.fadeOut}" /></label>
          <label class="toggle-row"><span><strong>${t('cut.normalize')}</strong><small>${t('cut.normalizeHint')}</small></span><input type="checkbox" id="cut-normalize" ${cut.exportOptions.normalize ? 'checked' : ''} /></label>
          <label class="toggle-row"><span><strong>${t('cut.loopable')}</strong><small>${t('cut.loopableHint')}</small></span><input type="checkbox" id="cut-loopable" ${cut.exportOptions.loop ? 'checked' : ''} /></label>
          <label class="${cut.exportOptions.loop ? '' : 'is-off'}">${t('cut.loopTransition')} <output id="cut-loop-ms-label">${cut.exportOptions.loopMs} ms</output><input type="range" min="50" max="500" step="50" id="cut-loop-ms" value="${cut.exportOptions.loopMs}" ${cut.exportOptions.loop ? '' : 'disabled'} /></label>
        </div>` : ''}
      </div>`;
    drawWave();
  }

  function drawWave() {
    const canvas = $('#cut-wave');
    if (!canvas || !cut.peaks) return;
    const width = canvas.clientWidth || 600;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(84 * ratio);
    }
    const ctx = canvas.getContext('2d');
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue('--accent').trim() || '#5b8cff';
    const muted = styles.getPropertyValue('--muted-2').trim() || '#5f6a7c';
    const text = styles.getPropertyValue('--text').trim() || '#fff';
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, 84);
    const duration = cut.duration || 1;
    const inX = (cut.in / duration) * width;
    const outX = (cut.out / duration) * width;
    const step = width / cut.peaks.length;
    cut.peaks.forEach((peak, index) => {
      const x = index * step;
      const h = Math.max(1, peak * 76);
      ctx.fillStyle = x >= inX && x <= outX ? accent : muted;
      ctx.fillRect(x, 42 - h / 2, Math.max(1, step - 1), h);
    });
    ctx.fillStyle = text;
    ctx.fillRect(Math.round(inX), 0, 2, 84);
    ctx.fillRect(Math.round(outX) - 2, 0, 2, 84);
    const item = currentItem();
    if (item && item.id === cut.id && Number.isFinite(audio.currentTime)) {
      const x = Math.round((audio.currentTime / duration) * width);
      ctx.fillStyle = text;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, 0, 1, 84);
      ctx.globalAlpha = 1;
    }
  }

  function setCutMark(which) {
    const item = currentItem();
    if (!item || item.id !== cut.id || !cut.duration) return;
    const time = Math.max(0, Math.min(cut.duration, audio.currentTime || 0));
    if (which === 'in') {
      cut.in = time;
      if (cut.out <= cut.in) cut.out = cut.duration;
    } else {
      cut.out = time;
      if (cut.in >= cut.out) cut.in = 0;
    }
    renderCutPanel();
  }

  function cutTick() {
    if (!cut.peaks) return;
    const item = currentItem();
    if (!item || item.id !== cut.id) return;
    if (cut.loop && cut.out - cut.in > 0.5 && (audio.currentTime >= cut.out || audio.currentTime < cut.in - 0.3)) {
      audio.currentTime = cut.in;
    }
    if (state.view === 'creator') drawWave();
  }

  function processSlice(buffer, from, to, options = {}) {
    const rate = buffer.sampleRate;
    const channels = Math.min(2, buffer.numberOfChannels);
    const start = Math.max(0, Math.floor(from * rate));
    const end = Math.min(buffer.length, Math.floor(to * rate));
    const frames = Math.max(0, end - start);
    if (!frames) return { channels: [], frames: 0, rate };
    const audioData = Array.from({ length: channels }, (_value, channel) => Float32Array.from(buffer.getChannelData(channel).subarray(start, end)));
    const fadeInFrames = Math.min(frames, Math.round(Math.max(0, Math.min(5, Number(options.fadeIn) || 0)) * rate));
    const fadeOutFrames = Math.min(frames, Math.round(Math.max(0, Math.min(5, Number(options.fadeOut) || 0)) * rate));
    for (let frame = 0; frame < frames; frame += 1) {
      let envelope = 1;
      if (fadeInFrames > 1 && frame < fadeInFrames) envelope *= frame / (fadeInFrames - 1);
      if (fadeOutFrames > 1 && frame >= frames - fadeOutFrames) envelope *= (frames - 1 - frame) / (fadeOutFrames - 1);
      for (let channel = 0; channel < channels; channel += 1) audioData[channel][frame] *= Math.max(0, envelope);
    }
    const loopFrames = options.loop
      ? Math.min(Math.round(Math.max(50, Math.min(500, Number(options.loopMs) || 150)) * rate / 1000), Math.floor(frames / 2))
      : 0;
    if (loopFrames > 1) {
      for (let i = 0; i < loopFrames; i += 1) {
        const phase = i / (loopFrames - 1);
        const outgoing = Math.cos(phase * Math.PI / 2);
        const incoming = Math.sin(phase * Math.PI / 2);
        for (let channel = 0; channel < channels; channel += 1) {
          const tail = frames - loopFrames + i;
          audioData[channel][tail] = audioData[channel][tail] * outgoing + audioData[channel][i] * incoming;
        }
      }
    }
    if (options.normalize) {
      let peak = 0;
      audioData.forEach((channel) => channel.forEach((sample) => { peak = Math.max(peak, Math.abs(sample)); }));
      if (peak > 0) {
        const scale = Math.pow(10, -1 / 20) / peak;
        audioData.forEach((channel) => { for (let i = 0; i < channel.length; i += 1) channel[i] *= scale; });
      }
    }
    return { channels: audioData, frames, rate };
  }

  function encodeWav(channels, rate, frames) {
    const count = Math.max(0, Number.isFinite(frames) ? frames : (channels[0] ? channels[0].length : 0));
    const ch = Math.max(1, Math.min(2, channels.length));
    if (!count) return new Uint8Array(0);
    const out = new DataView(new ArrayBuffer(44 + count * ch * 2));
    const write = (offset, textValue) => [...textValue].forEach((char, index) => out.setUint8(offset + index, char.charCodeAt(0)));
    write(0, 'RIFF');
    out.setUint32(4, 36 + count * ch * 2, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    out.setUint32(16, 16, true);
    out.setUint16(20, 1, true);
    out.setUint16(22, ch, true);
    out.setUint32(24, rate, true);
    out.setUint32(28, rate * ch * 2, true);
    out.setUint16(32, ch * 2, true);
    out.setUint16(34, 16, true);
    write(36, 'data');
    out.setUint32(40, count * ch * 2, true);
    let offset = 44;
    for (let frame = 0; frame < count; frame += 1) {
      for (let channel = 0; channel < ch; channel += 1) {
        const sample = Math.max(-1, Math.min(1, channels[channel][frame] || 0));
        out.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return new Uint8Array(out.buffer);
  }

  function wavBytes(buffer, from, to, options = {}) {
    const slice = processSlice(buffer, from, to, options);
    if (!slice.frames) return new Uint8Array(0);
    return encodeWav(slice.channels, slice.rate, slice.frames);
  }

  // Studio: mix all clips in timeline order into one stereo channel pair.
  // A clip's `transition` crossfades its head with the previous clip's tail.
  function renderTimeline(clips, buffers, rate) {
    const layout = CMStudio ? CMStudio.timelineLayout(clips) : { rows: [], total: 0 };
    const totalFrames = Math.max(0, Math.round(layout.total * rate));
    const master = [new Float32Array(totalFrames), new Float32Array(totalFrames)];
    layout.rows.forEach((row, index) => {
      const clip = clips[index];
      const buffer = buffers.get(clip.key);
      if (!buffer) return;
      const nextOverlap = index + 1 < clips.length ? layout.rows[index + 1].overlap : 0;
      const slice = processSlice(buffer, clip.in, clip.out, clip);
      if (!slice.frames) return;
      const inFade = Math.max(0, Math.round(row.overlap * rate));
      const outFade = Math.max(0, Math.round(nextOverlap * rate));
      const startFrame = Math.max(0, Math.round(row.start * rate));
      for (let channel = 0; channel < 2; channel += 1) {
        const data = slice.channels[channel] || new Float32Array(slice.frames);
        const target = master[channel];
        for (let frame = 0; frame < slice.frames; frame += 1) {
          let envelope = 1;
          if (inFade > 1 && frame < inFade) envelope *= frame / (inFade - 1);
          if (outFade > 1 && frame >= slice.frames - outFade) envelope *= (slice.frames - 1 - frame) / (outFade - 1);
          const at = startFrame + frame;
          if (at >= 0 && at < totalFrames) target[at] += data[frame] * Math.max(0, envelope);
        }
      }
    });
    return { channels: master, frames: totalFrames };
  }

  async function saveCut() {
    const entry = cutEntry();
    if (!entry || entry.id !== cut.id || !canExportCut(entry)) return;
    if (cut.out - cut.in < 0.2) {
      toast('Setz erst Start und Ende.');
      return;
    }
    toast('Ausschnitt wird gespeichert …');
    try {
      const buffer = await decodeEntry(entry, { full: true, rate: 44100 });
      const options = Object.assign({}, cut.exportOptions);
      const bytes = wavBytes(buffer, cut.in, cut.out, options);
      const changes = [
        'Ausschnitt',
        options.fadeIn ? `Fade-in ${Number(options.fadeIn).toFixed(1)} s` : '',
        options.fadeOut ? `Fade-out ${Number(options.fadeOut).toFixed(1)} s` : '',
        options.normalize ? 'normalisiert auf −1 dBFS' : '',
        options.loop ? t('cut.loopTransitionChange', { ms: Math.max(50, Math.min(500, Number(options.loopMs) || 150)) }) : '',
      ].filter(Boolean).join(', ');
      const result = await bridge.cutSave({
        bytes,
        title: entry.title,
        artist: entry.artist,
        license: entry.license,
        licenseUrl: entry.licenseUrl,
        credit: entry.credit,
        link: entry.link,
        from: cut.in,
        to: cut.out,
        changes,
        folder: state.settings.downloadDir,
      });
      toast(result && result.ok ? `Gespeichert: ${result.name} – zum Schnittprogramm ziehen` : (result && result.error) || 'Speichern fehlgeschlagen');
    } catch (error) {
      toast(`Speichern fehlgeschlagen: ${error.message}`);
    }
  }

  // Studio: render the whole timeline (all clips in order) into one WAV.
  async function exportProject() {
    const project = activeCutProject();
    if (!project || !project.clips.length) {
      toast('Kein Projekt oder keine Clips zum Exportieren.');
      return;
    }
    if (!bridge.studioExport) {
      toast(t('tst.exportDesktopOnly'));
      return;
    }
    if (!CMStudio || !CMStudio.isStreamSafe(project.clips)) {
      toast('Nicht alle Clips sind stream-sicher. Export nur mit CC0, CC BY, Public Domain oder NCS.');
      return;
    }
    const clips = project.clips.filter((clip) => clip.url && clip.out > clip.in);
    if (!clips.length) {
      toast(t('tst.noAudibleClip'));
      return;
    }
    toast('Projekt wird gerendert …');
    try {
      const buffers = new Map();
      for (const clip of clips) {
        if (!buffers.has(clip.key)) {
          buffers.set(clip.key, await decodeEntry({ id: clip.key, url: clip.url, kind: 'stream' }, { full: true, rate: 44100 }));
        }
      }
      const rate = 44100;
      const rendered = renderTimeline(clips, buffers, rate);
      const bytes = encodeWav(rendered.channels, rate, rendered.frames);
      const result = await bridge.studioExport({
        bytes,
        name: project.name,
        text: projectCreditsText(project),
        clips: clips.map((clip) => ({
          title: clip.title,
          artist: clip.artist,
          license: clip.license,
          credit: clip.credit,
          from: clip.in,
          to: clip.out,
          changes: CMStudio.clipChanges(clip),
        })),
        folder: state.settings.downloadDir,
      });
      toast(result && result.ok ? `Projekt gespeichert: ${result.name} – inklusive Credit-.txt` : (result && result.error) || 'Export fehlgeschlagen');
    } catch (error) {
      toast(`Export fehlgeschlagen: ${error.message}`);
    }
  }

  // Studio: rough timeline preview. Plays each clip's trimmed range in order
  // through a dedicated Audio element, so the main player and its analysis
  // chain stay untouched. Fades/crossfades only apply to the export.
  const studioPreview = { audio: null, clips: [], index: -1, playing: false, token: 0 };

  function previewStop() {
    const p = studioPreview;
    if (p.audio) {
      p.audio.pause();
      p.audio.removeAttribute('src');
      try {
        p.audio.load();
      } catch {
        /* ignore */
      }
    }
    p.playing = false;
    p.index = -1;
    p.clips = [];
    const button = $('#studio-preview');
    if (button) button.textContent = '▶ Vorschau';
  }

  function previewPlay() {
    const p = studioPreview;
    const clip = p.clips[p.index];
    if (!clip) {
      previewStop();
      return;
    }
    const audioEl = p.audio;
    const token = ++p.token;
    const start = () => {
      audioEl.removeEventListener('loadedmetadata', start);
      if (!p.playing || p.token !== token) return;
      try {
        audioEl.currentTime = clip.in;
      } catch {
        /* ignore */
      }
      audioEl.play().catch(() => {
        if (p.token === token) previewNext();
      });
    };
    audioEl.addEventListener('loadedmetadata', start);
    audioEl.src = clip.url;
    audioEl.load();
  }

  function previewNext() {
    const p = studioPreview;
    if (!p.playing) return;
    p.index += 1;
    if (p.index >= p.clips.length) {
      previewStop();
      return;
    }
    previewPlay();
  }

  function previewToggle() {
    const p = studioPreview;
    if (p.playing) {
      previewStop();
      return;
    }
    const project = activeCutProject();
    if (!project) return;
    const clips = project.clips.filter((clip) => clip.url && clip.out > clip.in);
    if (!clips.length) {
      toast(t('tst.noPreviewClip'));
      return;
    }
    if (!p.audio) {
      p.audio = new Audio();
      p.audio.preload = 'auto';
      p.audio.addEventListener('ended', () => previewNext());
      p.audio.addEventListener('timeupdate', () => {
        const clip = p.clips[p.index];
        if (p.playing && clip && p.audio.currentTime >= clip.out - 0.05) previewNext();
      });
      p.audio.addEventListener('error', () => previewNext());
    }
    audio.pause();
    p.clips = clips;
    p.index = 0;
    p.playing = true;
    const button = $('#studio-preview');
    if (button) button.textContent = '⏹ Stopp';
    previewPlay();
  }

  function wireCutterExtras() {
    const view = $('#view-creator');
    if (view) {
      view.addEventListener('click', async (event) => {
        const tempo = event.target.closest('[data-tempo]');
        if (tempo) {
          state.creator.tempo = tempo.dataset.tempo;
          if (state.creator.tempo !== 'all') queueBpm(creatorList() ? creatorList().items : []);
          renderCreator();
          return;
        }
        if (event.target.closest('[data-tempo-measure]')) {
          queueBpm(creatorList() ? creatorList().items : []);
          renderCreator();
          return;
        }
        const button = event.target.closest('[data-cut]');
        if (button) {
          switch (button.dataset.cut) {
            case 'in':
            case 'out':
              setCutMark(button.dataset.cut);
              return;
            case 'loop':
              cut.loop = !cut.loop;
              if (cut.loop && cut.out > cut.in) audio.currentTime = cut.in;
              renderCutPanel();
              return;
            case 'reset':
              cut.in = 0;
              cut.out = cut.duration;
              cut.loop = false;
              renderCutPanel();
              return;
            case 'copy': {
              const ok = await bridge.copyText(`${fmtTime(cut.in)} – ${fmtTime(cut.out)} (${fmtTime(cut.out - cut.in)})`);
              toast(ok ? t('cut.marksCopied') : t('cut.copyFailShort'));
              return;
            }
            case 'save':
              saveCut();
              return;
            default:
              return;
          }
        }
        const canvas = event.target.closest('#cut-wave');
        if (canvas && cut.duration) {
          const item = currentItem();
          if (!item || item.id !== cut.id) return;
          const rect = canvas.getBoundingClientRect();
          audio.currentTime = Math.max(0, Math.min(cut.duration, ((event.clientX - rect.left) / rect.width) * cut.duration));
          drawWave();
        }
      });
      view.addEventListener('input', (event) => {
        const ids = { 'cut-fade-in': 'fadeIn', 'cut-fade-out': 'fadeOut', 'cut-loop-ms': 'loopMs' };
        const key = ids[event.target.id];
        if (!key) return;
        cut.exportOptions[key] = Number(event.target.value) || 0;
        const label = $(`#${event.target.id}-label`);
        if (label) label.textContent = key === 'loopMs' ? `${cut.exportOptions[key]} ms` : `${cut.exportOptions[key].toFixed(1)} s`;
      });
      view.addEventListener('change', (event) => {
        if (event.target.id === 'cut-normalize') cut.exportOptions.normalize = event.target.checked;
        else if (event.target.id === 'cut-loopable') {
          cut.exportOptions.loop = event.target.checked;
          renderCutPanel();
        } else if (event.target.id === 'cut-fade-in') cut.exportOptions.fadeIn = Number(event.target.value) || 0;
        else if (event.target.id === 'cut-fade-out') cut.exportOptions.fadeOut = Number(event.target.value) || 0;
        else if (event.target.id === 'cut-loop-ms') cut.exportOptions.loopMs = Number(event.target.value) || 150;
        const clipTrim = event.target.closest('[data-clip-in], [data-clip-out]');
        if (clipTrim) {
          const project = activeCutProject();
          const index = Number(clipTrim.dataset.clipIn != null ? clipTrim.dataset.clipIn : clipTrim.dataset.clipOut);
          const clip = project && project.clips[index];
          if (!clip) return;
          const value = Math.max(0, Number(event.target.value) || 0);
          if (clipTrim.dataset.clipIn != null) clip.in = Math.min(value, clip.out);
          else clip.out = Math.max(value, clip.in);
          persistCutProjects();
          renderCredits();
        }
        const clipFx = event.target.closest('[data-clip-fx]');
        if (clipFx) {
          const [at, field] = String(clipFx.dataset.clipFx).split(':');
          const project = activeCutProject();
          const clip = project && project.clips[Number(at)];
          if (!clip) return;
          if (field === 'normalize' || field === 'loop') clip[field] = event.target.checked;
          else if (field === 'loopMs') clip.loopMs = Math.max(50, Math.min(500, Math.round(Number(event.target.value) || 150)));
          else clip[field] = Math.max(0, Math.min(5, Number(event.target.value) || 0));
          persistCutProjects();
          if (field === 'transition' && CMStudio) {
            const total = $('#studio-total');
            if (total) total.textContent = fmtTime(CMStudio.totalDuration(project.clips));
          }
        }
      });
    }
    document.addEventListener('keydown', (event) => {
      if (state.view !== 'creator' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target.closest && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'i' || event.key === 'I') setCutMark('in');
      if (event.key === 'o' || event.key === 'O') setCutMark('out');
    });
  }

  function wireReview() {
    const view = $('#view-review');
    if (view) {
      view.addEventListener('click', (event) => {
        const period = event.target.closest('[data-review-period]');
        if (period) {
          reviewPeriod = period.dataset.reviewPeriod;
          renderReview();
          return;
        }
        const action = event.target.closest('[data-review-action]');
        if (!action) return;
        if (action.dataset.reviewAction === 'copy') copyReview();
        if (action.dataset.reviewAction === 'play') playList('review', 0);
        if (action.dataset.reviewAction === 'share-image') shareReviewImage(false);
        if (action.dataset.reviewAction === 'copy-image') shareReviewImage(true);
        if (action.dataset.reviewAction === 'group-copy') copyWeekCard();
        if (action.dataset.reviewAction === 'group-add') addWeekCard();
      });
      view.addEventListener('click', (event) => {
        const remove = event.target.closest('[data-group-remove]');
        if (!remove) return;
        const key = remove.dataset.groupRemove;
        if (!group.members[key]) return;
        const name = group.members[key].name;
        delete group.members[key];
        persistGroup();
        renderReview();
        toast(`${name} aus der Gruppe entfernt`);
      });
      view.addEventListener('change', (event) => {
        if (event.target.id === 'rv-group-name') {
          saveGroupName();
          renderReview();
        }
      });
      view.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.id === 'rv-group-code') addWeekCard();
      });
    }
    window.addEventListener('beforeunload', () => {
      clearTimeout(statsTimer);
      writeJSON(STORAGE.stats, stats);
    });
  }

  let lastCutId = null;
  function syncCutPanel() {
    if (state.view !== 'creator') return;
    const entry = cutEntry();
    const id = entry ? entry.id : null;
    if (id === lastCutId) return;
    lastCutId = id;
    renderCutPanel();
  }

  /* ---------------------------------------------------------------- *
   * 1.8: download list with search
   * ---------------------------------------------------------------- */

  const dlView = { files: [], base: '', loading: false, error: null, query: '', folder: 'all' };
  let dlSearchTimer = null;

  function creditField(text, label) {
    const match = String(text || '').match(new RegExp(`^${label}:\\s*(.+)$`, 'mi'));
    return match ? match[1].trim() : '';
  }

  function downloadItem(file) {
    const credit = file.credit || '';
    const stem = file.name.replace(/\.[^.]+$/, '');
    const title = creditField(credit, t('tst.title')) || stem.replace(/^.+? - /, '') || stem;
    const artist = creditField(credit, 'Von') || (stem.includes(' - ') ? stem.split(' - ')[0] : '');
    const licenseLine = creditField(credit, 'Lizenz');
    const license = (licenseLine.match(/^(CC0|CC BY(?:-SA)?(?: \d\.\d)?|Public Domain|NCS)/i) || [])[1] || (licenseLine ? licenseLine.split(' ')[0] : '');
    const creditLines = credit.split(/\r?\n/);
    const creditAt = creditLines.findIndex((line) => /^Credit für deine Videobeschreibung:/i.test(line));
    return {
      id: `dl:${file.path}`,
      kind: 'local',
      source: 'local',
      sourceLabel: file.folder || 'Download',
      title,
      artist,
      album: '',
      artwork: '',
      duration: 0,
      url: file.url,
      link: creditField(credit, 'Quelle'),
      path: file.path,
      dir: file.folder || '',
      license,
      credit: creditAt >= 0 ? (creditLines[creditAt + 1] || '').trim() : '',
      creditText: credit,
      size: file.size,
      at: file.at,
      fileName: file.name,
    };
  }

  function dlWords(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .split(/[^a-z0-9äöüß]+/)
      .filter(Boolean);
  }

  function visibleDownloads() {
    const words = dlWords(dlView.query);
    return dlView.files.filter((item) => {
      if (dlView.folder !== 'all' && item.dir !== dlView.folder) return false;
      if (!words.length) return true;
      const haystack = dlWords(`${item.title} ${item.artist} ${item.fileName} ${item.dir} ${item.license} ${item.creditText}`).join(' ');
      return words.every((word) => haystack.includes(word));
    });
  }

  async function loadDownloads() {
    if (!bridge.downloadsList) return;
    dlView.loading = true;
    renderDownloads();
    let result;
    try {
      result = await bridge.downloadsList(state.settings.downloadDir || '');
    } catch (error) {
      result = { files: [], error: error.message };
    }
    dlView.loading = false;
    dlView.error = (result && result.error) || null;
    dlView.base = (result && result.base) || '';
    dlView.files = ((result && result.files) || []).map(downloadItem);
    if (dlView.folder !== 'all' && !dlView.files.some((item) => item.dir === dlView.folder)) dlView.folder = 'all';
    renderDownloads();
  }

  function downloadRows(items) {
    return items
      .map((item, index) => {
        const playing = isPlayingId(item.id);
        const date = item.at ? new Date(item.at).toLocaleDateString(CMI18n.locale() === 'en' ? 'en-GB' : 'de-DE') : '';
        return `
          <div class="dl-row song-row ${playing ? 'playing' : ''}" data-list="downloads" data-index="${index}" title="${esc(item.path)}">
            <span class="dl-ic">${playing ? EQ : '♪'}</span>
            <span class="dl-meta">
              <span class="song-title">${esc(item.title)}</span>
              <span class="song-sub">${esc([item.artist, item.dir, date, fmtSize(item.size)].filter(Boolean).join(' · '))}</span>
            </span>
            ${item.license ? `<span class="lic-badge" data-lic="${licenseKey(item.license)}">${esc(item.license)}</span>` : ''}
            <span class="dl-actions">
              <button class="icon-btn dl-btn done" data-dl-file="${esc(item.path)}" data-dl-act="reveal" data-index="${index}" draggable="true" title="${t('dl.dragHint')}">${ICONS.file}</button>
              ${item.credit ? `<button class="icon-btn" data-dl-act="credit" data-index="${index}" title="${t('dl.copyCredit')}">${ICONS.copy}</button>` : ''}
              <button class="icon-btn" data-dl-act="reveal" data-index="${index}" title="${t('dl.showInFolder')}">${ICONS.folder || '📁'}</button>
            </span>
          </div>`;
      })
      .join('');
  }

  function renderDownloads() {
    const host = $('#view-downloads');
    if (!host) return;
    const folders = Array.from(new Set(dlView.files.map((item) => item.dir).filter(Boolean))).sort((a, b) => a.localeCompare(b, CMI18n.locale()));
    const items = visibleDownloads();
    const focused = document.activeElement && document.activeElement.id === 'dl-search';
    host.innerHTML = `
      <div class="page downloads-page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('dl.eyebrow')}</div>
            <h2>${t('nav.downloads')}</h2>
            <p>${dlView.base ? esc(dlView.base) : t('dl.intro')}</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost small" data-dl-page="pick" title="${t('dl.changeFolderTitle')}">${t('dl.changeFolder')}</button>
            <button class="btn ghost small" data-dl-page="refresh">${t('playlist.refresh')}</button>
            <button class="btn ghost small" data-dl-page="open">${t('dl.openFolder')}</button>
          </div>
        </div>
        <div class="radio-search dl-search">
          <input id="dl-search" type="search" value="${esc(dlView.query)}" placeholder="${t('dl.searchPlaceholder')}" autocomplete="off" spellcheck="false" />
        </div>
        ${
          folders.length > 1
            ? `<div class="radio-tags dl-folders">${[['all', t('common.all')], ...folders.map((name) => [name, name])]
                .map(
                  ([id, label]) =>
                    `<button class="radio-tag ${dlView.folder === id ? 'active' : ''}" data-dl-folder="${esc(id)}">${esc(label)} <small>${
                      id === 'all' ? dlView.files.length : dlView.files.filter((item) => item.dir === id).length
                    }</small></button>`
                )
                .join('')}</div>`
            : ''
        }
        ${
          dlView.loading && !dlView.files.length
            ? `<div class="search-status"><span class="spinner small"></span><span>${t('dl.loading')}</span></div>`
            : !dlView.files.length
              ? `<div class="panel empty-search"><h3>${t('dl.emptyTitle')}</h3><p>${esc(
                  dlView.error || t('dl.emptyText')
                )}</p></div>`
              : !items.length
                ? `<div class="panel empty-search"><h3>${t('dl.nothingFound')}</h3><p>${t('dl.nothingFoundText')}</p></div>`
                : `<div class="results-head"><span>${
                    items.length === 1 ? t('dl.filesOne') : t('dl.filesMany', { count: items.length })
                  }</span><span class="muted small">${t('dl.hint')}</span></div>
                   <div class="song-list">${downloadRows(items)}</div>`
        }
      </div>`;
    if (focused) {
      const input = $('#dl-search');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }
  }

  async function downloadAction(button) {
    const item = visibleDownloads()[Number(button.dataset.index)];
    if (!item) return;
    if (button.dataset.dlAct === 'reveal') {
      if (!(await bridge.cuttingReveal(item.path))) toast(t('dl.fileGone'));
      return;
    }
    if (button.dataset.dlAct === 'credit') {
      const ok = await bridge.copyText(item.credit);
      toast(ok ? t('dl.creditCopied') : t('common.copyFailed'));
    }
  }

  const ADVANCED_VIEWS = ['creator', 'downloads'];

  function layoutMode() {
    return state.settings.layout === 'simple' ? 'simple' : 'advanced';
  }

  function applyLayout() {
    document.documentElement.dataset.layout = layoutMode();
  }

  function setLayout(mode) {
    state.settings.layout = mode === 'simple' ? 'simple' : 'advanced';
    saveSettings();
    applyLayout();
    if (layoutMode() === 'simple' && ADVANCED_VIEWS.includes(state.view)) showView('home');
    renderSettings();
    toast(layoutMode() === 'simple' ? 'Einfache Ansicht – Profi-Funktionen ausgeblendet' : 'Erweiterte Ansicht – alle Funktionen sichtbar');
  }

  function layoutPanelHtml() {
    const mode = layoutMode();
    return `
        <div class="bg-picker">
          <strong>${t('settings.look.view')}</strong>
          <div class="radio-tags">
            <button class="radio-tag ${mode === 'simple' ? 'active' : ''}" data-layout-id="simple">${t('settings.look.simple')}</button>
            <button class="radio-tag ${mode === 'advanced' ? 'active' : ''}" data-layout-id="advanced">${t('settings.look.advanced')}</button>
          </div>
          <small class="muted">${t('settings.look.layoutHelp')}</small>
        </div>`;
  }

  async function pickDownloadFolder() {
    if (!bridge.pluginPickFolder) return;
    const picked = await bridge.pluginPickFolder();
    if (!picked) return;
    state.settings.downloadDir = picked;
    saveSettings();
    syncCreatorDownloadFolder();
    toast('Neuer Download-Ordner gespeichert');
    loadDownloads();
  }

  /* --- Turntable ------------------------------------------------------- */

  function applyVinyl() {
    document.documentElement.classList.toggle('cover-vinyl', Boolean(state.settings.vinyl));
    const button = $('#fs-vinyl');
    if (button) button.classList.toggle('active', Boolean(state.settings.vinyl));
  }

  function setVinyl(on) {
    state.settings.vinyl = Boolean(on);
    saveSettings();
    applyVinyl();
    if (state.view === 'settings') renderSettings();
  }

  // The record turns only while music plays (the arm lifts on pause).
  function syncPlayingClass() {
    document.documentElement.classList.toggle('is-playing', Boolean(audio.getAttribute('src')) && !audio.paused);
  }

  function wireVinyl() {
    ['play', 'playing', 'pause', 'ended', 'emptied'].forEach((name) => audio.addEventListener(name, syncPlayingClass));
    applyVinyl();
    syncPlayingClass();
  }

  function wireDownloadsView() {
    const view = $('#view-downloads');
    if (!view) return;
    view.addEventListener('input', (event) => {
      if (event.target.id !== 'dl-search') return;
      dlView.query = event.target.value;
      clearTimeout(dlSearchTimer);
      dlSearchTimer = setTimeout(renderDownloads, 150);
    });
    view.addEventListener('click', (event) => {
      const page = event.target.closest('[data-dl-page]');
      if (page) {
        if (page.dataset.dlPage === 'refresh') loadDownloads();
        if (page.dataset.dlPage === 'pick') pickDownloadFolder();
        if (page.dataset.dlPage === 'open' && bridge.cuttingOpenFolder) bridge.cuttingOpenFolder(state.settings.downloadDir || '');
        return;
      }
      const folder = event.target.closest('[data-dl-folder]');
      if (folder) {
        dlView.folder = folder.dataset.dlFolder;
        renderDownloads();
      }
    });
  }

  /* ---------------------------------------------------------------- *
   * Queue + autoplay
   *
   * The queue is state.queue.items with the playing title at .index.
   * - Titles you add ("Als Nächstes" / "Zur Warteschlange") are copies
   *   flagged `queued` and sit right after the current title. They always
   *   come next – also with shuffle – and survive starting another list.
   * - A title clicked in the search plays on its own; when the queue runs
   *   out, autoplay appends suggestions for it (flag `autoplay`).
   * ---------------------------------------------------------------- */

  const SINGLE_CONTEXTS = ['search', 'ext', 'shared'];
  let autoplayTask = null;
  let queuePanelOpen = false;

  function autoplayOn() {
    return state.settings.autoplay !== false;
  }

  // Titles the user queued that have not played yet.
  function pendingQueued() {
    return queueSlice.pending();
  }

  function queueCopy(entry, flags) {
    return Object.assign({}, entry, { queued: false, autoplay: false, requestedBy: null, requestedAt: 0 }, flags);
  }

  // Handy-Fernbedienung (Desktop und TV): einen Treffer/Sender sofort spielen,
  // ohne die restliche Warteschlange zu verwerfen.
  function playRemoteEntry(entry) {
    if (!entry) return false;
    const copy = queueCopy(entry);
    const at = queueSlice.insert([copy], 'next');
    if (at >= 0) {
      playFromQueue(at);
    } else {
      queueSlice.replace([copy], 0, 'queue');
      playFromQueue(0);
    }
    return true;
  }

  function enqueue(entries, mode = 'end', flags = {}) {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean);
    if (!list.length) return;
    const copies = list.map((entry) => queueCopy(entry, Object.assign({ queued: true }, flags)));
    const by = flags.requestedBy ? t('tst.requestedBy', { name: flags.requestedBy }) : '';
    const q = state.queue;
    if (state.settings.queueLock && q.index >= 0 && q.items[q.index]) {
      if (!flags.quiet) toast(t('queue.lockedAdd'));
      return;
    }

    if (q.index < 0 || !q.items[q.index]) {
      queueSlice.replace(copies, 0, 'queue');
      playFromQueue(0);
      if (!flags.quiet) toast(by + (copies.length === 1 ? t('tst.playingTitle', { title: copies[0].title }) : t('tst.playingCount', { count: copies.length })));
      return;
    }

    const at = queueSlice.insert(copies, mode);
    if (at < 0) return;
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    const name = copies.length === 1 ? `„${copies[0].title}“` : t('tst.trackCount', { count: copies.length });
    if (!flags.quiet) toast(by + (mode === 'next' ? t('tst.queueNext', { name }) : t('tst.queueAdded', { name })));
  }

  function autoplayEligible() {
    if (state.settings.queueLock) return false;
    const { items, index } = state.queue;
    if (!autoplayOn()) return false;
    if (roomHolds()) return false;
    if (roomAutoBlocked()) return false;
    if (CMPlayback.blocksAutoplay(state.playback.repeat)) return false;
    if (index < 0 || index < items.length - 1) return false;
    return Boolean(autoplaySeed());
  }

  // The current title is the best seed; if it has no artist (radio, local file
  // without tags), look back through what just played.
  function autoplaySeed() {
    return queueSlice.seed((entry) => {
      if (entry.kind === 'radio') return false;
      if (tasteTrackValue(entry) < 0 || tasteArtistValue(entry) < 0) return false;
      const name = primaryArtist(entry.artist);
      if (name && name.length > 1) return true;
      if (entry.kind === 'plugin' && entry.refId) {
        const plugin = pluginById(entry.pluginId);
        return Boolean(isPluginReady(plugin) && plugin.capabilities.related);
      }
      return false;
    });
  }

  function maybeAutoplay() {
    if (autoplayTask) return autoplayTask;
    const seed = autoplaySeed();
    if (!autoplayEligible() || !bridge.recommendations || !seed) return null;
    const queue = state.queue;
    const index = queue.index;
    autoplayTask = fetchAutoplay(seed, queue, index)
      .catch(() => 0)
      .finally(() => {
        autoplayTask = null;
      });
    return autoplayTask;
  }

  async function fetchAutoplay(seed, queue, index) {
    if (!seed) return 0;
    const name = primaryArtist(seed.artist);
    const artists = name && name.length > 1 ? [{ name, deezerId: seed.source === 'deezer' ? seed.artistId || null : null }] : [];
    // Let autoplay drift toward the taste profile instead of only the last artist.
    tasteArtists(3).forEach((artist) => {
      if (artists.length >= 3) return;
      if (artists.some((known) => known.name.toLowerCase() === artist.name.toLowerCase())) return;
      artists.push({ name: artist.name, deezerId: artist.deezerId || null });
    });
    const pluginSeeds = [];
    if (seed.kind === 'plugin' && seed.refId) {
      const plugin = pluginById(seed.pluginId);
      if (isPluginReady(plugin) && plugin.capabilities.related) pluginSeeds.push({ id: plugin.id, refIds: [seed.refId] });
    }
    if (!artists.length && !pluginSeeds.length) return 0;

    const result = await bridge.recommendations({ artists, pluginSeeds });
    // The user may have started something else (or skipped) meanwhile.
    if (state.queue !== queue || state.queue.index !== index) return 0;
    const current = state.queue.items[state.queue.index];
    if (!current) return 0;

    const known = new Set();
    state.queue.items.forEach((entry) => {
      known.add(entry.id);
      known.add(matchKey(entry));
    });
    const keep = (entry) =>
      entry &&
      !known.has(entry.id) &&
      !known.has(matchKey(entry)) &&
      tasteTrackValue(entry) >= 0 &&
      tasteArtistValue(entry) >= 0;
    const tracks = (Array.isArray(result.tracks) ? result.tracks : []).map(previewEntry).filter(keep);
    const videos = (Array.isArray(result.pluginItems) ? result.pluginItems : [])
      .map((item) => {
        const plugin = pluginById(item.pluginId);
        return plugin ? pluginEntry(plugin, item) : null;
      })
      .filter(keep);
    // Plugin titles first when the seed came from a plugin (same source, full titles).
    const merged = seed.kind === 'plugin' ? mergeRecs(shuffled(videos), shuffled(tracks)) : mergeRecs(shuffled(tracks), shuffled(videos));
    const picked = [];
    const seen = new Set();
    merged.forEach((entry) => {
      const key = matchKey(entry);
      if (picked.length >= 12 || seen.has(key)) return;
      seen.add(key);
      picked.push(queueCopy(entry, { autoplay: true }));
    });
    if (!picked.length) return 0;

    queueSlice.append(picked);
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
    return picked.length;
  }

  function removeFromQueue(position) {
    if (!queueSlice.remove(position)) return;
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
  }

  function moveInQueue(from, to) {
    if (!queueSlice.move(from, to)) return;
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
  }

  function queueSnapshot() {
    const { items, index, kind, shuffleBase } = state.queue;
    return {
      items: items.slice(),
      index,
      kind,
      shuffleBase: Array.isArray(shuffleBase) ? shuffleBase.slice() : shuffleBase,
    };
  }

  function restoreQueueSnapshot(snapshot) {
    if (!snapshot) return;
    state.queue = queueSlice.replace(snapshot.items, snapshot.index, snapshot.kind, {
      shuffleBase: snapshot.shuffleBase,
    });
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
  }

  // Sorts only the titles that came with the list; queued titles stay in front.
  function sortQueueUpcoming(mode) {
    const field = mode === 'artist' ? 'artist' : 'title';
    const { items, index } = state.queue;
    if (index < 0 || index >= items.length - 1) {
      toast(t('queue.nothingToSort'));
      return;
    }
    const head = items.slice(0, index + 1);
    const tail = items.slice(index + 1);
    const queued = tail.filter((entry) => entry.queued);
    const rest = tail.filter((entry) => !entry.queued);
    const locale = CMI18n.locale();
    rest.sort((a, b) =>
      String(a[field] || '').localeCompare(String(b[field] || ''), locale, { sensitivity: 'base' })
    );
    state.queue = queueSlice.replace(head.concat(queued, rest), index, state.queue.kind, { shuffleBase: null });
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
    toast(t(field === 'artist' ? 'queue.sortedArtist' : 'queue.sortedTitle'));
  }

  function dedupeQueue() {
    const snapshot = queueSnapshot();
    const { items, index } = state.queue;
    const seen = new Set();
    const kept = [];
    let removed = 0;
    items.forEach((entry, position) => {
      const key = matchKey(entry);
      if (position <= index) {
        kept.push(entry);
        seen.add(entry.id);
        seen.add(key);
        return;
      }
      if (seen.has(entry.id) || seen.has(key)) {
        removed += 1;
        return;
      }
      seen.add(entry.id);
      seen.add(key);
      kept.push(entry);
    });
    if (!removed) {
      toast(t('queue.nothingToDedupe'));
      return;
    }
    state.queue = queueSlice.replace(kept, index, state.queue.kind, { shuffleBase: null });
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
    toast(t('queue.deduped', { count: removed }), {
      action: t('common.undo'),
      onAction: () => restoreQueueSnapshot(snapshot),
    });
  }

  function toggleQueueLock() {
    state.settings.queueLock = !state.settings.queueLock;
    saveSettings();
    renderQueuePanel();
    toast(state.settings.queueLock ? t('queue.locked') : t('queue.unlocked'));
  }

  function clearAddedToQueue() {
    const snapshot = queueSnapshot();
    const removed = queueSlice.clearAdded();
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
    if (!removed) {
      toast(t('queue.nothingToRemove'));
      return;
    }
    toast(t('queue.removed', { count: removed }), {
      action: t('common.undo'),
      onAction: () => restoreQueueSnapshot(snapshot),
    });
  }

  // Clears everything after the current title (the current one keeps playing).
  function clearUpcomingQueue() {
    const { items, index } = state.queue;
    if (index < 0 || index >= items.length - 1) {
      toast(t('queue.nothingToRemove'));
      return;
    }
    const snapshot = queueSnapshot();
    const removed = items.length - index - 1;
    const kept = items.slice(0, index + 1);
    state.queue = queueSlice.replace(kept, index, state.queue.kind, { shuffleBase: null });
    planUpcoming();
    schedulePrefetch();
    renderQueuePanel();
    if (state.fullscreen) renderUpNext();
    toast(t('queue.clearedUpcoming', { count: removed }), {
      action: t('common.undo'),
      onAction: () => restoreQueueSnapshot(snapshot),
    });
  }

  function queueRow(entry, position, options = {}) {
    return `
      <div class="queue-row ${options.current ? 'current' : ''}" data-qi="${position}" ${options.current ? '' : 'draggable="true"'}>
        <span class="queue-art">${entry.artwork ? `<img src="${esc(entry.artwork)}" alt="" loading="lazy" />` : '♪'}</span>
        <span class="queue-meta">
          <span class="queue-title">${esc(entry.title)}</span>
          <span class="queue-sub">${esc(entry.artist || entry.sourceLabel || '')}${
            entry.requestedBy ? ` · <em class="queue-by">${t('queue.requestBy', { name: esc(entry.requestedBy) })}</em>` : ''
          }</span>
        </span>
        ${options.current ? `<span class="queue-now">${EQ}</span>` : `<button class="icon-btn queue-remove" data-q-remove="${position}" title="${t('queue.remove')}">${ICONS.close}</button>`}
      </div>`;
  }

  function renderQueuePanel() {
    const panel = $('#queue-panel');
    const button = $('#btn-queue');
    if (button) button.classList.toggle('active', queuePanelOpen);
    if (!panel) return;
    panel.hidden = !queuePanelOpen;
    if (!queuePanelOpen) return;

    const { items, index } = state.queue;
    const current = items[index];
    const typing =
      document.activeElement && document.activeElement.id === 'queue-search'
        ? document.activeElement.selectionStart
        : -1;
    const remaining = items.slice(index + 1);
    const restSecs = remaining.reduce((sum, entry) => sum + (Number(entry.duration) || 0), 0);
    const summary =
      remaining.length && restSecs ? t('queue.summary', { count: remaining.length, time: fmtLong(restSecs) }) : '';
    const needle = String(state.queueQuery || '').trim().toLowerCase();
    const matches = (entry) =>
      !needle ||
      `${entry.title || ''} ${entry.artist || ''} ${entry.album || ''}`.toLowerCase().includes(needle);
    const upcomingRows = [];
    items.forEach((entry, position) => {
      if (position <= index) return;
      if (!matches(entry)) return;
      upcomingRows.push({ entry, position });
    });
    const seed = current && current.autoplay ? null : current;
    const labels = {
      queued: t('queue.queued'),
      request: t('queue.request'),
      context: t('queue.context'),
      autoplay: seed && seed.artist
        ? t('queue.autoplayFor', { artist: esc(primaryArtist(seed.artist)) })
        : t('queue.autoplayBase'),
    };

    let body = '';
    if (!current) {
      body = `<p class="queue-empty">${t('queue.empty')}</p>`;
    } else {
      const nowDur = Number.isFinite(audio.duration) ? audio.duration : 0;
      const nowPos = Number(audio.currentTime) || 0;
      const nowPercent = nowDur ? Math.min(100, (nowPos / nowDur) * 100) : 0;
      body += `<div class="queue-now-card">
        <div class="queue-now-top">
          <span class="queue-now-cover">${
            current.artwork ? `<img src="${esc(current.artwork)}" alt="" />` : '♪'
          }</span>
          <span class="queue-now-meta">
            <strong>${esc(current.title)}</strong>
            <small>${esc(current.artist || current.sourceLabel || '')}</small>
          </span>
          <span class="queue-now-actions">
            ${favButton(current, 'icon-btn queue-now-fav')}
            <button class="icon-btn queue-now-play" data-q-action="toggle" title="${t('player.playPause')}">
              ${
                audio.paused
                  ? '<svg class="ic fill" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"></path></svg>'
                  : '<svg class="ic fill" viewBox="0 0 24 24"><rect x="7" y="5" width="3.4" height="14" rx="1"></rect><rect x="13.6" y="5" width="3.4" height="14" rx="1"></rect></svg>'
              }
            </button>
          </span>
        </div>
        <div class="queue-now-bar" id="queue-now-progress"><i style="width:${nowPercent}%"></i></div>
        <div class="queue-now-times">
          <span id="queue-now-cur">${fmtTime(nowPos)}</span>
          <span id="queue-now-dur">${nowDur ? fmtTime(nowDur) : state.nowMode === 'radio' ? 'LIVE' : '0:00'}</span>
        </div>
      </div>`;
      if (needle) {
        body += `<div class="queue-label">${t('queue.matches', { count: upcomingRows.length })}</div>`;
      }
      const shown = upcomingRows.slice(0, 60);
      let group = null;
      shown.forEach(({ entry, position }) => {
        if (!needle) {
          const next = queueGroup(entry);
          if (next !== group) {
            group = next;
            body += `<div class="queue-label">${labels[group]}</div>`;
          }
        }
        body += queueRow(entry, position);
      });
      if (upcomingRows.length > 60) {
        body += `<p class="queue-more">${t('queue.more', { count: upcomingRows.length - 60 })}</p>`;
      }
      if (!upcomingRows.length) {
        body += `<p class="queue-empty">${
          needle
            ? t('queue.noMatches')
            : autoplayTask
              ? t('queue.searching')
              : autoplayOn() && CMPlayback.repeatOff(state.playback.repeat)
                ? t('queue.continues')
                : t('queue.end')
        }</p>`;
      }
      if (state.playback.shuffle && !needle) {
        body += `<p class="queue-hint">${t('queue.shuffleHint')}</p>`;
      }
      if (state.settings.queueLock) {
        body += `<p class="queue-hint">${t('queue.lockedHint')}</p>`;
      }
    }

    panel.innerHTML = `
      <div class="queue-head">
        <h3>${t('player.queue')}</h3>
        <div class="queue-head-actions">
          <button class="icon-btn ${state.settings.queueLock ? 'active' : ''}" data-q-action="lock" title="${
            state.settings.queueLock ? t('queue.unlock') : t('queue.lock')
          }">${ICONS.lock}</button>
          <button class="icon-btn" data-q-action="more" title="${t('queue.moreActions')}">⋯</button>
          ${remaining.length ? `<button class="icon-btn" data-q-action="clear-all" title="${t('queue.clearAll')}">${ICONS.trash}</button>` : ''}
          <button class="icon-btn" data-q-action="close" title="${t('queue.close')}">${ICONS.close}</button>
        </div>
      </div>
      ${
        remaining.length > 1
          ? `<div class="queue-search">
               <input id="queue-search" type="search" placeholder="${t('queue.searchPlaceholder')}" value="${esc(
                 state.queueQuery
               )}" spellcheck="false" aria-label="${t('queue.searchAria')}" />
               ${
                 needle
                   ? `<button class="icon-btn" data-q-action="clear-search" title="${t('queue.clearSearch')}">${ICONS.close}</button>`
                   : ''
               }
             </div>`
          : ''
      }
      <div class="queue-tools">
        <label class="queue-autoplay"><input type="checkbox" data-q-action="autoplay" ${autoplayOn() ? 'checked' : ''} /> ${t('queue.autoplay')}</label>
        ${summary ? `<span class="queue-summary muted small">${esc(summary)}</span>` : ''}
        <button class="btn ghost small" data-q-action="clear">${t('queue.clear')}</button>
      </div>
      <div class="queue-list">${body}</div>`;

    // Typing in the search field rebuilds the panel – keep the caret in place.
    if (typing >= 0) {
      const field = $('#queue-search');
      if (field) {
        field.focus();
        field.setSelectionRange(typing, typing);
      }
    }
  }

  function toggleQueuePanel(open = !queuePanelOpen) {
    queuePanelOpen = Boolean(open);
    if (!queuePanelOpen) state.queueQuery = '';
    renderQueuePanel();
  }

  function openQueueMenu(anchor) {
    hideMenus();
    const menu = $('#ctx-menu');
    if (!menu) return;
    const remaining = state.queue.items.slice(state.queue.index + 1);
    menu.innerHTML = `
      <div class="service-menu-label">${t('queue.sortAria')}</div>
      <button class="service-menu-item" data-q-sort="title">
        <span class="menu-text">${t('queue.sortTitle')}</span>
      </button>
      <button class="service-menu-item" data-q-sort="artist">
        <span class="menu-text">${t('queue.sortArtist')}</span>
      </button>
      <div class="menu-sep"></div>
      <button class="service-menu-item" data-q-dedupe>
        <span class="menu-text">${t('queue.dedupe')}</span>
      </button>
      ${
        remaining.length
          ? `<div class="menu-sep"></div>
             <button class="service-menu-item" data-q-save>
               <span class="menu-text">${t('queue.save')}</span>
             </button>
             <button class="service-menu-item" data-q-share>
               <span class="menu-text">${t('queue.share')}</span>
             </button>`
          : ''
      }`;
    positionMenu(menu, anchor);
  }

  function setAutoplay(on) {
    state.settings.autoplay = Boolean(on);
    saveSettings();
    if (on) maybeAutoplay();
    renderQueuePanel();
    renderSettings();
    toast(on ? t('tst.autoplayOn') : t('tst.autoplayOff'));
  }

  function wireQueuePanel() {
    const panel = $('#queue-panel');
    $('#btn-queue').addEventListener('click', () => toggleQueuePanel());

    panel.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-q-remove]');
      if (remove) {
        removeFromQueue(Number(remove.dataset.qRemove));
        return;
      }
      const fav = event.target.closest('[data-act="fav"]');
      if (fav) {
        const item = state.queue.items[state.queue.index];
        if (item) toggleFavorite(item);
        renderQueuePanel();
        return;
      }
      const action = event.target.closest('[data-q-action]');
      if (action && action.dataset.qAction === 'close') {
        toggleQueuePanel(false);
        return;
      }
      if (action && action.dataset.qAction === 'toggle') {
        $('#btn-play').click();
        return;
      }
      if (action && action.dataset.qAction === 'lock') {
        toggleQueueLock();
        return;
      }
      if (action && action.dataset.qAction === 'more') {
        openQueueMenu(action);
        return;
      }
      if (action && action.dataset.qAction === 'clear-search') {
        state.queueQuery = '';
        renderQueuePanel();
        return;
      }
      if (action && action.dataset.qAction === 'clear-all') {
        askConfirm({
          title: t('queue.clearAll'),
          text: t('queue.clearAllConfirm'),
          confirm: t('queue.clearAll'),
          danger: true,
        }).then((ok) => {
          if (ok) clearUpcomingQueue();
        });
        return;
      }
      if (action && action.dataset.qAction === 'clear') {
        clearAddedToQueue();
        return;
      }
      if (action && action.dataset.qAction === 'save') {
        const rest = state.queue.items.slice(state.queue.index + 1);
        if (!rest.length) {
          toast(t('queue.nothingToSave'));
          return;
        }
        promptNewPlaylist(rest.slice());
        return;
      }
      const row = event.target.closest('.queue-row[data-qi]');
      if (row && !row.classList.contains('current')) playFromQueue(Number(row.dataset.qi));
    });
    panel.addEventListener('input', (event) => {
      if (!event.target || event.target.id !== 'queue-search') return;
      state.queueQuery = event.target.value.slice(0, 80);
      renderQueuePanel();
    });
    panel.addEventListener('change', (event) => {
      if (event.target.matches('[data-q-action="autoplay"]')) setAutoplay(event.target.checked);
    });

    let dragFrom = -1;
    panel.addEventListener('dragstart', (event) => {
      const row = event.target.closest('.queue-row[data-qi]');
      if (!row) return;
      event.stopPropagation();
      dragFrom = Number(row.dataset.qi);
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(dragFrom));
      row.classList.add('dragging');
    });
    panel.addEventListener('dragover', (event) => {
      if (dragFrom < 0) return;
      const row = event.target.closest('.queue-row[data-qi]');
      if (!row || row.classList.contains('current')) return;
      event.preventDefault();
      event.stopPropagation();
      $$('#queue-panel .queue-row.drop-target').forEach((el) => el.classList.remove('drop-target'));
      row.classList.add('drop-target');
    });
    panel.addEventListener('drop', (event) => {
      const row = event.target.closest('.queue-row[data-qi]');
      if (dragFrom < 0 || !row) return;
      event.preventDefault();
      event.stopPropagation();
      moveInQueue(dragFrom, Number(row.dataset.qi));
      dragFrom = -1;
    });
    panel.addEventListener('dragend', () => {
      dragFrom = -1;
      $$('#queue-panel .dragging, #queue-panel .drop-target').forEach((el) => el.classList.remove('dragging', 'drop-target'));
    });

    // Right click on any title row or card: queue / playlist menu at the pointer.
    document.addEventListener('contextmenu', (event) => {
      const point = {
        getBoundingClientRect: () => ({
          left: event.clientX,
          right: event.clientX,
          top: event.clientY,
          bottom: event.clientY,
        }),
      };
      const row = event.target.closest && event.target.closest('#content [data-list][data-index]');
      if (row) {
        const entry = entryAt(row.dataset.list, Number(row.dataset.index));
        if (!entry) return;
        event.preventDefault();
        openAddMenu(point, [entry]);
        return;
      }
      // Right-click on the player cover/title: same actions for the running title.
      const playerHit = event.target.closest && event.target.closest('#playerbar .np');
      if (playerHit) {
        const entry = currentItem();
        if (!entry) return;
        event.preventDefault();
        openAddMenu(point, [entry]);
      }
    });
  }

  /* ---------------------------------------------------------------- *
   * Sleep timer: pause after N minutes or at the end of the current title
   * ---------------------------------------------------------------- */

  const sleepTimer = { until: 0, endOfTrack: false, timer: null, tick: null };
  let sleepFade = 1; // 1 = full level, fades to 0 before the player pauses
  let sleepFadeTimer = null;

  function cancelSleepFade() {
    const wasFading = Boolean(sleepFadeTimer);
    if (sleepFadeTimer) {
      clearInterval(sleepFadeTimer);
      sleepFadeTimer = null;
    }
    if (sleepFade !== 1) {
      sleepFade = 1;
      applyVolume();
    }
    // A running fade means the timer already fired: stopping it by hand
    // (play, pause, another title) also ends the timer itself.
    if (wasFading) {
      clearTimeout(sleepTimer.timer);
      clearInterval(sleepTimer.tick);
      sleepTimer.until = 0;
      sleepTimer.endOfTrack = false;
      sleepTimer.timer = null;
      sleepTimer.tick = null;
      updateSleepButton();
    }
  }

  function setSleepTimer(value, options = {}) {
    clearTimeout(sleepTimer.timer);
    clearInterval(sleepTimer.tick);
    sleepTimer.until = 0;
    sleepTimer.endOfTrack = false;
    sleepTimer.timer = null;
    sleepTimer.tick = null;
    if (!options.keepFade) cancelSleepFade();
    if (value === 'track') {
      sleepTimer.endOfTrack = true;
      toast(t('sleep.onTrack'));
    } else if (value === 'more') {
      const minutes = 5;
      const ms = minutes * 60000;
      sleepTimer.until = Date.now() + ms;
      sleepTimer.timer = setTimeout(sleepNow, ms);
      sleepTimer.tick = setInterval(updateSleepButton, 30000);
      toast(t('sleep.extended', { count: minutes }));
    } else if (Number(value) > 0) {
      const ms = Number(value) * 60000;
      sleepTimer.until = Date.now() + ms;
      sleepTimer.timer = setTimeout(sleepNow, ms);
      sleepTimer.tick = setInterval(updateSleepButton, 30000);
      toast(t('sleep.inMinutes', { count: value }));
    } else if (value === 'off') {
      toast(t('sleep.off'));
    }
    updateSleepButton();
  }

  function finishSleep() {
    if (!audio.paused) $('#btn-play').click();
    setSleepTimer(null, { keepFade: true });
    sleepFade = 1;
    applyVolume();
    toast(t('sleep.stopped'));
  }

  // Gentle end: fade out over ~12 s and only then pause. Pressing play or
  // picking another title cancels the fade.
  function sleepNow() {
    if (audio.paused) {
      finishSleep();
      return;
    }
    if (sleepFadeTimer) return;
    const started = Date.now();
    const total = 12000;
    toast(t('sleep.fading'));
    sleepFadeTimer = setInterval(() => {
      const ratio = Math.min(1, (Date.now() - started) / total);
      sleepFade = Math.max(0, 1 - ratio);
      applyVolume();
      if (ratio >= 1) {
        clearInterval(sleepFadeTimer);
        sleepFadeTimer = null;
        sleepFade = 1;
        finishSleep();
      }
    }, 150);
  }

  function sleepLabel() {
    if (sleepTimer.endOfTrack) return t('sleep.untilTrack');
    if (sleepTimer.until)
      return t('sleep.untilMinutes', { count: Math.max(1, Math.ceil((sleepTimer.until - Date.now()) / 60000)) });
    return '';
  }

  function updateSleepButton() {
    const button = $('#btn-sleep');
    if (!button) return;
    const label = sleepLabel();
    button.classList.toggle('active', Boolean(label));
    button.title = label ? t('sleep.titleWith', { label }) : t('sleep.title');
    const chip = $('#sleep-chip');
    if (chip) {
      chip.hidden = !label;
      if (label) {
        chip.textContent = sleepTimer.endOfTrack
          ? t('sleep.chipTrack')
          : t('sleep.chipMinutes', {
              count: Math.max(1, Math.ceil((sleepTimer.until - Date.now()) / 60000)),
            });
        chip.title = t('sleep.titleWith', { label });
      }
    }
  }

  function openSleepMenu(anchor) {
    hideMenus();
    const menu = $('#ctx-menu');
    const label = sleepLabel();
    const options = [
      ['15', t('sleep.min15')],
      ['30', t('sleep.min30')],
      ['45', t('sleep.min45')],
      ['60', t('sleep.hour1')],
      ['90', t('sleep.hour15')],
      ['track', t('sleep.endOfTrack')],
    ];
    menu.innerHTML = `
      <div class="service-menu-label">${label ? esc(t('sleep.menuTitle', { label })) : t('sleep.title')}</div>
      ${options
        .map(
          ([value, text]) => `
            <button class="service-menu-item" data-sleep="${value}">
              <span class="menu-text">${esc(text)}</span>
            </button>`
        )
        .join('')}
      ${label ? `<div class="menu-sep"></div><button class="service-menu-item" data-sleep="more"><span class="menu-text">${t('sleep.more')}</span></button><button class="service-menu-item" data-sleep="off"><span class="menu-text">${t('sleep.offMenu')}</span></button>` : ''}`;
    positionMenu(menu, anchor);
  }

  /* ---------------------------------------------------------------- *
   * Volume
   *
   * The slider is perceptual: gain = level². 0.7 and older stored the
   * linear element volume – migrated once via level = √volume. With
   * "Boost" the slider goes up to 150 %, with "Lautstärke angleichen" a
   * gentle leveller runs; both need the Web Audio engine in visualizer.js.
   * ---------------------------------------------------------------- */

  const vol = { level: 0.92, muted: false };

  const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const EQ_PRESETS = [
    { id: 'neutral', label: 'Neutral', labelEn: 'Neutral', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    { id: 'bass', label: 'Bass-Boost', labelEn: 'Bass boost', gains: [6, 6, 4, 2, 0, 0, -1, -1, 1, 1] },
    { id: 'voice', label: 'Stimme/Podcast', labelEn: 'Voice/podcast', gains: [0, 0, -2, 0, 3, 4, 3, 1, -1, -2] },
    { id: 'bright', label: 'Hell', labelEn: 'Bright', gains: [0, 0, 0, -1, 0, 1, 3, 5, 4, 2] },
    { id: 'warm', label: 'Warm', labelEn: 'Warm', gains: [3, 3, 2, 1, 0, -1, -1, -2, -2, -2] },
    { id: 'laptop', label: 'Laptop-Lautsprecher', labelEn: 'Laptop speaker', gains: [5, 5, 3, 0, -1, 1, 3, 2, 0, -1] },
    { id: 'headphones', label: 'Kopfhörer', labelEn: 'Headphones', gains: [3, 2, 0, -1, 0, 1, 2, 2, 1, 0] },
    { id: 'electronic', label: 'Elektronisch', labelEn: 'Electronic', gains: [4, 3, 1, -1, -2, 1, 2, 3, 3, 2] },
    { id: 'acoustic', label: 'Akustik', labelEn: 'Acoustic', gains: [1, 1, 0, 0, 2, 3, 3, 2, 1, 0] },
  ];

  function eqPresetLabel(preset) {
    return CMI18n.lang() === 'en' && preset.labelEn ? preset.labelEn : preset.label;
  }

  function eqGains(values) {
    return EQ_BANDS.map((_frequency, index) => {
      const value = Number(values && values[index]);
      return Number.isFinite(value) ? Math.max(-12, Math.min(12, Math.round(value))) : 0;
    });
  }

  function loadEqualizer() {
    const saved = readJSON(STORAGE.eq, {}) || {};
    const custom = (Array.isArray(saved.custom) ? saved.custom : [])
      .map((preset) => ({ name: String(preset && preset.name || '').trim().slice(0, 40), gains: eqGains(preset && preset.gains) }))
      .filter((preset, index, all) => preset.name && all.findIndex((entry) => entry.name.toLowerCase() === preset.name.toLowerCase()) === index)
      .slice(0, 10);
    const preset = String(saved.preset || 'neutral');
    const known = EQ_PRESETS.some((entry) => entry.id === preset) || (preset.startsWith('custom:') && custom.some((entry) => entry.name === preset.slice(7)));
    return { enabled: Boolean(saved.enabled), preset: known ? preset : 'neutral', gains: eqGains(saved.gains), custom };
  }

  let eqState = loadEqualizer();

  function persistEq() {
    writeJSON(STORAGE.eq, { enabled: Boolean(eqState.enabled), preset: eqState.preset, gains: eqGains(eqState.gains), custom: eqState.custom.slice(0, 10) });
  }

  function selectEqPreset(id) {
    const builtIn = EQ_PRESETS.find((entry) => entry.id === id);
    const custom = id.startsWith('custom:') ? eqState.custom.find((entry) => entry.name === id.slice(7)) : null;
    if (!builtIn && !custom && id !== 'custom') return;
    eqState.preset = id;
    if (builtIn) eqState.gains = builtIn.gains.slice();
    else if (custom) eqState.gains = custom.gains.slice();
    persistEq();
    applyVolume();
    drawEqCurve();
    renderSettings();
  }

  async function chooseCustomBackground() {
    const result = await bridge.liveBgPick();
    if (!result || result.canceled) return;
    if (result.error || !result.url) { toast(result.error || 'Hintergrunddatei konnte nicht geladen werden.'); return; }
    customBg = { url: result.url, kind: result.kind === 'gif' ? 'gif' : 'video' };
    state.settings.background = 'custom';
    saveSettings();
    applyBackground();
    renderSettings();
    toast('Eigenes Hintergrundvideo geladen.');
  }

  function setFullscreenBackground(mode) {
    state.settings.fsBackground = ['cover-static', 'cover-moving', 'live', 'off'].includes(mode) ? mode : 'cover-moving';
    saveSettings();
    syncLiveBackground();
    syncFullscreen();
    renderSettings();
  }

  async function saveCustomEq() {
    const answer = await askText({
      title: t('eq.saveTitle'),
      message: t('eq.saveMessage'),
      value: t('eq.saveDefault'),
      confirm: t('eq.saveConfirm'),
    });
    const name = String(answer || '').trim().replace(/[\r\n\0]/g, '').slice(0, 40);
    if (!name) return;
    const index = eqState.custom.findIndex((entry) => entry.name.toLowerCase() === name.toLowerCase());
    if (index < 0 && eqState.custom.length >= 10) {
      toast('Es sind bereits 10 eigene Presets gespeichert.');
      return;
    }
    const preset = { name, gains: eqGains(eqState.gains) };
    if (index < 0) eqState.custom.push(preset);
    else eqState.custom[index] = preset;
    eqState.preset = `custom:${name}`;
    persistEq();
    renderSettings();
    toast(t('eq.saved', { name }));
  }

  async function deleteCustomEq() {
    if (!eqState.preset.startsWith('custom:')) return;
    const name = eqState.preset.slice(7);
    if (!(await askConfirm({ title: t('eq.deleteTitle'), message: t('eq.deleteMessage', { name }), confirm: t('eq.delete'), danger: true }))) return;
    eqState.custom = eqState.custom.filter((entry) => entry.name !== name);
    eqState.preset = 'neutral';
    eqState.gains = EQ_PRESETS[0].gains.slice();
    persistEq();
    applyVolume();
    renderSettings();
  }

  function equalizerPanelHtml() {
    const customSelected = eqState.preset.startsWith('custom:');
    return `
      <div class="panel eq-panel" id="eq-panel">
        <h3>${t('settings.eq.title')}</h3>
        <p class="muted small">${t('settings.eq.help')}</p>
        <label class="toggle-row">
          <span><strong>${t('settings.eq.on')}</strong><small>${t('settings.eq.onHelp')}</small></span>
          <input type="checkbox" id="opt-eq-enabled" ${eqState.enabled ? 'checked' : ''} />
        </label>
        <label class="eq-preset-row"><strong>${t('settings.eq.preset')}</strong><select id="opt-eq-preset" class="select-input">
          ${EQ_PRESETS.map((preset) => `<option value="${preset.id}" ${eqState.preset === preset.id ? 'selected' : ''}>${esc(eqPresetLabel(preset))}</option>`).join('')}
          <option value="custom" ${eqState.preset === 'custom' ? 'selected' : ''}>${t('settings.eq.custom')}</option>
          ${eqState.custom.map((preset) => `<option value="custom:${esc(preset.name)}" ${eqState.preset === `custom:${preset.name}` ? 'selected' : ''}>${esc(preset.name)}</option>`).join('')}
        </select></label>
        <div class="eq-advanced advanced-only">
          <canvas id="eq-curve" height="128" aria-label="${t('settings.eq.curveAlt')}"></canvas>
          <div class="eq-bands">${EQ_BANDS.map((frequency, index) => `<label><span>${frequency >= 1000 ? `${frequency / 1000}k` : frequency} Hz</span><input type="range" min="-12" max="12" step="1" data-eq-band="${index}" value="${eqState.gains[index]}" aria-label="${t('settings.eq.bandAlt', { hz: frequency })}" /><output data-eq-value="${index}">${eqState.gains[index]} dB</output></label>`).join('')}</div>
          <div class="row"><button class="btn ghost small" data-eq-action="save">${t('settings.eq.save')}</button>${customSelected ? `<button class="btn ghost small danger" data-eq-action="delete">${t('settings.eq.delete')}</button>` : ''}</div>
        </div>
      </div>`;
  }

  function drawEqCurve() {
    const canvas = $('#eq-curve');
    if (!canvas) return;
    const width = Math.max(300, canvas.clientWidth || 600);
    const height = 128;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const ctx = canvas.getContext('2d');
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue('--accent').trim();
    const muted = styles.getPropertyValue('--muted-2').trim();
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = muted;
    ctx.globalAlpha = 0.35;
    [-12, -6, 0, 6, 12].forEach((db) => {
      const y = height / 2 - (db / 24) * (height - 18);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    });
    ctx.globalAlpha = 1;
    const xOf = (frequency) => ((Math.log(frequency) - Math.log(EQ_BANDS[0])) / (Math.log(EQ_BANDS[9]) - Math.log(EQ_BANDS[0]))) * width;
    ctx.beginPath();
    eqState.gains.forEach((gain, index) => {
      const x = xOf(EQ_BANDS[index]);
      const y = height / 2 - (gain / 24) * (height - 18);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function loadVolume() {
    const stored = readJSON(STORAGE.level, null);
    if (stored && Number.isFinite(Number(stored.level))) {
      return { level: Math.min(1.5, Math.max(0, Number(stored.level))), muted: Boolean(stored.muted) };
    }
    const old = Number(readJSON(STORAGE.volume, NaN));
    return { level: Number.isFinite(old) ? Math.sqrt(Math.min(1, Math.max(0, old))) : 0.92, muted: false };
  }

  function toneLabel(value) {
    const db = Math.round(Number(value) || 0);
    return db > 0 ? `+${db} dB` : `${db} dB`;
  }

  function setTone(bass, treble) {
    if (Number.isFinite(bass)) state.settings.bass = Math.max(-6, Math.min(9, Math.round(bass)));
    if (Number.isFinite(treble)) state.settings.treble = Math.max(-6, Math.min(6, Math.round(treble)));
    saveSettings();
    applyVolume();
    ['bass', 'treble'].forEach((key) => {
      const input = $(`#opt-${key}`);
      const label = $(`#opt-${key}-value`);
      if (input && Number(input.value) !== state.settings[key]) input.value = String(state.settings[key]);
      if (label) label.textContent = toneLabel(state.settings[key]);
    });
  }

  function maxVolume() {
    return CMVolume.max(state.settings.volumeBoost);
  }

  function persistVolume() {
    writeJSON(STORAGE.level, { level: vol.level, muted: vol.muted });
  }

  function volumeLevel() {
    return Math.min(vol.level, maxVolume());
  }

  function applyVolume() {
    const level = volumeLevel();
    const fade = fadeFactor * sleepFade;
    const gain = CMVolume.gain(level, vol.muted, fade);
    const viz = window.CMVisualizer;
    const engine =
      viz && viz.setOutput
        ? viz.setOutput({
            gain,
            normalize: Boolean(state.settings.normalize),
            bass: Number(state.settings.bass) || 0,
            treble: Number(state.settings.treble) || 0,
            eqEnabled: Boolean(eqState.enabled),
            want: Boolean(
              state.settings.normalize ||
                state.settings.volumeBoost ||
                Number(state.settings.bass) ||
                Number(state.settings.treble) ||
                eqState.enabled
            ),
          })
        : false;
    if (viz && viz.setEq) viz.setEq(eqState.gains);
    if (engine) {
      // The engine applies the gain – the element itself stays at full level.
      audio.volume = 1;
      audio.muted = false;
    } else {
      audio.volume = CMVolume.elementVolume(level, vol.muted, fade);
      audio.muted = vol.muted;
    }
    // The crossfade ghost is a second element; Mute must silence it too.
    if (transition) transition.ghost.muted = vol.muted;
    updateVolumeUi();
    pushPlayerState();
  }

  function setVolume(level, { unmute = true } = {}) {
    if (!Number.isFinite(level)) return;
    vol.level = CMVolume.clampLevel(level, maxVolume());
    if (unmute) vol.muted = false;
    applyVolume();
    persistVolume();
  }

  function nudgeVolume(delta) {
    setVolume(CMVolume.adjust(volumeLevel(), delta, maxVolume()));
  }

  function setMuted(muted) {
    vol.muted = Boolean(muted);
    // Unmuting at 0 % would stay silent – come back at a sensible level.
    if (!vol.muted) vol.level = CMVolume.unmuteLevel(vol.level);
    applyVolume();
    persistVolume();
  }

  function onVolumeWheel(event) {
    event.preventDefault();
    const delta = event.deltaY || event.deltaX;
    if (!delta) return;
    nudgeVolume((delta < 0 ? 1 : -1) * (event.shiftKey ? 0.01 : 0.05));
  }

  function volumeStage() {
    const level = volumeLevel();
    if (vol.muted || level <= 0) return 'mute';
    if (level < 0.34) return 'low';
    if (level < 0.7) return 'mid';
    return 'high';
  }

  function updateVolumeUi() {
    const max = maxVolume();
    const level = vol.muted ? 0 : volumeLevel();
    const pct = CMVolume.percent(volumeLevel());
    const over = !vol.muted && level > 1;
    ['#volume', '#fs-volume'].forEach((selector) => {
      const input = $(selector);
      if (!input) return;
      input.max = String(max);
      input.value = String(level);
      input.style.setProperty('--fill', `${CMVolume.fill(level, max).toFixed(2)}%`);
      input.style.setProperty('--full', `${CMVolume.fill(1, max).toFixed(2)}%`);
      input.classList.toggle('over', over);
      input.setAttribute('aria-valuetext', vol.muted ? 'stumm' : `${pct} Prozent`);
    });
    ['#volume-pct', '#fs-volume-pct'].forEach((selector) => {
      const label = $(selector);
      if (!label) return;
      label.textContent = vol.muted ? 'stumm' : `${pct} %`;
      label.classList.toggle('over', over);
    });
    const stage = volumeStage();
    ['#btn-mute', '#fs-mute'].forEach((selector) => {
      const button = $(selector);
      if (!button) return;
      button.dataset.level = stage;
      button.title = vol.muted ? t('player.unmute') : t('player.mute');
    });
  }

  function updateMuteIcon() {
    updateVolumeUi();
  }

  /* ---------------------------------------------------------------- *
   * Silence guard: a title can "play" without any audio data – a stream
   * that carries no sound, a broken output chain, a device that went away.
   * The visualizer analyser (pre-gain, so the volume never matters) reports
   * exact digital silence; then a streamed title is reloaded once with a
   * fresh URL, afterwards the 30 s preview runs. Local titles only get a
   * hint, once per title. Radio is left alone (gaps are normal there), and
   * without analysis nothing is assumed.
   * ---------------------------------------------------------------- */

  const silence = { id: null, tries: 0, toldAt: 0 };

  // Pure decision (also used by the smoke test). Deliberately patient: real
  // music is never digitally silent for ten seconds, and a title with a long
  // silent intro should not be restarted.
  function silenceDecision(sample) {
    const { time, silentFor, mode, tries } = sample || {};
    // A title found automatically gets checked sooner (6 s of exact silence after
    // 4 s) – the user did not pick that upload and can not tell what went wrong.
    const needTime = mode === 'matched' ? 4 : 8;
    const needSilent = mode === 'matched' ? 6000 : 10000;
    if (!(Number(time) > needTime) || !(Number(silentFor) > needSilent)) return 'wait';
    if (mode === 'plugin' || mode === 'matched') {
      // A match plays only silence (muted upload): reloading would bring the
      // same video back – look for another one instead.
      if (Number(tries) < 1) return mode === 'matched' ? 'rematch' : 'reload';
      if (Number(tries) < 2) return 'preview';
    }
    return 'tell';
  }

  function checkSilence() {
    const viz = window.CMVisualizer;
    if (!viz || typeof viz.silentFor !== 'function') return;
    const item = currentItem();
    if (!item || !item.id) return;
    if (audio.paused || audio.ended || audio.seeking || state.nowMode === 'error') return;
    // Muted or turned down by the user is not "no sound from the title".
    if (vol.muted || volumeLevel() < 0.02) return;
    if (silence.id !== item.id) {
      silence.id = item.id;
      silence.tries = 0;
    }
    if (item.kind === 'radio') return;
    // Works with the visualizer switched off as well: while a full title plays,
    // the analyser taps the element (nothing is drawn) and is read here.
    const fullTitle = state.nowMode === 'plugin' || state.nowMode === 'matched';
    if (typeof viz.setWatching === 'function') viz.setWatching(fullTitle, 'silence');
    if (fullTitle && typeof viz.probeSilence === 'function') viz.probeSilence();

    const decision = silenceDecision({
      time: audio.currentTime,
      silentFor: viz.silentFor(),
      mode: state.nowMode,
      tries: silence.tries,
    });
    if (decision === 'wait') return;

    if (decision === 'rematch') {
      silence.tries = 1;
      notePlaybackProblem('silence', 'anderer Treffer');
      markSilentRef(state.nowRef);
      forgetMatch(item);
      toast('Der gefundene volle Titel hat keinen Ton – suche einen anderen …');
      playFromQueue(state.queue.index, { force: true, retry: true });
      return;
    }

    if (decision === 'reload') {
      silence.tries = 1;
      notePlaybackProblem('silence', 'neu laden');
      toast('Der Stream liefert keinen Ton – Titel wird neu geladen …');
      playFromQueue(state.queue.index, { force: true, retry: true });
      return;
    }
    if (decision === 'preview') {
      silence.tries = 2;
      notePlaybackProblem('silence', 'Vorschau');
      const token = playToken;
      const index = state.queue.index;
      freshPreview(item, true)
        .then((url) => {
          if (!url || token !== playToken || state.queue.index !== index) return;
          state.nowMode = 'preview';
          state.nowLabel = null;
          setNowPlaying(item);
          audio.src = url;
          audio.play().catch(() => {});
          toast(t('tst.silentPreview'));
        })
        .catch(() => {});
      return;
    }

    silence.tries = 3;
    // Never nag: at most one hint every 90 seconds, even across titles.
    if (Date.now() - silence.toldAt < 90000) return;
    silence.toldAt = Date.now();
    notePlaybackProblem('silence', 'Hinweis');
    toast(t('tst.silentLocal', { title: item.title }));
  }

  /* ---------------------------------------------------------------- *
   * Creator services (Epidemic Sound, Artlist) – downloads made in their
   * official web apps land in the cutting folder and are listed here.
   * ---------------------------------------------------------------- */

  const creatorDownloads = (readJSON(STORAGE.creatorDownloads, []) || []).filter(
    (item) => item && typeof item.path === 'string'
  );

  function creatorServices() {
    return SERVICES.filter((service) => service.creator);
  }

  function syncCreatorDownloadFolder() {
    if (bridge.creatorDownloadsConfig) {
      bridge.creatorDownloadsConfig({ folder: state.settings.downloadDir || '' }).catch(() => {});
    }
  }

  function onCreatorDownload(info) {
    if (!info) return;
    if (info.state === 'started') {
      toast(`${info.service}: „${info.name}“ wird gespeichert …`);
      return;
    }
    if (info.state === 'completed' && info.path) {
      creatorDownloads.unshift({ path: info.path, name: info.name, service: info.service, at: Date.now() });
      creatorDownloads.splice(30);
      writeJSON(STORAGE.creatorDownloads, creatorDownloads);
      toast(t('cut.savedToCutting', { service: info.service, name: info.name }));
      renderCredits();
      return;
    }
    toast(t('cut.downloadFailed', { service: info.service, error: info.error || t('cut.downloadFailedDefault') }));
  }

  async function checkCreatorDownloads() {
    if (!creatorDownloads.length || !bridge.cuttingExists) return;
    try {
      const exists = await bridge.cuttingExists(creatorDownloads.map((item) => item.path));
      let changed = false;
      for (let i = creatorDownloads.length - 1; i >= 0; i -= 1) {
        if (!exists[i]) {
          creatorDownloads.splice(i, 1);
          changed = true;
        }
      }
      if (changed) {
        writeJSON(STORAGE.creatorDownloads, creatorDownloads);
        renderCredits();
      }
    } catch {
      /* ignore */
    }
  }

  function creatorDownloadsHtml() {
    const services = creatorServices();
    if (!services.length) return '';
    const list = creatorDownloads.slice(0, 12);
    return `
      <div class="abo-downloads">
        <div class="credits-head">
          <h3>${t('cut.subscriptionDownloads')}</h3>
          <span class="credits-count">${creatorDownloads.length}</span>
        </div>
        <p class="muted small">
          ${t('cut.aboText', { services: services.map((service) => esc(service.name)).join(t('cut.or')) })}
        </p>
        <div class="row abo-open">
          ${services
            .map(
              (service) =>
                `<button class="btn ghost small" data-creator-service="${esc(service.id)}">
                  <span class="svc-badge" style="--svc:${service.color}">${esc(service.short)}</span>${esc(service.name)}
                </button>`
            )
            .join('')}
        </div>
        ${
          list.length
            ? `<ul class="abo-list">
                ${list
                  .map(
                    (item) => `
                      <li>
                        <button class="icon-btn dl-btn done" data-dl-file="${esc(item.path)}" data-abo-reveal="${esc(item.path)}" draggable="true"
                          title="${esc(t('cut.dragToEditor'))}">${ICONS.file}</button>
                        <div>
                          <strong title="${esc(item.name)}">${esc(item.name)}</strong>
                          <span>${esc(item.service)}</span>
                        </div>
                      </li>`
                  )
                  .join('')}
              </ul>`
            : `<p class="credits-empty">${t('cut.noSubscriptionDownloads')}</p>`
        }
      </div>`;
  }

  /* ---------------------------------------------------------------- *
   * Downloads ("Nur Cutting")
   *
   * Only freely licensed files from the cutter mode (CC0, CC BY, Public
   * Domain) – never streams, previews or plugin titles. Each file gets a
   * credit .txt next to it; finished downloads can be dragged straight
   * into a video editor.
   * ---------------------------------------------------------------- */

  const downloads = readJSON(STORAGE.downloads, {}) || {};
  const downloading = new Set();

  function canDownload(entry) {
    if (!entry || state.settings.downloads !== 'cutting') return false;
    // YouTube via the source plugin: only CC BY (the plugin verifies it again per video).
    if (entry.kind === 'plugin') {
      const plugin = pluginById(entry.pluginId);
      return entry.ytLicense === 'cc-by' && Boolean(plugin && isPluginReady(plugin) && plugin.capabilities.download);
    }
    if (entry.kind !== 'stream' || !entry.url) return false;
    const key = licenseKey(entry.license);
    return key === 'free' || key === 'by';
  }

  function downloadButton(entry) {
    if (!canDownload(entry)) return '';
    const done = downloads[entry.id];
    if (done) {
      return `<button class="icon-btn dl-btn done" data-act="reveal" data-dl-file="${esc(done.path)}" draggable="true"
        title="${t('dl.downloadedTitle')}">${ICONS.file}</button>`;
    }
    const busy = downloading.has(entry.id);
    return `<button class="icon-btn dl-btn ${busy ? 'busy' : ''}" data-act="download" ${busy ? 'disabled' : ''}
      title="${t('dl.downloadTitle')}">${ICONS.download}</button>`;
  }

  function downloadCategory(entry) {
    const tab = creatorTab();
    if (entry.source === 'incompetech') {
      const classics = CREATOR.tabs.find((item) => item.id === 'classics');
      const mood = classics && classics.categories ? classics.categories.find((item) => item.id === entry.category) : null;
      return `Kevin MacLeod${mood ? ` - ${mood.label}` : ''}`;
    }
    if (entry.source === 'freesound' || (tab && (tab.kind === 'sfx' || tab.id === 'sfx'))) return 'Soundeffekte';
    return 'Freie Musik';
  }

  function refreshDownloadButtons() {
    if (state.view === 'creator') renderCreator();
    renderFavorites();
    if (state.currentPlaylist) renderPlaylist();
  }

  async function downloadEntry(entry) {
    if (!canDownload(entry) || downloading.has(entry.id) || !bridge.cuttingDownload) return;
    downloading.add(entry.id);
    refreshDownloadButtons();
    let result;
    try {
      result =
        entry.kind === 'plugin'
          ? await bridge.pluginDownload(entry.pluginId, {
              refId: entry.refId,
              title: entry.title,
              artist: entry.artist,
              link: entry.link,
              folder: state.settings.downloadDir,
            })
          : await bridge.cuttingDownload({
        url: entry.url,
        title: entry.title,
        artist: entry.artist,
        license: entry.license,
        licenseUrl: entry.licenseUrl,
        credit: entry.credit,
        link: entry.link,
        category: downloadCategory(entry),
        folder: state.settings.downloadDir,
      });
    } catch (error) {
      result = { error: error.message };
    }
    downloading.delete(entry.id);
    if (result && result.ok) {
      downloads[entry.id] = { path: result.path, at: Date.now() };
      writeJSON(STORAGE.downloads, downloads);
      if (state.settings.downloads === 'cutting') addEntryToCutProject(entry, true);
      if (state.view === 'downloads') loadDownloads();
      toast(
        t(result.existed ? 'dl.savedExisting' : 'dl.saved', { name: result.name })
      );
    } else {
      toast((result && result.error) || t('dl.failed'));
    }
    refreshDownloadButtons();
    return result;
  }

  async function revealDownload(entry) {
    const done = downloads[entry.id];
    if (!done) return;
    const ok = bridge.cuttingReveal ? await bridge.cuttingReveal(done.path) : false;
    if (!ok) {
      delete downloads[entry.id];
      writeJSON(STORAGE.downloads, downloads);
      toast(t('dl.fileGoneCanReload'));
      refreshDownloadButtons();
    }
  }

  // Forget downloads whose files were deleted or moved.
  async function checkDownloads() {
    const ids = Object.keys(downloads);
    if (!ids.length || !bridge.cuttingExists) return;
    try {
      const exists = await bridge.cuttingExists(ids.map((id) => downloads[id].path));
      let changed = false;
      ids.forEach((id, index) => {
        if (!exists[index]) {
          delete downloads[id];
          changed = true;
        }
      });
      if (changed) {
        writeJSON(STORAGE.downloads, downloads);
        refreshDownloadButtons();
      }
    } catch {
      /* ignore */
    }
  }

  function downloadsPanel() {
    const mode = state.settings.downloads;
    const folder = state.settings.downloadDir || state.downloadDefault || 'Musik\\CleanMusic Cutting';
    return `
      <div class="panel" id="downloads-panel">
        <h3>${t('dl.panelTitle')} <span class="tag">${t('dl.panelTag')}</span></h3>
        <p>
          ${t('dl.panelText')}
        </p>
        <div class="row dl-modes">
          <button class="radio-tag ${mode === 'off' ? 'active' : ''}" data-dl-mode="off">${t('dl.modeOff')}</button>
          <button class="radio-tag ${mode === 'cutting' ? 'active' : ''}" data-dl-mode="cutting">${t('dl.modeCutting')}</button>
        </div>
        <div class="ps-row dl-folder-row" style="margin-top:12px">
          <label><strong>${t('dl.folderTitle')}</strong><small>${t('dl.folderText')}</small></label>
          <span class="ps-folder">
            <input type="text" id="dl-folder" value="${esc(folder)}" readonly spellcheck="false" />
            <button class="btn ghost small" data-dl-action="pick">${t('dl.change')}</button>
            <button class="btn ghost small" data-dl-action="open">${t('dl.open')}</button>
          </span>
        </div>
        ${
          state.settings.downloadDir
            ? `<p class="muted small" style="margin-top:6px"><button class="link-btn" data-dl-action="reset">${t('dl.defaultFolder')}</button></p>`
            : ''
        }
      </div>`;
  }

  /* ---------------------------------------------------------------- *
   * Cutter mode (music + sound effects for videos)
   * ---------------------------------------------------------------- */

  const CREATOR = window.CM_CREATOR || { tabs: [] };
  const cutProjectData = readJSON(STORAGE.cutProjects, {}) || {};
  const cutProjects = {
    active: typeof cutProjectData.active === 'string' ? cutProjectData.active : null,
    projects: (Array.isArray(cutProjectData.projects) ? cutProjectData.projects : [])
      .slice(0, 100)
      .map((project) => (CMStudio ? CMStudio.normalizeProject(project) : null))
      .filter((project) => project && project.id),
  };
  if (cutProjects.active && !cutProjects.projects.some((project) => project.id === cutProjects.active)) cutProjects.active = null;

  function persistCutProjects() {
    writeJSON(STORAGE.cutProjects, cutProjects);
  }

  function activeCutProject() {
    return cutProjects.projects.find((project) => project.id === cutProjects.active) || null;
  }

  function addEntryToCutProject(entry, silent = false) {
    const project = activeCutProject();
    if (!project || !entry) {
      if (!silent && !project) toast(t('cut.pickProject'));
      return false;
    }
    const key = String(entry.id || entry.url || `${entry.title}|${entry.artist}`);
    if (project.clips.some((clip) => clip.key === key)) {
      if (!silent) toast(t('cut.alreadyInProject'));
      return false;
    }
    const clip = CMStudio ? CMStudio.clipOf(entry, key) : null;
    if (!clip) return false;
    project.clips.push(clip);
    persistCutProjects();
    if (state.view === 'creator') renderCredits();
    if (!silent) toast(t('cut.addedToProject', { title: entry.title, name: project.name }));
    return true;
  }

  async function createCutProject() {
    const answer = await askText({
      title: t('cut.newProjectTitle'),
      message: t('cut.newProjectName'),
      value: t('cut.newProjectDefault'),
      confirm: t('cut.create'),
    });
    const name = String(answer || '').trim().slice(0, 80);
    if (!name) return;
    const project = { id: uid(), name, created: Date.now(), clips: [] };
    cutProjects.projects.unshift(project);
    cutProjects.active = project.id;
    persistCutProjects();
    renderCredits();
  }

  function projectCreditsText(project) {
    if (!project) return '';
    return CMStudio ? CMStudio.studioCreditText(project) : '';
  }

  async function saveCutProjectCredits() {
    const project = activeCutProject();
    if (!project || !project.clips.length || !bridge.projectCreditsSave) return;
    const result = await bridge.projectCreditsSave({ name: project.name, folder: state.settings.downloadDir || state.downloadDefault || '', text: projectCreditsText(project) });
    if (result && result.ok) toast(t('cut.projectCreditsSaved', { name: result.name }));
    else toast((result && result.error) || t('cut.projectCreditsFail'));
  }

  function creatorTabs() {
    return CREATOR.tabs.filter((tab) => tab.kind !== 'plugin' || searchPlugin());
  }

  function creatorTab(id = state.creator.tab) {
    const tabs = creatorTabs();
    return tabs.find((tab) => tab.id === id) || tabs[0] || null;
  }

  // Creator data carries optional English strings (labels/titles/info).
  function creatorText(value, field) {
    if (!value) return '';
    if (CMI18n.lang() === 'en' && value[`${field}En`]) return value[`${field}En`];
    return value[field] || '';
  }

  function creatorKey() {
    const tab = creatorTab();
    if (!tab) return '';
    const custom = tab.search ? state.creator.query[tab.id] : '';
    return custom ? `${tab.id}:q:${custom.toLowerCase()}` : `${tab.id}:${state.creator.category[tab.id]}`;
  }

  function creatorList() {
    return state.creator.lists[creatorKey()] || null;
  }

  function creatorItems() {
    const list = creatorList();
    return list ? filterByTempo(list.items) : [];
  }

  function openverseCache() {
    return readJSON(STORAGE.openverseCache, {}) || {};
  }

  function cachedOpenverse(key) {
    const hit = openverseCache()[key];
    return hit && Date.now() - hit.at < 24 * 60 * 60 * 1000 ? hit : null;
  }

  function storeOpenverse(key, value) {
    const cache = openverseCache();
    cache[key] = Object.assign({ at: Date.now() }, value);
    const keys = Object.keys(cache).sort((a, b) => cache[a].at - cache[b].at);
    while (keys.length > 60) delete cache[keys.shift()];
    writeJSON(STORAGE.openverseCache, cache);
  }

  async function loadCreator(options = {}) {
    const tab = creatorTab();
    if (!tab) return;

    const key = creatorKey();
    if (tab.kind !== 'foryou' && tab.kind !== 'plugin' && !(tab.search && state.creator.query[tab.id])) {
      bumpCreatorUsage(`${tab.id}:${state.creator.category[tab.id] || (tab.id === 'classics' ? 'lustig' : '')}`);
    }
    const existing = state.creator.lists[key];
    if (existing && !options.more && !options.force) {
      renderCreatorList();
      return;
    }
    if (existing && existing.loading) return;

    if (tab.id === 'classics') {
      const category = state.creator.category.classics;
      state.creator.lists[key] = {
        items: tab.tracks
          .filter((track) => category === 'all' || track.category === category)
          .map(classicEntry),
        loading: false,
        error: null,
        more: false,
        page: 1,
      };
      renderCreatorList();
      return;
    }

    if (tab.id === 'ncs') {
      const category =
        tab.categories.find((entry) => entry.id === state.creator.category.ncs) || tab.categories[0];
      state.creator.lists[key] = { items: [], loading: true, error: null, more: false, page: 1 };
      renderCreatorList();

      let result;
      try {
        result = await bridge.creatorPlaylist(category.playlist);
      } catch (error) {
        result = { tracks: [], error: error.message };
      }

      state.creator.lists[key] = {
        items: (Array.isArray(result.tracks) ? result.tracks : []).map(ncsEntry),
        loading: false,
        error: result.error || null,
        more: false,
        page: 1,
      };
      if (creatorKey() === key) renderCreatorList();
      return;
    }

    if (tab.kind === 'foryou') {
      state.creator.lists[key] = { items: [], loading: true, error: null, more: false, page: 1 };
      renderCreatorList();
      let picks = [];
      try {
        picks = await creatorForYou(state.creator.category.foryou || 'mix');
      } catch {
        picks = [];
      }
      state.creator.lists[key] = {
        items: picks,
        loading: false,
        error: picks.length ? null : t('cut.noSuggestions'),
        more: false,
        page: 1,
      };
      if (creatorKey() === key) renderCreatorList();
      return;
    }

    // YouTube via the source plugin: shown with a Content ID warning, never downloadable.
    if (tab.kind === 'plugin') {
      const plugin = searchPlugin();
      const customQuery = state.creator.query[tab.id];
      const chosen =
        tab.categories.find((entry) => entry.id === state.creator.category[tab.id]) || tab.categories[0];
      const term = customQuery || chosen.query;
      const creativeCommons = !customQuery && Boolean(chosen.cc);
      state.creator.lists[key] = { items: [], loading: true, error: null, more: false, page: 1 };
      renderCreatorList();

      let found;
      try {
        found = plugin
          ? await bridge.pluginSearch(plugin.id, term, { creativeCommons, limit: 25 })
          : { results: [], error: 'Kein Quellen-Plugin aktiv.' };
      } catch (error) {
        found = { results: [], error: error.message };
      }
      state.creator.lists[key] = {
        items: (Array.isArray(found.results) ? found.results : []).map((item) => youtubeCutterEntry(plugin, item)),
        loading: false,
        error: found.error || null,
        more: false,
        page: 1,
      };
      if (creatorKey() === key) renderCreatorList();
      return;
    }

    // Sound effects / free music via Openverse (cached for a day – the
    // anonymous API allows ~200 requests per day).
    const custom = state.creator.query[tab.id];
    const category =
      tab.categories.find((entry) => entry.id === state.creator.category[tab.id]) || tab.categories[0];
    const query = custom || category.query;
    const kind = tab.kind === 'sfx' || tab.id === 'sfx' ? 'sfx' : 'music';
    const page = options.more && existing ? existing.page + 1 : 1;
    const previous = options.more && existing ? existing.items : [];
    const cacheKey = `${kind}|${query.toLowerCase()}|${page}`;

    state.creator.lists[key] = { items: previous, loading: true, error: null, more: false, page };
    renderCreatorList();

    let result = options.force ? null : cachedOpenverse(cacheKey);
    if (!result) {
      try {
        result = await bridge.creatorOpenverse({ kind, query, page });
      } catch (error) {
        result = { items: [], more: false, error: error.message };
      }
      if (!result.error) storeOpenverse(cacheKey, { items: result.items, more: result.more });
    }

    const seen = new Set(previous.map((entry) => entry.id));
    const fresh = (Array.isArray(result.items) ? result.items : [])
      .map(openverseEntry)
      .filter((entry) => !seen.has(entry.id));

    state.creator.lists[key] = {
      items: previous.concat(fresh),
      loading: false,
      error: result.error || null,
      more: Boolean(result.more),
      page,
    };
    if (creatorKey() === key) renderCreatorList();
  }

  function creatorNote(tab) {
    if (tab.kind === 'plugin') return t('cut.notePlugin');
    if (tab.kind === 'foryou') return t('cut.noteForYou');
    if (tab.kind === 'sfx') return t('cut.noteSfx');
    switch (tab.id) {
      case 'ncs':
        return fullMode()
          ? t('cut.noteNcsFull', { source: matchPlugin().source.label })
          : t('cut.noteNcsPreview');
      case 'classics':
        return t('cut.noteClassics');
      case 'sfx':
        return t('cut.noteSfx');
      default:
        return t('cut.noteDefault');
    }
  }

  function renderCreator() {
    const host = $('#view-creator');
    if (!host) return;

    const tab = creatorTab();
    if (!tab) {
      host.innerHTML = '';
      return;
    }

    const custom = tab.search ? state.creator.query[tab.id] : '';
    const active = state.creator.category[tab.id];
    const tabs = creatorTabs()
      .map(
        (entry) => `
          <button class="creator-tab ${entry.id === tab.id ? 'active' : ''}" data-creator-tab="${entry.id}">
            ${ICONS[entry.icon] || ''}<span>${esc(creatorText(entry, 'label'))}</span>
          </button>`
      )
      .join('');

    const chips = (tab.id === 'classics' ? [{ id: 'all', label: t('cut.tempoAll') }] : [])
      .concat(tab.categories)
      .map(
        (entry) =>
          `<button class="radio-tag ${!custom && entry.id === active ? 'active' : ''}" data-creator-cat="${entry.id}"${
            entry.color ? ` style="--chip:${entry.color}"` : ''
          }>${esc(creatorText(entry, 'label'))}</button>`
      )
      .join('');

    host.innerHTML = `
      <div class="page creator-page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('cut.eyebrow')}</div>
            <h2>${t('cut.title')}</h2>
            <p>${t('cut.subtitle')}</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost small" data-creator-action="fullscreen">${ICONS.expand} ${t('cut.fullscreen')}</button>
          </div>
        </div>

        <div class="creator-tabs">${tabs}${creatorServices()
          .map(
            (service) => `<button class="creator-tab creator-service" data-creator-service="${esc(service.id)}" title="${esc(
              t('cut.serviceTitle', { name: service.name })
            )}">
                <span class="svc-badge" style="--svc:${service.color}">${esc(service.short)}</span><span>${esc(service.name)}</span>
              </button>`
          )
          .join('')}</div>

        <div class="creator-grid">
          <div class="creator-main">
            <div class="panel creator-info" data-lic="${tab.license ? licenseKey(tab.license) : 'mixed'}">
              <div>
                <strong>${esc(creatorText(tab, 'title'))}</strong>
                <p>${esc(creatorText(tab, 'info'))}</p>
              </div>
              ${
                tab.policy
                  ? `<a class="btn ghost small" href="${esc(tab.policy.url)}" target="_blank" rel="noreferrer">${esc(
                      creatorText(tab.policy, 'label')
                    )} ↗</a>`
                  : ''
              }
            </div>

            <div class="radio-tags creator-chips">${chips}</div>
            ${tempoRow(tab)}

            ${
              tab.search
                ? `<div class="radio-search creator-search">
                    <input id="creator-search-input" type="search" value="${esc(custom)}"
                      placeholder="${
                        tab.kind === 'plugin'
                          ? t('cut.searchPlugin')
                          : tab.kind === 'sfx' || tab.id === 'sfx'
                            ? t('cut.searchSfx')
                            : t('cut.searchMood')
                      }"
                      autocomplete="off" spellcheck="false" />
                    <button class="btn primary small" data-creator-action="search">${t('cut.search')}</button>
                  </div>`
                : ''
            }

            <div id="cut-panel" hidden></div>
            <div id="creator-list"></div>
          </div>

          <aside class="panel creator-credits" id="creator-credits"></aside>
        </div>
      </div>`;

    renderCreatorList();
    renderCredits();
    lastCutId = null;
    syncCutPanel();
  }

  function renderCreatorList() {
    const host = $('#creator-list');
    if (!host) return;

    const tab = creatorTab();
    const list = creatorList();

    if (!list || (list.loading && !list.items.length)) {
      host.innerHTML = `
        <div class="search-status">
          <span class="spinner small"></span>
          <span>${tab.id === 'ncs' ? t('cut.loadingNcs') : tab.kind === 'plugin' ? t('cut.loadingPlugin') : tab.kind === 'foryou' ? t('cut.loadingForYou') : t('cut.loadingOpenverse')}</span>
        </div>`;
      return;
    }

    if (!list.items.length) {
      host.innerHTML = `
        <div class="panel empty-search">
          <h3>${t('cut.nothingTitle')}</h3>
          <p>${esc(list.error || t('cut.nothingText'))}</p>
          <div class="row">
            <button class="btn ghost small" data-creator-action="retry">${t('cut.retry')}</button>
          </div>
        </div>`;
      return;
    }

    const visible = creatorItems();
    if (!visible.length) {
      host.innerHTML = `
        <div class="panel empty-search">
          <h3>${t('cut.noTempoTitle')}</h3>
          <p>${bpmQueue.length || bpmBusy ? t('cut.noTempoMeasuring') : t('cut.noTempoOther')}</p>
        </div>`;
      return;
    }

    host.innerHTML = `
      <div class="results-head">
        <span>${tab.kind === 'sfx' || tab.id === 'sfx' ? t('cut.sounds', { count: visible.length }) : t('cut.tracks', { count: visible.length })}</span>
        <span class="muted small">${esc(creatorNote(tab))}</span>
        <button class="btn ghost small results-action" data-creator-action="play-all">${ICONS.play} ${t('cut.playAll')}</button>
      </div>
      <div class="song-list">
        ${visible.map((entry, index) => songRow(entry, index, 'creator')).join('')}
      </div>
      ${
        list.loading
          ? `<div class="search-status"><span class="spinner small"></span><span>${t('cut.loadingMore')}</span></div>`
          : list.more
            ? `<div class="row"><button class="btn ghost small" data-creator-action="more">${t('cut.more')}</button></div>`
            : ''
      }
      ${list.error ? `<p class="muted small">${esc(list.error)}</p>` : ''}`;

    updatePlayingHighlights();
  }

  function submitCreatorSearch() {
    const tab = creatorTab();
    const input = $('#creator-search-input');
    state.creator.query[tab.id] = input ? input.value.trim().slice(0, 80) : '';
    renderCreator();
    loadCreator();
  }

  function persistCredits() {
    // Newest credits are appended at the end – keep those, not the oldest.
    writeJSON(STORAGE.credits, state.credits.slice(-200));
  }

  async function collectCredit(entry) {
    if (!entry || !entry.credit) return;

    let ok = false;
    try {
      ok = await bridge.copyText(entry.credit);
    } catch {
      ok = false;
    }

    if (!state.credits.some((item) => item.id === entry.id)) {
      state.credits.push({
        id: entry.id,
        title: entry.title,
        artist: entry.artist || '',
        license: entry.license || '',
        credit: entry.credit,
      });
      persistCredits();
    }

    renderCredits();
    toast(ok ? t('cut.copyOk', { title: entry.title }) : t('cut.copyFail'));
  }

  function creditsText() {
    return [
      t('cut.creditsHeading'),
      '',
      ...state.credits.map((item) => item.credit),
      '',
      t('cut.creditsFooter'),
    ].join('\n\n').replace(/\n{3,}/g, '\n\n');
  }

  async function saveCredits() {
    if (!state.credits.length || !bridge.creditsSave) return;
    const result = await bridge.creditsSave(creditsText());
    if (result && result.ok) toast(t('cut.creditsSaved', { path: result.path }));
    else if (result && result.error) toast(t('cut.creditsSaveFail', { error: result.error }));
  }

  async function copyAllCredits() {
    if (!state.credits.length) return;
    const text = state.credits.map((item) => item.credit).join('\n\n');
    let ok = false;
    try {
      ok = await bridge.copyText(text);
    } catch {
      ok = false;
    }
    toast(ok ? t('cut.creditsCopied', { count: state.credits.length }) : t('cut.copyFail'));
  }

  function cutProjectPanelHtml() {
    const project = activeCutProject();
    const projects = cutProjects.projects;
    const layout = project && CMStudio ? CMStudio.timelineLayout(project.clips) : { total: 0 };
    const count = project ? project.clips.length : 0;
    const clipsText = `${count} ${count === 1 ? t('st.clip') : t('st.clips')}`;
    return `
      <section class="cut-projects-panel">
        <div class="credits-head"><h3>${t('st.title')}</h3><span class="credits-count">${projects.length}</span></div>
        <div class="row">
          <select id="cut-project-select" class="select-input" aria-label="${esc(t('st.activeProject'))}">
            <option value="">${t('st.noProject')}</option>
            ${projects.map((entry) => `<option value="${esc(entry.id)}" ${entry.id === cutProjects.active ? 'selected' : ''}>${esc(entry.name)}</option>`).join('')}
          </select>
          <button class="btn ghost small" data-project-action="new">${t('st.newProject')}</button>
        </div>
        ${
          project
            ? `<div class="studio-timeline">
                <p class="muted small">${t('st.summary', {
                  clips: clipsText,
                  total: `<span id="studio-total">${fmtTime(layout.total)}</span>`,
                })}</p>
                ${
                  project.clips.length
                    ? `<ol class="credits-list studio-clips">${project.clips
                        .map((clip, index) => {
                          const inSec = Number(clip.in) || 0;
                          const outSec = Number(clip.out) || 0;
                          const duration = Number(clip.duration) || 0;
                          const fadeIn = Number(clip.fadeIn) || 0;
                          const fadeOut = Number(clip.fadeOut) || 0;
                          const transition = Number(clip.transition) || 0;
                          const loopMs = Number(clip.loopMs) || 150;
                          const max = duration ? ` max="${duration.toFixed(1)}"` : '';
                          return `<li>
                            <div class="studio-clip">
                              <div class="studio-clip-meta">
                                <strong>${esc(clip.title)}</strong>
                                <span>${esc([clip.artist, clip.license].filter(Boolean).join(' · '))}${clip.url ? '' : t('st.noAudio')}</span>
                              </div>
                              <div class="studio-clip-trim">
                                <label>${t('st.start')} <input type="number" min="0" step="0.1"${max} data-clip-in="${index}" value="${inSec.toFixed(1)}" /> s</label>
                                <label>${t('st.end')} <input type="number" min="0" step="0.1"${max} data-clip-out="${index}" value="${outSec.toFixed(1)}" /> s</label>
                                <span class="muted small">${fmtTime(Math.max(0, outSec - inSec))}</span>
                              </div>
                              <details class="studio-clip-fx"${fadeIn || fadeOut || transition || clip.normalize || clip.loop ? ' open' : ''}>
                                <summary>${t('st.effects')}</summary>
                                <div class="studio-clip-fx-grid">
                                  <label>${t('st.fadeIn')} <input type="number" min="0" max="5" step="0.1" data-clip-fx="${index}:fadeIn" value="${fadeIn.toFixed(1)}" /> s</label>
                                  <label>${t('st.fadeOut')} <input type="number" min="0" max="5" step="0.1" data-clip-fx="${index}:fadeOut" value="${fadeOut.toFixed(1)}" /> s</label>
                                  <label>${t('st.transition')} <input type="number" min="0" max="5" step="0.1" data-clip-fx="${index}:transition" value="${transition.toFixed(1)}" /> s</label>
                                  <label class="toggle-row"><span>${t('st.normalize')}</span><input type="checkbox" data-clip-fx="${index}:normalize" ${clip.normalize ? 'checked' : ''} /></label>
                                  <label class="toggle-row"><span>${t('st.loop')}</span><input type="checkbox" data-clip-fx="${index}:loop" ${clip.loop ? 'checked' : ''} /></label>
                                  <label>${t('st.loopTransition')} <input type="number" min="50" max="500" step="50" data-clip-fx="${index}:loopMs" value="${loopMs}" /> ms</label>
                                </div>
                              </details>
                            </div>
                            <div class="row studio-clip-actions">
                              <button class="icon-btn" data-clip-move="${index}:up" title="${esc(t('st.up'))}" ${index === 0 ? 'disabled' : ''}>↑</button>
                              <button class="icon-btn" data-clip-move="${index}:down" title="${esc(t('st.down'))}" ${index === project.clips.length - 1 ? 'disabled' : ''}>↓</button>
                              <button class="icon-btn" data-clip-remove="${index}" title="${esc(t('st.removeClip'))}">${ICONS.close}</button>
                            </div>
                          </li>`;
                        })
                        .join('')}</ol>`
                    : `<p class="credits-empty">${t('st.empty')}</p>`
                }
                <div class="row">
                  <button class="btn ghost small" id="studio-preview" data-project-action="preview" ${project.clips.length ? '' : 'disabled'}>${t('st.preview')}</button>
                  <button class="btn primary small" data-project-action="export" ${project.clips.length ? '' : 'disabled'}>${t('st.export')}</button>
                  <button class="btn ghost small" data-project-action="copy">${t('st.copyCredits')}</button>
                  <button class="btn ghost small" data-project-action="save">${t('st.saveCredits')}</button>
                  <button class="btn ghost small danger" data-project-action="delete">${t('st.delete')}</button>
                </div>
              </div>`
            : `<p class="credits-empty">${t('st.noProjectHint')}</p>`
        }
      </section>`;
  }

  function renderCredits() {
    const host = $('#creator-credits');
    if (!host) return;

    const items = state.credits;
    host.innerHTML = `${cutProjectPanelHtml()}
      <section class="video-credits-panel">
      <div class="credits-head">
        <h3>${t('st.videoCredits')}</h3>
        <span class="credits-count">${items.length}</span>
      </div>
      <p class="muted small">
        ${t('st.creditsHint')}
      </p>
      ${
        items.length
          ? `<ol class="credits-list">
              ${items
                .map(
                  (item, index) => `
                    <li>
                      <div>
                        <strong>${esc(item.title)}</strong>
                        <span>${esc([item.artist, item.license].filter(Boolean).join(' · '))}</span>
                      </div>
                      <button class="icon-btn" data-credit-remove="${index}" title="${esc(t('st.remove'))}">${ICONS.close}</button>
                    </li>`
                )
                .join('')}
            </ol>
            <div class="row">
              <button class="btn primary small" data-creator-action="copy-credits">${ICONS.copy} ${t('st.copyAll')}</button>
              <button class="btn ghost small" data-creator-action="save-credits">${t('st.saveTxt')}</button>
              <button class="btn ghost small" data-creator-action="clear-credits">${t('st.clear')}</button>
            </div>`
          : `<p class="credits-empty">${t('st.emptyCredits')}</p>`
      }
      ${creatorDownloadsHtml()}</section>`;
  }

  /* ---------------------------------------------------------------- *
   * Fullscreen player
   * ---------------------------------------------------------------- */

  let fsIdleTimer = null;
  let lastColorSource = null;
  const DEFAULT_A = [91, 140, 255];
  const DEFAULT_B = [53, 224, 192];

  function openFullscreen() {
    setTimeout(() => renderLyrics(), 80);
    const root = $('#fullscreen');
    if (!root || state.fullscreen) return;

    state.fullscreen = true;
    syncLiveBackground();
    root.hidden = false;
    document.body.classList.add('fs-open');
    hideMenus();
    syncFullscreen();
    syncPlaybackButtons();

    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }

    window.CMVisualizer.wake();
    fsActivity();
  }

  function closeFullscreen() {
    if (!state.fullscreen) return;
    closeLyricPicker();
    state.fullscreen = false;
    syncLiveBackground();
    $('#fullscreen').hidden = true;
    $('#fullscreen').classList.remove('idle');
    document.body.classList.remove('fs-open');
    clearTimeout(fsIdleTimer);
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function toggleFullscreen() {
    if (state.fullscreen) closeFullscreen();
    else openFullscreen();
  }

  function fsActivity() {
    const root = $('#fullscreen');
    if (!root) return;
    root.classList.remove('idle');
    clearTimeout(fsIdleTimer);
    fsIdleTimer = setTimeout(() => {
      if (state.fullscreen && !audio.paused && !lyPickerOpen) root.classList.add('idle');
    }, 2800);
  }

  function setSeekFill(seek, current, duration) {
    if (!seek) return;
    const percent = duration > 0 ? Math.max(0, Math.min(100, (current / duration) * 100)) : 0;
    seek.style.setProperty('--fill', `${percent.toFixed(2)}%`);
  }

  function updateFsProgress() {
    if (!state.fullscreen) return;
    const item = currentItem();
    const live = Boolean(item && item.kind === 'radio') || !Number.isFinite(audio.duration);
    const seek = $('#fs-seek');

    $('#fs-progress').hidden = live && Boolean(item);
    $('#fs-live').hidden = !(live && item);

    if (!live) {
      seek.max = String(audio.duration || 0);
      if (document.activeElement !== seek) seek.value = String(audio.currentTime || 0);
      setSeekFill(seek, audio.currentTime, audio.duration);
      $('#fs-cur').textContent = fmtTime(audio.currentTime);
      $('#fs-dur').textContent = state.showRemaining
        ? `-${fmtTime(Math.max(0, audio.duration - audio.currentTime))}`
        : fmtTime(audio.duration);
    }
  }

  function renderUpNext() {
    const host = $('#fs-next');
    if (!host) return;

    const { items, index, upcoming } = state.queue;
    const next = [];
    if (upcoming >= 0 && items[upcoming]) next.push(upcoming);
    for (let step = 2; next.length < 3 && step <= items.length; step += 1) {
      const position = index + step;
      if (position >= items.length && state.playback.repeat !== 'all') break;
      const wrapped = position % items.length;
      if (wrapped !== index && !next.includes(wrapped)) next.push(wrapped);
    }

    if (!next.length) {
      host.innerHTML = '';
      host.hidden = true;
      return;
    }

    host.hidden = false;
    host.innerHTML = `
      <div class="fs-next-label">${t('fs.nextUp')}</div>
      ${next
        .map((position) => {
          const entry = items[position];
          return `
            <button class="fs-next-item" data-fs-queue="${position}">
              <span class="fs-next-art">${
                entry.artwork ? `<img src="${esc(entry.artwork)}" alt="" />` : '♪'
              }</span>
              <span class="fs-next-meta">
                <span class="fs-next-title">${esc(entry.title)}</span>
                <span class="fs-next-sub">${esc(entry.artist || entry.sourceLabel || '')}</span>
              </span>
            </button>`;
        })
        .join('')}`;
  }

  function syncFullscreen() {
    if (!state.fullscreen) return;

    const mode = ['cover-static', 'cover-moving', 'live', 'off'].includes(state.settings.fsBackground) ? state.settings.fsBackground : 'cover-moving';
    const fullscreenRoot = $('#fullscreen');
    ['cover-static', 'cover-moving', 'live', 'off'].forEach((name) => fullscreenRoot.classList.toggle(`fs-background-${name}`, name === mode));
    const modeSelect = $('#fs-background-mode');
    if (modeSelect) modeSelect.value = mode;

    const item = currentItem();
    $('#fs-title').textContent = item ? item.title : t('player.nothingSelected');
    $('#fs-artist').textContent = item ? item.artist || item.sourceLabel || '' : t('fs.nothingSelected');

    const badge = $('#np-badge');
    const fsBadge = $('#fs-badge');
    fsBadge.textContent = badge.hidden ? item ? item.sourceLabel || '' : '' : badge.textContent;
    fsBadge.dataset.tone = badge.dataset.tone || '';
    fsBadge.hidden = !fsBadge.textContent;

    const image = $('#fs-cover-img');
    const letter = $('#fs-cover-letter');
    const background = $('#fs-bg-img');
    if (mode !== 'cover-moving' || !state.settings.bgMotion) background.style.filter = '';
    const showCoverBackground = mode === 'cover-static' || mode === 'cover-moving';
    if (item && item.artwork) {
      image.src = item.artwork;
      image.hidden = false;
      letter.hidden = true;
      if (showCoverBackground) {
        background.src = item.artwork;
        background.hidden = false;
      } else {
        background.removeAttribute('src');
        background.hidden = true;
      }
    } else {
      image.removeAttribute('src');
      image.hidden = true;
      letter.hidden = false;
      letter.textContent = item ? (item.title || '♪').trim().charAt(0).toUpperCase() || '♪' : '♪';
      background.removeAttribute('src');
      background.hidden = true;
    }

    const fav = $('#fs-fav');
    const on = Boolean(item && favIds.has(item.id));
    fav.classList.toggle('on', on);
    fav.disabled = !item;
    $('#fs-add').disabled = !item;
    $('#fs-play').classList.toggle('playing', !audio.paused);
    $('#fs-play').classList.toggle('loading', $('#btn-play').classList.contains('loading'));
    updateVolumeUi();

    $$('#fs-styles [data-fs-style]').forEach((button) => {
      const style = button.dataset.fsStyle;
      button.classList.toggle(
        'active',
        style === 'off'
          ? !state.settings.visualizer || !fsVisualizerOn()
          : state.settings.visualizer && fsVisualizerOn() && state.settings.vizStyle === style
      );
      button.classList.toggle('extra-locked', extraLocked('vizStyle', style));
      button.classList.toggle('extra-trial', extraInTrial('vizStyle', style));
    });

    updateFsProgress();
    renderUpNext();
    applyArtworkColors(item ? item.artwork : '');
  }

  function setAccent(a, b) {
    const root = document.documentElement;
    root.style.setProperty('--fs-a', a.join(', '));
    root.style.setProperty('--fs-b', b.join(', '));
    window.CMVisualizer.setColors(a, b);
    coverRgb = a === DEFAULT_A ? null : a;
    state.coverColors = coverRgb ? [rgbToHex(a), rgbToHex(b)] : null;
    applyAccent();
    pushPlayerState();
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return [h / 6, s, l];
  }

  function hslToRgb(h, s, l) {
    const hue = (p, q, t) => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    if (s === 0) return [l, l, l].map((v) => Math.round(v * 255));
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)].map((v) => Math.round(v * 255));
  }

  // Two vivid colours from the cover: the strongest hue and a second one
  // at least ~60° away (or a shifted variant of the first).
  function vibrantColors(image) {
    const canvas = document.createElement('canvas');
    canvas.width = 28;
    canvas.height = 28;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, 28, 28);
    const data = g.getImageData(0, 0, 28, 28).data;

    const buckets = Array.from({ length: 12 }, () => ({ weight: 0, h: 0, s: 0, l: 0, n: 0 }));
    for (let i = 0; i < data.length; i += 4) {
      const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      if (s < 0.22 || l < 0.16 || l > 0.9) continue;
      const bucket = buckets[Math.floor(h * 12) % 12];
      const weight = s * (1 - Math.abs(l - 0.55));
      bucket.weight += weight;
      bucket.h += h * weight;
      bucket.s += s * weight;
      bucket.l += l * weight;
      bucket.n += 1;
    }

    const ranked = buckets
      .map((bucket, index) => ({ ...bucket, index }))
      .filter((bucket) => bucket.n > 2)
      .sort((a, b) => b.weight - a.weight);
    if (!ranked.length) return null;

    const toColor = (bucket, shift = 0) => {
      const h = (bucket.h / bucket.weight + shift + 1) % 1;
      const s = Math.min(1, Math.max(0.55, bucket.s / bucket.weight));
      const l = Math.min(0.68, Math.max(0.52, bucket.l / bucket.weight));
      return hslToRgb(h, s, l);
    };

    const first = ranked[0];
    const second = ranked.find((bucket) => {
      const distance = Math.min(Math.abs(bucket.index - first.index), 12 - Math.abs(bucket.index - first.index));
      return distance >= 2;
    });

    return [toColor(first), second ? toColor(second) : toColor(first, 0.12)];
  }

  function applyArtworkColors(src) {
    if (src === lastColorSource) return;
    lastColorSource = src;

    if (!src) {
      setAccent(DEFAULT_A, DEFAULT_B);
      return;
    }

    const image = new Image();
    image.onload = () => {
      if (lastColorSource !== src) return;
      try {
        const colors = vibrantColors(image);
        if (colors) setAccent(colors[0], colors[1]);
        else setAccent(DEFAULT_A, DEFAULT_B);
      } catch {
        setAccent(DEFAULT_A, DEFAULT_B);
      }
    };
    image.onerror = () => setAccent(DEFAULT_A, DEFAULT_B);
    image.src = src;
  }

  const PERFORMANCE_PROFILES = {
    saver: {
      id: 'saver', label: 'Sparmodus', labelEn: 'Saver', fps: 15, pixelRatio: 0.75, liveResolution: 0.65,
      detail: 0.5, shadow: 0,
      hint: '15 fps, kleinere Canvas-Auflösung, keine großen Schatten oder Blur-Effekte.',
      hintEn: '15 fps, smaller canvas resolution, no large shadows or blur effects.',
    },
    balanced: {
      id: 'balanced', label: 'Ausgewogen', labelEn: 'Balanced', fps: 24, pixelRatio: 1, liveResolution: 0.85,
      detail: 0.8, shadow: 0.55,
      hint: '24 fps, volle CSS-Auflösung und deutlich reduzierte Blur-/Blend-Effekte. Empfohlen.',
      hintEn: '24 fps, full CSS resolution and clearly reduced blur/blend effects. Recommended.',
    },
    quality: {
      id: 'quality', label: 'Qualität', labelEn: 'Quality', fps: 30, pixelRatio: 1, liveResolution: 1,
      detail: 1, shadow: 1,
      hint: 'Maximal 30 fps mit vollen Effekten. Braucht die meiste GPU-Leistung.',
      hintEn: 'Up to 30 fps with full effects. Needs the most GPU power.',
    },
  };

  function performanceText(profile, field) {
    const key = `${field}En`;
    return CMI18n.lang() === 'en' && profile[key] ? profile[key] : profile[field];
  }

  function performanceProfile() {
    return PERFORMANCE_PROFILES[state.settings.performance] || PERFORMANCE_PROFILES.balanced;
  }

  function fsVisualizerOn() {
    return state.settings.fsVisualizer !== false;
  }

  function setPerformance(id) {
    if (!PERFORMANCE_PROFILES[id]) return;
    state.settings.performance = id;
    saveSettings();
    applyPerformance();
    renderSettings();
    toast(`Leistung: ${performanceProfile().label}`);
  }

  function applyPerformance() {
    const profile = performanceProfile();
    document.documentElement.dataset.perf = profile.id;
    if (window.CMVisualizer && window.CMVisualizer.setPerformance) {
      window.CMVisualizer.setPerformance({
        maxFps: profile.fps,
        maxPixelRatio: profile.pixelRatio,
        detail: profile.detail,
        shadow: profile.shadow,
      });
    }
    syncLiveBackground();
    syncVisualizerEngine();
    applyVisualizerVisibility();
    if (state.fullscreen) syncFullscreen();
  }

  function setFullscreenVisualizer(enabled) {
    state.settings.fsVisualizer = Boolean(enabled);
    if (state.settings.fsVisualizer && !state.settings.visualizer) state.settings.visualizer = true;
    saveSettings();
    syncVisualizerEngine();
    applyVisualizerVisibility();
    if (state.fullscreen) syncFullscreen();
    renderSettings();
  }

  function setVisualizerStyle(style) {
    if (style === 'off') {
      // Fullscreen only: the mini visualizer in the player bar stays untouched.
      setFullscreenVisualizer(false);
      return;
    }
    state.settings.vizStyle = style;
    state.settings.visualizer = true;
    state.settings.fsVisualizer = true;
    saveSettings();
    window.CMVisualizer.setStyle($('#fs-viz'), style);
    syncVisualizerEngine();
    applyVisualizerVisibility();
    syncFullscreen();
    renderSettings();
  }

  function setVisualizerEnabled(enabled) {
    state.settings.visualizer = Boolean(enabled);
    saveSettings();
    syncVisualizerEngine();
    applyVisualizerVisibility();
  }

  function syncVisualizerEngine() {
    const viz = window.CMVisualizer;
    const motionAllowed = state.settings.bgMotion !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pulseAnalyzer = Boolean(state.settings.bgPulse && motionAllowed && !document.hidden);
    const drawing = Boolean(state.settings.visualizer && (state.settings.miniViz || fsVisualizerOn()));
    if (viz && viz.setEnabled) viz.setEnabled(Boolean(drawing || pulseAnalyzer));
  }

  function applyVisualizerVisibility() {
    const on = Boolean(state.settings.visualizer);
    document.body.classList.toggle('viz-off', !on);
    document.body.classList.toggle('mini-viz-off', !on || !state.settings.miniViz);
    document.body.classList.toggle('fs-viz-off', !on || !fsVisualizerOn());
    window.CMVisualizer.wake();
  }

  /* ---------------------------------------------------------------- *
   * Themes
   *
   * Palettes live in themes.js. Every slot becomes a CSS variable, colours
   * used with transparency also as an "r, g, b" triplet. "Akzent aus Cover"
   * replaces the accent with the cover colour of the current title, adjusted
   * so it stays readable on light and dark themes.
   * ---------------------------------------------------------------- */

  const THEMES = Array.isArray(window.CM_THEMES) ? window.CM_THEMES : [];
  let coverRgb = null; // vivid colour of the current cover, if any

  function hexToRgb(hex) {
    const value = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(value)) return [0, 0, 0];
    return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  }

  function rgbToHex(rgb) {
    return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  }

  function currentTheme() {
    return THEMES.find((theme) => theme.id === state.settings.theme) || THEMES[0] || null;
  }

  function applyTheme() {
    const theme = currentTheme();
    if (!theme) return;
    const c = theme.colors;
    const root = document.documentElement;
    const vars = {
      '--bg': c.bg,
      '--bg-2': c.bg2,
      '--panel': c.panel,
      '--panel-2': c.panel2,
      '--panel-3': c.panel3,
      '--border': c.border,
      '--border-soft': c.borderSoft,
      '--text': c.text,
      '--muted': c.muted,
      '--muted-2': c.muted2,
      '--accent-2': c.accent2,
      '--danger': c.danger,
      '--ok': c.ok,
      '--warn': c.warn,
      '--on-accent': c.onAccent,
      '--bg-rgb': hexToRgb(c.bg).join(', '),
      '--panel-rgb': hexToRgb(c.panel2).join(', '),
      '--border-rgb': hexToRgb(c.border).join(', '),
      '--muted-rgb': hexToRgb(c.muted).join(', '),
      '--accent-2-rgb': hexToRgb(c.accent2).join(', '),
      '--danger-rgb': hexToRgb(c.danger).join(', '),
      '--ok-rgb': hexToRgb(c.ok).join(', '),
      '--warn-rgb': hexToRgb(c.warn).join(', '),
      '--tint': theme.light ? '24, 32, 48' : '255, 255, 255',
      '--shadow': theme.light ? '0 18px 48px rgba(24, 32, 48, 0.16)' : '0 20px 60px rgba(0, 0, 0, 0.5)',
    };
    Object.entries(vars).forEach(([name, value]) => root.style.setProperty(name, value));
    root.style.colorScheme = theme.light ? 'light' : 'dark';
    root.dataset.theme = theme.id;
    root.dataset.mode = theme.light ? 'light' : 'dark';
    applyAccent();
    if (bridge.setTitleBar) bridge.setTitleBar({ color: c.bg, symbolColor: c.text });
  }

  // Theme accent, or the cover colour brought to a readable lightness.
  function accentRgb() {
    const theme = currentTheme();
    const base = hexToRgb(theme ? theme.colors.accent : '#5b8cff');
    if (!state.settings.coverAccent || !coverRgb) return base;
    const [h, sat, l] = rgbToHsl(coverRgb[0], coverRgb[1], coverRgb[2]);
    const light = Boolean(theme && theme.light);
    const lightness = light ? Math.min(0.42, Math.max(0.3, l)) : Math.min(0.72, Math.max(0.62, l));
    return hslToRgb(h, Math.min(0.88, Math.max(0.5, sat)), lightness);
  }

  function applyAccent() {
    const rgb = accentRgb();
    const root = document.documentElement;
    root.style.setProperty('--accent', rgbToHex(rgb));
    root.style.setProperty('--accent-rgb', rgb.join(', '));
  }

  function setTheme(id) {
    if (!THEMES.some((theme) => theme.id === id)) return;
    state.settings.theme = id;
    saveSettings();
    applyTheme();
    renderSettings();
  }

  function themePanel() {
    const active = currentTheme();
    return `
      <div class="panel" id="theme-panel">
        <h3>${t('settings.look.appearance')}</h3>
        <div class="theme-grid">
          ${THEMES.map((theme) => {
            const c = theme.colors;
            const style = `--t-bg:${c.bg};--t-panel:${c.panel3};--t-text:${c.text};--t-accent:${c.accent};--t-accent-2:${c.accent2};--t-border:${c.border}`;
            return `
              <button class="theme-card ${active && active.id === theme.id ? 'active' : ''}${lockedClass('theme', theme.id)}" data-theme-id="${esc(theme.id)}" style="${style}" title="${esc(theme.name)}">
                <span class="theme-preview" aria-hidden="true">
                  <i class="tp-side"></i><i class="tp-line"></i><i class="tp-line short"></i><i class="tp-dot"></i><i class="tp-dot two"></i>
                </span>
                <strong>${esc(theme.name)}</strong>
                <small>${theme.light ? t('settings.look.light') : t('settings.look.dark')}</small>
              </button>`;
          }).join('')}
        </div>
        <label class="toggle-row" style="margin-top:14px">
          <span>
            <strong>${t('settings.look.coverAccent')}</strong>
            <small>${t('settings.look.coverAccentHelp')}</small>
          </span>
          <input type="checkbox" id="opt-cover-accent" ${state.settings.coverAccent ? 'checked' : ''} />
        </label>
        <label class="toggle-row" style="margin-top:14px">
          <span>
            <strong>${t('settings.look.floatPlayer')}</strong>
            <small>${t('settings.look.floatPlayerHelp')}</small>
          </span>
          <input type="checkbox" id="opt-float-player" ${state.settings.playerFloat ? 'checked' : ''} />
        </label>
        ${layoutPanelHtml()}
        <label class="toggle-row" style="margin-top:14px">
          <span>
            <strong>${t('settings.look.vinyl')}</strong>
            <small>${t('settings.look.vinylHelp')}</small>
          </span>
          <input type="checkbox" id="opt-vinyl" ${state.settings.vinyl ? 'checked' : ''} />
        </label>
        ${backgroundPanelHtml()}
        <p class="muted small" style="margin-top:10px">${t('settings.look.credits')}</p>
      </div>`;
  }

  /* ---------------------------------------------------------------- *
   * Discord Rich Presence
   * ---------------------------------------------------------------- */

  let presenceTimer = null;

  function pushPresence(immediate = false) {
    clearTimeout(presenceTimer);
    presenceTimer = setTimeout(() => {
      if (!state.discord.config.enabled) return;

      const item = currentItem();
      if (!item || !audio.getAttribute('src') || state.nowMode === 'error') {
        bridge.discordUpdate(null);
        return;
      }

      const duration = Number.isFinite(audio.duration) ? audio.duration : item.duration || 0;
      bridge.discordUpdate({
        title: item.title,
        artist: item.artist,
        album: item.album,
        source: item.sourceLabel,
        artwork: item.artwork,
        link: item.link,
        linkLabel: item.kind === 'radio' ? t('dc.openStation') : t('dc.listen'),
        // Friends get "In CleanMusic anhören" – never for local files or radio.
        shareUrl: window.CMShare && window.CMShare.refOf(item) ? shareUrl(item) : '',
        playing: !audio.paused,
        live: item.kind === 'radio',
        position: audio.currentTime || 0,
        duration,
      });
    }, immediate ? 0 : 700);
  }

  /* ---------------------------------------------------------------- *
   * Updates (check runs in the main process on every start)
   * ---------------------------------------------------------------- */

  let updateInfo = null;
  let updateDismissed = null; // version the user snoozed
  let updateSnoozeTimer = null;
  let chimedFor = null; // version the chime already played for (this showing)
  const UPDATE_SNOOZE = 2 * 60 * 60 * 1000;

  // Short, quiet two-tone chime – synthesized, no audio file. Silent when
  // CleanMusic is muted; follows the volume a little.
  function playUpdateChime() {
    if (vol.muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const now = ctx.currentTime + 0.02;
      // Clearly audible, independent of the music volume: a bright rising
      // three-note chime (C6 – E6 – G6, then C7) with a soft bell overtone.
      const peak = 0.32;
      [
        [1047, 0],
        [1319, 0.14],
        [1568, 0.28],
        [2093, 0.46],
      ].forEach(([freq, at], index) => {
        [
          [freq, 'triangle', peak],
          [freq * 2, 'sine', peak * 0.18],
        ].forEach(([tone, type, level]) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.value = tone;
          const length = index === 3 ? 1.4 : 0.6;
          gain.gain.setValueAtTime(0.0001, now + at);
          gain.gain.exponentialRampToValueAtTime(level, now + at + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + at + length);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + at);
          osc.stop(now + at + length + 0.05);
        });
      });
      setTimeout(() => ctx.close().catch(() => {}), 2500);
    } catch {
      /* no audio device – the card is enough */
    }
  }

  function formatSize(bytes) {
    const mb = (Number(bytes) || 0) / (1024 * 1024);
    return mb ? `${mb.toFixed(0)} MB` : '';
  }

  function onUpdateState(info) {
    updateInfo = info || null;
    renderUpdateCard();
    renderUpdateStatus();
  }

  function renderUpdateCard() {
    const card = $('#update-card');
    if (!card) return;
    const info = updateInfo;
    const show =
      info &&
      ((info.status === 'available' && updateDismissed !== info.latest) ||
        info.status === 'downloading' ||
        info.status === 'ready' ||
        (info.status === 'error' && info.asset));
    card.hidden = !show;
    if (!show) return;
    if (info.status === 'available' && chimedFor !== info.latest) {
      chimedFor = info.latest;
      playUpdateChime();
    }

    let body = '';
    if (info.status === 'available') {
      body = `
        <div class="update-text">
          <strong>${t('upd.availableTitle', { version: esc(info.latest) })}</strong>
          <small>${t('upd.haveVersion', { version: esc(info.current) })}${
            info.installable && info.asset
              ? info.kind === 'apk'
                ? ` ${t('upd.downloadAndroid', { size: esc(formatSize(info.asset.size)) })}`
                : ` ${t('upd.downloadRestart', { size: esc(formatSize(info.asset.size)) })}`
              : ''
          }${info.notes ? ` <button class="link-btn" data-update="notes">${t('upd.whatsNew')}</button>` : ''}</small>
        </div>
        <div class="update-actions">
          ${
            info.installable && info.asset
              ? `<button class="btn primary small" data-update="download">${t('upd.update')}</button>`
              : `<button class="btn primary small" data-update="open">${t('upd.updatePage')}</button>`
          }
          <button class="btn ghost small" data-update="later">${t('upd.later')}</button>
        </div>`;
    } else if (info.status === 'downloading') {
      const pct = Math.round((info.progress || 0) * 100);
      body = `
        <div class="update-text">
          <strong>${t('upd.downloadingTitle', { version: esc(info.latest) })}</strong>
          <small>${pct} %</small>
          <span class="update-progress"><i style="width:${pct}%"></i></span>
        </div>`;
    } else if (info.status === 'ready') {
      body = `
        <div class="update-text">
          <strong>${t('upd.readyTitle', { version: esc(info.latest) })}</strong>
          <small>${
            info.kind === 'setup'
              ? t('upd.readySetup')
              : info.kind === 'apk'
                ? t('upd.readyApk')
                : t('upd.readyPortable')
          }</small>
        </div>
        <div class="update-actions">
          <button class="btn primary small" data-update="install">${info.kind === 'setup' ? t('upd.installNow') : t('upd.restartNow')}</button>
          <button class="btn ghost small" data-update="later">${t('upd.nextTime')}</button>
        </div>`;
    } else {
      body = `
        <div class="update-text">
          <strong>${t('upd.failedTitle', { version: esc(info.latest || '') })}</strong>
          <small>${esc(info.error || '')}</small>
        </div>
        <div class="update-actions">
          ${info.installable && info.asset ? `<button class="btn primary small" data-update="download">${t('upd.retry')}</button>` : ''}
          <button class="btn ${info.installable && info.asset ? 'ghost' : 'primary'} small" data-update="open">${t('upd.toDownloadPage')}</button>
          <button class="btn ghost small" data-update="later">${t('upd.close')}</button>
        </div>`;
    }
    card.innerHTML = `<span class="update-icon">${ICONS.download}</span>${body}`;
  }

  function updateStatusText() {
    const info = updateInfo;
    if (!info) return '';
    switch (info.status) {
      case 'checking':
        return t('upd.checking');
      case 'current':
        return info.latest
          ? t('upd.current', { version: info.current })
          : t('upd.noRelease', { version: info.current });
      case 'available':
        return t('upd.available', { version: info.latest, current: info.current });
      case 'downloading':
        return t('upd.downloading', { version: info.latest });
      case 'ready':
        return t('upd.ready', { version: info.latest });
      case 'error':
        return info.error || t('upd.error');
      default:
        return '';
    }
  }

  function renderUpdateStatus() {
    const line = $('#update-status');
    if (line) line.textContent = updateStatusText();
    const toggle = $('#opt-update');
    if (toggle && updateInfo) toggle.checked = Boolean(updateInfo.auto);
  }

  function updatePanel() {
    const auto = updateInfo ? updateInfo.auto : true;
    return `
      <div class="panel" id="update-panel">
        <h3>${t('upd.title')}</h3>
        <label class="toggle-row">
          <span>
            <strong>${t('upd.autoTitle')}</strong>
            <small>${t('upd.autoText')}</small>
          </span>
          <input type="checkbox" id="opt-update" ${auto ? 'checked' : ''} />
        </label>
        <div class="row" style="margin-top:10px">
          <button class="btn ghost small" data-update="check">${t('upd.check')}</button>
          <span class="muted small" id="update-status">${esc(updateStatusText())}</span>
        </div>
      </div>`;
  }

  async function onUpdateAction(action) {
    if (!bridge.updateCheck) return;
    switch (action) {
      case 'check':
        onUpdateState(await bridge.updateCheck());
        if (updateInfo && updateInfo.status === 'available') updateDismissed = null;
        renderUpdateCard();
        return;
      case 'download':
        onUpdateState(await bridge.updateDownload());
        return;
      case 'install':
        if (!(await bridge.updateInstall())) {
          toast(updateInfo && updateInfo.kind === 'apk' ? t('upd.installFailed') : t('upd.restartFailed'));
        }
        return;
      case 'open':
        bridge.updateOpen();
        return;
      case 'notes': {
        const ok = await askConfirm({
          title: t('upd.notesTitle', { version: updateInfo.latest }),
          text: updateInfo.notes,
          confirm: updateInfo.installable && updateInfo.asset ? t('upd.confirmInstall') : t('upd.confirmOpen'),
        });
        if (ok) onUpdateAction(updateInfo.installable && updateInfo.asset ? 'download' : 'open');
        return;
      }
      case 'later': {
        const version = updateInfo ? updateInfo.latest : null;
        updateDismissed = version;
        $('#update-card').hidden = true;
        // Ask again later in this session – and on every start anyway.
        clearTimeout(updateSnoozeTimer);
        updateSnoozeTimer = setTimeout(() => {
          if (updateDismissed !== version) return;
          updateDismissed = null;
          chimedFor = null;
          renderUpdateCard();
        }, UPDATE_SNOOZE);
        if (updateInfo && updateInfo.status === 'available') toast(t('upd.snoozed'));
        return;
      }
      default:
    }
  }

  /* ---------------------------------------------------------------- *
   * Media keys + Windows media overlay (navigator.mediaSession)
   * ---------------------------------------------------------------- */

  let mediaPositionAt = 0;

  function updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    const item = currentItem();
    if (!item) {
      session.metadata = null;
      session.playbackState = 'none';
      return;
    }
    try {
      session.metadata = new MediaMetadata({
        title: item.title || 'CleanMusic',
        artist: item.artist || item.sourceLabel || '',
        album: item.album || (item.kind === 'radio' ? 'Live Radio' : 'CleanMusic'),
        ...(item.artwork ? { artwork: [{ src: item.artwork, sizes: '512x512' }] } : {}),
      });
    } catch {
      /* ignore */
    }
    session.playbackState = audio.getAttribute('src') && !audio.paused ? 'playing' : 'paused';
  }

  function updateMediaPosition(force = false) {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    if (!force && Date.now() - mediaPositionAt < 5000) return;
    mediaPositionAt = Date.now();
    try {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        navigator.mediaSession.setPositionState({
          duration: audio.duration,
          position: Math.min(audio.duration, audio.currentTime || 0),
          playbackRate: audio.playbackRate || 1,
        });
      } else {
        navigator.mediaSession.setPositionState();
      }
    } catch {
      /* ignore */
    }
  }

  function wireMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const set = (action, handler) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* action not supported */
      }
    };
    set('play', () => {
      if (audio.paused) $('#btn-play').click();
    });
    set('pause', () => {
      if (!audio.paused) $('#btn-play').click();
    });
    set('previoustrack', () => $('#btn-prev').click());
    set('nexttrack', () => stepQueue(1));
    set('seekbackward', (details) => {
      if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, audio.currentTime - ((details && details.seekOffset) || 10));
    });
    set('seekforward', (details) => {
      if (Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration, audio.currentTime + ((details && details.seekOffset) || 10));
      }
    });
    set('seekto', (details) => {
      if (details && Number.isFinite(details.seekTime) && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration, Math.max(0, details.seekTime));
      }
    });
    ['play', 'pause', 'emptied'].forEach((name) =>
      audio.addEventListener(name, () => {
        updateMediaSession();
        updateMediaPosition(true);
      })
    );
    ['loadedmetadata', 'seeked', 'durationchange'].forEach((name) =>
      audio.addEventListener(name, () => updateMediaPosition(true))
    );
    audio.addEventListener('timeupdate', () => {
      updateMediaPosition();
      updateLyricLine();
      maybeTransition();
      cutTick();
    });
  }

  /* ---------------------------------------------------------------- *
   * Backup: export / import (local JSON file)
   *
   * Favourites, playlists, video credits, listening history and the
   * appearance/playback settings. Import merges – nothing is deleted.
   * ---------------------------------------------------------------- */

  const BACKUP_SETTINGS = [
    'theme',
    'coverAccent',
    'visualizer',
    'vizStyle',
    'miniViz',
    'normalize',
    'volumeBoost',
    'fullTracks',
    'systemBrowser',
  ];

  let autoBackup = Object.assign({ enabled: false, folder: '', lastAt: 0, status: '' }, readJSON(STORAGE.autoBackup, {}) || {});
  if (autoBackup.lastAt && !autoBackup.status) autoBackup.status = `Letztes Backup: ${new Date(autoBackup.lastAt).toLocaleString('de-DE')}`;
  let autoBackupBusy = false;
  let autoBackupTimer = null;

  function backupPayload() {
    const settings = {};
    BACKUP_SETTINGS.forEach((key) => { settings[key] = state.settings[key]; });
    return {
      app: 'CleanMusic', kind: 'backup', format: 1,
      schema: window.CMMigrations ? window.CMMigrations.SCHEMA_VERSION : 1,
      version: (state.info && state.info.version) || '', exportedAt: new Date().toISOString(),
      collection: state.collection, credits: state.credits, history, settings, taste: state.taste,
      later: state.later,
      // Hörminuten (Rückblick) reisen mit – sonst wären sie nach einer
      // Neuinstallation oder beim Wechsel zwischen Geräten verloren.
      stats,
    };
  }

  function persistAutoBackup() {
    writeJSON(STORAGE.autoBackup, { enabled: Boolean(autoBackup.enabled), folder: String(autoBackup.folder || ''), lastAt: Number(autoBackup.lastAt) || 0 });
  }

  async function runAutoBackupIfDue(force = false) {
    if (autoBackupBusy || !autoBackup.enabled || !autoBackup.folder || (state.info && state.info.smoke)) return;
    if (!force && autoBackup.lastAt && Date.now() - autoBackup.lastAt < 7 * 24 * 60 * 60 * 1000) return;
    autoBackupBusy = true;
    try {
      const result = await bridge.backupAutoSave({ folder: autoBackup.folder, text: JSON.stringify(backupPayload(), null, 2) });
      if (result && result.ok) {
        autoBackup.lastAt = Date.now();
        autoBackup.status = `Letztes Backup: ${new Date(autoBackup.lastAt).toLocaleString('de-DE')}`;
        persistAutoBackup();
      } else autoBackup.status = result && result.error || 'Automatisches Backup fehlgeschlagen.';
    } catch (error) {
      autoBackup.status = error.message || 'Automatisches Backup fehlgeschlagen.';
    } finally {
      autoBackupBusy = false;
      if (state.view === 'settings') renderSettings();
    }
  }

  function startAutoBackupSchedule() {
    clearInterval(autoBackupTimer);
    autoBackupTimer = setInterval(() => runAutoBackupIfDue(), 6 * 60 * 60 * 1000);
    runAutoBackupIfDue();
  }

  async function exportBackup() {
    if (!bridge.backupSave) return;
    const data = backupPayload();
    const result = await bridge.backupSave(JSON.stringify(data, null, 2));
    if (result && result.ok) toast('Gesichert: ' + result.path);
    else if (result && result.error) toast('Sichern fehlgeschlagen: ' + result.error);
  }

  /* Listening minutes („Rückblick“) travel with the backup. Two devices add
   * up: seconds, plays, hours, titles and artists are summed per month, weeks
   * are summed per ISO week. Same shape as core/stats.js. */
  function mergeStats(incoming) {
    const source = incoming && typeof incoming === 'object' ? incoming : null;
    if (!source) return 0;
    const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
    let seconds = 0;

    Object.entries(source.months && typeof source.months === 'object' ? source.months : {}).forEach(([key, bucket]) => {
      if (!bucket || typeof bucket !== 'object' || !/^\d{4}-\d{2}$/.test(key)) return;
      const secs = num(bucket.secs);
      const plays = num(bucket.plays);
      if (!(secs > 0) && !(plays > 0)) return;

      const target =
        stats.months[key] ||
        (stats.months[key] = { secs: 0, plays: 0, hours: new Array(24).fill(0), tracks: {}, artists: {}, sources: {} });
      target.secs = num(target.secs) + secs;
      target.plays = num(target.plays) + plays;
      target.hours = Array.isArray(target.hours) ? target.hours : new Array(24).fill(0);
      (Array.isArray(bucket.hours) ? bucket.hours : []).forEach((value, index) => {
        if (index < 24) target.hours[index] = num(target.hours[index]) + num(value);
      });
      target.sources = target.sources && typeof target.sources === 'object' ? target.sources : {};
      Object.entries(bucket.sources && typeof bucket.sources === 'object' ? bucket.sources : {}).forEach(
        ([name, value]) => {
          target.sources[name] = num(target.sources[name]) + num(value);
        }
      );
      ['tracks', 'artists'].forEach((group) => {
        target[group] = target[group] && typeof target[group] === 'object' ? target[group] : {};
        Object.entries(bucket[group] && typeof bucket[group] === 'object' ? bucket[group] : {}).forEach(([id, row]) => {
          if (!row || typeof row !== 'object') return;
          const current = target[group][id] || (target[group][id] = { s: 0, p: 0 });
          current.s = num(current.s) + num(row.s);
          current.p = num(current.p) + num(row.p);
          if (!current.e && row.e) current.e = row.e;
        });
      });
      // Deckel wie in core/stats.js, damit die Datei nicht wächst.
      const ids = Object.keys(target.tracks);
      if (ids.length > 600) {
        ids
          .sort((a, b) => (target.tracks[a].s || 0) - (target.tracks[b].s || 0))
          .slice(0, ids.length - 600)
          .forEach((id) => delete target.tracks[id]);
      }
      seconds += secs;
    });

    Object.entries(source.weeks && typeof source.weeks === 'object' ? source.weeks : {}).forEach(([key, bucket]) => {
      if (!bucket || typeof bucket !== 'object' || !/^\d{4}-W\d{2}$/.test(key)) return;
      stats.weeks = stats.weeks && typeof stats.weeks === 'object' ? stats.weeks : {};
      const target = stats.weeks[key] || (stats.weeks[key] = { secs: 0, plays: 0, artists: {} });
      target.secs = num(target.secs) + num(bucket.secs);
      target.plays = num(target.plays) + num(bucket.plays);
      Object.entries(bucket.artists && typeof bucket.artists === 'object' ? bucket.artists : {}).forEach(
        ([name, value]) => {
          target.artists[name] = num(target.artists[name]) + num(value);
        }
      );
    });

    if (stats.weeks) {
      Object.keys(stats.weeks)
        .sort()
        .slice(0, -8)
        .forEach((old) => delete stats.weeks[old]);
    }
    return seconds;
  }

  function mergeBackup(data) {
    const counts = { favorites: 0, playlists: 0, credits: 0, history: 0, taste: 0, later: 0, folders: 0 };
    const collection = data.collection && typeof data.collection === 'object' ? data.collection : {};

    (Array.isArray(collection.folders) ? collection.folders : [])
      .filter((folder) => folder && typeof folder.id === 'string' && typeof folder.name === 'string')
      .forEach((folder) => {
        if (folderById(folder.id)) return;
        state.collection.folders.push({
          id: folder.id,
          name: folder.name.slice(0, 60),
          createdAt: Number(folder.createdAt) || Date.now(),
        });
        counts.folders += 1;
      });

    const favorites = Array.isArray(collection.favorites) ? collection.favorites.map(migrateEntry).filter(validEntry) : [];
    const known = new Set(state.collection.favorites.map((entry) => entry.id));
    favorites.forEach((entry) => {
      if (known.has(entry.id)) return;
      known.add(entry.id);
      state.collection.favorites.push(storable(entry));
      counts.favorites += 1;
    });

    (Array.isArray(collection.playlists) ? collection.playlists : [])
      .filter((playlist) => playlist && typeof playlist.id === 'string')
      .forEach((playlist) => {
        const items = (Array.isArray(playlist.items) ? playlist.items : []).map(migrateEntry).filter(validEntry);
        const smart =
          playlist.smart && typeof playlist.smart === 'object'
            ? normalizeSmartRules(playlist.smart)
            : null;
        const existing = playlistById(playlist.id);
        if (existing) {
          const ids = new Set(existing.items.map((entry) => entry.id));
          items.forEach((entry) => {
            if (!ids.has(entry.id)) existing.items.push(storable(entry));
          });
          // Rules win over old items, but nothing is rebuilt or deleted here.
          if (smart) existing.smart = smart;
          if (!existing.folderId && playlist.folderId && folderById(playlist.folderId)) {
            existing.folderId = playlist.folderId;
          }
          existing.updatedAt = Date.now();
        } else {
          const folderId = playlist.folderId && folderById(playlist.folderId) ? playlist.folderId : '';
          state.collection.playlists.push({
            id: playlist.id,
            name: String(playlist.name || 'Playlist').slice(0, 80),
            createdAt: Number(playlist.createdAt) || Date.now(),
            updatedAt: Date.now(),
            // Templates keep their key, otherwise the Vorlagen page would
            // create a duplicate playlist after a restore.
            preset: typeof playlist.preset === 'string' ? playlist.preset.slice(0, 80) : '',
            ...(folderId ? { folderId } : {}),
            ...(smart ? { smart } : {}),
            items: items.map(storable),
          });
          counts.playlists += 1;
        }
      });

    (Array.isArray(data.later) ? data.later : []).forEach((raw) => {
      if (!validEntry(raw)) return;
      const entry = migrateEntry(raw);
      if (state.later.some((item) => item.id === entry.id)) return;
      state.later.push(storable(entry));
      counts.later += 1;
    });
    state.later = state.later.slice(0, 200);
    writeJSON(STORAGE.later, state.later);

    (Array.isArray(data.credits) ? data.credits : []).forEach((credit) => {
      if (!credit || typeof credit.id !== 'string' || typeof credit.credit !== 'string') return;
      if (state.credits.some((item) => item.id === credit.id)) return;
      state.credits.push({
        id: credit.id,
        title: String(credit.title || ''),
        artist: String(credit.artist || ''),
        license: String(credit.license || ''),
        credit: credit.credit.slice(0, 2000),
      });
      counts.credits += 1;
    });

    (Array.isArray(data.history) ? data.history : []).forEach((row) => {
      if (!row || !validEntry(row.entry)) return;
      const entry = migrateEntry(row.entry);
      const mine = history.find((item) => item.entry.id === entry.id);
      if (mine) {
        mine.plays = Math.max(mine.plays, Number(row.plays) || 1);
        mine.last = Math.max(mine.last, Number(row.last) || 0);
      } else {
        history.push({
          entry: storable(entry),
          plays: Math.max(1, Number(row.plays) || 1),
          first: Number(row.first) || Date.now(),
          last: Number(row.last) || Date.now(),
        });
        counts.history += 1;
      }
    });
    history.sort((a, b) => b.last - a.last);
    history = history.slice(0, HISTORY_MAX);
    writeJSON(STORAGE.history, history);

    // Taste profile: newer values win, feedback is merged instead of replaced.
    const taste = data.taste && typeof data.taste === 'object' ? data.taste : null;
    if (taste) {
      let touched = 0;
      ['tracks', 'artists'].forEach((kind) => {
        const rows = taste[kind] && typeof taste[kind] === 'object' ? taste[kind] : {};
        Object.keys(rows).forEach((key) => {
          const row = rows[key];
          if (!row || (row.value !== 1 && row.value !== -1)) return;
          const mine = state.taste[kind][key];
          if (mine && (Number(mine.at) || 0) >= (Number(row.at) || 0)) return;
          const clean = { value: row.value, at: Number(row.at) || 0 };
          if (typeof row.n === 'string') clean.n = primaryArtist(row.n);
          if (typeof row.a === 'string') clean.a = row.a;
          if (typeof row.dz === 'string' || typeof row.dz === 'number') clean.dz = row.dz;
          state.taste[kind][key] = clean;
          touched += 1;
        });
      });
      const knownSkips = new Set(state.taste.skips.map((row) => `${row.t}|${row.a}|${row.at}`));
      (Array.isArray(taste.skips) ? taste.skips : []).forEach((row) => {
        if (!row || !Number(row.at) || (!row.a && !row.t)) return;
        const id = `${row.t || ''}|${row.a || ''}|${row.at}`;
        if (knownSkips.has(id)) return;
        state.taste.skips.push({
          a: typeof row.a === 'string' ? row.a : '',
          t: typeof row.t === 'string' ? row.t : '',
          n: typeof row.n === 'string' ? primaryArtist(row.n) : '',
          dz: typeof row.dz === 'string' || typeof row.dz === 'number' ? row.dz : null,
          at: Number(row.at) || 0,
        });
        knownSkips.add(id);
        touched += 1;
      });
      state.taste.skips = state.taste.skips.slice(-300);
      if (touched) {
        state.taste.revision = (Number(state.taste.revision) || 0) + 1;
        writeJSON(STORAGE.taste, state.taste);
        counts.taste = touched;
      }
    }

    const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
    BACKUP_SETTINGS.forEach((key) => {
      if (key in settings && typeof settings[key] === typeof state.settings[key]) state.settings[key] = settings[key];
    });
    saveSettings();
    persistCredits();
    onCollectionChanged({ favorites: true });
    if (state.view === 'later') renderLater();
    applyTheme();
    applyVolume();
    // Visualizer choices are part of the backup, so apply them right away
    // instead of waiting for the next restart.
    syncVisualizerEngine();
    applyVisualizerVisibility();
    if (window.CMVisualizer && window.CMVisualizer.setStyle) {
      window.CMVisualizer.setStyle($('#fs-viz'), state.settings.vizStyle);
      window.CMVisualizer.wake();
    }
    renderCredits();
    buildHome();
    renderSettings();

    // Hörminuten zuletzt: sie hängen an keinem Eintrag und werden summiert.
    const added = mergeStats(data.stats);
    if (added > 0) {
      writeJSON(STORAGE.stats, stats);
      counts.statsSecs = added;
    }

    return counts;
  }

  async function importBackup(preset) {
    let data = preset;
    if (!data) {
      if (!bridge.backupOpen) return null;
      const result = await bridge.backupOpen();
      if (!result || result.canceled) return null;
      if (result.error) {
        toast(result.error);
        return null;
      }
      data = result.data;
    }
    if (!data || data.app !== 'CleanMusic' || data.kind !== 'backup') {
      toast('Das ist kein CleanMusic-Backup.');
      return null;
    }
    const schemaCheck = window.CMMigrations ? window.CMMigrations.checkBackup(data) : { ok: true };
    if (!schemaCheck.ok) {
      toast(schemaCheck.reason);
      return null;
    }
    const counts = mergeBackup(data);
    toast(
      t('backup.restored', {
        favorites: counts.favorites,
        playlists: counts.playlists,
        credits: counts.credits,
        history: counts.history,
        taste: counts.taste ? t('backup.taste', { count: counts.taste }) : '',
        later: counts.later ? t('backup.later', { count: counts.later }) : '',
        folders: counts.folders ? t('backup.folders', { count: counts.folders }) : '',
      })
    );
    return counts;
  }

  /* ---------------------------------------------------------------- *
   * Player state for plugins (API v2)
   *
   * The main process forwards it to plugins as 'nowplaying' / 'state' /
   * 'volume' events; plugins can steer the player through commands.
   * ---------------------------------------------------------------- */

  let playerStateTimer = null;
  let playerStateAt = 0;

  function playerSnapshot() {
    const item = currentItem();
    const hasSource = Boolean(audio.getAttribute('src'));
    return {
      track: item
        ? {
            id: item.id,
            title: item.title || '',
            artist: item.artist || '',
            album: item.album || '',
            source: item.sourceLabel || '',
            kind: item.kind || '',
            artwork: item.artwork || '',
            link: item.link || '',
            license: item.license || '',
            colors: state.coverColors || [],
          }
        : null,
      playing: hasSource && !audio.paused,
      position: audio.currentTime || 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : (item && item.duration) || 0,
      live: Boolean(item && item.kind === 'radio'),
      volume: volumeLevel(),
      muted: vol.muted,
      lyric: currentLyric(),
      upNext: upNextSnapshot(),
    };
  }

  function pushPlayerState(immediate = false) {
    updateStreamBadge();
    updateBackgroundCover();
    ensureLyrics();
    syncCutPanel();
    if (!bridge.playerState) return;
    clearTimeout(playerStateTimer);
    playerStateTimer = setTimeout(() => {
      playerStateAt = Date.now();
      try {
        bridge.playerState(playerSnapshot());
      } catch {
        /* ignore */
      }
    }, immediate ? 0 : 120);
  }

  /* ---------------------------------------------------------------- *
   * Visualizer spectrum for plugins (API v2)
   *
   * Only runs while a plugin asks for it (e.g. the OBS visualizer).
   * The analyser already exists in visualizer.js; this just samples the
   * 32 log-spaced bands about 25 times per second and hands them over.
   * ---------------------------------------------------------------- */

  let visualizerWatchOn = false;
  let visualizerWatchTimer = null;
  let visualizerLastPlaying = null;

  function visualizerSnapshot() {
    const viz = window.CMVisualizer;
    if (!viz || typeof viz.spectrum !== 'function') return { spectrum: [], level: 0 };
    const spectrum = viz.spectrum(32).map((value) =>
      Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 255)
    );
    const level = viz.level ? Math.max(0, Math.min(1, Number(viz.level()) || 0)) : 0;
    return { spectrum, level: Number(level.toFixed(3)) };
  }

  function pushVisualizerState(force = false) {
    if (!bridge.visualizerState) return;
    const playing = !audio.paused;
    // While paused one frame is enough; the overlay fades out by itself.
    if (!force && !playing && visualizerLastPlaying === false) return;
    visualizerLastPlaying = playing;
    try {
      // Send explicit zeros on pause so the bars fall even if the analyser
      // still holds its last frame.
      bridge.visualizerState(
        playing ? visualizerSnapshot() : { spectrum: new Array(32).fill(0), level: 0 }
      );
    } catch {
      /* ignore */
    }
  }

  function setVisualizerWatch(on) {
    const next = Boolean(on);
    if (next === visualizerWatchOn) return;
    visualizerWatchOn = next;
    const viz = window.CMVisualizer;
    if (viz && typeof viz.setWatching === 'function') viz.setWatching(next);
    clearInterval(visualizerWatchTimer);
    visualizerWatchTimer = null;
    if (!next) return;
    visualizerWatchTimer = setInterval(() => pushVisualizerState(), 40);
    pushVisualizerState(true);
  }

  /* ---------------------------------------------------------------- *
   * Song requests (plugins, e.g. Streamer.bot !sr)
   *
   * A plugin hands over a search text and a name; CleanMusic picks the
   * first fitting hit (full title from the active source plugin, else a
   * 30-second preview) and queues it like "Zur Warteschlange hinzufügen",
   * marked "Wunsch von …". Limits per viewer live in the plugin.
   * ---------------------------------------------------------------- */

  const REQUEST_SOURCES = ['auto', 'full', 'preview'];

  function requestName(value) {
    return String(value || '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/^@+/, '')
      .trim()
      .slice(0, 40);
  }

  function pendingRequests() {
    const { items, index } = state.queue;
    const list = [];
    items.forEach((entry, position) => {
      if (position <= index || !entry.requestedBy) return;
      list.push({
        by: entry.requestedBy,
        title: entry.title || '',
        artist: entry.artist || '',
        source: entry.sourceLabel || '',
        preview: entry.kind === 'preview',
        position: position - index,
      });
    });
    return list;
  }

  const REQUEST_UNWANTED = ['karaoke', 'instrumental', 'cover', 'tribute', 'nightcore', 'sped', 'slowed', '8d'];

  function requestWords(value) {
    return normKey(value).split(' ').filter((word) => word.length > 1);
  }

  // Score = how many words of the wish appear in artist + title; versions the
  // viewer did not ask for (karaoke, cover, …) count against a hit.
  function bestRequestHit(hits, query) {
    const wanted = requestWords(query);
    let best = null;
    let bestScore = -Infinity;
    hits.forEach((entry, order) => {
      const words = new Set([...requestWords(entry.artist), ...requestWords(entry.title)]);
      let score = wanted.filter((word) => words.has(word)).length * 10;
      REQUEST_UNWANTED.forEach((word) => {
        if (words.has(word) && !wanted.includes(word)) score -= 15;
      });
      score -= order * 0.1; // keep the source's order on ties
      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    });
    return best;
  }

  function fitsLength(entry, maxSeconds) {
    if (!maxSeconds || entry.kind !== 'plugin') return true;
    return !entry.duration || entry.duration <= maxSeconds;
  }

  async function findRequestTrack(query, source, maxSeconds) {
    const plugin = searchPlugin();
    if (source !== 'preview' && plugin) {
      try {
        const result = await bridge.pluginSearch(plugin.id, query);
        const hits = (Array.isArray(result.results) ? result.results : []).map((item) => pluginEntry(plugin, item));
        const hit = bestRequestHit(hits.filter((entry) => fitsLength(entry, maxSeconds)), query);
        if (hit) return hit;
        if (hits.length && source === 'full') return { tooLong: true };
      } catch {
        /* fall back to previews */
      }
    }
    if (source === 'full') return null;
    const result = await bridge.searchCatalog(query);
    const tracks = (Array.isArray(result.tracks) ? result.tracks : []).slice(0, 25).map(previewEntry);
    return bestRequestHit(tracks, query);
  }

  // AI music: only what is labelled (title, artist, album, plugin hint).
  // Bare "AI"/"KI" counts only in brackets – names like "Ai Otsuka" stay clean.
  const AI_STRONG =
    /(ai[- ]generated|generated (?:by|with) ai|\bai[- ](?:cover|music|song|remix|version|voice|vocals)\b|\bki[- ](?:generiert|cover|song|musik|version)\b|mit ki (?:erstellt|generiert)|\bsuno\b|\budio\b|#ai\b|\baimusic\b|artificial intelligence|künstliche intelligenz)/i;
  const AI_TAGGED = /[([]\s*(?:ai|ki|a\.i\.)\s*[)\]]/i;

  function aiWordList(value) {
    return (Array.isArray(value) ? value : String(value || '').split(','))
      .map((word) => String(word).trim().toLowerCase())
      .filter((word) => word.length > 1)
      .slice(0, 50);
  }

  function aiSuspect(entry, extra = []) {
    if (!entry) return false;
    if (entry.aiHint) return true;
    const parts = [entry.title, entry.album, entry.artist].map((part) => String(part || ''));
    if (parts.some((part) => AI_STRONG.test(part) || AI_TAGGED.test(part))) return true;
    if (!extra.length) return false;
    const text = parts.join(' ').toLowerCase();
    return extra.some((word) => text.includes(word));
  }

  function aiBadge(entry) {
    if (state.settings.markAi === false || !aiSuspect(entry)) return '';
    return `<span class="lic-badge ai-badge" title="${esc(t('row.aiTitle'))}">${t('row.aiBadge')}</span>`;
  }

  const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];

  function requestLinkKind(query) {
    if (/^spotify:track:[A-Za-z0-9]{6,64}$/i.test(query)) return 'link';
    if (!/^https?:\/\/\S+$/i.test(query)) return null;
    try {
      if (YOUTUBE_HOSTS.includes(new URL(query).hostname.toLowerCase())) return 'youtube';
    } catch {
      return 'link';
    }
    return 'link';
  }

  async function findRequestByLink(query, kind) {
    if (kind === 'youtube') {
      const plugin = readyPlugins('lookup')[0];
      if (!plugin || !bridge.pluginLookup) return { reason: 'no-lookup' };
      const result = await bridge.pluginLookup(plugin.id, query);
      if (!result || !result.item) return { reason: 'not-found' };
      return { entry: pluginEntry(plugin, result.item) };
    }
    if (!bridge.requestLink) return { reason: 'unsupported-link' };
    const result = await bridge.requestLink(query);
    if (!result || !result.track) return { reason: (result && result.reason) || 'not-found' };
    return { entry: previewEntry(result.track) };
  }

  async function songRequest(value) {
    const query = String((value && value.query) || '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 200);
    const by = requestName(value && value.by) || 'Chat';
    const source = REQUEST_SOURCES.includes(value && value.source) ? value.source : 'auto';
    const maxSeconds = Math.max(0, Math.round(Number(value && value.maxSeconds) || 0));
    const position = value && value.position === 'end' ? 'end' : 'next';
    const playlistName = String((value && value.playlist) || '').trim().slice(0, 80);
    const blockAi = Boolean(value && value.blockAi);
    const extraAi = aiWordList(value && value.aiWords);
    if (!query) return { ok: false, reason: 'empty' };

    const linkKind = requestLinkKind(query);
    if (blockAi && !linkKind && aiSuspect({ title: query }, extraAi)) return { ok: false, reason: 'ai' };

    let found;
    if (linkKind) {
      const result = await findRequestByLink(query, linkKind);
      if (!result.entry) return { ok: false, reason: result.reason, link: true };
      found = result.entry;
      if (maxSeconds && found.kind === 'plugin' && found.duration > maxSeconds) return { ok: false, reason: 'too-long' };
    } else {
      if (!streamSafeOn() && source === 'full' && !searchPlugin()) return { ok: false, reason: 'no-source' };
      found = streamSafeOn() ? await findSafeRequestTrack(query) : await findRequestTrack(query, source, maxSeconds);
      if (!found) return { ok: false, reason: 'not-found' };
      if (found.tooLong) return { ok: false, reason: 'too-long' };
    }
    const track = { title: found.title, artist: found.artist, source: found.sourceLabel || '', preview: found.kind === 'preview' };
    if (blockAi && aiSuspect(found, extraAi)) return { ok: false, reason: 'ai', track };
    if (streamSafeOn() && !streamSafe(found)) return { ok: false, reason: 'not-safe', track };

    const key = matchKey(found);
    const { items, index } = state.queue;
    const current = items[index];
    if ((current && matchKey(current) === key) || items.slice(index + 1).some((entry) => matchKey(entry) === key)) {
      return { ok: false, reason: 'duplicate', track };
    }

    enqueue([found], position, { requestedBy: by, requestedAt: Date.now() });

    let savedTo = '';
    if (playlistName) {
      const playlist =
        state.collection.playlists.find((item) => item.name.toLowerCase() === playlistName.toLowerCase()) ||
        createPlaylist(playlistName);
      addToPlaylist(playlist.id, [found], { quiet: true });
      savedTo = playlist.name;
    }

    const queue = state.queue;
    let placed = 0;
    for (let at = queue.index + 1; at < queue.items.length; at += 1) {
      const entry = queue.items[at];
      if (entry.requestedBy === by && matchKey(entry) === key) {
        placed = at - queue.index;
        break;
      }
    }
    return { ok: true, track, position: placed, playingNow: !placed, link: Boolean(linkKind), savedTo };
  }

  function removeSongRequest(value) {
    const by = requestName(value && value.by).toLowerCase();
    if (!by) return { ok: false, reason: 'empty' };
    const { items, index } = state.queue;
    let newest = -1;
    for (let position = index + 1; position < items.length; position += 1) {
      const entry = items[position];
      if (!entry.requestedBy || entry.requestedBy.toLowerCase() !== by) continue;
      if (newest < 0 || (entry.requestedAt || 0) >= (items[newest].requestedAt || 0)) newest = position;
    }
    if (newest < 0) return { ok: false, reason: 'none' };
    const entry = items[newest];
    removeFromQueue(newest);
    return { ok: true, track: { title: entry.title, artist: entry.artist } };
  }

  async function answerPlayerCall(callId, task) {
    let result;
    try {
      result = await task();
    } catch (error) {
      result = { ok: false, reason: 'error', error: String((error && error.message) || error) };
    }
    if (callId && bridge.playerCommandResult) bridge.playerCommandResult(callId, result);
  }

  // Plugin-API v3, library:read – a read-only, sanitised snapshot for plugins.
  function libraryReadSnapshot(kind) {
    const mapEntry = (entry) => {
      const e = entry || {};
      return {
        id: String(e.id || '').slice(0, 200),
        title: String(e.title || '').slice(0, 200),
        artist: String(e.artist || '').slice(0, 200),
        album: String(e.album || '').slice(0, 200),
        kind: String(e.kind || '').slice(0, 20),
        source: String(e.sourceLabel || e.source || '').slice(0, 80),
        license: String(e.license || '').slice(0, 80),
        duration: Math.max(0, Number(e.duration) || 0),
        artwork: /^https:\/\//i.test(e.artwork || '') ? e.artwork : '',
      };
    };
    switch (kind) {
      case 'favorites':
        return { ok: true, items: state.collection.favorites.slice(0, 200).map(mapEntry) };
      case 'playlists':
        return {
          ok: true,
          items: state.collection.playlists.slice(0, 100).map((playlist) => ({
            name: String(playlist.name || '').slice(0, 80),
            count: playlist.items.length,
            smart: Boolean(playlist.smart),
          })),
        };
      case 'history':
        return { ok: true, items: history.slice(0, 200).map((row) => mapEntry(row.entry)) };
      case 'queue':
        return { ok: true, items: state.queue.items.slice(0, 200).map(mapEntry) };
      case 'local':
        return { ok: true, items: (state.library.entries || []).slice(0, 500).map(mapEntry) };
      case 'current':
        return { ok: true, item: currentItem() ? mapEntry(currentItem()) : null };
      default:
        return { ok: false, reason: 'unknown' };
    }
  }

  function onPlayerCommand(message) {
    const { command, value, callId } = message || {};
    switch (command) {
      case 'request':
        answerPlayerCall(callId, () => songRequest(value));
        break;
      case 'requests':
        answerPlayerCall(callId, () => pendingRequests());
        break;
      case 'removeRequest':
        answerPlayerCall(callId, () => removeSongRequest(value));
        break;
      case 'libraryRead':
        answerPlayerCall(callId, () => libraryReadSnapshot(value && value.kind));
        break;
      case 'remoteQueue':
        answerPlayerCall(callId, () => {
          const track = value && value.track;
          if (!track || !['apple', 'deezer'].includes(track.source) || !/^https:\/\//i.test(track.preview || '')) {
            return { ok: false, reason: 'invalid' };
          }
          enqueue(previewEntry(track), value.mode === 'next' ? 'next' : 'end');
          return { ok: true };
        });
        break;
      case 'remoteRadio':
        answerPlayerCall(callId, () => {
          const station = value && value.station;
          if (!station || typeof station.id !== 'string' || !/^https?:\/\//i.test(station.url || '')) {
            return { ok: false, reason: 'invalid' };
          }
          playRemoteEntry(radioEntry(station));
          return { ok: true };
        });
        break;
      case 'remoteFavorites':
        answerPlayerCall(callId, () => {
          if (value && value.list) {
            return {
              ok: true,
              favorites: state.collection.favorites.slice(0, 60).map((entry) => ({
                id: entry.id,
                title: String(entry.title || '').slice(0, 200),
                artist: String(entry.artist || '').slice(0, 200),
                cover: /^https:\/\//i.test(entry.artwork || '') ? entry.artwork : '',
                kind: entry.kind,
              })),
            };
          }
          const id = String((value && value.id) || '');
          const entry = state.collection.favorites.find((item) => item.id === id);
          if (!entry) return { ok: false, reason: 'not-found' };
          playRemoteEntry(entry);
          return { ok: true };
        });
        break;
      case 'play':
        answerPlayerCall(callId, () => {
          if (audio.paused) $('#btn-play').click();
          return { ok: true };
        });
        break;
      case 'pause':
        answerPlayerCall(callId, () => {
          if (!audio.paused) $('#btn-play').click();
          return { ok: true };
        });
        break;
      case 'toggle':
        answerPlayerCall(callId, () => {
          $('#btn-play').click();
          return { ok: true };
        });
        break;
      case 'next':
        answerPlayerCall(callId, () => {
          stepQueue(1);
          return { ok: true };
        });
        break;
      case 'previous':
        answerPlayerCall(callId, () => {
          $('#btn-prev').click();
          return { ok: true };
        });
        break;
      case 'volume':
        answerPlayerCall(callId, () => {
          const level = Number(value);
          if (!Number.isFinite(level) || level < 0 || level > 1.5) return { ok: false, reason: 'invalid' };
          setVolume(level);
          return { ok: true };
        });
        break;
      case 'seek':
        answerPlayerCall(callId, () => {
          const position = Number(value);
          if (!Number.isFinite(position) || position < 0 || position > audio.duration || !Number.isFinite(audio.duration)) {
            return { ok: false, reason: 'invalid' };
          }
          audio.currentTime = position;
          pushPlayerState(true);
          return { ok: true };
        });
        break;
      case 'like':
        answerPlayerCall(callId, () => {
          const item = currentItem();
          if (!item) return { ok: false, reason: 'no-track' };
          toggleFavorite(item);
          return { ok: true };
        });
        break;
      case 'mute':
        setMuted(Boolean(value));
        break;
      default:
    }
  }

  async function loadDiscord() {
    try {
      state.discord = await bridge.discordGet();
    } catch {
      /* keep defaults */
    }
    renderSettings();
  }

  async function saveDiscord(patch) {
    try {
      state.discord = await bridge.discordSet(patch);
    } catch (error) {
      toast(error.message);
    }
    renderSettings();
    pushPresence(true);
  }

  function discordStatusHtml() {
    const { config, status } = state.discord;
    if (!config.enabled) return `<span class="status-chip"><i></i>${t('dc.statusOff')}</span>`;
    if (status && status.connected) {
      return `<span class="status-chip ok"><i></i>${
        status.user ? esc(t('dc.statusConnectedAs', { user: status.user })) : t('dc.statusConnected')
      }</span>`;
    }
    if (status && status.error) {
      return `<span class="status-chip warn"><i></i>${esc(status.error)}</span>`;
    }
    return `<span class="status-chip"><i></i>${t('dc.statusConnecting')}</span>`;
  }

  function renderDiscordStatus() {
    const host = $('#discord-status');
    if (host) host.innerHTML = discordStatusHtml();
  }

  function visualizerPanel() {
    const styles = [
      ['radial', t('settings.look.vizRadial')],
      ['bars', t('settings.look.vizBars')],
      ['wave', t('settings.look.vizWave')],
      ['mirror', t('settings.look.vizMirror')],
      ['particles', t('settings.look.vizParticles')],
    ];
    return `
      <div class="panel" id="viz-panel">
        <h3>${t('settings.look.vizTitle')} <span class="tag">${t('common.optional')}</span></h3>
        <label class="toggle-row">
          <span>
            <strong>${t('settings.look.vizShow')}</strong>
            <small>${t('settings.look.vizShowHelp')}</small>
          </span>
          <input type="checkbox" id="opt-viz" ${state.settings.visualizer ? 'checked' : ''} />
        </label>
        <label class="toggle-row ${state.settings.visualizer ? '' : 'disabled'}" style="margin-top:6px">
          <span>
            <strong>${t('settings.look.vizFullscreen')}</strong>
            <small>${t('settings.look.vizFullscreenHelp')}</small>
          </span>
          <input type="checkbox" id="opt-fs-viz" ${fsVisualizerOn() ? 'checked' : ''} ${
            state.settings.visualizer ? '' : 'disabled'
          } />
        </label>
        <div class="row viz-styles">
          ${styles
            .map(
              ([value, label]) =>
                `<button class="radio-tag ${state.settings.vizStyle === value ? 'active' : ''}${lockedClass('vizStyle', value)}" data-viz-style="${value}" ${
                  state.settings.visualizer ? '' : 'disabled'
                }>${label}</button>`
            )
            .join('')}
        </div>
        <label class="toggle-row ${state.settings.visualizer ? '' : 'disabled'}" style="margin-top:12px">
          <span>
            <strong>${t('settings.look.vizMini')}</strong>
            <small>${t('settings.look.vizMiniHelp')}</small>
          </span>
          <input type="checkbox" id="opt-mini-viz" ${state.settings.miniViz ? 'checked' : ''} ${
            state.settings.visualizer ? '' : 'disabled'
          } />
        </label>
      </div>`;
  }

  function performancePanel() {
    const profile = performanceProfile();
    return `
      <div class="panel" id="performance-panel">
        <h3>${t('settings.look.performance')}</h3>
        <p>${t('settings.look.performanceText')}</p>
        <label class="performance-row">
          <span><strong>${t('settings.look.performanceLevel')}</strong><small id="performance-hint">${esc(
            performanceText(profile, 'hint')
          )}</small></span>
          <select id="opt-performance" class="select-input">
            ${Object.values(PERFORMANCE_PROFILES)
              .map(
                (item) =>
                  `<option value="${item.id}" ${profile.id === item.id ? 'selected' : ''}>${esc(
                    performanceText(item, 'label')
                  )}</option>`
              )
              .join('')}
          </select>
        </label>
        <p class="muted small performance-note">${t('settings.look.performanceNote')}</p>
      </div>`;
  }

  function discordPanel() {
    const { config } = state.discord;
    return `
      <div class="panel" id="discord-panel">
        <h3>${t('dc.title')} <span class="tag">${t('common.optional')}</span></h3>
        <p>
          ${t('dc.text')}
        </p>
        <label class="toggle-row" style="margin-top:12px">
          <span>
            <strong>${t('dc.enableTitle')}</strong>
            <small>${t('dc.enableText')}</small>
          </span>
          <input type="checkbox" id="opt-discord" ${config.enabled ? 'checked' : ''} />
        </label>
        <div class="discord-id-row">
          <label for="discord-client-id">${t('dc.appId')}</label>
          <input id="discord-client-id" inputmode="numeric" autocomplete="off" spellcheck="false"
            placeholder="${esc(t('dc.appIdPlaceholder'))}" value="${esc(config.clientId)}" />
          <button class="btn ghost small" data-discord-action="save">${t('dc.save')}</button>
        </div>
        <div class="plugin-status" id="discord-status">${discordStatusHtml()}</div>
        <label class="toggle-row" style="margin-top:12px">
          <span>
            <strong>${t('dc.artTitle')}</strong>
            <small>${t('dc.artText')}</small>
          </span>
          <input type="checkbox" id="opt-discord-art" ${config.showArtwork ? 'checked' : ''} />
        </label>
        <label class="toggle-row" style="margin-top:8px">
          <span>
            <strong>${t('dc.shareTitle')}</strong>
            <small>${t('dc.shareText')}</small>
          </span>
          <input type="checkbox" id="opt-discord-share" ${config.shareButton !== false ? 'checked' : ''} />
        </label>
        <details class="discord-help">
          <summary>${t('dc.helpSummary')}</summary>
          <ol>
            <li>${t('dc.help1')}</li>
            <li>${t('dc.help2')}</li>
            <li>${t('dc.help3')}</li>
            <li>${t('dc.help4')}</li>
          </ol>
        </details>
      </div>`;
  }

  /* ---------------------------------------------------------------- *
   * Plugins
   * ---------------------------------------------------------------- */

  function applyPluginList(result) {
    if (!result) return;
    state.plugins.list = Array.isArray(result.plugins) ? result.plugins : [];
    state.plugins.dirs = Array.isArray(result.dirs) ? result.dirs : [];
    state.plugins.loaded = true;
  }

  async function refreshPlugins(refresh = false) {
    state.plugins.loading = true;
    renderSettings();

    try {
      applyPluginList(await bridge.pluginsList(refresh));
    } catch {
      /* keep the last known list */
    }

    state.plugins.loading = false;
    onPluginsChanged();
  }

  async function handlePluginImport(result) {
    if (!result || result.canceled) return;
    if (result.error) {
      toast(result.error);
      return;
    }
    if (result.ok) {
      await refreshPlugins(true);
      toast(t('plg.added', { name: result.name }));
    }
  }

  function onPluginsChanged() {
    renderSettings();
    buildHome();
    renderSearchShell();
    renderSearchResults();
    renderFavorites();
    if (state.currentPlaylist) renderPlaylist();
    if (searchPlugin() && state.query && state.pluginSearch.query !== state.query) {
      fetchPluginSearch(state.query);
    }
    scheduleRecsRefresh(400);
  }

  async function setPluginEnabled(id, enabled, options = {}) {
    const plugin = pluginById(id);
    if (!plugin) return;

    if (enabled && !options.skipConfirm) {
      if (plugin.manifestError) {
        toast(t('plg.badManifest', { name: plugin.name, error: plugin.manifestError }));
        renderSettings();
        return;
      }
      const ok = await askConfirm({
        title: t('plg.activateTitle', { name: plugin.name }),
        text: t('plg.activateText', { file: plugin.file, permissions: pluginPermissionText(plugin) }),
        confirm: t('plg.activate'),
      });
      if (!ok) {
        renderSettings();
        return;
      }
    }

    state.plugins.loading = true;
    renderSettings();
    try {
      applyPluginList(await bridge.pluginSetEnabled(id, enabled));
    } catch (error) {
      toast(error.message);
    }
    state.plugins.loading = false;
    onPluginsChanged();

    const now = pluginById(id);
    if (!enabled) {
      toast(t('plg.off', { name: plugin.name }));
    } else if (now && now.error) {
      toast(t('plg.error', { error: now.error }));
    } else if (isPluginReady(now)) {
      toast(t('plg.active', { name: now.name }));
    } else if (now) {
      toast(t('plg.loaded', { name: now.name, status: now.status ? now.status.text : t('plg.notReady') }));
    }
  }

  async function runPluginAction(id, actionId) {
    state.plugins.loading = true;
    renderSettings();

    let result = null;
    try {
      result = await bridge.pluginAction(id, actionId);
      applyPluginList(result);
    } catch (error) {
      result = { error: error.message };
    }

    state.plugins.loading = false;
    onPluginsChanged();
    if (result && result.error) toast(result.error);
    else if (result && result.message) toast(result.message);
  }

  /* ---------------------------------------------------------------- *
   * Settings
   * ---------------------------------------------------------------- */

  // Plugin-API v3, ui:panel – small read-only panels a plugin registers.
  function pluginPanelsHtml(plugin, slot) {
    const panels = ((plugin && plugin.panels) || []).filter((panel) => panel && panel.slot === slot && panel.html);
    if (!panels.length) return '';
    return panels
      .map((panel) => `<div class="plugin-panel"><div class="plugin-panel-title">${esc(panel.title)}</div>${panel.html}</div>`)
      .join('');
  }

  function renderHomePanels() {
    const page = $('#view-home .home-page');
    if (!page) return;
    const panels = [];
    (state.plugins.list || []).forEach((plugin) => {
      if (!plugin || !plugin.enabled || !plugin.loaded) return;
      (plugin.panels || [])
        .filter((panel) => panel && panel.slot === 'home' && panel.html)
        .forEach((panel) => panels.push({ title: panel.title, html: panel.html, plugin: plugin.name }));
    });
    let host = page.querySelector('.home-plugin-panels');
    if (!panels.length) {
      if (host) host.remove();
      return;
    }
    if (!host) {
      host = document.createElement('section');
      host.className = 'home-section home-plugin-panels';
      page.append(host);
    }
    host.innerHTML = panels
      .map(
        (panel) =>
          `<div class="panel plugin-panel"><div class="plugin-panel-title">${esc(panel.title)} <span class="tag">${esc(
            panel.plugin
          )}</span></div>${panel.html}</div>`
      )
      .join('');
  }

  function pluginSettingsForm(plugin) {
    const settings = plugin.settings;
    if (!plugin.enabled || !plugin.loaded || !settings || !Array.isArray(settings.fields) || !settings.fields.length) {
      return '';
    }
    const values = settings.values || {};
    const rows = settings.fields
      .map((field) => {
        const id = `ps-${plugin.id}-${field.id}`;
        const data = `data-plugin-setting="${esc(plugin.id)}" data-field="${esc(field.id)}" data-type="${esc(field.type)}"`;
        const value = values[field.id];
        const help = field.help ? `<small>${esc(field.help)}</small>` : '';
        if (field.type === 'toggle') {
          return `
            <label class="toggle-row ps-row">
              <span><strong>${esc(field.label)}</strong>${help}</span>
              <input type="checkbox" id="${id}" ${data} ${value ? 'checked' : ''} />
            </label>`;
        }
        let control;
        if (field.type === 'select') {
          control = `<select id="${id}" ${data}>${field.options
            .map(
              (option) =>
                `<option value="${esc(option.value)}" ${option.value === value ? 'selected' : ''}>${esc(option.label)}</option>`
            )
            .join('')}</select>`;
        } else if (field.type === 'number') {
          control = `<input type="number" id="${id}" ${data} value="${esc(value)}"${
            field.min != null ? ` min="${field.min}"` : ''
          }${field.max != null ? ` max="${field.max}"` : ''} />`;
        } else if (field.type === 'folder') {
          control = `<span class="ps-folder">
              <input type="text" id="${id}" ${data} value="${esc(value)}" placeholder="${esc(field.placeholder)}" spellcheck="false" />
              <button class="btn ghost small" data-plugin-folder="${esc(plugin.id)}" data-field="${esc(field.id)}">${t('plg.folder')}</button>
            </span>`;
        } else if (field.type === 'password') {
          control = `<input type="password" id="${id}" ${data} value="${esc(value)}" placeholder="${esc(field.placeholder)}" spellcheck="false" autocomplete="new-password" />`;
        } else {
          control = `<input type="text" id="${id}" ${data} value="${esc(value)}" placeholder="${esc(field.placeholder)}" spellcheck="false" />`;
        }
        return `
          <div class="ps-row">
            <label for="${id}"><strong>${esc(field.label)}</strong>${help}</label>
            ${control}
          </div>`;
      })
      .join('');
    return `<div class="plugin-settings"><div class="ps-title">${t('plg.settings')}</div>${rows}<div class="ps-actions"><button class="btn primary small" data-plugin-save="${esc(plugin.id)}">${t('plg.save')}</button></div></div>`;
  }

  async function savePluginSetting(id, field, value) {
    try {
      const result = await bridge.pluginSettingsSet(id, { [field]: value });
      if (result && result.error) toast(t('plg.settingError', { error: result.error }));
      // No full re-render here – it would throw away what is being typed in the next field.
      if (result && Array.isArray(result.plugins)) state.plugins.list = result.plugins.length ? result.plugins : state.plugins.list;
    } catch (error) {
      toast(t('plg.settingError', { error: error.message }));
    }
  }

  // „Speichern“: all fields of one plugin in one go (nothing typed gets lost).
  async function savePluginForm(id) {
    const patch = {};
    document.querySelectorAll('#view-settings [data-plugin-setting]').forEach((input) => {
      if (input.dataset.pluginSetting !== id) return;
      const type = input.dataset.type;
      patch[input.dataset.field] = type === 'toggle' ? input.checked : type === 'number' ? Number(input.value) : input.value;
    });
    try {
      const result = await bridge.pluginSettingsSet(id, patch);
      if (result && result.error) toast(t('plg.settingError', { error: result.error }));
      else toast(t('plg.saved'));
      applyPluginList(result);
    } catch (error) {
      toast(t('plg.settingError', { error: error.message }));
    }
    renderSettings();
  }

  // Plugin-API v3: the manifest says what a plugin may do (lib/plugin-manifest.js).
  function pluginPermissionText(plugin) {
    if (!Array.isArray(plugin.permissions)) {
      return t('plg.permLegacy', { version: plugin.api || 2 });
    }
    if (!plugin.permissions.length) return t('plg.permNone');
    const risk = { high: '⚠ ', medium: '• ', low: '· ' };
    return (
      t('plg.permIntro') +
      '\n' +
      plugin.permissions.map((item) => `${risk[item.risk] || '• '}${item.label} – ${item.detail}`).join('\n')
    );
  }

  function pluginPermissionChips(plugin) {
    if (plugin.manifestError) {
      return `<div class="plugin-perms"><span class="plugin-perm high">${esc(
        t('plg.manifestBad', { error: plugin.manifestError })
      )}</span></div>`;
    }
    if (!Array.isArray(plugin.permissions)) {
      return `<div class="plugin-perms"><span class="plugin-perm legacy" title="${esc(
        t('plg.legacyChipTitle')
      )}">${esc(t('plg.legacyChip', { version: plugin.api || 2 }))}</span></div>`;
    }
    return `<div class="plugin-perms">${plugin.permissions
      .map((item) => `<span class="plugin-perm ${esc(item.risk)}" title="${esc(item.detail)}">${esc(item.label)}</span>`)
      .join('') || `<span class="plugin-perm low">${t('plg.noPermsChip')}</span>`}</div>`;
  }

  // Plugin overview: every card shows state, name and status at a glance.
  // File, permissions and settings sit behind one click. Query and filter are
  // view-only and survive re-renders (open state lives in a Map).
  const pluginUi = { query: '', filter: 'all', open: new Map() };

  function pluginProblem(plugin) {
    return Boolean(plugin && (plugin.error || plugin.manifestError));
  }

  function pluginCounts(list) {
    return (list || []).reduce(
      (counts, plugin) => {
        counts.all += 1;
        if (plugin.enabled) counts.on += 1;
        else counts.off += 1;
        if (pluginProblem(plugin)) counts.problem += 1;
        return counts;
      },
      { all: 0, on: 0, off: 0, problem: 0 }
    );
  }

  function pluginSearchText(plugin) {
    const permissions = Array.isArray(plugin.permissions) ? plugin.permissions.map((item) => `${item.label} ${item.detail}`) : [];
    return normKey(
      [plugin.name, plugin.description, plugin.file, plugin.id, plugin.source && plugin.source.label, ...permissions]
        .filter(Boolean)
        .join(' ')
    );
  }

  function pluginVisible() {
    const query = normKey(pluginUi.query);
    // The “problem” chip disappears once nothing is broken – fall back to all.
    if (pluginUi.filter === 'problem' && !pluginCounts(state.plugins.list).problem) pluginUi.filter = 'all';
    const list = (state.plugins.list || []).filter((plugin) => {
      if (pluginUi.filter === 'on' && !plugin.enabled) return false;
      if (pluginUi.filter === 'off' && plugin.enabled) return false;
      if (pluginUi.filter === 'problem' && !pluginProblem(plugin)) return false;
      return !query || pluginSearchText(plugin).includes(query);
    });
    // Overview first: problems, then active plugins, alphabetical inside.
    return list.sort((a, b) => {
      const rank = (plugin) => (pluginProblem(plugin) ? 0 : plugin.enabled ? 1 : 2);
      return rank(a) - rank(b) || String(a.name || a.id).localeCompare(String(b.name || b.id), CMI18n.locale());
    });
  }

  function pluginIsOpen(plugin) {
    if (pluginUi.open.has(plugin.id)) return pluginUi.open.get(plugin.id);
    if (pluginProblem(plugin)) return true;
    // The common case is a single plugin – then its details are simply open.
    return (state.plugins.list || []).length <= 1;
  }

  function pluginMeta(plugin) {
    const fields =
      plugin.enabled && plugin.loaded && plugin.settings && Array.isArray(plugin.settings.fields)
        ? plugin.settings.fields.length
        : 0;
    const perms = Array.isArray(plugin.permissions)
      ? plugin.permissions.length
        ? t('plg.metaPerms', { count: plugin.permissions.length })
        : t('plg.noPermsChip')
      : t('plg.legacyChip', { version: plugin.api || 2 });
    return [fields ? t('plg.metaFields', { count: fields }) : '', perms].filter(Boolean).join(' · ');
  }

  function pluginCard(plugin) {
    const busy = state.plugins.loading;
    const ready = isPluginReady(plugin);
    const problem = pluginProblem(plugin);
    const detail = plugin.error
      ? plugin.error
      : plugin.manifestError
        ? t('plg.manifestBad', { error: plugin.manifestError })
        : plugin.enabled && plugin.status && plugin.status.detail
          ? plugin.status.detail
          : '';

    let chip;
    if (problem) {
      chip = `<span class="status-chip warn"><i></i>${t('plg.errorChip')}</span>`;
    } else if (plugin.enabled && plugin.status) {
      chip = `<span class="status-chip ${ready ? 'ok' : 'warn'}"><i></i>${esc(
        plugin.status.text || (ready ? t('plg.ready') : t('plg.notReadyChip'))
      )}</span>`;
    } else if (plugin.enabled) {
      chip = `<span class="status-chip"><i></i>${t('plg.loadingChip')}</span>`;
    } else {
      chip = `<span class="status-chip"><i></i>${t('plg.offChip')}</span>`;
    }

    const flags = (plugin.status && plugin.status.flags) || {};
    const actions =
      plugin.enabled && plugin.loaded
        ? (plugin.actions || [])
            .filter((action) => !action.when || flags[action.when])
            .map(
              (action) =>
                `<button class="btn ghost small" data-plugin-id="${esc(plugin.id)}" data-plugin-action="${esc(
                  action.id
                )}" ${busy ? 'disabled' : ''}>${esc(action.label)}</button>`
            )
            .concat(
              (plugin.links || []).map(
                (link) =>
                  `<a class="btn ghost small" href="${esc(link.url)}" target="_blank" rel="noreferrer">${esc(
                    link.label
                  )} ↗</a>`
              )
            )
            .join('')
        : '';

    return `
      <div class="plugin-card ${plugin.enabled ? 'on' : ''} ${problem ? 'problem' : ''}" data-plugin-card="${esc(plugin.id)}">
        <label class="toggle-row plugin-head">
          <span class="plugin-lead">
            <span class="plugin-dot ${problem ? 'warn' : !plugin.enabled ? 'off' : ready ? 'ok' : 'warn'}" aria-hidden="true"></span>
            <span class="plugin-lead-text">
              <span class="plugin-title-line">
                <strong>${esc(plugin.name)}</strong>
                ${
                  plugin.version
                    ? `<span class="plugin-version">${/^v/i.test(String(plugin.version)) ? '' : 'v'}${esc(plugin.version)}</span>`
                    : ''
                }
                ${chip}
              </span>
              ${plugin.description ? `<small class="plugin-desc">${esc(plugin.description)}</small>` : ''}
              ${detail ? `<small class="plugin-note" title="${esc(detail)}">${esc(detail)}</small>` : ''}
            </span>
          </span>
          <input type="checkbox" data-plugin-toggle="${esc(plugin.id)}" ${plugin.enabled ? 'checked' : ''} ${
            busy ? 'disabled' : ''
          } aria-label="${esc(t('plg.toggleAria', { name: plugin.name }))}" />
        </label>
        ${actions ? `<div class="plugin-actions row">${actions}</div>` : ''}
        <details class="plugin-more" data-plugin-more="${esc(plugin.id)}" ${pluginIsOpen(plugin) ? 'open' : ''}>
          <summary class="plugin-more-summary">
            <span class="plugin-more-caret" aria-hidden="true"></span>
            <span>${t('plg.details')}</span>
            <span class="plugin-more-meta">${esc(pluginMeta(plugin))}</span>
          </summary>
          <div class="plugin-more-body">
            <p class="plugin-path" title="${esc(plugin.file)}"><code>${esc(plugin.file)}</code></p>
            ${pluginPermissionChips(plugin)}
            ${pluginSettingsForm(plugin)}
            ${pluginPanelsHtml(plugin, 'settings')}
            ${plugin.enabled && plugin.help ? `<p class="muted small plugin-help">${esc(plugin.help)}</p>` : ''}
            ${plugin.enabled && plugin.notice ? `<p class="muted small plugin-notice">${esc(plugin.notice)}</p>` : ''}
          </div>
        </details>
      </div>`;
  }

  function pluginStatsHtml(counts) {
    return `
      <span class="plugin-stat ${counts.on ? 'ok' : ''}"><b>${counts.on}</b> ${t('plg.statActive')}</span>
      <span class="plugin-stat"><b>${counts.all}</b> ${t('plg.statFound')}</span>
      ${counts.problem ? `<span class="plugin-stat warn"><b>${counts.problem}</b> ${t('plg.statProblem')}</span>` : ''}`;
  }

  function pluginFilterTags(counts) {
    return [
      ['all', 'plg.filterAll', counts.all],
      ['on', 'plg.filterOn', counts.on],
      ['off', 'plg.filterOff', counts.off],
      ['problem', 'plg.filterProblem', counts.problem],
    ]
      .filter(([id, key, count]) => id !== 'problem' || count)
      .map(
        ([id, key, count]) =>
          `<button class="radio-tag ${pluginUi.filter === id ? 'active' : ''}" data-plugin-filter="${id}">${t(key)} <span class="plugin-tag-count">${count}</span></button>`
      )
      .join('');
  }

  function pluginCardsHtml() {
    const list = state.plugins.list || [];
    if (!list.length) {
      return `<p class="muted small">${state.plugins.loaded ? t('plg.none') : t('plg.searching')}</p>`;
    }
    const shown = pluginVisible();
    if (!shown.length) {
      return `<p class="muted small plugin-nohit">${t('plg.noMatch', { query: esc(pluginUi.query.trim()) })}</p>`;
    }
    return shown.map(pluginCard).join('');
  }

  function syncPluginTools() {
    const counts = pluginCounts(state.plugins.list);
    const stats = $('#plugin-stats');
    if (stats) stats.innerHTML = pluginStatsHtml(counts);
    const tags = $('#plugin-filter-tags');
    if (tags) tags.innerHTML = pluginFilterTags(counts);
    const expand = $('#plugin-expand');
    if (expand) expand.textContent = pluginVisible().every(pluginIsOpen) ? t('plg.collapseAll') : t('plg.expandAll');
  }

  // Rows-only update: the search field keeps focus and caret while typing.
  function renderPluginList() {
    const host = $('#plugin-list');
    if (!host) return;
    host.innerHTML = pluginCardsHtml();
    syncPluginTools();
  }

  function pluginPanel() {
    const list = state.plugins.list || [];
    const dirs = state.plugins.dirs;
    const fullPlugin = matchPlugin();
    const counts = pluginCounts(list);
    if (pluginUi.filter === 'problem' && !counts.problem) pluginUi.filter = 'all';

    return `
      <div class="panel" id="plugins-panel">
        <h3>${t('plg.title')} <span class="tag">${t('common.optional')}</span></h3>
        <p>
          ${t('plg.intro')}
        </p>
        <div class="row">
          <button class="btn primary small" data-plugin-global="add">${ICONS.plus} ${t('plg.addFile')}</button>
          <button class="btn ghost small" data-plugin-global="open">${ICONS.folder} ${t('plg.openFolder')}</button>
          <button class="btn ghost small" data-plugin-global="refresh" ${
            state.plugins.loading ? 'disabled' : ''
          }>${ICONS.refresh} ${t('plg.reload')}</button>
        </div>
        ${
          dirs.length
            ? `<p class="muted small plugin-dirs">${t('plg.dirs', {
                list: dirs.map((dir) => `<code>${esc(dir)}</code>`).join(' · '),
              })}</p>`
            : ''
        }
        ${
          list.length
            ? `<div class="plugin-overview">
                 <div class="plugin-stats" id="plugin-stats">${pluginStatsHtml(counts)}</div>
                 <div class="playlist-tools plugin-tools">
                   <input id="plugin-filter" type="search" placeholder="${t('plg.searchPlaceholder')}" value="${esc(
                     pluginUi.query
                   )}" spellcheck="false" aria-label="${t('plg.searchAria')}" />
                   <div class="radio-tags" id="plugin-filter-tags" role="group" aria-label="${t('plg.filterAria')}">${pluginFilterTags(
                     counts
                   )}</div>
                   <button class="btn ghost small" id="plugin-expand" data-plugin-expand="toggle">${
                     pluginVisible().every(pluginIsOpen) ? t('plg.collapseAll') : t('plg.expandAll')
                   }</button>
                 </div>
               </div>`
            : ''
        }
        <div class="plugin-list" id="plugin-list">${pluginCardsHtml()}</div>
        ${
          fullPlugin
            ? `<label class="toggle-row" style="margin-top:14px">
                <span>
                  <strong>${t('plg.fullTracksTitle')}</strong>
                  <small>${t('plg.fullTracksText', {
                    name: esc(fullPlugin.name),
                    source: esc(fullPlugin.source.label),
                  })}</small>
                </span>
                <input type="checkbox" id="opt-full-tracks" ${
                  state.settings.fullTracks !== false ? 'checked' : ''
                } />
              </label>`
            : ''
        }
      </div>`;
  }

  let settingsTab = 'playback';
  const SETTINGS_TABS = [
    {
      id: 'playback',
      labelKey: 'settings.tab.playback',
      textKey: 'settings.tab.playbackText',
      icon: 'play',
    },
    {
      id: 'sound',
      labelKey: 'settings.tab.sound',
      textKey: 'settings.tab.soundText',
      icon: 'wave',
    },
    {
      id: 'look',
      labelKey: 'settings.tab.look',
      textKey: 'settings.tab.lookText',
      icon: 'spark',
    },
    {
      id: 'plugins',
      labelKey: 'settings.tab.plugins',
      textKey: 'settings.tab.pluginsText',
      icon: 'plug',
    },
    {
      id: 'connections',
      labelKey: 'settings.tab.connections',
      textKey: 'settings.tab.connectionsText',
      icon: 'service',
    },
    {
      id: 'system',
      labelKey: 'settings.tab.system',
      textKey: 'settings.tab.systemText',
      icon: 'file',
    },
  ];

  function settingsMeta() {
    return SETTINGS_TABS.find((tab) => tab.id === settingsTab) || SETTINGS_TABS[0];
  }

  // Windows: the Start menu shortcut is the only entry Windows lets you pin.
  // Portable copies have none, so the app creates one on request.
  let startMenuState = null;

  function startMenuText() {
    if (!startMenuState) return t('sys.smChecking');
    if (startMenuState.error) return t('sys.smError');
    if (!startMenuState.supported) return t('sys.smWindowsOnly');
    if (!startMenuState.exists) {
      return t('sys.smMissing');
    }
    if (!startMenuState.current) {
      return t('sys.smOtherTarget', { target: startMenuState.target });
    }
    return t('sys.smOk', { type: startMenuState.installType });
  }

  async function refreshStartMenu() {
    if (!bridge.startMenu) return;
    try {
      startMenuState = await bridge.startMenu('status');
    } catch {
      startMenuState = { supported: false, exists: false, error: true };
    }
    if (state.view === 'settings' && settingsTab === 'system') renderSettings();
  }

  function openSettings(tab) {
    if (tab && SETTINGS_TABS.some((entry) => entry.id === tab)) settingsTab = tab;
    showView('settings');
    renderSettings();
    refreshStartMenu();
  }

  // Language lives in settings and takes effect on the next start; the button
  // reloads the renderer once the user confirms that playback stops.
  function languagePanel() {
    const current = CMI18n.normalize(state.settings.language);
    return `
    <div class="panel" id="language-panel">
      <h3>${t('settings.language.title')}</h3>
      <p>${t('settings.language.text')}</p>
      <div class="row" style="align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap">
        <label class="muted small" for="opt-language">${t('settings.language.label')}</label>
        <select id="opt-language">
          <option value="de" ${current === 'de' ? 'selected' : ''}>${t('lang.de')}</option>
          <option value="en" ${current === 'en' ? 'selected' : ''}>${t('lang.en')}</option>
        </select>
        <button class="btn ghost small" data-language-restart>${t('settings.language.restart')}</button>
      </div>
      <p class="muted small">${t('settings.language.note')}</p>
      <p class="muted small">${t('settings.language.partial')}</p>
    </div>`;
  }

  function renderSettings() {
    const host = $('#view-settings');
    if (!host) return;
    if (!SETTINGS_TABS.some((tab) => tab.id === settingsTab)) settingsTab = 'playback';
    const activeTab = settingsMeta();

    const info = state.info || {};
    const widevine = info.widevine;

    const facts = [
      ['CleanMusic', info.version || '–'],
      ['Electron', info.electron || '–'],
      ['Chromium', info.chrome || '–'],
      [t('settings.fact.platform'), info.platform || '–'],
      ['Widevine', widevine ? `${widevine.version}` : t('settings.fact.notFound')],
      [
        'Plugins',
        t('settings.fact.plugins', { ready: readyPlugins().length, found: state.plugins.list.length }),
      ],
    ];

    host.innerHTML = `
      <div class="page narrow settings-page">
        <div class="page-head">
          <div>
            <div class="eyebrow">${t('settings.eyebrow')}</div>
            <h2>${t(activeTab.labelKey)}</h2>
            <p>${t(activeTab.textKey)}</p>
          </div>
        </div>

        <div class="settings-tabs" role="tablist">
          ${SETTINGS_TABS.map(
            (tab) => `<button class="settings-tab ${tab.id === settingsTab ? 'active' : ''}" role="tab" aria-selected="${
              tab.id === settingsTab
            }" data-settings-tab="${tab.id}">${ICONS[tab.icon] || ''}<span>${t(tab.labelKey)}</span></button>`
          ).join('')}
        </div>

        ${settingsTab === 'playback' ? `
        <div class="panel">
          <h3>${t('settings.playback.title')}</h3>
          <label class="toggle-row">
            <span>
              <strong>${t('settings.playback.systemBrowser')}</strong>
              <small>${t('settings.playback.systemBrowserHelp')}</small>
            </span>
            <input type="checkbox" id="opt-system" ${state.settings.systemBrowser ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <span>
              <strong>${t('settings.playback.autoplay')}</strong>
              <small>${t('settings.playback.autoplayHelp')}</small>
            </span>
            <input type="checkbox" id="opt-autoplay" ${autoplayOn() ? 'checked' : ''} />
          </label>
          <label class="toggle-row advanced-only">
            <span>
              <strong>${t('settings.playback.markAi')}</strong>
              <small>${t('settings.playback.markAiHelp')}</small>
            </span>
            <input type="checkbox" id="opt-markai" ${state.settings.markAi !== false ? 'checked' : ''} />
          </label>
          <label class="toggle-row advanced-only">
            <span>
              <strong>${t('settings.playback.streamSafe')}</strong>
              <small>${t('settings.playback.streamSafeHelp')}</small>
            </span>
            <input type="checkbox" id="opt-streamsafe" ${streamSafeOn() ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <span>
              <strong>${t('settings.playback.lyrics')}</strong>
              <small>${t('settings.playback.lyricsHelp')}</small>
            </span>
            <input type="checkbox" id="opt-lyrics" ${lyricsOn() ? 'checked' : ''} />
          </label>
          ${lyricsSettingsHtml()}
          ${transitionSettingsHtml()}
        </div>
        ` : ''}

        ${settingsTab === 'sound' ? `
        <div class="panel">
          <h3>${t('settings.sound.title')}</h3>
          <label class="toggle-row">
            <span>
              <strong>${t('settings.sound.normalize')}</strong>
              <small>${t('settings.sound.normalizeHelp')}</small>
            </span>
            <input type="checkbox" id="opt-normalize" ${state.settings.normalize ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <span>
              <strong>${t('settings.sound.boost')}</strong>
              <small>${t('settings.sound.boostHelp')}</small>
            </span>
            <input type="checkbox" id="opt-boost" ${state.settings.volumeBoost ? 'checked' : ''} />
          </label>
          <div class="tone-row">
            <div class="tone-head">
              <strong>${t('settings.sound.tone')}</strong>
              <small>${t('settings.sound.toneHelp')}</small>
            </div>
            <label class="tone-control">
              <span>${t('settings.sound.bass')}</span>
              <input type="range" id="opt-bass" min="-6" max="9" step="1" value="${Number(state.settings.bass) || 0}" />
              <output id="opt-bass-value">${toneLabel(state.settings.bass)}</output>
            </label>
            <label class="tone-control">
              <span>${t('settings.sound.treble')}</span>
              <input type="range" id="opt-treble" min="-6" max="6" step="1" value="${Number(state.settings.treble) || 0}" />
              <output id="opt-treble-value">${toneLabel(state.settings.treble)}</output>
            </label>
            <div class="row tone-presets">
              <button class="radio-tag" data-tone-preset="0,0">${t('settings.sound.neutral')}</button>
              <button class="radio-tag" data-tone-preset="5,0">${t('settings.sound.moreBass')}</button>
              <button class="radio-tag" data-tone-preset="-2,4">${t('settings.sound.clearVoice')}</button>
              <button class="radio-tag" data-tone-preset="4,3">${t('settings.sound.laptop')}</button>
            </div>
          </div>
          ${equalizerPanelHtml()}
        </div>
        ` : ''}

        ${settingsTab === 'look' ? `
          ${navLayoutPanel()}

          ${themePanel()}

          ${performancePanel()}

          ${visualizerPanel()}
        ` : ''}

        ${settingsTab === 'plugins' ? pluginPanel() : ''}

        ${settingsTab === 'connections' ? `
        ${discordPanel()}

        <div class="panel" id="remote-panel">
          <h3>${t('settings.connections.remoteTitle')}</h3>
          <p>${t('settings.connections.remoteText')}</p>
          <label class="toggle-row">
            <span><strong>${t('settings.connections.remoteOn')}</strong><small>${t('settings.connections.remoteOnHelp')}</small></span>
            <input type="checkbox" id="opt-remote" ${state.remote.enabled ? 'checked' : ''} />
          </label>
          <div class="row" style="margin-top:12px">
            <label class="muted small" for="opt-remote-port">${t('settings.connections.port')}</label>
            <input id="opt-remote-port" type="number" min="1024" max="65535" value="${Number(state.remote.requestedPort || state.remote.port) || 4790}" style="width:110px" />
            <button class="btn ghost small" data-remote-action="port">${t('settings.connections.savePort')}</button>
            ${state.remote.enabled ? `<button class="btn ghost small danger" data-remote-action="rotate">${t('settings.connections.rotate')}</button>` : ''}
          </div>
          ${state.remote.error ? `<p class="muted small">${esc(state.remote.error)}</p>` : ''}
          ${state.remote.enabled && state.remote.url ? `<div class="row" style="align-items:flex-start;margin-top:14px"><img src="${esc(state.remote.qr)}" alt="${t('settings.connections.qrAlt')}" width="150" height="150" style="border-radius:10px;background:white;padding:5px" /><div><strong>${t('settings.connections.openPhone')}</strong><p class="small"><a href="${esc(state.remote.url)}" id="remote-link">${esc(state.remote.url)}</a></p><p class="muted small">${t('settings.connections.keyNote')}</p></div></div>` : ''}
          <div class="row" style="margin-top:14px;align-items:center;gap:8px;flex-wrap:wrap">
            <label class="muted small" for="tv-pair-url">${t('settings.connections.sendTv')}</label>
            <input id="tv-pair-url" type="url" placeholder="http://192.168.…:4790/?k=…" spellcheck="false" style="flex:1 1 240px;min-width:0" />
            <button class="btn ghost small" data-tv-pair="send">${t('settings.connections.send')}</button>
          </div>
          <p class="muted small">${t('settings.connections.tvNote')}</p>
        </div>

        <div class="panel">
          <h3>${t('settings.connections.musickitTitle')}</h3>
          <p>${t('settings.connections.musickitText')}</p>
          <div class="row">
            <button class="btn primary" id="btn-musickit">${t('settings.connections.musickitOpen')}</button>
            <a class="btn ghost" href="https://developer.apple.com/musickit/" target="_blank" rel="noreferrer">${t('settings.connections.appleDocs')}</a>
          </div>
          <p class="muted small" style="margin-top:10px">${t('settings.connections.musickitNote')}</p>
        </div>
        ` : ''}

        ${settingsTab === 'system' ? `
        ${languagePanel()}

        <div class="panel">
          <h3>${t('settings.system.title')}</h3>
          <dl class="facts">
            ${facts.map(([key, value]) => `<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`).join('')}
          </dl>
          <div class="row" style="margin-top:12px">
            <button class="btn ghost small" data-onboarding="open">${t('settings.system.onboarding')}</button>
            <button class="btn ghost small" data-shortcuts="open">${t('settings.system.shortcuts')}</button>
            <label class="toggle-row" style="flex:1;min-width:240px;margin:0">
              <span><strong>${t('settings.system.globalShortcuts')}</strong><small>${t('settings.system.globalShortcutsHelp')}</small></span>
              <input type="checkbox" id="opt-global-shortcuts" ${state.globalShortcuts.enabled ? 'checked' : ''} />
            </label>
          </div>
          ${state.globalShortcuts.conflict ? `<p class="muted small">${t('settings.system.conflict', { name: state.globalShortcuts.conflict })}</p>` : ''}
          <label class="toggle-row" style="margin-top:14px">
            <span>
              <strong>${t('settings.system.tray')}</strong>
              <small>${t('settings.system.trayHelp')}</small>
            </span>
            <input type="checkbox" id="opt-tray" ${state.closeToTray ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <span>
              <strong>${t('settings.system.taskbar')}</strong>
              <small>${info.platform === 'win32' ? t('settings.system.taskbarHelpWin') : t('settings.system.taskbarHelpOther')}</small>
            </span>
            <input type="checkbox" id="opt-taskbar" ${state.taskbarProgress ? 'checked' : ''} ${info.platform === 'win32' ? '' : 'disabled'} />
          </label>
          ${info.platform === 'win32' ? `<label class="toggle-row" style="margin-top:14px"><span><strong>${t('settings.system.login')}</strong><small>${state.closeToTray ? t('settings.system.loginTray') : t('settings.system.loginMin')} ${t('settings.system.loginPortable')}</small></span><input type="checkbox" id="opt-login" ${state.startOnLogin ? 'checked' : ''} /></label>` : ''}
          <label class="toggle-row" style="margin-top:14px">
            <span><strong>${t('settings.system.help')}</strong><small>${t('settings.system.helpText')}</small></span>
            <span class="row"><button class="btn ghost small" data-diagnostic="copy">${t('settings.system.copyDiagnostic')}</button><button class="btn ghost small" data-diagnostic="issue">${t('settings.system.reportIssue')}</button></span>
          </label>
        </div>

        ${info.platform === 'win32' ? `
        <div class="panel" id="startmenu-panel">
          <h3>${t('sys.startMenuTitle')}</h3>
          <p class="muted small" id="startmenu-status">${esc(startMenuText())}</p>
          <div class="row">
            <button class="btn primary small" data-startmenu="${
              startMenuState && startMenuState.exists && startMenuState.current ? 'reveal' : 'create'
            }">${
              startMenuState && startMenuState.exists && startMenuState.current
                ? t('sys.pinStart')
                : t('sys.createStart')
            }</button>
            ${
              startMenuState && startMenuState.exists
                ? `<button class="btn ghost small" data-startmenu="create">${t('sys.repairShortcut')}</button><button class="btn ghost small" data-startmenu="remove">${t('sys.removeShortcut')}</button>`
                : ''
            }
          </div>
          <p class="muted small" style="margin-top:10px">
            ${t('sys.startMenuHelp')}
          </p>
        </div>` : ''}

        <div class="panel" id="support-panel">
          <h3>${t('sys.supportTitle')}</h3>
          <p>
            ${t('sys.supportText')}
          </p>
          <p class="muted small" id="support-status">${supportStatusText()}</p>
          <div class="row">
            <button class="btn primary small" data-support="open">${ICONS.heart} ${t('sup.kofi')}</button>
            ${supporterState().unlocked ? '' : `<button class="btn ghost small" data-support="unlock">${t('sys.enterCode')}</button>`}
          </div>
        </div>

${updatePanel()}

        ${downloadsPanel()}

        <div class="panel" id="backup-panel">
          <h3>${t('sys.backupTitle')}</h3>
          <p>
            ${t('sys.backupText')}
          </p>
          <div class="row">
            <button class="btn primary small" data-backup="export">${t('sys.export')}</button>
            <button class="btn ghost small" data-backup="import">${t('sys.import')}</button>
          </div>
          <label class="toggle-row" style="margin-top:14px">
            <span><strong>${t('sys.autoBackup')}</strong><small>${t('sys.autoBackupText')}</small></span>
            <input type="checkbox" id="opt-auto-backup" ${autoBackup.enabled ? 'checked' : ''} />
          </label>
          <div class="row" style="margin-top:8px">
            <span class="muted small">${esc(autoBackup.folder || t('sys.noFolder'))}</span>
            <button class="btn ghost small" data-backup="folder">${t('sys.pickFolder')}</button>
          </div>
          ${autoBackup.status ? `<p class="muted small">${esc(autoBackup.status)}</p>` : ''}
        </div>

        <div class="panel">
          <h3>${t('sys.serviceData')}</h3>
          <p>${t('sys.serviceDataText')}</p>
          <div class="chips">
            ${SERVICES.map(
              (service) => `<button class="chip danger" data-clear="${service.id}">${esc(t('sys.serviceReset', { name: service.name }))}</button>`
            ).join('')}
          </div>
        </div>

        <div class="legal-note">
          ${t('sys.legal')}
        </div>
        ` : ''}
      </div>`;
    drawEqCurve();
  }

  /* ---------------------------------------------------------------- *
   * Navigation
   * ---------------------------------------------------------------- */

  function showView(name) {
    if (name === 'service' && !state.currentService) name = 'home';
    if (name === 'playlist' && !playlistById(state.currentPlaylist)) name = 'favorites';
    if (name !== state.view && state.selection.ids.size) clearSelection();
    state.view = name;
    if (name !== 'creator') previewStop();
    hideMenus();

    $$('.view').forEach((view) => {
      view.classList.toggle('active', view.id === `view-${name}`);
    });

    $$('#sidebar .nav-item').forEach((button) => {
      const active =
        (button.dataset.view && button.dataset.view === name) ||
        (name === 'service' && button.dataset.service === state.currentService) ||
        (name === 'playlist' && button.dataset.playlist === state.currentPlaylist);
      button.classList.toggle('active', Boolean(active));
    });
    $$('#topnav [data-view]').forEach((button) => {
      button.classList.toggle('active', button.dataset.view === name);
    });
    closeNavDrawer();

    const host = $('#service-host');
    host.classList.toggle('active', name === 'service');
    setActiveService(name === 'service' ? state.currentService : null);

    if (name === 'review') renderReview();
    if (name === 'history') renderHistory();
    if (name === 'later') renderLater();
    if (name === 'downloads') loadDownloads();
    if (name === 'presets') renderPresets();
    if (name === 'mixes') renderMixes();
    if (name === 'search') {
      renderSearchResults();
      if (!state.charts.loaded) loadCharts();
    }

    if (name === 'radio') {
      renderRadioGrid();
      if (!state.radio.loaded && !state.radio.loading) loadRadio({});
    }

    if (name === 'home' || name === 'favorites') loadRecs(false);
    if (name === 'home') {
      renderHomeMixes();
      renderHomeSession();
      renderHomeRecent();
      renderHomePlaylists();
    }
    if (name === 'friends') openFriendsView();

    if (name === 'creator') {
      renderCreator();
      loadCreator();
    }

    if (name !== 'service') showLoading(false);

    updatePlayingHighlights();
    updateExternalButton();
  }

  function focusSearch() {
    const input = $('#global-search');
    input.focus();
    input.select();
  }

  function rememberSearch(query) {
    const text = String(query || '').trim().slice(0, 80);
    if (!text) return;
    state.searches = [text]
      .concat(state.searches.filter((item) => item.toLowerCase() !== text.toLowerCase()))
      .slice(0, 8);
    writeJSON(STORAGE.searches, state.searches);
  }

  /* Command palette (2.5.3): Ctrl/Cmd+K opens search and actions. */
  let cmdShown = [];
  let cmdSel = 0;

  // "Surprise me": shuffle the first list that has titles – favourites first,
  // then recently played, suggestions and finally the charts.
  function surpriseMe() {
    const candidates = [
      ['favorites', filteredFavorites()],
      ['recent', recentEntries(50)],
      ['recs', visibleRecs()],
      ['charts', state.charts.tracks],
    ];
    const found = candidates.find(([, list]) => list.length);
    if (!found) {
      toast(t('cmd.nothingToPlay'));
      return;
    }
    playListShuffled(found[0]);
  }

  function commandItems() {
    const items = [];
    const view = (id, key) => ({
      group: t('cmd.groupViews'),
      icon: '→',
      label: t(key),
      hint: t('cmd.go'),
      run: () => showView(id),
    });
    [
      ['home', 'nav.home'],
      ['search', 'nav.search'],
      ['mixes', 'nav.mixes'],
      ['friends', 'nav.friends'],
      ['radio', 'nav.radio'],
      ['creator', 'nav.creator'],
      ['favorites', 'nav.favorites'],
      ['history', 'nav.history'],
      ['later', 'nav.later'],
      ['local', 'nav.local'],
      ['presets', 'nav.presets'],
      ['downloads', 'nav.downloads'],
      ['review', 'nav.review'],
    ].forEach(([id, key]) => items.push(view(id, key)));

    const player = (label, hint, run) => ({ group: t('cmd.groupPlayer'), icon: '▶', label, hint, run });
    items.push(
      player(t('cmd.playPause'), t('cmd.run'), () => $('#btn-play').click()),
      player(t('cmd.next'), t('cmd.run'), () => $('#btn-next').click()),
      player(t('cmd.prev'), t('cmd.run'), () => $('#btn-prev').click()),
      player(t('cmd.shuffle'), t('cmd.run'), () => $('#btn-shuffle').click()),
      player(t('cmd.repeat'), t('cmd.run'), () => $('#btn-repeat').click()),
      player(t('cmd.favorite'), t('cmd.run'), () => $('#btn-np-fav').click()),
      player(t('cmd.queue'), t('cmd.run'), () => toggleQueuePanel()),
      player(t('cmd.fullscreen'), t('cmd.run'), () => openFullscreen()),
      player(t('cmd.miniPlayer'), t('cmd.run'), () => $('#btn-mini').click()),
      player(t('cmd.surprise'), t('cmd.run'), () => surpriseMe())
    );

    const sleep = (label, value) => ({
      group: t('cmd.groupSleep'),
      icon: '⏱',
      label,
      hint: t('cmd.run'),
      run: () => setSleepTimer(value),
    });
    items.push(
      sleep(t('cmd.sleep15'), '15'),
      sleep(t('cmd.sleep30'), '30'),
      sleep(t('cmd.sleep60'), '60'),
      sleep(t('cmd.sleepTrack'), 'track')
    );
    if (sleepLabel()) items.push(sleep(t('cmd.sleepOff'), 'off'));

    items.push(
      {
        group: t('cmd.groupCreate'),
        icon: '＋',
        label: t('nav.newPlaylist'),
        hint: t('cmd.run'),
        run: () => promptNewPlaylist(),
      },
      {
        group: t('cmd.groupCreate'),
        icon: '✦',
        label: t('nav.smartPlaylist'),
        hint: t('cmd.run'),
        run: () => promptSmartPlaylist(),
      }
    );

    SETTINGS_TABS.forEach((tab) => {
      items.push({
        group: t('cmd.groupSettings'),
        icon: '⚙',
        label: t(tab.labelKey),
        hint: t('cmd.go'),
        run: () => openSettings(tab.id),
      });
    });

    state.searches.slice(0, 5).forEach((term) => {
      items.push({
        group: t('cmd.groupRecent'),
        icon: '↺',
        label: term,
        hint: 'Enter',
        run: () => runPaletteSearch(term),
      });
    });

    recentEntries(5).forEach((entry) => {
      items.push({
        group: t('cmd.groupRecentTracks'),
        icon: '♪',
        label: entry.title,
        hint: entry.artist || t('cmd.play'),
        run: () => playRemoteEntry(entry),
      });
    });

    state.collection.playlists.slice(0, 20).forEach((playlist) => {
      items.push({
        group: t('cmd.groupPlaylists'),
        icon: '≡',
        label: playlist.name,
        hint: t('cmd.tracks', { count: Array.isArray(playlist.items) ? playlist.items.length : 0 }),
        run: () => openPlaylist(playlist.id),
      });
    });

    SERVICES.filter((service) => !service.creator).forEach((service) => {
      items.push({
        group: t('cmd.groupServices'),
        icon: service.short,
        label: service.name,
        hint: t('cmd.go'),
        run: () => openService(service.id),
      });
    });
    return items;
  }

  function renderCommandPalette(query = '') {
    const list = $('#cmd-list');
    if (!list) return;
    const text = String(query || '').trim();
    const search = {
      group: t('cmd.groupSearch'),
      icon: '⌕',
      label: text ? t('cmd.searchFor', { query: text }) : t('cmd.searchOpen'),
      hint: 'Enter',
      run: () => runPaletteSearch(text),
    };
    const all = commandItems();
    const needle = text.toLowerCase();
    if (!text) {
      cmdShown = [search].concat(all);
    } else {
      const matches = all.filter((item) =>
        `${item.group} ${item.label} ${item.hint || ''}`.toLowerCase().includes(needle)
      );
      cmdShown = matches.length ? matches.concat(search) : [search];
    }
    cmdSel = 0;
    if (!cmdShown.length) {
      list.innerHTML = `<div class="cmd-empty">${t('cmd.empty')}</div>`;
      return;
    }
    let group = '';
    list.innerHTML = cmdShown
      .map((item, index) => {
        const head = item.group !== group ? `<div class="cmd-group">${esc(item.group)}</div>` : '';
        group = item.group;
        return `${head}<button type="button" class="cmd-item${index === 0 ? ' sel' : ''}" data-cmd="${index}">
          <span class="ico">${esc(item.icon || '→')}</span>
          <span class="txt"><strong>${esc(item.label)}</strong></span>
          <span class="hint">${esc(item.hint || '')}</span>
        </button>`;
      })
      .join('');
  }

  function moveCommand(delta) {
    if (!cmdShown.length) return;
    cmdSel = (cmdSel + delta + cmdShown.length) % cmdShown.length;
    $$('#cmd-list .cmd-item').forEach((item) =>
      item.classList.toggle('sel', Number(item.dataset.cmd) === cmdSel)
    );
    const active = $(`#cmd-list .cmd-item[data-cmd="${cmdSel}"]`);
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  function runCommandAt(index) {
    const item = cmdShown[index];
    if (!item) return;
    closeCommandPalette();
    item.run();
  }

  function runPaletteSearch(query) {
    const input = $('#global-search');
    if (!input) return;
    input.value = query || '';
    focusSearch();
    if (query) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }

  function openCommandPalette() {
    hideMenus();
    const palette = $('#command-palette');
    const input = $('#cmd-query');
    if (!palette || !input) return;
    palette.hidden = false;
    input.value = '';
    renderCommandPalette('');
    setTimeout(() => input.focus(), 20);
  }

  function closeCommandPalette() {
    const palette = $('#command-palette');
    if (palette) palette.hidden = true;
  }

  function toggleCommandPalette() {
    const palette = $('#command-palette');
    if (!palette) return;
    if (palette.hidden) openCommandPalette();
    else closeCommandPalette();
  }

  function wireCommandPalette() {
    const palette = $('#command-palette');
    const input = $('#cmd-query');
    if (!palette || !input) return;
    palette.addEventListener('click', (event) => {
      if (event.target === palette) {
        closeCommandPalette();
        return;
      }
      const item = event.target.closest('[data-cmd]');
      if (item) runCommandAt(Number(item.dataset.cmd));
    });
    input.addEventListener('input', () => renderCommandPalette(input.value));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        moveCommand(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveCommand(-1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        runCommandAt(cmdSel);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeCommandPalette();
      }
      event.stopPropagation();
    });
  }

  function wireSelection() {
    const bar = $('#selection-bar');
    if (!bar) return;
    bar.addEventListener('click', (event) => {
      const action = event.target.closest('[data-sel-action]');
      if (!action) return;
      switch (action.dataset.selAction) {
        case 'play':
          playSelection();
          return;
        case 'queue':
          queueSelection();
          return;
        case 'playlist':
          openAddMenu(action, selectionEntries());
          return;
        case 'favorite':
          favoriteSelection();
          return;
        case 'later':
          laterSelection();
          return;
        case 'clear':
          clearSelection();
          return;
        default:
          return;
      }
    });
  }

  function updateExternalButton() {
    const button = $('#btn-open-external');
    const service = serviceById(state.currentService);
    button.disabled = !service;
    button.textContent = service ? `Im Browser · ${service.name}` : 'Im Browser';
  }

  /* ---------------------------------------------------------------- *
   * Drag & drop
   * ---------------------------------------------------------------- */

  function clearDropMarks() {
    $$('.drop-target, .drop-before, .drop-after').forEach((el) => {
      el.classList.remove('drop-target', 'drop-before', 'drop-after');
    });
  }

  function handleDrop(target, entry) {
    if (!entry) return;

    if (target === 'favorites') {
      if (favIds.has(entry.id)) toast(`„${entry.title}“ ist schon in deinen Favoriten`);
      else toggleFavorite(entry);
      return;
    }

    if (target === 'new') {
      promptNewPlaylist([entry]);
      return;
    }

    if (target.startsWith('playlist:')) addToPlaylist(target.slice(9), [entry]);
  }

  function wireDragAndDrop() {
    document.addEventListener(
      'dragstart',
      (event) => {
        const file = event.target.closest && event.target.closest('[data-dl-file]');
        if (!file || !bridge.cuttingDrag) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        bridge.cuttingDrag(file.dataset.dlFile);
      },
      true
    );

    document.addEventListener('dragstart', (event) => {
      const row = event.target.closest && event.target.closest('[data-list][data-index]');
      if (!row) return;

      const entry = entryAt(row.dataset.list, Number(row.dataset.index));
      if (!entry) {
        event.preventDefault();
        return;
      }

      drag = { list: row.dataset.list, index: Number(row.dataset.index), entry };
      event.dataTransfer.effectAllowed = 'copyMove';
      event.dataTransfer.setData('text/plain', `${entry.artist ? `${entry.artist} – ` : ''}${entry.title}`);
      row.classList.add('dragging');
      document.body.classList.add('is-dragging');
      hideMenus();
    });

    document.addEventListener('dragend', () => {
      $$('.dragging').forEach((el) => el.classList.remove('dragging'));
      document.body.classList.remove('is-dragging');
      clearDropMarks();
      drag = null;
    });

    // Files dropped anywhere else must not be opened by the browser engine.
    const isFileDrag = (event) =>
      Array.from((event.dataTransfer && event.dataTransfer.types) || []).includes('Files');
    document.addEventListener('dragover', (event) => {
      if (!isFileDrag(event) || event.defaultPrevented) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    });
    document.addEventListener('drop', (event) => {
      if (isFileDrag(event) && !event.defaultPrevented) event.preventDefault();
    });

    const settingsView = $('#view-settings');
    const hasFiles = (event) => Array.from((event.dataTransfer && event.dataTransfer.types) || []).includes('Files');
    settingsView.addEventListener('dragover', (event) => {
      const pluginPanel = event.target.closest('#plugins-panel');
      if (!pluginPanel || !hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      pluginPanel.classList.add('file-drop-active');
    });
    settingsView.addEventListener('dragleave', (event) => {
      const pluginPanel = event.target.closest('#plugins-panel');
      if (!pluginPanel) return;
      if (!pluginPanel.contains(event.relatedTarget)) pluginPanel.classList.remove('file-drop-active');
    });
    settingsView.addEventListener('drop', async (event) => {
      const pluginPanel = event.target.closest('#plugins-panel');
      if (!pluginPanel || !hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      pluginPanel.classList.remove('file-drop-active');
      const file = Array.from(event.dataTransfer.files || []).find((entry) => /\.js$/i.test(entry.name));
      if (!file) {
        toast('Zieh eine .js-Datei auf den Plugin-Bereich.');
        return;
      }
      await handlePluginImport(await bridge.pluginImportDropped(file));
    });

    const sidebar = $('#sidebar');

    sidebar.addEventListener('dragover', (event) => {
      const target = event.target.closest('[data-drop]');
      if (!target || !drag) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      if (!target.classList.contains('drop-target')) {
        clearDropMarks();
        target.classList.add('drop-target');
      }
    });

    sidebar.addEventListener('dragleave', (event) => {
      const target = event.target.closest('[data-drop]');
      if (target && !target.contains(event.relatedTarget)) target.classList.remove('drop-target');
    });

    sidebar.addEventListener('drop', (event) => {
      const target = event.target.closest('[data-drop]');
      if (!target || !drag) return;
      event.preventDefault();
      const entry = drag.entry;
      clearDropMarks();
      handleDrop(target.dataset.drop, entry);
    });

    const playlistView = $('#view-playlist');

    const reorderTarget = (event) => {
      if (!drag || drag.list !== `playlist:${state.currentPlaylist}`) return null;
      if (playlistViewOn(playlistById(state.currentPlaylist))) return null; // sorted/filtered: no reordering
      const row = event.target.closest('.song-row[data-index]');
      if (!row) return null;
      const rect = row.getBoundingClientRect();
      return { row, after: event.clientY > rect.top + rect.height / 2 };
    };

    playlistView.addEventListener('dragover', (event) => {
      const target = reorderTarget(event);
      if (!target) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      clearDropMarks();
      target.row.classList.add(target.after ? 'drop-after' : 'drop-before');
    });

    playlistView.addEventListener('drop', (event) => {
      const target = reorderTarget(event);
      if (!target) return;
      event.preventDefault();

      const from = drag.index;
      let to = Number(target.row.dataset.index) + (target.after ? 1 : 0);
      if (from < to) to -= 1;
      clearDropMarks();
      movePlaylistItem(state.currentPlaylist, from, to);
    });
  }

  /* ---------------------------------------------------------------- *
   * Wire global UI
   * ---------------------------------------------------------------- */

  function onRowClick(event) {
    const dlAction = event.target.closest('[data-dl-act]');
    if (dlAction) {
      event.preventDefault();
      event.stopPropagation();
      downloadAction(dlAction);
      return;
    }
    const artistLink = event.target.closest('[data-artist]');
    if (artistLink) {
      event.preventDefault();
      event.stopPropagation();
      openArtist({ name: artistLink.dataset.artist, deezerId: Number(artistLink.dataset.artistDeezer) || 0 });
      return;
    }
    const row = event.target.closest('[data-list][data-index]');
    if (!row) return;

    event.stopPropagation();
    if (event.target.closest('.drag-handle')) return;

    const key = row.dataset.list;
    const index = Number(row.dataset.index);
    const entry = entryAt(key, index);
    if (!entry) return;

    // Ctrl/Cmd/Shift+click selects several titles instead of playing one.
    if (
      (event.ctrlKey || event.metaKey || event.shiftKey) &&
      row.classList.contains('song-row') &&
      !event.target.closest('[data-act]')
    ) {
      event.preventDefault();
      selectRow(key, index, entry, event);
      return;
    }

    const act = event.target.closest('[data-act]');
    const action = act && row.contains(act) ? act.dataset.act : 'play';
    if (action !== 'add' && action !== 'services') hideMenus();

    switch (action) {
      case 'fav':
        toggleFavorite(entry);
        return;
      case 'add':
        event.preventDefault();
        openAddMenu(act, [entry]);
        return;
      case 'services':
        event.preventDefault();
        openServiceMenu(act, entry);
        return;
      case 'link':
        bridge.openExternal(entry.link);
        return;
      case 'credit':
        collectCredit(entry);
        return;
      case 'project':
        addEntryToCutProject(entry);
        return;
      case 'download':
        downloadEntry(entry);
        return;
      case 'reveal':
        revealDownload(entry);
        return;
      case 'remove':
        if (key.startsWith('playlist:')) removeFromPlaylist(key.slice(9), playlistStoredIndex(key.slice(9), index));
        return;
      default:
        playList(key, index);
    }
  }

  function wireGlobal() {
    const search = $('#global-search');
    const content = $('#content');

    search.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        const query = search.value.trim();
        buildSearch(query);
        showView('search');
      }
    });

    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        toggleCommandPalette();
      }
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const target = event.target;
        if (target && target.closest && target.closest('input, textarea, select, [contenteditable]')) return;
        if (!$('#fullscreen').hidden || !$('#dialog').hidden) return;
        event.preventDefault();
        focusSearch();
      }
      if (event.key === 'Escape') {
        if (state.selection.ids.size) {
          clearSelection();
          hideMenus();
          return;
        }
        hideServiceBanner();
        hideMenus();
        if (queuePanelOpen) toggleQueuePanel(false);
      }
    });

    // Every row/card in every list: play, ♥, +, services, link, remove.
    content.addEventListener('click', onRowClick, true);

    content.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('[data-list][data-index]');
      if (!row || event.target !== row) return;
      event.preventDefault();
      playList(row.dataset.list, Number(row.dataset.index));
    });

    content.addEventListener('mouseover', onRowHover);
    content.addEventListener('scroll', hideMenus, true);
    window.addEventListener('resize', hideMenus);

    $('#sidebar').addEventListener('click', (event) => {
      if (event.target.closest('#btn-spotify-import')) {
        openPlaylistImportDialog();
        return;
      }
      if (event.target.closest('#btn-new-playlist')) {
        promptNewPlaylist();
        return;
      }
      if (event.target.closest('#btn-new-folder')) {
        promptNewFolder();
        return;
      }
      if (event.target.closest('#btn-smart-playlist')) {
        promptSmartPlaylist();
        return;
      }
      if (event.target.closest('#btn-services-more')) {
        navState.services = !navState.services;
        saveNavState();
        renderServiceNav();
        syncServiceActive();
        return;
      }
      if (event.target.closest('[data-nav-toggle="creator"]')) {
        navState.creator = !navState.creator;
        saveNavState();
        renderServiceNav();
        syncServiceActive();
        return;
      }

      const folderToggle = event.target.closest('[data-folder-toggle]');
      if (folderToggle) {
        const id = folderToggle.dataset.folderToggle;
        navState.folders[id] = navState.folders[id] === false;
        saveNavState();
        renderLibraryNav();
        return;
      }

      const folderMenu = event.target.closest('[data-folder-menu]');
      if (folderMenu) {
        openFolderMenu(folderMenu, folderMenu.dataset.folderMenu);
        return;
      }

      const playlist = event.target.closest('[data-playlist]');
      if (playlist) {
        openPlaylist(playlist.dataset.playlist);
        return;
      }

      const view = event.target.closest('.nav-item[data-view]');
      if (view) {
        showView(view.dataset.view);
        return;
      }

      const service = event.target.closest('[data-service]');
      if (service) openService(service.dataset.service);
    });

    $('#btn-open-external').addEventListener('click', () => {
      if (state.currentService) openExternalService(state.currentService);
    });

    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[href^="http"]');
      if (link) {
        event.preventDefault();
        bridge.openExternal(link.href);
      }
    });

    // Popover menus.
    document.addEventListener('click', (event) => {
      const serviceItem = event.target.closest('[data-menu-service]');
      if (serviceItem) {
        const entry = serviceMenuEntry;
        hideMenus();
        if (entry) {
          openService(serviceItem.dataset.menuService, {
            query: `${entry.title} ${entry.artist || ''}`.trim(),
          });
        }
        return;
      }

      const sleepItem = event.target.closest('[data-sleep]');
      if (sleepItem) {
        hideMenus();
        setSleepTimer(sleepItem.dataset.sleep);
        return;
      }

      const qSort = event.target.closest('[data-q-sort]');
      if (qSort) {
        hideMenus();
        sortQueueUpcoming(qSort.dataset.qSort);
        return;
      }

      const qDedupe = event.target.closest('[data-q-dedupe]');
      if (qDedupe) {
        hideMenus();
        dedupeQueue();
        return;
      }

      const qSave = event.target.closest('[data-q-save]');
      if (qSave) {
        hideMenus();
        const rest = state.queue.items.slice(state.queue.index + 1);
        if (rest.length) promptNewPlaylist(rest.slice());
        return;
      }

      const qShare = event.target.closest('[data-q-share]');
      if (qShare) {
        hideMenus();
        shareQueue();
        return;
      }

      const playlistFolder = event.target.closest('[data-pl-folder]');
      if (playlistFolder) {
        hideMenus();
        setPlaylistFolder(state.currentPlaylist, playlistFolder.dataset.plFolder || '');
        return;
      }

      if (event.target.closest('[data-pl-folder-new]')) {
        hideMenus();
        promptNewFolder(state.currentPlaylist);
        return;
      }

      const folderRename = event.target.closest('[data-folder-rename]');
      if (folderRename) {
        hideMenus();
        renameFolder(folderRename.dataset.folderRename);
        return;
      }

      const folderDelete = event.target.closest('[data-folder-delete]');
      if (folderDelete) {
        hideMenus();
        deleteFolder(folderDelete.dataset.folderDelete);
        return;
      }

      if (event.target.closest('[data-ctx-share]')) {
        const entry = ctxEntries[0];
        hideMenus();
        shareEntry(entry);
        return;
      }

      if (event.target.closest('[data-ctx-details]')) {
        const entry = ctxEntries[0];
        hideMenus();
        showEntryDetails(entry);
        return;
      }

      if (event.target.closest('[data-ctx-later]')) {
        const entry = ctxEntries[0];
        hideMenus();
        if (entry) toggleLater(entry);
        return;
      }

      const radioItem = event.target.closest('[data-ctx-radio]');
      if (radioItem) {
        const entry = ctxEntries[0];
        hideMenus();
        if (entry) startTrackRadio(entry);
        return;
      }

      const tasteItem = event.target.closest('[data-ctx-taste]');
      if (tasteItem) {
        const mode = tasteItem.dataset.ctxTaste;
        const entries = ctxEntries.slice();
        hideMenus();
        if (mode.startsWith('artist-')) {
          setTasteFeedback(entries, 'artist', mode.includes('dislike') ? -1 : 1);
        } else {
          setTasteFeedback(entries, 'track', mode.includes('dislike') ? -1 : 1);
        }
        return;
      }

      const queueItem = event.target.closest('[data-ctx-queue]');
      if (queueItem) {
        const entries = ctxEntries;
        hideMenus();
        enqueue(entries, queueItem.dataset.ctxQueue);
        return;
      }

      const playlistItem = event.target.closest('[data-ctx-playlist]');
      if (playlistItem) {
        const entries = ctxEntries;
        hideMenus();
        addToPlaylist(playlistItem.dataset.ctxPlaylist, entries);
        return;
      }

      if (event.target.closest('[data-ctx-new]')) {
        const entries = ctxEntries;
        hideMenus();
        promptNewPlaylist(entries);
        return;
      }

      const mixAction = event.target.closest('[data-mix-action]');
      if (mixAction) {
        handleMixAction(mixAction.dataset.mixAction, mixAction.dataset.mixId);
        return;
      }

      if (!event.target.closest('.service-menu')) hideMenus();
    });

    $('#view-home').addEventListener('click', (event) => {
      const resumeCard = event.target.closest('[data-resume-play]');
      if (resumeCard) {
        playResumeAt(Number(resumeCard.dataset.resumePlay) || 0);
        return;
      }
      const homePlaylist = event.target.closest('[data-home-playlist]');
      if (homePlaylist) {
        openPlaylist(homePlaylist.dataset.homePlaylist);
        return;
      }

      const sessionAction = event.target.closest('[data-session-action]');
      if (sessionAction) {
        if (sessionAction.dataset.sessionAction === 'restore') restoreSession();
        else dismissSession();
        return;
      }

      const action = event.target.closest('[data-home-action]');
      if (action) {
        switch (action.dataset.homeAction) {          case 'search':
            focusSearch();
            return;
          case 'add-folder':
            addFolder();
            return;
          case 'musickit':
            bridge.openMusickit();
            return;
          case 'radio':
            showView('radio');
            return;
          case 'favorites':
            showView('favorites');
            return;
          case 'presets':
            showView('presets');
            return;
          case 'mixes':
            showView('mixes');
            return;
          case 'creator':
            showView('creator');
            return;
          case 'settings':
            showView('settings');
            return;
          case 'refresh':
            if (state.trend === 'releases') loadReleases(true);
            else if (state.trend === 'plugin') loadPluginCharts(true);
            else loadCharts(true);
            return;
          case 'trend-charts':
          case 'trend-releases':
          case 'trend-plugin':
            state.trend = action.dataset.homeAction.slice(6);
            renderHomeCharts();
            return;
          case 'recs':
            loadRecs(true);
            return;
          case 'play-recent':
            if (recentEntries(50).length) playList('recent', 0);
            return;
          case 'open-history':
            showView('history');
            return;
          case 'new-playlist':
            promptNewPlaylist();
            return;
          case 'open-local':
            showView('local');
            return;
          default:
            return;
        }
      }

      const open = event.target.closest('[data-open]');
      if (open) return openService(open.dataset.open);

      const external = event.target.closest('[data-external]');
      if (external) return openExternalService(external.dataset.external);
    });

    $('#view-search').addEventListener('click', (event) => {
      if (event.target.closest('#btn-refresh-search')) {
        const term = state.search.query || state.query;
        fetchCatalog(term);
        if (searchPlugin()) fetchPluginSearch(term);
        return;
      }

      if (event.target.closest('[data-home-action="refresh"]')) {
        loadCharts(true);
        return;
      }

      if (event.target.closest('#btn-musickit-search')) {
        bridge.openMusickit();
        return;
      }

      if (event.target.closest('[data-search-action="plugins"]')) {
        openSettings('plugins');
        return;
      }

      const recent = event.target.closest('[data-recent-search]');
      if (recent) {
        const query = recent.dataset.recentSearch || '';
        const input = $('#global-search');
        if (input) input.value = query;
        buildSearch(query);
        return;
      }
      if (event.target.closest('[data-clear-searches]')) {
        state.searches = [];
        writeJSON(STORAGE.searches, []);
        renderSearchShell();
        return;
      }

      const target = event.target.closest('[data-search-service]');
      if (target) {
        const query = state.search.query || state.query;
        openService(target.dataset.searchService, query ? { query } : {});
      }
    });

    $('#view-favorites').addEventListener('click', (event) => {
      const filter = event.target.closest('[data-fav-filter]');
      if (filter) {
        state.favFilter = filter.dataset.favFilter;
        renderFavorites();
        updatePlayingHighlights();
        return;
      }

      const sort = event.target.closest('[data-fav-sort]');
      if (sort) {
        state.favSort = CMCollection.PLAYLIST_SORTS.includes(sort.dataset.favSort) ? sort.dataset.favSort : 'custom';
        renderFavorites();
        return;
      }

      const action = event.target.closest('[data-fav-action]');
      if (!action) return;

      switch (action.dataset.favAction) {
        case 'play':
          playList('favorites', 0);
          return;
        case 'shuffle':
          playListShuffled('favorites');
          return;
        case 'add-all':
          event.stopPropagation();
          openAddMenu(action, filteredFavorites().slice());
          return;
        case 'recs':
          loadRecs(true);
          return;
        case 'search':
          focusSearch();
          return;
        case 'spotify-import':
          openPlaylistImportDialog();
          return;
        default:
      }
    });

    $('#view-favorites').addEventListener('input', (event) => {
      if (!event.target || event.target.id !== 'fav-search') return;
      state.favQuery = event.target.value.slice(0, 80);
      updateFavoritesRows();
    });

    $('#view-history').addEventListener('input', (event) => {
      if (!event.target || event.target.id !== 'history-filter') return;
      state.historyQuery = event.target.value.slice(0, 80);
      updateHistoryRows();
    });

    $('#view-later').addEventListener('input', (event) => {
      if (!event.target || event.target.id !== 'later-filter') return;
      state.laterQuery = event.target.value.slice(0, 80);
      updateLaterRows();
    });

    $('#view-later').addEventListener('click', (event) => {
      const action = event.target.closest('[data-later-action]');
      if (!action) return;
      switch (action.dataset.laterAction) {
        case 'play':
          playList('later', 0);
          return;
        case 'shuffle':
          playListShuffled('later');
          return;
        case 'search':
          showView('search');
          focusSearch();
          return;
        case 'clear':
          askConfirm({
            title: t('later.clear'),
            text: t('later.clearConfirm'),
            confirm: t('later.clear'),
            danger: true,
          }).then((ok) => {
            if (ok) clearLater();
          });
          return;
        default:
          return;
      }
    });

    $('#view-history').addEventListener('click', (event) => {
      const action = event.target.closest('[data-history-action]');
      if (!action) return;
      switch (action.dataset.historyAction) {
        case 'play':
          playList('historyview', 0);
          return;
        case 'shuffle':
          playListShuffled('historyview');
          return;
        case 'save':
          if (historyEntries().length) promptNewPlaylist(historyEntries().slice());
          return;
        case 'search':
          showView('search');
          focusSearch();
          return;
        case 'clear':
          askConfirm({
            title: t('history.clear'),
            text: t('history.clearConfirm'),
            confirm: t('history.clear'),
            danger: true,
          }).then((ok) => {
            if (ok) clearHistory();
          });
          return;
        default:
          return;
      }
    });

    $('#view-playlist').addEventListener('input', (event) => {
      if (!event.target || event.target.id !== 'pl-filter') return;
      state.playlistQuery = event.target.value.slice(0, 80);
      updatePlaylistRows();
    });

    $('#view-playlist').addEventListener('click', (event) => {
      const sortButton = event.target.closest('[data-pl-sort]');
      if (sortButton) {
        state.settings.playlistSort = sortButton.dataset.plSort;
        saveSettings();
        renderPlaylist();
        return;
      }
      const action = event.target.closest('[data-pl-action]');
      if (!action || !state.currentPlaylist) return;
      const key = `playlist:${state.currentPlaylist}`;

      switch (action.dataset.plAction) {
        case 'play':
          playList(key, 0);
          return;
        case 'shuffle':
          playListShuffled(key);
          return;
        case 'extend':
          extendPlaylist(state.currentPlaylist);
          return;
        case 'share':
          sharePlaylist(state.currentPlaylist);
          return;
        case 'smart-refresh':
          refreshSmartPlaylist(state.currentPlaylist);
          return;
        case 'smart-rules':
          editSmartPlaylist(state.currentPlaylist);
          return;
        case 'rename':
          renamePlaylist(state.currentPlaylist);
          return;
        case 'folder':
          openPlaylistFolderMenu(action);
          return;
        case 'duplicate': {
          const source = playlistById(state.currentPlaylist);
          if (!source) return;
          const base = t('playlist.copyName', { name: source.name });
          const copy = createPlaylist(uniquePlaylistName(base, base));
          if (source.items.length) addToPlaylist(copy.id, source.items.slice());
          toast(t('playlist.duplicated', { name: copy.name }));
          openPlaylist(copy.id);
          return;
        }
        case 'delete':
          deletePlaylist(state.currentPlaylist);
          return;
        case 'search':
          focusSearch();
          return;
        default:
      }
    });

    $('#view-presets').addEventListener('click', (event) => {
      if (event.target.closest('[data-preset-action="streamsafe"]')) {
        setStreamSafe(!streamSafeOn());
        renderPresets();
        return;
      }

      const button = event.target.closest('[data-preset-id]');
      if (button) createPresetPlaylist(button.dataset.presetId, button.dataset.presetKind, button);
    });

    $('#view-radio').addEventListener('click', (event) => {
      const tag = event.target.closest('[data-radio-tag]');
      if (tag) {
        $$('#radio-tags .radio-tag').forEach((chip) => {
          chip.classList.toggle('active', chip === tag);
        });
        const input = $('#radio-search-input');
        if (input) input.value = '';
        loadRadio({ tag: tag.dataset.radioTag, query: '' });
        return;
      }

      if (event.target.closest('#btn-radio-search')) {
        const input = $('#radio-search-input');
        const query = input ? input.value.trim() : '';
        $$('#radio-tags .radio-tag').forEach((chip) => {
          chip.classList.toggle('active', chip.dataset.radioTag === '');
        });
        loadRadio({ query, tag: '' });
        return;
      }

      if (event.target.closest('#btn-radio-retry')) {
        loadRadio({ force: true });
      }
    });

    $('#view-radio').addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.target.id !== 'radio-search-input') return;

      const query = event.target.value.trim();
      $$('#radio-tags .radio-tag').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.radioTag === '');
      });
      loadRadio({ query, tag: '' });
    });

    $('#view-local').addEventListener('click', (event) => {
      if (event.target.closest('#btn-add-folder') || event.target.closest('#btn-empty-add')) {
        addFolder();
        return;
      }
      if (event.target.closest('#btn-clear-lib')) {
        clearLibrary();
        return;
      }
      if (event.target.closest('[data-local-action="shuffle"]')) playListShuffled('local');
    });

    $('#view-settings').addEventListener('click', async (event) => {
      const settingsTabButton = event.target.closest('[data-settings-tab]');
      if (settingsTabButton) {
        settingsTab = settingsTabButton.dataset.settingsTab;
        renderSettings();
        const content = $('#content');
        if (content) content.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (event.target.closest('[data-language-restart]')) {
        const confirmed = await askConfirm({
          title: t('settings.language.restartTitle'),
          message: t('settings.language.restartMessage'),
          confirm: t('settings.language.restartConfirm'),
        });
        if (confirmed) location.reload();
        return;
      }

      const eqAction = event.target.closest('[data-eq-action]');
      if (eqAction) {
        if (eqAction.dataset.eqAction === 'save') await saveCustomEq();
        else if (eqAction.dataset.eqAction === 'delete') await deleteCustomEq();
        return;
      }

      if (event.target.closest('#btn-musickit')) {
        bridge.openMusickit();
        return;
      }

      const remoteAction = event.target.closest('[data-remote-action]');
      if (remoteAction) {
        if (remoteAction.dataset.remoteAction === 'rotate') {
          const confirmed = await askConfirm({
            title: 'Neuen Fernbedienungs-Link erzeugen?',
            message: t('remote.rotateMessage'),
            confirm: 'Neuen Link erzeugen',
          });
          if (!confirmed) return;
          state.remote = await bridge.remoteRotate();
        } else {
          const portInput = $('#opt-remote-port');
          const port = Math.max(1024, Math.min(65535, Math.round(Number(portInput && portInput.value) || 4790)));
          state.remote = await bridge.remoteSet({ enabled: state.remote.enabled, port });
        }
        renderSettings();
        if (state.remote.error) toast(state.remote.error);
        else if (remoteAction.dataset.remoteAction === 'rotate') toast(t('tst.remoteRotated'));
        return;
      }

      const tvPair = event.target.closest('[data-tv-pair]');
      if (tvPair) {
        if (!bridge.tvPairSend) {
          toast('Senden an den Fernseher gibt es nur in der Desktop-App.');
          return;
        }
        const input = $('#tv-pair-url');
        const url = input ? input.value.trim() : '';
        if (!url) {
          toast(t('tst.tvLink'));
          return;
        }
        toast('Wird an den Fernseher gesendet …');
        const result = await bridge.tvPairSend({
          url,
          favorites: state.collection.favorites,
          playlists: state.collection.playlists,
        });
        if (result && result.ok) {
          toast(t('tst.tvConfirm'));
        } else {
          toast((result && result.error) || 'Senden fehlgeschlagen.');
        }
        return;
      }

      const diagnostic = event.target.closest('[data-diagnostic]');
      if (diagnostic) {
        if (diagnostic.dataset.diagnostic === 'issue') {
          bridge.openExternal('https://github.com/BellocccYT/cleanmusic/issues/new');
        } else {
          const text = await bridge.diagnosticCopy();
          const copied = await bridge.copyText(text);
          toast(copied ? 'Diagnose in die Zwischenablage kopiert.' : 'Kopieren fehlgeschlagen.');
        }
        return;
      }

      const startMenu = event.target.closest('[data-startmenu]');
      if (startMenu) {
        const action = startMenu.dataset.startmenu;
        try {
          startMenuState = await bridge.startMenu(action);
          if (action === 'create') {
            toast(t('tst.startMenuCreated'));
            // Windows only pins real entries, so show the file the shell accepts.
            startMenuState = (await bridge.startMenu('reveal')) || startMenuState;
          } else if (action === 'reveal') {
            toast(t('tst.startMenuPinned'));
          } else if (action === 'remove') {
            toast(t('tst.startMenuRemoved'));
          }
        } catch {
          toast(t('tst.startMenuFailed'));
        }
        renderSettings();
        return;
      }

      const pluginSave = event.target.closest('[data-plugin-save]');
      if (pluginSave) {
        savePluginForm(pluginSave.dataset.pluginSave);
        return;
      }

      const lySize = event.target.closest('[data-ly-size]');
      if (lySize) {
        setLyricsOption({ lyricsSize: lySize.dataset.lySize });
        return;
      }
      const lyEffect = event.target.closest('[data-ly-effect]');
      if (lyEffect) {
        const id = lyEffect.dataset.lyEffect;
        guardExtra('lyricsEffect', id, `Songtext-Effekt „${lyEffect.textContent.trim()}“`).then((ok) => {
          if (ok) setLyricsOption({ lyricsEffect: id });
        });
        return;
      }
      const lyAlign = event.target.closest('[data-ly-align]');
      if (lyAlign) {
        setLyricsOption({ lyricsAlign: lyAlign.dataset.lyAlign });
        return;
      }

      const layoutButton = event.target.closest('[data-layout-id]');
      if (layoutButton) {
        setLayout(layoutButton.dataset.layoutId);
        return;
      }

      const bgButton = event.target.closest('[data-bg-id]');
      if (bgButton) {
        const id = bgButton.dataset.bgId;
        guardExtra('background', id, `Hintergrund „${bgButton.textContent.trim()}“`).then((ok) => {
          if (ok) setBackground(id);
        });
        return;
      }

      if (event.target.closest('[data-onboarding]')) {
        openOnboarding();
        return;
      }
      if (event.target.closest('[data-shortcuts]')) {
        showShortcuts();
        return;
      }
      const supportButton = event.target.closest('[data-support]');
      if (supportButton) {
        if (supportButton.dataset.support === 'unlock') askUnlockExtras('');
        else bridge.openExternal(SUPPORT_URL);
        return;
      }

      const updateButton = event.target.closest('[data-update]');
      if (updateButton) {
        onUpdateAction(updateButton.dataset.update);
        return;
      }

      const backup = event.target.closest('[data-backup]');
      if (backup) {
        if (backup.dataset.backup === 'export') exportBackup();
        else if (backup.dataset.backup === 'import') importBackup();
        else if (backup.dataset.backup === 'folder') {
          const folder = await bridge.backupFolderPick();
          if (folder) {
            autoBackup.folder = folder;
            autoBackup.lastAt = 0;
            persistAutoBackup();
            renderSettings();
            if (autoBackup.enabled) runAutoBackupIfDue();
          }
        }
        return;
      }

      const tonePreset = event.target.closest('[data-tone-preset]');
      if (tonePreset) {
        const [bass, treble] = tonePreset.dataset.tonePreset.split(',').map(Number);
        setTone(bass, treble);
        toast(`Klang: ${tonePreset.textContent}`);
        return;
      }

      const dlMode = event.target.closest('[data-dl-mode]');
      if (dlMode) {
        state.settings.downloads = dlMode.dataset.dlMode === 'cutting' ? 'cutting' : 'off';
        saveSettings();
        renderSettings();
        refreshDownloadButtons();
        toast(
          state.settings.downloads === 'cutting'
            ? 'Downloads an – nur freie Dateien aus dem Cutter-Modus'
            : 'Downloads aus'
        );
        return;
      }

      const dlAction = event.target.closest('[data-dl-action]');
      if (dlAction) {
        const action = dlAction.dataset.dlAction;
        if (action === 'pick' && bridge.pluginPickFolder) {
          const picked = await bridge.pluginPickFolder();
          if (picked) {
            state.settings.downloadDir = picked;
            saveSettings();
            syncCreatorDownloadFolder();
            renderSettings();
          }
        } else if (action === 'open' && bridge.cuttingOpenFolder) {
          const error = await bridge.cuttingOpenFolder(state.settings.downloadDir);
          if (error) toast(t('tst.folderFailed', { error }));
        } else if (action === 'reset') {
          state.settings.downloadDir = '';
          saveSettings();
          syncCreatorDownloadFolder();
          renderSettings();
        }
        return;
      }

      const folderButton = event.target.closest('[data-plugin-folder]');
      if (folderButton) {
        const picked = bridge.pluginPickFolder ? await bridge.pluginPickFolder() : null;
        if (picked) savePluginSetting(folderButton.dataset.pluginFolder, folderButton.dataset.field, picked);
        return;
      }

      const themeCard = event.target.closest('[data-theme-id]');
      if (themeCard) {
        const id = themeCard.dataset.themeId;
        const theme = THEMES.find((entry) => entry.id === id);
        guardExtra('theme', id, `Theme „${theme ? theme.name : id}“`).then((ok) => {
          if (ok) setTheme(id);
        });
        return;
      }

      const vizStyle = event.target.closest('[data-viz-style]');
      if (vizStyle) {
        const id = vizStyle.dataset.vizStyle;
        guardExtra('vizStyle', id, `Visualizer-Stil „${vizStyle.textContent.trim()}“`).then((ok) => {
          if (ok) setVisualizerStyle(id);
        });
        return;
      }

      if (event.target.closest('[data-discord-action="save"]')) {
        const input = $('#discord-client-id');
        saveDiscord({ clientId: input ? input.value : '' });
        return;
      }

      const pluginFilter = event.target.closest('[data-plugin-filter]');
      if (pluginFilter) {
        pluginUi.filter = pluginFilter.dataset.pluginFilter || 'all';
        renderPluginList();
        return;
      }

      const pluginExpand = event.target.closest('[data-plugin-expand]');
      if (pluginExpand) {
        const open = !pluginVisible().every(pluginIsOpen);
        pluginVisible().forEach((plugin) => pluginUi.open.set(plugin.id, open));
        renderPluginList();
        return;
      }

      const pluginGlobal = event.target.closest('[data-plugin-global]');
      if (pluginGlobal) {
        if (pluginGlobal.dataset.pluginGlobal === 'open') {
          const result = await bridge.pluginOpenFolder();
          if (result && result.error) toast(t('tst.folderFailed', { error: result.error }));
        } else if (pluginGlobal.dataset.pluginGlobal === 'add') {
          await handlePluginImport(await bridge.pluginAddFile());
        } else if (pluginGlobal.dataset.pluginGlobal === 'refresh') {
          refreshPlugins(true);
        }
        return;
      }

      const pluginAction = event.target.closest('[data-plugin-action]');
      if (pluginAction) {
        runPluginAction(pluginAction.dataset.pluginId, pluginAction.dataset.pluginAction);
        return;
      }

      const clear = event.target.closest('[data-clear]');
      if (clear) {
        const service = serviceById(clear.dataset.clear);
        const done = await bridge.clearServiceData(clear.dataset.clear);
        toast(done ? t('tst.serviceReset', { service: service ? service.name : t('tst.service') }) : t('tst.resetFailed'));
      }
    });

    $('#view-settings').addEventListener('input', (event) => {
      if (event.target.id === 'plugin-filter') {
        pluginUi.query = event.target.value;
        renderPluginList();
        return;
      }
      if (event.target.id === 'opt-bass') setTone(Number(event.target.value), undefined);
      else if (event.target.id === 'opt-treble') setTone(undefined, Number(event.target.value));
      const band = event.target.closest('[data-eq-band]');
      if (band) {
        const index = Number(band.dataset.eqBand);
        eqState.gains[index] = Math.max(-12, Math.min(12, Number(band.value) || 0));
        if (EQ_PRESETS.some((preset) => preset.id === eqState.preset)) eqState.preset = 'custom';
        const label = $(`[data-eq-value="${index}"]`);
        if (label) label.textContent = `${eqState.gains[index]} dB`;
        persistEq();
        applyVolume();
        drawEqCurve();
      }
    });

    // <details> does not bubble its toggle event – capture it on the view.
    $('#view-settings').addEventListener(
      'toggle',
      (event) => {
        const more = event.target && event.target.closest ? event.target.closest('details[data-plugin-more]') : null;
        if (more) pluginUi.open.set(more.dataset.pluginMore, more.open);
      },
      true
    );

    $('#view-settings').addEventListener('change', async (event) => {
      if (event.target.id === 'opt-language') {
        state.settings.language = CMI18n.normalize(event.target.value);
        saveSettings();
        if (bridge.setLanguage) bridge.setLanguage(state.settings.language).catch(() => {});
        toast(t('settings.language.saved'));
        return;
      }

      if (event.target.id === 'opt-system') {
        state.settings.systemBrowser = event.target.checked;
        saveSettings();
        updateStatusChips();
        toast(event.target.checked ? t('tst.servicesBrowser') : t('tst.servicesEmbedded'));
        return;
      }

      if (event.target.id === 'opt-eq-enabled') {
        eqState.enabled = event.target.checked;
        persistEq();
        applyVolume();
        syncDiagnosticState();
        toast(eqState.enabled ? '10-Band-Equalizer eingeschaltet.' : 'Equalizer ausgeschaltet.');
        renderSettings();
        return;
      }

      if (event.target.id === 'opt-auto-backup') {
        autoBackup.enabled = event.target.checked;
        persistAutoBackup();
        if (autoBackup.enabled && !autoBackup.folder) {
          event.target.checked = false;
          autoBackup.enabled = false;
          persistAutoBackup();
          toast(t('tst.backupPickFolder'));
        } else if (autoBackup.enabled) {
          runAutoBackupIfDue(true);
          toast(t('tst.backupOn'));
        } else toast(t('tst.backupOff'));
        renderSettings();
        return;
      }

      if (event.target.id === 'opt-eq-preset') {
        selectEqPreset(event.target.value);
        return;
      }

      const pluginSetting = event.target.closest('[data-plugin-setting]');
      if (pluginSetting) {
        const type = pluginSetting.dataset.type;
        const value =
          type === 'toggle' ? pluginSetting.checked : type === 'number' ? Number(pluginSetting.value) : pluginSetting.value;
        savePluginSetting(pluginSetting.dataset.pluginSetting, pluginSetting.dataset.field, value);
        return;
      }

      const pluginToggle = event.target.closest('[data-plugin-toggle]');
      if (pluginToggle) {
        setPluginEnabled(pluginToggle.dataset.pluginToggle, pluginToggle.checked);
        return;
      }

      if (event.target.id === 'opt-performance') {
        setPerformance(event.target.value);
        return;
      }

      if (event.target.id === 'opt-fs-viz') {
        setFullscreenVisualizer(event.target.checked);
        return;
      }

      if (event.target.id === 'opt-viz') {
        setVisualizerEnabled(event.target.checked);
        renderSettings();
        syncFullscreen();
        return;
      }

      if (event.target.id === 'opt-autoplay') {
        setAutoplay(event.target.checked);
        return;
      }

      if (event.target.id === 'opt-markai') {
        state.settings.markAi = event.target.checked;
        saveSettings();
        toast(event.target.checked ? 'KI-Songs werden markiert' : 'KI-Markierung aus');
        return;
      }

      if (event.target.id === 'opt-bg-motion') {
        state.settings.bgMotion = event.target.checked;
        saveSettings();
        syncVisualizerEngine();
        applyBackground();
        return;
      }

      if (event.target.id === 'opt-bg-pulse') {
        state.settings.bgPulse = event.target.checked;
        saveSettings();
        syncVisualizerEngine();
        syncLiveBackground();
        if (!state.settings.bgPulse && window.CMLiveBackground) window.CMLiveBackground.setBeat(0);
        return;
      }

      if (event.target.id === 'opt-bg-battery') {
        state.settings.bgBatteryStop = event.target.checked;
        saveSettings();
        syncLiveBackground();
        return;
      }

      if (event.target.id === 'opt-fs-background') {
        setFullscreenBackground(event.target.value);
        return;
      }

      if (event.target.id === 'opt-bg-pulse') {
        state.settings.bgPulse = event.target.checked;
        saveSettings();
        syncVisualizerEngine();
        syncLiveBackground();
        if (!state.settings.bgPulse && window.CMLiveBackground) window.CMLiveBackground.setBeat(0);
        return;
      }

      if (event.target.id === 'opt-bg-battery') {
        state.settings.bgBatteryStop = event.target.checked;
        saveSettings();
        syncLiveBackground();
        return;
      }

      if (event.target.id === 'opt-fs-background') {
        setFullscreenBackground(event.target.value);
        return;
      }

      if (event.target.id === 'opt-streamsafe') {
        setStreamSafe(event.target.checked);
        return;
      }

      if (event.target.id === 'opt-lyrics') {
        toggleLyrics(event.target.checked);
        return;
      }

      if (event.target.id === 'opt-vinyl') {
        setVinyl(event.target.checked);
        return;
      }

      if (event.target.id === 'opt-float-player') {
        applyPlayerFloat(event.target.checked);
        return;
      }

      if (event.target.id === 'opt-ly-offset') {
        state.settings.lyricsOffset = Math.round(Number(event.target.value) * 10) / 10 || 0;
        saveSettings();
        const label = $('#ly-offset-value');
        if (label) label.textContent = offsetLabel();
        renderLyrics();
        return;
      }

      if (['opt-ly-scroll', 'opt-ly-dim', 'opt-ly-focus', 'opt-ly-heart'].includes(event.target.id)) {
        const key = { 'opt-ly-scroll': 'lyricsScroll', 'opt-ly-dim': 'lyricsDim', 'opt-ly-focus': 'lyricsFocus', 'opt-ly-heart': 'lyricsHeart' }[event.target.id];
        state.settings[key] = event.target.checked;
        saveSettings();
        renderLyrics();
        return;
      }

      if (event.target.id === 'opt-transition') {
        state.settings.transition = event.target.value;
        saveSettings();
        if (state.settings.transition !== 'crossfade') stopGhost();
        renderSettings();
        toast(
          state.settings.transition === 'crossfade'
            ? t('settings.transitionCrossfade', { secs: crossfadeSecs() })
            : state.settings.transition === 'gapless'
              ? t('settings.transitionGapless')
              : t('settings.transitionOff')
        );
        return;
      }

      if (event.target.id === 'opt-crossfade') {
        state.settings.crossfadeSecs = Number(event.target.value) || 6;
        saveSettings();
        const label = $('#crossfade-value');
        if (label) label.textContent = `${crossfadeSecs()} s`;
        return;
      }

      if (event.target.id === 'opt-update') {
        if (bridge.updateSet) {
          bridge
            .updateSet({ auto: event.target.checked })
            .then(onUpdateState)
            .catch(() => {});
        }
        toast(event.target.checked ? 'Sucht beim Start nach Updates' : 'Keine automatische Update-Suche');
        return;
      }

      if (event.target.id === 'opt-tray') {
        const wanted = event.target.checked;
        (bridge.traySet ? bridge.traySet({ closeToTray: wanted }) : Promise.resolve({ closeToTray: false }))
          .then((result) => {
            state.closeToTray = Boolean(result && result.closeToTray);
            toast(state.closeToTray ? t('tst.closeTray') : t('tst.closeQuit'));
          })
          .catch(() => {});
        return;
      }

      if (event.target.id === 'opt-taskbar') {
        const result = await bridge.taskbarSet({ progress: event.target.checked });
        state.taskbarProgress = Boolean(result && result.progress);
        return;
      }

      if (event.target.id === 'opt-remote') {
        const portInput = $('#opt-remote-port');
        const port = Math.max(1024, Math.min(65535, Math.round(Number(portInput && portInput.value) || 4790)));
        state.remote = await bridge.remoteSet({ enabled: event.target.checked, port });
        renderSettings();
        toast(state.remote.error || (state.remote.enabled ? 'Fernbedienung aktiv – nur im privaten WLAN verwenden.' : 'Fernbedienung ausgeschaltet.'));
        return;
      }

      if (event.target.id === 'opt-global-shortcuts') {
        state.globalShortcuts = await bridge.shortcutsSet({ enabled: event.target.checked });
        if (state.globalShortcuts.conflict) toast(t('tst.shortcutConflict', { name: state.globalShortcuts.conflict }));
        else toast(state.globalShortcuts.enabled ? t('tst.shortcutsOn') : t('tst.shortcutsOff'));
        renderSettings();
        return;
      }

      if (event.target.id === 'opt-login') {
        const result = await bridge.loginSet({ enabled: event.target.checked });
        state.startOnLogin = Boolean(result && result.enabled);
        if (!result || !result.supported) toast(t('tst.autostartPacked'));
        else toast(state.startOnLogin ? t('tst.autostartOn') : t('tst.autostartOff'));
        return;
      }

      if (event.target.id === 'opt-normalize' || event.target.id === 'opt-boost') {
        const boost = event.target.id === 'opt-boost';
        state.settings[boost ? 'volumeBoost' : 'normalize'] = event.target.checked;
        saveSettings();
        if (vol.level > maxVolume()) vol.level = CMVolume.clampLevel(vol.level, maxVolume());
        applyVolume();
        persistVolume();
        toast(
          boost
            ? event.target.checked
              ? t('settings.boostOn')
              : t('settings.boostOff')
            : event.target.checked
              ? t('settings.levellerOn')
              : t('settings.levellerOff')
        );
        return;
      }

      if (event.target.id === 'opt-cover-accent') {
        state.settings.coverAccent = event.target.checked;
        saveSettings();
        applyAccent();
        toast(event.target.checked ? 'Akzentfarbe folgt dem Cover' : 'Akzentfarbe vom Theme');
        return;
      }

      if (event.target.id === 'opt-mini-viz') {
        state.settings.miniViz = event.target.checked;
        saveSettings();
        applyVisualizerVisibility();
        return;
      }

      if (event.target.id === 'opt-discord') {
        const input = $('#discord-client-id');
        saveDiscord({ enabled: event.target.checked, clientId: input ? input.value : undefined });
        return;
      }

      if (event.target.id === 'opt-discord-art') {
        saveDiscord({ showArtwork: event.target.checked });
        return;
      }
      if (event.target.id === 'opt-discord-share') {
        saveDiscord({ shareButton: event.target.checked });
        pushPresence(true);
        return;
      }

      if (event.target.id === 'opt-full-tracks') {
        state.settings.fullTracks = event.target.checked;
        saveSettings();
        onPluginsChanged();
        toast(event.target.checked ? 'Vorschauen laufen als volle Titel' : 'Vorschauen bleiben 30 Sekunden');
      }
    });

    $('#service-banner').addEventListener('click', (event) => {
      const service = serviceById($('#service-banner').dataset.service);
      if (event.target.closest('[data-banner-close]')) return hideServiceBanner();
      if (event.target.closest('[data-banner-external]') && service) return openExternalService(service.id);
      if (event.target.closest('[data-banner-reload]') && service) {
        const view = state.views.get(service.id);
        if (view) {
          hideServiceBanner();
          Promise.resolve(view.reload()).catch(() => {});
        }
      }
      return undefined;
    });

    $('#view-settings').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.id === 'discord-client-id') {
        event.preventDefault();
        saveDiscord({ clientId: event.target.value });
      }
    });

    // Cutter mode
    $('#view-creator').addEventListener('click', async (event) => {
      const clipRemove = event.target.closest('[data-clip-remove]');
      if (clipRemove) {
        const project = activeCutProject();
        const index = Number(clipRemove.dataset.clipRemove);
        if (project && project.clips[index]) {
          project.clips.splice(index, 1);
          persistCutProjects();
          renderCredits();
        }
        return;
      }
      const clipMove = event.target.closest('[data-clip-move]');
      if (clipMove) {
        const project = activeCutProject();
        const [at, direction] = String(clipMove.dataset.clipMove).split(':');
        const index = Number(at);
        const other = direction === 'up' ? index - 1 : index + 1;
        if (project && project.clips[index] && project.clips[other]) {
          const [clip] = project.clips.splice(index, 1);
          project.clips.splice(other, 0, clip);
          persistCutProjects();
          renderCredits();
        }
        return;
      }
      const projectAction = event.target.closest('[data-project-action]');
      if (projectAction) {
        const project = activeCutProject();
        switch (projectAction.dataset.projectAction) {
          case 'new': await createCutProject(); return;
          case 'preview': previewToggle(); return;
          case 'export': exportProject(); return;
          case 'copy': {
            if (!project) return;
            const ok = await bridge.copyText(projectCreditsText(project));
            toast(ok ? 'Projekt-Credits kopiert.' : 'Kopieren fehlgeschlagen.');
            return;
          }
          case 'save': await saveCutProjectCredits(); return;
          case 'delete':
            if (!project || !(await askConfirm({ title: t('studio.deleteTitle'), message: t('studio.deleteMessage', { name: project.name }), confirm: t('eq.delete'), danger: true }))) return;
            cutProjects.projects = cutProjects.projects.filter((entry) => entry.id !== project.id);
            cutProjects.active = null;
            persistCutProjects();
            renderCredits();
            return;
          default: return;
        }
      }
      const creatorService = event.target.closest('[data-creator-service]');
      if (creatorService) {
        openService(creatorService.dataset.creatorService);
        return;
      }

      const aboReveal = event.target.closest('[data-abo-reveal]');
      if (aboReveal && bridge.cuttingReveal) {
        bridge.cuttingReveal(aboReveal.dataset.aboReveal).then((ok) => {
          if (!ok) {
            toast('Datei nicht mehr da.');
            checkCreatorDownloads();
          }
        });
        return;
      }

      const tab = event.target.closest('[data-creator-tab]');
      if (tab) {
        state.creator.tab = tab.dataset.creatorTab;
        renderCreator();
        loadCreator();
        return;
      }

      const category = event.target.closest('[data-creator-cat]');
      if (category) {
        const current = creatorTab();
        state.creator.category[current.id] = category.dataset.creatorCat;
        if (current.search) state.creator.query[current.id] = '';
        renderCreator();
        loadCreator();
        return;
      }

      const remove = event.target.closest('[data-credit-remove]');
      if (remove) {
        state.credits.splice(Number(remove.dataset.creditRemove), 1);
        persistCredits();
        renderCredits();
        return;
      }

      const action = event.target.closest('[data-creator-action]');
      if (!action) return;

      switch (action.dataset.creatorAction) {
        case 'search':
          submitCreatorSearch();
          return;
        case 'more':
          loadCreator({ more: true });
          return;
        case 'retry':
          loadCreator({ force: true });
          return;
        case 'play-all':
          playList('creator', 0);
          return;
        case 'copy-credits':
          copyAllCredits();
          return;
        case 'save-credits':
          saveCredits();
          return;
        case 'clear-credits':
          state.credits = [];
          persistCredits();
          renderCredits();
          return;
        case 'fullscreen':
          openFullscreen();
          return;
        default:
      }
    });

    $('#view-creator').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.id === 'creator-search-input') {
        event.preventDefault();
        submitCreatorSearch();
      }
    });

    $('#view-creator').addEventListener('change', (event) => {
      if (event.target.id !== 'cut-project-select') return;
      cutProjects.active = event.target.value || null;
      persistCutProjects();
      renderCredits();
    });

    // Fullscreen player
    $('#btn-fullscreen').addEventListener('click', () => toggleFullscreen());

    // Clicking the cover or the title opens the large "now playing" view – the
    // same as the button and the F key.
    const openFromPlayer = () => {
      if ($('#fullscreen').hidden) openFullscreen();
    };
    ['#np-art', '#np-title'].forEach((selector) => {
      const el = $(selector);
      if (!el) return;
      el.addEventListener('click', openFromPlayer);
    });
    const art = $('#np-art');
    if (art) {
      art.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openFromPlayer();
        }
      });
    }
    $('#np-art').addEventListener('dblclick', () => openFullscreen());

    const fullscreen = $('#fullscreen');
    // Chromium fires mousemove when the content under a resting pointer changes
    // (every lyric frame) – only a real pointer move brings the controls back.
    let fsPointer = '';
    fullscreen.addEventListener('mousemove', (event) => {
      const at = `${event.screenX},${event.screenY}`;
      if (at === fsPointer) return;
      fsPointer = at;
      fsActivity();
    });
    fullscreen.addEventListener('change', (event) => {
      if (event.target.id === 'fs-background-mode') setFullscreenBackground(event.target.value);
    });
    fullscreen.addEventListener('click', (event) => {
      fsActivity();

      const queued = event.target.closest('[data-fs-queue]');
      if (queued) {
        playFromQueue(Number(queued.dataset.fsQueue));
        return;
      }

      const style = event.target.closest('[data-fs-style]');
      if (style) {
        const id = style.dataset.fsStyle;
        guardExtra('vizStyle', id, `Visualizer-Stil „${style.textContent.trim()}“`).then((ok) => {
          if (ok) setVisualizerStyle(id);
        });
        return;
      }

      const act = event.target.closest('[data-fs-act]');
      if (!act) return;

      switch (act.dataset.fsAct) {
        case 'close':
          closeFullscreen();
          return;
        case 'lyrics':
          toggleLyrics();
          act.blur();
          return;
        case 'vinyl':
          setVinyl(!state.settings.vinyl);
          act.blur();
          return;
        case 'play':
          $('#btn-play').click();
          return;
        case 'prev':
          $('#btn-prev').click();
          return;
        case 'next':
          $('#btn-next').click();
          return;
        case 'shuffle':
          $('#btn-shuffle').click();
          return;
        case 'repeat':
          $('#btn-repeat').click();
          return;
        case 'fav':
          toggleFavorite(currentItem());
          syncFullscreen();
          return;
        case 'add': {
          event.stopPropagation();
          const item = currentItem();
          if (item) openAddMenu(act, [item]);
          return;
        }
        default:
      }
    });

    $('#fs-seek').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      if (Number.isFinite(value)) audio.currentTime = value;
      updateFsProgress();
    });

    $('#fs-volume').addEventListener('input', (event) => setVolume(Number(event.target.value)));
    $('#fs-volume').addEventListener('wheel', onVolumeWheel, { passive: false });
    $('#fs-mute').addEventListener('click', () => setMuted(!vol.muted));

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && state.fullscreen) closeFullscreen();
    });

    // Player shortcuts: F everywhere, the rest while the fullscreen player is open.
    document.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!$('#dialog').hidden) return;
      const typing = event.target.closest && event.target.closest('input, textarea, select, [contenteditable]');
      if (typing && event.target.type !== 'range') return;

      const key = event.key;
      if (key === ' ') {
        const el = event.target;
        if (el && el.closest && el.closest('button, a, input, textarea, select, [contenteditable], [role="button"], summary')) return;
        event.preventDefault();
        $('#btn-play').click();
        return;
      }
      if (key === 'l' || key === 'L') {
        const item = currentItem();
        if (item) {
          event.preventDefault();
          toggleFavorite(item);
        }
        return;
      }
      if (key === '?' || key === 'F1') {
        event.preventDefault();
        showShortcuts();
        return;
      }
      if (key === 'f' || key === 'F') {
        event.preventDefault();
        toggleFullscreen();
        return;
      }
      if (key === 'm' || key === 'M') {
        event.preventDefault();
        setMuted(!vol.muted);
        return;
      }
      if (key === '+' || key === '-') {
        event.preventDefault();
        nudgeVolume(key === '+' ? 0.05 : -0.05);
        return;
      }

      if (!state.fullscreen) return;
      fsActivity();

      switch (key) {
        case ' ':
        case 'k':
          event.preventDefault();
          $('#btn-play').click();
          return;
        case 'ArrowRight':
          event.preventDefault();
          if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
          return;
        case 'ArrowLeft':
          event.preventDefault();
          if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, audio.currentTime - 5);
          return;
        case 'ArrowUp':
        case 'ArrowDown': {
          event.preventDefault();
          nudgeVolume(key === 'ArrowUp' ? 0.05 : -0.05);
          return;
        }
        case 'n':
        case 'N':
          stepQueue(1);
          return;
        case 'p':
        case 'P':
          $('#btn-prev').click();
          return;
        case 'Escape':
          closeFullscreen();
          return;
        default:
      }
    });

    wireDragAndDrop();
  }

  /* ---------------------------------------------------------------- *
   * Boot
   * ---------------------------------------------------------------- */

  function init() {
    CMI18n.setLang(state.settings.language);
    // The main process shows its own dialogs, tray and notifications; keep it
    // in sync (and in cleanmusic-config.json for the next start).
    if (bridge.setLanguage) bridge.setLanguage(state.settings.language).catch(() => {});
    CMI18n.applyStatic();
    applyTheme();
    applyBackground();
    applyLayout();
    window.addEventListener('error', (event) => {
      console.error(`Renderer error: ${event.message}`);
      bridge.diagnosticError(`window.onerror: ${event.message || 'Unbekannter Fehler'} (${event.filename || ''}:${event.lineno || 0})`);
    });
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason && (event.reason.stack || event.reason.message) || event.reason || 'Unbekannter Promise-Fehler';
      bridge.diagnosticError(`unhandledrejection: ${String(reason)}`);
    });

    restoreLibrary();
    buildSidebar();
    buildHome();
    buildSearch('');
    buildRadio();
    renderLocal();
    renderFavorites();
    supporterState();
    checkTrialReset(Date.now(), true);
    renderSettings();
    initSocial();
    applyNavLayout(state.settings.navLayout, { save: false });
    applyPlayerFloat(state.settings.playerFloat, { save: false, render: false });
    wireNavLayout();
    wireUpdateNotice();
    wireCommandPalette();
    wireSelection();
    wirePlayer();
    wireQueuePanel();
    wireOnboarding();
    wireSupport();
    wireLocalExtras();
    wireArtistPage();
    wireCutterExtras();
    wireDownloadsView();
    wireLyricsTools();
    wireLyricPicker();
    wireVinyl();
    wireReview();
    wireGlobal();

    // Visualizer: analyses the <audio> element, draws in the player bar
    // and in the fullscreen player; the cover pulses with the bass.
    const viz = window.CMVisualizer;
    viz.attach(audio);
    viz.register($('#mini-viz'), { mini: true });
    viz.register($('#fs-viz'), { style: state.settings.vizStyle, anchor: $('#fs-cover') });
    applyPerformance();
    let lastBackgroundPulse = 0;
    viz.onFrame((energy) => {
      const motionAllowed = state.settings.bgMotion !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (state.fullscreen) {
        $('#fs-cover').style.setProperty('--beat', motionAllowed ? energy.toFixed(3) : '0');
        const backdrop = $('#fs-bg-img');
        if (backdrop && state.settings.fsBackground === 'cover-moving' && motionAllowed) {
          const pulse = Math.max(0, Math.min(1, energy));
          backdrop.style.filter = `blur(80px) saturate(${1.7 + pulse * 0.12}) brightness(${0.42 + pulse * 0.06}) hue-rotate(${pulse * 8}deg)`;
        } else if (backdrop) backdrop.style.filter = '';
      }
      const now = performance.now();
      if (now - lastBackgroundPulse < 1000 / 30) return;
      lastBackgroundPulse = now;
      const beat = motionAllowed && state.settings.bgPulse && !audio.paused && viz.level ? viz.level() : 0;
      if (window.CMLiveBackground) window.CMLiveBackground.setBeat(beat);
    });
    syncVisualizerEngine();
    document.addEventListener('visibilitychange', syncVisualizerEngine);
    applyVisualizerVisibility();
    applyVolume();
    syncDiagnosticState();
    setTimeout(reportMigrations, 1500);
    setTimeout(refreshDailyRecipes, 5000);
    setInterval(refreshDailyRecipes, 60 * 60 * 1000);

    // Plugins (API v2): player events, commands, messages.
    ['play', 'pause', 'ended', 'seeked', 'loadedmetadata', 'emptied'].forEach((name) =>
      audio.addEventListener(name, () => pushPlayerState())
    );
    audio.addEventListener('timeupdate', () => {
      if (Date.now() - playerStateAt > 900) pushPlayerState();
      trackListening();
    });
    audio.addEventListener('pause', () => {
      listen.last = 0;
    });
    if (bridge.onPlayerCommand) bridge.onPlayerCommand(onPlayerCommand);
    if (bridge.onVisualizerWatch) bridge.onVisualizerWatch(setVisualizerWatch);
    wireMediaSession();
    if (bridge.onPluginNotify) {
      bridge.onPluginNotify((message) => {
        if (message && message.text) toast(`${message.name}: ${message.text}`);
      });
    }
    if (bridge.onPluginsChanged) bridge.onPluginsChanged(() => refreshPlugins(false));
    if (bridge.onStageScene) bridge.onStageScene(applyStageScene);
    if (bridge.stageGet) bridge.stageGet().then(applyStageScene).catch(() => {});
    if (bridge.onMediaRedirect) bridge.onMediaRedirect(onMediaRedirectEvent);
    if (window.CMVisualizer && typeof window.CMVisualizer.onRestricted === 'function') {
      window.CMVisualizer.onRestricted(() => {
        pullMediaRedirect().catch(() => {});
      });
    }

    if (bridge.onUpdateState) bridge.onUpdateState(onUpdateState);
    if (bridge.updateGet) bridge.updateGet().then(onUpdateState).catch(() => {});
    $('#update-card').addEventListener('click', (event) => {
      const button = event.target.closest('[data-update]');
      if (button) onUpdateAction(button.dataset.update);
    });

    if (bridge.trayGet) {
      bridge
        .trayGet()
        .then((result) => {
          state.closeToTray = Boolean(result && result.closeToTray);
          renderSettings();
        })
        .catch(() => {});
    }

    Promise.all([
      bridge.remoteGet().catch(() => null),
      bridge.taskbarGet().catch(() => null),
      bridge.shortcutsGet().catch(() => null),
      bridge.loginGet().catch(() => null),
      bridge.liveBgGet().catch(() => null),
    ]).then(([remote, taskbar, shortcuts, login, liveBg]) => {
      if (remote) state.remote = remote;
      if (taskbar) state.taskbarProgress = Boolean(taskbar.progress);
      if (shortcuts) state.globalShortcuts = Object.assign(state.globalShortcuts, shortcuts);
      if (login) state.startOnLogin = Boolean(login.enabled);
      if (liveBg) {
        customBg = { url: liveBg.url || '', kind: liveBg.kind || '' };
        if (liveBg.missing && state.settings.background === 'custom') {
          state.settings.background = 'none';
          saveSettings();
          applyBackground();
          toast(t('tst.backgroundMissing'));
        } else if (state.settings.background === 'custom') applyBackground();
      }
      renderSettings();
    });

    if (bridge.cuttingDefaultFolder) {
      bridge
        .cuttingDefaultFolder()
        .then((folder) => {
          state.downloadDefault = folder;
          renderSettings();
        })
        .catch(() => {});
    }
    checkDownloads();
    syncCreatorDownloadFolder();
    checkCreatorDownloads();
    if (bridge.onCreatorDownload) bridge.onCreatorDownload(onCreatorDownload);

    bridge.onDiscordStatus((status) => {
      state.discord.status = status || {};
      renderDiscordStatus();
    });
    loadDiscord();

    showView('home');
    setTransportEnabled(false);
    updateNowPlayingActions();
    updateMuteIcon();

    bridge
      .getInfo()
      .then((info) => {
        state.info = info;
        renderSettings();
        updateStatusChips();
        startupGuide();
        startAutoBackupSchedule();
      })
      .catch(() => {});

    refreshPlugins(false);
  }

  // Small debug surface (also used by the smoke test).
  window.CleanMusic = {
    openService,
    showView,
    openSettings,
    search: (query) => buildSearch(query),
    playList,
    // Smoke only: fill "Continue listening" with two long local files, check
    // the cards/progress and restore the real list.
    resumeDemo: () => {
      if (!window.CMResume) return { error: 'CMResume fehlt' };
      const keep = state.resume;
      const now = Date.now();
      const make = (id, title, minutes) => ({
        id,
        kind: 'local',
        title,
        artist: 'Smoke',
        url: `file:///C:/smoke/${id}.mp3`,
        duration: minutes * 60,
      });
      const long = make('local:demo-a', 'Langer Smoke-Mix', 90);
      const short = make('local:demo-b', 'Kurzes Hörspiel', 45);
      state.resume = [
        { entry: short, pos: 900, duration: 45 * 60, at: now },
        { entry: long, pos: 1800, duration: 90 * 60, at: now - 1000 },
      ];
      renderHomeResume();
      const section = $('#home-resume-section');
      const cards = document.querySelectorAll('#home-resume .resume-card').length;
      const bar = document.querySelector('[data-resume-bar="local:demo-a"] i');
      const result = {
        cards,
        hidden: Boolean(section && section.hidden),
        width: bar ? String(bar.style.width) : '',
        point: window.CMResume.pointFor(state.resume, long, 90 * 60),
        shortPoint: window.CMResume.pointFor(state.resume, { ...long, id: 'local:demo-c' }, 1800),
        listEntry: listEntries('resume').length,
      };
      state.resume = keep;
      renderHomeResume();
      return result;
    },
    openPlaylist,
    shareCurrent: () => shareEntry(currentItem()),
    // Smoke only: play a URL as a normal catalogue preview entry, so the
    // diagnosis can see a failing media request and a playback problem.
    diagnosticPlay: (url, meta = {}) => {
      // A direct stream, not a catalogue preview: with a match plugin active a
      // preview would be re-resolved and the smoke would never reach the URL.
      // meta (title/artist/artwork) only for screenshots with real lyrics.
      const entry = CMEntries.openverseEntry({
        id: `diagnostic:${Date.now()}`,
        title: String((meta && meta.title) || 'Diagnose-Smoke'),
        artist: String((meta && meta.artist) || ''),
        artwork: String((meta && meta.artwork) || ''),
        url: String(url || ''),
        sourceLabel: 'Diagnose',
      });
      state.sharedList = [entry];
      playList('shared', 0);
      return entry.id;
    },
    // Smoke only: switch the redirect event off / run the second path by hand.
    redirectPush: (on) => {
      redirectFollow.push = on !== false;
      return redirectFollow.push;
    },
    pullMediaRedirect: () => pullMediaRedirect(),
    toggleFavoriteAt: (key, index) => toggleFavorite(entryAt(key, index)),
    createPlaylist: (name) => createPlaylist(name).id,
    matchKey: (entry) => matchKey(entry || {}),
    // Smart playlists (smoke + manual verification)
    smartPlaylist: (name, rules) => {
      const playlist = createPlaylist(name, '', rules);
      rebuildSmartPlaylist(playlist, { quiet: true });
      onCollectionChanged({ playlists: true });
      return { id: playlist.id, count: playlist.items.length };
    },
    smartPlaylistInfo: (id) => {
      const playlist = playlistById(id);
      if (!playlist) return null;
      return {
        id: playlist.id,
        name: playlist.name,
        smart: playlist.smart,
        count: playlist.items.length,
        titles: playlist.items.map((entry) => entry.title),
        uniqueIds: new Set(playlist.items.map((entry) => entry.id)).size,
        uniqueKeys: new Set(playlist.items.map((entry) => smartKey(entry))).size,
        allValid: playlist.items.every(validEntry),
      };
    },
    smartPlaylistRebuild: (id) => rebuildSmartPlaylist(playlistById(id), { quiet: true }),
    refreshDailyRecipes: () => refreshDailyRecipes(),
    mixRecipe: (id) => {
      const playlist = saveMixAsRecipe(id);
      return playlist ? { id: playlist.id, name: playlist.name, smart: playlist.smart, count: playlist.items.length } : null;
    },
    groupState: () => ({ name: group.name, members: Object.keys(group.members).length, card: ownWeekCard() }),
    groupImport: (code, options) => importGroupLink(code, options),
    playlistShare: (id) => sharePlaylist(id),
    supporterState: () => Object.assign({}, supporterState()),
    supporterSet: (unlocked) => {
      if (unlocked && typeof unlocked === 'object') setSupporter(Object.assign({}, unlocked));
      else setSupporter(unlocked ? window.CMSupporter.unlock('code', Date.now(), supporterState()) : Object.assign({}, supporterState(), { unlocked: false, how: '', at: 0 }));
      return Object.assign({}, supporter);
    },
    supporterCheckTrial: (now) => ({ reset: checkTrialReset(now), notice: checkTrialNotice() }),
    supportCard: () => ({ hidden: $('#support-card').hidden, kind: $('#support-card').dataset.kind || '', text: $('#support-card').textContent.replace(/\s+/g, ' ').trim() }),
    supportCardClose: () => hideSupportCard(),
    kofiHint: (options) => maybeKofiHint(Object.assign({ force: true }, options)),
    kofiHintState: () => readJSON(STORAGE.kofiHint, null),
    kofiHintReset: () => { try { localStorage.removeItem(STORAGE.kofiHint); } catch { /* egal */ } },
    supporterExtras: (patch) => {
      if (patch && patch.theme) setTheme(patch.theme);
      if (patch && patch.background) setBackground(patch.background);
      if (patch && patch.lyricsEffect) setLyricsOption({ lyricsEffect: patch.lyricsEffect });
      if (patch && patch.vizStyle) {
        state.settings.vizStyle = patch.vizStyle;
        saveSettings();
      }
      const s = state.settings;
      return { theme: s.theme, background: s.background, lyricsEffect: s.lyricsEffect, vizStyle: s.vizStyle };
    },
    extraLocked: (kind, id) => extraLocked(kind, id),
    playlistImportLink: (code, options) => importPlaylistLink(code, options),
    // Social (Weg B) – smoke + manual checks
    socialServer: (url) => saveSocialServer(url),
    socialEnable: () => enableSocial({ confirm: true }),
    socialState: () => JSON.parse(JSON.stringify({
      local: socialLocal,
      info: socialRt.info,
      me: socialRt.me,
      friends: socialRt.friends,
      reactions: socialRt.reactions,
      blocked: socialRt.blocked,
      requests: socialRt.requests,
      sent: socialRt.sent,
      features: socialRt.features,
      notes: socialRt.notes,
      groups: socialRt.groups,
      code: socialRt.code ? { code: socialRt.code.code, link: socialRt.code.link, qr: Boolean(socialRt.code.qr) } : null,
    })),
    socialRefresh: () => refreshFriends({ quiet: true }),
    socialTick: () => socialTick(),
    socialName: (name) => saveSocialName(name),
    socialRandomName: () => randomSocialName(),
    socialShowActivity: (on) => setShowActivity(on),
    socialCode: () => createFriendCode(),
    socialRedeem: (code) => redeemFriendCode(code, { confirm: true }),
    socialFriendLink: (code) => importFriendLink(code, { confirm: true }),
    socialPlay: (id) => playFriend(id),
    socialReact: (id, emoji) => reactToFriend(id, emoji),
    socialBlock: (id) => blockFriend(id, { confirm: true }),
    socialUnblock: (id) => unblockFriend(id),
    socialReport: (id, reason) => reportFriend(id, { reason, block: false }),
    socialRemove: (id) => removeFriend(id, { confirm: true }),
    socialAccept: (id) => acceptFriendRequest(id),
    socialDecline: (id) => declineFriendRequest(id, { confirm: true }),
    socialWithdraw: (id) => withdrawFriendRequest(id),
    socialShowOnline: (on) => setShowOnline(on),
    socialDisable: () => disableSocial(),
    socialDelete: () => deleteSocialAccount({ confirm: true }),
    socialGroupCreate: (name) => createSocialGroup(name),
    socialGroupCode: (gid) => createGroupCode(gid),
    socialGroupJoin: (code) => joinGroupCode(code, { confirm: true }),
    socialGroupAdd: (gid) => addCurrentToGroup(gid),
    socialGroupUntrack: (gid, rid) => removeGroupTrack(gid, rid),
    socialGroupLeave: (gid) => leaveSocialGroup(gid, { confirm: true }),
    socialRoomCreate: () => createRoom({ confirm: true }),
    socialRoomJoin: (code) => joinRoomCode(code, { confirm: true }),
    socialRoomLeave: (close) => leaveRoom({ confirm: true, close: Boolean(close) }),
    socialRoomReact: (emoji) => reactInRoom(emoji),
    socialRoomFollow: () => followRoomAgain(),
    socialRoomTick: () => roomTick(),
    socialRoomJam: (on) => toggleRoomJam(on),
    socialRoomAdd: (query) => addRoomQueue(query),
    socialRoomUnqueue: (rid) => removeRoomQueue(rid),
    socialRoomNoAuto: (on) => setRoomNoAuto(on),
    socialRoomPreviewOnly: (on) => setRoomPreviewOnly(on),
    socialRoomState: () => JSON.parse(JSON.stringify({
      room: roomRt.room,
      state: roomRt.state,
      status: roomRt.status,
      following: roomRt.following,
      skew: roomRt.skew,
      loadedKey: roomRt.loadedKey,
      loadedEntryId: roomRt.loadedEntryId,
      missingKey: roomRt.missingKey,
      loading: roomRt.loading,
      reason: roomRt.reason,
      reactions: roomRt.reactions,
      jam: roomRt.jam,
      queue: roomRt.queue,
      applied: Array.from(roomRt.jamApplied),
      queueJamRids: state.queue.items.map((entry) => entry.jamRid).filter(Boolean),
      addError: roomRt.addError,
      local: roomLocal,
      player: { key: roomLocalKey(), position: audio.currentTime || 0, playing: !audio.paused, full: roomFull() },
    })),
    groupReset: () => {
      group = GROUP.normalizeGroup({});
      persistGroup();
      if (state.view === 'review') renderReview();
    },
    smartPlaylistAge: (id, ms) => {
      const playlist = playlistById(id);
      if (!playlist || !playlist.smart) return false;
      playlist.smart.updatedAt = Date.now() - Number(ms || 0);
      return true;
    },
    recipeWhy: (id, entryId) => {
      const playlist = playlistById(id);
      return playlist && playlist.smart ? RECIPES.explain(playlist.smart, entryId) : '';
    },
    smartPlaylistRemove: (id) => {
      const existed = Boolean(playlistById(id));
      state.collection.playlists = state.collection.playlists.filter((item) => item.id !== id);
      if (state.currentPlaylist === id) state.currentPlaylist = null;
      onCollectionChanged({ playlists: true });
      return existed;
    },
    playlistImportDialogSmoke: async () => {
      openPlaylistImportDialog();
      const result = {
        open: !$('#dialog').hidden,
        linkField: Boolean($('#dialog-text #spotify-playlist-link')),
        fileButton: Boolean($('#dialog-text [data-spotify-action="file"]')),
        youtubeDetected: isYouTubePlaylistLink('https://music.youtube.com/playlist?list=PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i'),
      };
      if (result.youtubeDetected && !readyPlugins('playlist').length) {
        const input = $('#dialog-text #spotify-playlist-link');
        input.value = 'https://music.youtube.com/playlist?list=PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i';
        $('#dialog-text [data-spotify-action="link"]').click();
        result.noPluginMessage = $('#dialog-text .spotify-import-error')?.textContent === YOUTUBE_PLAYLIST_PLUGIN_MESSAGE;
      } else {
        result.noPluginMessage = false;
      }
      $('#dialog-cancel').click();
      return Object.assign(result, { closed: $('#dialog').hidden });
    },
    youtubePlaylistSmoke: async (url = 'https://music.youtube.com/playlist?list=PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i') => {
      const plugin = readyPlugins('playlist')[0];
      if (!plugin) return { available: false };
      const data = await bridge.pluginPlaylist(plugin.id, url);
      if (!data || data.error || !Array.isArray(data.items)) return { available: true, error: (data && data.error) || t('import.playlistLoadFailed') };
      if (!data.items.length) return { available: true, name: data.name || '', count: 0, moreThan20: false, playback: false };
      const imported = importPluginPlaylist(plugin, data);
      const playlist = playlistById(imported.playlistId);
      const first = playlist && playlist.items[0];
      if (first) playList(`playlist:${imported.playlistId}`, 0);
      state.collection.playlists = state.collection.playlists.filter((item) => item.id !== imported.playlistId);
      onCollectionChanged({ playlists: true });
      return {
        available: true,
        name: imported.name,
        count: imported.imported,
        moreThan20: imported.imported > 20,
        firstId: first && first.id || '',
        firstTitle: first && first.title || '',
      };
    },
    importSpotifySmoke: async () => {
      const sample = {
        name: 'Spotify-Import-Smoke',
        tracks: [
          { title: 'One More Time', artist: 'Daft Punk', isrc: 'GBDUW0000059' },
          { title: 'Get Lucky', artist: 'Daft Punk' },
          { title: 'Billie Jean', artist: 'Michael Jackson' },
        ],
      };
      try {
        const result = await importSpotifyPlaylist(sample);
        const playlist = playlistById(result.playlistId);
        const output = { imported: result.imported, requested: result.requested, created: Boolean(playlist) };
        if (playlist) {
          state.collection.playlists = state.collection.playlists.filter((item) => item.id !== playlist.id);
          onCollectionChanged({ playlists: true });
        }
        return Object.assign(output, { deleted: !playlistById(result.playlistId) });
      } catch (error) {
        return { imported: 0, requested: sample.tracks.length, created: false, deleted: true, error: String(error && error.message || error) };
      }
    },
    addToPlaylistAt: (id, key, index) => addToPlaylist(id, [entryAt(key, index)].filter(Boolean)),
    movePlaylistItem,
    // Smoke test: build one template in both variants, check it, clean up.
    presetSmoke: async (presetId = 'emotional') => {
      const run = async (kind) => {
        await createPresetPlaylist(presetId, kind);
        const playlist = presetPlaylist(presetId, kind);
        const out = {
          created: Boolean(playlist),
          items: playlist ? playlist.items.length : 0,
          allSafe: playlist ? playlist.items.every(streamSafe) : false,
          withCredit: playlist ? playlist.items.filter((entry) => Boolean(entry.credit)).length : 0,
          first: playlist && playlist.items[0] ? playlist.items[0].title : '',
        };
        if (playlist) {
          state.collection.playlists = state.collection.playlists.filter((item) => item.id !== playlist.id);
          onCollectionChanged({ playlists: true });
        }
        return out;
      };

      const safe = await run('safe');
      const normal = await run('normal');
      showView('home');
      return { safe, normal };
    },
    loadRecs,
    plugins: () =>
      state.plugins.list.map((plugin) => ({
        id: plugin.id,
        name: plugin.name,
        file: Boolean(plugin.file),
        enabled: plugin.enabled,
        loaded: plugin.loaded,
        ready: isPluginReady(plugin),
        statusText: plugin.status ? plugin.status.text : null,
        error: plugin.error,
      })),
    enablePlugin: (id) => setPluginEnabled(id, true, { skipConfirm: true }),
    openFullscreen,
    closeFullscreen,
    creator: () => {
      const list = creatorList();
      return {
        tab: state.creator.tab,
        category: state.creator.category[state.creator.tab],
        key: creatorKey(),
        items: list ? list.items.length : 0,
        loading: Boolean(list && list.loading),
        error: list ? list.error : null,
        licenses: list ? Array.from(new Set(list.items.map((item) => item.license).filter(Boolean))) : [],
        credits: state.credits.length,
      };
    },
    setCreator: (tab, category) => {
      state.creator.tab = tab;
      if (category) state.creator.category[tab] = category;
      showView('creator');
    },
    collectCreditAt: (key, index) => collectCredit(entryAt(key, index)),
    downloadAt: (key, index) => downloadEntry(entryAt(key, index)),
    creatorServices: { services: () => creatorServices().map((service) => service.id), downloads: () => creatorDownloads.slice() },
    simulateCreatorDownload: (info) => onCreatorDownload(info),
    mediaSession: () =>
      'mediaSession' in navigator && navigator.mediaSession.metadata
        ? {
            title: navigator.mediaSession.metadata.title,
            artist: navigator.mediaSession.metadata.artist,
            artwork: navigator.mediaSession.metadata.artwork.length,
            state: navigator.mediaSession.playbackState,
          }
        : null,
    importBackup: (data) => importBackup(data),
    onboarding: {
      open: () => openOnboarding(),
      state: () => ({
        open: !$('#onboarding').hidden,
        step: onboardingStep,
        title: ($('#onboarding h2') || {}).textContent || '',
        themes: document.querySelectorAll('#onboarding [data-ob-theme]').length,
        options: document.querySelectorAll('#onboarding [data-ob-option]').length,
        onboarded: Boolean(state.settings.onboarded),
        firstRun: FIRST_RUN,
        music: onboardingMusic ? onboardingMusic.state() : null,
      }),
      click: (selector) => {
        const el = document.querySelector('#onboarding ' + selector);
        if (el) el.click();
        return Boolean(el);
      },
    },
    whatsNew: (version, previous) => showWhatsNew(version, previous || ''),
    shortcuts: () => showShortcuts(),
    queue: () => ({
      index: state.queue.index,
      kind: state.queue.kind,
      upcoming: state.queue.upcoming,
      length: state.queue.items.length,
      current: currentItem() ? currentItem().title : null,
      items: state.queue.items.map((entry) => ({ id: entry.id, title: entry.title, queued: Boolean(entry.queued), autoplay: Boolean(entry.autoplay) })),
      autoplayPending: Boolean(autoplayTask),
    }),
    enqueueAt: (key, index, mode) => enqueue(entryAt(key, index), mode),
    toggleQueue: (open) => toggleQueuePanel(open),
    next: () => stepQueue(1),
    taste: () => {
      const stats = tasteStats();
      return {
        stats,
        tracks: Object.keys(state.taste.tracks).length,
        artists: Object.keys(state.taste.artists).length,
        skips: state.taste.skips.length,
        revision: state.taste.revision,
      };
    },
    tasteAt: (key, index, mode) => {
      const entry = entryAt(key, index);
      if (!entry) return false;
      const target = String(mode).startsWith('artist-') ? 'artist' : 'track';
      setTasteFeedback([entry], target, String(mode).includes('dislike') ? -1 : 1);
      return true;
    },
    tasteReset: () => {
      state.taste = { tracks: {}, artists: {}, skips: [], revision: (Number(state.taste.revision) || 0) + 1 };
      writeJSON(STORAGE.taste, state.taste);
      invalidateMixes();
      renderHomeMixes();
      if (state.view === 'mixes') renderMixes();
      return true;
    },
    mixes: () => {
      const lists = ensureMixes();
      return MIX_DEFS.map((def) => ({
        id: def.id,
        title: def.title,
        items: (lists[def.id] || []).length,
        titles: (lists[def.id] || []).slice(0, 5).map((entry) => entry.title),
      }));
    },
    mixPlay: (id) => playMix(id, false),
    mixSave: (id) => saveMix(id),
    mixRefresh: () => {
      mixState.nonce += 1;
      invalidateMixes();
      renderHomeMixes();
      if (state.view === 'mixes') renderMixes();
      return true;
    },
    update: () => ({
      info: updateInfo,
      card: !$('#update-card').hidden,
      panel: Boolean($('#update-panel')),
      status: ($('#update-status') || {}).textContent || '',
    }),
    showUpdate: (info) => onUpdateState(info),
    updateChimed: () => chimedFor,
    sleep: (value) => {
      if (value !== undefined) setSleepTimer(value);
      return { label: sleepLabel(), active: $('#btn-sleep').classList.contains('active') };
    },
    creditsText: () => creditsText(),
    history: () => history.map((row) => ({ id: row.entry.id, title: row.entry.title, plays: row.plays, last: row.last })),
    recordPlay: (id, plays = 1, daysAgo = 0) => {
      const entry = [state.charts.tracks, state.collection.favorites, state.releases.tracks]
        .flat()
        .find((item) => item.id === id);
      for (let i = 0; i < plays; i += 1) recordPlay(entry);
      const row = history.find((item) => item.entry.id === id);
      if (row) row.last = Date.now() - daysAgo * DAY;
      writeJSON(STORAGE.history, history);
      renderHomeRecent();
      renderHomeRediscover();
      return Boolean(row);
    },
    home: () => ({
      trend: state.trend,
      charts: state.charts.tracks.length,
      releases: state.releases.tracks.length,
      releasesError: state.releases.error,
      releaseCards: document.querySelectorAll('#home-charts [data-list="releases"]').length,
      pluginCharts: state.pluginCharts.items.length,
      pluginChartsError: state.pluginCharts.error,
      pluginChartsTab: Boolean(document.querySelector('[data-home-action="trend-plugin"]')),
      recent: document.querySelectorAll('#home-recent .chart-card').length,
      recentHidden: ($('#home-recent-section') || {}).hidden,
      rediscover: document.querySelectorAll('#home-rediscover .chart-card').length,
      rediscoverHidden: ($('#home-rediscover-section') || {}).hidden,
      recSeeds: recSeeds().artists.map((artist) => artist.name),
    }),
    setTrend: (trend) => {
      state.trend = ['releases', 'plugin'].includes(trend) ? trend : 'charts';
      renderHomeCharts();
    },
    downloads: () => ({ mode: state.settings.downloads, count: Object.keys(downloads).length }),
    setDownloads: (mode, folder) => {
      state.settings.downloads = mode === 'cutting' ? 'cutting' : 'off';
      state.settings.downloadDir = folder || '';
      saveSettings();
      refreshDownloadButtons();
    },
    playerSnapshot: () => playerSnapshot(),
    visualizerSnapshot: () => visualizerSnapshot(),
    setLayout: (mode) => setLayout(mode),
    setVinyl: (on) => setVinyl(on),
    lyricsEffectTest: (effect, index) => {
      // Self-contained for the smoke test: turn lyrics on and inject two lines.
      const saved = {
        lyrics: state.settings.lyrics,
        effect: state.settings.lyricsEffect,
        mode: state.nowMode,
        data: Object.assign({}, lyricsState),
        hold: lyricsHold,
      };
      lyricsHold = true;
      state.settings.lyrics = true;
      try {
        if (!lyricsState.lines.length) {
          Object.assign(lyricsState, {
            key: 'smoke|lyricvideo',
            lines: [
              { time: 0, text: 'Preaching to the choir' },
              { time: 3, text: 'Get up and go' },
            ],
            plain: '',
            loading: false,
            error: null,
            index: -1,
          });
        }
        state.settings.lyricsEffect = effect;
        state.nowMode = 'plugin';
        renderLyrics();
        showLyricLine(index, true);
        const host = $('#fs-lyrics');
        const stage = host && host.querySelector('.ly-kinetic');
        return {
          effect: host ? host.dataset.fx : '',
          words: host ? host.querySelectorAll('.ly-k-line span, .lv-word').length : 0,
          accent: stage ? stage.querySelectorAll('.lv-accent').length : 0,
          html: stage ? stage.innerHTML : '',
          dur: ((host && host.querySelector(`[data-ly="${index}"]`)) || { style: { getPropertyValue: () => '' } }).style.getPropertyValue('--dur'),
        };
      } finally {
        lyricsHold = saved.hold;
        state.settings.lyrics = saved.lyrics;
        state.settings.lyricsEffect = saved.effect;
        state.nowMode = saved.mode;
        Object.assign(lyricsState, saved.data);
        renderLyrics();
      }
    },
    // 2.1.1: every motion style fills the fullscreen player; controls fade out while idle.
    lyricsStageTest: async () => {
      const saved = {
        lyrics: state.settings.lyrics,
        effect: state.settings.lyricsEffect,
        mode: state.nowMode,
        data: Object.assign({}, lyricsState),
        hold: lyricsHold,
        open: state.fullscreen,
      };
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const root = $('#fullscreen');
      const out = { styles: {} };
      lyricsHold = true;
      try {
        state.settings.lyrics = true;
        state.nowMode = 'plugin';
        Object.assign(lyricsState, {
          key: 'smoke|stage',
          lines: [
            { time: 0, text: 'Think my paradise' },
            { time: 3, text: "Truth is, it's more like loads of cash and a nice guy" },
            { time: 7, text: 'So dance alone' },
            { time: 10, text: '' },
          ],
          plain: '',
          loading: false,
          error: null,
          index: -1,
        });
        if (!state.fullscreen) openFullscreen();
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        await wait(450); // the player fades in with scale(1.03) for 0.35 s
        // A hidden smoke window may get no frames at all: then the entrance
        // animation would stay at scale(1.03) forever. Measure the end state.
        root.style.animation = 'none';
        out.rafTicks = await new Promise((resolve) => {
          let ticks = 0;
          const tick = () => { ticks += 1; if (ticks < 3) requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
          setTimeout(() => resolve(ticks), 300);
        });
        // Plugin-API v3, "stage": two local test figures behind the words.
        applyStageScene({
          game: 'Smoke',
          label: true,
          accent: '#ff2d78',
          size: 1,
          characters: [
            { src: 'assets/icon.png', name: 'Links', anchor: 'left', motion: 'bounce', scale: 1 },
            { src: 'assets/icon.png', name: 'Rechts', anchor: 'right', motion: 'sway', scale: 1 },
          ],
        });
        for (const style of MOTION_EFFECTS) {
          state.settings.lyricsEffect = style;
          renderLyrics();
          showLyricLine(1, true);
          await wait(80);
          // Each style requests its own font; wait for it before measuring.
          if (document.fonts && document.fonts.ready) await document.fonts.ready;
          window.CMLyricStage.refit();
          const stage = root.querySelector('#fs-lyrics .ly-kinetic');
          // Measure the settled layout: entrance animations (scale/rotateX)
          // would otherwise report a smaller word than the viewer ends up seeing.
          if (stage) stage.classList.add('ls-measuring');
          const rect = stage ? stage.getBoundingClientRect() : { left: -1, top: -1, width: 0, height: 0 };
          const snap = window.CMLyricStage.snapshot() || {};
          const big = Math.max(0, ...Array.from(stage ? stage.querySelectorAll('.ls-w, .lv-word') : []).map((el) => el.getBoundingClientRect().height)) / window.innerHeight;
          if (stage) stage.classList.remove('ls-measuring');
          out.styles[style] = {
            stageMode: root.classList.contains('lyrics-stage'),
            fills:
              Math.abs(rect.left) < 2 && Math.abs(rect.top) < 2 &&
              Math.abs(rect.width - window.innerWidth) < 3 && Math.abs(rect.height - window.innerHeight) < 3,
            words: snap.words || 0,
            frames: snap.frames || 0,
            chunks: snap.chunks || 0,
            font: snap.font || 0,
            // The biggest word is huge compared with the screen (not the old 900 × 320 box).
            big,
            spectrum: Boolean(stage && stage.querySelector('.lc-spectrum')),
          };
        }
        const castStage = root.querySelector('#fs-lyrics .ly-kinetic');
        const cast = castStage ? Array.from(castStage.querySelectorAll('.ls-cast-char')) : [];
        const castSlot = castStage ? castStage.querySelector('.ls-cast') : null;
        const castFrames = castStage ? castStage.querySelector('.ls-frames') : null;
        const castImage = cast[0] ? cast[0].querySelector('img') : null;
        // Read the beat transform in one task: no 70 ms transition, and before
        // the render loop writes the live beat back to the stage.
        if (castImage) castImage.style.transition = 'none';
        if (castStage) castStage.style.setProperty('--ls-beat', '1');
        const beatOn = castImage ? getComputedStyle(castImage).transform : '';
        if (castStage) castStage.style.setProperty('--ls-beat', '0');
        const beatOff = castImage ? getComputedStyle(castImage).transform : '';
        if (castImage) castImage.style.transition = '';
        out.cast = {
          count: cast.length,
          images: cast.filter((element) => element.querySelector('img')).length,
          behind: Boolean(
            castSlot && castFrames && castSlot.compareDocumentPosition(castFrames) & Node.DOCUMENT_POSITION_FOLLOWING
          ),
          motion: Boolean(beatOn && beatOn !== beatOff),
        };
        const controls = root.querySelector('.fs-controls');
        // Read the target opacity, not a fade that needs frames to run.
        controls.style.transition = 'none';
        root.classList.add('idle');
        await wait(100);
        out.idleOpacity = Number(getComputedStyle(controls).opacity);
        fsActivity();
        await wait(100);
        out.activeOpacity = Number(getComputedStyle(controls).opacity);
        controls.style.transition = '';
        state.settings.lyricsEffect = 'karaoke';
        renderLyrics();
        out.plainEffectStage = root.classList.contains('lyrics-stage');
        return out;
      } finally {
        root.style.animation = '';
        applyStageScene(null);
        lyricsHold = saved.hold;
        state.settings.lyrics = saved.lyrics;
        state.settings.lyricsEffect = saved.effect;
        state.nowMode = saved.mode;
        Object.assign(lyricsState, saved.data);
        renderLyrics();
        if (!saved.open) closeFullscreen();
      }
    },
    // The picker must show every motion style as an image and apply a click.
    lyricsPickerTest: async () => {
      const saved = {
        lyrics: state.settings.lyrics,
        effect: state.settings.lyricsEffect,
        mode: state.nowMode,
        data: Object.assign({}, lyricsState),
        hold: lyricsHold,
        open: state.fullscreen,
      };
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      try {
        lyricsHold = true;
        state.settings.lyrics = true;
        state.settings.lyricsEffect = 'lyricvideo';
        state.nowMode = 'plugin';
        Object.assign(lyricsState, {
          key: 'smoke|picker',
          lines: [{ time: 0, text: 'Think my paradise' }, { time: 3, text: 'Be my own housewife' }],
          plain: '',
          loading: false,
          error: null,
          index: -1,
        });
        if (!state.fullscreen) openFullscreen();
        renderLyrics();
        await wait(350);
        openLyricPicker();
        await wait(350);
        const picker = $('#ly-picker');
        const cards = Array.from(picker.querySelectorAll('.ly-pick'));
        const images = Array.from(picker.querySelectorAll('.ly-pick img'));
        // decode() never settles in a window without frames – cap the wait.
        await Promise.all(images.map((img) => Promise.race([img.decode ? img.decode().catch(() => {}) : Promise.resolve(), wait(2500)])));
        const loaded = images.filter((img) => img.complete && img.naturalWidth > 0).length;
        const open = !picker.hidden;
        // 2.3.1: categories – a chip narrows the menu, "Alle" shows everything again.
        const visible = () => Array.from(picker.querySelectorAll('.ly-pick')).filter((el) => el.offsetParent !== null).map((el) => el.dataset.lyPick);
        const groups = picker.querySelectorAll('.ly-picker-group h3').length;
        picker.querySelector('[data-ly-cat="night"]').click();
        const night = visible();
        const basicHidden = picker.querySelector('.ly-picker-basic').hidden;
        picker.querySelector('[data-ly-cat="basic"]').click();
        const basicOnly = visible().length === 0 && !picker.querySelector('.ly-picker-basic').hidden;
        picker.querySelector('[data-ly-cat="all"]').click();
        const all = visible().length;
        const categories = { groups, night: night.length, nightHasCinema: night.includes('cinema'), basicHidden, basicOnly, all };
        const card = picker.querySelector('[data-ly-pick="poster"]');
        if (card) card.click();
        await wait(550);
        return {
          open,
          cards: cards.length,
          images: images.length,
          loaded,
          applied: $('#fs-lyrics').dataset.fx,
          categories,
          closed: picker.hidden,
          stage: $('#fullscreen').classList.contains('lyrics-stage'),
        };
      } finally {
        closeLyricPicker();
        lyricsHold = saved.hold;
        state.settings.lyrics = saved.lyrics;
        state.settings.lyricsEffect = saved.effect;
        state.nowMode = saved.mode;
        Object.assign(lyricsState, saved.data);
        renderLyrics();
        if (!saved.open) closeFullscreen();
      }
    },
    lyricsModeTest: () => {
      const saved = {
        lyrics: state.settings.lyrics,
        effect: state.settings.lyricsEffect,
        mode: state.nowMode,
        data: Object.assign({}, lyricsState),
      };
      lyricsHold = true;
      try {
        state.settings.lyrics = true;
        state.settings.lyricsEffect = 'pop';
        Object.assign(lyricsState, { key: 'smoke|modus', lines: [{ time: 0, text: 'Eins' }, { time: 2, text: 'Zwei' }, { time: 4, text: 'Drei' }], plain: '', loading: false, error: null, index: -1 });
        const host = $('#fs-lyrics');
        state.nowMode = 'loading';
        renderLyrics();
        const before = host ? host.querySelectorAll('p[data-ly]').length : 0;
        state.nowMode = 'preview';
        updateLyricLine();
        const preview = Boolean(host && host.querySelectorAll('p.static').length === 3 && !host.querySelector('p[data-ly]'));
        state.nowMode = 'plugin';
        updateLyricLine();
        const full = host ? host.querySelectorAll('p[data-ly]').length : 0;
        // Plain fallback from the second database: lines + attribution.
        Object.assign(lyricsState, {
          key: 'smoke|plain',
          lines: [],
          plain: 'Erste Zeile\nZweite Zeile',
          source: 'ovh',
          loading: false,
          error: null,
          index: -1,
        });
        renderLyrics();
        const sourceNote = Boolean(
          host && host.textContent.includes('lyrics.ovh') && host.textContent.includes('Erste Zeile')
        );
        return { before, preview, full, sourceNote };
      } finally {
        lyricsHold = false;
        state.settings.lyrics = saved.lyrics;
        state.settings.lyricsEffect = saved.effect;
        state.nowMode = saved.mode;
        Object.assign(lyricsState, saved.data);
        renderLyrics();
      }
    },
    // 2.3.1: tapping a synced line seeks there (offset respected, nothing past the end).
    lyricsSeekTest: async (url) => {
      const saved = {
        lyrics: state.settings.lyrics,
        effect: state.settings.lyricsEffect,
        offset: state.settings.lyricsOffset,
        data: Object.assign({}, lyricsState),
        open: state.fullscreen,
      };
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const out = {};
      lyricsHold = true;
      try {
        state.settings.lyrics = true;
        state.settings.lyricsEffect = 'pop';
        state.settings.lyricsOffset = 0;
        window.CleanMusic.diagnosticPlay(url, { title: 'Smoke Songtext' });
        for (let i = 0; i < 60; i += 1) {
          if (audio.seekable.length && audio.seekable.end(0) > 15 && audio.readyState >= 1) break;
          await wait(100);
        }
        audio.pause();
        audio.currentTime = 0;
        Object.assign(lyricsState, {
          key: 'smoke|seek',
          lines: [{ time: 0, text: 'Eins' }, { time: 6, text: 'Zwei' }, { time: 12, text: 'Drei' }, { time: 999, text: 'Nach dem Ende' }],
          plain: '',
          loading: false,
          error: null,
          index: -1,
        });
        if (!state.fullscreen) openFullscreen();
        renderLyrics();
        const host = $('#fs-lyrics');
        const line = (index) => host.querySelector(`p[data-ly="${index}"]`);
        out.lines = host.querySelectorAll('p[data-ly]').length;
        out.pointer = line(2) ? getComputedStyle(line(2)).cursor : '';
        line(2).click();
        out.third = Number(audio.currentTime.toFixed(2));
        out.on = Boolean(line(2) && line(2).classList.contains('on'));
        out.playing = !audio.paused;
        // Offset +1 s: the line shows one second early, so it starts at 5 s.
        state.settings.lyricsOffset = 1;
        line(1).click();
        out.offset = Number(audio.currentTime.toFixed(2));
        state.settings.lyricsOffset = 0;
        const before = audio.currentTime;
        line(3).click();
        out.pastEnd = Math.abs(audio.currentTime - before) < 0.5;
        return out;
      } finally {
        audio.pause();
        lyricsHold = false;
        state.settings.lyrics = saved.lyrics;
        state.settings.lyricsEffect = saved.effect;
        state.settings.lyricsOffset = saved.offset;
        Object.assign(lyricsState, saved.data);
        renderLyrics();
        if (!saved.open) closeFullscreen();
      }
    },
    lyricsScrollTest: (index) => {
      state.nowMode = 'plugin';
      renderLyrics();
      lyricsState.index = index;
      showLyricLine(index, true);
      const host = $('#fs-lyrics');
      const line = host && host.querySelector(`[data-ly="${index}"]`);
      if (!host || !line) return null;
      const box = host.getBoundingClientRect();
      const rect = line.getBoundingClientRect();
      return { lineCenter: Math.round(rect.top + rect.height / 2 - box.top), boxHeight: Math.round(box.height), lines: host.querySelectorAll('p[data-ly]').length };
    },
    downloadsView: async (query) => {
      dlView.query = query || '';
      showView('downloads');
      await loadDownloads();
      return { files: dlView.files.length, visible: visibleDownloads().length, rows: document.querySelectorAll('#view-downloads .dl-row').length, first: (visibleDownloads()[0] || {}).title || '', credit: Boolean((visibleDownloads()[0] || {}).credit) };
    },
    bpmSynthetic: (bpm) => {
      const rate = 22050;
      const buffer = new AudioBuffer({ length: rate * 40, sampleRate: rate, numberOfChannels: 1 });
      const data = buffer.getChannelData(0);
      const period = Math.round((60 / bpm) * rate);
      for (let at = 0; at < data.length; at += period) {
        for (let k = 0; k < 800 && at + k < data.length; k += 1) data[at + k] = Math.sin(k / 3) * Math.exp(-k / 150);
      }
      return estimateBpm(buffer);
    },
    bpmOf: async (url) => {
      try {
        return estimateBpm(await decodeEntry({ url, kind: 'stream' }));
      } catch (error) {
        return error.message;
      }
    },
    statsTest: (entry, secs) => {
      statsPlay(entry);
      statsListen(entry, secs);
      return true;
    },
    reviewSummary: (period) => {
      const data = reviewData(period || 'month');
      return {
        minutes: Math.round(data.secs / 60),
        plays: data.plays,
        topArtist: data.topArtists[0] ? data.topArtists[0][0] : '',
        topTrack: data.topTracks[0] ? data.topTracks[0].e.title : '',
      };
    },
    setTransition: (mode) => {
      state.settings.transition = mode;
      saveSettings();
    },
    transitionMode: () => transitionMode(),
    wavTest: () => {
      const buffer = new AudioBuffer({ length: 22050, sampleRate: 22050, numberOfChannels: 2 });
      const bytes = wavBytes(buffer, 0.25, 0.75);
      return {
        head: String.fromCharCode(...bytes.slice(0, 4)) + String.fromCharCode(...bytes.slice(8, 12)),
        size: bytes.length,
        expected: 44 + 11025 * 2 * 2,
      };
    },
    wavEffectsTest: () => {
      const buffer = new AudioBuffer({ length: 44100, sampleRate: 44100, numberOfChannels: 1 });
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) samples[index] = 0.2 + 0.3 * Math.sin(index / 29);
      const bytes = wavBytes(buffer, 0, 1, { fadeIn: 0.1, fadeOut: 0.1, normalize: true, loop: true, loopMs: 200 });
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let peak = 0;
      for (let offset = 44; offset < bytes.length; offset += 2) peak = Math.max(peak, Math.abs(view.getInt16(offset, true)) / 32768);
      return { riff: String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF', bytes: bytes.length, fadeStart: view.getInt16(44, true), fadeEnd: view.getInt16(bytes.length - 2, true), peak: Number(peak.toFixed(3)) };
    },
    equalizerState: () => ({ enabled: eqState.enabled, preset: eqState.preset, gains: eqState.gains.slice(), custom: eqState.custom.length }),
    cutProjectSmoke: () => {
      const before = JSON.parse(JSON.stringify(cutProjects));
      cutProjects.projects = [{ id: 'smoke-project', name: 'Smoke Video', created: Date.now(), clips: [] }];
      cutProjects.active = 'smoke-project';
      addEntryToCutProject({ id: 'smoke-a', title: 'Smoke Song', artist: 'Smoke Artist', license: 'CC BY 4.0', credit: 'Smoke Artist – Smoke Song (CC BY 4.0)' }, true);
      addEntryToCutProject({ id: 'smoke-b', title: 'Smoke Song', artist: 'Smoke Artist', license: 'CC BY 4.0', credit: 'Smoke Artist – Smoke Song (CC BY 4.0)' }, true);
      const project = activeCutProject();
      const text = projectCreditsText(project);
      cutProjects.active = before.active;
      cutProjects.projects = before.projects;
      return { count: project.clips.length, deduped: (text.match(/Smoke Artist – Smoke Song/g) || []).length === 1, text };
    },
    studioSmoke: () => {
      const before = JSON.parse(JSON.stringify(cutProjects));
      cutProjects.projects = [{ id: 'smoke-studio', name: 'Smoke Studio', created: Date.now(), clips: [] }];
      cutProjects.active = 'smoke-studio';
      addEntryToCutProject({ id: 'studio-a', title: 'Studio A', artist: 'X', license: 'CC BY 4.0', credit: 'Studio A (CC BY 4.0)', url: 'https://example.com/a.mp3', duration: 5 }, true);
      addEntryToCutProject({ id: 'studio-b', title: 'Studio B', artist: 'Y', license: 'CC0', credit: 'Studio B (CC0)', url: 'https://example.com/b.mp3', duration: 4 }, true);
      const project = activeCutProject();
      project.clips[0].in = 1;
      project.clips[0].out = 4;
      project.clips[1].in = 0;
      project.clips[1].out = 4;
      project.clips[1].transition = 1;
      const layout = CMStudio ? CMStudio.timelineLayout(project.clips) : { rows: [] };
      const safe = CMStudio ? CMStudio.isStreamSafe(project.clips) : false;
      const text = projectCreditsText(project);
      const rate = 44100;
      const make = (seconds) => {
        const len = Math.floor(seconds * rate);
        const data = new Float32Array(len);
        for (let i = 0; i < len; i += 1) data[i] = Math.sin(i * 0.05) * 0.4;
        return { sampleRate: rate, numberOfChannels: 1, length: len, getChannelData: () => data };
      };
      const buffers = new Map();
      project.clips.forEach((clip) => buffers.set(clip.key, make(clip.duration || clip.out)));
      const rendered = renderTimeline(project.clips, buffers, rate);
      const total = rendered.frames;
      const bytes = encodeWav(rendered.channels, rate, total);
      cutProjects.active = before.active;
      cutProjects.projects = before.projects;
      return {
        clips: project.clips.length,
        total,
        safe,
        riff: String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF',
        ordered: layout.rows.length === 2 && layout.rows[0].end === 3 && layout.rows[1].start === 2 && layout.rows[1].overlap === 1,
        changes: /Änderungen/.test(text) && /Studio A/.test(text) && /Studio B/.test(text),
        bytes: bytes.length,
      };
    },
    studioExportSmoke: async (folder) => {
      const before = JSON.parse(JSON.stringify(cutProjects));
      cutProjects.projects = [{ id: 'smoke-studio', name: 'Smoke Studio', created: Date.now(), clips: [] }];
      cutProjects.active = 'smoke-studio';
      addEntryToCutProject({ id: 'studio-a', title: 'Studio A', artist: 'X', license: 'CC BY 4.0', credit: 'Studio A (CC BY 4.0)', url: 'https://example.com/a.mp3', duration: 3 }, true);
      addEntryToCutProject({ id: 'studio-b', title: 'Studio B', artist: 'Y', license: 'CC0', credit: 'Studio B (CC0)', url: 'https://example.com/b.mp3', duration: 2 }, true);
      const project = activeCutProject();
      project.clips[0].in = 0;
      project.clips[0].out = 3;
      project.clips[1].in = 0;
      project.clips[1].out = 2;
      const text = projectCreditsText(project);
      const rate = 44100;
      const make = (seconds) => {
        const len = Math.floor(seconds * rate);
        const data = new Float32Array(len);
        for (let i = 0; i < len; i += 1) data[i] = Math.sin(i * 0.05) * 0.4;
        return { sampleRate: rate, numberOfChannels: 1, length: len, getChannelData: () => data };
      };
      const buffers = new Map();
      project.clips.forEach((clip) => buffers.set(clip.key, make(clip.duration || clip.out)));
      const rendered = renderTimeline(project.clips, buffers, rate);
      const bytes = encodeWav(rendered.channels, rate, rendered.frames);
      const result = bridge.studioExport
        ? await bridge.studioExport({
            bytes,
            name: project.name,
            text,
            clips: project.clips.map((clip) => ({ title: clip.title, artist: clip.artist, license: clip.license, credit: clip.credit, from: clip.in, to: clip.out, changes: CMStudio.clipChanges(clip) })),
            folder: folder || '',
          })
        : { error: 'Kein Bridge' };
      cutProjects.active = before.active;
      cutProjects.projects = before.projects;
      return { ok: Boolean(result && result.ok), name: result && result.name, error: result && result.error, safe: CMStudio.isStreamSafe(project.clips), changes: /Änderungen/.test(text) };
    },
    studioPreviewSmoke: () => {
      const before = { active: cutProjects.active, projects: JSON.parse(JSON.stringify(cutProjects.projects)) };
      cutProjects.projects = [
        CMStudio.normalizeProject({
          id: 'smoke-preview',
          name: 'Smoke Preview',
          created: Date.now(),
          clips: [
            { key: 'p1', title: 'P1', artist: 'X', license: 'CC BY 4.0', credit: 'P1', url: 'https://example.com/p.mp3', in: 0, out: 3, duration: 3 },
            { key: 'p2', title: 'P2', artist: 'Y', license: 'CC0', credit: 'P2', url: 'https://example.com/q.mp3', in: 0, out: 2, duration: 2, transition: 1 },
          ],
        }),
      ];
      cutProjects.active = 'smoke-preview';
      const html = cutProjectPanelHtml();
      cutProjects.active = before.active;
      cutProjects.projects = before.projects;
      return {
        button: /id="studio-preview"/.test(html),
        effects: /data-clip-fx=/.test(html),
        transitions: /data-clip-fx="1:transition"/.test(html),
        total: /0:04/.test(html),
      };
    },
    stateStoreTest: () => {
      const before = state.settings.lyrics;
      let notified = 0;
      const off = store.settings.subscribe(() => {
        notified += 1;
      });
      store.settings.set({ lyrics: !before });
      const changed = state.settings.lyrics === !before;
      store.settings.set({ lyrics: before });
      off();
      return {
        changed,
        notified: notified >= 2,
        theme: CMState.SETTINGS_DEFAULTS.theme,
        normalized: CMState.normalizeSettings({ theme: 'x' }).theme === 'x' && CMState.normalizeSettings({ theme: 'x' }).layout === 'advanced',
        listeners: store.listenerCount(),
      };
    },
    queueSliceTest: () => {
      const backup = state.queue;
      const saved = {
        items: backup.items.slice(),
        index: backup.index,
        kind: backup.kind,
        upcoming: backup.upcoming,
        shuffleBase: backup.shuffleBase,
      };
      try {
        queueSlice.replace([{ id: 'qa', title: 'A' }, { id: 'qb', title: 'B', queued: true }], 0, 'queue');
        const inserted = queueSlice.insert([{ id: 'qc', title: 'C' }], 'end');
        const removed = queueSlice.remove(2);
        const appended = queueSlice.append([{ id: 'qd', title: 'D', autoplay: true }]);
        const cleared = queueSlice.clearAdded();
        const seed = queueSlice.seed((entry) => entry.id === 'qa');
        return {
          inserted: inserted === 2,
          removed,
          appended: appended === 1,
          cleared,
          seed: Boolean(seed && seed.id === 'qa'),
          items: state.queue.items.map((entry) => entry.id),
        };
      } finally {
        backup.items = saved.items;
        backup.index = saved.index;
        backup.kind = saved.kind;
        backup.upcoming = saved.upcoming;
        backup.shuffleBase = saved.shuffleBase;
        state.queue = backup;
      }
    },
    collectionSliceTest: () => {
      const favorites = state.collection.favorites;
      const candidate = { id: 'smoke-collection', title: 'Smoke Collection' };
      const next = CMCollection.prepend(favorites, candidate);
      const without = CMCollection.without(next, candidate.id);
      const historyRows = CMCollection.recordHistory([], { id: 'smoke-history' }, 1000, 5);
      return {
        prepended: next.length === favorites.length + 1 && next[0].id === candidate.id,
        removed: Boolean(without.removed && without.removed.id === candidate.id),
        restored: without.list.length === favorites.length,
        untouched: state.collection.favorites.length === favorites.length,
        fresh: CMCollection.fresh(favorites, [{ id: 'smoke-new' }, { id: 'smoke-new' }]).length === 1,
        history: historyRows.length === 1 && historyRows[0].entry.id === 'smoke-history',
      };
    },
    folderTest: () => {
      const playlist = state.collection.playlists[0];
      if (!playlist) return { ok: false };
      const folder = createFolder('Smoke Folder');
      setPlaylistFolder(playlist.id, folder.id, { quiet: true });
      renderLibraryNav();
      const group = document.querySelector(`.nav-folder[data-folder="${folder.id}"]`);
      const inside = group ? group.querySelector(`[data-playlist="${playlist.id}"]`) : null;
      navState.folders[folder.id] = false;
      renderLibraryNav();
      const items = document.querySelector(`.nav-folder[data-folder="${folder.id}"] .nav-folder-items`);
      const collapsed = Boolean(items && items.hidden);
      navState.folders[folder.id] = true;
      renderLibraryNav();
      setPlaylistFolder(playlist.id, '', { quiet: true });
      state.collection.folders = state.collection.folders.filter((item) => item.id !== folder.id);
      onCollectionChanged({ playlists: true });
      return { ok: true, group: Boolean(group), inside: Boolean(inside), collapsed };
    },
    laterTest: () => {
      const entry = currentItem() || state.collection.favorites[0] || state.later[0];
      if (!entry) return { ok: false };
      const before = state.later.length;
      toggleLater(entry);
      const added = state.later.length === before + 1;
      showView('later');
      const rows = document.querySelectorAll('#view-later .song-row').length;
      const nav = Boolean(document.querySelector('#sidebar [data-view="later"]'));
      toggleLater(entry);
      return { ok: true, added, rows, nav, removed: !state.later.some((item) => item.id === entry.id) };
    },
    sessionTest: () => {
      const backup = state.queue;
      const savedSession = state.session;
      const savedStored = readJSON(STORAGE.session, null);
      try {
        const items = [
          { id: 'sm-session-a', title: 'Session A', artist: 'A', kind: 'preview', duration: 200 },
          { id: 'sm-session-b', title: 'Session B', artist: 'B', kind: 'preview', duration: 180 },
        ];
        state.queue = { items, index: 1, kind: 'session', upcoming: -1, shuffleBase: null };
        saveSessionNow();
        const stored = readJSON(STORAGE.session, null);
        state.session = loadSession();
        renderHomeSession();
        return {
          saved: Boolean(stored && Array.isArray(stored.items) && stored.items.length === 2),
          index: stored ? Number(stored.index) : -1,
          card: Boolean(document.querySelector('#home-session .resume-card')),
        };
      } finally {
        state.queue = backup;
        state.session = savedSession;
        writeJSON(STORAGE.session, savedStored || {});
        renderHomeSession();
      }
    },
    favoritesViewTest: () => {      const saved = {
        favorites: state.collection.favorites,
        filter: state.favFilter,
        query: state.favQuery,
        sort: state.favSort,
      };
      try {
        state.collection.favorites = [
          { id: 'sm-fav-a', title: 'Zebra', artist: 'Zoe', kind: 'preview', addedAt: 2000 },
          { id: 'sm-fav-b', title: 'Alpha', artist: 'Anton', kind: 'preview', addedAt: 1000 },
        ];
        state.favFilter = 'all';
        state.favSort = 'custom';
        state.favQuery = '';
        renderFavorites();
        const rows = () =>
          Array.from(document.querySelectorAll('#fav-rows .song-row')).map((node) => node.dataset.trackId);
        const custom = rows();
        const sortButton = document.querySelector('[data-fav-sort="title"]');
        if (sortButton) sortButton.click();
        const sorted = rows();
        const input = document.querySelector('#fav-search');
        const searched = [];
        let count = '';
        if (input) {
          input.value = 'zeb';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          searched.push(...rows());
          count = (document.querySelector('#fav-view-count') || {}).textContent || '';
        }
        return { custom, sorted, searched, count };
      } finally {
        state.collection.favorites = saved.favorites;
        state.favFilter = saved.filter;
        state.favQuery = saved.query;
        state.favSort = saved.sort;
        renderFavorites();
      }
    },
    volumeSliceTest: () => {
      const max = maxVolume();
      return {
        max: max === (state.settings.volumeBoost ? 1.5 : 1),
        curve: CMVolume.gain(0.5, false) === 0.25,
        mute: CMVolume.gain(0.8, true) === 0,
        unmute: CMVolume.unmuteLevel(0) === 0.5,
        clamped: CMVolume.clampLevel(5, max) === max,
        element: CMVolume.elementVolume(0.5, false) === 0.25,
      };
    },
    playbackSliceTest: () => {
      const before = {
        shuffle: state.playback.shuffle,
        repeat: state.playback.repeat,
      };
      try {
        state.playback.repeat = 'off';
        const first = CMPlayback.nextRepeat(state.playback.repeat);
        const second = CMPlayback.nextRepeat(first);
        state.playback.repeat = 'one';
        syncPlaybackButtons();
        const oneActive = $('#btn-repeat').classList.contains('active') && $('#btn-repeat').classList.contains('repeat-one');
        state.playback.shuffle = true;
        syncPlaybackButtons();
        const shuffleActive = $('#btn-shuffle').classList.contains('active');
        return {
          cycle: first === 'all' && second === 'one',
          oneActive,
          shuffleActive,
          label: CMPlayback.repeatLabel('all') === 'Alle wiederholen',
          normalized: CMPlayback.normalize({ repeat: 'quatsch' }).repeat === 'off',
          blocks: CMPlayback.blocksAutoplay('all') === true && CMPlayback.blocksAutoplay('off') === false,
        };
      } finally {
        state.playback.shuffle = before.shuffle;
        state.playback.repeat = before.repeat;
        syncPlaybackButtons();
      }
    },
    statsSliceTest: () => {
      const fixture = {};
      const at = new Date(2026, 10, 25, 21, 30, 0);
      CMStats.listen(fixture, {
        secs: 30,
        id: 'smoke-stats',
        artist: 'Smoke Artist',
        kind: 'preview',
        source: 'Deezer',
        entry: { id: 'smoke-stats', title: 'Smoke', artist: 'Smoke Artist' },
        at,
        weekKey: '2026-W48',
      });
      CMStats.play(fixture, {
        id: 'smoke-stats',
        artist: 'Smoke Artist',
        entry: { id: 'smoke-stats', title: 'Smoke', artist: 'Smoke Artist' },
        at,
        weekKey: '2026-W48',
      });
      const month = fixture.months['2026-11'] || {};
      const review = CMStats.review(fixture.months, { period: 'month', now: at });
      const real = reviewData('year');
      return {
        listened: month.secs === 30 && month.hours[21] === 30,
        played: month.plays === 1 && month.tracks['smoke-stats'].p === 1,
        artist: month.artists['Smoke Artist'].s === 30,
        week: fixture.weeks['2026-W48'].secs === 30,
        review: review.secs === 30 && review.topSource[0] === 'Deezer',
        real: Array.isArray(real.months) && real.months.length === 12 && Array.isArray(real.hours),
        total: CMStats.totalSeconds(fixture.months) === 30,
      };
    },
    tasteSliceTest: () => {
      const taste = { tracks: {}, artists: {}, skips: [], revision: 0 };
      const item = { id: 'smoke-taste', title: 'Smoke Song', artist: 'Smoke Artist', kind: 'preview' };
      const set = CMTaste.feedback(taste, [item], 'track', 1, 1000);
      const liked = CMTaste.trackValue(taste, item) === 1;
      const scored = CMTaste.score(taste, item, { now: 1000 }) > 3;
      const cleared = CMTaste.feedback(taste, [item], 'track', 1, 2000).toggledOff === 1;
      const skipped = CMTaste.skip(taste, item, { played: 8, duration: 200, now: 5000 });
      const penalty = CMTaste.skipPenalty(taste, item, 6000);
      const artists = CMTaste.artists({ taste, now: 7000 }, 3);
      return {
        set: set.changed === 1 && liked,
        scored,
        cleared,
        skipped: skipped === true && penalty > 0,
        artists: Array.isArray(artists),
        stats: CMTaste.stats(taste, { now: 8000 }).skips === 1,
      };
    },
    mixesSliceTest: () => {
      const lists = ensureMixes(true);
      const keys = Object.keys(lists);
      const pool = Array.from({ length: 5 }, (_, index) => ({
        id: `mx${index}`,
        title: `T${index}`,
        artist: 'Artist',
        kind: 'preview',
      }));
      const ctx = {
        baseScore: () => 0,
        days: () => 99,
        plays: () => 0,
        favoriteIds: new Set(),
        favoriteKeys: new Set(),
        playlistIds: new Set(),
        recIds: new Set(),
        knownArtists: new Set(),
      };
      const first = CMMixes.build('daily', pool, mixRules(ctx), mixSeed(), 3);
      const second = CMMixes.build('daily', pool, mixRules(ctx), mixSeed(), 3);
      return {
        five: keys.length === 5 && keys.every((key) => Array.isArray(lists[key]) && lists[key].length <= MIX_LIMIT),
        deterministic: first.map((row) => row.id).join(',') === second.map((row) => row.id).join(','),
        limited: first.length === 3,
        defs: MIX_DEFS.length === 5 && Boolean(MIX_DEFS[0].title) && MIX_LIMIT === CMMixes.LIMIT,
      };
    },
    shareUrl: (entry) => shareUrl(entry || {}),
    openArtist: (query) => openArtist(query || {}),
    artistPage: () => {
      const page = state.artistPage || {};
      return {
        name: page.name || '',
        error: page.error || null,
        top: page.data ? page.data.top.length : 0,
        albums: page.data ? page.data.albums.length : 0,
        related: page.data ? page.data.related.length : 0,
        view: state.view,
      };
    },
    setBackground: (id) => setBackground(id),
    setFsBackground: (mode) => setFullscreenBackground(mode),
    setPerformance: (id) => setPerformance(id),
    setFsVisualizer: (on) => setFullscreenVisualizer(on),
    performanceInfo: () => {
      const profile = performanceProfile();
      const canvas = $('#fs-viz');
      return {
        id: profile.id,
        fps: profile.fps,
        pixelRatio: profile.pixelRatio,
        liveResolution: profile.liveResolution,
        detail: profile.detail,
        shadow: profile.shadow,
        fsVisualizer: fsVisualizerOn(),
        canvas: canvas ? { width: canvas.width, height: canvas.height, clientWidth: canvas.clientWidth } : null,
        fsVizHidden: document.body.classList.contains('fs-viz-off'),
        canvasPerformance: window.CMVisualizer && window.CMVisualizer.performance ? window.CMVisualizer.performance() : null,
      };
    },
    liveBg: () => window.CMLiveBackground ? window.CMLiveBackground.state() : null,
    liveBgRenderTest: (id) => window.CMLiveBackground ? window.CMLiveBackground.renderTestFrame(id) : null,
    setBgMotion: (on) => { state.settings.bgMotion = Boolean(on); saveSettings(); syncVisualizerEngine(); applyBackground(); },
    setBgPulse: (on) => { state.settings.bgPulse = Boolean(on); saveSettings(); syncVisualizerEngine(); syncLiveBackground(); },
    setBgBatteryStop: (on) => { state.settings.bgBatteryStop = Boolean(on); saveSettings(); syncLiveBackground(); },
    reviewImageTest: (format) => reviewImageDataUrl(format || 'story'),
    equalizerTest: async () => {
      const previous = { enabled: eqState.enabled, preset: eqState.preset, gains: eqState.gains.slice() };
      const gains = [5, 4, 3, 2, 1, 0, -1, -2, -3, -4];
      eqState.enabled = true;
      eqState.gains = gains.slice();
      applyVolume();
      if (window.CMVisualizer.setEq) window.CMVisualizer.setEq(gains);
      await new Promise((resolve) => setTimeout(resolve, 140));
      const actual = window.CMVisualizer.engineState();
      eqState.enabled = previous.enabled;
      eqState.preset = previous.preset;
      eqState.gains = previous.gains;
      applyVolume();
      return { enabled: Boolean(actual), bands: actual && actual.eq ? actual.eq.length : 0, matches: Boolean(actual && actual.eq && actual.eq.length === 10 && Math.abs(actual.eq[0] - 5) < 0.2 && Math.abs(actual.eq[9] + 4) < 0.2) };
    },
    projectState: () => ({ active: activeCutProject() ? activeCutProject().name : null, projects: cutProjects.projects.length, items: activeCutProject() ? activeCutProject().clips.length : 0 }),
    projectText: (project) => projectCreditsText(project || activeCutProject()),
    reviewImageTest: (format) => reviewImageDataUrl(format || 'story'),
    setStreamSafe: (on) => setStreamSafe(on),
    creatorForYou: (filter) => creatorForYou(filter || 'mix'),
    guessMood: (entry) => guessMood(entry || {}),
    aiCheck: (text) => aiSuspect({ title: String(text || '') }),
    creatorTabs: () => creatorTabs().map((tab) => tab.id),
    playlistCount: (name) => {
      const playlist = state.collection.playlists.find((item) => item.name === name);
      return playlist ? playlist.items.length : -1;
    },
    requests: () => pendingRequests(),
    songRequest: (value) => songRequest(value),
    theme: () => ({
      id: currentTheme() ? currentTheme().id : null,
      themes: THEMES.map((theme) => theme.id),
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      bg: getComputedStyle(document.body).backgroundColor,
      coverAccent: state.settings.coverAccent,
      cover: state.coverColors || null,
    }),
    setTheme: (id) => setTheme(id),
    volume: () => ({
      level: vol.level,
      muted: vol.muted,
      max: maxVolume(),
      stage: volumeStage(),
      element: Number(audio.volume.toFixed(4)),
      elementMuted: audio.muted,
      engine: window.CMVisualizer.engineState ? window.CMVisualizer.engineState() : null,
      label: ($('#volume-pct') || {}).textContent || '',
    }),
    setVolume: (level) => setVolume(Number(level)),
    setMuted: (muted) => setMuted(muted),
    setTone: (bass, treble) => setTone(Number(bass), Number(treble)),
    silenceGuard: (sample) => silenceDecision(sample),
    // Smoke: play a URL for a moment and report whether the analyser sees
    // digital silence (a silent WAV must be flagged, music must not).
    silenceProbe: async (url, options = {}) => {
      const viz = window.CMVisualizer;
      const wasEnabled = viz.isEnabled();
      if (options.visualizerOff) viz.setEnabled(false);
      const previous = audio.src;
      audio.pause();
      audio.loop = true;
      audio.src = url;
      await audio.play().catch(() => {});
      if (options.visualizerOff) {
        // What checkSilence does on every timeupdate while a full title plays
        // (own reason: checkSilence switches 'silence' off for the probe file).
        viz.setWatching(true, 'probe');
        for (let i = 0; i < 11; i += 1) {
          viz.probeSilence();
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        viz.probeSilence();
      } else {
        await new Promise((resolve) => setTimeout(resolve, 2600));
      }
      const result = {
        playing: !audio.paused,
        time: Number(audio.currentTime.toFixed(2)),
        duration: Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(2)) : null,
        readyState: audio.readyState,
        currentSrc: (audio.currentSrc || '').slice(0, 24),
        signal: window.CMVisualizer.signal(),
        silentFor: Math.round(window.CMVisualizer.silentFor()),
      };
      audio.pause();
      audio.loop = false;
      if (previous) audio.src = previous;
      if (options.visualizerOff) {
        viz.setWatching(false, 'probe');
        viz.setEnabled(wasEnabled);
      }
      return result;
    },
    silentRefs: () => Array.from(silentRefs),
    visualizer: () => ({
      enabled: window.CMVisualizer.isEnabled(),
      analysing: window.CMVisualizer.isAnalysing(),
      energy: Number(window.CMVisualizer.energy().toFixed(3)),
    }),
    nowPlaying: () => {
      const item = currentItem();
      return item
        ? {
            id: item.id,
            kind: item.kind,
            mode: state.nowMode,
            src: audio.src ? audio.src.slice(0, 60) : '',
            paused: audio.paused,
            time: Number(audio.currentTime.toFixed(2)),
            duration: Number.isFinite(audio.duration) ? Math.round(audio.duration) : null,
          }
        : null;
    },
    state: () => ({
      view: state.view,
      currentService: state.currentService,
      tracks: state.library.tracks.length,
      searchTracks: state.search.tracks.length,
      pluginResults: state.pluginSearch.results.length,
      radioStations: state.radio.stations.length,
      radioError: state.radio.error,
      queueKind: state.queue.kind,
      services: SERVICES.length,
      favorites: state.collection.favorites.length,
      playlists: state.collection.playlists.map((playlist) => ({
        name: playlist.name,
        items: playlist.items.length,
      })),
      recs: state.recs.tracks.length,
      recSeeds: state.recs.seeds,
      plugins: state.plugins.list.length,
      pluginsReady: readyPlugins().length,
    }),
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
