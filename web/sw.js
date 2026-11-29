'use strict';

/**
 * CleanMusic Web – Service Worker.
 *
 * Wird beim Bauen erzeugt (`web/scripts/build.js`): Version und Dateiliste
 * werden eingesetzt. Aufgabe: die Oberfläche liegt offline bereit, damit die
 * installierte App auch ohne Netz startet und ohne deinen PC läuft. Die
 * Katalog-/Radio-/Songtext-Anfragen gehen immer ins Netz (kein Ersatz-Cache),
 * damit niemand veraltete Vorschau-URLs hört.
 */

const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const CACHE = `cleanmusic-web-${VERSION}`;
const SHELL = './';

// Code und Hülle immer erst aus dem Netz (neue Version), dann aus dem Cache.
const FRESH = /\.(?:js|css|html|json|webmanifest)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((asset) => new Request(asset, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function store(request, response) {
  if (!response || !response.ok || response.type !== 'basic') return;
  const copy = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // APIs nie abfangen

  // Navigation und Code: Netz zuerst, damit ein Deploy sofort greift.
  if (request.mode === 'navigate' || FRESH.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          store(request, response);
          if (request.mode === 'navigate') store(new Request(SHELL), response);
          return response;
        })
        .catch(() =>
          caches.match(request).then((hit) => hit || caches.match(SHELL) || caches.match('./index.html'))
        )
    );
    return;
  }

  // Bilder, Schriften, Medien: Cache zuerst, im Hintergrund auffrischen.
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) {
        fetch(request).then((response) => store(request, response)).catch(() => {});
        return hit;
      }
      return fetch(request)
        .then((response) => {
          store(request, response);
          return response;
        })
        .catch(() => caches.match(SHELL));
    })
  );
});
