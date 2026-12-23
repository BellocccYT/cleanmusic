'use strict';

/**
 * Unit tests for renderer/core/supporter.js – supporter extras with a public code.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'supporter.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const S = sandbox.window.CMSupporter;
assert.ok(S, 'window.CMSupporter fehlt');

const plain = (value) => JSON.parse(JSON.stringify(value));
let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('the public code works in any spelling', () => {
  assert.equal(S.checkCode(S.CODE), true);
  assert.equal(S.checkCode('danke cleanmusic'), true);
  assert.equal(S.checkCode('  Danke-CleanMusic!  '), true);
  assert.equal(S.checkCode(''), false);
  assert.equal(S.checkCode('DANKE'), false);
  assert.equal(S.checkCode(null), false);
});

check('only listed extras are locked, and only while locked', () => {
  const locked = { unlocked: false };
  assert.equal(S.isLocked('theme', 'synthwave', locked), true);
  assert.equal(S.isLocked('theme', 'nacht', locked), false);
  assert.equal(S.isLocked('background', 'lava', locked), true);
  assert.equal(S.isLocked('background', 'aurora', locked), false);
  assert.equal(S.isLocked('lyricsEffect', 'neon', locked), true);
  assert.equal(S.isLocked('lyricsEffect', 'lyricvideo', locked), true);
  // 2.1.1: the full-screen motion styles are extras as well.
  for (const style of ['poster', 'brush', 'cinema']) assert.equal(S.isLocked('lyricsEffect', style, locked), true);
  // 2.2.0: four more motion styles, then the lyric-aware cards/revolt/story.
  for (const style of ['glitch', 'collage', 'synthwave', 'comic', 'cards', 'revolt', 'story', 'diary', 'news', 'terminal', 'tunnel']) {
    assert.equal(S.isLocked('lyricsEffect', style, locked), true);
  }
  // 2.7.0: film, cassette, polaroid and VHS are extras as well.
  for (const style of ['film', 'tape', 'polaroid', 'vhs']) {
    assert.equal(S.isLocked('lyricsEffect', style, locked), true);
  }
  // 2.13: the screen/scene styles are extras too.
  for (const style of ['reels', 'phone', 'drive', 'arcade', 'aquarium']) {
    assert.equal(S.isLocked('lyricsEffect', style, locked), true);
  }
  assert.equal(S.isLocked('lyricsEffect', 'karaoke', locked), false);
  assert.equal(S.isLocked('vizStyle', 'particles', locked), true);
  assert.equal(S.isLocked('vizStyle', 'off', locked), false);
  assert.equal(S.isLocked('unknown', 'x', locked), false);
  assert.equal(S.isLocked('theme', 'synthwave', { unlocked: true }), false);
  // What the public code opens; gift-only and single-code items come on top.
  assert.equal(S.lockedCount(), 70);
  assert.equal(S.giftOnlyCount(), 21);
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 25, 12);
const trialState = (until, extra = {}) =>
  Object.assign({ unlocked: false, how: '', at: 0, trialUntil: until, trialReset: false, trialNotice: false, items: [] }, extra);
const open = (how, at) => ({ unlocked: true, how, at, trialUntil: 0, trialReset: false, trialNotice: false, items: [] });

check('fresh profiles get 7 trial days, existing ones keep everything', () => {
  assert.equal(S.TRIAL_DAYS, 7);
  assert.deepEqual(plain(S.initial(null, true, NOW)), trialState(NOW + 7 * DAY));
  assert.deepEqual(plain(S.initial(null, false, 5)), open('legacy', 5));
  // A stored state always wins over the first-run guess.
  assert.deepEqual(plain(S.initial(open('code', 3), true, NOW)), open('code', 3));
  assert.deepEqual(plain(S.initial({ unlocked: true, how: 'legacy', at: 2 }, false, NOW)), open('legacy', 2));
  const running = trialState(NOW + DAY);
  assert.deepEqual(plain(S.initial(running, false, NOW)), running);
});

check('1.27.0 profiles stored as locked get the trial once', () => {
  // 1.27.0 (and the mobile first start) stored { unlocked: false } without a trial.
  assert.deepEqual(plain(S.initial({ unlocked: false, how: '', at: 0 }, false, NOW)), trialState(NOW + 7 * DAY));
  // An expired trial is never renewed.
  const over = trialState(NOW - DAY, { trialReset: true, trialNotice: true });
  assert.deepEqual(plain(S.initial(over, false, NOW)), over);
  assert.deepEqual(plain(S.initial(trialState(NOW - DAY), false, NOW)), trialState(NOW - DAY));
});

check('broken stored values fall back to the first-run decision', () => {
  assert.deepEqual(plain(S.initial({ unlocked: 'yes' }, true, NOW)), trialState(NOW + 7 * DAY));
  assert.deepEqual(plain(S.initial([], false, 5)), open('legacy', 5));
  assert.deepEqual(plain(S.initial({ unlocked: true, how: '<script>', at: -1, trialUntil: 'x' }, true, NOW)), open('', 0));
  assert.deepEqual(plain(S.initial({ unlocked: false, trialUntil: -4, trialReset: 'yes' }, false, NOW)), trialState(NOW + 7 * DAY));
});

check('extras are open during the trial and locked afterwards', () => {
  const running = trialState(NOW + 2 * DAY);
  assert.equal(S.inTrial(running, NOW), true);
  assert.equal(S.isLocked('theme', 'synthwave', running, NOW), false);
  assert.equal(S.isLocked('vizStyle', 'particles', running, NOW), false);
  assert.equal(S.trialDaysLeft(running, NOW), 2);
  assert.equal(S.trialDaysLeft(trialState(NOW + 60 * 1000), NOW), 1);
  const over = trialState(NOW);
  assert.equal(S.inTrial(over, NOW), false);
  assert.equal(S.trialDaysLeft(over, NOW), 0);
  assert.equal(S.isLocked('theme', 'synthwave', over, NOW), true);
  assert.equal(S.isLocked('theme', 'nacht', over, NOW), false);
  // Unlocked profiles never count as "in trial".
  assert.equal(S.inTrial(Object.assign(open('code', 1), { trialUntil: NOW + DAY }), NOW), false);
  assert.equal(S.isExtra('background', 'custom'), true);
  assert.equal(S.isExtra('background', 'none'), false);
});

check('an expired trial resets active extras to the free defaults once', () => {
  const ending = trialState(NOW - 1);
  assert.equal(S.trialExpired(ending, NOW), true);
  assert.equal(S.trialExpired(trialState(NOW + DAY), NOW), false);
  assert.equal(S.trialExpired(open('legacy', 1), NOW), false);
  assert.equal(S.trialExpired(trialState(0), NOW), false);
  assert.deepEqual(plain(S.FREE_DEFAULTS), {
    theme: 'nacht',
    background: 'none',
    lyricsEffect: 'pop',
    vizStyle: 'radial',
    playerSkin: 'default',
    appIcon: 'default',
    avatarFrame: 'none',
    cardDesign: 'theme',
  });
  assert.deepEqual(
    plain(S.resetPlan({ theme: 'synthwave', background: 'custom', lyricsEffect: 'neon', vizStyle: 'mirror', volume: 1 })),
    { theme: 'nacht', background: 'none', lyricsEffect: 'pop', vizStyle: 'radial' }
  );
  // Free choices stay as they are.
  assert.deepEqual(plain(S.resetPlan({ theme: 'dracula', background: 'aurora', lyricsEffect: 'karaoke', vizStyle: 'bars' })), {});
  assert.deepEqual(plain(S.resetPlan({ theme: 'gold', background: 'none' })), { theme: 'nacht' });
  assert.deepEqual(plain(S.resetPlan(null)), {});
  const reset = S.markTrialReset(ending);
  assert.equal(S.trialExpired(reset, NOW), false);
  assert.equal(S.trialNoticeDue(reset), true);
  const noticed = S.markTrialNotice(reset);
  assert.equal(S.trialNoticeDue(noticed), false);
  assert.equal(S.trialNoticeDue(ending), false);
  // Unlocking with the code makes the card unnecessary.
  assert.equal(S.trialNoticeDue(Object.assign(open('code', 1), { trialReset: true })), false);
});

check('a theme background can carry its own code – the trial and the public code never open it', () => {
  assert.equal(S.itemOnly('background', 'fv'), true);
  assert.equal(S.itemOnly('background', 'lava'), false);
  assert.equal(S.itemCode('fv fire ice').code, 'FV-FIRE-ICE');
  assert.equal(S.itemCode('danke-cleanmusic'), null);
  assert.equal(S.itemCode(''), null);
  assert.equal(S.itemCode(null), null);

  const publicOpen = { unlocked: true, how: 'code', at: 1, items: [] };
  assert.equal(S.isLocked('background', 'fv', publicOpen), true);
  assert.equal(S.isLocked('background', 'fv', trialState(NOW + 2 * DAY), NOW), true);

  const granted = S.grant(publicOpen, 'FV-FIRE-ICE', NOW);
  assert.deepEqual(plain(granted.items), ['background:fv']);
  assert.equal(granted.unlocked, true);
  assert.equal(S.hasItem(granted, 'background', 'fv'), true);
  assert.equal(S.isLocked('background', 'fv', granted), false);
  assert.equal(S.grant(publicOpen, 'falsch', NOW), null);
  // Every spelling works and nothing is added twice.
  assert.deepEqual(plain(S.grant(granted, 'fv fire ice', NOW).items), ['background:fv']);
  // A granted background survives the trial reset; a locked one goes back.
  assert.deepEqual(plain(S.resetPlan({ background: 'fv' }, granted)), {});
  assert.deepEqual(plain(S.resetPlan({ background: 'fv' }, publicOpen)), { background: 'none' });
  // Stored values are cleaned.
  assert.deepEqual(plain(S.initial({ unlocked: true, how: 'code', at: 1, items: ['background:fv', 7, ''] }, true, NOW).items), ['background:fv']);
  assert.equal(S.unlock('code', 5, granted).items.join(','), 'background:fv');
});

check('an achievement key opens exactly one ordinary extra', () => {
  const locked = { unlocked: false, how: '', at: 0, trialUntil: 0, trialReset: false, trialNotice: false, items: [] };
  assert.equal(S.isLocked('theme', 'synthwave', locked), true);
  const opened = S.grantExtra(locked, 'theme', 'synthwave', NOW);
  assert.deepEqual(plain(opened.items), ['theme:synthwave']);
  assert.equal(S.isLocked('theme', 'synthwave', opened), false);
  // The public code and the trial are not involved, and the item-only
  // background keeps its own code.
  assert.equal(S.grantExtra(locked, 'background', 'fv', NOW), null);
  assert.equal(S.grantExtra(locked, 'theme', 'nacht', NOW), null);
  assert.equal(S.grantExtra(locked, 'unknown', 'x', NOW), null);
  // A granted extra survives the trial reset.
  assert.deepEqual(plain(S.resetPlan({ theme: 'synthwave' }, opened)), {});
  // And a second grant does not duplicate the key.
  assert.deepEqual(plain(S.grantExtra(opened, 'theme', 'synthwave', NOW).items), ['theme:synthwave']);
});

check('unlocking records how and ends the trial', () => {
  assert.deepEqual(plain(S.unlock('free', 9)), open('free', 9));
  assert.deepEqual(plain(S.unlock('code', 9)), open('code', 9));
  assert.deepEqual(plain(S.unlock('weird', 9)), open('code', 9));
});

check('the Ko-fi hint needs 10 hours, at most once in 30 days, and can be switched off', () => {
  const hours = (h) => h * 60 * 60;
  assert.equal(S.hintDue(null, hours(9.9), NOW), false);
  assert.equal(S.hintDue(null, hours(10), NOW), true);
  assert.equal(S.hintDue({ at: NOW - 10 * DAY }, hours(50), NOW), false);
  assert.equal(S.hintDue({ at: NOW - 30 * DAY }, hours(50), NOW), true);
  assert.equal(S.hintDue({ at: 0, off: true }, hours(50), NOW), false);
  assert.equal(S.hintDue('kaputt', 'viel', NOW), false);
  const shown = S.hintShown(null, NOW);
  assert.deepEqual(plain(shown), { at: NOW, off: false });
  assert.equal(S.hintDue(shown, hours(50), NOW + DAY), false);
  assert.deepEqual(plain(S.hintOff(shown)), { at: NOW, off: true });
});

/* --- 2.12: cosmetic extras, giveaway codes, seasons ---------------------- */

