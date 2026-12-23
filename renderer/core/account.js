'use strict';

/**
 * CleanMusic account (2.19, docs/PLAN-SYNC.md "Konto") – window.CMAccount.
 *
 * An account is a number, like Mullvad's: no name, no e-mail, no password.
 * 20 digits, the last one a check digit, so a typo is noticed before anything
 * is sent. The number never leaves the device – core/sync.js derives the keys
 * from it, the server only knows a hash.
 *
 * Also here: which device is this (for the device list), what another device
 * left behind (listening time, kept small) and what a login brought back.
 *
 * Pure, loaded before app.js, tested in test/account.test.js.
 */
(function () {
  const LENGTH = 20;

  function digitsOf(text) {
    return String(text == null ? '' : text).replace(/[\s.\-–—_·]+/g, '');
  }

  // Luhn: catches every single wrong digit and nearly every swapped pair.
  function checkDigit(digits) {
    let sum = 0;
    for (let index = 0; index < digits.length; index += 1) {
      let value = Number(digits[digits.length - 1 - index]);
      if (index % 2 === 0) {
        value *= 2;
        if (value > 9) value -= 9;
      }
      sum += value;
    }
    return String((10 - (sum % 10)) % 10);
  }

  /** New number; `random(count)` returns that many random bytes. */
  function newNumber(random) {
    let digits = '';
    while (digits.length < LENGTH - 1) {
      for (const byte of random(32)) {
        // 250–255 would make 0–5 a little more likely.
        if (byte < 250 && digits.length < LENGTH - 1) digits += String(byte % 10);
      }
    }
    return digits + checkDigit(digits);
  }

  function parseNumber(text) {
    const digits = digitsOf(text);
    if (!/^\d+$/.test(digits) || digits.length !== LENGTH) return '';
    return checkDigit(digits.slice(0, -1)) === digits.slice(-1) ? digits : '';
  }

  /** 1234 5678 9012 3456 7890 */
  function formatNumber(text) {
    const number = parseNumber(text);
    return number ? number.match(/.{4}/g).join(' ') : '';
  }

  /** Only the last block, for screens that others may see (streams!). */
  function maskNumber(text) {
    const number = parseNumber(text);
    return number ? `•••• •••• •••• •••• ${number.slice(-4)}` : '';
  }

  /**
   * What somebody typed into "Anmelden":
   * { kind: 'number', code } | { kind: 'link' | 'old', code } | { kind: 'typo' | 'short' | 'unknown' }
   * `sync` is core/sync.js (it knows the 25-character codes).
   */
  function readLogin(text, sync) {
    const value = String(text == null ? '' : text).trim();
    const digits = digitsOf(value);
    if (/^\d+$/.test(digits)) {
      if (parseNumber(digits)) return { kind: 'number', code: digits };
      if (digits.length < LENGTH) return { kind: 'short' };
      if (digits.length === LENGTH) return { kind: 'typo' };
    }
    if (sync) {
      const link = /k1-/i.test(value) ? sync.linkFromText(value) : '';
      if (link) return { kind: 'link', code: link };
      const old = sync.parseCode(value);
      if (old) return { kind: 'old', code: old };
    }
    return { kind: 'unknown' };
  }

  function deviceName(info) {
    const platform = String((info && info.platform) || '');
    if (platform === 'win32') return 'Windows-PC';
    if (platform === 'linux') return 'Linux-PC';
    if (platform === 'darwin') return 'Mac';
    if (platform === 'web') return 'Web-App';
    return /android/i.test(platform) ? 'Android' : 'CleanMusic';
  }

  // Before 2.19 the random device id was sent as the name.
  function deviceLabel(name, fallback) {
    const value = String(name || '').trim();
    return !value || /^[A-Za-z0-9_-]{20,24}$/.test(value) ? fallback : value;
  }

  /** Address behind the QR code of the second factor (every authenticator app reads it). */
  function totpUrl(secret, label) {
    const name = label ? `CleanMusic:${label}` : 'CleanMusic';
    return `otpauth://totp/${encodeURIComponent(name)}?secret=${encodeURIComponent(secret)}&issuer=CleanMusic`;
  }

  /* --- records of the devices ------------------------------------------ */

  const MONTH_ID = /^([A-Za-z0-9_-]{4,24}):(\d{4}-\d{2})$/;

  /**
   * Listening time as records: one per month, so an old month is sent once
   * and never again. "stats" keeps the weeks and, from older versions, all
   * months in one record.
   */
  function statsRecords(stats, device) {
    const months = (stats && stats.months) || {};
    const rows = Object.keys(months)
      .filter((key) => MONTH_ID.test(`${device}:${key}`))
      .map((key) => ({ type: 'month', id: `${device}:${key}`, data: months[key] }));
    rows.push({ type: 'stats', id: device, data: { months: {}, weeks: (stats && stats.weeks) || {} } });
    return rows;
  }

  /** Pulled "stats"/"month" records → { deviceId: { months, weeks } }. */
  function readStats(records) {
    const devices = {};
    const device = (id) => devices[id] || (devices[id] = { months: {}, weeks: {} });
    (Array.isArray(records) ? records : []).forEach((item) => {
      if (!item || item.deleted || !item.data || typeof item.data !== 'object') return;
      if (item.type === 'stats') {
        const target = device(item.id);
        Object.entries(item.data.months || {}).forEach(([key, bucket]) => {
          if (!target.months[key]) target.months[key] = bucket;
        });
        target.weeks = item.data.weeks || {};
      }
      if (item.type === 'month') {
        const match = MONTH_ID.exec(item.id);
        if (match) device(match[1]).months[match[2]] = item.data;
      }
    });
    return devices;
  }

  /** Keeps what other devices sent, small (stats = core/stats.js). */
  function joinPeers(peers, records, ownDevice, stats) {
    const out = Object.assign({}, peers && typeof peers === 'object' && !Array.isArray(peers) ? peers : {});
    delete out[ownDevice];
    let changed = Boolean(peers && peers[ownDevice]);
    Object.entries(readStats(records)).forEach(([id, found]) => {
      if (id === ownDevice) return;
      const months = Object.assign({}, out[id] && out[id].months);
      Object.entries(found.months).forEach(([key, bucket]) => {
        const next = stats.slimMonth(bucket);
        // A month in one piece (new) and in the big old record may both exist.
        if (months[key] && months[key].secs > next.secs) return;
        months[key] = next;
      });
      if (!Object.keys(months).length) return;
      out[id] = { months };
      changed = true;
    });
    return { peers: out, changed };
  }

  /** Own keys that belong to this device only (nobody else ever writes them). */
  function isOwnRecord(type, id, device) {
    if (!device) return false;
    if (type === 'stats' || type === 'history') return id === device;
    return type === 'month' && String(id).startsWith(`${device}:`);
  }

  const api = {
    LENGTH,
    newNumber,
    parseNumber,
    formatNumber,
    maskNumber,
    readLogin,
    deviceName,
    deviceLabel,
    totpUrl,
    statsRecords,
    readStats,
    joinPeers,
    isOwnRecord,
  };

  if (typeof window !== 'undefined') window.CMAccount = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
