'use strict';

/**
 * Party mode – pure rules (window.CMParty, 2.12).
 *
 * Guests in the same Wi-Fi wish songs through a small web page – no app, no
 * account. This module holds the limits (30 guests, 3 waiting wishes per
 * guest, one wish every 30 seconds, no duplicates), the status machine and
 * the cleanup. The HTTP server and the renderer live in main.js/app.js.
 *
 * Loaded before app.js (also required by main.js), tested in
 * test/party.test.js.
 */
(function () {
  const LIMITS = Object.freeze({
    guests: 30,
    waitingPerGuest: 3,
    gapMs: 30 * 1000, // one wish per 30 seconds per guest
    wishes: 200,
    keepMs: 60 * 60 * 1000, // resolved wishes stay one hour
    nameMax: 24,
  });

  const STATUSES = Object.freeze(['waiting', 'accepted', 'declined']);

  function text(value, max = 200) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function stamp(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
  }

  // Same title + artist = the same wish, regardless of the catalogue id.
  function trackKey(title, artist) {
    return `${text(title, 200).toLowerCase()}|${text(artist, 200).toLowerCase()}`;
  }

  function normalize(input) {
    const source = input && typeof input === 'object' ? input : {};
    const guests = (Array.isArray(source.guests) ? source.guests : [])
      .map((guest) => ({
        key: text(guest && guest.key, 80),
        name: text(guest && guest.name, 40),
        at: stamp(guest && guest.at),
      }))
      .filter((guest) => guest.key && guest.name)
      .slice(0, LIMITS.guests);
    const wishes = (Array.isArray(source.wishes) ? source.wishes : [])
      .map((wish) => {
        if (!wish || typeof wish !== 'object') return null;
        const title = text(wish.title, 200);
        const guestKey = text(wish.guestKey, 80);
        if (!title || !guestKey) return null;
        return {
          id: text(wish.id, 60),
          guestKey,
          name: text(wish.name, 40),
          title,
          artist: text(wish.artist, 200),
          ref: text(wish.ref, 120),
          at: stamp(wish.at),
          status: STATUSES.includes(wish.status) ? wish.status : 'waiting',
          reason: text(wish.reason, 40),
        };
      })
      .filter(Boolean)
      .slice(-LIMITS.wishes);
    return { open: Boolean(source.open), guests, wishes };
  }

  function openCount(party, guestKey) {
    const key = text(guestKey, 80);
    return normalize(party).wishes.filter((wish) => wish.guestKey === key && wish.status === 'waiting').length;
  }

  function lastWishAt(party, guestKey) {
    const key = text(guestKey, 80);
    return normalize(party).wishes
      .filter((wish) => wish.guestKey === key)
      .reduce((latest, wish) => Math.max(latest, wish.at), 0);
  }

  // May this guest wish this track right now?
  function canWish(party, wish, now) {
    const clean = normalize(party);
    const at = Number(now) || Date.now();
    if (!clean.open) return { ok: false, reason: 'closed' };
    const input = wish && typeof wish === 'object' ? wish : {};
    const guestKey = text(input.guestKey, 80);
    if (!guestKey || !clean.guests.some((guest) => guest.key === guestKey)) {
      return { ok: false, reason: 'guest' };
    }
    const title = text(input.title, 200);
    if (!title) return { ok: false, reason: 'track' };
    if (openCount(clean, guestKey) >= LIMITS.waitingPerGuest) return { ok: false, reason: 'limit' };
    if (at - lastWishAt(clean, guestKey) < LIMITS.gapMs) return { ok: false, reason: 'rate' };
    const key = trackKey(title, input.artist);
    const duplicate = clean.wishes.some(
      (wishRow) => ['waiting', 'accepted'].includes(wishRow.status) && trackKey(wishRow.title, wishRow.artist) === key
    );
    if (duplicate) return { ok: false, reason: 'duplicate' };
    return { ok: true, key };
  }

  // Add a waiting wish. The caller supplies the id (main.js counts them).
  function addWish(party, wish, now) {
    const at = Number(now) || Date.now();
    const check = canWish(party, wish, at);
    const clean = normalize(party);
    if (!check.ok) return { ok: false, reason: check.reason, party: clean };
    const input = wish && typeof wish === 'object' ? wish : {};
    const entry = {
      id: text(input.id, 60) || `w${at}`,
      guestKey: text(input.guestKey, 80),
      name: text(input.name, 40),
      title: text(input.title, 200),
      artist: text(input.artist, 200),
      ref: text(input.ref, 120),
      at,
      status: 'waiting',
      reason: '',
    };
    clean.wishes.push(entry);
    prune(clean, at);
    return { ok: true, party: clean, wish: entry };
  }

  // Host decision. `status` is 'accepted' or 'declined'; an optional reason
  // explains a decline (not-safe, duplicate, not-found …).
  function resolve(party, id, status, reason = '') {
    const clean = normalize(party);
    const wanted = text(id, 60);
    const wish = clean.wishes.find((row) => row.id === wanted);
    if (!wish) return { ok: false, reason: 'not-found', party: clean };
    if (!['accepted', 'declined'].includes(status)) return { ok: false, reason: 'status', party: clean };
    wish.status = status;
    wish.reason = status === 'declined' ? text(reason, 40) : '';
    return { ok: true, party: clean, wish };
  }

  function prune(party, now) {
    const at = Number(now) || Date.now();
    const clean = normalize(party);
    clean.wishes = clean.wishes
      .filter((wish) => wish.status === 'waiting' || at - wish.at < LIMITS.keepMs)
      .slice(-LIMITS.wishes);
    return clean;
  }

  function join(party, guest, now) {
    const at = Number(now) || Date.now();
    const clean = normalize(party);
    const key = text(guest && guest.key, 80);
    const name = text(guest && guest.name, LIMITS.nameMax);
    if (!key || !name) return { ok: false, reason: 'guest', party: clean };
    const known = clean.guests.find((row) => row.key === key);
    if (known) {
      known.name = name;
      known.at = at;
      return { ok: true, party: clean, guest: known };
    }
    if (clean.guests.length >= LIMITS.guests) return { ok: false, reason: 'full', party: clean };
    const row = { key, name, at };
    clean.guests.push(row);
    return { ok: true, party: clean, guest: row };
  }

  // The guest's own wishes, newest first (status + everything the page shows).
  function ownWishes(party, guestKey) {
    const key = text(guestKey, 80);
    return normalize(party)
      .wishes.filter((wish) => wish.guestKey === key)
      .slice()
      .reverse();
  }

  // Waiting wishes for the host panel, oldest first.
  function openWishes(party) {
    return normalize(party).wishes.filter((wish) => wish.status === 'waiting');
  }

  const api = {
    LIMITS,
    STATUSES,
    trackKey,
    normalize,
    openCount,
    lastWishAt,
    canWish,
    addWish,
    resolve,
    prune,
    join,
    ownWishes,
    openWishes,
  };

  if (typeof window !== 'undefined') window.CMParty = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
