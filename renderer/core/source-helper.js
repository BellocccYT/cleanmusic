'use strict';

/**
 * Quellen-Helfer – gemeinsamer Client für Web-App und Android.
 *
 * Läuft der Helfer auf einem Rechner im selben Netz, meldet er sich über
 * `/helper.json`. Dann spielt auch eine Oberfläche ohne Plugin-Laufzeit volle
 * Titel: Suche und Ton kommen vom Helfer, die App bekommt nur die
 * Abspieladresse `/stream/<id>?k=…`.
 *
 * Die Datei wird von `web/bridge.js` und `mobile/src/native.js` genutzt (und
 * von beiden Builds mitkopiert). Sie hält keinen Netzwerk-Code selbst: die
 * Bridge liefert `get(url, token) -> { status, data }` – im Browser `fetch`,
 * auf Android `CapacitorHttp` (nativ, kein CORS). Dadurch bleibt die
 * Allowlist in der jeweiligen Bridge.
 *
 * Adresse und Passwort liegen nur lokal (`cleanmusic.helper.*`), werden nie
 * geloggt und landen nie in Diagnose oder Backup. Ohne Helfer bleibt alles
 * beim bisherigen Verhalten (30-s-Vorschauen, Radio, lokal).
 */
(function () {
  const URL_KEY = 'cleanmusic.helper.url';
  const TOKEN_KEY = 'cleanmusic.helper.token';
  // Zweite Quelle (Ausweich): Zuhause am PC, unterwegs ein Server – oder
  // umgekehrt.
  const BACKUP_KEY = 'cleanmusic.helper.backup';

  function create(options) {
    const get = options.get;
    const toast = options.toast || ((text) => console.info(text));
    const reload = options.reload || (() => { try { location.reload(); } catch { /* ignore */ } });

    const helper = { url: '', token: '', ready: false, version: '', source: 'Helfer', probed: null, needsPassword: false };
    // Welche gerade benutzt wird ('primary' | 'backup') – nur im Speicher.
    let helperSide = 'primary';
    let lastHelperNotice = '';

    // Adresse/Passwort aus der Adresszeile einmal übernehmen – danach fliegen
    // sie sofort raus (Verlauf, Screenshots, Lesezeichen). Auf Android gibt es
    // diese Parameter normalerweise nicht (https://localhost), der Code bleibt
    // aber unschädlich.
    const givenToken = readParam('token') || readParam('k');
    const givenHelper = (readParam('helper') || '').replace(/\/+$/, '');
    stripTokenFromUrl();

    function t(key, params) {
      const i18n = (typeof window !== 'undefined' && window.CMI18n) || null;
      if (i18n && typeof i18n.t === 'function') {
        const value = i18n.t(key, params);
        if (value && value !== key) return value;
      }
      return key;
    }

    function readParam(name) {
      try {
        return new URLSearchParams(location.search).get(name) || '';
      } catch {
        return '';
      }
    }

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
        const raw = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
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
        if (entry && entry.url) localStorage.setItem(BACKUP_KEY, JSON.stringify(entry));
        else localStorage.removeItem(BACKUP_KEY);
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
        toast(t('helper.switched'));
        return true;
      }
      if (!helper.url) return false;
      helperSide = 'primary';
      return true;
    }

    function helperCandidates() {
      const out = [];
      // Auf dem Helfer selbst geöffnet (Standardport) – der Normalfall im
      // Browser; in der APK (https://localhost) nie der Fall.
      if (location.port === '4791') out.push(location.origin);
      // Einmal verbunden: Adresse merken, auch bei anderem Port.
      const stored = readStored(URL_KEY);
      if (stored) out.push(stored.replace(/\/+$/, ''));
      // Manuell: ?helper=http://192.168.1.5:4792
      if (/^https?:\/\/[^/]+$/.test(givenHelper)) out.push(givenHelper);
      return Array.from(new Set(out));
    }

    function probeHelper() {
      if (helper.probed) return helper.probed;
      helper.probed = (async () => {
        try {
          const storedToken = readStored(TOKEN_KEY);
          const backup = readBackup();
          const primary = helperCandidates()[0] || readStored(URL_KEY).replace(/\/+$/, '');
          // Erst die Hauptquelle, dann die Ausweichquelle.
          const sources = [];
          if (primary) sources.push({ url: primary, token: givenToken || storedToken, side: 'primary' });
          if (backup && backup.url && backup.url !== primary) {
            sources.push({ url: backup.url, token: backup.token, side: 'backup' });
          }

          for (const source of sources) {
            try {
              const response = await get(`${source.url}/helper.json`, '');
              if (response.status < 200 || response.status >= 300) continue;
              const info = response.data;
              if (!info || info.helper !== true) continue;
              helperSide = source.side;
              helper.url = source.url;
              helper.version = String(info.version || '');
              helper.source = String(info.source || 'Helfer');
              helper.token = String(info.token || '') || source.token;
              // Passwort-Modus: der Schlüssel steht nicht in der Antwort, also
              // muss er mitgebracht (Einladungslink) oder gemerkt worden sein.
              if (info.auth === 'password' && !helper.token) {
                helper.needsPassword = true;
              } else {
                helper.ready = info.ok !== false;
                if (helper.ready) {
                  writeStored(URL_KEY, helper.url);
                  if (info.auth === 'password' && source.token) writeStored(TOKEN_KEY, source.token);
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
            openConnectDialog(givenHelper);
          }
        }
      })();
      return helper.probed;
    }

    async function helperJson(path, attempt) {
      const target = currentHelper();
      if (!target.url) throw new Error(t('helper.unreachable'));
      let response;
      try {
        response = await get(`${target.url}${path}`, target.token);
      } catch {
        // Netz weg oder Rechner aus: einmal die andere Quelle probieren.
        if (attempt === 0 && switchHelper()) return helperJson(path, 1);
        throw new Error(t('helper.unreachable'));
      }
      const body = response.data && typeof response.data === 'object' ? response.data : {};
      if (response.status === 401) {
        // Passwort fehlt oder wurde auf dem Server geändert: nicht still auf die
        // Vorschau zurückfallen, sondern fragen.
        helper.ready = false;
        helper.needsPassword = true;
        toast(t('helper.passwordMissing'));
        openConnectDialog();
        throw new Error(t('helper.passwordMissing'));
      }
      if (response.status < 200 || response.status >= 300) {
        // 5xx = Quelle kann gerade nicht (Bot-Sperre, kaputt): andere versuchen.
        const retryable = response.status >= 500 || response.status === 0;
        if (retryable && attempt === 0 && switchHelper()) return helperJson(path, 1);
        throw new Error((body && body.message) || `${t('helper.unreachable')} (HTTP ${response.status})`);
      }
      return body;
    }

    function helperPlugin() {
      if (!helper.ready) return null;
      return {
        id: 'helper',
        file: 'helper.json',
        enabled: true,
        loaded: true,
        error: null,
        name: 'Quellen-Helfer',
        version: helper.version,
        description:
          `Volle Titel über ${helper.source} auf deinem Rechner. Suche und Ton laufen über den Helfer, die App bekommt nur die Abspieladresse.`,
        api: 3,
        permissions: null,
        manifestError: null,
        help: 'Läuft nur, solange der Helfer auf dem Rechner läuft. Ohne ihn spielt die App die 30-Sekunden-Vorschauen.',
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

    /* --- Plugin-API (search / resolve / match / lookup) ---------------- */

    async function pluginSearch(id, query, options) {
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
        return { results: [], error: error.message || t('helper.unreachable') };
      }
    }

    async function pluginResolve(id, refId) {
      await probeHelper();
      if (!helper.ready) return { ok: false, error: t('helper.unreachable') };
      try {
        const stream = await helperJson(`/resolve?ref=${encodeURIComponent(String(refId || ''))}`);
        return {
          ok: true,
          stream: {
            refId: String(refId || ''),
            // Immer über den Helfer: die Adresse liegt so auf derselben
            // Herkunft wie die Quelle, und die App lädt nur diesen einen
            // `/stream/<id>?k=…`-Pfad.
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
        return { ok: false, error: error.message || t('helper.notPlayable') };
      }
    }

    async function pluginMatch(id, query) {
      await probeHelper();
      if (!helper.ready) return { ok: false, error: t('helper.unreachable') };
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
          return pluginResolve(id, best.refId);
        }
        console.info('[CleanMusic] Kein Helfer-Treffer für', terms);
        // Sichtbar machen, statt still auf die Vorschau zu fallen.
        if (lastHelperNotice !== 'no-hit') {
          lastHelperNotice = 'no-hit';
          toast(t('helper.noHit', { host: helperLabel() }));
        }
        return { ok: false, error: t('helper.noHit', { host: helperLabel() }) };
      } catch (error) {
        noteHelperError(error.message || error);
        return { ok: false, error: error.message || t('helper.unreachable') };
      }
    }

    async function pluginLookup(id, url) {
      await probeHelper();
      if (!helper.ready) return { ok: false, error: t('helper.unreachable') };
      const match = String(url || '').match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/);
      if (!match) return { ok: false, error: 'Kein YouTube-Link.' };
      const resolved = await pluginResolve(id, match[1]);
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
    }

    /* --- Verbinden-Oberfläche ------------------------------------------ */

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
        `<span>${t('helper.connect')}</span>`;
      button.addEventListener('click', () => openConnectDialog());
      const topbar = document.getElementById('topbar');
      if (topbar) topbar.appendChild(button);
      mountChrome();
      return button;
    }

    /* Die Kopfzeile hat auf dem Handy keine Aktionsleiste (`mobile.css`
     * blendet `.topbar-actions` aus). Dann hängen wir die Knöpfe direkt in die
     * Kopfzeile und bieten zusätzlich einen beschrifteten Eintrag im
     * „Mehr“-Blatt an. */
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
        '<span><strong id="cm-connect-title"></strong>' +
        '<small id="cm-connect-sub"></small></span></button>' +
        '<button type="button" class="cm-connect-off" id="cm-connect-off" hidden></button>';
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
        localStorage.removeItem(URL_KEY);
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(BACKUP_KEY);
      } catch {
        /* gesperrt */
      }
      helper.url = '';
      helper.token = '';
      helper.ready = false;
      helper.needsPassword = false;
      helper.probed = null;
      helperSide = 'primary';
      toast(t('helper.disconnectedToast'));
      setTimeout(reload, 700);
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
        // sichtbar. Sonst käme ein Gerät, das den Helfer noch nicht kennt, nie
        // an den Verbinden-Dialog.
        row.hidden = false;
        const title = row.querySelector('#cm-connect-title');
        const sub = row.querySelector('#cm-connect-sub');
        const off = row.querySelector('#cm-connect-off');
        if (title) title.textContent = t('helper.title');
        if (sub) sub.textContent = connected ? t('helper.connectedTo', { host: helperLabel() }) : t('helper.connectHint');
        if (off) off.textContent = t('helper.disconnect');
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
            <h2 id="cm-connect-dialog-title">${t('helper.dialogTitle')}</h2>
            <p class="cm-modal-text">${t('helper.dialogText')}</p>
            <label class="cm-field"><span>${t('helper.address')}</span>
              <input id="cm-helper-url" type="url" inputmode="url" autocomplete="url" spellcheck="false"
                placeholder="https://dein-server.example" /></label>
            <label class="cm-field"><span>${t('helper.password')}</span>
              <input id="cm-helper-pass" type="password" autocomplete="current-password" placeholder="CM_PASSWORD" /></label>
            <div class="cm-modal-error" id="cm-helper-error" hidden></div>
            <div class="cm-modal-actions">
              <button type="button" class="btn ghost" data-cm="cancel">${t('common.cancel')}</button>
              <button type="button" class="btn primary" data-cm="save">${t('helper.connectAction')}</button>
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
          if (!raw) return show(t('helper.errAddress'));
          const base = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
          save.disabled = true;
          try {
            const probe = await get(`${base}/helper.json`, '');
            const info = probe.data;
            if (probe.status < 200 || probe.status >= 300 || !info || info.helper !== true) {
              throw new Error(t('helper.errNoHelper'));
            }
            let token = String(info.token || '');
            if (info.auth === 'password') {
              const check = await get(`${base}/auth`, pass);
              if (check.status === 401) throw new Error(t('helper.errPassword'));
              if (check.status < 200 || check.status >= 300) throw new Error(t('helper.errHttp', { status: check.status }));
              token = pass;
            }
            // Die bisherige Quelle wird zur Ausweichquelle (z. B. Zuhause bleibt,
            // wenn unterwegs ein Server eingetragen wird – und umgekehrt).
            const previousUrl = (helper.url || readStored(URL_KEY)).replace(/\/+$/, '');
            const previousToken = helper.token || readStored(TOKEN_KEY);
            if (previousUrl && previousUrl !== base) writeBackup({ url: previousUrl, token: previousToken });
            helperSide = 'primary';
            writeStored(URL_KEY, base);
            writeStored(TOKEN_KEY, token);
            stripTokenFromUrl();
            reload();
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

    /** Smoke/Debug: Probe-Cache verwerfen, damit eine nachträglich gemerkte
     *  Adresse sofort neu geprüft wird. */
    function reset() {
      helper.probed = null;
      helper.ready = false;
      helper.needsPassword = false;
      helper.url = '';
      helper.token = '';
      helperSide = 'primary';
      lastHelperNotice = '';
    }

    return {
      helper,
      currentHelper,
      probeHelper,
      helperList,
      helperPlugin,
      pluginSearch,
      pluginResolve,
      pluginMatch,
      pluginLookup,
      syncConnectButton,
      openConnectDialog,
      disconnectHelper,
      noteHelperError,
      helperLabel,
      reset,
    };
  }

  function cleanText(value, max) {
    return String(value == null ? '' : value)
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, max || 300);
  }

  function cleanUrl(value, pattern, max) {
    const text = cleanText(value, max || 900);
    if (!(pattern || /^https?:\/\//i).test(text)) return '';
    try {
      const url = new URL(text);
      if (url.username || url.password) return '';
      return url.href;
    } catch {
      return '';
    }
  }

  window.CMSourceHelper = { create };
})();
