# Prompts für OpenCode (OC)

Stand 06.12.2026 (0–8b erledigt, 2.12.1 veröffentlicht; offen: 9 Android, 10 Look, 11 Leistung). Jeder Block
ist ein eigener Prompt für **eine** OC-Sitzung – einfach komplett kopieren.

**So benutzen:**
- **Immer nur eine Sitzung gleichzeitig.** Fast alle Prompts ändern `renderer/app.js`, `renderer/styles.css` und
  die i18n-Kataloge – zwei Sitzungen parallel würden sich gegenseitig überschreiben.
- **Prompt 0 zuerst**, damit der aktuelle Stand (2.12-Extras + Radio-Favoriten) sauber committet ist und jedes
  neue Feature auf einer sauberen Basis startet.
- Reihenfolge-Tipp: 0 → 1 → 2 → 3 → danach nach Lust und Laune. 8a/8b (Geräte-Sync) sind die größten Brocken.
- Die Prompts erlauben nur **lokale Commits** – kein Push, kein Tag, kein Release. Das machst du selbst.

---

## 0 · Aktuellen Stand prüfen und committen

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran.

Im Arbeitsordner liegen unkommittete Änderungen für 2.12.0 (package.json bleibt 2.11.0):
- Extras-Paket + Gewinnspiel-Codes (Abschnitt „Extras-Paket + Gewinnspiel-Codes (für 2.12.0“ in AGENTS.md)
- Eigene Favoriten-Liste für Radiosender „Meine Sender“ (Abschnitt „Eigene Favoriten-Liste für Radiosender“)

Aufgabe:
1. `node --check` für alle geänderten/neuen JS-Dateien, dann `npm.cmd run test:unit`.
2. `npm.cmd run smoke` (nur einmal gleichzeitig, kein zweites `electron . --smoke` daneben). Besonders prüfen:
   SMOKE_FAVORITES (jetzt mit radioHint/radioCards/radioList), SMOKE_LYRIC_VIDEO/SMOKE_LYRIC_PICKER/SMOKE_LYRIC_FPS
   (28 Stile), SMOKE_SUPPORTER, SMOKE_I18N, SMOKE_LIBRARY. Ziel: 0 Zeilen mit `_FAIL`.
3. Fehler beheben (Ursache, nicht den Test aufweichen), Tests erneut laufen lassen.
4. Sicherheitscheck vor dem Commit: `git status` + `git diff --stat`. Es dürfen KEINE Klartext-Gewinnspiel-Codes
   (`GW-XXXX-…`) im Repo landen – `renderer/core/gift-codes.js` enthält nur Hashes (prüft test/supporter.test.js).
   Keine Dateien aus `plugins/`, `release/`, `node_modules/`, keine Secrets.
5. Wenn alles grün ist: lokal committen (zwei Commits sind ok: „2.12: Extras-Paket und Gewinnspiel-Codes“ und
   „2.12: eigene Favoriten-Liste für Radiosender“). Kein Push, kein Tag, kein Release, package.json nicht ändern.
6. Zum Schluss kurz berichten: Testergebnisse (Zahlen), was du behoben hast, Commit-Hashes.
```

---

## 1 · Artists folgen + „Neu von deinen Artists“

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran. package.json bleibt auf der aktuellen
Version; neue Texte kommen in WHATS_NEW/WHATS_NEW_EN der nächsten unveröffentlichten Version (derzeit '2.12.0').

Feature: Man kann Artists folgen und sieht neue Veröffentlichungen gefolgter Artists.

1. Reine Logik `renderer/core/follow.js` (`window.CMFollow`, vor app.js laden, auch in
   `mobile/scripts/build-web.js` eintragen) + `test/follow.test.js` (in `test:unit` aufnehmen):
   - Zustand `{ artists: [{ id (Deezer-ID), name, picture, followedAt }], seen: {albumId: at}, lastCheck, cursor }`,
     `normalize`, `toggle`, `isFollowing`, max. 200 Artists.
   - `newReleases(state, releases, now)`: nur Releases mit Datum nach `followedAt` und höchstens 90 Tage alt,
     Duplikate über Album-ID raus, sortiert nach Datum (neueste zuerst).
   - `checkPlan(state, now)`: alle 12 h, je Lauf höchstens 20 Artists reihum (`cursor`), nie im Smoke automatisch.
   - `merge` für den Backup-Import (ergänzt nur).
2. Persist-Schlüssel `cleanmusic.follow.v1` in `renderer/core/persist.js` + Eintrag in `SHAPES`
   (`renderer/core/migrations.js`). Im Backup enthalten (`backupPayload`/`mergeBackup`).
3. `main.js` IPC `artist-releases` (nur `api.deezer.com`, `artist/<id>/albums?limit=50`, volles `release_date`,
   `record_type` album/single/ep, Cover nur https, numerische IDs, Fehler freundlich wie bei `artist-page`),
   `preload.js` `artistReleases`. Dieselbe Funktion in `mobile/src/native.js` (CapacitorHttp, gleiche Allowlist)
   und `web/bridge.js` (JSONP wie `artistPage`). Höchstens 3 Anfragen gleichzeitig.
4. UI in `renderer/app.js`:
   - „Folgen“/„Gefolgt ✓“-Knopf im Kopf der Künstlerseite (`openArtist`/`#view-artist`), auch im Kontextmenü
     eines Titels („Artist folgen“).
   - Startseiten-Abschnitt „Neu von deinen Artists“ (nur wenn es Treffer gibt): Karten mit Cover, Titel, Artist,
     Datum, Typ (Album/Single/EP); Klick öffnet die Titelliste über den bestehenden Album-Weg (`deezer:<id>`),
     Abspielen/Warteschlange wie bei Alben.
   - Liste der gefolgten Artists mit „Entfolgen“ (z. B. auf der Seite unter Bibliothek oder als Abschnitt in der
     Künstler-/Bibliotheksansicht – such dir den passendsten Platz, kein neuer Seitenleisten-Eintrag nötig).
   - Optionale Windows-Benachrichtigung bei neuen Releases: Einstellung `followNotify` (Standard AUS), höchstens
     eine Sammelmeldung je Prüfung, nie im Smoke.
5. i18n: alle Texte in `renderer/i18n/de.js` UND `en.js`.
6. Smoke `SMOKE_FOLLOW` mit Stub-Daten (keine echten Netzwerkabfragen nötig): folgen, Release erscheint auf der
   Startseite, Entfolgen entfernt ihn, Zustand übersteht Neurendern.
7. Doku: README (Abschnitt Künstlerseiten), AGENTS.md (neuer Absatz + Eintrag unter „Aufbau“), WHATS_NEW de/en.
8. Tests: `node --check` (geänderte Dateien), `npm.cmd run test:unit`, `npm.cmd run smoke` → 0 `_FAIL`.
9. Wenn grün: lokal committen. Kein Push, kein Tag. Kurzer Bericht am Ende.
```

---

## 2 · Radio-Verlauf („Gerade im Radio gelaufen“)

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran. package.json bleibt; Texte in
WHATS_NEW/WHATS_NEW_EN der nächsten unveröffentlichten Version (derzeit '2.12.0').

Feature: CleanMusic merkt sich, welche Songs auf Radiosendern liefen, damit man sie später findet.

Grundlage: ICY-Metadaten gibt es schon (`lib/icy.js`, main.js IPC `radio-now-playing`, app.js `state.radioMeta`,
`refreshRadioMeta`, Poll alle 20 s; `addNowPlaying`/`findRequestTrack` suchen den laufenden Titel).
Sender-Favoriten liegen seit 2.12 unter Radio → „Meine Sender“ (`#radio-favs`, `renderRadioFavs`).

1. Reine Logik `renderer/core/radiolog.js` (`window.CMRadioLog`, vor app.js, auch in
   `mobile/scripts/build-web.js`) + `test/radiolog.test.js` (in `test:unit`):
   `add(log, station, song, now)` (gleicher Song direkt hintereinander zählt einmal), je Sender max. 50, max. 30
   Sender, Einträge älter als 7 Tage fallen raus, `recent(log, limit)` über alle Sender, `forStation`, `clear`.
2. Persist-Schlüssel `cleanmusic.radiolog.v1` in `persist.js` + `SHAPES` in `migrations.js` (nicht im Backup).
3. In `refreshRadioMeta`: jeden neuen Song (Titel + Artist vorhanden) eintragen, wenn die Einstellung
   `radioLog` an ist (Standard AN).
4. UI: In der Radio-Ansicht unter „Meine Sender“ ein Abschnitt „Gerade im Radio gelaufen“ (letzte 20 über alle
   Sender: Titel – Artist · Sender · Uhrzeit). Je Zeile: ＋ (sucht den Titel über `findRequestTrack` und öffnet das
   Playlist-Menü wie `addNowPlaying`), ▶ (spielt den gefundenen Titel/Vorschau), Suche. Knopf „Verlauf leeren“
   mit Rückfrage. Optional: kleine Uhr-Taste an Sender-Karten, die den Verlauf genau dieses Senders zeigt.
   Ohne ICY (Web-App) bleibt der Abschnitt ausgeblendet. Schalter `radioLog` in Einstellungen → Wiedergabe.
5. i18n de + en, CSS nur über Theme-Variablen.
6. Smoke: `SMOKE_RADIO_META`/`radioMetaDemo` erweitern – zwei Songs landen im Verlauf, Doppelte nicht, Abschnitt
   zeigt sie, Leeren funktioniert, Zustand wird danach wiederhergestellt.
7. Doku: README (Radio), AGENTS.md (Absatz + „Aufbau“), WHATS_NEW de/en.
8. Tests: `node --check`, `npm.cmd run test:unit`, `npm.cmd run smoke` → 0 `_FAIL`.
9. Wenn grün: lokal committen. Kein Push, kein Tag. Kurzer Bericht.
```

---

## 3 · Kleines Paket: Slowed/Sped up, Playlist-Export, Fokus-Timer

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran. package.json bleibt; Texte in
WHATS_NEW/WHATS_NEW_EN der nächsten unveröffentlichten Version (derzeit '2.12.0').

Drei kleine Features in einer Sitzung, jedes mit reiner Logik + Unit-Test:

A) Tempo für Musik („Slowed“/„Sped up“)
- Stufen 0,8 · 0,9 · 1,0 · 1,1 · 1,25. Einstellung „Tonhöhe mitziehen“ (Standard an = `preservesPitch = false`,
  klingt wie Slowed/Nightcore; aus = nur schneller/langsamer). In `SETTINGS_DEFAULTS` (`musicRate: 1`,
  `musicRatePitch: true`) und `BACKUP_SETTINGS`.
- Reine Regel in `renderer/audio/playback.js` (`rateFor(item, settings, context)`): Radio immer 1 (live),
  Podcasts behalten ihr eigenes Tempo (`applyPodcastMode`), Gast in „Gemeinsam hören“ immer 1. Test in
  `test/playback.test.js`.
- Überall anwenden, wo ein Titel startet (inkl. Crossfade-Geist/Vorladen). Knopf im Player (Menü oder kleines
  Badge „0,8×“), Eintrag in der Befehlspalette, Anzeige im Vollbild.
- Nur Wiedergabe – nichts wird gespeichert oder exportiert.

B) Playlist-Export
- Reine Formatierung `renderer/core/export.js` (`window.CMExport`, vor app.js, auch `mobile/scripts/build-web.js`)
  + `test/export.test.js`: M3U8 (`#EXTM3U`, `#EXTINF`; lokale Dateien mit Pfad, Einträge mit Web-Link als URL,
  Rest als Kommentar), CSV (UTF-8 mit BOM, Spalten Titel/Artist/Album/Dauer/Quelle/Link, korrektes Quoting),
  JSON (nur `storable`-Felder). Keine ablaufenden Vorschau-URLs exportieren.
