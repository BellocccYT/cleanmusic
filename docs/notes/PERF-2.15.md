# Leistung 2.15 – Messung und Bremsen

Gemessen mit `tools/perf-app.js` (echte App, Wegwerf-Profil, sichtbares Fenster
1440 × 900, Ton stumm) und einer **großen Bibliothek**: 2000 Favoriten,
50 Playlists × 200 Titel, 5000 Verlaufseinträge (eigene SVG-Cover, kein Netz
nötig). Rohdaten: `docs/notes/perf/before.json` und `docs/notes/perf/after.json`.

```powershell
node_modules\.bin\electron.cmd tools\perf-app.js before
```

Zeiten aus den `cm:*`-Marken in `init()` (`perfMark` in `renderer/app.js`),
Ansichtswechsel bis zwei Frames danach, Speicher = Arbeitsspeicher aller
Prozesse nach 10 s Leerlauf (`app.getAppMetrics()`).

## Vorher / nachher

| Messung | vorher | nachher |
|---|---:|---:|
| Start bis „bereit“ (`cm:ready`) | 1194 ms | 341 ms |
| DOMContentLoaded | 1217 ms | 357 ms |
| Startseite aufbauen (`buildHome`) | 916 ms | 169 ms |
| Längster Block beim Start (Long Task) | 1087 ms | 229 ms |
| Favoriten öffnen | 593 ms | 78 ms |
| Verlauf öffnen | 1770 ms | 72 ms |
| Playlist mit 200 Titeln | 161 ms | 99 ms |
| Einstellungen öffnen | 184 ms | 27 ms |
| DOM-Knoten nach dem Start | 58 169 | 9 559 |
| DOM-Knoten nach allen Ansichten | 201 381 | 23 140 |
| JS-Heap | 82 MB | 54 MB |
| Render-Prozess (Arbeitsspeicher) | 1274 MB | 542 MB |
| CPU im Leerlauf (Render / GPU) | 1,8 % / 0,5 % | 1,2 % / 0,5 % |

## Die Bremsen

1. **Mixes bewerteten jeden Titel gegen den ganzen Verlauf.** `CMTaste.score`
   suchte den Titel per `history.find` – bei ~17 000 Titeln im Mix-Pool und
   5000 Verlaufszeilen rund 85 Mio. Vergleiche im Startpfad (`renderHomeMixes`).
   Jetzt `CMTaste.historyIndex` (Map id → Zeile), in `app.js` nur neu gebaut,
   wenn sich das Verlaufs-Array ändert (`tasteHistoryIndex`). Ergebnis gleich
   (erste Zeile gewinnt wie bei `find`, Test in `test/taste.test.js`).
   *Gewinn: `buildHome` 916 → 286 ms, „bereit“ 1194 → 563 ms.*
2. **Lange Listen landeten komplett im DOM.** Favoriten (2000) und Verlauf
   (5000, mit Tagesüberschriften) erzeugten bis zu 200 000 Knoten; die
   Favoriten wurden schon beim Start gerendert, obwohl die Startseite sichtbar
   ist. Jetzt `ROW_STEP` = 200 Zeilen, der Rest folgt, wenn das Listenende in
   Sicht kommt (`IntersectionObserver`, 900 px Vorlauf) oder per Knopf
   „N weitere Titel anzeigen“ (`moreRowsHtml`/`appendRows`/`watchMoreRows`).
   `data-index` bleibt die Position in der ganzen Liste – Abspielen,
   Mehrfachauswahl, Menüs und „Alle abspielen“ arbeiten unverändert über
   `listEntries`.
   *Gewinn: Verlauf 1770 → 74 ms, Favoriten 674 → 91 ms, Render-Prozess
   1333 → 554 MB, DOM 201 000 → 23 000 Knoten.*
3. **`normKey` normalisierte dieselben Namen immer wieder** (NFKD + drei
   reguläre Ausdrücke je Aufruf; Mixes, Geschmack, Duplikate). Jetzt mit
   begrenztem Cache (20 000 Einträge, danach von vorn) in `core/text.js`.
   *Gewinn: `buildHome` 286 → 149 ms, Long Task 362 → 207 ms.*

## Geprüft, ohne Handlungsbedarf

- **Hintergrund-Timer:** 23 `setInterval` in `app.js`; häufig laufen nur der
  Hänger-Wächter (2 s, liest nur `currentTime`), Uhr/Gruß (30 s) und – nur wenn
  ein Plugin den Visualizer abonniert – 40 ms. Alle anderen laufen in Minuten
  oder nur bei aktiver Funktion (Raum, Fokus, Wecker, Schlaf-Timer).