const SUMMER = new Date(2026, 6, 1, 12).getTime();

check('2.12: new extras are locked outside the trial, free ones stay free', () => {
  const locked = trialState(0);
  const extras = [
    ['vizStyle', 'spiral'], ['vizStyle', 'pixel'], ['vizStyle', 'ring'], ['vizStyle', 'starfield'],
    ['playerSkin', 'glass'], ['playerSkin', 'cassette'], ['playerSkin', 'radio'],
    ['appIcon', 'neon'], ['appIcon', 'pixel'], ['avatarFrame', 'neon'], ['avatarFrame', 'rainbow'],
    ['cardDesign', 'neon'], ['cardDesign', 'paper'],
  ];
  for (const [kind, id] of extras) {
    assert.equal(S.isLocked(kind, id, locked, SUMMER), true, `${kind}:${id}`);
    assert.equal(S.isLocked(kind, id, open('code', 1), SUMMER), false);
    assert.equal(S.isLocked(kind, id, trialState(SUMMER + DAY), SUMMER), false);
  }
  const free = [['playerSkin', 'default'], ['playerSkin', 'minimal'], ['appIcon', 'default'], ['appIcon', 'dark'], ['avatarFrame', 'none'], ['avatarFrame', 'ring'], ['cardDesign', 'theme']];
  for (const [kind, id] of free) assert.equal(S.isLocked(kind, id, locked, SUMMER), false, `${kind}:${id}`);
  // Gold and diamond only come from a giveaway code – never the public code or the trial.
  for (const [kind, id] of [['playerSkin', 'gold'], ['appIcon', 'gold'], ['avatarFrame', 'gold'], ['cardDesign', 'gold'], ['avatarFrame', 'diamond']]) {
    assert.equal(S.itemOnly(kind, id), true);
    assert.equal(S.isLocked(kind, id, open('code', 1), SUMMER), true);
    assert.equal(S.isLocked(kind, id, trialState(SUMMER + DAY), SUMMER), true);
  }
});