- Knopf „Exportieren“ im Playlist-Kopf (`data-pl-action="export"`) und bei den Favoriten; Format-Auswahl im Dialog.
- `main.js` IPC `playlist-export` mit Speichern-Dialog, nur Endungen .m3u8/.csv/.json, Inhalt max. 5 MB,
  schreibt nur an den gewählten Pfad; `preload.js` `playlistExport`. Web-App: Download (wie `backupSave` in
  `web/bridge.js`), Mobile: wie das Backup.

C) Fokus-Timer (Pomodoro)
- Reine Logik `renderer/core/focus.js` + `test/focus.test.js`: Phasen 25 min Fokus / 5 min Pause, nach 4 Runden
  15 min; eigene Längen 5–90 min; `next`, `remaining`, `phaseAt`.
- In Pausen Musik leiser (Faktor 0,3) oder pausieren (Einstellung); sanft über denselben Weg wie der Schlaf-Timer
  (`sleepFade` → eigener Faktor in `applyVolume`, `CMVolume.gain`). Kurzer, leiser Ton beim Phasenwechsel
  (relativ zur Musiklautstärke, stumm bei Mute).
- Start/Stopp im Schlaf-Timer-Menü und in der Befehlspalette, Restzeit sichtbar in der Player-Leiste.
  Nicht über einen Neustart gespeichert.

