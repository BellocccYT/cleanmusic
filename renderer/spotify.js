'use strict';

/**
 * Spotify feasibility test window (Phase 1).
 *
 * Loads the official Web Playback SDK, logs every SDK event with a timestamp
 * and builds a plain-text report for the tester. The access token is only
 * fetched from the main process inside getOAuthToken and never stored in the
 * page, localStorage, the event log or the report.
 */
(function () {
  const $ = (selector) => document.querySelector(selector);
  const REPORT = window.CMSpotifyReport;
  const bridge = window.spotifyBridge || null;
  const SMOKE = /[?&]smoke=1(&|$)/.test(location.search);

  const state = {
    info: null,
    status: null,
    player: null,
    sdkReady: false,
    sdkError: '',
    deviceId: '',
    sawReady: false,
    events: [],
    connect: { status: 'idle' },
    testPlay: { started: false },
    latestState: null,
    lastStateKey: '',
    connecting: false,
    loginBusy: false,
    logCount: 0,
  };

  function localTime(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return String(value || '');
    const pad = (n, width) => String(n).padStart(width || 2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
  }

  function setStatus(selector, text, kind) {
    const el = $(selector);
    if (!el) return;
    el.textContent = text || '';
    el.className = `status${kind ? ` ${kind}` : ''}`;
  }

  function appendLog(text, kind) {
    const box = $('#event-log');
    if (!box) return;
    if (!state.logCount) box.textContent = '';
    state.logCount += 1;
    const line = document.createElement('div');
    line.className = `line${kind ? ` ${kind}` : ''}`;
    line.textContent = text;
    box.appendChild(line);
    while (box.children.length > 160) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  function logEvent(type, message) {
    const at = new Date().toISOString();
    const text = REPORT.sanitizeReportText(message || '', 200);
    state.events.push({ at, type, message: text });
    let kind = '';
    if (/(?:^|_)error$|^autoplay_failed$/.test(type)) kind = 'err';
    else if (type === 'ready') kind = 'ok';
    else if (type === 'not_ready') kind = 'warn';
    appendLog(`${localTime(at)} ${type}${text ? `: ${text}` : ''}`, kind);
  }

  function updateAuthUi() {
    const status = state.status || { available: false, loggedIn: false, clientId: '', port: 4793, redirectUri: 'http://127.0.0.1:4793/callback' };
    const chip = $('#auth-chip');
    if (chip) {
      chip.textContent = status.loggedIn ? 'Angemeldet' : 'Nicht angemeldet';
      chip.className = `chip${status.loggedIn ? ' ok' : ''}`;
    }
    const clientInput = $('#client-id');
    if (clientInput && document.activeElement !== clientInput) clientInput.value = status.clientId || '';
    const redirect = $('#redirect-uri');
    if (redirect) redirect.textContent = status.redirectUri;
    const portInput = $('#port-input');
    if (portInput && document.activeElement !== portInput) portInput.value = String(status.port || 4793);
    const loginBtn = $('#btn-login');
    if (loginBtn) loginBtn.disabled = !status.available || state.loginBusy;
    const logoutBtn = $('#btn-logout');
    if (logoutBtn) logoutBtn.disabled = !status.available || !status.loggedIn;
    updateSdkUi();
  }

  function updateSdkUi() {
    const status = state.status || {};
    const sdkChip = $('#sdk-state');
    if (sdkChip) {
      if (state.sdkReady) {
        sdkChip.textContent = 'SDK: bereit';
        sdkChip.className = 'chip ok';
      } else if (state.sdkError) {
        sdkChip.textContent = 'SDK: nicht geladen';
        sdkChip.className = 'chip err';
      } else {
        sdkChip.textContent = 'SDK: wird geladen …';
        sdkChip.className = 'chip';
      }
    }
    const canConnect = Boolean(status.available && status.loggedIn && state.sdkReady && !state.connecting && !state.player);
    const connectBtn = $('#btn-connect');
    if (connectBtn) connectBtn.disabled = !canConnect;
    const testBtn = $('#btn-test-play');
    if (testBtn) testBtn.disabled = !state.deviceId || !state.player;
    updateTestPlayText();
  }

  function updatePlayerStateText() {
    const el = $('#player-state');
    if (!el) return;
    if (!state.latestState) {
      el.textContent = '';
      el.className = 'status';
      return;
    }
    const latest = state.latestState;
    if (!latest.hasTrack) {
      el.textContent = 'Player-State: kein Titel geladen.';
      el.className = 'status';
      return;
    }
    el.textContent = `Player-State: ${latest.paused ? 'pausiert' : 'läuft'} · Position ${Math.round(latest.position / 100) / 10} s von ${Math.round(latest.duration / 100) / 10} s`;
    el.className = `status${!latest.paused ? ' ok' : ''}`;
  }

  function soundNow() {
    const latest = state.latestState;
    return Boolean(latest && !latest.paused && latest.hasTrack && latest.position > 0);
  }

  function updateTestPlayText() {
    const el = $('#test-play-status');
    if (!el) return;
    const tp = state.testPlay;
    if (!tp || !tp.started) {
      el.textContent = '';
      el.className = 'status';
      return;
    }
    const ok = tp.status >= 200 && tp.status < 300;
    const parts = [
      `Testtitel: HTTP ${tp.status || 0}`,
      `Gerät erschienen: ${state.sawReady ? 'ja' : 'nein'}`,
      `Ton laut Player-State: ${soundNow() ? 'ja' : 'nein'}`,
    ];
    if (tp.error) parts.push(`Meldung: ${tp.error}`);
    el.textContent = parts.join(' · ');
    el.className = `status ${ok ? (soundNow() ? 'ok' : 'warn') : 'err'}`;
  }

  function buildCurrentReport() {
    const latest = state.latestState;
    const testPlay = state.testPlay && state.testPlay.started
      ? {
          started: true,
          status: state.testPlay.status,
          error: state.testPlay.error || '',
          device: state.sawReady,
          sound: soundNow(),
          positionMs: latest ? latest.position : undefined,
          paused: latest ? latest.paused : undefined,
        }
      : { started: false };
    return REPORT.buildReport({
      appVersion: state.info && state.info.version ? state.info.version : '',
      widevine: state.info && state.info.widevine ? state.info.widevine : { found: false, version: '' },
      events: state.events,
      connect: state.connect,
      testPlay,
    });
  }

  function loadSdk() {
    window.onSpotifyWebPlaybackSDKReady = () => {
      state.sdkReady = true;
      appendLog(`${localTime(new Date().toISOString())} Spotify Web Playback SDK geladen`, 'ok');
      updateSdkUi();
    };
    if (SMOKE) {
      state.sdkError = 'smoke';
      updateSdkUi();
      return;
    }
    if (window.Spotify && typeof window.Spotify.Player === 'function') {
      window.onSpotifyWebPlaybackSDKReady();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://sdk.scdn.co/spotify-player.js';
    script.async = true;
    script.onerror = () => {
      state.sdkError = 'script';
      setStatus('#connect-status', 'Das Spotify-SDK konnte nicht geladen werden (Internetverbindung prüfen).', 'err');
      appendLog(`${localTime(new Date().toISOString())} SDK-Skript konnte nicht geladen werden`, 'err');
      updateSdkUi();
    };
    document.head.appendChild(script);
  }

  async function refreshStatus() {
    if (!bridge) return null;
    state.status = await bridge.status();
    updateAuthUi();
    return state.status;
  }

  async function connectPlayer() {
    if (!bridge) return;
    if (!state.status || !state.status.loggedIn) {
      setStatus('#connect-status', 'Bitte zuerst anmelden.', 'err');
      return;
    }
    if (!state.sdkReady || !window.Spotify || typeof window.Spotify.Player !== 'function') {
      setStatus('#connect-status', 'Das Spotify-SDK ist noch nicht geladen.', 'err');
      return;
    }
    if (state.connecting) return;
    if (state.player) {
      try {
        state.player.disconnect();
      } catch {
        /* ignore */
      }
      state.player = null;
    }
    state.deviceId = '';
    state.sawReady = false;
    state.latestState = null;
    state.lastStateKey = '';
    state.connecting = true;
    state.connect = { status: 'idle' };
    setStatus('#connect-status', 'Verbinde mit dem Spotify-SDK …', '');
    updateSdkUi();
    updatePlayerStateText();

    let player;
    try {
      player = new window.Spotify.Player({
        name: 'CleanMusic',
        getOAuthToken: (callback) => {
          bridge
            .token()
            .then((result) => {
              if (result && result.ok && typeof result.token === 'string' && result.token) {
                callback(result.token);
              } else {
                logEvent('authentication_error', 'Kein gültiges Token – bitte neu anmelden.');
                setStatus('#connect-status', 'Kein gültiges Token – bitte neu anmelden.', 'err');
              }
            })
            .catch(() => {
              logEvent('authentication_error', 'Token konnte nicht geladen werden.');
              setStatus('#connect-status', 'Token konnte nicht geladen werden.', 'err');
            });
        },
        volume: 0.5,
      });
    } catch (error) {
      state.connecting = false;
      const message = REPORT.sanitizeReportText((error && error.message) || String(error), 160);
      state.connect = { status: 'error', message };
      logEvent('initialization_error', message);
      setStatus('#connect-status', `SDK konnte nicht erstellt werden: ${message}`, 'err');
      updateSdkUi();
      return;
    }

    state.player = player;
    const on = (name, handler) => {
      try {
        player.addListener(name, handler);
      } catch {
        /* ignore */
      }
    };
    on('ready', (payload) => {
      state.sawReady = true;
      state.deviceId = payload && typeof payload.device_id === 'string' ? payload.device_id : '';
      logEvent('ready', '');
      setStatus('#connect-status', 'SDK ist bereit. Das Gerät „CleanMusic“ ist erschienen.', 'ok');
      updateSdkUi();
    });
    on('not_ready', () => {
      state.deviceId = '';
      logEvent('not_ready', '');
      setStatus('#connect-status', 'Das Gerät ist nicht mehr bereit (z. B. offline).', 'warn');
      updateSdkUi();
    });
    ['initialization_error', 'authentication_error', 'account_error', 'playback_error'].forEach((type) => {
      on(type, (payload) => {
        const message = REPORT.sanitizeReportText(payload && payload.message ? payload.message : 'unbekannt', 200);
        logEvent(type, message);
        let hint = '';
        if (type === 'initialization_error') hint = ' (Widevine/CDM oder EME nicht bereit – Internet prüfen und CleanMusic neu starten)';
        else if (type === 'account_error') hint = ' (Spotify Premium nötig)';
        else if (type === 'authentication_error') hint = ' (bitte neu anmelden)';
        else if (type === 'playback_error') hint = ' (Wiedergabe fehlgeschlagen)';
        setStatus('#connect-status', `${type}: ${message}${hint}`, 'err');
        updateSdkUi();
      });
    });
    on('autoplay_failed', () => {
      logEvent('autoplay_failed', '');
      setStatus('#connect-status', 'autoplay_failed: Der Browser hat das Abspielen blockiert.', 'err');
    });
    on('player_state_changed', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const track = payload.track_window && payload.track_window.current_track ? payload.track_window.current_track : null;
      state.latestState = {
        paused: Boolean(payload.paused),
        position: Number(payload.position) || 0,
        duration: Number(payload.duration) || 0,
        hasTrack: Boolean(track && track.type === 'track'),
      };
      updatePlayerStateText();
      updateTestPlayText();
      const key = `${state.latestState.paused}|${state.latestState.hasTrack}`;
      if (key !== state.lastStateKey) {
        state.lastStateKey = key;
        appendLog(
          `${localTime(new Date().toISOString())} player_state_changed (paused=${state.latestState.paused}, Position ${Math.round(state.latestState.position)} ms)`,
          ''
        );
      }
    });

    const started = Date.now();
    const connectResult = Promise.resolve()
      .then(() => player.connect())
      .then((value) => ({ kind: 'result', value }))
      .catch((error) => ({ kind: 'error', message: REPORT.sanitizeReportText((error && error.message) || String(error), 160) }));
    const timeout = new Promise((resolve) => setTimeout(() => resolve({ kind: 'timeout' }), 15000));
    const outcome = await Promise.race([connectResult, timeout]);
    state.connecting = false;
    if (outcome.kind === 'result') {
      if (outcome.value === false) {
        state.connect = { status: 'false' };
        setStatus('#connect-status', 'connect(): false – die Verbindung wurde abgelehnt.', 'err');
      } else {
        state.connect = { status: 'ok', value: true };
        setStatus('#connect-status', `connect(): true nach ${Date.now() - started} ms.`, 'ok');
      }
    } else if (outcome.kind === 'timeout') {
      state.connect = { status: 'timeout', ms: 15000 };
      setStatus(
        '#connect-status',
        'connect(): Timeout nach 15 s. Das SDK hat nicht geantwortet – bitte „Bericht kopieren“ und den Bericht schicken.',
        'err'
      );
      connectResult.then((late) => {
        const value = late.kind === 'result' ? String(late.value) : `Fehler: ${late.message || 'unbekannt'}`;
        logEvent('connect_spaet', `nach Timeout: ${value}`);
        if (!state.connecting) setStatus('#connect-status', `connect(): Timeout nach 15 s (später: ${value}).`, 'warn');
      });
    } else {
      state.connect = { status: 'error', message: outcome.message || 'unbekannt' };
      setStatus('#connect-status', `connect(): Fehler: ${state.connect.message}`, 'err');
    }
    updateSdkUi();
  }

  async function runTestPlay() {
    if (!bridge || !state.deviceId) return;
    state.testPlay = { started: true, status: 0, error: '' };
    appendLog(`${localTime(new Date().toISOString())} Testtitel wird über die Web-API angefordert …`);
    setStatus('#test-play-status', 'Testtitel wird angefordert …', '');
    const result = await bridge.testPlay(state.deviceId).catch(() => ({ ok: false, status: 0, error: 'ipc' }));
    state.testPlay.status = Number(result && result.status) || 0;
    state.testPlay.error = result && result.error ? REPORT.sanitizeReportText(result.error, 160) : '';
    appendLog(
      `${localTime(new Date().toISOString())} Web-API PUT /v1/me/player/play → HTTP ${state.testPlay.status}${state.testPlay.error ? ` · ${state.testPlay.error}` : ''}`,
      result && result.ok ? 'ok' : 'err'
    );
    updateTestPlayText();
  }

  async function copyReport() {
    const text = buildCurrentReport();
    const preview = $('#report-preview');
    if (preview) preview.value = text;
    const copied = bridge ? await bridge.copyReport(text).catch(() => false) : false;
    setStatus(
      '#report-status',
      copied ? 'Bericht in die Zwischenablage kopiert.' : 'Bitte den Bericht unten markieren und kopieren.',
      copied ? 'ok' : 'warn'
    );
  }

  function authErrorText(code) {
    switch (code) {
      case 'no-client-id':
        return 'Bitte zuerst eine gültige Client-ID eintragen.';
      case 'insecure':
        return 'Sicherer Schlüsselspeicher (safeStorage) ist nicht verfügbar – Spotify ist auf diesem PC nicht nutzbar.';
      case 'access_denied':
        return 'Die Anmeldung wurde im Browser abgebrochen.';
      case 'timeout':
        return 'Zeitüberschreitung: Die Anmeldung im Browser wurde nicht abgeschlossen.';
      case 'canceled':
        return 'Die Anmeldung wurde durch einen neuen Versuch ersetzt.';
      case 'browser':
        return 'Der Browser konnte nicht geöffnet werden.';
      case 'auth-error':
        return 'Spotify hat die Anmeldung abgelehnt.';
      case 'invalid_grant':
        return 'Der Anmelde-Code war ungültig oder abgelaufen. Bitte erneut versuchen.';
      default:
        return `Anmeldung fehlgeschlagen (${code || 'unbekannt'}).`;
    }
  }

  function wireEvents() {
    const saveId = $('#btn-save-id');
    if (saveId) {
      saveId.addEventListener('click', async () => {
        const value = ($('#client-id').value || '').trim();
        const result = await bridge.setClientId(value);
        state.status = result;
        if (result && result.error === 'invalid-client-id') {
          setStatus('#client-status', 'Bitte eine gültige Client-ID eintragen (16–64 Buchstaben/Ziffern).', 'err');
          return;
        }
        setStatus('#client-status', 'Client-ID gespeichert.', 'ok');
        updateAuthUi();
      });
    }

    const copyRedirect = $('#btn-copy-redirect');
    if (copyRedirect) {
      copyRedirect.addEventListener('click', async () => {
        const text = ($('#redirect-uri') && $('#redirect-uri').textContent) || '';
        const ok = await bridge.copyReport(text).catch(() => false);
        setStatus('#client-status', ok ? 'Redirect-URI kopiert.' : 'Bitte die Adresse markieren und kopieren.', ok ? 'ok' : 'warn');
      });
    }

    const savePort = $('#btn-save-port');
    if (savePort) {
      savePort.addEventListener('click', async () => {
        const result = await bridge.setPort(Number(($('#port-input') || {}).value));
        state.status = result;
        if (result && result.error === 'invalid-port') {
          setStatus('#auth-status', 'Bitte einen Port zwischen 1024 und 65535 eintragen.', 'err');
          return;
        }
        const box = $('#port-box');
        if (box) box.hidden = true;
        setStatus('#auth-status', 'Port gespeichert. Die Redirect-URI oben wurde angepasst.', 'ok');
        updateAuthUi();
      });
    }

    const loginBtn = $('#btn-login');
    if (loginBtn) {
      loginBtn.addEventListener('click', async () => {
        if (state.loginBusy) return;
        const raw = ($('#client-id').value || '').trim();
        if (!raw) {
          setStatus('#auth-status', 'Bitte zuerst die Client-ID eintragen.', 'err');
          return;
        }
        const saved = await bridge.setClientId(raw);
        state.status = saved;
        if (saved && saved.error === 'invalid-client-id') {
          setStatus('#auth-status', 'Die Client-ID sieht ungültig aus (16–64 Buchstaben/Ziffern).', 'err');
          return;
        }
        state.loginBusy = true;
        updateAuthUi();
        setStatus('#auth-status', 'Browser geöffnet – bitte dort mit dem Premium-Konto anmelden und den Zugriff erlauben …', '');
        const requestedPort = Number(($('#port-input') || {}).value) || (saved && saved.port) || 4793;
        const result = await bridge.login({ port: requestedPort }).catch(() => ({ ok: false, error: 'ipc' }));
        state.loginBusy = false;
        await refreshStatus();
        if (result && result.ok) {
          const box = $('#port-box');
          if (box) box.hidden = true;
          setStatus('#auth-status', 'Angemeldet. Die Tokens sind verschlüsselt auf diesem PC gespeichert.', 'ok');
          appendLog(`${localTime(new Date().toISOString())} Anmeldung erfolgreich`, 'ok');
        } else if (result && result.error === 'port-in-use') {
          const box = $('#port-box');
          if (box) box.hidden = false;
          setStatus(
            '#auth-status',
            `Port ${result.port || requestedPort} ist belegt. Bitte unten einen anderen Port wählen und erneut anmelden.`,
            'err'
          );
        } else {
          setStatus('#auth-status', authErrorText(result && result.error), 'err');
          if (result && result.detail) appendLog(`${localTime(new Date().toISOString())} Anmeldung abgelehnt: ${REPORT.sanitizeReportText(result.detail, 160)}`, 'err');
        }
        updateAuthUi();
      });
    }

    const logoutBtn = $('#btn-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        if (state.player) {
          try {
            state.player.disconnect();
          } catch {
            /* ignore */
          }
          state.player = null;
        }
        state.deviceId = '';
        state.sawReady = false;
        state.latestState = null;
        state.connecting = false;
        state.connect = { status: 'idle' };
        state.testPlay = { started: false };
        await bridge.logout();
        await refreshStatus();
        setStatus('#auth-status', 'Abgemeldet. spotify.json wurde von diesem PC gelöscht.', 'ok');
        setStatus('#connect-status', '');
        setStatus('#test-play-status', '');
        updatePlayerStateText();
        updateSdkUi();
      });
    }

    const connectBtn = $('#btn-connect');
    if (connectBtn) connectBtn.addEventListener('click', connectPlayer);

    const testBtn = $('#btn-test-play');
    if (testBtn) testBtn.addEventListener('click', runTestPlay);

    const copyBtn = $('#btn-copy-report');
    if (copyBtn) copyBtn.addEventListener('click', copyReport);
  }

  async function init() {
    wireEvents();
    if (!bridge) {
      setStatus('#auth-status', 'Diese Testseite läuft nur in der CleanMusic-Desktop-App.', 'err');
      updateSdkUi();
      return;
    }
    try {
      const info = await bridge.info();
      const status = await bridge.status();
      state.info = info;
      state.status = status;
      const versionEl = $('#app-version');
      if (versionEl) versionEl.textContent = `Version ${(info && info.version) || '?'}`;
      const widevineEl = $('#widevine-state');
      if (widevineEl) {
        if (info && info.widevine && info.widevine.found) {
          widevineEl.textContent = `Widevine-CDM: gefunden (Version ${info.widevine.version || 'unbekannt'})`;
          widevineEl.className = 'chip ok';
        } else {
          widevineEl.textContent = 'Widevine-CDM: nicht gefunden – Internet prüfen und CleanMusic neu starten';
          widevineEl.className = 'chip err';
        }
      }
      if (!status.available) {
        setStatus('#auth-status', 'Sicherer Schlüsselspeicher (safeStorage) ist nicht verfügbar – Spotify ist auf diesem PC nicht nutzbar.', 'err');
      } else if (status.loggedIn) {
        setStatus('#auth-status', 'Angemeldet. Die Tokens sind verschlüsselt auf diesem PC gespeichert.', 'ok');
      } else {
        setStatus('#auth-status', 'Nicht angemeldet. Client-ID eintragen und anmelden.', '');
      }
      updateAuthUi();
      loadSdk();
    } catch (error) {
      setStatus('#auth-status', `Fehler beim Laden des Status: ${REPORT.sanitizeReportText((error && error.message) || String(error), 160)}`, 'err');
    }
  }

  init();
})();