check('2.12: giveaway codes forgive typos and match the shipped hash table', () => {
  const crypto = require('node:crypto');
  const key = '0123456789ABCDEF';
  assert.equal(S.giftKey('gw-0123-4567-89ab-cdef'), key);
  assert.equal(S.giftKey('GW 0123 4567 89AB CDEF'), key);
  assert.equal(S.giftKey('o123456789abcdef'), key, 'O counts as 0');
  assert.equal(S.giftKey('GW-0123-4567-89AB-CDE'), '');
  assert.equal(S.giftKey('DANKE-CLEANMUSIC'), '');
  assert.equal(S.formatGift(key), 'GW-0123-4567-89AB-CDEF');
  for (const text of ['', 'abc', 'äöü €😀', 'x'.repeat(130), S.giftMessage(key)]) {
    assert.equal(S.sha256Hex(text), crypto.createHash('sha256').update(text, 'utf8').digest('hex'), JSON.stringify(text.slice(0, 12)));
  }
  assert.equal(S.giftHash(key).length, 32);
  const table = { version: 1, codes: { [S.giftHash(key)]: 'gold' } };
  assert.equal(S.giftFind('gw-0123-4567-89ab-cdef', table).id, 'gold');
  assert.equal(S.giftFind('GW-0123-4567-89AB-CDEE', table), null);
  assert.equal(S.giftFind(key, { codes: { [S.giftHash(key)]: 'unknown' } }), null);
  assert.equal(S.giftFind(key, null), null);
  assert.equal(S.checkCode('GW-0123-4567-89AB-CDEF'), false);
  assert.ok(!S.itemCode('GW-0123-4567-89AB-CDEF'));
  // The shipped table holds hashes of known packs only – never a plain code.
  const shipped = { window: {} };
  const tableFile = path.join(__dirname, '..', 'renderer', 'core', 'gift-codes.js');
  vm.runInNewContext(fs.readFileSync(tableFile, 'utf8'), shipped, { filename: tableFile });
  const codes = shipped.window.CM_GIFT_CODES.codes;
  assert.ok(Object.keys(codes).length > 0);
  for (const [hash, pack] of Object.entries(codes)) {
    assert.match(hash, /^[0-9a-f]{32}$/);
    assert.ok(S.giftPack(pack), pack);
  }
  assert.doesNotMatch(fs.readFileSync(tableFile, 'utf8'), /GW-[0-9A-Z]{4}-/);
});