Für alle: i18n de + en, CSS über Theme-Variablen, `SHORTCUTS` pflegen falls neue Kürzel. Smoke-Prüfungen
`SMOKE_RATE` (Rate am Audio-Element, Radio bleibt 1), `SMOKE_EXPORT` (IPC schreibt in einen Wegwerf-Ordner,
Inhalt stimmt), `SMOKE_FOCUS` (mit verkürzten Zeiten: Phasenwechsel, Lautstärke-Faktor, Stopp).
Doku: README, AGENTS.md (Absätze + „Aufbau“), WHATS_NEW de/en.
Tests: `node --check`, `npm.cmd run test:unit`, `npm.cmd run smoke` → 0 `_FAIL`. Wenn grün: lokal committen
(gern drei Commits). Kein Push, kein Tag. Kurzer Bericht.
```

---

## 4 · Entspannen-Paket: Musik-Wecker + Hintergrund-Geräusche

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran. package.json bleibt; Texte in
WHATS_NEW/WHATS_NEW_EN der nächsten unveröffentlichten Version (derzeit '2.12.0').

A) Musik-Wecker
- Reine Logik `renderer/core/alarm.js` + `test/alarm.test.js`: Weckzeiten mit Wochentagen, nächster Termin
  (Ortszeit, Sommerzeit beachten), Schlummern 5/10 min, Einblenden 30–120 s.
- Ziel: ein Sender aus „Meine Sender“, eine Playlist, ein Mix oder Favoriten gemischt.
- Persist `cleanmusic.alarm.v1` (+ `SHAPES`). Ehrlicher Hinweis in der UI: Der Wecker klingelt nur, wenn
  CleanMusic läuft (auch im Infobereich/Tray). Optional „PC bis zum Wecker wach halten“ über Electron
  `powerSaveBlocker` (Standard AUS, IPC `alarm-keep-awake`, nach Klingeln/Abbruch sofort freigeben). Keine
  Windows-Aufgabenplanung, keine Weck-Timer.
- Beim Klingeln: Fenster nach vorn, Musik startet leise und wird über einen eigenen Faktor in `applyVolume`
  lauter (wie `sleepFade`), Karte mit „Schlummern“ / „Aus“. Nie im Smoke echt klingeln (Datums-Haken wie
  `wrappedClock`).
- Platz in der UI: Schlaf-Timer-Menü bzw. eigenes kleines Panel, Eintrag in der Befehlspalette.

B) Hintergrund-Geräusche
- Komplett selbst erzeugt per Web Audio, KEINE Audiodateien, keine Downloads: Rauschen (weiß/rosa/braun),
  Regen, Kaminknistern, Wellen, Wind. Eigener AudioContext getrennt von der Audio-Kette in
  `renderer/visualizer.js` (die darf nie suspendiert werden – der Geräusch-Context schon, wenn alles aus ist).
- Mehrere gleichzeitig mischbar, je eigener Regler; Gesamtlautstärke folgt Mute; der Schlaf-Timer blendet die
  Geräusche mit aus. Einstellungen in `cleanmusic.ambient.v1` (+ `SHAPES`) oder Settings.
- Panel über ein Symbol in der Player-Leiste + Befehlspalette. Läuft auch auf Mobile/Web (TV Lite nicht).
- Reine Teile (Presets, Pegel-Mathematik) in `renderer/core/ambient.js` + Test.

i18n de + en, CSS über Theme-Variablen. Smoke `SMOKE_ALARM` (Termin-Berechnung, Auslösen per Haken, Einblenden,
Schlummern, Aus, powerSaveBlocker wieder frei) und `SMOKE_AMBIENT` (an → Signal > 0, aus → Context gestoppt).
Doku: README, AGENTS.md, WHATS_NEW de/en. Tests: `node --check`, `npm.cmd run test:unit`, `npm.cmd run smoke`
→ 0 `_FAIL`. Wenn grün: lokal committen. Kein Push, kein Tag. Kurzer Bericht.
```

