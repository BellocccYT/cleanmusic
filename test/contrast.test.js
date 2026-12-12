'use strict';

// Readable colours (renderer/core/contrast.js) and every theme's text shades.
const assert = require('assert');
const path = require('path');

const C = require(path.join(__dirname, '..', 'renderer', 'core', 'contrast.js'));

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
}

check('parse & hex', () => {
  assert.deepStrictEqual(C.parse('#fff'), [255, 255, 255]);
  assert.deepStrictEqual(C.parse('#5b8cff'), [91, 140, 255]);
  assert.deepStrictEqual(C.parse([1, 2, 3]), [1, 2, 3]);
  assert.strictEqual(C.parse('nope'), null);
  assert.strictEqual(C.hex([91, 140, 255]), '#5b8cff');
});

check('ratio', () => {
  assert.strictEqual(Math.round(C.ratio('#000', '#fff')), 21);
  assert.strictEqual(C.ratio('#777', '#777'), 1);
  // Order does not matter.
  assert.strictEqual(C.ratio('#123456', '#fedcba'), C.ratio('#fedcba', '#123456'));
});

check('readable keeps colours that already read', () => {
  assert.deepStrictEqual(C.readable('#e8ecf3', ['#080a0e']), C.parse('#e8ecf3'));
});

check('readable moves just far enough', () => {
  const out = C.readable('#8c8fa1', ['#e6e9ef', '#eff1f5'], { toward: '#4c4f69' });
  assert.ok(C.worst(out, ['#e6e9ef', '#eff1f5']) >= 4.5);
  // Darker than before, but not all the way to the text colour.
  assert.ok(C.luminance(out) < C.luminance('#8c8fa1'));
  assert.notDeepStrictEqual(out, C.parse('#4c4f69'));
});

check('readable falls back to the best extreme', () => {
  const out = C.readable('#808080', ['#7f7f7f'], { toward: '#818181' });
  assert.ok(C.worst(out, ['#7f7f7f']) >= 4.5);
});

check('every theme keeps text at 4.5:1', () => {
  global.window = {};
  require(path.join(__dirname, '..', 'renderer', 'themes.js'));
  const themes = global.window.CM_THEMES;
  delete global.window;
  assert.ok(themes.length >= 17);
  themes.forEach((theme) => {
    const c = theme.colors;
    const surfaces = [c.bg, c.panel, c.panel2];
    // Same rules as applyTheme in renderer/app.js.
    const shades = {
      text: C.parse(c.text),
      muted: C.readable(c.muted, surfaces, { toward: c.text }),
      subtle: C.readable(c.muted2, surfaces, { toward: c.text }),
      accent: C.readable(c.accent, surfaces, { toward: c.text }),
      accent2: C.readable(c.accent2, surfaces, { toward: c.text }),
      ok: C.readable(c.ok, surfaces, { toward: c.text }),
      warn: C.readable(c.warn, surfaces, { toward: c.text }),
      danger: C.readable(c.danger, surfaces, { toward: c.text }),
    };
    Object.entries(shades).forEach(([name, rgb]) => {
      const value = C.worst(rgb, surfaces);
      assert.ok(value >= 4.5, `${theme.id} ${name}: ${value.toFixed(2)}`);
    });
    // Primary buttons: on-accent text on both ends of the gradient.
    const away = C.extreme(c.onAccent);
    const fill = C.readable(c.accent, [c.onAccent], { toward: away });
    const fill2 = C.readable(c.accent2, [c.onAccent], { toward: away });
    assert.ok(C.ratio(fill, c.onAccent) >= 4.5, `${theme.id} accent fill`);
    assert.ok(C.ratio(fill2, c.onAccent) >= 4.5, `${theme.id} accent-2 fill`);
  });
});

console.log(`contrast: ${checks} Prüfungen ok`);
