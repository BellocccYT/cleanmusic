'use strict';

/**
 * CleanMusic Web – eigene Bilder für die Motion-Songtexte (F1/F3).
 *
 * Dieselbe Aufgabe wie `lyrics-images-*` im Hauptprozess, nur ohne Dateisystem:
 *
 *   - Chrome/Edge: File System Access API (`showDirectoryPicker`). Der
 *     Ordner-Handle bleibt in IndexedDB erhalten, die Bilder werden als
 *     Objekt-URLs an die Bühne gereicht (`img-src ... blob:` in der CSP).
 *   - Andere Browser: `<input type="file" webkitdirectory>` als Ausweichweg.
 *     Dort gilt die Auswahl nur für die laufende Sitzung.
 *
 * Es wird nichts hochgeladen und nichts kopiert. Nach einem Neustart darf der
 * Browser den Zugriff erneut bestätigen; bis dahin meldet `get()` den Ordner
 * mit `needsPermission: true`, ohne Bilder.
 *
 * Der Vertrag zu `renderer/app.js` ist derselbe wie am Desktop:
 *   { folder, name, folders, images, missing, missingImages, expectedImages, limit }
 * mit `images = [{ url, name, folder, folderName, relative }]` und
 * `folders = [{ folder, name, count, expected, missing, missingImages }]`.
 */
