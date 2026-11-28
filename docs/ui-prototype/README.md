# Interface-Prototyp „Flow“ (2.6)

Zweiter, radikal einfacherer Entwurf: **eine Fläche, eine Navigation, ein
schwebender Player**. Kein Rail-plus-Seitenleiste, keine rechte Schublade, keine
doppelten Bedienelemente. Eigenständig und nicht Teil der App.

Öffnen: `docs/ui-prototype/index.html` (Browser oder Review-Ansicht).
Die Seite besteht aus `index.html`, `app.js` (Verhalten) und `assets/`
(Beispielbilder); keine externen Bibliotheken, keine Netzwerkzugriffe.

## Die Idee

| Vorher / erster Entwurf | „Flow“ |
|---|---|
| Icon-Leiste **und** Kontextspalte | **eine** Top-Navigation (Start, Entdecken, Bibliothek, Radio) |
| Hero + „Jetzt läuft“-Karte nebeneinander | **ein** großer „Weiterhören“-Block mit genau einer Hauptaktion |
| Warteschlange als eigene Spalte | **aufklappbarer Player** mit zwei Reitern (Warteschlange, Songtext) |
| Viele Kacheln, Chips und Statuszeilen | ruhige Abschnitte: Für dich · Zuletzt gehört · Neu & angesagt |
| Feste Player-Leiste über die ganze Breite | **schwebende Player-Pille** mit Abstand zum Rand |
| Viele Aktionen gleichzeitig sichtbar | eine primäre Aktion pro Bereich, alles andere still |

## Interaktiv

- **Große Update-Box** beim ersten Start (Glocke öffnet sie erneut): Neue
  Funktionen, **Ko-fi-Link zum Unterstützen** und die **Navigationswahl**
  (oben oder seitlich). Die Wahl wird sofort angewendet und gespeichert.
- **Navigation oben oder seitlich** – zusätzlich über das Layout-Symbol oben
  rechts umschaltbar. Seitlich zeigt sie Sammlungen, Playlists und die
  Ko-fi-Karte; am Handy bleibt die untere Leiste.
- Navigation: Start (voll), Entdecken, Bibliothek, Radio.
- **Titel, Mixes, Alben und Sender antippen** startet die Wiedergabe: Player,
  Fortschritt, Cover und die große Ansicht ziehen mit.
- **Große „Jetzt läuft“-Ansicht** über Cover/Titel im Player oder das
  Pfeil-Symbol: großes Cover, Fortschritt, Transport, Warteschlange und Songtext.
- Warteschlangen-Symbol im Player klappt das kompakte Panel auf.
- **Strg K** öffnet die Suche; Pfeiltasten wählen, Enter startet, Esc schließt.
- Filter-Chips in Entdecken und Radio blenden die Karten darunter wirklich.
- Sonnen-Knopf schaltet hell/dunkel; Leertaste spielt/pausiert; Fortschritt und
  Zeiten laufen mit, Klick auf die Leiste spult.

## Bilder

- `assets/player-preview.png` – der schwebende Player als Beispielbild in der
  Update-Box.
- `assets/notice-preview.png` – die große Update-Box (Screenshot).
- `assets/side-nav-preview.png` – die seitliche Navigation (Screenshot).

## Bewusst offen

- Feste Beispieldaten, kein Netzwerk, keine Persistenz.
- Nur Deutsch; die echten Texte würden über die vorhandenen i18n-Schlüssel laufen.
- Die große Ansicht ist ein Entwurf; sie zeigt bewusst nur Queue und Songtext,
  nicht die komplette Vollbild-Werkzeugleiste der App.
- Suche und Filter sind clientseitig simuliert, keine echten Katalogabfragen.

## Was davon in die App könnte

1. **Top-Navigation statt Doppel-Sidebar** – die größte Vereinfachung, gut
   schrittweise machbar (Rail bleibt, Kontextspalte entfällt zuerst).
2. **Hero mit einer Hauptaktion** – ersetzt den langen Startseiten-Stapel;
   „Weiterhören“ (seit 2.5 vorhanden) wird der Anker.
3. **Player-Pille mit aufklappbarem Panel** – Warteschlange und Songtext an
   einem Ort statt in getrennten Panels.
4. **Ruhigere Listen** – eine Zeile pro Titel, keine Index-Spalte, Quelle als
   kleiner Chip.

Der erste, ausführlichere Entwurf mit Icon-Leiste und Kontextspalte wurde
verworfen und durch „Flow“ ersetzt – diese Datei ist jetzt der einzige
Interface-Prototyp.
