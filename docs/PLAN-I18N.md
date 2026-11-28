# Englisch-Option – Fahrplan

Stand: Wellen 1–4 gebaut. Deutsch bleibt Quellsprache und ist immer
vollständig; Englisch fällt je Schlüssel auf Deutsch zurück. 1550 Schlüssel im
Renderer, 104 im Hauptprozess. `SMOKE_I18N` läuft elf Hauptansichten auf
Englisch ab (inkl. Cutter-Modus und Rückblick), prüft Wiedergabe-,
Darstellung-, System- und Plugins-Tab sowie die Sprachweitergabe an `main.js`.

## Was steht (Welle 1 + 2)

| Baustein | Ort |
|---|---|
| Modul | `renderer/core/i18n.js` → `window.CMI18n` (`t`, `has`, `setLang`, `lang`, `locale`, `applyStatic`, `number`, `date`, `missingKeys`) |
| Hauptprozess | `lib/main-i18n.js` (`setLanguage`, `language`, `t`, `STRINGS`), gesetzt aus `cleanmusic-config.json`/IPC `language-set` |
| Kataloge | `renderer/i18n/de.js`, `renderer/i18n/en.js` → `window.CM_I18N_CATALOGS` |
| Einstellung | `settings.language` (`de`/`en`, Standard `de`) in `renderer/core/state.js` |
| Schalter | Einstellungen → System, Panel `#language-panel` (`#opt-language`, „Jetzt neu starten“) |
| Übersetzt | Seitenleiste, Player, Vollbild, Dialoge, Ladeanzeige, Einstellungen (alle sechs Tabs), Startseite, Suche, Favoriten, Playlists (inkl. Regeln, Erweitern, Sortieren, Teilen), Vorlagen, Mixes, Radio, lokale Musik, Künstlerseite, Warteschlange, Downloads, Playlist-Import, Rückblick samt Gruppe, Songtext-Werkzeuge, „Warum läuft das?“, Effekt-Menü, Cutter-Modus und Studio (inkl. Credits), Plugins, Social (Freunde, Anfragen, Gruppen, Räume, Jam, Meldungen), Onboarding, „Neu in dieser Version“, Tastenkürzel, Support/Probezeit, Schlaf-Timer, Discord, Updates und alle Toasts |
| Daten mit Englisch | `services.js` `noteEn`, `core/mixes.js` `titleEn`/`subtitleEn`/`descEn`, `LOCAL_MOODS` `labelEn`, `core/recipes.js` `labelOf`/`helpOf`, `creator-data.js` `TAB_EN`/`CATEGORY_EN`, `core/social.js` `UI.de`/`UI.en`, `WHATS_NEW_EN` in `app.js` |
| Tests | `test/i18n.test.js` (Parität, Fallback, benutzte Schlüssel), `test/main-i18n.test.js` (104 Schlüssel), Smoke `SMOKE_I18N` (11 Ansichten, 1550 Schlüssel, Hauptprozess-Sprache) |

Regeln:

- Jeder neue Schlüssel kommt in **beide** Kataloge. `test/i18n.test.js` prüft die
  Parität, sonst schlägt `npm run test:unit` fehl.
- Statische Texte in HTML: `data-i18n`, `data-i18n-title`, `data-i18n-placeholder`,
  `data-i18n-aria-label`. Nur diese Elemente werden von `applyStatic()` angefasst.
- Dynamische Ansichten rufen `t('…', { platzhalter })` direkt beim Rendern.
- Sortierungen nutzen `CMI18n.locale()`, nie hart `'de'`.
- Ein fehlender Schlüssel erscheint nie als `nav.home` im UI: `t()` fällt auf Deutsch
  zurück, `applyStatic()` lässt den vorhandenen Text stehen. Beides landet in
  `missingKeys()` – der Smoke prüft, dass die Liste leer ist.

## Welle 2 – Inhalte (erledigt)

Erledigt: Startseite, Suche, Favoriten, Playlists samt Regeln/Erweitern/Sortieren/
Teilen, Vorlagen, Mixes, Radio, lokale Musik, Künstlerseite, Warteschlange,
Downloads-Ansicht, Playlist-Import-Dialog und Songtext-Werkzeuge.

Vorgehen je Ansicht war: Strings sammeln → Schlüssel nach Bereich (`home.*`,
`search.*`, …) → Katalog ergänzen → `t()` einsetzen → Smoke-Prüfung.

## Welle 3 – Werkzeuge und Dialoge

Erledigt:

- „Warum läuft das?“ (`whyCurrent`, `whyOrigin`) samt Herkunft, Lizenz,
  Stream-sicher, Rezept, Aktionen und Toasts.
- Songtext-Einstellungen (Größe, Effekt, Ausrichtung, Versatz, Mitscrollen,
  Abdunkeln, Großansicht, Kino-Herz).
- Effekt-Menü: Titel/Hinweis, Kategorien-Chips, Gruppen (neue Felder `labelEn`/
  `hintEn` in `CMLyricVideo.PICKER_GROUPS`), „Einfach“, „Weitere“, Supporter-Herz
  und alle Effekt-Namen (`FX_LABELS_EN` ist jetzt vollständig, 27 Einträge).
- Einstellungen: Wiedergabe, Klang (inkl. 10-Band-EQ und Übergänge),
  Verbindungen (Fernbedienung, MusicKit), System (Start, Tray, Taskleiste,
  Diagnose) und Darstellung (Themes, Ansicht, Hintergründe, Visualizer,
  Leistungsstufen) sind vollständig übersetzt. Hintergrund- und
  Leistungsprofile tragen `labelEn`/`hintEn`.