---

## 5 · Karaoke-Modus

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran – besonders die Hinweise zur Audio-Kette
in `renderer/visualizer.js` (nach `createMediaElementSource` trägt die Kette den Ton, AudioContext nie
suspendieren, Lautstärke über `setOutput`). package.json bleibt; Texte in WHATS_NEW/WHATS_NEW_EN der nächsten
unveröffentlichten Version (derzeit '2.12.0').

Feature: Gesang leiser machen + großer Songtext zum Mitsingen.
1. `renderer/visualizer.js`: `setKaraoke(on, amount)` – Mitte-Auslöschung über ChannelSplitter/Merger
   (L−R entfernt, was in beiden Kanälen gleich ist), dazu den Bass unter ~150 Hz aus dem Original
   beimischen, damit es nicht dünn klingt; `amount` 0–1 blendet weich zwischen Original und Karaoke.
   Einschalten baut die Audio-Kette, falls sie noch nicht existiert (wie EQ). Bestehende Wege für fremde
   Herkunft/Weiterleitungen (`followMediaRedirect`, `pullMediaRedirect`) nicht kaputt machen.
2. Reine Parameter/Regeln (z. B. wann Karaoke erlaubt ist, Mono-Erkennung → Hinweis „klappt bei diesem Titel
   nicht“) in einer kleinen reinen Datei mit Unit-Test.
3. UI: Schalter in Einstellungen → Klang (mit ehrlichem Hinweis „klappt je nach Abmischung nur teilweise“),
   Werkzeug im Vollbild-Songtext (`data-ly-tool="karaoke"`), Regler für die Stärke. Ist Karaoke an und ein
   synchroner Songtext da, Songtext-Effekt „karaoke“ vorschlagen (nicht erzwingen).
4. Nicht für Radio sperren, aber bei Mono-Quellen nichts kaputt machen.
5. i18n de + en. Smoke `SMOKE_KARAOKE` mit lokalen WAV-Dateien über http (wie `SMOKE_REDIRECT`): Ton gleich auf
   L und R → mit Karaoke fast still; Ton nur links → bleibt hörbar; aus → wieder Original; Lautstärke/Mute
   funktionieren weiter.
6. Doku: README, AGENTS.md, WHATS_NEW de/en. Tests: `node --check`, `npm.cmd run test:unit`,
   `npm.cmd run smoke` → 0 `_FAIL`. Wenn grün: lokal committen. Kein Push, kein Tag. Kurzer Bericht.
```

---

## 6 · Party-Modus per QR (Gäste wünschen sich Songs)

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran. package.json bleibt; Texte in
WHATS_NEW/WHATS_NEW_EN der nächsten unveröffentlichten Version (derzeit '2.12.0').

Feature: Gäste im selben WLAN scannen einen QR-Code und wünschen sich Songs – ohne App, ohne Konto.
Grundlage: Handy-Fernbedienung in `main.js` (HTTP-Server, nur privates IPv4/Loopback, `Host`-Prüfung,
24-Byte-Schlüssel, 20 Anfragen/s/IP, `renderer/remote/`) und Songwünsche in `renderer/app.js` (Abschnitt
„Song requests“, Einträge mit `requestedBy`).

1. Eigene Gast-Rolle mit eigenem Schlüssel, der bei jedem Party-Start neu erzeugt wird und beim Beenden
   ungültig ist. Der Gast-Schlüssel erlaubt NUR: Jetzt läuft ansehen, suchen (`/api/search`), Wunsch senden,
   eigene Wünsche ansehen. Keine Steuerung, keine Lautstärke, keine Warteschlange bearbeiten. Der normale
   Fernbedienungs-Schlüssel bleibt unverändert.
2. Gast-Seite (eigene Seite oder Modus in `renderer/remote/`): Name eingeben (max. 24 Zeichen, Prüfung mit
   `checkName` aus `lib/social-names.js`), Suche, Wunsch senden, Status meiner Wünsche (wartet/angenommen/
   abgelehnt/läuft gerade). de + en wie die Fernbedienung.
3. Host-Panel „Party“: Start/Stopp, QR-Code (Paket `qrcode`, URL mit LAN-IP), Liste offener Wünsche mit ✓/✕,
   Option „Automatisch annehmen“, optional „Nur stream-sichere Titel“ (`streamSafe()`).
   Grenzen: max. 30 Gäste, max. 3 offene Wünsche je Gast, 1 Wunsch je 30 s, Duplikate abgelehnt.
   Angenommene Wünsche laufen über den bestehenden Songwunsch-Weg (`requestedBy` = Gastname).
4. Standardmäßig aus. Reine Regeln (Limits, Status, Duplikate) in `renderer/core/party.js` + Unit-Test.
5. i18n de + en. Smoke `SMOKE_PARTY`: Gast-Schlüssel darf nur Party-Endpunkte, Host-Schlüssel unberührt,
   Limits greifen, Annehmen/Ablehnen, fremder Host → 403, nach Stopp ist der Gast-Schlüssel ungültig,
   Port danach frei.
6. Doku: README, LEGAL.md falls nötig (lokal, keine Daten ins Internet), AGENTS.md, WHATS_NEW de/en.
   Tests: `node --check`, `npm.cmd run test:unit`, `npm.cmd run smoke` → 0 `_FAIL`. Wenn grün: lokal
   committen. Kein Push, kein Tag. Kurzer Bericht.
```