(function (root) {
  const DB_NAME = 'cleanmusic-photos';
  const DB_VERSION = 1;
  const STORE = 'handles';
  const STORE_KEY = 'lyrics-images';

  const MAX_FOLDERS = 8;
  const MAX_COUNT = 150;
  const MAX_BYTES = 30 * 1024 * 1024;
  const MAX_DEPTH = 2;
  const MAX_ENTRIES = 4000;

  const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.bmp']);

  const state = {
    loaded: false,
    folders: [],
  };

  const currentWindow = () => (typeof window !== 'undefined' ? window : null);

  function supportsDirectoryPicker(env) {
    const win = env || currentWindow();
    return Boolean(win && typeof win.showDirectoryPicker === 'function');
  }

  function supportsDirectoryInput(doc) {
    try {
      const input = (doc || (currentWindow() && currentWindow().document)).createElement('input');
      return 'webkitdirectory' in input;
    } catch {
      return false;
    }
  }

  function extensionOf(name) {
    const value = String(name || '');
    const dot = value.lastIndexOf('.');
    return dot > 0 ? value.slice(dot).toLowerCase() : '';
  }

  function isImageName(name) {
    const value = String(name || '');
    if (!value || value.startsWith('.')) return false;
    return IMAGE_EXTENSIONS.has(extensionOf(value));
  }

  function naturalCompare(a, b) {
    try {
      return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
    } catch {
      return String(a).toLowerCase() < String(b).toLowerCase() ? -1 : 1;
    }
  }

  function newKey() {
    return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function say(env, key, params, fallback) {
    const i18n = env && env.CMI18n;
    if (i18n) {
      try {
        if (typeof i18n.has === 'function' && !i18n.has(key)) return fallback;
        const text = typeof i18n.t === 'function' ? i18n.t(key, params) : '';
        if (text && text !== key) return text;
      } catch {
        /* fall through */
      }
    }
    return fallback;
  }

  /** Filter a FileList / File[] the same way the desktop does. */
  function normalizeFiles(files, max = MAX_COUNT) {
    const out = [];
    for (const file of Array.from(files || [])) {
      if (!file || typeof file.name !== 'string') continue;
      if (!isImageName(file.name)) continue;
      if (Number(file.size) > MAX_BYTES) continue;
      if (Number(file.size) <= 0) continue;
      out.push({
        name: file.name,
        file,
        relative: String(file.webkitRelativePath || file.name),
      });
      if (out.length >= max * 4) break;
    }
    out.sort((a, b) => naturalCompare(a.relative, b.relative));
    return out.slice(0, max);
  }

  function folderNameFromFiles(files, env) {
    const first = Array.from(files || []).find((file) => file && file.webkitRelativePath);
    if (first) {
      const top = String(first.webkitRelativePath).split('/')[0];
      if (top) return top;
    }
    return say(env, 'lyrics.photosFallbackName', {}, 'Bilder');
  }

  /* ------------------------------------------------------------------ *
   * IndexedDB: der Ordner-Handle (kein Bildinhalt)
   * ------------------------------------------------------------------ */

  function openDb(env) {
    const win = env || currentWindow();
    if (!win || !win.indexedDB) return Promise.resolve(null);
    return new Promise((resolve) => {
      let request;
      try {
        request = win.indexedDB.open(DB_NAME, DB_VERSION);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (db && !db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }

  async function idbGet(env, key) {
    const db = await openDb(env);
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get(key);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbSet(env, key, value) {
    const db = await openDb(env);
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Ordner lesen und Objekt-URLs bauen
   * ------------------------------------------------------------------ */

  function releaseFolder(folder) {
    const urlApi = (folder.win && folder.win.URL) || (typeof URL !== 'undefined' ? URL : null);
    for (const image of folder.images || []) {
      if (!image || !image.url) continue;
      try {
        if (urlApi && typeof urlApi.revokeObjectURL === 'function') urlApi.revokeObjectURL(image.url);
      } catch {
        /* schon freigegeben */
      }
    }
    folder.images = [];
  }

  function buildImages(folder, env) {
    releaseFolder(folder);
    folder.win = env || currentWindow();
    const create =
      folder.win && folder.win.URL && typeof folder.win.URL.createObjectURL === 'function'
        ? folder.win.URL.createObjectURL.bind(folder.win.URL)
        : typeof URL !== 'undefined' && URL.createObjectURL
          ? URL.createObjectURL.bind(URL)
          : null;
    if (!create) return;
    for (const entry of folder.files.slice(0, MAX_COUNT)) {
      let url = '';
      try {
        url = create(entry.file);
      } catch {
        url = '';
      }
      if (!url) continue;
      folder.images.push({
        url,
        name: entry.name,
        folder: folder.key,
        folderName: folder.name,
        relative: entry.relative || entry.name,
      });
    }
  }

  async function walkDirectory(handle, depth, prefix, out, guard) {
    const iterator =
      typeof handle.values === 'function'
        ? handle.values()
        : typeof handle.entries === 'function'
          ? handle.entries()
          : null;
    if (!iterator) return;
    for await (const item of iterator) {
      if (out.length >= MAX_COUNT || guard.entries >= MAX_ENTRIES) return;
      const entry = Array.isArray(item) ? item[1] : item;
      if (!entry) continue;
      const name = String(entry.name || '');
      if (!name || name.startsWith('.')) continue;
      guard.entries += 1;
      if (entry.kind === 'directory') {
        if (depth < MAX_DEPTH) await walkDirectory(entry, depth + 1, `${prefix}${name}/`, out, guard);
        continue;
      }
      if (!isImageName(name)) continue;
      let file;
      try {
        file = await entry.getFile();
      } catch {
        continue;
      }
      if (!file || Number(file.size) <= 0 || Number(file.size) > MAX_BYTES) continue;
      out.push({ name, file, relative: `${prefix}${name}` });
    }
  }

  async function scanHandle(handle) {
    const out = [];
    await walkDirectory(handle, 0, '', out, { entries: 0 });
    out.sort((a, b) => naturalCompare(a.relative, b.relative));
    return out.slice(0, MAX_COUNT);
  }

  async function queryPermission(handle) {
    if (!handle || typeof handle.queryPermission !== 'function') return 'granted';
    try {
      return await handle.queryPermission({ mode: 'read' });
    } catch {
      return 'prompt';
    }
  }

  async function requestPermission(handle) {
    if (!handle || typeof handle.requestPermission !== 'function') return 'granted';
    try {
      return await handle.requestPermission({ mode: 'read' });
    } catch {
      return 'denied';
    }
  }

  async function hydrateFolder(folder, env) {
    if (folder.pending) {
      await folder.pending;
      return;
    }
    folder.pending = (async () => {
      if (folder.files.length || folder.scanned) {
        if (!folder.images.length) buildImages(folder, env);
        return;
      }
      if (!folder.handle) {
        buildImages(folder, env);
        return;
      }
      const permission = await queryPermission(folder.handle);
      if (permission !== 'granted') {
        folder.needsPermission = permission === 'prompt';
        folder.missing = permission === 'denied';
        folder.expected = 0;
        folder.files = [];
        releaseFolder(folder);
        return;
      }
      try {
        const files = await scanHandle(folder.handle);
        folder.files = files;
        // Keep the last known count so deleted files show up as missing; a
        // manual refresh resets it to the current number.
        folder.expected = Math.max(folder.expected || 0, files.length);
        folder.missing = false;
        folder.needsPermission = false;
        folder.scanned = true;
        buildImages(folder, env);
      } catch {
        folder.missing = true;
        folder.needsPermission = false;
        folder.files = [];
        releaseFolder(folder);
      }
    })();
    try {
      await folder.pending;
    } finally {
      folder.pending = null;
    }
  }

  async function ensureLoaded(env) {
    if (state.loaded) return;
    state.loaded = true;
    let stored = null;
    try {
      stored = await idbGet(env, STORE_KEY);
    } catch {
      stored = null;
    }
    const list = Array.isArray(stored) ? stored : stored && stored.handle ? [stored] : [];
    for (const item of list) {
      if (!item || !item.handle) continue;
      state.folders.push({
        key: String(item.key || newKey()),
        name: String(item.name || item.handle.name || ''),
        handle: item.handle,
        files: [],
        images: [],
        expected: Math.max(0, Number(item.expected) || 0),
        missing: false,
        needsPermission: false,
        scanned: false,
        persistent: true,
      });
      if (state.folders.length >= MAX_FOLDERS) break;
    }
  }

  async function persist(env) {
    const records = state.folders
      .filter((folder) => folder.persistent && folder.handle)
      .map((folder) => ({
        key: folder.key,
        name: folder.name,
        handle: folder.handle,
        expected: Math.max(folder.expected || 0, folder.files.length || 0),
      }));
    try {
      await idbSet(env, STORE_KEY, records);
    } catch {
      /* Privatmodus ohne IndexedDB: Auswahl gilt nur in dieser Sitzung */
    }
  }

  function info(env) {
    const folders = [];
    const images = [];
    let missingImages = 0;
    let expectedImages = 0;
    let needsPermission = false;
    for (const folder of state.folders) {
      if (!folder.images.length && folder.files.length) buildImages(folder, folder.win || currentWindow());
      const count = folder.files.length;
      const expected = Math.max(folder.expected || 0, count);
      const folderMissing = folder.missing ? Math.max(0, expected - count) : 0;
      missingImages += folderMissing;
      expectedImages += Math.max(expected, count);
      if (folder.needsPermission) needsPermission = true;
      folders.push({
        folder: folder.key,
        name: folder.name,
        count,
        expected: Math.max(expected, count),
        missing: Boolean(folder.missing),
        missingImages: folderMissing,
      });
      for (const image of folder.images) {
        if (images.length >= MAX_COUNT) break;
        images.push(image);
      }
    }
    return {
      ok: true,
      folder: state.folders.length ? state.folders[0].key : '',
      name: state.folders.length ? state.folders[0].name : '',
      folders,
      images,
      missing: state.folders.length > 0 && folders.every((entry) => entry.missing),
      missingImages,
      expectedImages,
      needsPermission,
      persistent: supportsDirectoryPicker(
        env || (state.folders[0] && state.folders[0].win) || currentWindow()
      ),
      limit: MAX_FOLDERS,
    };
  }

  async function findSameEntry(handle) {
    for (const folder of state.folders) {
      if (!folder.handle || typeof folder.handle.isSameEntry !== 'function') continue;
      try {
        if (await folder.handle.isSameEntry(handle)) return folder;
      } catch {
        /* andere Herkunft oder kein Zugriff */
      }
    }
    return null;
  }

  function emptyInfo() {
    return {
      ok: true,
      folder: '',
      name: '',
      folders: [],
      images: [],
      missing: false,
      missingImages: 0,
      expectedImages: 0,
      needsPermission: false,
      limit: MAX_FOLDERS,
    };
  }

  function limitError(env) {
    return {
      error: say(
        env,
        'lyrics.photosLimit',
        { count: MAX_FOLDERS },
        `Mehr als ${MAX_FOLDERS} Bilder-Ordner gehen nicht.`
      ),
    };
  }

  async function addHandle(handle, env) {
    const existing = await findSameEntry(handle);
    if (existing) {
      // Dieselbe Auswahl erneut: der Klick darf den Zugriff erneuern.
      if ((await queryPermission(existing.handle)) !== 'granted') {
        await requestPermission(existing.handle);
      }
      existing.scanned = false;
      await hydrateFolder(existing, env);
      if (!existing.files.length && !existing.needsPermission) {
        return {
          error: say(env, 'lyrics.photosEmpty', {}, 'In diesem Ordner liegen keine Bilder.'),
        };
      }
      await persist(env);
      return Object.assign({ duplicate: true }, info());
    }

    const folder = {
      key: newKey(),
      name: String(handle.name || ''),
      handle,
      files: [],
      images: [],
      expected: 0,
      missing: false,
      needsPermission: false,
      scanned: false,
      persistent: true,
    };
    state.folders.push(folder);
    await hydrateFolder(folder, env);
    if (!folder.files.length) {
      state.folders = state.folders.filter((entry) => entry !== folder);
      return {
        error: folder.needsPermission
          ? say(env, 'lyrics.photosPermission', {}, 'Der Browser braucht Zugriff auf den Ordner.')
          : say(env, 'lyrics.photosEmpty', {}, 'In diesem Ordner liegen keine Bilder.'),
      };
    }
    await persist(env);
    return Object.assign(
      { added: folder.key, addedName: folder.name, addedCount: folder.files.length },
      info()
    );
  }

  function pickWithInput(env) {
    const win = env || currentWindow();
    const doc = win && win.document;
    if (!doc || !supportsDirectoryInput(doc)) {
      return Promise.resolve({
        error: say(env, 'lyrics.photosUnavailable', {}, 'Dieser Browser kann keinen Ordner auswählen.'),
      });
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        try {
          input.remove();
        } catch {
          /* egal */
        }
        resolve(value);
      };
      const input = doc.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.accept = 'image/*';
      input.webkitdirectory = true;
      input.directory = true;
      input.style.display = 'none';
      input.addEventListener('change', () => {
        const files = Array.from(input.files || []);
        if (!files.length) {
          finish({ canceled: true });
          return;
        }
        const entries = normalizeFiles(files);
        if (!entries.length) {
          finish({ error: say(env, 'lyrics.photosEmpty', {}, 'In diesem Ordner liegen keine Bilder.') });
          return;
        }
        const name = folderNameFromFiles(files, env);
        const folder = {
          key: newKey(),
          name,
          handle: null,
          files: entries,
          images: [],
          expected: entries.length,
          missing: false,
          needsPermission: false,
          scanned: true,
          persistent: false,
        };
        state.folders.push(folder);
        if (state.folders.length > MAX_FOLDERS) {
          state.folders.pop();
          finish(limitError(env));
          return;
        }
        buildImages(folder, win);
        finish(
          Object.assign(
            {
              added: folder.key,
              addedName: name,
              addedCount: entries.length,
              temporary: true,
            },
            info()
          )
        );
      });
      input.addEventListener('cancel', () => finish({ canceled: true }));
      doc.body.append(input);
      input.click();
    });
  }

  /* ------------------------------------------------------------------ *
   * Öffentliche Schnittstelle (wie preload.js am Desktop)
   * ------------------------------------------------------------------ */

  async function pick(env) {
    const win = env || currentWindow();
    if (!win) return { error: 'Kein Browser-Fenster.' };

    if (supportsDirectoryPicker(win)) {
      // Der Picker muss aus der Nutzer-Geste heraus geöffnet werden – also
      // vor jedem `await` (IndexedDB).
      let handle = null;
      try {
        handle = await win.showDirectoryPicker({ id: 'cleanmusic-lyrics-images', mode: 'read' });
      } catch (error) {
        const name = String((error && error.name) || '');
        if (name === 'AbortError' || name === 'NotAllowedError') return { canceled: true };
        if (!['SecurityError', 'NotSupportedError', 'TypeError'].includes(name)) {
          return { error: String((error && error.message) || error || 'Ordner nicht lesbar.') };
        }
        // Kein sicherer Kontext o. Ä.: der Ausweichweg funktioniert trotzdem.
      }
      await ensureLoaded(win);
      if (state.folders.length >= MAX_FOLDERS) return limitError(win);
      if (handle) return addHandle(handle, win);
      return pickWithInput(win);
    }

    // Ohne File System Access sofort den Datei-Dialog öffnen; erst danach
    // die gespeicherten Ordner laden.
    if (state.loaded && state.folders.length >= MAX_FOLDERS) return limitError(win);
    const result = await pickWithInput(win);
    await ensureLoaded(win);
    return Object.assign({}, result, info());
  }

  async function add(folder, env) {
    const win = env || currentWindow();
    await ensureLoaded(win);
    if (folder && typeof folder === 'object' && typeof folder.values === 'function') {
      if (state.folders.length >= MAX_FOLDERS) return limitError(win);
      return addHandle(folder, win);
    }
    return {
      error: say(
        win,
        'lyrics.photosDropFailed',
        {},
        'Im Browser lässt sich ein Ordner nur über „Ordner wählen“ hinzufügen.'
      ),
    };
  }

  async function remove(key, env) {
    const win = env || currentWindow();
    await ensureLoaded(win);
    const wanted = String(key || '');
    const index = state.folders.findIndex(
      (folder) => folder.key === wanted || folder.name === wanted || folder.folder === wanted
    );
    if (index >= 0) {
      releaseFolder(state.folders[index]);
      state.folders.splice(index, 1);
      await persist(win);
    }
    return info();
  }

  async function refresh(env) {
    const win = env || currentWindow();
    await ensureLoaded(win);
    for (const folder of state.folders) {
      // Der Ausweichweg kennt keinen Ordner-Handle; die Auswahl dieser
      // Sitzung bleibt beim Aktualisieren einfach stehen.
      if (!folder.handle) {
        if (!folder.images.length) buildImages(folder, win);
        continue;
      }
      // „Aktualisieren“ ist eine Nutzer-Geste: hier darf der Browser den
      // Ordnerzugriff nach einem Neustart erneut bestätigen.
      await requestPermission(folder.handle);
      folder.scanned = false;
      folder.files = [];
      folder.expected = 0;
      await hydrateFolder(folder, win);
    }
    await persist(win);
    return info();
  }

  async function get(env) {
    const win = env || currentWindow();
    await ensureLoaded(win);
    if (!state.folders.length) return emptyInfo();
    for (const folder of state.folders) {
      await hydrateFolder(folder, win);
    }
    return info();
  }

  async function clear(env) {
    const win = env || currentWindow();
    await ensureLoaded(win);
    for (const folder of state.folders) releaseFolder(folder);
    state.folders = [];
    try {
      await idbSet(win, STORE_KEY, []);
    } catch {
      /* egal */
    }
    return emptyInfo();
  }

  function capabilities(env) {
    const win = env || currentWindow();
    return {
      lyricsPhotos: supportsDirectoryPicker(win) || supportsDirectoryInput(win && win.document),
      persistent: supportsDirectoryPicker(win),
    };
  }

  const api = {
    pick,
    add,
    remove,
    refresh,
    get,
    clear,
    capabilities,
    // Kleine, reine Helfer für Tests und die Konsole.
    _test: {
      isImageName,
      normalizeFiles,
      naturalCompare,
      supportsDirectoryPicker,
      supportsDirectoryInput,
      folderNameFromFiles,
      MAX_FOLDERS,
      MAX_COUNT,
      MAX_BYTES,
    },
  };

  if (root) root.CMLyricsPhotos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : null);
