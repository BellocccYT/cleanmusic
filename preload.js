'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('cm', {
  isElectron: true,
  capabilities: { lyricsPhotos: true, persistentPhotos: true },
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  getInfo: () => ipcRenderer.invoke('get-info'),
  clearServiceData: (id) => ipcRenderer.invoke('clear-service-data', id),
  openMusickit: () => ipcRenderer.invoke('open-musickit'),
  openSpotify: () => ipcRenderer.invoke('open-spotify'),
  spotifyPlaylistLink: (url) => ipcRenderer.invoke('spotify-playlist-link', url),
  playlistImportFile: () => ipcRenderer.invoke('playlist-import-file'),
  playlistMatch: (tracks) => ipcRenderer.invoke('playlist-match', tracks),
  searchCatalog: (query) => ipcRenderer.invoke('search-catalog', query),
  searchPlaylists: (query) => ipcRenderer.invoke('search-playlists', query),
  playlistTracks: (id) => ipcRenderer.invoke('playlist-tracks', id),
  searchAlbums: (query) => ipcRenderer.invoke('search-albums', query),
  topTracks: () => ipcRenderer.invoke('top-tracks'),
  radioStations: (options) => ipcRenderer.invoke('radio-stations', options),
  radioNowPlaying: (url) => ipcRenderer.invoke('radio-now-playing', String(url || '')),
  // Podcasts: search (iTunes, media=podcast) and public feeds – streamed only.
  podcastSearch: (term, country) => ipcRenderer.invoke('podcast-search', String(term || ''), String(country || '')),
  podcastFeed: (url, options) =>
    ipcRenderer.invoke('podcast-feed', String(url || ''), { force: Boolean(options && options.force) }),
  refreshPreview: (id, meta) => ipcRenderer.invoke('refresh-preview', id, meta),
  recommendations: (seeds) => ipcRenderer.invoke('recommendations', seeds),

  // Cutter mode
  creatorPlaylist: (id) => ipcRenderer.invoke('creator-playlist', id),
  creatorOpenverse: (options) => ipcRenderer.invoke('creator-openverse', options),
  creatorFreeAudio: (options) => ipcRenderer.invoke('creator-freeaudio', options),
  copyText: (text) => ipcRenderer.invoke('copy-text', text),

  // Optional Discord Rich Presence
  discordGet: () => ipcRenderer.invoke('discord-get'),
  discordSet: (patch) => ipcRenderer.invoke('discord-set', patch),
  discordUpdate: (track) => ipcRenderer.send('discord-update', track || null),
  setTitleBar: (colors) => ipcRenderer.send('set-titlebar', colors || null),
  playerState: (snapshot) => ipcRenderer.send('player-state', snapshot || null),
  visualizerState: (snapshot) => ipcRenderer.send('visualizer-state', snapshot || null),
  onVisualizerWatch: (listener) => {
    ipcRenderer.on('visualizer-watch', (_event, on) => listener(Boolean(on)));
  },
  onPlayerCommand: (listener) => {
    ipcRenderer.on('player-command', (_event, command) => listener(command));
  },
  playerCommandResult: (callId, result) => ipcRenderer.send('player-command-result', { callId, result }),
  pluginSettingsSet: (id, patch) => ipcRenderer.invoke('plugin-settings-set', id, patch),
  pluginPickFolder: () => ipcRenderer.invoke('plugin-pick-folder'),
  newReleases: () => ipcRenderer.invoke('new-releases'),
  backupSave: (text) => ipcRenderer.invoke('backup-save', text),
  playlistExport: (payload) => ipcRenderer.invoke('playlist-export', payload),
  trayGet: () => ipcRenderer.invoke('tray-get'),
  setAppIcon: (id) => ipcRenderer.invoke('app-icon-set', String(id || 'default')),
  updateGet: () => ipcRenderer.invoke('update-get'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateDownload: () => ipcRenderer.invoke('update-download'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  updateOpen: () => ipcRenderer.invoke('update-open'),
  updateSet: (patch) => ipcRenderer.invoke('update-set', patch),
  setLanguage: (value) => ipcRenderer.invoke('language-set', value),
  onUpdateState: (listener) => {
    ipcRenderer.on('update-state', (_event, info) => listener(info));
  },
  traySet: (patch) => ipcRenderer.invoke('tray-set', patch),
  miniOpen: () => ipcRenderer.invoke('mini-open'),
  taskbarGet: () => ipcRenderer.invoke('taskbar-get'),
  taskbarSet: (patch) => ipcRenderer.invoke('taskbar-set', patch),
  shortcutsGet: () => ipcRenderer.invoke('shortcuts-get'),
  shortcutsSet: (patch) => ipcRenderer.invoke('shortcuts-set', patch),
  loginGet: () => ipcRenderer.invoke('login-get'),
  loginSet: (patch) => ipcRenderer.invoke('login-set', patch),
  startMenu: (action) => ipcRenderer.invoke('start-menu', String(action || 'status')),
  remoteGet: () => ipcRenderer.invoke('remote-get'),
  remoteSet: (patch) => ipcRenderer.invoke('remote-set', patch),
  remoteRotate: () => ipcRenderer.invoke('remote-rotate'),
  partyGet: () => ipcRenderer.invoke('party-get'),
  partyStart: () => ipcRenderer.invoke('party-start'),
  partyStop: () => ipcRenderer.invoke('party-stop'),
  partySet: (patch) => ipcRenderer.invoke('party-set', patch),
  partyResolve: (input) => ipcRenderer.invoke('party-resolve', input),
  listenbrainz: (action, data) => ipcRenderer.invoke('listenbrainz', action, data),
  syncStatus: () => ipcRenderer.invoke('sync-status'),
  syncSecrets: () => ipcRenderer.invoke('sync-secrets'),
  syncRequest: (action, input) => ipcRenderer.invoke('sync-request', action, input),
  syncAdopt: (input) => ipcRenderer.invoke('sync-adopt', input),
  syncDisable: () => ipcRenderer.invoke('sync-disable'),
  syncResume: () => ipcRenderer.invoke('sync-resume'),
  syncTouch: () => ipcRenderer.invoke('sync-touch'),
  syncForget: () => ipcRenderer.invoke('sync-forget'),
  syncQr: (text) => ipcRenderer.invoke('sync-qr', text),
  syncSocialExport: () => ipcRenderer.invoke('sync-social-export'),
  syncSocialImport: (data) => ipcRenderer.invoke('sync-social-import', data),
  spotifyWebStatus: () => ipcRenderer.invoke('spotify-web-status'),
  onPartyState: (listener) => {
    const wrapped = (_event, state) => listener(state);
    ipcRenderer.on('party-state', wrapped);
    return () => ipcRenderer.removeListener('party-state', wrapped);
  },
  tvPairSend: (input) => ipcRenderer.invoke('tv-pair-send', input),
  diagnosticCopy: () => ipcRenderer.invoke('diagnostic-copy'),
  diagnosticError: (message) => ipcRenderer.send('diagnostic-error', { message: String(message || '') }),
  diagnosticState: (snapshot) => ipcRenderer.send('diagnostic-state', snapshot || {}),
  backupOpen: () => ipcRenderer.invoke('backup-open'),
  // Called synchronously by renderer/core/migrations.js before a schema migration.
  migrationBackupSync: (text, meta) => ipcRenderer.sendSync('migration-backup', { text, meta }),
  // Daily snapshots of the local data (core/safety.js).
  snapshotSave: (text) => ipcRenderer.invoke('snapshot-save', text),
  snapshotList: () => ipcRenderer.invoke('snapshot-list'),
  snapshotListSync: () => ipcRenderer.sendSync('snapshot-list-sync'),
  snapshotReadSync: (name) => ipcRenderer.sendSync('snapshot-read-sync', name),
  diskFree: () => ipcRenderer.invoke('disk-free'),
  backupFolderPick: () => ipcRenderer.invoke('backup-folder-pick'),
  backupAutoSave: (input) => ipcRenderer.invoke('backup-auto-save', input),
  projectCreditsSave: (input) => ipcRenderer.invoke('project-credits-save', input),
  savePng: (dataUrl) => ipcRenderer.invoke('save-png', dataUrl),
  copyPng: (dataUrl) => ipcRenderer.invoke('copy-png', dataUrl),
  liveBgPick: () => ipcRenderer.invoke('live-bg-pick'),
  liveBgGet: () => ipcRenderer.invoke('live-bg-get'),
  creditsSave: (text) => ipcRenderer.invoke('credits-save', text),
  pluginCharts: (id, limit) => ipcRenderer.invoke('plugin-charts', id, limit),
  pluginPlaylist: (id, url) => ipcRenderer.invoke('plugin-playlist', id, url),
  pluginSearchPlaylists: (id, query) => ipcRenderer.invoke('plugin-search-playlists', id, query),
  cuttingDefaultFolder: () => ipcRenderer.invoke('cutting-default-folder'),
  creatorDownloadsConfig: (config) => ipcRenderer.invoke('creator-downloads-config', config),
  onCreatorDownload: (listener) => {
    ipcRenderer.on('creator-download', (_event, info) => listener(info));
  },
  cuttingDownload: (item) => ipcRenderer.invoke('cutting-download', item),
  cuttingDrag: (file) => ipcRenderer.send('cutting-drag', file),
  cuttingReveal: (file) => ipcRenderer.invoke('cutting-reveal', file),
  cuttingExists: (files) => ipcRenderer.invoke('cutting-exists', files),
  cuttingOpenFolder: (folder) => ipcRenderer.invoke('cutting-open-folder', folder),
  onPluginNotify: (listener) => {
    ipcRenderer.on('plugin-notify', (_event, message) => listener(message));
  },
  onPluginsChanged: (listener) => {
    ipcRenderer.on('plugins-changed', (_event, info) => listener(info));
  },
  // Plugin-API v3, "stage": figures behind the motion lyrics.
  stageGet: () => ipcRenderer.invoke('stage-get'),
  lyricsImagesPick: (folder) => ipcRenderer.invoke('lyrics-images-pick', typeof folder === 'string' ? folder : ''),
  lyricsImagesAdd: (folder) => ipcRenderer.invoke('lyrics-images-add', String(folder || '')),
  lyricsImagesRemove: (folder) => ipcRenderer.invoke('lyrics-images-remove', String(folder || '')),
  lyricsImagesRefresh: () => ipcRenderer.invoke('lyrics-images-refresh'),
  lyricsImagesGet: () => ipcRenderer.invoke('lyrics-images-get'),
  onLyricsImagesChanged: (listener) => {
    ipcRenderer.on('lyrics-images-changed', (_event, info) => listener(info || null));
  },
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },
  onStageScene: (listener) => {
    ipcRenderer.on('stage-scene', (_event, scene) => listener(scene || null));
  },
  mediaRedirectTarget: (url) => ipcRenderer.invoke('media-redirect-target', String(url || '')),
  // Sound quality (2.17): response headers of a media URL, header of a local file.
  mediaQuality: (url) => ipcRenderer.invoke('media-quality', String(url || '')),
  audioProbe: (filePath) => ipcRenderer.invoke('audio-probe', String(filePath || '')),
  // A media request was redirected to another origin (see main.js onMediaRedirect).
  onMediaRedirect: (listener) => {
    ipcRenderer.on('media-redirect', (_event, info) =>
      listener({ from: String((info && info.from) || ''), to: String((info && info.to) || '') })
    );
  },
  onDiscordStatus: (listener) => {
    ipcRenderer.on('discord-status', (_event, status) => listener(status));
  },
  // 2.15: is CleanMusic the active window (pause drawing while it is not)?
  onWindowActive: (listener) => {
    ipcRenderer.on('window-active', (_event, active) => listener(active !== false));
  },
  // 2.15: hardware acceleration – 'status' | 'set' ({ enabled }) | 'restart'.
  gpuAcceleration: (action, data) =>
    ipcRenderer.invoke('gpu-acceleration', String(action || 'status'), data && typeof data === 'object' ? { enabled: Boolean(data.enabled) } : null),

  // Optional source plugins (user-installed files in the plugin folder).
  pluginsList: (refresh) => ipcRenderer.invoke('plugins-list', Boolean(refresh)),
  pluginSetEnabled: (id, enabled) => ipcRenderer.invoke('plugin-set-enabled', id, Boolean(enabled)),
  pluginAction: (id, actionId) => ipcRenderer.invoke('plugin-action', id, actionId),
  pluginOpenFolder: () => ipcRenderer.invoke('plugin-open-folder'),
  pluginAddFile: () => ipcRenderer.invoke('plugin-add-file'),
  pluginImportDropped: (file) => {
    try {
      return ipcRenderer.invoke('plugin-import-dropped', webUtils.getPathForFile(file));
    } catch {
      return Promise.resolve({ error: 'Der Dateipfad konnte nicht gelesen werden.' });
    }
  },
  pluginSearch: (id, query, options) => ipcRenderer.invoke('plugin-search', id, query, options || null),
  pluginLookup: (id, url) => ipcRenderer.invoke('plugin-lookup', id, url),
  requestLink: (url) => ipcRenderer.invoke('request-link', url),
  lyricsGet: (query) => ipcRenderer.invoke('lyrics-get', query),
  lyricsSave: (input) => ipcRenderer.invoke('lyrics-save', input),
  lyricsOpen: () => ipcRenderer.invoke('lyrics-open'),
  artistPage: (query) => ipcRenderer.invoke('artist-page', query),
  artistReleases: (query) => ipcRenderer.invoke('artist-releases', query),
  notifyFollowReleases: (payload) => ipcRenderer.invoke('follow-notify', payload),
  alarmWake: () => ipcRenderer.invoke('alarm-wake'),
  alarmKeepAwake: (action) => ipcRenderer.invoke('alarm-keep-awake', action),
  albumTracks: (id) => ipcRenderer.invoke('album-tracks', id),
  audioBytes: (url, options) => ipcRenderer.invoke('audio-bytes', url, options || null),
  cutSave: (item) => ipcRenderer.invoke('cut-save', item),
  studioExport: (item) => ipcRenderer.invoke('studio-export', item),
  downloadsList: (folder) => ipcRenderer.invoke('downloads-list', folder || ''),
  onDeepLink: (listener) => {
    ipcRenderer.on('deep-link', (_event, link) => listener(link));
  },
  pluginDownload: (id, item) => ipcRenderer.invoke('plugin-download', id, item),
  pluginResolve: (id, refId, force) => ipcRenderer.invoke('plugin-resolve', id, refId, Boolean(force)),
  pluginMatch: (id, track) => ipcRenderer.invoke('plugin-match', id, track),

  // Social (Weg B): the main process holds the key and signs every request.
  socialInfo: () => ipcRenderer.invoke('social-info'),
  socialServerSet: (url) => ipcRenderer.invoke('social-server-set', String(url || '')),
  socialNameCheck: (name) => ipcRenderer.invoke('social-name-check', String(name || '')),
  socialSetup: () => ipcRenderer.invoke('social-setup'),
  socialRequest: (method, path, body) => ipcRenderer.invoke('social-request', { method, path, body: body || null }),
  // S3 rooms: connect | send | disconnect | status – the socket lives in the main process.
  socialRoom: (action, payload) => ipcRenderer.invoke('social-room', String(action || ''), payload || null),
  onSocialRoom: (listener) => {
    ipcRenderer.on('social-room', (_event, data) => listener(data));
  },
});
