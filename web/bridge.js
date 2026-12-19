'use strict';

/**
 * CleanMusic Web – Brücke statt `preload.js`.
 *
 * Die Web-App ist dieselbe Oberfläche wie am Desktop (`renderer/`), nur ohne
 * Electron. Diese Datei stellt `window.cm` bereit, genau wie `preload.js` es
 * tut, und beantwortet die Anfragen der Oberfläche direkt im Browser:
 *
 *   - Apple Music (itunes.apple.com)      → fetch, CORS erlaubt
 *   - Deezer (api.deezer.com)             → JSONP, weil Deezer keinen
 *                                           CORS-Kopf schickt (getestet)
 *   - Radio (de1.api.radio-browser.info)  → fetch
 *   - Songtexte (lrclib.net, lyrics.ovh)  → fetch
 *
 * Was es hier nicht gibt, gibt es bewusst nicht: Plugins, Cutter, Downloads,
 * Discord, Mini-Player, Tray, Fernbedienung, Update-Installer. Alle Wege dafür
 * antworten freundlich mit „nur in der Desktop-App“, damit die Oberfläche
 * sauber weiterläuft.
 *
 * Alles bleibt lokal: Einstellungen, Favoriten, Playlists und Verlauf liegen in
 * `localStorage` (wie in der Desktop-App), es gibt kein Konto und keine
 * Telemetrie.
 */