Offen: nichts aus Welle 3 – Cutter-Modus und Studio, Plugins-Karten und
-einstellungen, Social (Freunde, Anfragen, Gruppen, Räume, Meldungen),
Onboarding, „Neu in dieser Version“, Tastenkürzel, Support-Dialoge,
Schlaf-Timer, Toasts (Lautstärke, Layout, Backup, Startmenü, Plugins),
Discord-Panel, Update-Karte/-Status und Downloads-Panel sind übersetzt.

Zusätzlich zu den Katalogen:

- `renderer/creator-data.js`: `TAB_EN`/`CATEGORY_EN` ergänzen `labelEn`,
  `titleEn`, `infoEn` und `policy.labelEn` an den Cutter-Daten (Kategorienamen
  bleiben Daten, nicht UI-Schlüssel); `creatorText()` in `app.js` wählt sie.
- `renderer/core/social.js`: `UI.de`/`UI.en` liefern `ago`, `expiresIn`,
  `onlineText`, `navBadge` und `reportReasons()`; die Sprache kommt live aus
  `CMI18n.lang()` (ohne i18n bleibt Deutsch, so laufen die Unit-Tests).
- `WHATS_NEW_EN` in `app.js`: englische Release-Notes ab 2.0.0; ältere
  Einträge bleiben deutsch (die Versionen gab es nur auf Deutsch).
- Relativzeiten und Datumsformate nutzen `CMI18n.locale()`, Zufallsnamen und
  Melde-Gründe kommen aus den neuen Sprach-Tabellen.

## Welle 4 – außerhalb des Renderers (erledigt)

- `lib/main-i18n.js` (`window`-frei, `require`bar): eigener Katalog mit 104
  Schlüsseln für alles, was der Hauptprozess selbst zeigt. `mainI18n.setLanguage`
  wird beim Start aus `cleanmusic-config.json` gesetzt; der Renderer schickt die
  Sprache per `bridge.setLanguage` → IPC `language-set` (schreibt sie auch in die
  Config) und aktualisiert Tray und Mini-Player.
- `main.js`: alle Datei-/Speicherdialoge, die Plugin-Überschreib-Abfrage, das
  Tray-Menü, die Windows-Update-Benachrichtigung, Update-Fehlertexte,
  Taskleisten-Tooltips, TV-Kopplungsfehler und die Antworten an den Renderer
  (Spotify-Import, Datei-/Backup-/Cutting-/Lizenzfehler, Künstler, Plugins).
- Beim Schreiben der Lizenz-Notiz für Epidemic Sound/Artlist folgt der Text der
  Sprache; das Credit-Format der Cutting-Dateien bleibt bewusst stabil (wird
  zurückgelesen).
- Mini-Player (`renderer/mini.js`): eigener `TEXT`-Satz, Sprache kommt mit dem
  ersten `mini-state` (`lang`), inklusive Tooltips/aria.
- Handy-Fernbedienung (`renderer/remote/index.html`): `TEXT`-Tabelle im
  Inline-Skript, `data-t`/`data-ta`/`data-tp` für statische Texte; `main.js`
  ersetzt beim Ausliefern `<html lang="de">` durch die aktuelle Sprache.
- Tests: `test/main-i18n.test.js` (Parität, Fallback, Platzhalter), `SMOKE_I18N`
  prüft zusätzlich IPC und `mt('tray.play')` (en → „Play“, zurück → „Abspielen“).

Noch offen: Mobile/TV-eigene Texte (`mobile/src/*`, TV Lite bleibt vorerst
deutsch) sowie Website/Changelog und Chrome-Erweiterung (eigene Entscheidung).

## Offen

- **Sofort umschalten** ohne Neustart: braucht ein Neu-Rendern aller Ansichten
  (`showView`-Pfad) und ist bewusst nicht Teil von Welle 1. Heute: Hinweis + Knopf
  „Jetzt neu starten“ (lädt den Renderer neu, Wiedergabe stoppt).
- **Systemsprache automatisch übernehmen**: `navigator.language` in `init()` als
  Startwert, sobald `settings.language` noch nie gesetzt wurde.
- **Zahlen/Datum**: `number()`/`date()` liegen bereit, werden aber noch kaum genutzt.
- **Inhalte**: Vorlagen-Titel/-Beschreibungen (`playlist-presets.js`) bleiben
  deutsch; die Cutter-Daten (`creator-data.js`) tragen dagegen `labelEn`/
  `titleEn`/`infoEn` (über `TAB_EN`/`CATEGORY_EN`), weil sie direkt in der
  Oberfläche erscheinen. Plugin-Texte kommen vom Plugin und bleiben, wie das
  Plugin sie liefert.
- **Effekt-Namen**: `FX_LABELS_EN` in `app.js` deckt Werkzeugleiste, Einstellungen
  und Effekt-Menü vollständig ab; die Gruppenlabels liefert `PICKER_GROUPS` mit
  `labelEn`/`hintEn`.
- **Übersetzungsqualität**: Begriffe wie „Cutter-Modus“, „Rückblick“, „Mix“ sind
  bewusst als Markenbegriffe übersetzt („Cutter mode“, „Your recap“, „Mix“); bei
  Bedarf in `docs/` festhalten und konsistent halten.