check('2.12: gift packs grant their items, the VIP pack opens every supporter extra', () => {
  const base = trialState(0);
  const gold = S.giftPack('gold');
  assert.equal(S.packOwned(base, gold), false);
  const after = S.grantPack(base, gold, SUMMER);
  assert.equal(S.packOwned(after, gold), true);
  assert.equal(after.unlocked, false);
  assert.equal(S.isLocked('playerSkin', 'gold', after, SUMMER), false);
  assert.equal(S.isLocked('cardDesign', 'gold', after, SUMMER), false);
  assert.equal(S.isLocked('avatarFrame', 'diamond', after, SUMMER), true);
  assert.equal(S.isLocked('playerSkin', 'glass', after, SUMMER), true);
  assert.deepEqual(plain(S.grantPack(after, gold, SUMMER).items), plain(after.items), 'twice = once');
  // Granted items survive the trial reset; others fall back.
  assert.deepEqual(plain(S.resetPlan({ playerSkin: 'gold', avatarFrame: 'diamond' }, after)), { avatarFrame: 'none' });
  const vip = S.grantPack(base, S.giftPack('vip'), SUMMER);
  assert.equal(vip.unlocked, true);
  assert.equal(vip.how, 'gift');
  assert.equal(S.packOwned(vip, S.giftPack('vip')), true);
  assert.equal(S.isLocked('lyricsEffect', 'neon', vip, SUMMER), false);
  assert.equal(S.isLocked('playerSkin', 'gold', vip, SUMMER), true, 'VIP is not the gold pack');
  assert.equal(S.initial(vip, false, SUMMER).how, 'gift', 'the state survives a restart');
});

