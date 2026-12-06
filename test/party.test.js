'use strict';

/**
 * Unit tests for the party rules (renderer/core/party.js).
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'party.js');
const sandbox = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const P = sandbox.window.CMParty;
assert.ok(P, 'window.CMParty fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const json = (value) => JSON.stringify(value);
const NOW = Date.parse('2026-12-06T20:00:00Z');
const guest = (key, name) => ({ key, name });
const wish = (guestKey, title, artist = 'Band') => ({ id: `w-${title}`, guestKey, name: guestKey, title, artist, ref: `deezer:${title}` });

function openParty() {
  let party = P.normalize({ open: true });
  party = P.join(party, guest('g1', 'Lena'), NOW).party;
  party = P.join(party, guest('g2', 'Max'), NOW).party;
  return party;
}

check('join: up to 30 guests, known keys just update', () => {
  let party = P.normalize({ open: true });
  for (let index = 0; index < 30; index += 1) {
    const result = P.join(party, guest(`g${index}`, `Gast ${index}`), NOW);
    assert.equal(result.ok, true);
    party = result.party;
  }
  assert.equal(party.guests.length, 30);
  const full = P.join(party, guest('g30', 'Zu viel'), NOW);
  assert.equal(full.ok, false);
  assert.equal(full.reason, 'full');
  const known = P.join(party, guest('g1', 'Neuer Name'), NOW + 1000);
  assert.equal(known.ok, true);
  assert.equal(known.party.guests.length, 30);
  assert.equal(known.guest.name, 'Neuer Name');
  assert.equal(P.join(party, guest('', 'x'), NOW).reason, 'guest');
});

check('a wish needs an open party, a joined guest and a title', () => {
  assert.equal(P.canWish(P.normalize({ open: false }), wish('g1', 'A'), NOW).reason, 'closed');
  assert.equal(P.canWish(openParty(), wish('nope', 'A'), NOW).reason, 'guest');
  assert.equal(P.canWish(openParty(), wish('g1', ''), NOW).reason, 'track');
  assert.equal(P.canWish(openParty(), wish('g1', 'A'), NOW).ok, true);
});

check('three waiting wishes per guest, one every 30 seconds', () => {
  let party = openParty();
  let at = NOW;
  ['One', 'Two', 'Three'].forEach((title) => {
    const result = P.addWish(party, wish('g1', title), at);
    assert.equal(result.ok, true, title);
    party = result.party;
    at += P.LIMITS.gapMs;
  });
  const fourth = P.addWish(party, wish('g1', 'Four'), at);
  assert.equal(fourth.ok, false);
  assert.equal(fourth.reason, 'limit');

  let other = openParty();
  const first = P.addWish(other, wish('g2', 'First'), NOW);
  assert.equal(first.ok, true);
  const tooSoon = P.addWish(first.party, wish('g2', 'Second'), NOW + 10 * 1000);
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.reason, 'rate');
  const later = P.addWish(first.party, wish('g2', 'Second'), NOW + P.LIMITS.gapMs);
  assert.equal(later.ok, true);
});

check('duplicates are rejected while waiting or accepted, not after a decline', () => {
  let party = openParty();
  party = P.addWish(party, wish('g1', 'Song', 'Band'), NOW).party;
  const same = P.addWish(party, wish('g2', 'song', ' band '), NOW + 1000);
  assert.equal(same.ok, false);
  assert.equal(same.reason, 'duplicate');
  const declined = P.resolve(same.party, 'w-Song', 'declined', 'not-safe');
  assert.equal(declined.ok, true);
  assert.equal(declined.wish.status, 'declined');
  assert.equal(declined.wish.reason, 'not-safe');
  const again = P.addWish(declined.party, wish('g2', 'Song', 'Band'), NOW + 1000);
  assert.equal(again.ok, true, 'after a decline the song may come back');
});

check('resolve: accepted/declined, unknown id and bad status', () => {
  let party = openParty();
  party = P.addWish(party, wish('g1', 'A'), NOW).party;
  const accepted = P.resolve(party, 'w-A', 'accepted');
  assert.equal(accepted.ok, true);
  assert.equal(accepted.wish.status, 'accepted');
  assert.equal(P.resolve(party, 'nope', 'accepted').reason, 'not-found');
  assert.equal(P.resolve(party, 'w-A', 'waiting').reason, 'status');
  assert.equal(P.openWishes(accepted.party).length, 0);
  assert.equal(P.openWishes(party).length, 1);
});

check('own wishes per guest, newest first', () => {
  let party = openParty();
  party = P.addWish(party, wish('g1', 'A'), NOW).party;
  party = P.addWish(party, wish('g1', 'B'), NOW + P.LIMITS.gapMs).party;
  party = P.addWish(party, wish('g2', 'C'), NOW).party;
  assert.equal(json(P.ownWishes(party, 'g1').map((row) => row.title)), json(['B', 'A']));
  assert.equal(json(P.ownWishes(party, 'g2').map((row) => row.title)), json(['C']));
  assert.equal(P.ownWishes(party, 'g3').length, 0);
});

check('prune drops old resolved wishes but keeps waiting ones', () => {
  let party = openParty();
  party = P.addWish(party, wish('g1', 'Old'), NOW - 2 * P.LIMITS.keepMs).party;
  party = P.addWish(party, wish('g1', 'Waiting'), NOW).party;
  party = P.resolve(party, 'w-Old', 'accepted').party;
  const clean = P.prune(party, NOW);
  assert.equal(json(clean.wishes.map((row) => row.title)), json(['Waiting']));
  const capped = P.normalize({ wishes: Array.from({ length: 260 }, (_, index) => wish('g1', `T${index}`)) });
  assert.equal(capped.wishes.length, P.LIMITS.wishes);
  assert.equal(capped.wishes[capped.wishes.length - 1].title, 'T259');
});

check('junk input never throws', () => {
  assert.equal(json(P.normalize(null).wishes), '[]');
  assert.equal(P.canWish(null, null, NOW).reason, 'closed');
  assert.equal(P.addWish(null, null, NOW).ok, false);
  assert.equal(P.resolve(null, 'x', 'accepted').ok, false);
  assert.equal(P.join(null, null, NOW).ok, false);
  assert.equal(P.openCount(null, 'g1'), 0);
  assert.equal(P.lastWishAt(null, 'g1'), 0);
  assert.equal(P.trackKey(' Song ', ' Band '), 'song|band');
});

console.log(`${checks} passed, 0 failed`);
