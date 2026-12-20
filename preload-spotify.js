'use strict';

// Strict bridge for the Spotify test window (renderer/spotify.html).
// No Node access, no arbitrary IPC – only the Spotify test channels.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('spotifyBridge', {
  info: () => ipcRenderer.invoke('spotify-info'),
  status: () => ipcRenderer.invoke('spotify-status'),
  setClientId: (value) => ipcRenderer.invoke('spotify-set-client-id', String(value == null ? '' : value)),
  setPort: (value) => ipcRenderer.invoke('spotify-set-port', Number(value)),
  login: (input) => ipcRenderer.invoke('spotify-login', input && typeof input === 'object' ? input : {}),
  logout: () => ipcRenderer.invoke('spotify-logout'),
  token: () => ipcRenderer.invoke('spotify-token'),
  testPlay: (deviceId) => ipcRenderer.invoke('spotify-test-play', String(deviceId == null ? '' : deviceId)),
  copyReport: (text) => ipcRenderer.invoke('spotify-copy-report', String(text == null ? '' : text)),
});