check('2.15: holo, ember and galaxy packs plus the collector pack', () => {
  const base = trialState(0);
  const kinds = ['theme', 'playerSkin', 'appIcon', 'avatarFrame', 'cardDesign'];
  for (const id of ['holo', 'ember', 'galaxy']) {
    const pack = S.giftPack(id);
    assert.ok(pack, id);
    assert.deepEqual(plain(pack.items.map((item) => item.kind)), kinds, `${id}: one of each kind`);
    for (const item of pack.items) {
      assert.equal(S.itemOnly(item.kind, item.id), true, `${item.kind}:${item.id} only by code`);
      assert.equal(S.isLocked(item.kind, item.id, base, SUMMER), true, `${item.kind}:${item.id} locked`);
      // Neither the trial nor the public code opens it.
      assert.equal(S.isLocked(item.kind, item.id, trialState(SUMMER + DAY), SUMMER), true, `${item.kind}:${item.id} trial`);
      assert.equal(S.isLocked(item.kind, item.id, { unlocked: true, how: 'code' }, SUMMER), true, `${item.kind}:${item.id} code`);
    }
    const after = S.grantPack(base, pack, SUMMER);
    assert.equal(S.packOwned(after, pack), true);
    pack.items.forEach((item) => assert.equal(S.isLocked(item.kind, item.id, after, SUMMER), false));
  }
  // The collector pack holds every item of the other packs, once each.
  const collector = S.giftPack('collector');
  assert.ok(collector);
  const keys = plain(collector.items.map((item) => `${item.kind}:${item.id}`));
  assert.equal(new Set(keys).size, keys.length, 'no duplicates');
  const expected = plain(
    S.GIFT_PACKS.filter((pack) => !pack.unlockAll && pack.id !== 'collector').flatMap((pack) =>
      pack.items.map((item) => `${item.kind}:${item.id}`)
    )
  );
  assert.deepEqual(keys.slice().sort(), Array.from(new Set(expected)).sort());
  const all = S.grantPack(base, collector, SUMMER);
  for (const pack of S.GIFT_PACKS.filter((entry) => !entry.unlockAll)) assert.equal(S.packOwned(all, pack), true, pack.id);
  assert.equal(all.unlocked, false, 'collector is not the VIP pack');
  assert.equal(S.isLocked('lyricsEffect', 'neon', all, SUMMER), true);
  // Pack ids are unique and VIP stays last.
  const ids = S.GIFT_PACKS.map((pack) => pack.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[ids.length - 1], 'vip');
});