- **CPU im Leerlauf:** 1,2 % im Render-Prozess (Equalizer-Animation auf der
  Startseite), GPU 0,5 % – nach dem GPU-Hotfix 2.14.1 unauffällig.
- **Playlist mit 200 Titeln** (≈ 100 ms) bleibt ohne Stufen; 200 ist genau
  eine Stufe.

## Smoke

`SMOKE_TIMING` (nur Ausgabe, nie ein Fehler) nennt die `cm:*`-Marken,
DOMContentLoaded und die DOM-Knoten des Smoke-Profils.

## GPU (zweite Runde)

Gemessen mit `tools/perf-gpu.js` (echte App, sichtbares 1280×800-Fenster im
Vordergrund, Wegwerf-Profil, stumme lokale WAV). GPU = Windows-Zähler
`\GPU Engine(*)\Utilization Percentage`, summiert über alle CleanMusic-Prozesse,
Mittel aus 6 Sekunden. Der Testrechner hat einen **240-Hz-Monitor** – das ist
wichtig für die Ursachen. Rohdaten: `docs/notes/perf/gpu-before.json`,
`gpu-after.json`, `gpu-hw-off.json`.

    node_modules\.bin\electron.cmd tools\perf-gpu.js <label>
    (CM_GPU_LEVELS=quality,balanced,saver,custom-min · CM_GPU_HW=off · CM_GPU_CSS=…)

| GPU (3D) in %            | Startseite, nichts läuft | Startseite, Titel läuft | Vollbild-Player |
|--------------------------|-------------------------:|------------------------:|----------------:|
| Qualität vorher          | 3,5 | 3,9 | 6,7 |
| Qualität nachher         | 0,2 | 3,9–4,1 | 5,7–5,9 |
| Ausgewogen vorher        | 4,7 | 4,7 | 7,0 |
| **Ausgewogen nachher**   | **0,2** | **1,6–1,7** | **2,2–2,8** |
| Sparmodus vorher         | 5,0 | 4,9 | 5,3 |
| **Sparmodus nachher**    | **0** | **0,25** | **0,4** |
| Eigene, alles minimal    | 0 | 0,2 | 0,2 |
| Ausgewogen ohne Hardwarebeschleunigung | 0 (CPU 0,9) | 0 (CPU 1,7) | 0 (CPU 9,8) |

Ursachen und Lösungen:

1. **Zeichenschleifen fragten jeden Bildschirm-Frame an.** Visualizer,
   Live-Hintergrund und Songtext-Bühne riefen `requestAnimationFrame` bei jedem
   Vsync auf und übersprangen dann nur das Zeichnen – auf 240 Hz also 240
   Aufwachvorgänge pro Sekunde für 15 gezeichnete Bilder. Jetzt wartet ein Timer
   bis kurz vor dem nächsten fälligen Bild (`requestFrame`/`cancelFrame` in
   `visualizer.js`, dasselbe in `live-bg.js` und `lyric-stage.js` `schedule`).
2. **Der Visualizer schlief nie.** Der Bild-Listener aus `app.js` (Cover-Puls,
   Hintergrund-Puls) war immer registriert, also lief die Schleife auch ohne
   sichtbare Leinwand. `onFrame(listener, when)` bekommt eine Bedingung
   (Vollbild oder pulsierender Live-Hintergrund); ohne Bedarf schläft die
   Schleife. Bei Pause zeichnet er optional nichts mehr (`idleMotion`).
3. **CSS-Dauer-Animationen laufen mit der Monitorrate.** Equalizer-Symbole,
   der große Equalizer auf der Startseite (mit `drop-shadow` über der ganzen
   Gruppe!) und das Leuchten im Vollbild hielten die GPU bei 240 Hz wach – auch
   ohne Wiedergabe. Jetzt: Equalizer nur bei echter Wiedergabe, `drop-shadow`
   nur bei Qualität, Stufe „Sparsam“ springt in 8 Schritten (zwischen den
   Schritten ändert sich nichts, also wird nichts neu gezeichnet), „Aus“ = Standbild.
4. **Fenster nicht aktiv:** Sparmodus (bzw. Schalter in „Eigene“) hält alles an,
   sobald ein anderes Fenster vorne ist (`window-active` aus `main.js`).
5. **Hardwarebeschleunigung abschaltbar** (`hardwareAcceleration: false` in
   `cleanmusic-config.json`, gilt nach Neustart) – GPU 0 %, dafür deutlich mehr
   CPU im Vollbild. Nur als Notnagel gedacht.

Alle Werte lassen sich unter Einstellungen → Darstellung → „Leistung & GPU“ →
„Feineinstellungen“ einzeln setzen (Stufe „Eigene“, Logik in `core/perf.js`).