(function () {
  const root = document.documentElement;
  const APP_VERSION = '__APP_VERSION__';
  const NARROW = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
  // Für Prüfung/Demo: ?layout=mobile oder ?layout=desktop erzwingt eine Ansicht.
  const FORCED = (new URLSearchParams(location.search).get('layout') || '').toLowerCase();
  const START_VIEW = (new URLSearchParams(location.search).get('view') || '').toLowerCase();
  // Adresse/Passwort aus der Adresszeile einmal übernehmen – danach fliegen
  // sie sofort raus (Verlauf, Screenshots, Lesezeichen).
  const GIVEN_TOKEN = new URLSearchParams(location.search).get('token') || new URLSearchParams(location.search).get('k') || '';
  const GIVEN_HELPER = (new URLSearchParams(location.search).get('helper') || '').replace(/\/+$/, '');

  // Frisches Profil: kein Erste-Schritte-Assistent (der beschreibt die
  // Desktop-App), keine „Neu in dieser Version“-Karte beim ersten Besuch und
  // gleich die schlanke Ansicht – weniger Knöpfe, mehr Musik.
  try {
    if (localStorage.getItem('cleanmusic.settings.v1') === null) {
      localStorage.setItem(
        'cleanmusic.settings.v1',
        JSON.stringify({ onboarded: true, layout: 'simple', background: 'none' })
      );
    }
    if (localStorage.getItem('cleanmusic.seenversion.v1') === null) {
      localStorage.setItem('cleanmusic.seenversion.v1', JSON.stringify(APP_VERSION));
    }
  } catch {
    /* gesperrter Speicher – die App läuft trotzdem */
  }

  /* ------------------------------------------------------------------ *
   * Layout: Handy-Oberfläche auf schmalen/berührenden Geräten
   * ------------------------------------------------------------------ */

  function applyLayout() {
    const touch = (navigator.maxTouchPoints || 0) > 0;
    const narrow = NARROW ? NARROW.matches : window.innerWidth < 900;
    if (FORCED === 'mobile') root.dataset.mobile = '1';
    else if (FORCED === 'desktop') delete root.dataset.mobile;
    else if (narrow || (touch && window.innerWidth < 1100)) root.dataset.mobile = '1';
    else delete root.dataset.mobile;

    // Das Handy-Stylesheet hängt an einer Media-Query; bei erzwungener Ansicht
    // muss es auch in einem breiten Fenster gelten (Vorschau).
    const sheet = document.querySelector('link[href="mobile.css"]');
    if (sheet) sheet.media = root.dataset.mobile ? 'all' : '(max-width: 900px)';

    syncShell();
  }

  /* ------------------------------------------------------------------ *
   * Handy-Navigation (Tab-Leiste unten) – dieselbe Hülle wie in der
   * Android-App, damit `mobile.css` ein vollständiges Layout bekommt.
   * ------------------------------------------------------------------ */

  const TAB_ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"></path><path d="M5 9.5V21h14V9.5"></path><path d="M10 21v-6h4v6"></path>',
    search: '<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>',
    radio:
      '<circle cx="12" cy="12" r="2"></circle><path d="M8.5 8.5a5 5 0 0 0 0 7"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M5.6 5.6a9 9 0 0 0 0 12.8"></path><path d="M18.4 5.6a9 9 0 0 1 0 12.8"></path>',
    favorites:
      '<path d="M12 20.2s-7.2-4.4-9.2-8.9C1.5 8.1 3.4 4.6 6.9 4.6c2.2 0 3.9 1.3 5.1 3 1.2-1.7 2.9-3 5.1-3 3.5 0 5.4 3.5 4.1 6.7-2 4.5-9.2 8.9-9.2 8.9Z"></path>',
    more: '<circle cx="5" cy="12" r="1.4"></circle><circle cx="12" cy="12" r="1.4"></circle><circle cx="19" cy="12" r="1.4"></circle>',
  };
  // [Ansicht, i18n-Schlüssel, deutscher Ersatz]. Die Sprache stellt app.js
  // erst beim Start ein – deshalb tragen die Texte zusätzlich data-i18n und
  // applyStatic() zieht sie nach, falls die Leiste vorher entsteht.
  const TABS = [
    ['home', 'nav.home', 'Home'],
    ['search', 'nav.search', 'Suche'],
    ['radio', 'nav.radio', 'Radio'],
    ['favorites', 'nav.favorites', 'Favoriten'],
    ['more', 'nav.more', 'Mehr'],
  ];

  function shellText(key, fallback) {
    const i18n = window.CMI18n;
    return i18n && i18n.has(key) ? i18n.t(key) : fallback;
  }

  function activeViewName() {
    const view = document.querySelector('.view.active');
    return view && view.id ? view.id.replace(/^view-/, '') : '';
  }

  function syncTabs() {
    const bar = document.getElementById('m-tabbar');
    if (!bar) return;
    const current = activeViewName();
    const main = TABS.some(([view]) => view === current && view !== 'more');
    const moreOpen = root.classList.contains('m-more');
    bar.querySelectorAll('.m-tab').forEach((tab) => {
      const view = tab.dataset.mView;
      const on = view === 'more' ? moreOpen || (!main && Boolean(current)) : !moreOpen && view === current;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-current', on ? 'page' : 'false');
    });
    const input = document.getElementById('global-search');
    const search = document.getElementById('view-search');
    if (search) search.classList.toggle('m-search-empty', !input || !input.value.trim());
  }

  function closeMore() {
    root.classList.remove('m-more');
    syncTabs();
  }

  function buildMobileShell() {
    const app = document.getElementById('app');
    if (!app || document.getElementById('m-tabbar')) return;

    const bar = document.createElement('nav');
    bar.id = 'm-tabbar';
    bar.setAttribute('aria-label', shellText('nav.main', 'Hauptnavigation'));
    bar.dataset.i18nAriaLabel = 'nav.main';
    TABS.forEach(([view, key, fallback]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'm-tab';
      button.dataset.mView = view;
      button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${TAB_ICONS[view]}</svg><span data-i18n="${key}"></span>`;
      button.querySelector('span').textContent = shellText(key, fallback);
      bar.append(button);
    });
    app.append(bar);

    const backdrop = document.createElement('div');
    backdrop.id = 'm-sheet-backdrop';
    app.append(backdrop);

    bar.addEventListener('click', (event) => {
      const tab = event.target.closest('.m-tab');
      if (!tab) return;
      const view = tab.dataset.mView;
      if (view === 'more') {
        root.classList.toggle('m-more');
        syncTabs();
        return;
      }
      root.classList.remove('m-more');
      const app = window.CleanMusic;
      if (app && typeof app.showView === 'function') app.showView(view);
      else {
        const nav = document.querySelector(`#sidebar .nav-item[data-view="${view}"]`);
        if (nav) nav.click();
      }
      const content = document.getElementById('content');
      if (content) content.scrollTop = 0;
      syncTabs();
    });
    backdrop.addEventListener('click', closeMore);

    const sidebar = document.getElementById('sidebar');
    if (sidebar) {
      const head = document.createElement('div');
      head.className = 'm-sheet-head';
      head.innerHTML =
        '<strong data-i18n="nav.more"></strong><button type="button" class="m-sheet-close" data-i18n-aria-label="common.close">×</button>';
      head.querySelector('strong').textContent = shellText('nav.more', 'Mehr');
      head.querySelector('.m-sheet-close').setAttribute('aria-label', shellText('common.close', 'Schließen'));
      sidebar.prepend(head);
      head.querySelector('.m-sheet-close').addEventListener('click', closeMore);
      sidebar.addEventListener('click', (event) => {
        if (event.target.closest('.nav-item, #playlist-nav button, #playlist-nav [data-playlist]')) setTimeout(closeMore, 0);
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && root.classList.contains('m-more')) closeMore();
    });

    const observer = new MutationObserver(syncTabs);
    document.querySelectorAll('.view').forEach((view) => observer.observe(view, { attributes: true, attributeFilter: ['class'] }));

    const globalSearch = document.getElementById('global-search');
    if (globalSearch) globalSearch.addEventListener('input', syncTabs);

    // Mini-Player: Tippen auf Cover/Titel öffnet den Vollbild-Player, und eine
    // dünne Fortschrittslinie sitzt oben am Player.
    const playerbar = document.getElementById('playerbar');
    const np = playerbar && playerbar.querySelector('.np');
    if (np) {
      np.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        const fs = document.getElementById('btn-fullscreen');
        if (fs && !fs.disabled) fs.click();
      });
    }

    if (playerbar && !document.getElementById('m-progress')) {
      const progress = document.createElement('div');
      progress.id = 'm-progress';
      progress.innerHTML = '<i></i>';
      playerbar.prepend(progress);
      const fill = progress.firstChild;
      const audio = document.getElementById('audio');
      if (audio) {
        const paint = () => {
          const dur = Number(audio.duration);
          const ratio = Number.isFinite(dur) && dur > 0 ? Math.min(1, audio.currentTime / dur) : 0;
          fill.style.width = `${(ratio * 100).toFixed(2)}%`;
        };
        ['timeupdate', 'loadedmetadata', 'emptied', 'seeked'].forEach((name) => audio.addEventListener(name, paint));
      }
    }

    syncTabs();
  }

  function removeMobileShell() {
    root.classList.remove('m-more');
    const bar = document.getElementById('m-tabbar');
    const backdrop = document.getElementById('m-sheet-backdrop');
    const head = document.querySelector('#sidebar .m-sheet-head');
    if (bar) bar.remove();
    if (backdrop) backdrop.remove();
    if (head) head.remove();
  }

  function syncShell() {
    if (!document.getElementById('app')) return;
    if (root.dataset.mobile === '1') buildMobileShell();
    else removeMobileShell();
    mountChrome();
    // `syncConnectButton` liest `helper` – das existiert beim allerersten
    // Aufruf (noch vor den Deklarationen) nicht. Aufruf kommt deshalb aus
    // probeHelper/pluginsList/DOMContentLoaded, nicht von hier.
  }

  document.addEventListener('DOMContentLoaded', syncShell);

  // `?view=search` (z. B. aus Manifest-Verknüpfungen) öffnet direkt eine Ansicht.
  if (START_VIEW) {
    const go = (tries) => {
      if (window.CleanMusic && typeof window.CleanMusic.showView === 'function') {
        window.CleanMusic.showView(START_VIEW);
        return;
      }
      if (tries < 40) setTimeout(() => go(tries + 1), 150);
    };
    setTimeout(() => go(0), 500);
  }

  /* ------------------------------------------------------------------ *
   * Netzwerk
   * ------------------------------------------------------------------ */

  const HOSTS = new Set([
    'itunes.apple.com',
    'api.deezer.com',
    'de1.api.radio-browser.info',
    'lrclib.net',
    'api.lyrics.ovh',
  ]);

  const TRANSIENT = /HTTP 5\d\d|Netzwerk|Failed to fetch|NetworkError|abort|timeout|Zeitüberschreitung/i;

  function friendly(error) {
    const message = String((error && error.message) || error || '');
    if (/ERR_|Failed to fetch|NetworkError|Load failed/i.test(message)) {
      return new Error('Keine Verbindung. Bitte gleich erneut versuchen.');
    }
    if (/abort|timeout|Zeitüberschreitung/i.test(message)) {
      return new Error('Zeitüberschreitung – der Dienst antwortet gerade nicht.');
    }
    return error instanceof Error ? error : new Error(message || 'Netzwerkfehler');
  }

  function allowed(url) {
    try {
      const target = new URL(url);
      return target.protocol === 'https:' && HOSTS.has(target.hostname);
    } catch {
      return false;
    }
  }

  let jsonpSeq = 0;

  /** Deezer schickt keinen CORS-Kopf – deshalb JSONP (wie in den 2000ern). */
  function jsonp(url, timeoutMs) {
    return new Promise((resolve, reject) => {
      const name = `__cmJsonp${(jsonpSeq += 1)}`;
      const script = document.createElement('script');
      let done = false;

      function cleanup() {
        done = true;
        clearTimeout(timer);
        try {
          delete window[name];
        } catch {
          window[name] = undefined;
        }
        script.remove();
      }

      const timer = setTimeout(() => {
        if (done) return;
        cleanup();
        reject(new Error('Zeitüberschreitung – Deezer antwortet nicht.'));
      }, timeoutMs);

      window[name] = (data) => {
        if (done) return;
        cleanup();
        resolve(data);
      };
      script.onerror = () => {
        if (done) return;
        cleanup();
        reject(new Error('Deezer nicht erreichbar.'));
      };
      script.async = true;
      script.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${name}`;
      document.head.appendChild(script);
    });
  }

  async function requestJson(url, timeoutMs = 12000, attempt = 0) {
    if (!allowed(url)) throw new Error('Diese Adresse ist in der Web-App nicht erlaubt.');
    const host = new URL(url).hostname;
    try {
      if (host === 'api.deezer.com') return await jsonp(url, timeoutMs);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { accept: 'application/json' },
          credentials: 'omit',
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!data || typeof data !== 'object') throw new Error('Ungültige Antwort');
        return data;
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      if (attempt < 2 && TRANSIENT.test(String((error && error.message) || error))) {
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
        return requestJson(url, timeoutMs, attempt + 1);
      }
      throw friendly(error);
    }
  }

  /* ------------------------------------------------------------------ *
   * Normalisierung – dieselben Formen wie main.js und die Handy-App
   * ------------------------------------------------------------------ */

  function cleanText(value, max = 300) {
    return String(value == null ? '' : value)
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function cleanLyrics(value, max = 20000) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, max);
  }

  function cleanUrl(value, pattern = /^https?:\/\//i, max = 900) {
    const text = cleanText(value, max);
    if (!pattern.test(text)) return '';
    try {
      const url = new URL(text);
      if (url.username || url.password) return '';
      return url.href;
    } catch {
      return '';
    }
  }

  function normalizeItunes(json) {
    const results = json && Array.isArray(json.results) ? json.results : [];
    return results
      .filter((track) => track && track.kind === 'song' && track.previewUrl)
      .map((track) => ({
        id: `apple:${track.trackId}`,
        source: 'apple',
        sourceLabel: 'Apple Music',
        title: track.trackName || 'Unbekannt',
        artist: track.artistName || '',
        album: track.collectionName || '',
        artwork: track.artworkUrl100 ? track.artworkUrl100.replace('100x100bb', '600x600bb') : '',
        duration: Math.round((Number(track.trackTimeMillis) || 0) / 1000),
        preview: track.previewUrl,
        link: track.trackViewUrl || '',
        artistId: track.artistId ? String(track.artistId) : null,
      }));
  }

  const DEEZER_PLACEHOLDER = 'd41d8cd98f00b204e9800998ecf8427e';

  function deezerCover(album) {
    const url = (album && (album.cover_xl || album.cover_big || album.cover_medium)) || '';
    return url.includes(DEEZER_PLACEHOLDER) ? '' : url;
  }

  function normalizeDeezer(json) {
    const data = json && Array.isArray(json.data) ? json.data : [];
    return data
      .filter((track) => track && track.preview)
      .map((track) => ({
        id: `deezer:${track.id}`,
        source: 'deezer',
        sourceLabel: 'Deezer',
        title: track.title_short || track.title || 'Unbekannt',
        artist: (track.artist && track.artist.name) || '',
        album: (track.album && track.album.title) || '',
        artwork: deezerCover(track.album),
        duration: Number(track.duration) || 0,
        preview: track.preview,
        link: track.link || '',
        artistId: track.artist && track.artist.id ? String(track.artist.id) : null,
      }));
  }

  function interleaveTracks(first, second) {
    const out = [];
    const seen = new Set();
    const max = Math.max(first.length, second.length);
    for (let index = 0; index < max; index += 1) {
      for (const track of [first[index], second[index]]) {
        if (!track) continue;
        const key = `${track.title}|${track.artist}`
          .toLowerCase()
          .replace(/[^a-z0-9äöüß]+/gi, ' ')
          .trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(track);
      }
    }
    return out;
  }

  function normalizeStations(list) {
    const seen = new Set();
    const out = [];
    for (const station of Array.isArray(list) ? list : []) {
      if (!station || !station.url_resolved) continue;
      if (station.hls) continue;
      const url = String(station.url_resolved);
      if (/\.(m3u8?|pls)(\?|$)/i.test(url)) continue;
      const name = String(station.name || '').replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: station.stationuuid || url,
        name,
        url,
        favicon: /^https:\/\//i.test(station.favicon || '') ? station.favicon : '',
        tags: String(station.tags || '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 3),
        country: station.country || '',
        codec: String(station.codec || '').toUpperCase(),
        bitrate: Number(station.bitrate) || 0,
        homepage: station.homepage || '',
      });
      if (out.length >= 48) break;
    }
    return out;
  }

  /* --- Songtexte ---------------------------------------------------- */

  function parseLrc(text) {
    const lines = [];
    String(text || '')
      .split(/\r?\n/)
      .forEach((line) => {
        const stamps = line.match(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g);
        if (!stamps) return;
        const raw = line.replace(/\[[^\]]*\]/g, '').trim();
        const marks = raw.match(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g) || [];
        const words = marks
          .map((mark, i) => {
            const start = raw.indexOf(mark) + mark.length;
            const end = i + 1 < marks.length ? raw.indexOf(marks[i + 1]) : raw.length;
            const text = cleanText(raw.slice(start, end).trim(), 60);
            if (!text) return null;
            const match = mark.match(/<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>/);
            if (!match) return null;
            return { time: Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] || 0}`), text };
          })
          .filter(Boolean);
        const content = cleanText(marks.length ? raw.replace(/<[^>]*>/g, '').trim() : raw, 300);
        stamps.forEach((stamp) => {
          const match = stamp.match(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/);
          if (!match) return;
          const time = Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] || 0}`);
          const entry = { time, text: content };
          if (words.length) entry.words = words;
          lines.push(entry);
        });
      });
    return lines.sort((a, b) => a.time - b.time);
  }

  const lyricsCache = new Map();

  /* --- Hilfen ------------------------------------------------------- */

  const notDesktop = (what) => async () => ({
    error: `${what || 'Das'} gibt es nur in der Desktop-App.`,
  });

  function toast(message) {
    if (window.CleanMusic && typeof window.CleanMusic.toast === 'function') {
      try {
        window.CleanMusic.toast(message);
        return;
      } catch {
        /* Oberfläche noch nicht bereit */
      }
    }
    console.info('[CleanMusic Web]', message);
  }

  function downloadFile(name, text, type) {
    try {
      const blob = new Blob([text], { type: type || 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return true;
    } catch {
      return false;
    }
  }

  function pickFileText() {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.style.display = 'none';
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(value);
      };
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (!file) return finish({ canceled: true });
        if (file.size > 30 * 1024 * 1024) return finish({ error: 'Die Datei ist zu groß (mehr als 30 MB).' });
        try {
          finish({ ok: true, data: JSON.parse(await file.text()) });
        } catch (error) {
          finish({ error: `Backup nicht lesbar: ${error.message}` });
        }
      });
      // Kein "cancel"-Ereignis in allen Browsern: beim nächsten Fokus prüfen.
      window.addEventListener(
        'focus',
        () => {
          setTimeout(() => {
            if (!input.files || !input.files.length) finish({ canceled: true });
          }, 1200);
        },
        { once: true }
      );
      document.body.appendChild(input);
      input.click();
    });
  }

  /* --- Quellen-Helfer (optional) ---------------------------------- *
   *
   * Läuft der Helfer auf diesem Rechner, meldet er sich über /helper.json.
   * Dann spielt die Web-App auch volle Titel: Suche und Ton kommen vom
   * Helfer, in der Oberfläche erscheint er als Quelle („Helfer“).
   */

  const helper = { url: '', token: '', ready: false, version: '', source: 'Helfer', probed: null, needsPassword: false };
  const HELPER_URL_KEY = 'cleanmusic.helper.url';
  const HELPER_TOKEN_KEY = 'cleanmusic.helper.token';
  // Zweite Quelle (Ausweich): Zuhause am PC, unterwegs ein Server – oder umgekehrt.
  const HELPER_BACKUP_KEY = 'cleanmusic.helper.backup';
  // Welche gerade benutzt wird ('primary' | 'backup') – nur im Speicher.
  let helperSide = 'primary';

  // Als JSON ablegen: `core/migrations.js` prüft beim Start alle
  // `cleanmusic.*`-Schlüssel und verschiebt alles, was nicht als JSON lesbar
  // ist, in die Quarantäne (dann wäre die Kopplung nach jedem Neustart weg).
  function readStored(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return '';
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'string' ? parsed : '';
      } catch {
        return raw; // alter Klartext-Wert
      }
    } catch {
      return '';
    }
  }

  function writeStored(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(String(value || '')));
    } catch {
      /* gesperrt */
    }
  }

  function readBackup() {
    try {
      const raw = JSON.parse(localStorage.getItem(HELPER_BACKUP_KEY) || 'null');
      if (raw && typeof raw === 'object' && typeof raw.url === 'string' && raw.url) {
        return { url: String(raw.url).replace(/\/+$/, ''), token: String(raw.token || '') };
      }
    } catch {
      /* keiner */
    }
    return null;
  }

  function writeBackup(entry) {
    try {
      if (entry && entry.url) localStorage.setItem(HELPER_BACKUP_KEY, JSON.stringify(entry));
      else localStorage.removeItem(HELPER_BACKUP_KEY);
    } catch {
      /* gesperrt */
    }
  }

  /** Aktive Quelle (primär oder Ausweich) als { url, token }. */
  function currentHelper() {
    if (helperSide === 'backup') {
      const backup = readBackup();
      if (backup) return backup;
      helperSide = 'primary';
    }
    return { url: helper.url, token: helper.token };
  }

  /** Auf die andere Quelle umschalten; true, wenn es wirklich eine andere gibt. */
  function switchHelper() {
    if (helperSide === 'primary') {
      const backup = readBackup();
      if (!backup || !backup.url || backup.url === helper.url) return false;
      helperSide = 'backup';
      helper.source = 'Helfer';
      toast('Anderer Helfer übernimmt.');
      return true;
    }
    if (!helper.url) return false;
    helperSide = 'primary';
    return true;
  }

  function helperCandidates() {
    const out = [];
    // Auf dem Helfer selbst geöffnet (Standardport) – das ist der Normalfall.
    if (location.port === '4791') out.push(location.origin);
    // Einmal verbunden: Adresse merken, auch bei anderem Port.
    const stored = readStored(HELPER_URL_KEY);
    if (stored) out.push(stored.replace(/\/+$/, ''));
    // Manuell: ?helper=http://192.168.1.5:4792
    if (/^https?:\/\/[^/]+$/.test(GIVEN_HELPER)) out.push(GIVEN_HELPER);
    return Array.from(new Set(out));
  }

  function probeHelper() {
    if (helper.probed) return helper.probed;
    helper.probed = (async () => {
      try {
        const givenToken = GIVEN_TOKEN;
        const storedToken = readStored(HELPER_TOKEN_KEY);
        const backup = readBackup();
        const primary = helperCandidates()[0] || readStored(HELPER_URL_KEY).replace(/\/+$/, '');
        // Erst die Hauptquelle, dann die Ausweichquelle.
        const sources = [];
        if (primary) sources.push({ url: primary, token: givenToken || storedToken, side: 'primary' });
        if (backup && backup.url && backup.url !== primary) {
          sources.push({ url: backup.url, token: backup.token, side: 'backup' });
        }

        for (const source of sources) {
          try {
            const response = await fetch(`${source.url}/helper.json`, { cache: 'no-store' });
            if (!response.ok) continue;
            const info = await response.json();
            if (!info || info.helper !== true) continue;
            helperSide = source.side;
            helper.url = source.url;
            helper.version = String(info.version || '');
            helper.source = String(info.source || 'Helfer');
            helper.token = String(info.token || '') || source.token;
            // Passwort-Modus: der Schlüssel steht nicht in der Antwort, also muss
            // er mitgebracht (Einladungslink) oder gemerkt worden sein.
            if (info.auth === 'password' && !helper.token) {
              helper.needsPassword = true;
            } else {
              helper.ready = info.ok !== false;
              if (helper.ready) {
                writeStored(HELPER_URL_KEY, helper.url);
                if (info.auth === 'password' && source.token) writeStored(HELPER_TOKEN_KEY, source.token);
              }
            }
            break;
          } catch {
            /* nächste Quelle */
          }
        }
        return helper;
      } finally {
        // Immer: auch ohne Helfer muss der Verbinden-Knopf erscheinen.
        syncConnectButton();
        if (helper.needsPassword && document.getElementById('topbar')) {
          openConnectDialog(GIVEN_HELPER);
        }
      }
    })();
    return helper.probed;
  }

  async function helperJson(path, attempt = 0) {
    const target = currentHelper();
    if (!target.url) throw new Error('Kein Helfer verbunden.');
    let response;
    try {
      response = await fetch(`${target.url}${path}`, {
        cache: 'no-store',
        headers: target.token ? { 'X-CM-Token': target.token } : {},
      });
    } catch {
      // Netz weg oder Rechner aus: einmal die andere Quelle probieren.
      if (attempt === 0 && switchHelper()) return helperJson(path, 1);
      throw new Error('Helfer nicht erreichbar.');
    }
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      // Passwort fehlt oder wurde auf dem Server geändert: nicht still auf die
      // Vorschau zurückfallen, sondern fragen.
      helper.ready = false;
      helper.needsPassword = true;
      toast('Helfer: Passwort fehlt oder ist falsch.');
      openConnectDialog();
      throw new Error('Passwort fehlt oder ist falsch.');
    }
    if (!response.ok) {
      // 5xx = Quelle kann gerade nicht (Bot-Sperre, kaputt): andere versuchen.
      const retryable = response.status >= 500 || response.status === 0;
      if (retryable && attempt === 0 && switchHelper()) return helperJson(path, 1);
      throw new Error(body.message || `Helfer: HTTP ${response.status}`);
    }
    return body;
  }

  function helperPlugin() {    if (!helper.ready) return null;
    return {
      id: 'helper',
      file: 'helper.json',
      enabled: true,
      loaded: true,
      error: null,
      name: 'Quellen-Helfer',
      version: helper.version,
      description:
        `Volle Titel über ${helper.source} auf deinem Rechner. Suche und Ton laufen über den Helfer, die Web-App bekommt nur die Abspieladresse.`,
      api: 3,
      permissions: null,
      manifestError: null,
      help: 'Läuft nur, solange der Helfer auf dem Rechner läuft. Ohne ihn spielt die Web-App die 30-Sekunden-Vorschauen.',
      notice: 'Inoffiziell. Es wird nichts heruntergeladen, nur gestreamt.',
      source: { id: 'helper', label: 'Helfer' },
      links: [],
      actions: [],
      settings: { fields: [], values: {} },
      panels: [],
      chartsLabel: '',
      capabilities: {
        charts: false,
        playlist: false,
        lookup: false,
        download: false,
        events: false,
        search: true,
        resolve: true,
        match: true,
        related: false,
      },
      status: {
        ready: true,
        text: `Bereit · ${helper.source} ${helper.version}`,
        detail: `${currentHelper().url}${helperSide === 'backup' ? '  (Ausweichquelle)' : ''}`,
        flags: {},
      },
    };
  }

  function helperList() {
    const plugin = helperPlugin();
    return { dirs: [], plugins: plugin ? [plugin] : [] };
  }

  // Fehler des Helfers sichtbar machen, statt still auf die Vorschau zu fallen.
  let lastHelperNotice = '';
  function helperLabel() {
    try {
      return new URL(currentHelper().url).host;
    } catch {
      return 'Helfer';
    }
  }
  function noteHelperError(message) {
    const text = String(message || '').trim();
    if (!text || text === lastHelperNotice) return;
    lastHelperNotice = text;
    toast(`Helfer (${helperLabel()}): ${text}`);
  }

  /* ------------------------------------------------------------------ *
   * Brücke window.cm
   * ------------------------------------------------------------------ */

  // Own picture folders (F1): the browser module works with directory handles
  // (IndexedDB) or the <input webkitdirectory> fallback. Where neither exists,
  // the settings block is hidden via `html[data-lyrics-photos="0"]`.
  const photoApi = () => (typeof window !== 'undefined' ? window.CMLyricsPhotos || null : null);
  const photoCaps = (() => {
    try {
      return photoApi() ? photoApi().capabilities() : { lyricsPhotos: false, persistent: false };
    } catch {
      return { lyricsPhotos: false, persistent: false };
    }
  })();
  try {
    root.dataset.lyricsPhotos = photoCaps.lyricsPhotos ? '1' : '0';
  } catch {
    /* egal */
  }

  /* ------------------------------------------------------------------ *
   * Geräte & Abgleich (2.12): die Web-App hat keinen Hauptprozess, also
   * hält renderer/core/sync-client.js Token und Datenschlüssel selbst –
   * hier im lokalen Speicher des Browsers – und spricht nur die feste
   * /v1/sync/*-Liste an. Die Datensätze bleiben Ende-zu-Ende verschlüsselt.
   * ------------------------------------------------------------------ */

  const syncClient = (() => {
    if (!window.CMSync || !window.CMSyncClient) return null;
    let storage = null;
    try {
      storage = window.localStorage;
      storage.getItem('cleanmusic.sync.check');
    } catch {
      storage = null;
    }
    const transport = async (url, init = {}) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const response = await fetch(url, {
          method: init.method || 'GET',
          headers: Object.assign({ accept: 'application/json' }, init.headers || {}),
          body: init.body || undefined,
          signal: controller.signal,
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
        });
        let data = {};
        try {
          data = await response.json();
        } catch {
          data = {};
        }
        return { status: response.status, data };
      } finally {
        clearTimeout(timer);
      }
    };
    return window.CMSyncClient.createSyncClient({
      transport,
      store: storage ? window.CMSyncClient.localStore(storage) : window.CMSyncClient.memoryStore(),
      server: window.CMSync.SERVER,
      available: Boolean(storage),
    });
  })();

  const bridge = {
    isElectron: false,
    isWeb: true,
    capabilities: {
      lyricsPhotos: Boolean(photoCaps.lyricsPhotos),
      persistentPhotos: Boolean(photoCaps.persistent),
    },

    getInfo: async () => ({
      platform: 'web',
      mobile: false,
      tv: false,
      version: APP_VERSION,
      widevine: null,
      smoke: false,
    }),

    /* --- Geräte & Abgleich (2.12) ---------------------------------- */

    syncStatus: () =>
      syncClient ? syncClient.status() : Promise.resolve({ available: false, enabled: false, hasSession: false, account: '', device: '', lastSyncAt: 0, server: '' }),
    syncSecrets: () => (syncClient ? syncClient.secrets() : Promise.resolve(null)),
    syncRequest: (action, input) =>
      syncClient ? syncClient.request(action, input) : Promise.resolve({ ok: false, error: 'unavailable', serverSync: true }),
    syncAdopt: (input) => (syncClient ? syncClient.adopt(input) : Promise.resolve({ ok: false, error: 'unavailable' })),
    syncDisable: () => (syncClient ? syncClient.disable() : Promise.resolve({ ok: false })),
    syncTouch: () => (syncClient ? syncClient.touch() : Promise.resolve({ ok: false })),
    syncForget: () => (syncClient ? syncClient.forget() : Promise.resolve({ ok: true })),

    /* --- Netzwerk -------------------------------------------------- */

    searchCatalog: async (query) => {
      const term = String(query || '').trim().slice(0, 120);
      if (!term) return { query: '', tracks: [], errors: [], sources: { apple: 0, deezer: 0 } };

      const errors = [];
      const [appleResult, deezerResult] = await Promise.allSettled([
        requestJson(
          `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=30&country=DE`
        ),
        requestJson(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=30`),
      ]);

      let apple = [];
      let deezer = [];
      if (appleResult.status === 'fulfilled') apple = normalizeItunes(appleResult.value);
      else errors.push({ source: 'Apple Music', message: appleResult.reason.message });

      if (deezerResult.status === 'fulfilled') deezer = normalizeDeezer(deezerResult.value);
      else errors.push({ source: 'Deezer', message: deezerResult.reason.message });

      return {
        query: term,
        tracks: interleaveTracks(apple, deezer).slice(0, 60),
        errors,
        sources: { apple: apple.length, deezer: deezer.length },
      };
    },

    radioStations: async (options = {}) => {
      const query = typeof options.query === 'string' ? options.query.trim().slice(0, 80) : '';
      const tag = typeof options.tag === 'string' ? options.tag.trim().slice(0, 40) : '';
      const params = new URLSearchParams({
        limit: '80',
        hidebroken: 'true',
        order: 'clickcount',
        reverse: 'true',
      });
      if (query) params.set('name', query);
      if (tag) params.set('tag', tag);
      try {
        const json = await requestJson(
          `https://de1.api.radio-browser.info/json/stations/search?${params.toString()}`,
          15000
        );
        return { stations: normalizeStations(json), error: null };
      } catch (error) {
        return { stations: [], error: error.message || 'Radio-Verzeichnis nicht erreichbar' };
      }
    },

    // ICY titles need stream headers; a browser page cannot read them. The
    // player then simply shows the station name (Desktop has the metadata).
    radioNowPlaying: async () => ({ ok: false, reason: 'web' }),

    topTracks: async () => {
      try {
        const json = await requestJson('https://api.deezer.com/chart/0/tracks?limit=30');
        return { tracks: normalizeDeezer({ data: json && json.data }).slice(0, 30), errors: [] };
      } catch (error) {
        return { tracks: [], errors: [{ source: 'Charts', message: error.message || 'nicht erreichbar' }] };
      }
    },

    newReleases: async () => {
      try {
        let json = await requestJson('https://api.deezer.com/editorial/0/releases?limit=18');
        if (!json || !Array.isArray(json.data) || !json.data.length) {
          json = await requestJson('https://api.deezer.com/editorial/0/selection?limit=18');
        }
        const albums = (json && Array.isArray(json.data) ? json.data : []).slice(0, 18);
        const tracks = await Promise.all(
          albums.map(async (album) => {
            try {
              const list = await requestJson(`https://api.deezer.com/album/${album.id}/tracks?limit=6`);
              const first = (list && Array.isArray(list.data) ? list.data : []).find(
                (track) => track && track.preview && track.readable !== false
              );
              if (!first) return null;
              return Object.assign({}, first, {
                album: Object.assign({}, first.album, {
                  id: album.id,
                  title: album.title,
                  cover_medium: album.cover_medium,
                  cover_big: album.cover_big,
                }),
                artist: first.artist || album.artist,
                release_date: album.release_date || '',
              });
            } catch {
              return null;
            }
          })
        );
        const valid = tracks.filter(Boolean);
        return {
          tracks: normalizeDeezer({ data: valid }).map((track, index) =>
            Object.assign(track, { released: cleanText(valid[index].release_date, 12) })
          ),
          errors: [],
        };
      } catch (error) {
        return { tracks: [], errors: [{ source: 'Neuerscheinungen', message: error.message || 'nicht erreichbar' }] };
      }
    },

    refreshPreview: async (id, meta) => {
      const value = String(id || '');
      try {
        let url = null;
        let artwork = '';
        const deezer = value.match(/^deezer:(\d+)$/);
        if (deezer) {
          const json = await requestJson(`https://api.deezer.com/track/${deezer[1]}`);
          if (json) {
            url = json.preview || null;
            const normalized = normalizeDeezer({ data: [json] })[0];
            if (normalized) artwork = normalized.artwork;
          }
        }
        const apple = value.match(/^apple:(\d+)$/);
        if (apple) {
          const json = await requestJson(`https://itunes.apple.com/lookup?id=${apple[1]}&country=DE`);
          const hit =
            json && Array.isArray(json.results) ? json.results.find((entry) => entry && entry.previewUrl) : null;
          if (hit) {
            url = hit.previewUrl;
            artwork = hit.artworkUrl100 ? hit.artworkUrl100.replace('100x100bb', '600x600bb') : '';
          }
        }
        if (!url && meta && meta.title) {
          const params = new URLSearchParams({
            term: `${meta.artist || ''} ${meta.title}`.trim().slice(0, 120),
            media: 'music',
            entity: 'song',
            limit: '8',
            country: 'DE',
          });
          const json = await requestJson(`https://itunes.apple.com/search?${params}`, 15000);
          const hit =
            json && Array.isArray(json.results) ? json.results.find((entry) => entry && entry.previewUrl) : null;
          if (hit) {
            return {
              url: hit.previewUrl,
              artwork: hit.artworkUrl100 ? hit.artworkUrl100.replace('100x100bb', '600x600bb') : '',
            };
          }
        }
        return { url, artwork };
      } catch (error) {
        return { url: null, error: error.message };
      }
    },

    lyricsGet: async (query) => {
      const input = query && typeof query === 'object' ? query : {};
      // Shared matching rules (renderer/core/lyrics-match.js): the record that
      // belongs to the playing title, not merely the first search hit.
      const LM = typeof window !== 'undefined' ? window.CMLyricsMatch : null;
      const wanted = LM ? LM.wantedOf(input) : null;
      const title = cleanText(input.title, 200).trim();
      const artist = cleanText(input.artist, 200)
        .split(/,|;| & | feat\.? | ft\.? /i)[0]
        .trim();
      const meta = wanted || { title, artist, album: cleanText(input.album, 200).trim(), duration: Math.round(Number(input.duration) || 0) };
      if (!meta.title) return { lines: [], plain: '', error: 'Kein Titel.' };
      const key = `${artist}|${title}|${meta.duration || 0}`.toLowerCase();
      if (!input.refresh && lyricsCache.has(key)) return lyricsCache.get(key);

      const pick = (entry) =>
        entry && typeof entry === 'object'
          ? {
              lines: parseLrc(entry.syncedLyrics),
              plain: cleanLyrics(entry.plainLyrics || ''),
              instrumental: Boolean(entry.instrumental),
              id: Number(entry.id) || 0,
              duration: Math.round(Number(entry.duration) || 0),
            }
          : null;

      const rowsOf = (list) => {
        const seen = new Set();
        const rows = [];
        (Array.isArray(list) ? list : []).forEach((entry) => {
          if (!entry || typeof entry !== 'object') return;
          const id = Number(entry.id) || 0;
          const rowKey = id
            ? `id:${id}`
            : [entry.trackName || '', entry.artistName || '', entry.albumName || '', Number(entry.duration) || 0].join('|');
          if (seen.has(rowKey)) return;
          seen.add(rowKey);
          rows.push(entry);
        });
        return rows;
      };

      const altSummary = (entry) => {
        if (!entry || typeof entry !== 'object') return null;
        const id = Number(entry.id) || 0;
        if (!id && !entry.syncedLyrics && !entry.plainLyrics) return null;
        return {
          id,
          title: cleanText(entry.trackName || entry.name || '', 200),
          artist: cleanText(entry.artistName || '', 200),
          album: cleanText(entry.albumName || '', 200),
          duration: Math.round(Number(entry.duration) || 0),
          synced: Boolean(entry.syncedLyrics),
          plain: Boolean(entry.plainLyrics),
          instrumental: Boolean(entry.instrumental),
        };
      };

      const alternativesOf = (entries, chosenId) => {
        const ordered = LM ? LM.rank(entries, wanted).map((row) => row.entry) : entries;
        const seen = new Set();
        const rows = [];
        ordered.concat(entries.filter((entry) => !ordered.includes(entry))).forEach((entry) => {
          const row = altSummary(entry);
          if (!row) return;
          if (chosenId && row.id === chosenId) return;
          const rowKey = row.id ? `id:${row.id}` : `${row.title}|${row.artist}|${row.duration}`;
          if (seen.has(rowKey)) return;
          seen.add(rowKey);
          rows.push(row);
        });
        return rows.slice(0, 12);
      };

      const searchUrl = (plan) => {
        const search = new URLSearchParams();
        Object.keys(plan || {}).forEach((name) => {
          if (plan[name]) search.set(name, String(plan[name]));
        });
        return `https://lrclib.net/api/search?${search}`;
      };

      const wantedId = Math.round(Number(input.id) || 0);
      let entries = [];
      let result = null;
      let match = { best: null, rows: [], weak: false, instrumental: false };
      let unreachable = false;

      if (wantedId) {
        try {
          result = pick(await requestJson(`https://lrclib.net/api/get/${wantedId}`));
        } catch (error) {
          return { lines: [], plain: '', error: 'Diese Songtext-Version ist gerade nicht erreichbar.' };
        }
        if (!result || (!result.lines.length && !result.plain)) {
          return { lines: [], plain: '', error: 'Diese Songtext-Version ist nicht mehr verfügbar.' };
        }
      } else {
        const plans = LM ? LM.queries(wanted) : [{ track_name: meta.title, artist_name: meta.artist }];
        try {
          if (meta.title && meta.artist) {
            const exact = new URLSearchParams({ track_name: meta.title, artist_name: meta.artist });
            if (meta.album) exact.set('album_name', meta.album);
            if (meta.duration) exact.set('duration', String(meta.duration));
            try {
              const entry = await requestJson(`https://lrclib.net/api/get?${exact}`);
              if (entry) entries.push(entry);
            } catch (error) {
              if (!/HTTP 404/.test(String(error && error.message))) throw error;
            }
          }
          if (plans[0]) entries = entries.concat(rowsOf(await requestJson(searchUrl(plans[0]))));
        } catch {
          unreachable = true;
        }
        entries = rowsOf(entries);
        match = LM
          ? LM.pickBest(entries, wanted)
          : { best: entries.length ? { entry: entries[0], score: 0, gap: 0 } : null, weak: !entries.length, instrumental: false };
        if (LM && (!match.best || match.weak) && plans[1]) {
          try {
            entries = rowsOf(entries.concat(rowsOf(await requestJson(searchUrl(plans[1])))));
            match = LM.pickBest(entries, wanted);
          } catch {
            unreachable = true;
          }
        }
        result = match.best ? pick(match.best.entry) : null;
      }

      const alternatives = wantedId ? [] : alternativesOf(entries, result ? result.id : 0);

      if (!result || (!result.lines.length && !result.plain)) {
        if (!(match.instrumental || (result && result.instrumental)) && meta.artist) {
          try {
            const ovh = await requestJson(
              `https://api.lyrics.ovh/v1/${encodeURIComponent(meta.artist)}/${encodeURIComponent(meta.title)}`
            );
            const plain = cleanLyrics((ovh && ovh.lyrics) || '');
            if (plain) result = { lines: [], plain, instrumental: false, source: 'ovh', id: 0, duration: meta.duration || 0 };
          } catch {
            /* keine Ausweichquelle */
          }
        }
      }
      if (unreachable && (!result || (!result.lines.length && !result.plain))) {
        return { lines: [], plain: '', alternatives, error: 'Die Songtext-Suche ist gerade nicht erreichbar.' };
      }
      const instrumentalOnly = match.instrumental || Boolean(result && result.instrumental);
      const out =
        result && (result.lines.length || result.plain)
          ? {
              lines: result.lines,
              plain: result.plain,
              source: result.source || 'lrclib',
              id: result.id || 0,
              duration: result.duration || 0,
              alternatives,
              weak: Boolean(match.weak),
              error: null,
            }
          : {
              lines: [],
              plain: '',
              source: '',
              id: 0,
              alternatives,
              weak: true,
              error: instrumentalOnly ? 'Instrumental – kein Songtext.' : 'Kein Songtext gefunden.',
            };
      lyricsCache.set(key, out);
      if (lyricsCache.size > 120) lyricsCache.delete(lyricsCache.keys().next().value);
      return out;
    },

    artistPage: async (input) => {
      const query = input && typeof input === 'object' ? input : {};
      try {
        let id = Number(query.deezerId) || 0;
        const name = cleanText(query.name, 120).trim();
        if (!id) {
          if (!name) return { error: 'Kein Künstler angegeben.' };
          const found = await requestJson(
            `https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=1`
          );
          id = found && Array.isArray(found.data) && found.data[0] ? Number(found.data[0].id) : 0;
          if (!id) return { error: `„${name}“ wurde nicht gefunden.` };
        }
        const [artist, top, albums, related] = await Promise.all([
          requestJson(`https://api.deezer.com/artist/${id}`),
          requestJson(`https://api.deezer.com/artist/${id}/top?limit=20`).catch(() => null),
          requestJson(`https://api.deezer.com/artist/${id}/albums?limit=40`).catch(() => null),
          requestJson(`https://api.deezer.com/artist/${id}/related?limit=12`).catch(() => null),
        ]);
        const card =
          artist && artist.id
            ? {
                id: Number(artist.id),
                name: cleanText(artist.name, 200),
                picture: cleanUrl(artist.picture_xl || artist.picture_big || artist.picture_medium || ''),
                fans: Number(artist.nb_fan) || 0,
              }
            : null;
        if (!card) return { error: 'Künstler nicht gefunden.' };
        return {
          artist: Object.assign(card, { albums: Number(artist.nb_album) || 0, link: cleanUrl(artist.link) }),
          top: normalizeDeezer(top || {}),
          albums: (albums && Array.isArray(albums.data) ? albums.data : [])
            .map((album) => ({
              id: Number(album.id) || 0,
              title: cleanText(album.title, 200),
              cover: cleanUrl(album.cover_xl || album.cover_big || album.cover_medium || album.cover || ''),
              year: cleanText(album.release_date, 10).slice(0, 4),
              type: cleanText(album.record_type, 20),
            }))
            .filter((album) => album.id),
          related: (related && Array.isArray(related.data) ? related.data : [])
            .map((entry) =>
              entry && entry.id
                ? {
                    id: Number(entry.id),
                    name: cleanText(entry.name, 200),
                    picture: cleanUrl(entry.picture_xl || entry.picture_big || entry.picture_medium || ''),
                    fans: Number(entry.nb_fan) || 0,
                  }
                : null
            )
            .filter(Boolean),
          error: null,
        };
      } catch (error) {
        return { error: friendly(error).message };
      }
    },

    // Neue Veröffentlichungen gefolgter Artists (2.12): Deezer über JSONP,
    // höchstens 3 Anfragen gleichzeitig.
    artistReleases: async (input) => {
      const query = input && typeof input === 'object' ? input : {};
      const ids = [];
      const push = (value) => {
        const id = Number(value);
        if (Number.isInteger(id) && id > 0 && !ids.includes(id) && ids.length < 20) ids.push(id);
      };
      (Array.isArray(query.ids) ? query.ids : [query.deezerId]).forEach(push);
      if (!ids.length) return { releases: [], errors: [], error: 'Kein Künstler angegeben.' };
      const releaseTypes = ['album', 'single', 'ep'];
      const queue = ids.slice();
      const releases = [];
      const errors = [];
      const worker = async () => {
        for (;;) {
          const id = queue.shift();
          if (!id) return;
          try {
            const json = await requestJson(`https://api.deezer.com/artist/${id}/albums?limit=50`);
            (json && Array.isArray(json.data) ? json.data : []).forEach((album) => {
              const albumId = Number(album && album.id) || 0;
              if (!albumId) return;
              let type = cleanText(album.record_type, 20).toLowerCase();
              if (type === 'compile') type = 'album';
              if (!releaseTypes.includes(type)) return;
              releases.push({
                id: albumId,
                artistId: Number(album.artist && album.artist.id) || id,
                artist: cleanText(album.artist && album.artist.name, 200),
                title: cleanText(album.title, 200),
                cover: cleanUrl(album.cover_xl || album.cover_big || album.cover_medium || album.cover || ''),
                date: cleanText(album.release_date, 10),
                type,
                link: cleanUrl(album.link),
              });
            });
          } catch (error) {
            errors.push({ id, message: friendly(error).message || 'nicht erreichbar' });
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
      return { releases, errors };
    },

    // Deezer- (Zahl von der Künstlerseite oder 'deezer:<id>') und Apple-Alben
    // ('apple:<id>'); mehr als 25 Titel holt core/albums.js nach.
    albumTracks: async (input) => {
      const albums = window.CMAlbums;
      if (!albums) return { title: '', tracks: [], error: 'Kein Album.' };
      try {
        return await albums.loadAlbum(input, (url) => requestJson(url), {
          deezer: (json) => normalizeDeezer(json),
          apple: (json) => normalizeItunes(json),
        });
      } catch (error) {
        return { title: '', tracks: [], error: friendly(error).message };
      }
    },

    // Alben & Soundtracks in der Suche – dieselben Kataloge wie die Titelsuche.
    searchAlbums: async (query) => {
      const albums = window.CMAlbums;
      const empty = { query: '', albums: [], errors: [], sources: { apple: 0, deezer: 0 } };
      if (!albums || typeof query !== 'string') return empty;
      try {
        return await albums.search(query, (url) => requestJson(url));
      } catch (error) {
        return Object.assign(empty, { errors: [{ source: 'Apple Music & Deezer', message: friendly(error).message }] });
      }
    },

    // Podcasts: Die Suche (iTunes) klappt im Browser. Feeds liegen auf fremden
    // Servern – viele erlauben keinen Abruf aus einer Webseite (CORS). Dann
    // kommt ehrlich `cors` zurück, die App erklärt es; nur Streaming.
    podcastSearch: async (term, country) => {
      const podcasts = window.CMPodcasts;
      const query = cleanText(term, 100);
      if (!podcasts || !query) return { query: '', results: [] };
      try {
        const json = await requestJson(podcasts.searchUrl(query, country), 15000);
        return { query, results: podcasts.fromItunes(json) };
      } catch (error) {
        return { query, results: [], error: friendly(error).message };
      }
    },

    podcastFeed: async (url) => {
      const podcasts = window.CMPodcasts;
      if (!podcasts) return { ok: false, error: 'netz' };
      const feedUrl = podcasts.feedUrlOk(url);
      if (!feedUrl) return { ok: false, error: 'adresse' };
      let last = 'cors';
      let status = 0;
      for (const candidate of podcasts.candidateUrls(feedUrl)) {
        // Eine https-Seite darf kein http laden (gemischte Inhalte).
        if (location.protocol === 'https:' && candidate.startsWith('http:')) continue;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), podcasts.LIMITS.timeoutMs);
        try {
          const response = await fetch(candidate, { signal: controller.signal, credentials: 'omit', redirect: 'follow' });
          if (!response.ok) {
            last = response.status === 404 || response.status === 410 ? 'nicht-gefunden' : 'http';
            status = response.status;
            continue;
          }
          if (response.url && !podcasts.feedUrlOk(response.url)) return { ok: false, error: 'privat' };
          if (Number(response.headers.get('content-length')) > podcasts.LIMITS.feedBytes) return { ok: false, error: 'zu-gross' };
          const text = await response.text();
          if (text.length > podcasts.LIMITS.feedBytes) return { ok: false, error: 'zu-gross' };
          const parsed = podcasts.parseFeed(text, feedUrl);
          if (!parsed.ok) return { ok: false, error: parsed.error, podcast: parsed.podcast };
          return { ok: true, podcast: parsed.podcast, episodes: parsed.episodes, total: parsed.total };
        } catch (error) {
          last = error && error.name === 'AbortError' ? 'timeout' : 'cors';
        } finally {
          clearTimeout(timer);
        }
      }
      return { ok: false, error: last, status, web: true };
    },

    /** Deep Links und Song-Links: Deezer-/Apple-Adresse → Titel. */
    requestLink: async (url) => {
      const target = String(url || '');
      try {
        const deezer = target.match(/deezer\.com\/(?:[a-z]{2}\/)?track\/(\d+)/i);
        if (deezer) {
          const json = await requestJson(`https://api.deezer.com/track/${deezer[1]}`);
          const track = normalizeDeezer({ data: [json] })[0];
          return track ? { track } : { error: 'Diesen Titel gibt es nur als Vorschau nicht.' };
        }
        const apple = target.match(/music\.apple\.com\/[a-z]{2}\/song\/(\d+)/i) || target.match(/[?&]i=(\d+)/);
        if (apple) {
          const json = await requestJson(`https://itunes.apple.com/lookup?id=${apple[1]}&country=DE`);
          const track = normalizeItunes(json)[0];
          return track ? { track } : { error: 'Diesen Titel gibt es nur als Vorschau nicht.' };
        }
        return { error: 'Nur Deezer- und Apple-Music-Links.' };
      } catch (error) {
        return { error: friendly(error).message };
      }
    },

    /** Spotify-/YouTube-Listen brauchen die Desktop-App (Scraping/Plugin). */
    spotifyPlaylistLink: notDesktop('Spotify-Import'),
    pluginPlaylist: notDesktop('YouTube-Listen'),
    playlistImportFile: notDesktop('Datei-Import'),
    playlistMatch: async (tracks) => ({
      matches: Array.isArray(tracks) ? tracks.map(() => null) : [],
      error: null,
    }),

    recommendations: async () => ({ tracks: [], videos: [], seeds: [], errors: [] }),

    /* --- Plugins: nur der Quellen-Helfer, keine Dateien -------------- */

    pluginsList: async () => {
      await probeHelper();
      syncConnectButton(); // Anzeige nachziehen (verbunden / nicht verbunden)
      return helperList();
    },
    pluginSetEnabled: async () => {
      await probeHelper();
      syncConnectButton();
      return helperList();
    },
    pluginAction: notDesktop('Plugins'),
    pluginOpenFolder: notDesktop('Plugins'),
    pluginAddFile: notDesktop('Plugins'),
    pluginImportDropped: notDesktop('Plugins'),
    pluginPickFolder: notDesktop('Plugins'),
    pluginSettingsSet: async () => helperList(),
    pluginCharts: async () => ({ tracks: [] }),

    pluginSearch: async (id, query, options) => {
      await probeHelper(); // auch bei einem Direktaufruf vor der Plugin-Karte
      if (!helper.ready) return { results: [], error: null };
      const term = String(query || '').trim();
      if (!term) return { results: [], error: null };
      const limit = Math.max(1, Math.min(25, Number(options && options.limit) || 15));
      try {
        const data = await helperJson(`/search?q=${encodeURIComponent(term)}&limit=${limit}`);
        const results = (Array.isArray(data.items) ? data.items : []).map((item) => ({
          id: String(item.refId || ''),
          title: cleanText(item.title, 200),
          artist: cleanText(item.artist, 200),
          duration: Math.round(Number(item.duration) || 0),
          artwork: cleanUrl(item.artwork),
          link: cleanUrl(item.link),
        }));
        return { results: results.filter((item) => item.id), error: null };
      } catch (error) {
        noteHelperError(error.message || error);
        return { results: [], error: error.message || 'Helfer nicht erreichbar.' };
      }
    },

    pluginResolve: async (id, refId) => {
      await probeHelper();
      if (!helper.ready) return { ok: false, error: 'Helfer nicht erreichbar.' };
      try {
        const stream = await helperJson(`/resolve?ref=${encodeURIComponent(String(refId || ''))}`);
        return {
          ok: true,
          stream: {
            refId: String(refId || ''),
            // Immer über den Helfer: googlevideo schickt keinen CORS-Kopf, und
            // die Adresse liegt so auf derselben Herkunft wie die App.
            url: stream.stream,
            duration: Math.round(Number(stream.duration) || 0),
            title: cleanText(stream.title, 200),
            artist: cleanText(stream.artist, 200),
            artwork: cleanUrl(stream.artwork),
            headers: {},
            alternates: [],
            expires: Number(stream.expires) || 0,
            format: cleanText(stream.format, 80),
          },
        };
      } catch (error) {
        noteHelperError(error.message || error);
        return { ok: false, error: error.message || 'Nicht abspielbar.' };
      }
    },

    pluginMatch: async (id, query) => {
      await probeHelper();
      if (!helper.ready) return { ok: false, error: 'Helfer nicht erreichbar.' };
      const input = query && typeof query === 'object' ? query : {};
      const title = String(input.title || '').trim();
      const artist = String(input.artist || '').trim();
      if (!title && !artist) return { ok: false, error: 'Kein Titel angegeben.' };
      const exclude = Array.isArray(input.exclude) ? input.exclude.map(String) : [];
      const wanted = Math.round(Number(input.duration) || 0);

      // Titel mit Zusätzen („(with JENNIE)", „- Remastered 2011", „feat. …")
      // sind als Suchbegriff oft unbrauchbar. Deshalb mehrere Versuche, vom
      // genauesten zum gröbsten.
      const cleaned = title
        .replace(/\((?:with|feat\.?|ft\.?|official|lyrics?|audio|video|remaster(?:ed)?)[^)]*\)/gi, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\s*[-–]\s*(?:official|lyrics?|audio|video|remaster(?:ed)?|hd|hq)\b.*$/i, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      const terms = []
        .concat(artist && title ? [`${artist} ${title}`] : [])
        .concat(title ? [title] : [])
        .concat(cleaned && cleaned !== title ? [artist ? `${artist} ${cleaned}` : cleaned] : [])
        .filter((value, index, list) => value && list.indexOf(value) === index);

      const score = (item) => {
        // Bevorzugt Treffer mit passender Länge, sonst den ersten.
        if (!wanted || !item.duration) return 0;
        return Math.abs(Number(item.duration) - wanted) / Math.max(wanted, 30);
      };

      try {
        for (const term of terms) {
          const data = await helperJson(`/search?q=${encodeURIComponent(term)}&limit=10`);
          const items = (Array.isArray(data.items) ? data.items : []).filter(
            (item) => item && item.refId && !exclude.includes(String(item.refId))
          );
          if (!items.length) continue;
          const best = items.slice().sort((a, b) => score(a) - score(b))[0];
          if (wanted && Math.abs(Number(best.duration || 0) - wanted) > Math.max(90, wanted * 0.5)) {
            // Länge passt gar nicht (Live-Version, 1-Stunden-Loop) – lieber
            // weitersuchen als etwas Falsches spielen.
            continue;
          }
          return bridge.pluginResolve(id, best.refId);
        }
        console.info('[CleanMusic Web] Kein Helfer-Treffer für', terms);
        // Sichtbar machen, statt still auf die Vorschau zu fallen.
        if (lastHelperNotice !== 'no-hit') {
          lastHelperNotice = 'no-hit';
          toast(`Helfer: kein Treffer (${helperLabel()}).`);
        }
        return { ok: false, error: 'Kein Treffer.' };
      } catch (error) {
        noteHelperError(error.message || error);
        return { ok: false, error: error.message || 'Helfer nicht erreichbar.' };
      }
    },

    pluginLookup: async (id, url) => {
      await probeHelper();
      if (!helper.ready) return { ok: false, error: 'Helfer nicht erreichbar.' };
      const match = String(url || '').match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/);
      if (!match) return { ok: false, error: 'Kein YouTube-Link.' };
      const resolved = await bridge.pluginResolve(id, match[1]);
      if (!resolved.ok) return resolved;
      return {
        ok: true,
        item: {
          id: match[1],
          title: resolved.stream.title,
          artist: resolved.stream.artist,
          duration: resolved.stream.duration,
          artwork: resolved.stream.artwork,
          link: url,
        },
      };
    },
    pluginDownload: notDesktop('Downloads'),

    creatorPlaylist: notDesktop('Cutter'),
    creatorOpenverse: notDesktop('Cutter'),
    creatorFreeAudio: notDesktop('Cutter'),
    creatorDownloadsConfig: notDesktop('Cutter'),
    onCreatorDownload: () => () => {},
    onPluginsChanged: () => () => {},
    onPluginNotify: () => () => {},
    onStageScene: () => () => {},
    stageGet: async () => null,
    cuttingDefaultFolder: async () => null,
    cuttingDownload: notDesktop('Cutter'),
    cuttingExists: async () => null,
    cuttingOpenFolder: notDesktop('Cutter'),
    cuttingReveal: notDesktop('Cutter'),
    cuttingDrag: async () => false,
    cutSave: notDesktop('Cutter'),
    studioExport: notDesktop('Studio'),
    creditsSave: notDesktop('Credits'),
    projectCreditsSave: notDesktop('Projekte'),
    audioBytes: async () => null,
    downloadsList: async () => ({ files: [], folder: '' }),
    savePng: notDesktop('PNG'),
    copyPng: async () => false,

    /* --- Eigene Bilder für die Songtexte (F1/F3) ------------------- */

    lyricsImagesPick: async () =>
      photoApi()
        ? photoApi().pick()
        : { error: 'Dieser Browser kann keinen Ordner auswählen.' },
    lyricsImagesAdd: async (folder) =>
      photoApi()
        ? photoApi().add(folder)
        : { error: 'Dieser Browser kann keinen Ordner auswählen.' },
    lyricsImagesRemove: async (folder) =>
      photoApi() ? photoApi().remove(folder) : { images: [], folders: [], error: null },
    lyricsImagesRefresh: async () =>
      photoApi() ? photoApi().refresh() : { images: [], folders: [], error: null },
    lyricsImagesGet: async () =>
      photoApi() ? photoApi().get() : { images: [], folders: [], missing: false, limit: 8 },
    lyricsImagesClear: async () => (photoApi() ? photoApi().clear() : true),

    /* --- Lokale Dateien -------------------------------------------- */

    pickFolder: async () => {
      toast('Lokale Ordner gibt es nur in der Desktop-App.');
      return null;
    },
    liveBgPick: async () => {
      toast('Eigene Hintergrund-Videos gibt es nur in der Desktop-App.');
      return { canceled: true };
    },
    liveBgGet: async () => ({ url: '', kind: '', missing: false }),

    /* --- System / Desktop-Anbindung -------------------------------- */

    openExternal: async (url) => {
      const target = String(url || '');
      if (!/^https?:\/\//i.test(target)) return false;
      window.open(target, '_blank', 'noopener');
      return true;
    },
    openMusickit: async () => {
      toast('MusicKit gibt es nur in der Desktop-App.');
      return false;
    },
    clearServiceData: async () => false,
    setTitleBar: () => {},
    setLanguage: async () => true,
    setTheme: () => {},
    copyText: async (text) => {
      try {
        await navigator.clipboard.writeText(String(text == null ? '' : text));
        return true;
      } catch {
        try {
          const area = document.createElement('textarea');
          area.value = String(text == null ? '' : text);
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.appendChild(area);
          area.select();
          document.execCommand('copy');
          area.remove();
          return true;
        } catch {
          return false;
        }
      }
    },
    discordGet: async () => ({ config: { enabled: false, clientId: '', showArtwork: true }, status: {} }),
    discordSet: async () => ({ config: { enabled: false, clientId: '', showArtwork: true }, status: {} }),
    discordUpdate: () => {},
    onDiscordStatus: () => () => {},
    miniOpen: async () => false,
    taskbarGet: async () => ({ progress: false }),
    taskbarSet: async () => ({ progress: false }),
    shortcutsGet: async () => ({ enabled: false, registered: [] }),
    shortcutsSet: async () => ({ enabled: false, registered: [] }),
    loginGet: async () => ({ enabled: false }),
    loginSet: async () => ({ enabled: false, supported: false }),
    trayGet: async () => ({ enabled: false }),
    traySet: async () => ({ enabled: false }),
    startMenu: async () => ({ ok: false }),
    remoteGet: async () => ({ enabled: false, port: 0, url: '', qr: '' }),
    remoteSet: async () => ({ enabled: false }),
    remoteRotate: async () => ({ enabled: false }),
    tvPairSend: async () => false,
    diagnosticCopy: async () => 'CleanMusic Web',
    diagnosticError: () => {},
    diagnosticState: () => {},
    mediaRedirectTarget: async () => null,
    onMediaRedirect: () => () => {},
    onPlayerCommand: () => () => {},
    onDeepLink: () => () => {},
    onVisualizerWatch: () => () => {},
    visualizerState: () => {},
    playerState: () => {},
    playerCommandResult: () => {},

    /* --- Backup (Datei statt Dialog) ------------------------------- */

    backupSave: async (text) => {
      const stamp = new Date().toISOString().slice(0, 10);
      const ok = downloadFile(`CleanMusic-Backup-${stamp}.json`, String(text || ''), 'application/json');
      return ok ? { ok: true, path: `CleanMusic-Backup-${stamp}.json` } : { error: 'Download nicht möglich.' };
    },
    // Playlist-Export (2.12): die Web-App lädt die Datei herunter.
    playlistExport: async (payload) => {
      const formats = {
        m3u8: ['audio/x-mpegurl', 'm3u8'],
        csv: ['text/csv;charset=utf-8', 'csv'],
        json: ['application/json;charset=utf-8', 'json'],
      };
      const spec = formats[String((payload && payload.format) || '').toLowerCase()];
      if (!spec) return { error: 'Unbekanntes Export-Format.' };
      const name =
        String((payload && payload.name) || 'Playlist')
          .replace(/[\\/:*?"<>|]/g, '')
          .trim()
          .slice(0, 80) || 'Playlist';
      const ok = downloadFile(`${name}.${spec[1]}`, String((payload && payload.content) || ''), spec[0]);
      return ok ? { ok: true, path: `${name}.${spec[1]}` } : { error: 'Download nicht möglich.' };
    },
    backupOpen: () => pickFileText(),
    backupFolderPick: async () => null,
    backupAutoSave: notDesktop('Automatische Backups'),

    /* --- Social (Weg B) braucht den Schlüssel im Hauptprozess -------- */

    socialInfo: async () => ({ state: null, available: false, reason: 'Social gibt es nur in der Desktop-App.' }),
    socialSetup: notDesktop('Social'),
    socialRequest: notDesktop('Social'),
    socialNameCheck: notDesktop('Social'),
    socialServerSet: notDesktop('Social'),
    socialRoom: notDesktop('Gemeinsam hören'),
    onSocialRoom: () => () => {},

    /* --- Updates: die Web-App aktualisiert sich selbst ------------- */

    updateGet: async () => ({
      status: 'idle',
      current: '2.6.0',
      latest: null,
      notes: '',
      url: 'https://github.com/BellocccYT/cleanmusic/releases',
      asset: null,
      progress: 0,
      error: null,
      checkedAt: 0,
      installable: false,
      kind: 'web',
      auto: true,
      file: null,
    }),
    updateCheck: async () => ({
      status: 'idle',
      installable: false,
      kind: 'web',
      latest: null,
      url: 'https://github.com/BellocccYT/cleanmusic/releases',
    }),
    updateDownload: async () => ({ error: 'Die Web-App aktualisiert sich beim Neuladen selbst.' }),
    updateInstall: async () => false,
    updateOpen: async () => {
      window.open('https://github.com/BellocccYT/cleanmusic/releases', '_blank', 'noopener');
      return true;
    },
    updateSet: async () => ({
      status: 'idle',
      installable: false,
      kind: 'web',
      auto: true,
    }),
    onUpdateState: () => () => {},
  };

  /* ------------------------------------------------------------------ *
   * Sicherheitsnetz: unbekannte Wege antworten, statt zu werfen
   * ------------------------------------------------------------------ */

  window.cm = new Proxy(bridge, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop !== 'string') return undefined;
      // Neue Aufrufe der Oberfläche (künftige Versionen) dürfen nicht knallen.
      return async () => {
        if (prop.startsWith('on')) return () => {};
        console.info(`[CleanMusic Web] „${prop}“ gibt es hier nicht.`);
        return null;
      };
    },
  });

  /* --- Quellen-Helfer verbinden ------------------------------------- *
   *
   * Adresse und Passwort werden in der App eingegeben und nur lokal
   * gespeichert – nie in der Adresszeile, damit nichts in Verlauf,
   * Screenshots oder Links landet.
   */

  function stripTokenFromUrl() {
    try {
      const url = new URL(location.href);
      if (!url.searchParams.has('token') && !url.searchParams.has('k') && !url.searchParams.has('helper')) return;
      url.searchParams.delete('token');
      url.searchParams.delete('k');
      url.searchParams.delete('helper');
      history.replaceState(null, '', url.pathname + (url.search || '') + (url.hash || ''));
    } catch {
      /* egal */
    }
  }

  function connectButtonEl() {
    let button = document.getElementById('cm-connect');
    if (button) return button;
    button = document.createElement('button');
    button.type = 'button';
    button.id = 'cm-connect';
    button.className = 'cm-install cm-connect';
    button.hidden = true;
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v6"></path><path d="M15 3v6"></path>' +
      '<path d="M6 9h12v4a6 6 0 0 1-12 0z"></path><path d="M12 19v2"></path></svg>' +
      '<span>Mit PC verbinden</span>';
    button.addEventListener('click', () => openConnectDialog());
    const topbar = document.getElementById('topbar');
    if (topbar) topbar.appendChild(button);
    mountChrome();
    return button;
  }

  /* Die Kopfzeile hat auf dem Handy keine Aktionsleiste (`mobile.css` blendet
   * `.topbar-actions` aus). Dann hängen wir die Knöpfe direkt in die Kopfzeile
   * und bieten zusätzlich einen beschrifteten Eintrag im „Mehr“-Blatt an. */
  function mountChrome() {
    const topbar = document.getElementById('topbar');
    if (!topbar) return;
    const actions = topbar.querySelector('.topbar-actions');
    const actionsVisible = actions && getComputedStyle(actions).display !== 'none';
    const target = actionsVisible ? actions : topbar;
    ['cm-connect', 'cm-install'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.parentElement !== target) target.appendChild(el);
    });
  }

  function connectRowEl() {
    let row = document.getElementById('cm-connect-row');
    if (row) return row;
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return null;
    row = document.createElement('div');
    row.id = 'cm-connect-row';
    row.className = 'cm-connect-row';
    row.hidden = true;
    row.innerHTML =
      '<button type="button" class="cm-connect-main">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v6"></path><path d="M15 3v6"></path>' +
      '<path d="M6 9h12v4a6 6 0 0 1-12 0z"></path><path d="M12 19v2"></path></svg>' +
      '<span><strong id="cm-connect-title">Volle Titel</strong>' +
      '<small id="cm-connect-sub">Mit dem Quellen-Helfer verbinden</small></span></button>' +
      '<button type="button" class="cm-connect-off" id="cm-connect-off" hidden>trennen</button>';
    const main = row.querySelector('.cm-connect-main');
    main.addEventListener('click', () => openConnectDialog());
    row.querySelector('.cm-connect-off').addEventListener('click', (event) => {
      event.stopPropagation();
      disconnectHelper();
    });
    sidebar.insertBefore(row, sidebar.firstChild);
    return row;
  }

  /** „Dieses Gerät merken" rückgängig: Adresse, Passwort und Ausweich löschen. */
  function disconnectHelper() {
    try {
      localStorage.removeItem(HELPER_URL_KEY);
      localStorage.removeItem(HELPER_TOKEN_KEY);
      localStorage.removeItem(HELPER_BACKUP_KEY);
    } catch {
      /* gesperrt */
    }
    helper.url = '';
    helper.token = '';
    helper.ready = false;
    helper.needsPassword = false;
    helper.probed = null;
    helperSide = 'primary';
    toast('Gerät getrennt. Passwort wird beim nächsten Verbinden gefragt.');
    setTimeout(() => location.reload(), 700);
  }

  function syncConnectButton() {
    mountChrome();
    const button = connectButtonEl();
    const row = connectRowEl();
    // Auch in der installierten App sichtbar: dort fehlt die Adresszeile, also
    // ist der Knopf der einzige Weg, den Helfer (nach-)zuverbinden.
    const connected = Boolean(helper.ready);
    // Knopf oben nur, wenn ein eigener Helfer bekannt ist (Port 4791, gemerkte
    // Adresse oder ?helper=) – sonst steht dort für Besucher nichts an.
    const known = connected || helper.needsPassword || helperCandidates().length > 0;
    if (button) button.hidden = connected || !known;
    if (row) {
      // Der Eintrag in der Seitenleiste (am Handy im „Mehr“-Blatt) ist immer
      // sichtbar. Sonst käme ein Gerät, das den Helfer noch nicht kennt, nie an
      // den Verbinden-Dialog – genau der Fall „kein Knopf auf Handy und PC“.
      row.hidden = false;
      const title = row.querySelector('#cm-connect-title');
      const sub = row.querySelector('#cm-connect-sub');
      const off = row.querySelector('#cm-connect-off');
      if (title) title.textContent = 'Volle Titel';
      if (sub) sub.textContent = connected ? `Verbunden mit ${helperLabel()}` : 'Mit dem Quellen-Helfer verbinden';
      if (off) off.hidden = !connected;
      row.classList.toggle('connected', connected);
    }
  }

  function openConnectDialog(prefillUrl) {
    let box = document.getElementById('cm-connect-dialog');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cm-connect-dialog';
      box.className = 'cm-modal';
      box.innerHTML = `
        <div class="cm-modal-card" role="dialog" aria-modal="true" aria-labelledby="cm-connect-dialog-title">
          <h2 id="cm-connect-dialog-title">Quellen-Helfer verbinden</h2>
          <p class="cm-modal-text">Volle Titel kommen von deinem eigenen Quellen-Helfer auf deinem Rechner oder Server.
            Adresse und Passwort bleiben auf diesem Gerät und erscheinen nicht in der Adresszeile.
            Ohne Helfer bleibt die App bei den 30-Sekunden-Vorschauen – das ist kein Fehler.</p>
          <label class="cm-field"><span>Adresse</span>
            <input id="cm-helper-url" type="url" inputmode="url" autocomplete="url" spellcheck="false"
              placeholder="https://dein-server.example" /></label>
          <label class="cm-field"><span>Passwort</span>
            <input id="cm-helper-pass" type="password" autocomplete="current-password" placeholder="CM_PASSWORD" /></label>
          <div class="cm-modal-error" id="cm-helper-error" hidden></div>
          <div class="cm-modal-actions">
            <button type="button" class="btn ghost" data-cm="cancel">Abbrechen</button>
            <button type="button" class="btn primary" data-cm="save">Verbinden</button>
          </div>
        </div>`;
      document.body.appendChild(box);

      const close = () => {
        box.classList.remove('show');
        setTimeout(() => {
          box.hidden = true;
        }, 160);
      };
      box.addEventListener('click', (event) => {
        if (event.target === box || event.target.closest('[data-cm="cancel"]')) close();
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !box.hidden) close();
      });
      box.querySelector('[data-cm="save"]').addEventListener('click', async () => {
        const error = box.querySelector('#cm-helper-error');
        const save = box.querySelector('[data-cm="save"]');
        const raw = box.querySelector('#cm-helper-url').value.trim().replace(/\/+$/, '');
        const pass = box.querySelector('#cm-helper-pass').value;
        const show = (text) => {
          error.textContent = text;
          error.hidden = !text;
        };
        show('');
        if (!raw) return show('Bitte die Adresse des Helfers eintragen.');
        const base = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        save.disabled = true;
        try {
          const info = await (await fetch(`${base}/helper.json`, { cache: 'no-store' })).json();
          if (!info || info.helper !== true) throw new Error('Dort antwortet kein CleanMusic-Helfer.');
          let token = String(info.token || '');
          if (info.auth === 'password') {
            const check = await fetch(`${base}/auth`, { cache: 'no-store', headers: { 'X-CM-Token': pass } });
            if (check.status === 401) throw new Error('Passwort falsch.');
            if (!check.ok) throw new Error(`Helfer antwortet mit HTTP ${check.status}.`);
            token = pass;
          }
          // Die bisherige Quelle wird zur Ausweichquelle (z. B. Zuhause bleibt,
          // wenn unterwegs ein Server eingetragen wird – und umgekehrt).
          const previousUrl = (helper.url || readStored(HELPER_URL_KEY)).replace(/\/+$/, '');
          const previousToken = helper.token || readStored(HELPER_TOKEN_KEY);
          if (previousUrl && previousUrl !== base) writeBackup({ url: previousUrl, token: previousToken });
          helperSide = 'primary';
          writeStored(HELPER_URL_KEY, base);
          writeStored(HELPER_TOKEN_KEY, token);
          stripTokenFromUrl();
          location.reload();
        } catch (problem) {
          show(problem.message || String(problem));
        } finally {
          save.disabled = false;
        }
      });
    }

    const input = box.querySelector('#cm-helper-url');
    if (!input.value) {
      input.value = prefillUrl && prefillUrl !== location.origin ? prefillUrl : helper.url || '';
    }
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('show'));
    setTimeout(() => box.querySelector('#cm-helper-pass').focus(), 180);
    return box;
  }

  /* ------------------------------------------------------------------ *
   * Service Worker (Offline-Hülle) und Installationshinweis
   * ------------------------------------------------------------------ */

  const secureContext =
    location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  if ('serviceWorker' in navigator && secureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        /* offline geht es beim nächsten Versuch */
      });
    });
  }

  /* --- „App installieren“ ------------------------------------------- *
   *
   * Chrome/Edge/Android: echtes Installationsangebot (beforeinstallprompt).
   * iPhone/iPad: Safari kennt das nicht – dort erklärt ein kleiner Hinweis
   * den Weg über „Teilen → Zum Home-Bildschirm“.
   */

  let installPrompt = null;
  let installButton = null;

  function installedAlready() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.navigator.standalone === true
    );
  }

  function isIos() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function installButtonEl() {
    if (installButton) return installButton;
    const topbar = document.querySelector('#topbar .topbar-actions') || document.getElementById('topbar');
    if (!topbar) return null;
    installButton = document.createElement('button');
    installButton.type = 'button';
    installButton.id = 'cm-install';
    installButton.className = 'cm-install';
    installButton.hidden = true;
    installButton.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11"></path><path d="m7.5 10 4.5 4.5L16.5 10"></path><path d="M5 20h14"></path></svg>' +
      '<span>App installieren</span>';
    installButton.addEventListener('click', () => {
      if (installPrompt) {
        installPrompt.prompt();
        installPrompt.userChoice.finally(() => {
          installPrompt = null;
          installButton.hidden = true;
        });
        return;
      }
      // iOS (und Browser ohne Angebot): Anleitung zeigen.
      const hint = document.createElement('div');
      hint.className = 'cm-install-hint';
      hint.innerHTML = isIos()
        ? '<strong>Zum Home-Bildschirm</strong><br>In Safari unten auf <b>Teilen</b> tippen und <b>„Zum Home-Bildschirm“</b> wählen.'
        : '<strong>Als App installieren</strong><br>Im Browser-Menü <b>„App installieren“</b> bzw. <b>„Zum Startbildschirm“</b> wählen.';
      document.body.appendChild(hint);
      setTimeout(() => hint.classList.add('show'), 10);
      setTimeout(() => {
        hint.classList.remove('show');
        setTimeout(() => hint.remove(), 250);
      }, 6000);
    });
    topbar.appendChild(installButton);
    return installButton;
  }

  function offerInstall() {
    const button = installButtonEl();
    if (!button || installedAlready()) return;
    button.hidden = false;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    offerInstall();
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    if (installButton) installButton.hidden = true;
  });

  document.addEventListener('DOMContentLoaded', () => {
    if (installedAlready()) root.dataset.standalone = '1';
    // Installationsknopf: mit Angebot des Browsers startet er direkt, ohne
    // (Safari, Firefox) erklärt er in zwei Sätzen, wo es langgeht.
    else offerInstall();
    syncConnectButton();
    // Gemerkten Helfer sofort prüfen – aber nur, wenn überhaupt eine Adresse
    // bekannt ist (Port 4791, gemerkte Adresse, ?helper=). Ohne das blieb der
    // Zustand bis zum ersten Öffnen der Plugin-Karte auf „verbinden“ stehen,
    // und ein verbundenes Gerät zeigte nach dem Neuladen gar nichts.
    probeHelper();
  });

  /* ------------------------------------------------------------------ *
   * Start – ganz am Ende, damit alles oben schon deklariert ist
   * (sonst „Cannot access 'helper' before initialization“).
   * ------------------------------------------------------------------ */

  applyLayout();
  stripTokenFromUrl();
  if (NARROW && NARROW.addEventListener) {
    NARROW.addEventListener('change', applyLayout);
  } else {
    window.addEventListener('resize', applyLayout);
  }
})();