check('2.12: winter extras are free in their season only, then reset once', () => {
  const locked = trialState(0);
  const dec1 = new Date(2026, 11, 1, 0, 30).getTime();
  const jan6 = new Date(2027, 0, 6, 23, 30).getTime();
  const jan7 = new Date(2027, 0, 7, 0, 30).getTime();
  const nov30 = new Date(2026, 10, 30, 23, 30).getTime();
  const winter = [['theme', 'frost'], ['background', 'snow'], ['lyricsEffect', 'snowglobe'], ['vizStyle', 'crystal'], ['appIcon', 'frost'], ['avatarFrame', 'frost'], ['cardDesign', 'frost']];
  for (const [kind, id] of winter) {
    assert.ok(S.seasonOf(kind, id), `${kind}:${id}`);
    assert.equal(S.isLocked(kind, id, locked, dec1), false);
    assert.equal(S.isLocked(kind, id, locked, jan6), false);
    assert.equal(S.isLocked(kind, id, locked, jan7), true);
    assert.equal(S.isLocked(kind, id, locked, nov30), true);
    assert.equal(S.isLocked(kind, id, open('code', 1), jan7), false);
  }
  assert.equal(S.inSeason('vizStyle', 'spiral', dec1), false);
  const settings = { theme: 'frost', background: 'snow', vizStyle: 'crystal', lyricsEffect: 'pop', avatarFrame: 'frost' };
  assert.deepEqual(plain(S.seasonPlan(settings, locked, dec1)), {});
  assert.deepEqual(plain(S.seasonPlan(settings, locked, jan7)), { theme: 'nacht', background: 'none', vizStyle: 'radial', avatarFrame: 'none' });
  assert.deepEqual(plain(S.seasonPlan(settings, open('code', 1), jan7)), {});
  assert.deepEqual(plain(S.seasonPlan(settings, trialState(jan7 + DAY), jan7)), {});
  assert.deepEqual(plain(S.seasonPlan({ theme: 'synthwave' }, locked, jan7)), {}, 'ordinary extras are not the season reset');
});

check('2.19: extras travel with the account and only ever add up', () => {
  const locked = trialState(0);
  assert.equal(S.shared(locked), null, 'nothing unlocked, nothing to share');
  const gift = Object.assign({}, locked, { items: ['theme:holo', 'theme:ember'] });
  const row = plain(S.shared(gift));
  assert.deepEqual(row.items, ['theme:ember', 'theme:holo']);
  assert.equal('trialUntil' in row, false, 'the trial stays per device');
  const joined = S.join(locked, row);
  assert.deepEqual(plain(joined.items).sort(), ['theme:ember', 'theme:holo']);
  assert.equal(joined.unlocked, false);
  assert.equal(S.join(joined, row), null, 'again changes nothing');
  const full = S.join(gift, plain(S.shared(open('code', 5))));
  assert.equal(full.unlocked, true);
  assert.equal(full.items.length, 2);
  assert.equal(S.join(open('code', 5), plain(S.shared(gift))).unlocked, true, 'never locks again');
  assert.equal(S.join(gift, { items: [7, null, ''], unlocked: false }), null);
});

console.log(`\n${checks} passed, 0 failed`);
