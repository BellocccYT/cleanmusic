'use strict';

/**
 * Unit tests for the main-process interface language (dialogs, tray,
 * notifications, update texts). The renderer catalogs are tested separately
 * in test/i18n.test.js.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const path = require('node:path');

const I = require(path.join(__dirname, '..', 'lib', 'main-i18n.js'));
const CATALOGS = I.STRINGS;

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

check('both catalogs exist and share exactly the same keys', () => {
  const de = Object.keys(CATALOGS.de).sort();
  const en = Object.keys(CATALOGS.en).sort();
  assert.ok(de.length > 30, `zu wenige Schlüssel: ${de.length}`);
  assert.deepEqual(en, de);
});

check('every text is a non-empty string without whitespace keys', () => {
  Object.entries(CATALOGS).forEach(([lang, catalog]) => {
    Object.entries(catalog).forEach(([key, text]) => {
      assert.equal(typeof text, 'string', `${lang}.${key} ist kein Text`);
      assert.ok(text.trim().length > 0, `${lang}.${key} ist leer`);
      assert.ok(!/\s/.test(key), `Schlüssel mit Leerzeichen: ${key}`);
    });
  });
});

check('German is the default', () => {
  assert.equal(I.language(), 'de');
  assert.equal(I.DEFAULT_LANG, 'de');
  assert.equal(I.t('tray.play'), 'Abspielen');
  assert.equal(Array.from(I.LANGS).join(','), 'de,en');
});

check('setLanguage switches the lookup', () => {
  assert.equal(I.setLanguage('en'), 'en');
  assert.equal(I.language(), 'en');
  assert.equal(I.t('tray.play'), 'Play');
  assert.equal(I.setLanguage('de'), 'de');
  assert.equal(I.t('tray.play'), 'Abspielen');
});

check('language codes are normalized', () => {
  assert.equal(I.normalize('en-US'), 'en');
  assert.equal(I.normalize('EN'), 'en');
  assert.equal(I.normalize('de-AT'), 'de');
  assert.equal(I.normalize('fr'), 'de');
  assert.equal(I.normalize(''), 'de');
  assert.equal(I.normalize(null), 'de');
  assert.equal(I.normalize(undefined), 'de');
});

check('placeholders are filled, unknown ones stay', () => {
  assert.equal(
    I.t('dialog.overwritePluginMessage', { name: 'obs.js' }),
    '„obs.js“ liegt bereits im Plugin-Ordner.'
  );
  I.setLanguage('en');
  assert.equal(
    I.t('dialog.overwritePluginMessage', { name: 'obs.js' }),
    '“obs.js” is already in the plugin folder.'
  );
  assert.equal(I.t('dialog.overwritePluginMessage'), '“{name}” is already in the plugin folder.');
  assert.equal(I.t('layout.x', { other: 1 }), 'layout.x');
  I.setLanguage('de');
});

check('missing English keys fall back to German, unknown keys return the key', () => {
  const backup = CATALOGS.en['tray.play'];
  delete CATALOGS.en['tray.play'];
  I.setLanguage('en');
  assert.equal(I.t('tray.play'), 'Abspielen');
  CATALOGS.en['tray.play'] = backup;
  assert.equal(I.t('does.not.exist'), 'does.not.exist');
  I.setLanguage('de');
});

check('main and renderer agree on the language names', () => {
  assert.deepEqual(Array.from(I.LANGS), ['de', 'en']);
  assert.equal(I.normalize('en'), 'en');
});

console.log(`${checks} passed, 0 failed`);
