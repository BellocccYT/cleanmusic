'use strict';

/**
 * Web-Brücke für eigene Songtext-Bilder (F1/F3/F4).
 *
 * Der Ordner-Handle selbst braucht einen echten Browser. Getestet werden
 * hier die reinen Regeln, der `<input webkitdirectory>`-Ausweichweg und der
 * Vertrag zur Oberfläche (Methoden, CSP, Build-Reihenfolge).
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const photos = require('../web/lyrics-photos.js');
const T = photos._test;

function fakeFile(name, size, relative) {
  return { name, size, type: 'image/jpeg', webkitRelativePath: relative || name };
}

function makeInput(files) {
  const listeners = new Map();
  return {
    style: {},
    files,
    webkitdirectory: true,
    removals: 0,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
    remove() {
      this.removals += 1;
    },
    click() {
      setTimeout(() => {
        for (const listener of listeners.get('change') || []) listener({ target: this });
      }, 0);
    },
    cancel() {
      for (const listener of listeners.get('cancel') || []) listener({ target: this });
    },
  };
}

function fakeIndexedDb() {
  const data = {};
  const db = {
    objectStoreNames: { contains: () => true },
    transaction() {
      const tx = {};
      tx.objectStore = () => ({
        get(key) {
          const request = {};
          setTimeout(() => {
            request.result = data[key];
            if (request.onsuccess) request.onsuccess();
          }, 0);
          return request;
        },
        put(value, key) {
          data[key] = value;
          setTimeout(() => {
            if (tx.oncomplete) tx.oncomplete();
          }, 0);
          return {};
        },
      });
      return tx;
    },
  };
  return {
    data,
    open() {
      const request = {};
      setTimeout(() => {
        request.result = db;
        if (request.onsuccess) request.onsuccess();
      }, 0);
      return request;
    },
  };
}

function fakeDirectoryHandle(name, entries) {
  return {
    name,
    async *values() {
      for (const entry of entries) yield entry;
    },
    async queryPermission() {
      return 'granted';
    },
    async requestPermission() {
      return 'granted';
    },
    async isSameEntry(other) {
      return other === this;
    },
  };
}

function fakeDirectoryWindow(handle) {
  const created = [];
  const revoked = [];
  return {
    CMI18n: null,
    indexedDB: fakeIndexedDb(),
    showDirectoryPicker: async () => handle,
    URL: {
      createObjectURL(file) {
        const url = `blob:${file.name}`;
        created.push(url);
        return url;
      },
      revokeObjectURL(url) {
        revoked.push(url);
      },
    },
    document: { createElement: () => ({}), body: { append() {} } },
    created,
    revoked,
  };
}

function fakeWindow(files) {
  const input = makeInput(files);
  const revoked = [];
  const created = [];
  const win = {
    CMI18n: null,
    indexedDB: null,
    URL: {
      createObjectURL(file) {
        const url = `blob:${file.name}`;
        created.push(url);
        return url;
      },
      revokeObjectURL(url) {
        revoked.push(url);
      },
    },
    document: {
      createElement() {
        return input;
      },
      body: { append() {} },
    },
  };
  win.created = created;
  win.revoked = revoked;
  win.input = input;
  return win;
}

async function main() {
  // Reine Helfer: Endungen, Größe, natürliche Sortierung.
  assert.equal(T.isImageName('Foto.JPG'), true);
  assert.equal(T.isImageName('cover.webp'), true);
  assert.equal(T.isImageName('notizen.txt'), false);
  assert.equal(T.isImageName('.hidden.png'), false);

  const files = [
    fakeFile('b.jpg', 10, 'Bilder/b.jpg'),
    fakeFile('a.png', 10, 'Bilder/a.png'),
    fakeFile('note.txt', 4, 'Bilder/note.txt'),
    fakeFile('riesig.jpg', T.MAX_BYTES + 1, 'Bilder/riesig.jpg'),
    fakeFile('2.jpg', 10, 'Bilder/2.jpg'),
    fakeFile('10.jpg', 10, 'Bilder/10.jpg'),
  ];
  const normalized = T.normalizeFiles(files);
  assert.deepEqual(
    normalized.map((entry) => entry.name),
    ['2.jpg', '10.jpg', 'a.png', 'b.jpg'],
    'nur Bilder, natürlich sortiert, zu große Dateien raus'
  );

  // Fähigkeiten: File System Access, Ausweichweg, gar nichts.
  const withPicker = { showDirectoryPicker() {}, document: { createElement: () => ({}) } };
  assert.equal(T.supportsDirectoryPicker(withPicker), true);
  assert.equal(photos.capabilities(withPicker).lyricsPhotos, true);
  assert.equal(photos.capabilities(withPicker).persistent, true);

  const onlyInput = { document: { createElement: () => ({ webkitdirectory: true }) } };
  assert.equal(T.supportsDirectoryInput(onlyInput.document), true);
  assert.equal(photos.capabilities(onlyInput).lyricsPhotos, true);
  assert.equal(photos.capabilities(onlyInput).persistent, false);

  const nothing = { document: { createElement: () => ({}) } };
  assert.equal(photos.capabilities(nothing).lyricsPhotos, false);

  // File System Access: Ordner-Handle, Unterordner, Duplikat und Objekt-URLs.
  const photoHandle = fakeDirectoryHandle('Fotos', [
    {
      kind: 'file',
      name: 'eins.jpg',
      getFile: async () => fakeFile('eins.jpg', 10, 'eins.jpg'),
    },
    {
      kind: 'directory',
      name: 'Urlaub',
      async *values() {
        yield {
          kind: 'file',
          name: 'zwei.png',
          getFile: async () => fakeFile('zwei.png', 10, 'Urlaub/zwei.png'),
        };
      },
    },
    {
      kind: 'file',
      name: 'note.txt',
      getFile: async () => fakeFile('note.txt', 4, 'note.txt'),
    },
  ]);
  const dirWin = fakeDirectoryWindow(photoHandle);
  const pickedDir = await photos.pick(dirWin);
  assert.equal(pickedDir.images.length, 2, 'Ordner und ein Unterordner');
  assert.deepEqual(
    pickedDir.images.map((image) => image.name),
    ['eins.jpg', 'zwei.png']
  );
  assert.equal(pickedDir.folders[0].name, 'Fotos');
  assert.equal(pickedDir.persistent, true);
  assert.ok(dirWin.indexedDB.data['lyrics-images'], 'Handle liegt in IndexedDB');

  const duplicate = await photos.pick(dirWin);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.images.length, 2);

  const dirGot = await photos.get(dirWin);
  assert.equal(dirGot.images.length, 2);
  await photos.clear(dirWin);
  assert.equal(dirWin.revoked.length, 2);
  assert.equal((await photos.get(dirWin)).folders.length, 0);

  // Ausweichweg: Ordner wählen, Bilder als Objekt-URLs, Liste und Entfernen.
  const win = fakeWindow(files);
  const picked = await photos.pick(win);
  assert.equal(picked.ok, true);
  assert.equal(picked.canceled, undefined);
  assert.equal(picked.addedCount, 4);
  assert.equal(picked.addedName, 'Bilder');
  assert.equal(picked.folders.length, 1);
  assert.equal(picked.images.length, 4);
  assert.deepEqual(
    picked.images.map((image) => image.url),
    ['blob:2.jpg', 'blob:10.jpg', 'blob:a.png', 'blob:b.jpg']
  );
  assert.equal(picked.limit, T.MAX_FOLDERS);
  assert.equal(picked.temporary, true, 'webkitdirectory ist nur für diese Sitzung');
  assert.equal(picked.folders[0].count, 4);
  assert.equal(picked.folders[0].missing, false);

  const got = await photos.get(win);
  assert.equal(got.images.length, 4);
  assert.equal(got.folders.length, 1);

  const refreshed = await photos.refresh(win);
  assert.equal(refreshed.images.length, 4);

  const removed = await photos.remove(picked.added, win);
  assert.equal(removed.folders.length, 0);
  assert.equal(win.revoked.length, 4, 'Objekt-URLs werden beim Entfernen freigegeben');

  // Abbrechen darf keinen Ordner anlegen.
  const cancelWin = fakeWindow([]);
  const canceled = await photos.pick(cancelWin);
  assert.equal(canceled.canceled, true);
  assert.equal((await photos.get(cancelWin)).folders.length, 0);

  // Vertrag zur Oberfläche und zum Build.
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'web', 'bridge.js'), 'utf8');
  for (const name of [
    'lyricsImagesPick',
    'lyricsImagesAdd',
    'lyricsImagesRemove',
    'lyricsImagesRefresh',
    'lyricsImagesGet',
    'capabilities',
    'lyricsPhotos',
  ]) {
    assert.ok(bridge.includes(name), `bridge.js kennt ${name}`);
  }
  assert.ok(bridge.includes('CMLyricsPhotos'), 'bridge.js nutzt das Bilder-Modul');

  // Verbinden-Eintrag: der Eintrag in der Seitenleiste ist immer sichtbar,
  // sonst käme ein Gerät ohne bekannten Helfer nie an den Dialog; beim Start
  // wird eine schon bekannte Adresse sofort geprüft. Die Logik liegt im
  // gemeinsamen Client (renderer/core/source-helper.js), der Einstieg in
  // web/bridge.js.
  const helperClient = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'core', 'source-helper.js'), 'utf8');
  assert.ok(helperClient.includes('row.hidden = false'), 'Helfer-Client zeigt den Verbinden-Eintrag immer');
  const startHandler = bridge.slice(bridge.indexOf("if (installedAlready()) root.dataset.standalone = '1';"));
  assert.ok(
    startHandler.slice(0, 900).includes('helperClient.probeHelper()'),
    'bridge.js prüft beim Start einen schon bekannten Helfer'
  );
  const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'core', 'source-helper.css'), 'utf8');
  const rowRule = css.slice(css.indexOf('.cm-connect-row {'), css.indexOf('.cm-connect-main {'));
  assert.ok(rowRule.includes('display: flex'), 'source-helper.css zeigt den Verbinden-Eintrag auch am Desktop');
  assert.ok(
    css.includes('.cm-connect-row[hidden]'),
    'source-helper.css kann den Eintrag trotzdem ausblenden'
  );

  const build = fs.readFileSync(path.join(__dirname, '..', 'web', 'scripts', 'build.js'), 'utf8');
  assert.ok(build.includes("'lyrics-photos.js'"), 'build.js kopiert lyrics-photos.js');
  assert.ok(
    build.indexOf('<script src="lyrics-photos.js"></script>') <
      build.indexOf('<script src="bridge.js"></script>'),
    'lyrics-photos.js wird vor bridge.js geladen'
  );
  assert.ok(
    build.includes("img-src 'self' data: blob: https:"),
    'CSP erlaubt Objekt-URLs als Bildquelle'
  );

  console.log('web-bridge.test: OK');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
