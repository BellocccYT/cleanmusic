'use strict';

/**
 * Handy (APK) und Web-App: den englischen Katalog nur laden, wenn Englisch
 * gewählt ist. Deutsch (i18n/de.js) lädt immer – es ist die Quellsprache und
 * der Rückfall je Schlüssel. Spart deutschen Nutzern ≈ 170 KB JavaScript, das
 * sonst bei jedem Start geparst wird.
 *
 * Die Sprache wirkt ohnehin erst beim nächsten Start (Einstellungen → System →
 * „Jetzt neu starten“), deshalb reicht es, die gespeicherte Einstellung beim
 * Laden zu lesen. Steht hier, wo vorher <script src="i18n/en.js"> stand;
 * document.write lädt das Skript an genau dieser Stelle, also weiter vor
 * core/i18n.js und app.js.
 */
(function () {
  var english = false;
  try {
    var saved = JSON.parse(localStorage.getItem('cleanmusic.settings.v1') || 'null');
    english = Boolean(saved && typeof saved.language === 'string' && saved.language.indexOf('en') === 0);
  } catch (error) {
    english = false;
  }
  if (english) document.write('<script src="i18n/en.js"><\/script>');
})();