---

## 7 · ListenBrainz-Scrobbling (optional, Standard aus)

```text
Lies zuerst AGENTS.md (Regeln, Aufbau, Testen) und halte dich daran. Lege KEIN Konto und keinen Token an –
der Nutzer trägt seinen eigenen ein. package.json bleibt; Texte in WHATS_NEW/WHATS_NEW_EN der nächsten
unveröffentlichten Version (derzeit '2.12.0').

Feature: Hörverlauf optional an ListenBrainz (offene Alternative zu Last.fm) senden.
1. Reine Regeln `renderer/core/scrobble.js` + `test/scrobble.test.js`: ein Titel zählt nach 50 % oder 4 min
   (Titel mindestens 30 s lang); nicht für Radio, Podcasts und 30-s-Vorschauen; Felder nur Titel/Artist/Album/
   Dauer (keine Pfade, keine URLs); Offline-Puffer max. 500, Wiederholung mit Backoff, 429 respektieren.
2. `main.js`: Token per `safeStorage` speichern (wie `social-main.js`; ohne sicheren Speicher kein Scrobbling),
   IPC `listenbrainz` nur mit `set-token`/`validate`/`submit`/`status`/`clear`; Netzwerk nur zu
   `api.listenbrainz.org`, `redirect: 'error'`. Im Smoke ein lokaler Fake-Server statt der echten Adresse.
   `preload.js` `listenbrainz(action, data)`.
3. UI: Einstellungen → Verbindungen, Panel „ListenBrainz“: Token-Feld, „Prüfen“ (zeigt den Benutzernamen),
   Schalter an/aus (Standard AUS), Zähler „X gesendet · Y warten“, „Trennen“ löscht den Token.
   Klarer Datenschutz-Hinweis, was gesendet wird.
4. i18n de + en. Smoke `SMOKE_LISTENBRAINZ` gegen den Fake-Server: Token prüfen, Scrobble nach 50 %, kein
   Scrobble bei Radio/Vorschau, Puffer bei Fehler, Trennen.
5. Doku: README, LEGAL.md (Datenweitergabe nur wenn eingeschaltet), Datenschutz-Abschnitt falls vorhanden,
   AGENTS.md, WHATS_NEW de/en. Tests: `node --check`, `npm.cmd run test:unit`, `npm.cmd run smoke` → 0 `_FAIL`.
   Wenn grün: lokal committen. Kein Push, kein Tag. Kurzer Bericht.
```

---

## 8a · Geräte-Sync Phase 2 (App-Kern)

```text
Lies zuerst AGENTS.md (Abschnitt „Geräte koppeln & Abgleich – Phase 1 Server“) und `docs/PLAN-SYNC.md`
komplett, besonders „Schlüssel“, „Datenmodell für den Abgleich“, „Formate, die App und Server teilen
(verbindlich für Phase 2)“ und „Phasen“. Halte dich an alle Regeln in AGENTS.md.

Aufgabe: NUR Phase 2 („Kern“) – keine UI, kein Netzwerk, keine Server-Änderung, kein Deploy.
1. `renderer/core/sync.js` (`window.CMSync`, vor app.js laden, auch in `mobile/scripts/build-web.js`), nutzt
   `lib/sync-protocol.js` (`isNewer`, `cleanRecord`, `LIMITS`, Code-Helfer) und WebCrypto:
   Schlüssel ableiten (HKDF wie im Plan), Datensätze ver-/entschlüsseln (AES-GCM), Datenschlüssel mit dem
   Kopplungs- bzw. Notfall-Code verpacken/auspacken, Diff (was seit dem letzten Abgleich lokal geändert wurde),
   Zusammenführen (neuester gewinnt, Geräte-ID als Gleichstand-Regel), Stats als Summe statt Überschreiben,
   Grabsteine für Gelöschtes.
2. `test/sync.test.js` (in `test:unit`): Krypto-Rundlauf, falscher Code schlägt fehl, Kopplung, Diff,
   Zusammenführen in beide Richtungen, Stats-Summe, Grabsteine, Grenzen (Größe je Datensatz).
3. Abschnitt „Phasen“ in `docs/PLAN-SYNC.md` und AGENTS.md aktualisieren (Phase 2 ✅ mit Datum).
4. Tests: `node --check`, `npm.cmd run test:unit` (grün), zusätzlich `npm run test:server` darf nicht brechen.
5. Wenn grün: lokal committen. Kein Push, kein Tag, KEIN Deploy. Kurzer Bericht.
```

