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
