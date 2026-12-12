'use strict';

/**
 * Unit tests for renderer/core/cosmetics.js – the 2.12 cosmetic extras
 * (player skins, app icons, avatar frames, share-card designs) and how they
 * line up with core/supporter.js, the stylesheet and the app icons.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

function load(relative) {
  const sandbox = { window: {} };
  vm.runInNewContext(read(relative), sandbox, { filename: relative });
  return sandbox.window;
}

const C = load('renderer/core/cosmetics.js').CMCosmetics;
const S = load('renderer/core/supporter.js').CMSupporter;
assert.ok(C, 'window.CMCosmetics fehlt');
assert.ok(S, 'window.CMSupporter fehlt');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const KINDS = ['playerSkin', 'appIcon', 'avatarFrame', 'cardDesign'];

check('every kind has unique ids, both languages and its default first', () => {
  for (const kind of KINDS) {
    const list = C.list(kind);
    assert.ok(list.length >= 4, kind);
    assert.equal(new Set(list.map((entry) => entry.id)).size, list.length, `${kind}: unique ids`);
    assert.equal(list[0].id, C.DEFAULTS[kind], `${kind}: default first`);
    for (const entry of list) {
      assert.match(entry.id, /^[a-z]{2,12}$/, `${kind}:${entry.id}`);
      assert.ok(entry.label && entry.labelEn, `${kind}:${entry.id} needs both labels`);
    }
  }
  assert.equal(C.list('nope').length, 0);
});

check('clean/known/label fall back safely', () => {
  assert.equal(C.clean('playerSkin', 'glass'), 'glass');
  assert.equal(C.clean('playerSkin', 'kaputt'), 'default');
  assert.equal(C.clean('avatarFrame', undefined), 'none');
  assert.equal(C.clean('cardDesign', 42), 'theme');
  assert.equal(C.known('appIcon', 'gold'), true);
  assert.equal(C.known('appIcon', 'GOLD'), false);
  assert.equal(C.label('avatarFrame', 'diamond', 'de'), 'Diamant');
  assert.equal(C.label('avatarFrame', 'diamond', 'en'), 'Diamond');
  assert.equal(C.label('avatarFrame', 'x', 'en'), 'x');
});

check('locked, gift and season ids exist; the free standards are never locked', () => {
  for (const kind of KINDS) {
    for (const id of S.LOCKED[kind]) assert.ok(C.known(kind, id), `LOCKED ${kind}:${id}`);
    assert.equal(S.FREE_DEFAULTS[kind], C.DEFAULTS[kind], kind);
    assert.equal(S.isExtra(kind, C.DEFAULTS[kind]), false, `${kind} default is free`);
  }
  const items = S.GIFT_PACKS.flatMap((pack) => pack.items).concat(S.SEASONS.flatMap((season) => season.items));
  for (const item of items.filter((entry) => KINDS.includes(entry.kind))) {
    assert.ok(C.known(item.kind, item.id), `${item.kind}:${item.id}`);
    assert.ok(S.isExtra(item.kind, item.id), `${item.kind}:${item.id} is an extra`);
  }
});

check('share-card palettes stay readable', () => {
  for (const id of C.CARD_DESIGNS.map((entry) => entry.id)) {
    const p = C.cardPalette(id);
    if (id === 'theme') {
      assert.equal(p, null, 'theme = theme colours');
      continue;
    }
    assert.ok(p, id);
    assert.ok(C.contrast(p.text, p.bg) >= 7, `${id}: text`);
    assert.ok(C.contrast(p.text, p.panel) >= 7, `${id}: text on panel`);
    assert.ok(C.contrast(p.muted, p.bg) >= 4.5, `${id}: muted`);
    assert.ok(C.contrast(p.accent, p.bg) >= 3, `${id}: accent`);
    assert.match(p.accentRgb, /^\d{1,3}, \d{1,3}, \d{1,3}$/);
    assert.match(p.accent2Rgb, /^\d{1,3}, \d{1,3}, \d{1,3}$/);
    const w = C.wrappedPalette(id);
    assert.ok(w, `${id}: wrapped`);
    assert.ok(C.contrast(w.ink, w.bg1) >= 4.5 && C.contrast(w.ink, w.bg2) >= 4.5, `${id}: wrapped ink`);
    assert.ok(C.contrast(w.accent, w.bg1) >= 3, `${id}: wrapped accent`);
  }
});

check('drawDeco paints every decoration on a canvas stub and ignores unknown ones', () => {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get(target, name) {
        if (name in target) return target[name];
        return (...args) => calls.push([name, args.length]);
      },
      set(target, name, value) {
        target[name] = value;
        return true;
      },
    }
  );
  const decos = Array.from(new Set(Object.values(C.CARD_PALETTES).map((palette) => palette.deco)));
  assert.ok(decos.length >= 7);
  for (const deco of decos) {
    calls.length = 0;
    C.drawDeco(ctx, deco, 1080, 1920, { accent: '#ff0000', accent2: 'rgb(0, 0, 255)' });
    assert.ok(calls.length > 3, deco);
    assert.equal(calls[0][0], 'save');
    assert.equal(calls[calls.length - 1][0], 'restore');
  }
  calls.length = 0;
  C.drawDeco(ctx, '', 10, 10);
  C.drawDeco(null, 'neon', 10, 10);
  assert.equal(calls.length, 0);
});

check('app icons, skins and frames are wired in files and stylesheet', () => {
  for (const entry of C.APP_ICONS.filter((icon) => icon.id !== 'default')) {
    const file = path.join(ROOT, 'renderer', 'assets', 'app-icons', `${entry.id}.png`);
    assert.ok(fs.existsSync(file), `icon ${entry.id}`);
    assert.ok(fs.statSync(file).size > 500, `icon ${entry.id} not empty`);
  }
  const css = read('renderer/styles.css');
  const mini = read('renderer/mini.html');
  for (const entry of C.PLAYER_SKINS.filter((skin) => skin.id !== 'default')) {
    assert.ok(css.includes(`[data-skin='${entry.id}']`), `skin ${entry.id} in styles.css`);
    assert.ok(mini.includes(`[data-skin='${entry.id}']`) || mini.includes(`[data-skin="${entry.id}"]`), `skin ${entry.id} in mini.html`);
  }
  for (const entry of C.AVATAR_FRAMES.filter((frame) => frame.id !== 'none')) {
    assert.ok(css.includes(`[data-avatar-frame='${entry.id}']`), `frame ${entry.id}`);
    assert.ok(css.includes(`[data-frame-preview='${entry.id}']`), `frame preview ${entry.id}`);
  }
  const main = read('main.js');
  for (const entry of C.APP_ICONS) assert.ok(main.includes(`'${entry.id}'`), `main.js knows icon ${entry.id}`);
});

check('new visualizer styles exist in the engine and the fullscreen bar', () => {
  const viz = read('renderer/visualizer.js');
  const html = read('renderer/index.html');
  for (const id of ['spiral', 'pixel', 'ring', 'starfield', 'crystal']) {
    assert.ok(S.isExtra('vizStyle', id), `${id} is an extra`);
    assert.ok(new RegExp(`${id}: draw[A-Z]\\w+`).test(viz), `${id} in EXTRA_STYLES`);
    assert.ok(html.includes(`data-fs-style="${id}"`), `${id} button`);
  }
  // Load order: the code table and cosmetics before supporter.js, all before app.js.
  const order = ['core/cosmetics.js', 'core/gift-codes.js', 'core/supporter.js', 'app.js'].map((src) => html.indexOf(`src="${src}"`));
  assert.ok(order.every((at) => at > 0), 'scripts present');
  assert.deepEqual(order.slice().sort((a, b) => a - b), order, 'scripts in order');
});

console.log(`\n${checks} passed, 0 failed`);
