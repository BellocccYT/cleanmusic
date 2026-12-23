'use strict';

/**
 * Zwei-Faktor-Codes (RFC 6238, SHA-1, 6 Ziffern, 30 s) für das CleanMusic-Konto.
 *
 * Genutzt vom Cloudflare Worker (server/social/src/totp.js) und vom Fake-Server
 * im Smoke. Nur WebCrypto, keine Abhängigkeiten, kein Zustand – Bremsen,
 * Wiederholungsschutz und Speichern macht der Aufrufer. Test: test/totp.test.js
 * (Vektoren aus RFC 6238).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.CMTotp = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const STEP_MS = 30 * 1000;
  const DIGITS = 6;
  const SECRET_BYTES = 20;
  const WINDOW = 1; // ein Schritt davor und danach (Uhren gehen selten genau)
  const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // RFC 4648, wie Authenticator-Apps es lesen
  // Ersatz-Codes: 10 Zeichen Crockford-Base32 (50 Bit), je einmal nutzbar.
  const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const BACKUP_CHARS = 10;

  function base32(bytes) {
    let bits = 0;
    let value = 0;
    let out = '';
    for (const byte of bytes) {
      value = (value << 8) | byte;
      bits += 8;
      while (bits >= 5) {
        out += BASE32[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
      value &= (1 << bits) - 1;
    }
    if (bits) out += BASE32[(value << (5 - bits)) & 31];
    return out;
  }

  function fromBase32(text) {
    const out = [];
    let bits = 0;
    let value = 0;
    for (const char of String(text || '').toUpperCase().replace(/[\s=-]+/g, '')) {
      const index = BASE32.indexOf(char);
      if (index < 0) return null;
      value = (value << 5) | index;
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        out.push((value >>> bits) & 255);
        value &= (1 << bits) - 1;
      }
    }
    return new Uint8Array(out);
  }

  function step(now) {
    return Math.floor(Number(now) / STEP_MS);
  }

  /** Der sechsstellige Code für einen Zeitschritt. */
  async function codeAt(secret, counter) {
    const key = typeof secret === 'string' ? fromBase32(secret) : secret;
    if (!key || !key.length) return '';
    const message = new Uint8Array(8);
    let rest = counter;
    for (let index = 7; index >= 0; index -= 1) {
      message[index] = rest % 256;
      rest = Math.floor(rest / 256);
    }
    const hmac = await globalThis.crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const mac = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', hmac, message));
    const offset = mac[19] & 15;
    const value = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
    return String(value % 10 ** DIGITS).padStart(DIGITS, '0');
  }

  /** Die gerade gültigen Codes mit ihrem Zeitschritt – der Aufrufer vergleicht synchron. */
  async function validCodes(secret, now) {
    const current = step(now);
    const rows = [];
    for (let shift = -WINDOW; shift <= WINDOW; shift += 1) {
      rows.push({ step: current + shift, code: await codeAt(secret, current + shift) });
    }
    return rows;
  }

  function sameText(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
    return diff === 0;
  }

  /** Zeitschritt des passenden Codes, 0 wenn keiner passt oder er schon benutzt wurde. */
  function match(rows, code, lastStep) {
    let found = 0;
    rows.forEach((row) => {
      if (row.code && sameText(row.code, code) && row.step > (Number(lastStep) || 0)) found = row.step;
    });
    return found;
  }

  /** Eingabe → { kind: 'app', code } (6 Ziffern) | { kind: 'backup', code } (Ersatz-Code) | null. */
  function clean(text) {
    const value = String(text == null ? '' : text).toUpperCase().replace(/[\s.-]+/g, '');
    if (/^\d{6}$/.test(value)) return { kind: 'app', code: value };
    const backup = value.replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
    if (backup.length === BACKUP_CHARS && [...backup].every((char) => CROCKFORD.includes(char))) return { kind: 'backup', code: backup };
    return null;
  }

  /** Ersatz-Code aus Zufallsbytes (kanonisch ohne Bindestrich). */
  function backupFrom(bytes) {
    let out = '';
    for (let index = 0; index < BACKUP_CHARS; index += 1) out += CROCKFORD[bytes[index] & 31];
    return out;
  }

  function formatBackup(code) {
    const found = clean(code);
    return found && found.kind === 'backup' ? `${found.code.slice(0, 5)}-${found.code.slice(5)}` : '';
  }

  return {
    STEP_MS,
    DIGITS,
    SECRET_BYTES,
    BACKUP_CHARS,
    base32,
    fromBase32,
    step,
    codeAt,
    validCodes,
    match,
    clean,
    backupFrom,
    formatBackup,
  };
});