## 8b · Geräte-Sync Phase 3 (Desktop) – erst nach 8a

```text
Lies zuerst AGENTS.md und `docs/PLAN-SYNC.md`; Phase 2 (`renderer/core/sync.js`) ist fertig.
Aufgabe: NUR Phase 3 („Desktop“). Kein Deploy des Workers (macht nur der Betreiber), keine Datenschutzseite
live schalten.

1. IPC im Hauptprozess für die `/v1/sync/*`-Endpunkte (nur die Endpunktliste aus `lib/sync-protocol.js`, nur
   die eingetragene Social-Adresse, Bearer-Token je Gerät sicher gespeichert per `safeStorage`).
2. Panel „Geräte & Abgleich“ (Einstellungen → Verbindungen oder System): Abgleich einschalten (zeigt den
   Notfall-Code einmal, mit Kopieren und Hinweis „gut aufheben“), „Gerät hinzufügen“ mit QR-Code (Paket
   `qrcode`, Link `https://bellocccyt.github.io/cleanmusic/k/#K1-…`) und abtippbarem Code, Code eingeben,
   Geräteliste mit Entfernen, Notfall-Code erneuern, Abmelden, Alles löschen (Rückfrage).
3. Deep Link `cleanmusic://sync?c=K1-…` in `parseDeepLink` (nur Code-Format) → Rückfrage → koppeln.
4. Abgleich-Ablauf wie im Plan („Wann wird abgeglichen“): Favoriten, Playlists, Ordner, Einstellungen, Stats …
   Kennt der Server Sync noch nicht (404/„unbekannt“), blendet die App den Teil weich aus mit Hinweis
   „Dieser Server kennt den Abgleich noch nicht“ – wie bei Raum-Einladungen.
5. i18n de + en. Smoke `SMOKE_SYNC` gegen einen Fake-Server (wie `createFakeServer` in `social-main.js`):
   zwei Profile koppeln, Favorit, Playlist, Löschen und eine Einstellung gleichen sich ab; falscher Code;
   Gerät entfernen.
6. Doku: README, LEGAL.md, AGENTS.md, `docs/PLAN-SYNC.md` (Phase 3 ✅), WHATS_NEW de/en.
   Tests: `node --check`, `npm.cmd run test:unit`, `npm.cmd run smoke` → 0 `_FAIL`.
7. Wenn grün: lokal committen. Kein Push, kein Tag, kein Deploy. Kurzer Bericht.
```

---

**Reihenfolge für 9–11:** 9 (Android) zuerst – es ändert fast nur `mobile/`. 10 (Look) und 11 (Leistung) ändern
beide `renderer/styles.css`/`renderer/app.js`: **nie gleichzeitig**, am besten 11 vor 10 (dann misst der Look
gleich gegen saubere Zahlen).

**Lehre aus 2.12.0:** Der Quell-Smoke findet keine Dateien, die im Paket fehlen. Vor jedem Desktop-Tag deshalb
zusätzlich `npm.cmd run build:win` und `release\win-unpacked\CleanMusic.exe --smoke` (Log in
`%TEMP%\cleanmusic-smoke.log`, `FAILS=0`). `test/build-files.test.js` prüft `build.files` schon in `test:unit`.

---

## 9 · Android-Release mobile-1.2.0 (Abgleich + 2.12 aufs Handy)

```text
Lies zuerst AGENTS.md (Abschnitte „Mobile“ und „Geräte-Sync Phase 4 – Android + Web“), `mobile/README.md`
(„Release veröffentlichen“, „Signierung“) und `docs/PLAN-MOBILE.md`. Halte dich an alle Regeln in AGENTS.md.

Stand: Desktop 2.12.1 ist veröffentlicht, der Social-Worker mit `/v1/sync/*` ist live. Das letzte Android-Release
ist `mobile-1.1.4` (versionCode 6). Seitdem sind Geräte-Sync Phase 4 (`SecureStorePlugin`, Deep Links
`cleanmusic://…` über `MainActivity`/`window.CMCleanDeepLink`, `renderer/core/sync-client.js`) und alle
2.12-Funktionen im gemeinsamen `renderer/` dazugekommen.

Aufgabe: Android-Release mobile-1.2.0 vorbereiten – NICHT veröffentlichen.
1. `npm.cmd run smoke:mobile` → 0 `SMOKE_MOBILE_FAIL` (baut `mobile/www` vorher neu).
2. 2.12-Funktionen auf dem Handy durchgehen (Browser-Vorschau `?layout=mobile` bzw. Smoke): Was es ohne
   Android-Brücke nicht gibt (Party-Modus, ListenBrainz, Playlist-Export, „PC wach halten“, App-Symbole,
   Startmenü, Mini-Player), muss ausgeblendet sein oder ehrlich „nicht verfügbar“ sagen – keine toten Knöpfe,
   keine Fehler in der Konsole. Was laufen soll (Abgleich, Tempo, Karaoke, Fokus-Timer, Hintergrund-Geräusche,
   Radio-Verlauf/„Meine Sender“, Artists folgen, Winter-Paket, Gewinnspiel-Codes), kurz prüfen. Lücken beheben,
   ohne Desktop-Verhalten zu ändern; `smoke:mobile` bei Bedarf um Prüfungen ergänzen.
3. Version an drei Stellen: `mobile/package.json` → 1.2.0, `mobile/android/app/build.gradle` →
   `versionName "mobile-1.2.0"`, `versionCode 7`, `MOBILE_VERSION` in `mobile/src/native.js`.
4. `cd mobile; npm run build:release`. Der Signierschlüssel liegt in
   `%USERPROFILE%\.cleanmusic\keystore.properties`. Fehlt er: abbrechen und berichten. Niemals einen neuen
   Schlüssel erzeugen (ein anderer Schlüssel bricht alle Updates) und nie `.jks`/`.properties`/`.apk`
   committen. Ergebnis: `mobile/release-assets/CleanMusic-Android-1.2.0.apk` mit Größe und SHA-256.
5. Release-Notes `docs/releases/mobile-1.2.0.md` im Stil von `docs/releases/mobile-1.1.4.md`: Geräte & Abgleich
   (QR/Code koppeln, Ende-zu-Ende, Notfall-Code, Link zu
   https://bellocccyt.github.io/cleanmusic/privacy/social/#abgleich), die 2.12-Neuerungen, die es auf dem Handy
   gibt, die SHA-256 der APK.
6. AGENTS.md (Mobile-Abschnitt: `mobile-1.2.0`) und `mobile/README.md` aktualisieren.
7. Tests: `node --check` für geänderte JS-Dateien, `npm.cmd run test:unit`, `npm.cmd run smoke:mobile`.
8. Wenn grün: lokal committen. Kein Push, kein Tag, KEIN Release. Im Bericht: Testergebnisse, Größe und
   SHA-256 der APK und genau diesen Befehl für mich (nicht selbst ausführen):
   gh release create mobile-1.2.0 mobile/release-assets/CleanMusic-Android-1.2.0.apk --title "CleanMusic Android 1.2.0" --notes-file docs/releases/mobile-1.2.0.md --latest=false
   (`--latest=false` ist Pflicht, sonst findet der Desktop-Updater keine Desktop-Version mehr.)
```

---

## 10 · Neuer Look für die ganze App (Feinschliff, keine neuen Funktionen)

```text
Lies zuerst AGENTS.md (besonders: Themes über CSS-Variablen, `html[data-layout]`, `html[data-perf]`,
`html[data-player]`, `html[data-nav]`, `html[data-skin]`, Mobile/Web-App, i18n) und halte dich an alle Regeln.

Ziel: CleanMusic soll überall einheitlich, ruhig und modern wirken – gleiche Abstände, Rundungen, Schatten,
Schriftgrößen, Knöpfe, Karten, Listenzeilen und Übergänge. Es ist ein Feinschliff des bestehenden Designs,
kein Umbau: keine neuen Funktionen, keine geänderten Abläufe, Farben weiter nur aus den Themes.

Regeln:
- Farben nur über die Theme-Variablen aus `renderer/themes.js` (inkl. `--*-rgb`), nie fest (Ausnahmen wie
  bisher: Vollbild-Player, Markenfarben). Jedes Theme – hell und dunkel – muss lesbar bleiben: Fließtext
  ≥ 4,5:1 Kontrast, große Schrift/Symbole ≥ 3:1.
- IDs und Klassen, die `renderer/app.js`, `mobile/`, `web/` oder die Smoke-Tests nutzen, nicht umbenennen oder
  entfernen (vorher per Suche prüfen). Lieber Regeln ändern als Markup.
- Nicht anfassen: `renderer/lyric-stage.css` (Motion-Songtexte), `renderer/wrapped.css`, Audio-Kette,
  Lautstärke, Downloads, Nutzerdaten.
- Muss weiter stimmen: `html[data-layout='simple']`, `html[data-perf='saver']` (keine teuren Blur-/Schatten-
  Effekte), `prefers-reduced-motion`, schwebender und fester Player, Navigation links und oben, Player-Skins,
  `mobile/src/mobile.css` (Handy, 44-px-Ziele), `web/web.css` (Web-App), englische Texte (länger als deutsche).
- Keine neuen Web-Schriften; falls doch, nur lokal als woff2 mit Lizenzdatei und Eintrag in
  THIRD-PARTY-NOTICES.md. Sichtbarer Fokus (`:focus-visible`) an allen bedienbaren Elementen.

Vorgehen in zwei Commits:
1. Werkzeug + Tokens: `tools/shoot-app.js` (Electron, Wegwerf-Profil, Muster `tools/shoot-lyric.js`; mit
   Beispieldaten in Favoriten/Playlist/Verlauf) macht Screenshots der Hauptansichten – Start, Suche mit
   Treffern, Favoriten, Playlist, Radio, Mixes, Einstellungen (Darstellung), Warteschlange offen, ein Dialog,
   Vollbild – in 1440×900 und 430×900, je in drei Themes (Standard-Dunkel, ein helles, ein buntes). Bilder
   „vorher“ nach `docs/images/look/before/`. Dann Design-Tokens als CSS-Variablen oben in
   `renderer/styles.css`: Abstands-Skala, Radien, Schatten-Stufen, Schriftgrößen/-gewichte, Dauer/Kurven für
   Übergänge – noch ohne sichtbare Änderung.
2. Umsetzung: die Tokens Schritt für Schritt anwenden – Knöpfe (primär/sekundär/Symbol), Eingabefelder,
   Karten, Song-Zeilen, Abschnitts-Überschriften, Seitenleiste, obere Leiste, Player-Leiste, Menüs/Dialoge,
   Toasts, Einstellungs-Panels, leere Zustände. Doppelte/widersprüchliche Regeln zusammenführen statt neue
   obendrauf zu legen. Danach dieselben Screenshots nach `docs/images/look/after/`.

Tests: `npm.cmd run test:unit`, `npm.cmd run smoke` (0 `_FAIL`), `npm.cmd run smoke:mobile`,
`npm.cmd run build:web`. Wenn grün: lokal committen (zwei Commits). Kein Push, kein Tag. Im Bericht: was sich
geändert hat, welche Ansichten/Themes besonders, Kontrast-Stichproben, Pfade der Vorher/Nachher-Bilder.
`WHATS_NEW` erst, wenn ich den Look abgenommen habe.
```

---

## 11 · Leistung: messen, die größten Bremsen lösen, wieder messen

```text
Lies zuerst AGENTS.md und halte dich an alle Regeln. Bestehendes zur Leistung: `PERFORMANCE_PROFILES` und
`html[data-perf]` (Vollbild), `SMOKE_PERF`, `SMOKE_LYRIC_FPS`, Drosselung in `renderer/visualizer.js` und
`renderer/live-bg.js`. Größen: `renderer/app.js` ≈ 34.000 Zeilen/1,4 MB, `main.js` ≈ 14.000 Zeilen,
`renderer/styles.css` ≈ 11.000 Zeilen.

Regel Nr. 1: Erst messen, dann ändern. Jede Änderung braucht eine gemessene Verbesserung, sonst fliegt sie
wieder raus. Kein Verhalten ändern, keine Funktionen entfernen, Audio-Kette, Lautstärke, Downloads und
Nutzerdaten bleiben unberührt. Das unsichtbare Smoke-Fenster bekommt zeitweise keine Frames – fps und
Ruckeln deshalb in einem sichtbaren Fenster messen.

1. Messwerkzeug: `tools/perf-app.js` (Electron, Wegwerf-Profil, sichtbares Fenster) und `performance.mark`
   an den wichtigen Stellen von `init()` in app.js. Gemessen wird, jeweils 3 Läufe, Median:
   - Start: Prozessstart → Fenster sichtbar → Renderer geladen → Startseite bedienbar. Auch gepackt:
     `npm.cmd run build:win`, dann `release\win-unpacked\CleanMusic.exe`.
   - Lange Aufgaben (> 50 ms, `PerformanceObserver('longtask')`) beim Start und beim Wechsel in jede
     Hauptansicht.
   - Große Bibliothek: Beispielprofil mit 2.000 Favoriten, 50 Playlists à 200 Titel und 5.000
     Verlaufseinträgen – Renderzeit von Favoriten, Playlist, Verlauf, Suche in der Bibliothek, Scrollen (fps).
   - Speicher und CPU (`app.getAppMetrics()`): nach dem Start, nach allen Ansichten, mit laufender Musik
     30 s sichtbar, 30 s minimiert/verborgen. Laufen im Hintergrund Timer/Zeichenschleifen, die nichts
     anzeigen (Social-Poll, Live-Hintergrund, Visualizer, Uhr, Songtext)?
   - Hauptprozess: synchrone Dateizugriffe und schwere `require` beim Start, häufige `readConfig()`-Aufrufe.
   Ergebnis als Tabelle „vorher“ in `docs/notes/PERF-2.12.md`.
2. Die 3–5 größten Bremsen beheben – nur was die Messung zeigt. Typische Kandidaten: schwere Module erst
   bei Bedarf laden, Arbeit beim Start nach hinten schieben (`requestIdleCallback`), lange Listen nur
   sichtbar rendern bzw. in Häppchen, unnötiges Neuzeichnen ganzer Ansichten, Timer bei verborgenem Fenster
   pausieren, wiederholtes Lesen derselben Datei/desselben `localStorage`-Werts zwischenspeichern.
   Die TDZ-Regel aus AGENTS.md beachten (oben verwendete Namen müssen oben deklariert sein).
3. Wieder messen: Tabelle „nachher“ mit Differenz je Wert in `docs/notes/PERF-2.12.md`. Dazu eine
   Zeile `SMOKE_TIMING` (Start, längste Aufgabe) im normalen Smoke, damit Rückschritte künftig auffallen –
   nur protokollieren, nicht als Fehler werten.

Tests: `node --check`, `npm.cmd run test:unit`, `npm.cmd run smoke` (0 `_FAIL`), `npm.cmd run smoke:mobile`,
und für die gepackte Version `release\win-unpacked\CleanMusic.exe --smoke` (Log `%TEMP%\cleanmusic-smoke.log`,
`FAILS=0`). Wenn grün: lokal committen – je Verbesserung ein eigener Commit mit dem gemessenen Gewinn in der
Nachricht. Kein Push, kein Tag. Im Bericht: Tabelle vorher/nachher und was bewusst nicht geändert wurde.
```
