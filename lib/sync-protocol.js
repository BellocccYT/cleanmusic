'use strict';

/**
 * Geräte koppeln & Abgleich (docs/PLAN-SYNC.md) – die eine Stelle, an der App
 * und Cloudflare Worker Endpunkte, Grenzen und Formate teilen.
 *
 * Geräte werden per QR-Code bzw. 25-stelligem Code gekoppelt – kein Name, kein
 * Passwort. Ende-zu-Ende: Der Server bekommt nur aus den Codes abgeleitete
 * Prüfwerte (linkAuth, recoveryAuth) und verschlüsselte Datensätze; Codes und
 * Inhalte verlassen das Gerät nie im Klartext. Rein – keine Netzwerk- oder
 * Krypto-Aufrufe. CommonJS-Modul und Browser-Skript (window.CMSyncProtocol).
 * Test: test/sync-protocol.test.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.CMSyncProtocol = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const VERSION = 1;
  const PREFIX = '/v1/sync/';
  const DAY = 24 * 60 * 60 * 1000;

  // [Methode, Pfad, Zugang] – 'public' ohne Sitzung, 'session' mit Bearer-Token.
  const ENDPOINTS = [
    ['POST', '/v1/sync/create', 'public'],
    ['POST', '/v1/sync/link/redeem', 'public'],
    ['POST', '/v1/sync/recover', 'public'],
    ['POST', '/v1/sync/link', 'session'],
    ['POST', '/v1/sync/link/cancel', 'session'],
    ['POST', '/v1/sync/recovery', 'session'],
    ['POST', '/v1/sync/totp/start', 'session'],
    ['POST', '/v1/sync/totp/confirm', 'session'],
    ['POST', '/v1/sync/totp/off', 'session'],
    ['POST', '/v1/sync/logout', 'session'],
    ['GET', '/v1/sync/sessions', 'session'],
    ['POST', '/v1/sync/session/revoke', 'session'],
    ['POST', '/v1/sync/delete', 'session'],
    ['GET', '/v1/sync/pull', 'session'],
    ['POST', '/v1/sync/push', 'session'],
  ];

  const LIMITS = Object.freeze({
    // Ein Datensatz höchstens 256 KB (als base64url gezählt), eine Gruppe 8 MB / 5000 Datensätze.
    recordChars: 349526,
    accountBytes: 8 * 1024 * 1024,
    accountRecords: 5000,
    pushRecords: 200,
    pushBodyChars: 3 * 1024 * 1024,
    bodyChars: 8192,
    pullRecords: 500,
    tombstoneTtlMs: 90 * DAY,
    sessionTtlMs: 180 * DAY,
    sessions: 10,
    futureSkewMs: 10 * 60 * 1000,
    deviceChars: 40,
    // Kopplung: 10 Minuten gültig, einmal nutzbar, höchstens 3 offen je Gruppe.
    linkTtlMs: 10 * 60 * 1000,
    linksOpen: 3,
  });

  // Kopplungs-Links: K1-<Code>; die Seite liest den Code nur aus dem #-Fragment.
  const LINK_PREFIX = 'K1-';
  const LINK_PAGE = 'https://bellocccyt.github.io/cleanmusic/k/';
  const CODE_LENGTH = 25;

  // Nur diese Web-Herkünfte dürfen den Abgleich aus dem Browser nutzen (Web-App).
  // Desktop (Hauptprozess) und Android (CapacitorHttp) brauchen kein CORS.
  const ALLOWED_ORIGINS = ['https://bellocccyt.github.io', 'http://localhost:4780', 'http://127.0.0.1:4780'];

  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const B64URL = /^[A-Za-z0-9_-]+$/;

  function endpoint(method, path) {
    const found = ENDPOINTS.find(([m, p]) => m === method && p === path);
    return found ? { method: found[0], path: found[1], auth: found[2] } : null;
  }

  function isSyncPath(path) {
    return typeof path === 'string' && path.startsWith(PREFIX);
  }

  function b64Chars(bytes) {
    return Math.ceil((bytes * 4) / 3);
  }

  function validB64(text, minBytes, maxBytes) {
    const value = String(text == null ? '' : text);
    return B64URL.test(value) && value.length >= b64Chars(minBytes) && value.length <= b64Chars(maxBytes);
  }

  /** 32 Byte base64url (linkAuth, recoveryAuth, Sitzungstoken, Datensatz-Schlüssel). */
  function validKey(text) {
    return typeof text === 'string' && text.length === 43 && B64URL.test(text);
  }

  /** AES-GCM-verpackter 32-Byte-Schlüssel: 12 IV + 32 + 16 Tag = 60 Byte, etwas Spielraum. */
  function validWrapped(text) {
    return validB64(text, 44, 120);
  }

  function cleanDevice(text) {
    const value = String(text == null ? '' : text)
      .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const chars = Array.from(value).slice(0, LIMITS.deviceChars).join('').trim();
    return chars || 'Gerät';
  }

  function validDeviceId(text) {
    return typeof text === 'string' && /^[A-Za-z0-9_-]{4,24}$/.test(text);
  }

  /**
   * Prüft einen Datensatz für /push. Der Server sieht nur den Schlüssel-Hash,
   * den Zeitstempel, die Geräte-ID, ob gelöscht und den verschlüsselten Inhalt.
   */
  function cleanRecord(input, now, limits) {
    const max = (limits && limits.recordChars) || LIMITS.recordChars;
    if (!input || typeof input !== 'object') return { error: 'form' };
    const k = input.k;
    if (!validKey(k)) return { error: 'schluessel' };
    const at = Number(input.at);
    if (!Number.isSafeInteger(at) || at <= 0) return { error: 'zeit', k };
    if (at > Number(now) + LIMITS.futureSkewMs) return { error: 'zukunft', k };
    if (!validDeviceId(input.dev)) return { error: 'geraet', k };
    if (typeof input.del !== 'boolean') return { error: 'form', k };
    const blob = input.blob;
    // Mindestens IV (12) + Tag (16) Byte.
    if (typeof blob !== 'string' || !B64URL.test(blob) || blob.length < 38) return { error: 'inhalt', k };
    if (blob.length > max) return { error: 'zu-gross', k };
    return { k, at, dev: input.dev, del: input.del, blob, size: blob.length };
  }

  /** Letzter Schreiber gewinnt; bei gleicher Zeit entscheidet die Geräte-ID. */
  function isNewer(a, b) {
    if (!b) return true;
    if (a.at !== b.at) return a.at > b.at;
    return String(a.dev) > String(b.dev);
  }

  function codeChars(bytes, count) {
    let bits = 0;
    let value = 0;
    let out = '';
    for (let index = 0; index < bytes.length && out.length < count; index += 1) {
      value = (value << 8) | bytes[index];
      bits += 8;
      while (bits >= 5 && out.length < count) {
        out += B32[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
      value &= (1 << bits) - 1;
    }
    return out;
  }

  /**
   * Kopplungs- bzw. Notfall-Code: 25 Zeichen Crockford-Base32 (125 Bit) aus
   * 16 Zufallsbytes. Kanonisch ohne Bindestriche, in Großbuchstaben.
   */
  function codeFrom(bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (data.length < 16) return '';
    return codeChars(data, CODE_LENGTH);
  }

  /** Nimmt Tippfehler wie O/0, I/L/1 und Leerzeichen/Bindestriche hin. */
  function parseCode(text) {
    const value = String(text == null ? '' : text)
      .toUpperCase()
      .replace(/[\s-]+/g, '')
      .replace(/O/g, '0')
      .replace(/[IL]/g, '1')
      .replace(/U/g, 'V');
    if (value.length !== CODE_LENGTH) return '';
    for (const char of value) if (!B32.includes(char)) return '';
    return value;
  }

  /** Anzeige in Fünfergruppen: XXXXX-XXXXX-XXXXX-XXXXX-XXXXX. */
  function formatCode(code) {
    const value = parseCode(code);
    return value ? value.match(/.{5}/g).join('-') : '';
  }

  /**
   * Holt einen Kopplungs-Code aus beliebigem Text: Link der Seite, Deep Link,
   * `K1-…` mitten im Chat-Text oder ein abgetippter Code (mit/ohne Bindestriche).
   */
  function linkFromText(text) {
    const value = String(text == null ? '' : text);
    const found = value.match(/(?:^|[^0-9A-Za-z])K1-([0-9A-Za-z]{25})(?![0-9A-Za-z])/i);
    if (found) return parseCode(found[1]);
    return parseCode(value.trim());
  }

  function linkUrl(code) {
    const value = parseCode(code);
    return value ? `${LINK_PAGE}#${LINK_PREFIX}${value}` : '';
  }

  function deepLink(code) {
    const value = parseCode(code);
    return value ? `cleanmusic://sync?c=${LINK_PREFIX}${value}` : '';
  }

  function corsOrigin(origin) {
    return ALLOWED_ORIGINS.includes(String(origin || '')) ? String(origin) : '';
  }

  return {
    VERSION,
    PREFIX,
    ENDPOINTS,
    LIMITS,
    LINK_PREFIX,
    LINK_PAGE,
    CODE_LENGTH,
    ALLOWED_ORIGINS,
    endpoint,
    isSyncPath,
    validB64,
    validKey,
    validWrapped,
    cleanDevice,
    validDeviceId,
    cleanRecord,
    isNewer,
    codeFrom,
    parseCode,
    formatCode,
    linkFromText,
    linkUrl,
    deepLink,
    corsOrigin,
  };
});
