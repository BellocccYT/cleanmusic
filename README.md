<p align="center"><a href="https://ko-fi.com/belloccc"><img src="https://img.shields.io/badge/Ko--fi-CleanMusic%20unterst%C3%BCtzen-FF5E5B?logo=ko-fi&logoColor=white" alt="CleanMusic auf Ko-fi unterstützen" /></a></p>

> **Musik. Dein Setup. Ein Startpunkt.** CleanMusic bringt offizielle Web-Player, lokale Wiedergabe und Tools für Stream und Schnitt zusammen – ehrlich über Grenzen, lokal bei deinen Daten.

<!-- Drei GIF-Platzhalter: bis zu animierten Demos zeigen sie repräsentative Screenshots. -->
<p align="center">
  <img src="marketing/screenshots/obs-overlay.png" alt="GIF-Platzhalter – Streamer: Overlay und Als Nächstes" width="32%" />
  <img src="marketing/screenshots/cutter-wellenform.png" alt="GIF-Platzhalter – Cutter-Modus mit Wellenform" width="32%" />
  <img src="marketing/screenshots/vollbild-plattenspieler.png" alt="GIF-Platzhalter – Vollbild-Player" width="32%" />
</p>

<p align="center"><img src="build/icon.png" width="128" alt="CleanMusic-Logo" /></p>

# CleanMusic – The Music Launcher

> Inoffizielles Projekt. Nicht verbunden mit Spotify, Apple, Google/YouTube,
> Amazon, TIDAL, Deezer oder SoundCloud.

**Version 2.20.0**

Ein Startpunkt für alle großen Musik-Streaming-Dienste. Jeder Dienst läuft in
seinem **eigenen offiziellen Web-Player** in einem eingebetteten Browser-Fenster
mit gespeichertem Login. Lokale Musik, Radio, **30-Sekunden-Vorschauen** und
**Podcasts** spielt CleanMusic **selbst** ab – dazu kommen **Favoriten, Playlists
und Vorschläge** über alle Quellen hinweg, ein **Cutter-Modus** mit Musik und
Soundeffekten für Videos und einem **Studio** für mehrteilige Schnitte, ein
**Vollbild-Player mit Visualizer** und optional **Freunde und Gruppen** sowie
**Discord Rich Presence**. Seit 2.4.0 lässt sich die Oberfläche unter
*Einstellungen → System → Sprache* auf Englisch umstellen (Beta). Seit 2.9.0
gibt es **Podcasts** (Suche, Abos, Streamen mit Weiterhören und Tempo), den
**Jahresrückblick „Dein Jahr 2026“** im Wrapped-Stil und **mehr freie Auswahl im
Cutter-Modus** (mehr Kategorien, Wikimedia Commons und Internet Archive, Filter
und „Mehr laden“). Seit 2.10.0 lädst du Freunde **direkt in den Raum** ein –
ohne Code, auch mehrere auf einmal – und gibst Räumen einen **Namen**. Neu in
2.11.0: **112 optionale Erfolge** mit Fanfare und Einblendung, **12 neue
Profil-Abzeichen**, Titel-Auswahl beim **Playlist-Import**, das **Artist-Profil
oben in der Suche** und **Strg + Pfeiltasten** für Titel und Lautstärke.

### Spotify direkt in CleanMusic

- **Für alle, mit und ohne Premium:** Auf der Startseite „Mit Spotify anmelden“ klicken und deine
  Playlists im eingebauten offiziellen Web-Player hören. Dein Passwort sieht nur Spotify.
- **Premium-Tester gesucht (experimentell, Windows):** CleanMusic wird über Spotifys offizielles Web
  Playback SDK selbst zum Spotify-Gerät, ohne Web-Player. Im Test läuft ein Testtitel; deine
  Playlists folgen, wenn er zuverlässig klappt. Du brauchst Premium und eine eigene
  Spotify-Entwickler-App: [Anleitung](docs/SPOTIFY-TEST.md), Berichte bitte in den
  [Discord](https://discord.gg/XqYMZJXJjA).

Optional lassen sich **Quellen-Plugins** einbinden: einzelne Dateien, die du
selbst in den Plugin-Ordner legst und bewusst aktivierst. Es werden **keine
Plugins mitgeliefert**.

Kein DRM-Bypass. Kein Herunterladen oder Speichern von Streams.

## Einblicke

<p align="center">
  <img src="docs/images/01-startseite.png" alt="CleanMusic-Startseite mit Vorschlägen, Trending & Neuheiten und Player" width="100%">
</p>

<table>
  <tr><th colspan="2">Zehn Themes und Akzentfarbe aus dem Cover</th></tr>
  <tr><td colspan="2"><img src="docs/images/02-themes.png" alt="Theme-Auswahl mit zehn Farbschemata" width="100%"></td></tr>
  <tr><th>Cutter-Modus</th><th>Vollbild-Player mit Visualizer</th></tr>
  <tr>
    <td><img src="docs/images/03-cutter.png" alt="Cutter-Modus mit NCS-Kategorien, Titelliste und Video-Credits" width="100%"></td>
    <td><img src="docs/images/04-vollbild-player.png" alt="Vollbild-Player mit Visualizer und Warteschlange" width="100%"></td>
  </tr>
</table>

---

## Download

Unter [Releases](https://github.com/BellocccYT/cleanmusic/releases/latest):

| Datei | Für wen |
| --- | --- |
| `CleanMusic-<version>-setup.exe` | **Installer** – Startmenü- und Desktop-Verknüpfung, Deinstallation über die Windows-Einstellungen, Updates mit einem Klick |
| `CleanMusic-<version>-portable.exe` | **Portable** – keine Installation, einfach doppelklicken (z. B. vom USB-Stick) |
| `CleanMusic-<version>.AppImage` | Linux |
| `CleanMusic-Android-<version>.apk` | **Android, Android TV, Google TV, Fire TV** – eine APK für alles, eigene Versionsnummern (`mobile-…`), eigener Updater. Anleitung: [Android](https://bellocccyt.github.io/cleanmusic/android/) · [TV / Fire TV](https://bellocccyt.github.io/cleanmusic/tv/) |

**Oder mit winget** (in Windows 10/11 enthalten) – Terminal öffnen und eingeben:

```powershell
winget install Belloccc.CleanMusic
```

winget lädt denselben Installer von der Release-Seite und prüft seine SHA-256.
Neue Versionen erscheinen dort manchmal etwas später als hier, die Update-Suche
in der App findet sie trotzdem sofort.

Installer und portable EXE teilen sich dasselbe Profil (`%APPDATA%\CleanMusic`):
Favoriten, Playlists und Einstellungen sind in beiden da. Beim Deinstallieren
bleibt das Profil erhalten.

**Tipp für Streamer (Elgato Wave Link, Windows-App-Lautstärke):** Nimm den
Installer. Die portable EXE entpackt sich bei jedem Start in einen neuen
Temp-Ordner – für Wave Link und Windows ist sie dann jedes Mal ein „neues“
Programm, und die Zuordnung zu einem Kanal oder Ausgabegerät geht verloren.
Die installierte Version liegt immer am selben Ort.

**An Start oder Taskleiste anheften:** Windows bietet das nur am
Startmenü-Eintrag an, nie an einer losen EXE. Der Installer legt den Eintrag
an; bei der portablen EXE holst du ihn unter *Einstellungen → System →
Im Startmenü anlegen* nach. CleanMusic zeigt die Verknüpfung danach im
Explorer – dort Rechtsklick → **An Start anheften** (oder *An Taskleiste
anheften*).

Die Dateien sind nicht code-signiert – Windows
SmartScreen fragt beim ersten Start einmal nach (*Weitere Informationen →
Trotzdem ausführen*).

## Erste Schritte

Beim allerersten Start führt ein kurzer **Assistent** durch CleanMusic: Theme wählen,
Musikordner hinzufügen, was CleanMusic alles abspielt, die wichtigsten Optionen
(Autoplay, Update-Suche, Downloads, Visualizer, Infobereich) und Plugins. Dazu läuft
eine leise Hintergrundmusik („Thinking Music“ von Kevin MacLeod, CC BY 4.0), die sich
im Assistenten mit einem Klick ausschalten lässt. Jederzeit erneut unter
*Einstellungen → System → „Erste Schritte erneut zeigen“*. Nach einem Update zeigt
eine kleine Karte, was neu ist.

## Was zu 100 % in CleanMusic läuft

| Bereich | Status |
| --- | --- |
| Lokale Dateien (MP3, FLAC, WAV, M4A, AAC, OGG, OPUS, WMA, AIFF) | ✅ eigener Player, eigene Bibliothek |
| **Song-Suche mit In-App-Wiedergabe** | ✅ Apple Music + Deezer Katalog, 30-s-Vorschauen direkt im Player |
| **Beliebte Titel** | ✅ Deezer-Charts, sofort abspielbar |
| **Live-Radio** | ✅ tausende öffentliche Sender, volle Songs, kein Login, kein DRM |
| **Favoriten & Playlists** | ✅ ♥ und + an jedem Titel/Sender, gemischt aus allen Quellen, Drag & Drop |
| **Smart-Playlists** (ab 1.19.0) | ✅ Regeln aus Favoriten, lokaler Musik, Verlauf, Playlists, Vorschlägen und Charts; Filter für stream-sicher, Credit, Dislikes, Tempo, Stimmung, Art und Lizenz (ab 2.0); aktualisieren sich beim Öffnen oder täglich (ab 1.22.0) |
| **Vorlagen-Playlists** | ✅ acht Themen, je **stream-sicher** (NCS, CC BY, CC0) oder **normal** (Katalog) mit einem Klick |
| **Vorschläge „Für dich“** | ✅ aus deinen Favoriten (Deezer-Artist-Radio, verwandte Artists, optional über Plugins) |
| **Cutter-Modus** | ✅ NCS, YouTube-Klassiker (CC BY), Soundeffekte & freie Musik mit Lizenz und Credit |
| **Vollbild-Player & Visualizer** | ✅ Cover-Farben, Beat-Puls, Kreis/Balken/Welle, Kino-Modus |
| **Discord Rich Presence** | ⚙️ optional – eigene Discord-Application-ID nötig; ab 1.26.0 mit Knopf „In CleanMusic anhören“ für Freunde |
| **Freunde & Gruppen (Social, Beta, ab 2.0)** | ⚙️ optional, standardmäßig **aus** – über den CleanMusic-Social-Server (Cloudflare, Daten in der EU): Zufallsname, Freundescode statt Suche, „Freunde hören gerade“, Emoji-Reaktionen, Gruppen mit Wochenkarte und gemeinsamer Playlist, Blockieren/Melden, Konto löschen |
| **Quellen-Plugins** | ⚙️ optional – nicht enthalten, Datei in den Plugin-Ordner legen und aktivieren; ab 1.25.0 zeigen Plugins mit Manifest ihre Berechtigungen vor dem Aktivieren, ab 2.0 auch Bibliothek lesen und eigene Panels |
| **Game Motion (privat)** | ⚙️ optionales Plugin `extras/plugins/game-motion.js` – erkennt das Spiel am Titel und setzt eigene Charakterbilder hinter die Motion-Songtexte, im Takt; enthält keine Spiel-Assets, nur für den privaten Gebrauch |
| **CORSAIR XENEON EDGE** | ⚙️ optional – iCUE-Widget „CleanMusic“ als Touch-Player; lokale Brücke `extras/plugins/xeneon-edge.js` (inoffiziell, nicht von CORSAIR) |
| Apple Music | ✅ offizieller Web-Player; zusätzlich **MusicKit-Fenster** für volle Titel (Developer-Token nötig) |
| Spotify, YouTube Music, TIDAL, Deezer, Amazon Music, SoundCloud | ✅ als offizieller Web-Player eingebettet |
| Qobuz, Bandcamp, Audius | ✅ zusätzlich als offizieller Web-Player – ausklappbar unter „Weitere Dienste“ |
| Dienste in der Seitenleiste | ✅ vier häufige Dienste sichtbar, der Rest hinter „Weitere Dienste“; Creator separat ausklappbar |
| Suche in einem Dienst | ✅ startet die Suche im jeweiligen Web-Player |

### CORSAIR XENEON EDGE (optional, inoffiziell)

Das 14,5-Zoll-Display zeigt das iCUE-Widget **CleanMusic**: Cover, Titel, Artist,
Songtext-Zeile, Fortschritt, Zurück/Play/Weiter, Lautstärke und „Als Nächstes“.
Sechs Stile stehen zur Wahl: Automatisch aus dem Cover, Nacht, Neon, Glas,
Hell und Retro. Die Steuerung läuft über die lokale Brücke `extras/plugins/xeneon-edge.js`
(nur `localhost:4790`), gekoppelt wird mit einem 4-stelligen Code in
**Einstellungen → Plugins**. Das Widget liegt als
`CleanMusic-Xeneon-Edge-<version>.icuewidget` im Release und wird in iCUE
importiert. Inoffiziell – nicht von CORSAIR; Details in
`extras/xeneon-edge/README.md`.

### Songs & Vorschauen

Die **Suche** zeigt Treffer aus dem Apple-Music- und Deezer-Katalog direkt in
CleanMusic: Cover, Artist, Album, Quelle und ein Play-Button. Beim Start der
Suche erscheinen zusätzlich die aktuellen Deezer-Charts. Ist der Suchbegriff ein
**Künstler**, steht sein Profil mit Foto, Fans und Veröffentlichungen ganz oben –
ein Klick öffnet Top-Titel, Alben und Künstler-Radio.

- **Community-Playlists (ab 2.19):** Die Suche zeigt öffentliche Playlists, die andere Leute bei
  Deezer veröffentlicht haben. Kann ein Quellen-Plugin Playlists suchen (`searchPlaylists`), stehen
  auch dessen Playlists dabei. Oben wechselst du zwischen Alles, Titel, Community-Playlists und
  Alben. Lange Suchbegriffe mit Hashtags kürzt CleanMusic selbst aufs Thema. Öffnen, abspielen, mischen, in die Warteschlange legen
  oder als eigene Playlist speichern. Namen, die wie eine E-Mail-Adresse aussehen, zeigt
  CleanMusic nicht an. Die Titel von Deezer sind wie in der Suche 30-Sekunden-Vorschauen, volle
  Titel kommen über ein Quellen-Plugin.

- **Vorschauen (30 s)** laufen komplett in der App – über die offiziellen
  Preview-URLs von Apple (iTunes Search API) und Deezer. Kein Login nötig.
- **Volle Titel** laufen dort, wo es geht: lokale Dateien, Apple Music über
  das **MusicKit-Fenster** (Developer-Token + Abo) oder über ein aktives
  **Quellen-Plugin**. Findet der Abgleich des Plugins nichts Abspielbares,
  sucht CleanMusic vor der Vorschau noch einmal selbst (Titel ohne „feat.“/
  Klammern/„- Remastered“, Haupt-Artist, Album; Länge mit Toleranz). Gibt es
  gerade keinen vollen Upload, steht in der Liste **„30 s“** statt der vollen
  Länge – Rechtsklick → *Vollen Titel erneut suchen* probiert es sofort neu.
  Gemerkte Fehlschläge laufen nach Stunden bis Tagen ab.
- Der Button **↗** öffnet den Titel im jeweiligen Dienst (Web-Player oder
  System-Browser).
- Der **Globus-Button** pro Titel öffnet ein Menü: „In Spotify / YouTube Music /
  Amazon Music … suchen". So springst du mit einem Klick vom 30-s-Treffer in
  den vollen Song im Dienst.
- **Warum läuft das?** Der Info-Knopf im Player zeigt Herkunft (Playlist, Mix,
  Charts, Suche, Radio, Songwunsch oder Autoplay), Quelle, Lizenz,
  Stream-sicher-Status, Länge und bei lokalen Titeln den Dateipfad. Credits
  lassen sich direkt kopieren, Links im Dienst öffnen.

**Alben & Soundtracks:** Unter den Titeln (bzw. ganz oben, wenn du nach „OST“,
„Soundtrack“, „Original Score“ oder „Game Music“ suchst) zeigt die Suche Album-Karten aus
Apple Music und Deezer – Cover, Name, Artist, Titelzahl. Ein Klick öffnet die Titelliste
mit **Alle abspielen**, **Zur Warteschlange** und **Als Playlist speichern**; die Titel
spielen wie jeder Katalogtreffer (30-s-Vorschau bzw. voller Titel über ein Quellen-Plugin).
Findet ein Plugin nur das ganze OST als ein stundenlanges Video (über 20 Minuten), bietet
der Treffer **Titelliste suchen** an und öffnet das passende Album. Cover, 8-Bit-, Lo-Fi-
und Piano-Fassungen sind als **Cover** gekennzeichnet und werden nie als Original-Titelliste
geöffnet; fehlt das Original im Katalog (etwa bei Nintendo-Soundtracks), sagt CleanMusic
das offen, statt ein Album mit ähnlichem Namen zu zeigen.

### Podcasts

In der Seitenleiste **Podcasts** suchst du öffentliche Podcasts (über die iTunes-Search-API,
`media=podcast`), öffnest die Folgenliste aus dem öffentlichen RSS-Feed und **abonnierst** sie
lokal – ohne Konto. Folgen laufen direkt im Player (**gestreamt über die Feed-Adresse, nie
heruntergeladen**; es gibt bewusst keinen Download-Knopf).

- **Weiterhören:** Jede Folge merkt sich die letzte Stelle; beim nächsten Start springt
  CleanMusic ein paar Sekunden davor zurück. **Gehört** lässt sich pro Folge setzen oder
  zurücknehmen.
- **Tempo & Spulen:** 0,75–2× Geschwindigkeit (Knopf im Player) sowie **15 Sekunden zurück** und
  **30 Sekunden vor**.
- Nach einer Folge kommt die **nächste ungehörte desselben Podcasts** (oder es stoppt) – kein
  Musik-Autoplay und kein Crossfade danach. Podcasts zählen **nicht** in Statistik, Mixes und
  Geschmack.
- **Neue Folgen** deiner Abos erscheinen auf der Startseite („Neue Folgen“); die Suche nach neuen
  Folgen läuft beim Start und dann alle vier Stunden.
- Feeds werden über den Hauptprozess geladen: nur `http(s)`, Größen- und Zeitlimit, höchstens drei
  Weiterleitungen, keine lokalen/privaten Ziele. Im Browser (Web-App) verbieten manche Feeds den
  Abruf (CORS) – CleanMusic sagt das ehrlich; die Desktop-App und Android sind davon nicht betroffen.

### Klangqualität (ab 2.17)

Jeder Titel zeigt seine **Qualitätsstufe** – Niedrig (unter 96 kbps), Mittel, Hoch, Sehr hoch
(ab 256 kbps), **Lossless** (FLAC, ALAC, WAV, AIFF in CD-Qualität) oder **Hi-Res** (über 16 bit
oder über 48 kHz) – mit der Bitrate in kbps bzw. Mbps.

- **Ehrlich gemessen:** Beim Abspielen rechnet CleanMusic aus Dateigröße und Länge die echte
  Bitrate aus; lokale Dateien liest es direkt aus dem Dateikopf (auch beim Anzeigen der Liste).
  Vorschauen haben eine feste Qualität (Deezer MP3 128 kbps, Apple AAC 256 kbps), Sender nennen
  ihre Bitrate selbst. Was noch nicht gemessen ist, steht mit „≈“ als Schätzung da.
- **Auswählen:** Klick auf die Qualität im Player – dort stehen die Details und, wenn eine Quelle
  einen Titel in mehreren Fassungen anbietet (Quellen-Plugins), alle Fassungen zum Umschalten an
  derselben Stelle. Der Standard für volle Titel (*Einstellungen → Wiedergabe*): Automatisch,
  Niedrig (Daten sparen), Mittel, Hoch, Maximal. Besser als die Quelle wird es nie; Vorschauen,
  Radio und lokale Dateien gibt es nur in einer Qualität.
- Hi-Res beschreibt die Datei. Ausgegeben wird mit der Abtastrate deines Ausgabegeräts.
- Abschaltbar: *Einstellungen → Wiedergabe → Qualität in Listen zeigen*.

### Übergänge zwischen Titeln

*Einstellungen → Wiedergabe → Übergang zwischen Titeln*: **Überblenden** (beide Titel laufen
kurz zusammen), **Nacheinander** (erst aus-, dann einblenden) oder **Lückenlos** (der nächste
Titel wird vorgeladen). Einblenden und Ausblenden stellst du einzeln von 0 bis 15 Sekunden ein,
auf Wunsch wird auch nach einem Klick eingeblendet. Nicht bei Radio und Podcasts.

### Titel ab einer bestimmten Stelle starten

Rechtsklick (oder **+**) auf einen Titel in einer Playlist oder bei den Favoriten →
**Startzeit …**: Zeit eintippen, Regler ziehen oder „Aktuelle Stelle übernehmen“. Für alle Titel
auf einmal: ⋯-Menü der Playlist → **Startzeit für alle Titel …**. Gilt nur in dieser Liste und nur
für volle Titel, 30-Sekunden-Vorschauen laufen von vorn.

### Dein Rückblick

In der Seitenleiste: Hörminuten, abgespielte Titel, Top-Künstler, Top-Titel, wann du hörst
(nach Uhrzeit und Monat) und deine meistgenutzte Quelle – für diesen Monat, das Jahr oder
alles. Gezählt wird nur lokal (`cleanmusic.stats.v1`), ab Version 1.7.

**Gruppe (ab 1.23.0):** Wer hört diese Woche am meisten? Unten im Rückblick gibst du dir
einen Namen und kopierst deine **Wochenkarte** – ein kurzer Text mit Code (`CM1-…`),
den du in eure WhatsApp- oder Discord-Gruppe schickst. Die Codes der anderen fügst du
ein, CleanMusic zeigt daraus die Rangliste der Kalenderwoche. Kein Konto, kein Server:
geteilt wird nur, was in der Karte steht (Name, Hörzeit, Titelzahl, bis zu drei
Top-Künstler). Der Code schützt nur vor Tippfehlern, nicht vor Schummeln – es ist ein Spaß.
Ab 1.24.0 steckt die Karte in einem Link (`…/cleanmusic/g/#CM1-…`): Antippen öffnet
CleanMusic, das vor dem Hinzufügen nachfragt. Der Code steht hinter dem `#` und wird
dadurch nicht an GitHub Pages übertragen.

**Dein Jahr 2026 (ab 2.9.0):** Vom 1. bis 31. Dezember (23:59 Uhr Ortszeit) zeigen die
Startseite eine Karte und der Rückblick einen Knopf **„Dein Jahr 2026 ansehen“**. Sie öffnen
einen Jahresrückblick im Stil von Spotify Wrapped: eine animierte Vollbild-Story mit
Hörminuten (inkl. Vergleich), Top-Artist und Top 5, Top-Song und Top 5, stärkstem Monat,
Hörtyp, Künstler-/Titelzahl und Lieblingsquelle. Seit 2.10 gibt es dazu **Side-Facts**: eine
eigene Folie mit kleinen Fundstücken (häufigster Titel, Stoßzeit, übersprungene Titel, erster
und letzter Titel des Jahres …) und auf jeder anderen Folie eine kleine Randnotiz. Tippen oder Pfeiltasten blättern, Halten
oder Leertaste pausiert, Esc schließt. Die Top-Song-Folien spielen die 30-Sekunden-Vorschauen
deiner eigenen Titel (nur gestreamt), sonst läuft selbst erzeugte Musik – mit Ton-Knopf.
Am Ende speicherst oder kopierst du eine **Teilen-Karte als PNG** (wie beim Rückblick).
Mit wenig Hörzeit gibt es eine freundliche Kurzfassung. Alles nur aus lokalen Daten
(`cleanmusic.stats.v1`), nichts verlässt das Gerät; es gibt keinen Video-Export mit
Vorschau-Ton. Nach dem 31. Dezember verschwinden die Einstiege von selbst.

### Künstlerseiten

Klick auf einen Künstlernamen (in Listen, in der Player-Leiste oder im Vollbild-Player):
Top-Titel, Alben & Singles (Klick zeigt die Titel) und ähnliche Künstler – Daten aus der
offenen Deezer-Schnittstelle. **Künstler-Radio** startet die Top-Titel und ergänzt
passende Titel aus dem Umfeld des Künstlers. Ein geöffnetes Album bietet
**Abspielen** und **Album-Radio** direkt im Kopf.

**Artists folgen:** Auf der Künstlerseite (und im Titel-Menü unter „Artist folgen“) kannst du
Künstlern folgen. Die Startseite zeigt dann **„Neu von deinen Artists“** mit Alben und Singles,
die nach dem Folgen erschienen sind (höchstens 90 Tage alt) – ein Klick öffnet die Titelliste
über den normalen Album-Weg. Unter der Reihe stehen alle gefolgten Künstler als Kacheln mit
Entfolgen; optional meldet eine Windows-Benachrichtigung Neues (Einstellungen → Wiedergabe,
Standard aus). Die Follow-Liste liegt nur lokal, reist im Backup mit und wird höchstens alle
12 Stunden abgefragt (20 Künstler pro Lauf, reihum).

### Songs teilen

Im **+**-Menü eines Titels: **Link zum Teilen kopieren**. Der Link
(`https://bellocccyt.github.io/cleanmusic/s/?…`) ist in Discord, WhatsApp & Co. anklickbar
und öffnet den Song direkt in CleanMusic (`cleanmusic://` – der Installer registriert das,
die portable EXE beim Start). Ohne CleanMusic zeigt die Seite den Song bei Deezer, Apple
Music bzw. YouTube Music, eine Spotify-Suche und den Download. Die Seite liegt in `site/`
und wird per GitHub Pages veröffentlicht (`.github/workflows/pages.yml`); sie speichert
nichts und hat keine Statistik.

**Playlists teilen (ab 1.26.0):** In jeder Playlist gibt es **Teilen**. Der Link
(`https://bellocccyt.github.io/cleanmusic/p/#P1.…`) enthält die Titel als komprimierten Code
hinter dem `#` – der geht nie an einen Server. Antippen zeigt die Titelliste und öffnet
CleanMusic, das vor dem Übernehmen nachfragt und die Titel bei Deezer, Apple Music oder über
dein Quellen-Plugin wiederfindet. Lokale Dateien und Radio bleiben bei dir; bis zu 100 Titel.

**Playlists exportieren:** Im Kopf jeder Playlist (und bei den Favoriten) gibt es
**Exportieren** mit drei Formaten: **M3U8** (Playern wie VLC: lokale Dateien mit Pfad,
Titel mit Web-Link als Adresse, alles andere als Kommentar), **CSV** (UTF-8 mit BOM,
Titel/Artist/Album/Dauer/Quelle/Link – öffnet sauber in Excel) und **JSON** (nur die
speicherbaren Felder). Ablaufende Vorschau-URLs landen nie in der Datei. Die App fragt nach
dem Speicherort (Web-App: Download), die Datei bleibt höchstens 5 MB groß.

### Chrome-Erweiterung für YouTube (2.0)

Unter `extras/browser-extension/cleanmusic-youtube/` liegt eine Manifest-V3-Erweiterung,
die im Chrome Web Store veröffentlicht ist
([Eintrag](https://chromewebstore.google.com/detail/cleanmusic-f%C3%BCr-youtube/hghnplimkfmogkheakonaplkefglciog)):
Knopf unter dem Titel, in den Player-Steuerungen und schwebend auf YouTube Music/Shorts;
Popup mit Vorschau und Katalogsuche; drei Rechtsklick-Einträge; drei Tastenkürzel;
Einstellungen, Einrichtungs- und Datenschutzseite. Sie schickt nur Video-ID, Titel und Channel an die lokale App –
über `cleanmusic://add` bzw. `cleanmusic://play`, geprüft von `parseDeepLink` in
`main.js`. Keine Netzwerkanfragen, kein Remote-Code, Einstellungen nur lokal.
Installation per „Entpackte Erweiterung laden“ in `chrome://extensions`; Store-Texte,
Berechtigungsbegründungen und Prüfliste stehen in `STORE.md`, Details in der
`README.md` der Erweiterung. Prüfen mit
`node extras/browser-extension/test/extension.test.js`.

### Lokale Musik nach Ordner und Stimmung

*Lokale Musik* filtert nach **Stimmung** (Chill, Party, Workout, Fokus, Gaming, Traurig –
geraten aus Ordner- und Dateinamen, pro Ordner selbst festlegbar) und sortiert auf
Wunsch **nach Ordner**.

### Lokale Musik als Playlist (teilen & gemeinsam hören)

Lokale Dateien kann niemand sonst abspielen – weder im Raum („Gemeinsam hören“)
noch über einen Playlist-Link. **In Playlist umwandeln** (oben in *Lokale Musik*,
als **Als Playlist** an jedem Ordner und in der Leiste der Mehrfachauswahl) macht
daraus eine normale CleanMusic-Playlist:

- Artist und Titel kommen aus dem **Dateinamen** („01 - Daft Punk - One More
  Time.mp3“ → Daft Punk · One More Time); Tracknummern, „(Official Video)“,
  Seitennamen und angehängte Video-IDs fallen weg, Fassungen wie „(Live)“ oder
  „(Remix)“ bleiben. Die **Länge** der Datei hilft, die richtige Fassung zu finden.
- Vor dem Suchen lässt sich in einer Liste abwählen, was nicht mit soll. Steht
  im Dateinamen kein Artist, ist ein Treffer nur geraten – solche Titel tragen
  „prüfen“ und lassen sich vor dem Anlegen abhaken. „Titel - Artist“ in falscher
  Reihenfolge wird in einem zweiten Versuch vertauscht gesucht.
- Die Playlist nutzt die **Katalog-Fassungen** (30-s-Vorschau, mit Quellen-Plugin
  der volle Titel). Deine Dateien bleiben unverändert.
- Danach **Gemeinsam hören starten**: ein neuer Raum (oder dein laufender) spielt
  die Playlist. Spielst du im Raum eine lokale Datei, schlägt CleanMusic die
  Umwandlung vor.

### Favoriten, Playlists & Vorschläge

- **♥** an jedem Titel, jeder Vorschau, jedem Plugin-Treffer, jeder lokalen
  Datei und jedem Radiosender – oder im Player unten links für den laufenden
  Titel. Songs landen unter **Bibliothek → Favoriten**, Radiosender in ihrer
  eigenen Liste **Radio → Meine Sender** (ganz oben in der Radio-Ansicht).
- **+** fügt einen Titel einer **Playlist** hinzu oder legt direkt eine neue
  an. Playlists mischen alle Quellen, zeigen ein Cover-Mosaik und lassen sich
  umbenennen, löschen, abspielen und shuffeln.
- **Erweitern:** holt zu den Künstlern, die schon in der Playlist sind, neue
  passende Titel dazu (Deezer-Artist-Radio, bei Plugin-Titeln deren verwandte
  Titel). Vor dem Hinzufügen zeigt ein Dialog alle Funde mit Checkboxen – alle
  vorausgewählt, einzeln abwählbar. Doppelte Titel werden übersprungen; nichts
  wird umsortiert.
- **Drag & Drop:** Titel aus jeder Liste auf *Favoriten*, eine Playlist oder
  *Neue Playlist* in der Seitenleiste ziehen. In einer Playlist per Griff
  sortieren.
- **Sortieren & suchen** (ab 2.3.2): Über der Playlist wählst du *Eigene
  Reihenfolge*, *Zuletzt hinzugefügt*, *Älteste zuerst*, *Titel A–Z* oder
  *Artist A–Z* und suchst nach Titel, Artist oder Album (Akzente egal). Das ist
  nur die Ansicht – die gespeicherte Reihenfolge ändert sich nie. Abspielen und
  Entfernen folgen der angezeigten Reihenfolge, Drag & Drop gilt für die eigene
  Reihenfolge ohne Suche. Auch die **Favoriten** lassen sich so durchsuchen und
  sortieren.
- **Mehrfachauswahl:** **Strg/Cmd + Klick** wählt mehrere Titel aus,
  **Shift + Klick** einen ganzen Bereich. Unten erscheint eine Leiste mit
  *Abspielen*, *Zur Warteschlange*, *Zur Playlist*, *Zu Favoriten* und
  *Später hören*; Esc hebt die Auswahl auf.
- **Titel-Info:** Rechtsklick → *Details* zeigt für jeden Eintrag Titel,
  Artist, Album, Länge, Quelle, Lizenz, Stream-sicher, Datei und Link.
  Rechtsklick auf Cover/Titel im Player öffnet dieselben Aktionen für den
  laufenden Titel.
- **Titel-Radio:** Rechtsklick → *Titel-Radio starten* macht aus einem Song
  eine eigene Warteschlange mit passenden Titeln (Artist-Radio, Plugins und
  Geschmacksprofil), die danach normal weiterläuft.
- **Tageszeit-Gruß:** Die Startseite begrüßt morgens, tagsüber, abends oder
  nachts – „Weiterhören, kurz mischen, oder einfach laufen lassen.“ Der Gruß
  wechselt auch, wenn die App lange offen bleibt.
- **Verlauf & Zuletzt gehört:** Die Startseite zeigt die zuletzt gehörten Titel
  zum direkten Weiterspielen; **Bibliothek → Verlauf** enthält alles Gehörte
  (nur auf diesem Gerät), **nach Tagen gruppiert** (Heute/Gestern/Datum), mit
  Suche, „Alle abspielen“, Shuffle und Löschen nach
  Rückfrage. Die Suche zeigt passende eigene Titel zusätzlich über den
  Katalogtreffern an.
- **Deine Playlists auf der Startseite:** die ersten Sammlungen als Karten zum
  direkten Öffnen, mit „Neu“ für eine frische Playlist.
- **Später hören:** Rechtsklick → *Später hören* (oder das Uhr-Symbol in der
  Mehrfachauswahl) legt Titel in eine eigene Merkliste unter **Bibliothek →
  Später hören** – mit Suche, Abspielen, Shuffle und Leeren. Nichts davon
  verlässt das Gerät.
- **Warteschlange:** Das Panel zeigt oben eine **Jetzt-läuft-Karte** mit Cover,
  Titel, Herz, Play/Pause und Fortschritt. Darunter lässt sich die Warteschlange
  **durchsuchen**, die kommenden Titel mit Gesamtzeit sehen, einzelne entfernen,
  per **„Kommende entfernen“** (mit Rückfrage, danach **Rückgängig**) leeren,
  **nach Titel oder Artist sortieren**, **Duplikate entfernen**, die
  kommenden Titel **als Playlist speichern** oder die **Warteschlange teilen**
  (Playlist-Link mit Code). Das Schloss **sperrt** die
  Warteschlange gegen Autoplay und neue Titel. Esc schließt das Panel. Jede
  Playlist lässt sich außerdem **duplizieren** („… (Kopie)“), inklusive aller
  Titel.
- **Playlist-Ordner:** Seitenleiste → *Neuer Ordner* oder im Playlist-Kopf
  **Ordner** wählen. Jeder Ordner lässt sich auf- und zuklappen, umbenennen
  oder löschen (die Playlists bleiben erhalten). Playlists ohne Ordner stehen
  weiterhin oben.
- **Smart-Playlists** (ab 1.19.0): Seitenleiste → *Smart-Playlist*. Du wählst Quellen
  (Favoriten, lokale Musik, Verlauf, andere Playlists, Vorschläge, Charts) und
  Filter (stream-sicher, mit Credit, seit X Tagen nicht gehört, ohne Dislikes)
  sowie ein Limit. Die Vorschau zeigt sofort, wie viele Titel passen;
  **Aktualisieren** baut die Liste mit deinem aktuellen Bestand neu. Alles
  bleibt lokal, es werden keine neuen Suchen ausgelöst.
  Ab 1.22.0 kommen dazu: **Aktualisieren** nur per Knopf, bei jedem Öffnen oder
  einmal am Tag; Filter für **Tempo** (BPM von–bis, nur bereits analysierte Titel),
  **Stimmung** und **Art** (lokal, Vorschau, volle Titel, freie Musik). „Warum läuft
  das?“ nennt Quelle und Regel, aus der ein Titel stammt. Ab 1.24.0 legt der
  Funken-Knopf an jedem **Mix** eine eigene Smart-Playlist mit den Regeln des Mixes an
  (täglich neu, frei anpassbar). Ab 2.0 gibt es einen **Lizenz-Filter** (CC0/Public
  Domain, CC BY, NCS, andere/unklar) – Lizenz und Credit trotzdem je Titel prüfen.
- **Vorlagen** (Seitenleiste): acht fertige Themen wie *Gaming & Retro*,
  *Chill & Lounge*, *Episch & Action* oder *Workout & Energy*. Jede gibt es
  **stream-sicher** – nur NCS, CC BY und CC0, also mit Credit im Stream nutzbar –
  und **normal** aus dem Katalog. Ein Klick legt eine echte Playlist an;
  erneutes Anklicken ergänzt neue Titel.
- **„Neu für dich“** auf der Startseite und **„Mehr wie deine Favoriten“** in den
  Favoriten: CleanMusic nimmt deine häufigsten Favoriten-Artists **und was du
  zuletzt oft gehört hast** und holt über die öffentliche Deezer-API Artist-Radio
  und Top-Titel verwandter Artists. Gerade Gehörtes wird nicht erneut vorgeschlagen.
  Ein aktives Quellen-Plugin steuert verwandte Titel zu deinen Plugin-Favoriten bei.
  **Neu mischen** lädt frische Vorschläge.
- **Trending & Neuheiten:** Deezer-Charts oder neue Alben der Deezer-Redaktion
  (umschaltbar). **Wiederentdecken:** Titel, die du oft gehört oder favorisiert,
  aber lange nicht mehr gespielt hast.
- **Hör-Verlauf:** Ein Titel zählt nach 20 Sekunden (Vorschau: 12 s) als gehört.
  Der Verlauf (max. 300 Titel) bleibt lokal; Radio wird nicht erfasst.
- Abgelaufene Deezer-Vorschau-Links in Favoriten/Playlists werden beim
  Abspielen automatisch erneuert.

Alles bleibt lokal (im Profil der App); es gibt kein Konto und keine Cloud.

### Mixes & dein Geschmack

- **Mehr davon / Weniger davon:** Rechtsklick auf einen Titel (oder das **+**-Menü)
  → *Geschmack*. Das gilt für den Titel oder direkt für den Artist. Alles wird nur
  auf deinem Gerät gespeichert.
- **Mixes** (Seitenleiste, auch auf der Startseite): **Dein Mix**, **Neu für dich**,
  **Entdecken**, **Nochmal** und **Tiefe Schnitte**. Sie entstehen aus Favoriten,
  Playlists, lokalen Titeln, Hörverlauf und frischen Vorschlägen – nicht aus einem
  Cloud-Profil.
- **Dein Mix** mischt, was du oft hörst, mit Titeln, die dazu passen. **Neu für dich**
  und **Entdecken** zeigen Neues (bekannte bzw. unbekannte Artists), **Nochmal**
  holt ältere Lieblinge zurück, **Tiefe Schnitte** gräbt selten gehörte Titel aus
  deinen Playlists aus.
- Mixes bleiben einen Tag stabil, lassen sich **neu mischen** und als echte
  **Playlist speichern**. Frühe Skips (Weiter innerhalb der ersten Sekunden) und
  „Weniger davon“ sorgen dafür, dass solche Titel seltener auftauchen.

### Playlists übertragen

Unter **Bibliothek → Playlist übertragen** kannst du Spotify-Playlists per öffentlichem
`open.spotify.com/playlist/...`-Link oder Spotify-URI sowie YouTube-/YouTube-Music-Playlists
per Link übertragen (`music.youtube.com/playlist?list=…`, `youtube.com/playlist?list=…`
oder ein Video mit `&list=…`). Für YouTube Music brauchst du ein aktives Quellen-Plugin
mit Playlist-Import (ab Version 1.2.0). Ohne Plugin kannst du die Playlist auf
[TuneMyMusic](https://www.tunemymusic.com/) als CSV exportieren und in CleanMusic laden.

Für private Spotify-Playlists kannst du bei exportify.app mit deinem Spotify-Konto eine
CSV-Datei exportieren. Auch CSV-Dateien von TuneMyMusic und Soundiiz sowie Spotifys
Playlist-JSON aus dem persönlichen Datenexport werden unterstützt. Bei JSON-Exporten
mit mehreren Playlists kannst du auswählen, welche du übertragen möchtest.

Vor dem Abgleich zeigt CleanMusic die Titelliste der gewählten Playlist: Mit Suchfeld,
Zähler und **Alle/Keine** hakst du ab, was wirklich in die neue Playlist soll – die
Reihenfolge bleibt erhalten. Das gilt auch für YouTube-Plugin-Listen und geteilte
Playlists; nicht angehakte Titel werden gar nicht erst gesucht.

Spotify-Playlists werden wie bisher mit öffentlichen Deezer-Vorschauen abgeglichen.
Findet CleanMusic einen Titel nicht, sucht es einen **ähnlichen Ersatz vom selben Artist**:
erst lockerer (ohne „feat.“, Klammern oder „- Remastered“, auch bei Apple Music und – falls
aktiv – über die Suche des Quellen-Plugins), dann unter den bekanntesten Titeln des Artists.
Karaoke-, Tribute- und Cover-Versionen anderer Artists werden nie eingesetzt – lieber kein
Ersatz als ein falscher. Vor dem Anlegen zeigt eine Prüfliste „X gefunden · Y ähnlich · Z
fehlen“; jeder Ersatz steht dort als Original → Vorschlag, ist als „ähnlich“ markiert und
lässt sich abwählen (Alle/Keine). Nur angehakte Titel kommen in die Playlist, in der
ursprünglichen Reihenfolge; Titel ohne Ersatz und abgewählte zeigt CleanMusic am Ende an.
Dasselbe gilt für geteilte Playlist-Links. YouTube-Playlists werden direkt als
volle Titel des aktiven Plugins übernommen. Spotify kann über den öffentlichen Link nur
bis zu 100 Titel anzeigen; für vollständige Playlists bitte den Datei-Import verwenden.

### Cutter-Modus (für Videos)

> **Tempo & Wellenform (ab 1.7):** Musik-Tabs lassen sich nach Tempo filtern (langsam bis
> sehr schnell – CleanMusic misst die BPM selbst). Für den laufenden Titel zeigt der
> Cutter-Modus die **Wellenform**: Start/Ende setzen (Tasten **I**/**O**), Ausschnitt als
> Schleife abspielen, Zeitmarken kopieren – und bei CC0/CC BY/Public Domain im Modus „Nur
> Cutting“ den Ausschnitt **als WAV** mit Credit-.txt in `CleanMusic Cutting\Schnitte`.
>
> **Studio (ab 2.0):** Das Cutting-Projekt ist jetzt eine **nicht-destruktive Timeline**
> mit mehreren Clips. „Zum Projekt“ legt einen Clip an, Start/Ende und **Effekte**
> (Fade-in/out, Normalisieren, Loop, **Übergang/Crossfade** zur vorigen Spur) lassen sich je
> Clip setzen, die Reihenfolge per ↑/↓ ändern. **„▶ Vorschau“** spielt die Timeline grob ab
> (Original-Clips, ohne Übergänge), **„Als WAV exportieren“** rendert alle Clips in ihrer
> Reihenfolge (Übergänge werden überblendet) zu einer Datei und schreibt eine Credit-.txt
> mit Lizenz und Änderungen. Exportiert wird nur, wenn alle Clips CC0, CC BY oder Public
> Domain sind; Ausgabe vorerst nur als WAV.

> **Für dich (ab 1.5):** Vorschläge aus den Kategorien, die du am meisten nutzt – ohne
> Titel, die du schon gecreditet hast (Mix, nur Musik, nur Sounds).
>
> **YouTube-Download nur für Creative Commons (ab 1.5, Quellen-Plugin ab 1.4.0):** Im
> YouTube-Tab bekommen Titel mit „CC BY laut Uploader“ im Modus „Nur Cutting“ einen
> Download-Knopf. Das Plugin prüft die Lizenz bei **jedem** Video noch einmal; nur wenn
> YouTube es als Creative Commons ausweist, landet die m4a mit Credit-.txt in
> `CleanMusic Cutting\YouTube (Creative Commons)`. Alles andere bleibt ohne Download.

> **YouTube-Tab (ab 1.4, nur mit aktivem Quellen-Plugin):** zeigt YouTube-Treffer
> (Gaming-Musik, Phonk, Lo-Fi, Meme-Sounds …) mit dem Hinweis **„⚠ Content ID möglich“** –
> nicht lizenzgeprüft, kein Download. „Creative Commons“ nutzt YouTubes CC-Filter
> (Angabe des Uploaders, nicht geprüft).

Musik und Soundeffekte, die du in Videos verwenden darfst – mit Lizenz an jedem
Titel und fertigem Credit:

| Bereich | Quelle | Lizenz | Wiedergabe |
| --- | --- | --- | --- |
| **NCS** – 21 Kategorien (Top 100, Trending auf YouTube, Gaming, Phonk, House, Drum & Bass, Dubstep, Trap …) | offizielle NCS-Playlists bei Deezer | NCS: frei für YouTube/Twitch/Social mit Credit | 30-s-Vorschau (Apple-Katalog), mit Quellen-Plugin voller Titel |
| **YouTube-Klassiker** – Kevin MacLeod in 6 Stimmungen plus **Gaming & Retro** (*Itty Bitty 8 Bit*, *Pixel Peeker Polka*, *Hyperfun* …) | incompetech.com | CC BY 4.0 | volle Titel |
| **Soundeffekte** – Whoosh, Transition, Impact, Riser, Pop, Klick, Glitch, Applaus, Lachen, Fail, Horror, Natur, UI-Sounds … oder eigene Suche | Freesound (Openverse) + Wikimedia Commons | CC0, CC BY oder Public Domain (pro Sound angezeigt) | volle Sounds |
| **Game-Sounds** – Retro & 8-Bit, Münze & Power-up, Sprung, Level-Up & Sieg, Game Over, Menü & UI, Arcade, RPG & Fantasy, Horror-Game, Sci-Fi-Waffen, Racing | Freesound (Openverse) + Wikimedia Commons | CC0, CC BY oder Public Domain (pro Sound angezeigt) | volle Sounds |
| **Freie Musik** – Cinematic, Upbeat, Episch, Entspannt, Lo-Fi, Intro/Outro, Vlog, Trailer, Comedy, Horror, Natur, Spannung, Chiptune/8-Bit, Videospiel, Boss-Kampf … oder eigene Suche | Jamendo (Openverse), Wikimedia Commons, Internet Archive | CC0, CC BY oder Public Domain | volle Titel |

- **Filter** im Cutter-Modus nach **Länge**, **Lizenz** und **Quelle**; „Mehr laden“ holt weitere Titel.
- **Kopier-Knopf** an jedem Titel: kopiert den Credit in die Zwischenablage und
  sammelt ihn in **Video-Credits**. *Alle kopieren* liefert den kompletten Block
  für die Videobeschreibung.
- Lizenz-Badge (CC0 · CC BY · Public Domain · NCS) und ↗ zur Quelle bzw. zum Download beim Urheber.
- Openverse erlaubt ohne Konto ~200 Anfragen am Tag und sitzt hinter einem
  Cloudflare-Schutz, der manche Netze blockiert; CleanMusic speichert Ergebnisse
  24 h zwischen und liefert dann automatisch Treffer aus Wikimedia Commons und
  Internet Archive weiter. Die Lizenz wird **je Datei** geprüft – nie geraten;
  NC, ND, SA und unklare Lizenzen werden ausgeschlossen.

### Epidemic Sound & Artlist (mit deinem Abo)

Unter **Creator** in der Seitenleiste und als Knöpfe im **Cutter-Modus** laufen die
offiziellen Web-Apps von **Epidemic Sound** und **Artlist** eingebettet – Login bleibt
gespeichert. Was du dort über deren Download-Knöpfe mit deinem Abo herunterlädst,
speichert CleanMusic ohne Rückfrage in `Musik\CleanMusic Cutting\Epidemic Sound\`
bzw. `…\Artlist\`, mit einer `– Lizenz.txt`-Notiz daneben. Im Cutter-Modus stehen
die letzten Abo-Downloads unter den Video-Credits – zum Ziehen ins Schnittprogramm.
Gespeichert werden nur Audiodateien (und ZIP mit Stems). CleanMusic greift nicht an
den Web-Apps vorbei auf Dateien zu.

### Downloads: nur freie Dateien für Videos

Unter *Einstellungen → System → Downloads* gibt es genau zwei Stufen: **Aus** (Standard)
und **Nur Cutting**. Dann bekommen frei lizenzierte Titel im Cutter-Modus
(**CC0, CC BY, Public Domain** – Kevin MacLeod, Freesound, Jamendo über
Openverse) einen Download-Knopf. Jede Datei landet in
`MusikCleanMusic Cutting<Kategorie>\x60 (Ordner änderbar), daneben eine
`.txt` mit Lizenz und fertigem Credit-Text. Fertige Downloads ziehst du über das
grüne Datei-Symbol direkt in dein Schnittprogramm; ein Klick zeigt die Datei im
Explorer. Streams, Vorschauen, NCS-Titel und Plugin-Titel lassen sich
**nicht** herunterladen – einen Modus „alles herunterladen“ gibt es bewusst nicht.

### Vollbild-Player

Taste **F**, der Knopf ⤢ in der Player-Leiste oder Doppelklick aufs Cover:

- großes Cover, das im Takt pulsiert; Hintergrund und Leuchten in den Farben
  des Covers
- Visualizer im Stil *Kreis ums Cover*, *Balken* oder *Welle* (oben rechts umschaltbar)
- „Als Nächstes“ mit den kommenden Titeln (anklickbar)
- Lange Titel laufen seitlich bis zum Ende und wieder zurück, statt am Rand abgeschnitten zu werden (bei reduzierter Bewegung bleibt die ruhige, gekürzte Anzeige)
- Kino-Modus: nach ein paar Sekunden ohne Mausbewegung verschwinden Bedienelemente und Zeiger
- Tasten: **Leertaste** Play/Pause · **← →** ±5 s · **↑ ↓** Lautstärke ·
  **N / P** weiter/zurück · **Esc** schließen

### Themes & Hintergründe

Seit 1.5 sechzehn Themes (neu: Synthwave, Ozean, Sonnenuntergang, Terminal,
Mitternacht Gold, Kirschblüte) und **Hintergründe**: Aurora, Verlauf, Farbwolken,
Cover (unscharfes Cover des laufenden Titels) und Sternenhimmel – langsam animiert oder
als ruhiges Standbild (*Einstellungen → Darstellung*).

Zehn Farbschemata unter *Einstellungen → Darstellung*: **CleanMusic Nacht** (Standard),
**CleanMusic Tag** (hell), **Catppuccin Mocha / Latte**, **Dracula**, **Nord**,
**Tokyo Night**, **Rosé Pine**, **Gruvbox Dark** und **Everforest**. Die Paletten
der Community-Themes stehen unter MIT-Lizenz (siehe
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)). Optional übernimmt die
**Akzentfarbe das Cover** des laufenden Titels – automatisch so angepasst, dass
sie auf hellen und dunklen Themes lesbar bleibt.

**Schwebender Player** (2.6, Standard an): Die Player-Leiste sitzt abgerundet
mit Abstand über dem Fensterrand und schimmert in der Akzentfarbe des Themes.
Unter *Einstellungen → Darstellung* lässt sie sich abschalten – dann liegt sie
wie bisher über die ganze Breite an.

### Stream-sicher-Modus

*Einstellungen → Wiedergabe → Stream-sicher-Modus (Ich streame)*: Die Player-Leiste
zeigt **✓ Stream-sicher** (NCS, CC0, CC BY) oder **⚠ Nicht stream-sicher**, und
Songwünsche aus dem Chat kommen nur noch aus freier Musik (Creative Commons über das
Quellen-Plugin, Openverse). Erkennt nur bekannte Lizenzen – im Zweifel gilt ein Titel
als nicht sicher.

### Auf Twitch prüfen (ab 2.18)

Im ⋯-Menü einer Playlist, bei den **Favoriten** und im Menü der **Warteschlange**:
**„Auf Twitch prüfen“** zeigt für jeden Titel eine Ampel samt Grund – **frei** (NCS, CC0,
Public Domain, CC BY, vom Quellen-Plugin bestätigtes CC; bei CC BY und NCS mit
„Credit nötig“), **unklar** (lokale Dateien, volle Titel ohne Lizenzangabe) oder
**riskant** (Katalogmusik von Labels: Deezer-/Apple-Vorschauen, Charts, volle Titel zu
Katalogsongs). Mit Filter-Chips, **„Nur freie Titel als neue Playlist“** (das Original
bleibt unverändert) und bei normalen Playlists **„Riskante entfernen“** mit Rückfrage und
Rückgängig. Es ist eine **Einschätzung** über Lizenz und Quelle, keine Garantie: Twitch
bietet keine öffentliche Prüfung an – VODs und Clips werden per Audio-Erkennung
stummgeschaltet, live können Rechteinhaber DMCA-Meldungen schicken. Kein Fremddienst, kein
Konto, nichts verlässt den PC.

### Downloads-Liste

In der Seitenleiste **Downloads**: alles aus deinem Cutting-Ordner (auch YouTube-CC, Schnitte und Abo-Downloads) – abspielen, ins Schnittprogramm ziehen, Credit kopieren, im Ordner zeigen. Die **Suchleiste** findet Downloads nach Wörtern in Titel, Künstler, Ordner, Lizenz und Credit; **„Ordner ändern …“** wählt deinen Wunschordner.

### Plattenspieler

*Einstellungen → Darstellung → Plattenspieler* (oder im Vollbild-Player oben rechts): Das Cover dreht sich als Schallplatte mit Rillen, im Vollbild-Player setzt ein Tonarm beim Abspielen auf und hebt bei Pause ab. Auch in der Player-Leiste dreht sich eine kleine Platte.

### Ansicht: Einfach oder Erweitert

*Einstellungen → Darstellung → Ansicht*: **Einfach** blendet Cutter-Modus, Downloads, Plugins, Discord und Profi-Schalter aus, **Erweitert** zeigt alles.

### Songtexte

Im Vollbild-Player blendet der Knopf mit den drei Linien den **mitlaufenden Songtext**
ein – eine Zeile antippen springt im Lied dorthin, wie bei Spotify – (aus der freien Datenbank [LRCLIB](https://lrclib.net); dabei werden nur Titel,
Artist, Album und Länge abgefragt). Welche Fassung zu dem Titel gehört, entscheidet CleanMusic
selbst: Video-Rauschen wie „(Official Video)“ oder „– Topic“ fliegt aus der Suche, die Länge
muss passen, und Karaoke-, Tribute- und Instrumental-Aufnahmen werden aussortiert – ein
Live-Titel bekommt die Live-Zeilen. Ein Zeitversatz gilt nur für den jeweiligen Titel und
bleibt dort gemerkt. Findet LRCLIB nichts, fragt CleanMusic die freie Ausweichquelle
[lyrics.ovh](https://lyrics.ovh) und zeigt deren Klartext ohne Zeitangaben an. **Eigene Bilder** hinter den Motion-Stilen: bis zu acht Ordner (auch mit Unterordnern), Bildwechsel pro Zeile/Frame/5/10/30 s, Zufall, Überblenddauer, Abdunkeln, Unschärfe und langsamer Zoom. Die Bilder bleiben lokal – CleanMusic kopiert und lädt sie nicht hoch, und die Ordnerpfade stehen nur in der lokalen Konfiguration, nicht im Backup. Auch als OBS-Overlay-Stil „Songtext“. Einstellbar (in den Einstellungen und direkt im Vollbild-Player): Schriftgröße, Ausrichtung, Zeitversatz, Mitscrollen, gesungene Zeilen abdunkeln, Großansicht ohne Cover, „Neu suchen“ und **Effekte**: Pop, Karaoke (füllt sich im Takt), Motion (große Zeile, Wörter poppen einzeln rein wie in Lyric-Videos), Neon, Welle, Schreibmaschine, Zoom und zweiunddreißig **Motion-Stile**, die im Vollbild-Player den ganzen Bildschirm füllen (Steuerung blendet sich aus und kommt bei Mausbewegung, Tippen oder Taste zurück): Lyric Video (Kinetic Typography im TikTok-/Shorts-Stil: gestapelte Wörter in Bebas Neue, ein Schlüsselwort in der Coverfarbe, Hell/Dunkel-Wechsel auf den Beat), Poster (pastellige Riesen-Schrift mit Formen, Farben wechseln je Wortgruppe), Pinsel (gemalte Marker-Buchstaben auf kräftigem Grund), Kino (dunkles Glühen, Wörter gleiten mit Bewegungsunschärfe herein, echtes Spektrum unten; das rote Herz hinter Liebes-Zeilen ist ab 2.3.2 standardmäßig aus und lässt sich über „Herz im Kino-Stil“ einschalten), Störung (Glitch: RGB-Versatz, Scanlines und Zeitcode, aber kein Flackern), Collage (jeder Buchstabe ein eigener Papierschnipsel mit Klebeband), Synthwave (Chromschrift über Rasterhorizont und gestreifter Sonne), Comic (Pop-Art-Lettern mit harter Kontur, Sprechblase und Rasterpunkten), **Karten** (Tarot-/Spielkarten mit Symbolen aus dem Songtext: Herz für Liebe, Münze für Geld, Mond für Nacht), **Revolte** (rot-schwarz-weißes Poster mit schrägen Flächen und Stern), **Bilderbogen** (flache Illustration, deren Szene aus der Zeile kommt: Stadt und Auto bei „Drive“, Mond bei „Night“, Herz bei „Love“), **Tagebuch** (liniertes Papier, Handschrift, eingeklebtes Cover und eine Kritzelei zum Motiv), **Zeitung** (Schlagzeile, Spalten und ein Rasterfoto zum Motiv), **Terminal** (CRT-Fenster mit Prompt, Befehl und getippter Zeile), **Tunnel** (Neonringe, die in die Tiefe laufen, mit Motiv in der Mitte), **Chat** (der Songtext als Nachrichtenverlauf mit Sprechblasen und Tipp-Punkten, jede Zeile antwortet von der anderen Seite), **Aurora** (weiche Polarlicht-Schleier, Wörter tauchen aus der Unschärfe auf), **Bühne** (Lichtkegel schwenken im Takt über ein Publikum) und **Raster** (Schweizer Plakat-Typografie mit Raster, Zeilennummer und einer Signalform) und **Inferno** (Feuer und Blitz: links lodert eine Flammenwand, rechts zucken Blitze, fette Buchstaben mit dicker schwarzer Kontur fliegen von beiden Seiten ein, das Schlüsselwort schlägt mit einer Schockwelle ein), **Weltraum** (Sternenströme fliegen aus der Tiefe, ein Planet am Horizont, die Wörter schießen aus dem All heran), **Platte** (eine Vinyl-Scheibe dreht sich mit Tonarm, der Text steht als Track-Liste auf dem Plattencover) und **Party** (Konfetti rieselt, die Wörter hüpfen mit federndem Schwung, das Schlüsselwort sitzt auf einem Marker), **Filmstreifen** (Perforationen, laufender Streifen, Countdown und Filmkorn), **Kassette** (drehende Spulen und handgeschriebenes J-Card), **Polaroid** (Sofortfotos aus dem eigenen Ordner mit Beschriftung) und **VHS** (Tracking-Band, Zeitstempel, Farbsaum und PLAY), **Reels** (Social-Video-Oberfläche: Fortschrittsbalken, Handle, Action-Rail mit hochzählenden Herzen/Kommentaren und Hashtags direkt aus der Zeile), **Handy** (Lockscreen mit Uhr und Musik-Widget, die Zeile kommt als Benachrichtigung – die App passt zum Motiv: Herz → Nachrichten, Nacht → Wetter, Stadt → Karten), **Nachtfahrt** (Windschutzscheiben-Blick auf Straße, Skyline und Tacho; Regen, Schnee oder Nebel kommen aus dem Text), **Arcade** (8-Bit-HUD mit Score, Level, Combo, Leben, Münzen und Pixel-Invader) und **Aquarium** (Unterwasser mit Lichtstrahlen, Fischen, Blasen, Algen und Tauch-HUD für Tiefe und Sauerstoff). Optional liegen **eigene Bilder aus einem Ordner** hinter den Motion-Stilen (bei Tagebuch und Zeitung im Foto-Feld), das Bild wechselt mit jeder Zeile. Der **Effekt-Knopf öffnet ein Menü mit Vorschaubildern** aller Motion-Stile, sortiert nach Kategorien (Typo & Plakat, Verspielt, Bildschirme, Neon & Nacht, Szenen & Licht, Einfach) mit Filter-Chips oben; ein Klick übernimmt den Stil, statt sich durchzuklicken (Vorschau: `docs/images/lyric-picker.png`). Farben kommen nach Möglichkeit aus dem Cover, bei Karten/Revolte/Bilderbogen/Tagebuch/Zeitung/Terminal/Tunnel bestimmen zusätzlich die Wörter Symbole und Szene. Beispiele in `docs/images/lyrics/`. Visualizer-Stile: Kreis, Balken, Welle, Spiegel und Partikel.

### Lautstärke

- Der Regler arbeitet **gehörrichtig** (feine Schritte im leisen Bereich), mit
  Prozentanzeige und Lautsprecher-Symbol in Stufen.
- **Mausrad** auf Regler oder Lautsprecher (mit Umschalt in 1-%-Schritten),
  **M** schaltet stumm, **+ / −** regeln überall, **↑ / ↓** im Vollbild-Player.
- Optional unter *Einstellungen → Klang*: **Lautstärke angleichen** (sanfter
  Kompressor gleicht laute und leise Titel an) und **Boost bis 150 %** mit
  Limiter gegen Übersteuern. Beides ist standardmäßig aus.
- **Klang:** Bass und Höhen (Regler und Voreinstellungen wie *Mehr Bass*, *Stimme klar*,
  *Laptop-Lautsprecher*) unter *Einstellungen → Klang*. 0 dB = unverändert.
- **Karaoke** (Einstellungen → Klang oder Werkzeug im Vollbild-Songtext): entfernt, was in
  beiden Kanälen gleich ist – meist den Gesang in der Mitte – und mischt die Bässe unter
  150 Hz aus dem Original dazu, damit es nicht dünn klingt. Die Stärke (0–100 %) blendet
  weich zwischen Original und Karaoke. Klappt je nach Abmischung nur teilweise; bei
  praktisch mono aufgenommenen Titeln bleibt alles, wie es ist – CleanMusic sagt das einmal
  pro Titel. Läuft über dieselbe Audio-Kette (EQ, Boost, Angleichen) und funktioniert auch
  im Radio; ist ein synchroner Songtext da, wird der Effekt „Karaoke“ vorgeschlagen.
- **Kein Ton, obwohl der Titel läuft:** Der Visualizer hört mit und erkennt echte
  Stille (digitale Null, nicht „leise“ – Lautstärke oder Stummschalten lösen das
  nie aus). Liefert ein voller Titel über ein Plugin nach einigen Sekunden keinen
  Ton, wird er einmal neu geladen; bleibt es dabei, läuft die 30-s-Vorschau.
  Vorschauen und lokale Titel bekommen nur einen Hinweis, Radio bleibt außen vor
  (Pausen sind dort normal). Ohne Visualizer wird nichts vermutet. Jeder dieser
  Schritte steht unter *Wiedergabe-Probleme* in der Diagnose („ohne Ton → …“).
- **Weiterleitungen auf andere Server:** Manche Streams (z. B. selten gehörte
  YouTube-Videos über das Plugin, Radiosender, Jamendo-Links) leiten auf einen
  anderen Server weiter. Chromium gibt der Audio-Kette (EQ, Bass/Höhen,
  Angleichen, Boost) für solche Daten nur Stille weiter. CleanMusic lädt deshalb
  die Zieladresse direkt an derselben Stelle nach. Die Diagnose listet solche
  Weiterleitungen unter *Medien-Weiterleitungen auf andere Server*, nur mit Hosts.

### Visualizer (optional)

Analysiert über die Web-Audio-API, was gerade läuft – lokale Dateien, Vorschauen,
Radio, Plugin-Titel. Die Wiedergabe selbst wird dabei nicht umgeleitet (Analyse
per `captureStream()`), es kann also nichts stumm werden. Ist *Lautstärke
angleichen* oder *Boost* an, läuft der Ton ohnehin über Web Audio; der
Visualizer hört dann direkt dort mit. Ein- und ausschalten,
Stil wählen und den **Mini-Visualizer** in der Player-Leiste gibt es unter
*Einstellungen → Darstellung → Visualizer*. Bei Pause zeichnet er nur noch ~8× pro Sekunde.
Die Spektrum-Balken funktionieren auch, wenn der Ton über die optionale
Lautstärke-/Klang-Kette läuft.

### Leistung im Vollbild (ab 1.13.1)

Unter *Einstellungen → Darstellung → Leistung im Vollbild* lässt sich die GPU-Last regulieren:

- **Ausgewogen** (Standard): Visualizer mit 24 fps, volle CSS-Auflösung und deutlich
  reduzierte Blur-/Blend-Effekte.
- **Sparmodus**: 15 fps, kleinere interne Canvas-Auflösung, keine großen Schatten und
  keine Blur-Effekte. Empfohlen bei hoher GPU-Last oder im Akkubetrieb.
- **Qualität**: maximal 30 fps mit vollen Effekten.

Der **Vollbild-Visualizer** ist zusätzlich separat abschaltbar; der kleine Visualizer in
der Player-Leiste bleibt davon unabhängig. Live-Hintergründe und bewegte Cover pausieren
weiterhin automatisch, wenn das Fenster verborgen ist. Ton, Audio-Kette und EQ bleiben
von allen Leistungsstufen unberührt.

### Freunde (Social, Beta, optional)

Sieh, was deine Freunde gerade hören, und reagiere mit 🔥 ❤️ 😂 🎧 👀. Standardmäßig **aus**
und erst nach einer Erklärung einschaltbar. Kein Konto mit E-Mail oder Passwort: Dein PC erzeugt
einen Schlüssel (privat verschlüsselt über `safeStorage`, verlässt das Gerät nie), jede Anfrage
wird signiert. Du bekommst einen Zufallsnamen wie „Leiser Komet 42 · K7Q2“; ein eigener Name
wird gefiltert. Kontakt nur per Freundescode (Link `…/cleanmusic/f/#F1-…` oder QR) – niemand
kann dich suchen, es gibt keinen Chat. Ein Code gilt **für eine Person** (24 h) oder – ab 2.8 –
**für mehrere** (24 h oder 7 Tage, bis zu 30 Personen; einmal in den Discord posten reicht). Du
siehst unter „Deine offenen Codes“, wie oft er benutzt wurde, und ziehst jeden einzeln zurück. Wer
einlöst, schickt dir eine Anfrage („Alle annehmen“ für viele auf einmal) – oder du wählst „Ohne
Nachfrage annehmen“. Greift doch einmal eine Grenze („zu viele Anfragen“), sagt die App, welche
und wann es wieder geht. „Meine Aktivität zeigen“ ist extra
und ebenfalls aus; geteilt werden nur Titel, Artist und Such-Referenz, nie lokale Dateien oder
Radio, und nach 10 Minuten verfällt es. Antippen spielt den Song bei dir. **Gruppen** (per
Gruppencode, bis 30 Leute): Die Wochenkarten aktualisieren sich von selbst zu einer Rangliste, dazu
eine gemeinsame Gruppen-Playlist (bis 200 Titel), die du auch als eigene Playlist übernehmen kannst.
**Gemeinsam hören** (Raumcode `R1-…`, bis 20 Leute) teilt nur den gerade laufenden Titel – jedes
Gerät sucht ihn selbst und spielt ihn mit. Freunde lädst du direkt aus dem Raum ein (ein Klick,
kein Code, „Alle online einladen“ für mehrere oder „Alle in die Jam einladen“); der Host kann den
Raum benennen („Lenas Wohnzimmer“), und die Einladung zeigt Name, Anzahl und Jam. Eingeladene sehen
sie mit Restzeit in ihrer Freundesliste und sind mit „Beitreten“ dabei, 10 Minuten lang gültig. Wer selbst pausiert oder spult, hört für sich weiter
(„Wieder synchron“ holt zurück). Mit **Jam** darf jede Person Titel in eine gemeinsame
Warteschlange legen; der Host spielt sie der Reihe nach ab. „Algorithmus aus“ hält im Raum den
Autoplay an, und die Freundesliste aktualisiert sich im offenen Tab alle 10 Sekunden. Volle Titel
brauchen auf jedem Gerät ein Quellen-Plugin – ohne Plugin läuft die 30-Sekunden-Vorschau. Mit
„Im Raum nur Vorschauen“ spielt auch der Host bewusst die Vorschau, damit alle ohne Plugin
dasselbe hören.

Ab 2.0 ist der CleanMusic-Social-Server fest eingetragen (Cloudflare Worker, Daten in der EU);
die Ansicht **Freunde** erscheint dann in der Seitenleiste. Code und Anleitung für einen eigenen
Server stehen in [`server/social/README.md`](server/social/README.md). Was gespeichert wird:
[Datenschutz für Social](https://bellocccyt.github.io/cleanmusic/privacy/social/).

### Discord Rich Presence (optional)

Zeigt in deinem Discord-Profil „Hört CleanMusic“ mit Titel, Artist, Cover,
Fortschrittsbalken und einem *Anhören*-Link. Läuft lokal über den
Discord-Client (IPC), standardmäßig **aus**. Ab 1.26.0 sehen Freunde zusätzlich den Knopf
**„In CleanMusic anhören“**, der den Song bei ihnen öffnet (abschaltbar; nie für lokale
Dateien oder Radio; du selbst siehst den Knopf nicht – das macht Discord so).

1. Im [Discord Developer Portal](https://discord.com/developers/applications)
   „New Application“ anlegen, Name z. B. *CleanMusic*.
2. Die **Application ID** unter *Einstellungen → Verbindungen → Discord Rich Presence*
   eintragen, *Speichern*, Schalter an.
3. Optional ein Bild namens `logo` unter *Rich Presence → Art Assets*
   hochladen (wird gezeigt, wenn ein Titel kein Cover hat oder „Cover
   anzeigen“ aus ist).

### Live-Radio

Unter **Radio** findest du tausende öffentliche Sender über die
[Radio-Browser-API](https://www.radio-browser.info/):

- Genre-Filter (Pop, Rock, Electronic, Jazz, Techno, Schlager, 80s, 90s …)
- Sendersuche
- **Volle Songs, kein Login, kein DRM** – die Sender streamen öffentlich
- LIVE-Anzeige statt Fortschrittsbalken
- **Jetzt läuft**: Viele Sender schicken den aktuellen Titel mit; CleanMusic liest ihn aus dem Stream und zeigt Song und Artist im Player, im Vollbild, im Mini-Player und in der Windows-Medienanzeige – darunter den Sendernamen.
- **Song in die Playlist**: Der +-Knopf im Player sucht den laufenden Titel im Katalog und legt ihn direkt in eine Playlist.
- **Gerade im Radio gelaufen**: CleanMusic merkt sich die mitgeschickten Titel deiner Sender (bis zu 7 Tage, nur lokal – abschaltbar in Einstellungen → Wiedergabe). Unter **Radio → „Gerade im Radio gelaufen“** stehen die letzten 20 mit Sender und Uhrzeit; die Suche findet ältere, ▶ spielt einen Titel, ＋ legt ihn in eine Playlist, „Verlauf leeren“ räumt mit Rückfrage auf. Sender ohne Titel-Infos (z. B. die Web-App) blenden den Abschnitt aus.
- läuft im selben Player wie lokale Titel und Vorschauen

### Warteschlange & Autoplay

- **„Als Nächstes abspielen“** und **„Zur Warteschlange hinzufügen“** über das
  +-Menü oder per **Rechtsklick** auf jeden Titel. Eingereihte Titel kommen immer
  zuerst – auch bei Zufallswiedergabe und wenn du eine andere Liste startest.
- **Warteschlange** (Listen-Symbol in der Player-Leiste): läuft gerade, von dir
  eingereiht, Rest der Liste, Autoplay. Ziehen zum Sortieren, ✕ zum Entfernen,
  Klick zum Abspielen.
- **Autoplay** (Standard an): Sobald die Warteschlange zu Ende ist, laufen passende
  Vorschläge weiter (Artist-Radio, bei Plugin-Titeln deren verwandte Titel) – auch nach
  Songwünschen aus dem Chat. Abschaltbar in der Warteschlange oder unter
  *Einstellungen → Wiedergabe*.

### Player

- Shuffle mischt die Warteschlange wirklich: kein Titel kommt doppelt, bevor alle
  dran waren; Ausschalten stellt die alte Reihenfolge wieder her. Repeat
  (aus / alle / Titel) mit gespeichertem Zustand
- Queue aus lokalen Titeln, Vorschauen, Plugin-Titeln, Radiosendern, Favoriten
  oder Playlists
- Cover, Artist und Quellen-Badge im „Now Playing" (z. B. *30 s Vorschau*,
  *Voll · Quelle des Plugins*, *Radio · LIVE*)
- ♥ und + für den laufenden Titel direkt im Player
- **Tempo** (Slowed / Sped up): 0,8×, 0,9×, 1×, 1,1× oder 1,25× über den Knopf in der
  Player-Leiste, die Befehlspalette oder Einstellungen → Wiedergabe. Mit
  **„Tonhöhe mitziehen"** (Standard) klingt es wie Slowed/Nightcore, aus bleibt die Stimme
  gleich hoch. Radio und Podcasts behalten ihr Tempo, ein Gast im Raum hört immer 1×; im
  Vollbild steht das Tempo als kleine Plakette. Nichts wird verändert oder exportiert.
- **Fokus-Timer (Pomodoro)**: 25 Minuten Fokus, 5 Minuten Pause, nach vier Runden 15 Minuten
  (eigene Längen 5–90 Minuten in den Einstellungen). Start/Stopp im Schlaf-Timer-Menü und in
  der Befehlspalette, die Restzeit steht neben dem Schlaf-Timer im Player. In der Pause wird
  die Musik leiser (Faktor 0,3) oder pausiert, ein kurzer, leiser Ton meldet den Wechsel.
  Der laufende Timer übersteht keinen Neustart.

### Musik-Wecker & Hintergrund-Geräusche

- **Musik-Wecker** (Schlaf-Timer-Menü → „Musik-Wecker …“ oder Befehlspalette):
  Uhrzeit mit Wochentagen (kein Tag = jeden Tag), Ziel aus **Favoriten (gemischt)**,
  **„Meine Sender“**, einer **Playlist** oder einem **Mix**, Schlummern 5/10 Minuten,
  Einblenden 30–120 Sekunden. Zur Weckzeit kommt das Fenster nach vorn, die Musik startet
  leise und wird lauter; eine Karte bietet „Schlummern“ und „Aus“. Optional „PC bis zum
  Wecker wach halten“ (`powerSaveBlocker`), sonst nichts. **Ehrlich:** Der Wecker klingelt
  nur, solange CleanMusic läuft (auch minimiert im Infobereich) – es gibt keine
  Windows-Aufgabenplanung und kein Aufwecken aus dem Standby.
- **Hintergrund-Geräusche** (Knopf in der Player-Leiste, Befehlspalette oder Schlaf-Menü):
  Regen, Kaminfeuer, Wellen, Wind sowie weißes, rosa und braunes Rauschen – **komplett
  live per Web Audio erzeugt**, keine Audiodateien. Mehrere gleichzeitig mischbar, jede
  mit eigenem Regler und Gesamtlautstärke, dazu Presets (Regen, Kamin, Wellen, Nacht,
  Gewitter). Stummschalten, Schlaf-Timer und der Wecker wirken mit; der eigene
  Audio-Kontext wird ausgesetzt, sobald alles aus ist. Läuft auch in Web-App und auf
  Android, nicht im TV Lite.

### Einstellungen

Die Einstellungen sind in sechs Kategorien gegliedert: **Wiedergabe**, **Klang**,
**Darstellung**, **Plugins**, **Verbindungen** und **System**. Jede Kategorie zeigt nur
ihre eigenen Optionen; die Tab-Leiste bleibt beim Scrollen oben stehen.

## Neu in 1.13: Klang, Creator & Live-Hintergründe

- **10-Band-Equalizer** mit Neutral, Bass-Boost, Stimme/Podcast, Hell, Warm, Laptop,
  Kopfhörer, Elektronisch und Akustik sowie bis zu zehn eigenen Presets. Die vorhandenen
  Bass-/Höhen-Regler bleiben erhalten.
- **Cutter-Projekte** sammeln Titel und Credits für ein Video. Erfolgreiche „Nur Cutting“-Downloads
  werden dem aktiven Projekt hinzugefügt; Credits lassen sich nach Lizenz sortiert kopieren oder
  als `.txt` im Unterordner `_Projekte` des Cutting-Ordners speichern.
- **WAV-Ausschnitte** können Fade-in/Fade-out, Normalisierung auf −1 dBFS und einen Loop-Übergang
  erhalten. Bei CC BY nennt die Credit-Datei die gewählten Änderungen.
- **Dein Rückblick als Bild:** Story (1080×1920) oder Post (1080×1080), speichern oder kopieren.
  Das Bild enthält Theme-Farben und Top-Listen, aber keine Cover.
- **Wöchentliche automatische Backups** sind optional und gehen in einen selbst gewählten Ordner.
- **Tägliche automatische Sicherung (ab 2.18.1, Windows/Linux):** CleanMusic legt jeden Tag eine
  Sicherung deiner Daten unter `%APPDATA%\CleanMusic\backups` an (`auto-JJJJ-MM-TT.json`; es bleiben die
  letzten sieben Tage und die mit der meisten Hörzeit). Fehlen beim Start plötzlich Daten, etwa nach einer
  vollen Festplatte, fragt CleanMusic, ob es die letzte Sicherung zurückholen soll. Von Hand geht das unter
  Einstellungen → System → „Sichern & Wiederherstellen“. Unter 500 MB freiem Platz warnt CleanMusic.
  Die Sicherung liegt auf derselben Festplatte – gegen einen Defekt hilft ein Backup in einem anderen Ordner
  oder der Geräte-Abgleich.
- **Datensicherung bei Updates:** Muss ein Update gespeicherte Daten umbauen, legt CleanMusic vorher
  automatisch eine Sicherung unter `%APPDATA%\CleanMusic\backups` an (die letzten fünf bleiben).
  Beschädigte Einträge werden nicht gelöscht, sondern beiseitegelegt; CleanMusic sagt dir Bescheid.
  CleanMusic behält dort höchstens fünf eigene `cleanmusic-backup-*.json`-Dateien; kein Konto,
  keine Cloud-Synchronisierung.
- **Live-Hintergründe:** Lava-Lampe, Wellen, Synthwave-Gitter, Partikel-Nebel und Regen auf Glas.
  Optional ein eigenes MP4/WebM/GIF (max. 300 MB); es bleibt am ursprünglichen Speicherort, wird
  stumm abgespielt und nie in die Musik-Audio-Kette geleitet. Animationen pausieren im Hintergrund,
  bei „Bewegung aus“, `prefers-reduced-motion` und optional im Akkubetrieb.
- **Theme-Hintergründe (Bild):** fünf echte Bilder hinter der ganzen App, langsam fahrend und von
  einem dunklen Schleier gedämpft, damit Listen lesbar bleiben. In *Einstellungen → Darstellung →
  Hintergrund* als Vorschau-Karten: „Feuer & Eis“ (Flammenwand links, Plasma und Blitze rechts, ohne
  Schriftzug – eigener Code `FV-FIRE-ICE`, nicht der allgemeine Supporter-Code), dazu „Neon-Stadt“,
  „Gewitter“, „Polarlicht“ und „Abendrot“ frei wählbar. Nichts wird erzwungen: Standard bleibt „Keiner“.
  Die Bilder liegen in `renderer/assets/backgrounds/`; „Neon-Stadt“, „Gewitter“, „Polarlicht“ und
  „Abendrot“ entstehen mit `node tools/make-backgrounds.js` neu, „Feuer & Eis“ ist eine gelieferte
  Vektorgrafik und bleibt dabei unangetastet.

### Handy-Fernbedienung, Mini-Player & Windows

- **Handy-Fernbedienung** (*Einstellungen → Verbindungen → Handy-Fernbedienung*): schaltet einen lokalen
  Webserver auf Port 4790 ein und zeigt Link + QR-Code. Sie funktioniert im selben privaten
  WLAN, braucht bei jeder Anfrage den geheimen Schlüssel und akzeptiert nur Loopback bzw.
  private IPv4-Adressen. Standardmäßig **aus**; ein neuer Link widerruft den alten.
- Die Fernbedienung steuert Wiedergabe, Position, Lautstärke, Favorit und Warteschlange und
  sucht ausschließlich im Vorschau-Katalog – keine lokalen Dateien und keine Stream-Downloads.
  Sie zeigt außerdem die aktuelle Songtext-Zeile mit der nächsten Zeile; der Knopf **Songtext**
  blendet sie ein und aus (gemerkt pro Gerät).
- **Sicherheit:** Erlaube die Windows-Firewall beim ersten Dialog nur für **Private Netzwerke**.
  Die Verbindung ist unverschlüsseltes HTTP im LAN. Verwende sie nicht in fremden/öffentlichen
  WLANs und teile QR-Code oder Link nur mit vertrauten Geräten.
- **Party-Modus** (*Einstellungen → Verbindungen → Party-Modus*): Gäste im selben WLAN scannen
  einen QR-Code und wünschen sich Songs – ohne App, ohne Konto. Jede Party bekommt einen
  **eigenen Schlüssel**, der beim Beenden ungültig wird; er öffnet nur die Gästeseite
  (Jetzt-läuft, Suche, Wunsch, eigene Wünsche) und niemals Steuerung, Lautstärke oder
  Warteschlange. Der normale Fernbedienungs-Schlüssel bleibt unverändert. Grenzen: 30 Gäste,
  3 offene Wünsche je Gast, ein Wunsch alle 30 Sekunden, keine Duplikate. Angenommene Wünsche
  laufen durch denselben Songwunsch-Weg („von …“ in der Warteschlange). Optional werden
  Wünsche automatisch angenommen; „Nur stream-sichere Titel“ nutzt den bestehenden Filter.
  Standardmäßig **aus**, alles bleibt im lokalen Netz.

- **CleanMusic-Konto** (*Einstellungen → Profil*, ab 2.19; vorher „Geräte & Abgleich“): sichert
  Favoriten, Playlists, Ordner, „Später hören“, Einstellungen, Geschmack, Hörzeit, Verlauf, Erfolge,
  freigeschaltete Extras, gefolgte Artists, Podcast-Abos, Video-Credits und deine Freunde – und bringt
  alles auf jedes Gerät. **Ohne E-Mail, Namen und Passwort:** Das Konto ist eine **20-stellige
  Kontonummer**. Wer sie kennt, kommt an das Konto – also wie ein Passwort aufheben. Neuer PC?
  *Anmelden*, Nummer eingeben, alles ist wieder da. Optional schützt ein **zweiter Faktor** (Code aus
  einer Authenticator-App plus acht Ersatz-Codes) die Anmeldung. Weitere Geräte gehen auch ohne Nummer
  per **QR-Code/Link** (10 Minuten, einmalig). **Ende-zu-Ende verschlüsselt:** Der Server sieht nur
  Prüfwerte, verschlüsselte Datensätze mit Zeitstempel/Größe und die Art der Geräte (z. B. „Windows-PC“). Alle Geräte **und**
  die Nummer weg = Daten weg. Kontonummer tauschen, Geräte entfernen, abmelden und „Alles auf dem Server
  löschen“ gehen im selben Panel. Alte Notfall-Codes (ab 2.12) funktionieren beim Anmelden weiter.
  Abgeglichen wird beim Start, 5 Sekunden nach Änderungen gebündelt, beim Verstecken und sonst alle
  2 Minuten; ohne Netz bleiben Änderungen vorgemerkt. Standardmäßig **aus**; ohne sicheren
  Schlüsselspeicher bleibt das Konto aus.
  **Auch auf dem Handy und in der Web-App:** Der PC zeigt den QR-Code; die Android-App öffnet
  `cleanmusic://sync`-Links aus der Kamera-App oder der Seite `…/k/` direkt und fragt vor dem Koppeln.
  Auf Android liegt der Schlüssel im **Android-Keystore**, in der Web-App im lokalen Speicher des
  Browsers; ein QR-Code zum Weitergeben erscheint nur am PC (Handy/Web zeigen Link + Code).

- **ListenBrainz** (optional, *Einstellungen → Verbindungen*): Schickt den Hörverlauf an die
  offene Last.fm-Alternative. **Standardmäßig aus**; der Token liegt verschlüsselt im
  Windows-Schlüsselspeicher (ohne sicheren Speicher bleibt die Funktion aus). „Prüfen“ zeigt
  den Benutzernamen, „Trennen“ löscht den Token. Gezählt wird nach **50 % oder 4 Minuten**
  (Titel mindestens 30 s), **nie** bei Radio, Podcasts oder 30-Sekunden-Vorschauen. Gesendet
  werden ausschließlich Titel, Artist, Album und Dauer – keine Pfade, Links oder Geräteinfos.
  Offline warten bis zu 500 Einträge und werden mit Backoff (429 mit `Retry-After` beachtet)
  nachgesendet.
- Der **Mini-Player** bleibt beim Wechseln ins kleine Fenster im Hintergrund mit dem Hauptfenster
  verbunden; optional immer im Vordergrund. Er zeigt die aktuelle Songtext-Zeile und die nächste;
  lange Zeilen laufen einmal durch (bei reduzierter Bewegung nicht). Die Windows-Taskleiste hat
  Zurück/Play-Pause/Weiter und optional Fortschritt.
- Optional: globale `Strg+Alt`-Tastenkürzel (standardmäßig aus), Start mit Windows sowie
  *Einstellungen → System → Diagnose kopieren*. Fehler werden nur im Arbeitsspeicher gehalten;
  der Diagnosebericht enthält keine Telemetrie und ersetzt den Benutzerordner durch `~`.

---

## Updates

CleanMusic sucht **bei jedem Start und danach alle 2 Stunden** nach einer neuen Version (abschaltbar unter
*Einstellungen → System → Updates*, dort gibt es auch **Jetzt suchen**). Ist eine da,
erscheint unten rechts ein Hinweis:

Unter Windows erscheint außerdem sofort eine Systembenachrichtigung, auch wenn CleanMusic
minimiert/im Infobereich läuft. Nach vollständigem Beenden gibt es keine Benachrichtigungen:
CleanMusic betreibt keinen Hintergrunddienst.

- **Installiert (Setup):** *Updaten* lädt den neuen Installer, prüft Größe und
  SHA-256-Prüfsumme; nach *Jetzt installieren* schließt sich CleanMusic kurz,
  installiert das Update ohne Rückfragen und startet von selbst neu.
- **Portable EXE und AppImage** aktualisieren sich selbst: *Updaten* lädt
  die neue Datei neben deine jetzige, prüft Größe und SHA-256-Prüfsumme und
  startet sie nach *Jetzt neu starten*. Die alte EXE kannst du danach löschen.
- Deine Daten bleiben in jedem Fall, weil sie im App-Profil liegen.
- Aus dem Quellcode gestartet gibt es einen Link zur Download-Seite.

Gefragt wird nur die öffentliche Release-Liste dieses Repositorys auf GitHub,
ohne persönliche Daten.

---

## Plugins (optional)

CleanMusic kann **Quellen-Plugins** laden – einzelne `.js`-Dateien, die weitere
Quellen für Suche, volle Titel und Vorschläge anbinden. **Es werden keine
Plugins mitgeliefert.**

1. Wähle in *Einstellungen → Plugins* **Plugin-Datei hinzufügen …** und öffne
   eine `.js`-Datei. Du kannst sie auch per Drag & Drop auf den Plugin-Bereich
   ziehen. CleanMusic kopiert die Datei in deinen Plugin-Ordner im App-Profil
   (z. B. `%APPDATA%\CleanMusic\plugins`).
2. Die Plugin-Liste wird automatisch neu eingelesen. Das Plugin bleibt
   **ausgeschaltet**. Erst beim Aktivieren wird es geladen – nach einer
   Rückfrage, denn Plugins laufen mit vollen Rechten.
3. Liegt im Profil schon eine Datei mit demselben Namen, fragt CleanMusic vor
   dem Überschreiben. Nach dem Ersetzen bleibt das Plugin ausgeschaltet.

Ein aktives Plugin kann:

- **Suchen:** eigener Trefferblock in der Suche.
- **Volle Titel abspielen:** CleanMusic streamt die URL, die das Plugin liefert.
- **Abgleichen:** Apple-Music-/Deezer-Vorschauen als vollen Titel abspielen
  (eigener Schalter, sonst läuft die 30-s-Vorschau).
- **Vorschläge:** verwandte Titel zu deinen Favoriten aus dieser Quelle.

Was ein Plugin tut und ob das bei der jeweiligen Quelle erlaubt ist, liegt in
der Verantwortung von dir bzw. der Person, die das Plugin geschrieben hat.
Die Schnittstelle ist in [docs/PLUGIN-API.md](docs/PLUGIN-API.md) beschrieben.
Ein Plugin mit `charts()` bekommt auf der Startseite unter *Trending & Neuheiten*
einen eigenen Reiter (z. B. Top-Listen seiner Quelle).
Seit **API v2** können Plugins auf Titelwechsel reagieren, den Player steuern
und eigene Einstellungsfelder in ihrer Plugin-Karte anzeigen; v1-Plugins laufen
unverändert. Seit **API v3** (1.25.0) nennt ein Manifest-Kopf die Berechtigungen,
und das Plugin bekommt nur diese; ab 2.0 kommen `library:read` (Favoriten,
Playlists, Verlauf, Warteschlange, lokale Titel ohne Dateipfade lesen) und
`ui:panel` (eigene Panels in der Plugin-Karte oder auf der Startseite) dazu. Siehe auch die Hinweise zu Plugins in [LEGAL.md](LEGAL.md).

### Volle YouTube-Titel: yt-dlp-Plugin (optional, eigenes Repository)

Das yt-dlp-Plugin liegt in einem **eigenen Repository** und gehört nicht zu CleanMusic:
**[github.com/BellocccYT/cleanmusic-plugin-ytdlp](https://github.com/BellocccYT/cleanmusic-plugin-ytdlp)**.
Damit spielt CleanMusic volle Titel von YouTube statt der 30-Sekunden-Vorschauen – Suche,
Abgleich von Vorschauen, YouTube-Mixes, Charts und YouTube-Playlists per Link.

> [!WARNING]
> **Nutzung auf eigene Verantwortung und eigenes Risiko.** **yt-dlp wird benötigt** und ist
> nicht enthalten – das Plugin ruft nur das yt-dlp auf, das du selbst installiert hast. YouTube
> erlaubt in seinen Nutzungsbedingungen keinen Zugriff über Drittprogramme wie yt-dlp.

1. yt-dlp installieren: `winget install yt-dlp.yt-dlp` (bringt Deno und FFmpeg mit).
2. [`ytdlp.js` herunterladen](https://github.com/BellocccYT/cleanmusic-plugin-ytdlp/releases/latest/download/ytdlp.js)
   – der Link zeigt immer auf die neueste Version.
3. *Einstellungen → Plugins → **Plugin-Datei hinzufügen …*** → `ytdlp.js` wählen, einschalten
   und die Rückfrage bestätigen.

Ausführliche Anleitung, Tipps und alle Versionen stehen im Plugin-Repository.

### Streamer.bot (optionales Plugin)

[`extras/plugins/streamerbot.js`](extras/plugins/) bringt Twitch-Chat-Befehle über
Streamer.bot: `!song` postet den aktuellen Titel, `!skip` und `!pause` steuern
CleanMusic (Token-geschützt, nur lokal). Optional **Songwünsche** mit `!sr`,
`!wrongsong` und `!wishes` – mit Limits pro Zuschauer, in der Warteschlange als
„Wunsch von …“ markiert. Seit 1.4 (Plugin 1.2.0) auch **per Link** – Spotify, Deezer,
Apple Music und YouTube (mit Quellen-Plugin): Der Wunsch kommt **als Nächstes** und
landet zusätzlich in der Playlist „Songwünsche aus dem Chat“. Ein **KI-Filter** lehnt
gekennzeichnete KI-Songs ab („AI Cover“, „Suno“, „KI-generiert“ …) – er erkennt nur,
was gekennzeichnet ist. Seit Plugin 1.3.0 meldet CleanMusic **Titelwechsel per
WebSocket** an Streamer.bot und ruft dort eine Action auf (Titel, Artist, Album,
Cover, Link, Quelle, Länge, Wiedergabestatus); optional mit Passwort, mit
automatischem Neuaufbau. Anleitung:
[extras/plugins/README.md](extras/plugins/README.md#streamerbot-streamerbotjs).

### OBS Now-Playing (optionales Plugin)

Ab Plugin 1.1.0: zehn Stile – Karte, Leiste, Nur Text, **Plattenspieler** (Cover dreht
sich), **Neon**, **Glas**, **Equalizer**, **Laufschrift**, **großes Cover** und
**Songtext** – plus eine zweite Quelle **„Als Nächstes“** (`/upnext`, nur Wünsche:
`/upnext?only=requests`), die die kommenden Titel und Songwünsche mit Namen zeigt.

Im Repository liegt unter [`extras/plugins/obs-overlay.js`](extras/plugins/)
ein fertiges Plugin für Streamer: Es zeigt den laufenden Titel als
**transparentes Overlay in OBS** (Browserquelle, Stil *Karte mit Cover*,
*Schmale Leiste* oder *Nur Text*, live aktualisiert) und schreibt auf Wunsch
`nowplaying.txt`, `title.txt`, `artist.txt` und `cover.jpg`. Der kleine
Server läuft nur auf `127.0.0.1`. Ab Plugin 1.2.0 erstellt es eine Datei, die du in OBS
ziehst: Sie verbindet sich von selbst, auch wenn OBS zuerst startet. Es ist **nicht** in der EXE enthalten –
hinzufügen wie jedes andere Plugin, Anleitung in
[extras/plugins/README.md](extras/plugins/README.md).

### OBS Audio-Visualizer (optionales Plugin)

Ab 1.15.0 liegt unter
[`extras/plugins/obs-visualizer.js`](extras/plugins/) ein echter,
musikreaktiver Visualizer für OBS: **Balken**, **Spiegel**, **Kreis** oder
**Welle** folgen dem Live-Spektrum aus CleanMusic, die Farben kommen aus dem
Cover. Einfach die Datei aus **OBS-Datei erstellen** in OBS ziehen (ca. 800 × 300, Kreis
420 × 420). Das Plugin meldet CleanMusic dafür `visualizer: true`; nur dann
schickt die App das Spektrum etwa 25-mal pro Sekunde an den lokalen Server.
Ab Plugin 1.3.0 kommen Effekte nach dem Vorbild des OBS-Plugins „Waveform“
dazu: **gestufte Balken**, **Kreis gestuft**, **Kreis-Kurve**,
**Pegelanzeige** (auch gestuft), **Pegel-Verlauf**, Farbmodi (einfarbig,
Verlauf, nur Linien, pulsierend, dreifarbig), eigene Farben, Glättung/Trägheit,
Frequenzbereich, gespiegelte Frequenzen, Halbkreis und Drehung, Lautstärke
angleichen, Ausblenden bei Stille und Verzögerung.
Anleitung: [extras/plugins/README.md](extras/plugins/README.md#obs-audio-visualizer-obs-visualizerjs).

---

## Android, Android TV und Fire TV

Die Android-App ist ein eigenes Projekt in `mobile/` mit eigenen Versionen
(`mobile-1.1.0`) und eigenen Release-Dateien `CleanMusic-Android-<version>.apk`.
Sie läuft parallel zu den Desktop-Versionen; deren Asset-Namen und Updater
bleiben unverändert.

- **Eine APK für alles:** Handy, Tablet, Android TV, Google TV und Fire TV.
  Die App erkennt das Gerät (`UiModeManager`) und startet auf dem Fernseher
  automatisch **CleanMusic TV Lite**.
- **Keine eingebetteten Streaming-Web-Player:** „In Spotify / YouTube Music /
  Apple Music öffnen“ übergibt den Titel per Deep Link an die offizielle App.
- **Keine Plugins, kein yt-dlp, keine Stream-Downloads:** Node-Code läuft auf
  Android nicht. Die Regeln aus `AGENTS.md` gelten unverändert.
- **Mit dabei:** Vorschauen (Deezer/Apple), Radio, Charts, Favoriten, Playlists,
  Verlauf, Rückblick, Songtexte mit Effekten, Themes, Live-Hintergründe,
  Plattenspieler, Visualizer, Songs teilen und lokale Musik über die
  Android-Mediathek (nur nach Rückfrage).
- **Hintergrund-Wiedergabe:** Benachrichtigung, Sperrbildschirm und
  Kopfhörer-Tasten über `MediaSession` und einen Foreground-Service.
- **Eingebauter Updater:** prüft beim Start und alle 6 Stunden die
  GitHub-Releases (`mobile-*`), lädt die APK, prüft Größe und SHA-256 und
  öffnet den Android-Installer.
- **TV Lite:** kein Cutter, keine Downloads, keine Wellenform/BPM, kein
  Rückblick, keine Plugins, kein Playlist-Import, keine lokale Musik und keine
  Ansicht „Erweitert“ – diese Teile werden auf dem Fernseher gar nicht geladen.
  Bedienung über QR-Code und Handy (`/api/state`, `/api/cmd`, `/api/search`,
  `/api/queue`, `/api/events`, `/api/radio`, `/api/favorites`).
- **Fernbedienung als Notlösung:** Fokus-Navigation, Play/Pause, Weiter/Zurück,
  Lautstärke und Zurück-Taste funktionieren immer.

Bauen, Signieren und Testen: [`mobile/README.md`](mobile/README.md).

## Was es bewusst **nicht** macht

- DRM-Streams entschlüsseln oder Streams speichern / herunterladen (Downloads
  gibt es nur für frei lizenzierte Dateien aus dem Cutter-Modus)
- Podcast-Folgen herunterladen – Podcasts werden ausschließlich gestreamt
  (öffentliche Feeds), es gibt keinen Download-Knopf
- Plugins oder Downloader mitliefern
- Werbung blockieren
- Einen „einen Player für alle" vortäuschen: Spotify, TIDAL, Amazon & Co.
  bleiben in ihren offiziellen Web-Playern

Ein Musik-Launcher funktioniert wie Heroic nur in einer Hinsicht: Er **startet**
den richtigen Player. Er ersetzt ihn nicht, weil Musik – anders als DRM-freie
Spiele-Binaries – serverseitig verschlüsselt gestreamt wird.

---

## Starten

```powershell
npm.cmd install
npm.cmd start
```

Falls PowerShell Skripte blockiert (`npm.ps1 cannot be loaded`), immer
`npm.cmd` statt `npm` verwenden.

Falls Electron nach der Installation nicht startet ("Electron failed to install
correctly"), den Binary-Download einmal manuell nachholen:

```powershell
node node_modules/electron/install.js
```

Entwicklung mit DevTools:

```powershell
npm.cmd run dev
```

Smoke-Test (Fenster bleibt unsichtbar, eigenes Wegwerf-Profil – deine
Favoriten werden nicht angefasst): prüft Renderer, Vorschauen, Radio,
Favoriten, Playlists und Vorschläge.

```powershell
npm.cmd run smoke
```

Zusätzlich das erste gefundene Plugin aktivieren und durchspielen (Suche,
voller Titel, Abgleich, Vorschläge – dauert je nach Plugin ~1 Minute):

```powershell
npm.cmd run smoke:plugin
```

Im Entwicklungsmodus (`npm.cmd start`) wird zusätzlich der Projektordner
`plugins` durchsucht; in der fertigen EXE nur der Plugin-Ordner des Profils
und `plugins` neben der portablen EXE.

## Fertige EXE bauen

```powershell
npm.cmd run build:win
```

Ergebnis:

- `release\CleanMusic-1.1.0-setup.exe` – **Installer** (ein Klick, pro Benutzer,
  ohne Admin-Rechte; installiert nach `%LOCALAPPDATA%\Programs\cleanmusic`)
- `release\CleanMusic-1.1.0-portable.exe` – **eine einzelne portable EXE**,
  kein Installer, einfach doppelklicken
- `release\win-unpacked\CleanMusic.exe` – entpackte Variante, startet etwas
  schneller (Ordner muss zusammenbleiben)

`release/` bleibt aus Git ausgeschlossen. Für eine Weitergabe hängst du die
EXE-Dateien als Assets an ein GitHub Release (macht der Workflow bei einem
`v*`-Tag), statt sie ins Repository zu committen.

Die EXE ist nicht code-signiert. Windows SmartScreen zeigt beim ersten Start
„Windows hat den PC geschützt" → **Weitere Informationen** →
**Trotzdem ausführen**. Für eine signierte Version braucht es ein
Code-Signing-Zertifikat.

## Linux / AppImage

AppImages müssen auf Linux gebaut werden – electron-builder kann sie nicht
unter Windows cross-kompilieren.

```bash
npm run build:linux
```

Ergebnis: `release/CleanMusic-1.1.0.AppImage`.

Alternativ über GitHub Actions: Das Workflow-File
`.github/workflows/build.yml` baut bei jedem `v*`-Tag das Linux-AppImage und legt
das GitHub-Release als Entwurf an. Die Windows-Dateien kommen vom Build-PC, weil nur
dort das CastLabs-EVS-Konto für die VMP-Signatur liegt; danach wird der Entwurf
veröffentlicht.

**Widevine unter Linux:** Seit 2.18.0 lädt das AppImage sein Widevine-CDM beim
ersten Start selbst nach. Klappt das nicht oder lehnt ein Dienst die Lizenz ab,
bleibt der „Im Browser öffnen"-Fallback. Details: [LEGAL.md](LEGAL.md).

---

## Bedienung

- **Sidebar** → Dienst anklicken: der offizielle Web-Player öffnet sich eingebettet.
- **Bibliothek** → Favoriten, lokale Musik, deine Playlists, *Neue Playlist*.
- **Optionale Erfolge** (Bibliothek → Erfolge): 112 Meilensteine fürs
  Hören, Sammeln, Entdecken und Machen. Jeder Erfolg gibt Punkte; alle 10 Punkte
  gibt es einen Schlüssel. Schlüssel öffnen ausschließlich **neue Profil-Abzeichen**
  (12 Stück, vom „Anfang“ bis „Marathon“) – alle bestehenden Funktionen, Themes,
  Hintergründe, Effekte und Extras bleiben frei nutzbar. Erreichte Erfolge
  erscheinen als große Einblendung mit kurzer Fanfare (abschaltbar). Alles bleibt
  lokal, lässt sich jederzeit ausschalten und reist im Backup mit.
- **Suche oben** → Enter: Treffer mit Vorschau (und mit aktivem Plugin dessen Treffer).
- **♥ / +** an jedem Titel, auch im Player unten links.
- **Drag & Drop** von Titeln auf Favoriten oder Playlists in der Seitenleiste.
- **Lokale Musik** → Ordner hinzufügen, Titel anklicken, unten abspielen.
- **Einstellungen** → Plugins, System-Browser, Sessions zurücksetzen,
  MusicKit-Fenster.
- **Cutter-Modus** → Kategorien durchklicken, Kopier-Knopf sammelt Credits.
- **Strg K** öffnet die Befehlspalette: Bereiche, Wiedergabe (auch
  „Überrasch mich“ und Mini-Player), Schlaf-Timer, Einstellungen, Playlists,
  Dienste und die letzten Suchen; tippen filtert, Pfeiltasten wählen, Enter
  führt aus. Mit Text wird daraus direkt eine Suche.
- **/** springt ins Suchfeld, **Esc** schließt Warteschlange, Menüs und Dialoge.
- **Leertaste** startet/pausiert überall (außer beim Tippen und in Dialogen).
- **L** legt den laufenden Titel in die Favoriten (auch außerhalb des Vollbilds).
- **F** öffnet den Vollbild-Player (Leertaste, Pfeiltasten, N/P, Esc).
- **M** stumm, **+ / −** lauter/leiser, **Mausrad** auf dem Lautstärkeregler.
- **Infobereich (Tray):** Symbol mit aktuellem Titel, Play/Pause, Weiter, Zurück.
  Optional läuft CleanMusic beim Schließen dort weiter (*Einstellungen → System*).
- **Schlaf-Timer** (Mond-Symbol in der Player-Leiste): Stopp nach 15–90 Minuten
  oder am Ende des Titels – die Musik blendet vorher 12 Sekunden aus, „5 Minuten
  mehr“ verlängert.
- **Weiterhören:** Lange lokale Titel (ab 10 Minuten, etwa DJ-Sets, Hörspiele
  oder Live-Mitschnitte) starten auf der Startseite unter „Weiterhören“ mit
  Fortschritt und Restzeit dort, wo du aufgehört hast. Normale Songs beginnen
  weiterhin von vorn.
- **Letzte Sitzung:** Beim Schließen merkt sich CleanMusic die Warteschlange und
  die Stelle im laufenden Titel. Nach dem nächsten Start steht sie auf der
  Startseite unter „Letzte Sitzung“ – mit **Weiterhören** oder **Verwerfen**,
  ohne dass von selbst etwas startet.
- **Navigation nach Wahl:** Oben oder seitlich – umschaltbar in der Update-Box
  nach einer neuen Version und unter *Einstellungen → Darstellung*. Oben liegen
  die Hauptbereiche in der Titelleiste, der Rest im Menü; seitlich bleibt die
  gewohnte Leiste. Die Wahl gilt sofort und bleibt gespeichert. Die obere Leiste
  zeigt zusätzlich Uhrzeit, Freunde, Cutter-Modus, Discord-Status (zeigt, ob die
  Rich Presence läuft, und schaltet sie mit einem Klick), Warteschlange,
  Neuigkeiten, Darstellung und Avatar.
- **Update-Box:** Nach einem Update erscheint einmal eine große Übersicht mit
  den Neuerungen, der Navigationswahl und einem direkten **Ko-fi-Link**.
  Freiwillig – Extras bleiben kostenlos. In den Einstellungen lässt sie sich
  erneut öffnen.
- **Video-Credits** im Cutter-Modus kopieren oder **als .txt speichern**.
- **Medientasten** der Tastatur und das **Windows-Medien-Overlay** (mit Titel,
  Artist und Cover) steuern CleanMusic.
- **Einstellungen → System → Sichern & Wiederherstellen** → Favoriten, Playlists,
  Video-Credits, Verlauf und Aussehen als JSON sichern oder auf einem anderen PC
  ergänzen (es wird nichts gelöscht).
- **Einstellungen → Darstellung** → Theme wählen, Akzentfarbe aus dem Cover.
- **Strg + K** fokussiert die Suche.
- **Strg + ←/→** wechselt den Titel, **Strg + ↑/↓** regelt die Lautstärke –
  auch außerhalb des Vollbilds (in Textfeldern bleiben die Pfeiltasten normal).
- **?** (oder **F1**) zeigt alle Tastenkürzel – auch unter *Einstellungen → System*.

Jeder Dienst bekommt eine eigene persistente Session (`persist:cm-<dienst>`),
Logins bleiben also nach einem Neustart erhalten. Über *Einstellungen →
Dienst-Daten → zurücksetzen* meldest du einen Dienst wieder ab.

---

## Technische Hinweise

### Woher die Songs kommen

Die Suche, die Charts und die Vorschläge werden im Hauptprozess über
offizielle, öffentliche Schnittstellen geladen:

- **Apple Music:** `itunes.apple.com/search` (iTunes Search API) – liefert
  Titelmetadaten und eine offizielle `previewUrl` (30 s, AAC).
- **Deezer:** `api.deezer.com/search`, `/chart`, `/artist/{id}/radio`,
  `/artist/{id}/related`, `/artist/{id}/top`, `/playlist/{id}/tracks` –
  Metadaten und offizielle `preview`-URLs (30 s, MP3). NCS-Titel haben bei
  Deezer oft keine Vorschau; CleanMusic holt sie dann beim Abspielen über die
  iTunes-Suche (gleicher Artist und Titel) samt Cover.
- **incompetech.com:** die Kevin-MacLeod-MP3s, wie vom Urheber bereitgestellt.
- **Openverse** (`api.openverse.org`): Creative-Commons-Suche für Freesound-
  und Jamendo-Audio, gefiltert auf CC0, CC BY und Public Domain, inklusive
  Attribution. Openverse sitzt hinter Cloudflare; ist die API blockiert, liefern
  die beiden anderen Quellen weiter.
- **Wikimedia Commons** (`commons.wikimedia.org/w/api.php`): frei lizenzierte
  Audio-Dateien (CC0, CC BY, Public Domain), Lizenz aus den Datei-Metadaten.
- **Internet Archive** (`archive.org/advancedsearch.php`): Netlabel-Alben mit
  eindeutiger CC0-/CC-BY-Angabe pro Item, Lizenz aus den Metadaten geprüft.

Die Vorschau-URLs sind ausdrücklich für die Einbindung gedacht. CleanMusic
lädt sie in den eigenen `<audio>`-Player, speichert keine Streams und
entschlüsselt nichts.

### Widevine / DRM

Seit 2.18.0 läuft CleanMusic auf CastLabs Electron for Content Security. Das
Widevine-CDM lädt der eingebaute Component-Updater beim ersten Start von Google
(`update.googleapis.com`, `edgedl.me.gvt1.com`) in den Profilordner; Chrome oder
Edge sind nicht mehr nötig. Das ist **kein** Umgehen von DRM: Das CDM holt sich
weiterhin eine gültige Lizenz vom Dienst.
Ohne CDM zeigen Spotify, Apple Music, Deezer und Amazon Music nur Fehler –
YouTube Music und SoundCloud laufen meist trotzdem.

Der Status steht in *Einstellungen → System*.

**VMP-Signatur:** Manche Dienste geben Lizenzen nur an „Verified Media Path"-
signierte Programme. Die veröffentlichten Windows-Dateien sind über CastLabs EVS
VMP-signiert, ein eigener Build ohne EVS-Konto und das AppImage nicht. Verweigert
ein Dienst die Lizenz trotzdem, zeigt CleanMusic den Banner **Im Browser öffnen**.

### User-Agent

Die App meldet sich als normales Chrome, sonst verweigern einige Player den
Start. Google-Logins können trotzdem gelegentlich als „unsicherer Browser"
abgelehnt werden – dann hilft nur der Login im System-Browser. Der Button
**Im Browser** ist überall vorhanden.

### Speicher

Jeder eingebettete Player ist ein eigener Chromium-Renderer. Wenn du alle sieben
Dienste gleichzeitig öffnest, braucht das entsprechend RAM. CleanMusic erstellt
einen Player erst beim ersten Öffnen und behält ihn dann im Hintergrund, damit
die Musik weiterläuft.

### Daten

Favoriten, Playlists, Video-Credits, Bibliothek, Vorschläge und Einstellungen liegen im
`localStorage` des App-Profils. Welche Plugins aktiv sind, deren eigene
Einstellungen und die Discord-Einstellungen liegen in `cleanmusic-config.json` im selben Profil – das darf
nur der Hauptprozess schreiben.

### Apple MusicKit

`Einstellungen → Apple Music → MusicKit-Fenster öffnen`. Dort trägst du einen
MusicKit-Developer-Token (ES256-JWT aus deinem Apple-Developer-Account) ein.
Damit läuft echte In-App-Wiedergabe über Apples Player-SDK. Der Token bleibt
lokal in `localStorage` des MusicKit-Fensters.

### Spotify (Web Playback SDK, experimenteller Test)

`Einstellungen → Verbindungen` → „Spotify direkt in CleanMusic“ → „Jetzt testen“ (bis 2.19.0
„Spotify-Test öffnen“). Experimenteller Test
des offiziellen Spotify Web Playback SDK – nur Desktop (Electron) und nur mit
eigener Spotify-Entwickler-App. Der Besitzer der App braucht Spotify Premium und
ist automatisch zugelassen; bis zu 5 weitere Nutzer können im Dashboard unter
„User Management“ ergänzt werden. Im Dashboard die Redirect-URI
`http://127.0.0.1:4793/callback` eintragen und „Web API“ sowie „Web Playback
SDK“ auswählen. Die Client-ID (kein Client-Secret) wird im Testfenster
gespeichert; der Login läuft per Authorization Code mit PKCE im Hauptprozess
über einen kurzlebigen Loopback-Server nur auf `127.0.0.1`. Access- und
Refresh-Token liegen mit `safeStorage` verschlüsselt in
`<userData>/spotify.json` und werden nie in Logs, Diagnose, Backup, Sync oder
`localStorage` geschrieben; „Abmelden“ löscht die Datei vollständig. Das
Testfenster zeigt Widevine-Status, alle SDK-Ereignisse mit Zeit, `connect()` mit
15-s-Timeout und einen festen Testtitel; „Bericht kopieren“ erzeugt einen
Klartext-Bericht ohne Tokens, Client-ID, E-Mail, Benutzernamen, Konto-ID oder
Gerätenamen. Schritt-für-Schritt-Anleitung: `docs/SPOTIFY-TEST.md`.

Seit dem ECS-Umbau läuft CleanMusic auf **CastLabs Electron for Content Security**
(`v45.5.0+wvcus`, Widevine-CDM über den Component-Updater) statt auf normalem
Electron. Der Build signiert `CleanMusic.exe` nach dem Ressourcen-Edit automatisch
per **CastLabs EVS** (VMP, „streaming“; `build/evsSign.js`, `npm run build:win`).
Einmalig nötig: `python -m pip install --upgrade castlabs-evs` und
`python -m castlabs_evs.account signup`; ohne Signatur lehnt Spotifys
Lizenzserver die Wiedergabe ab. Prüfen mit `npm run verify:vmp`; für CI ohne
EVS-Konto lässt sich die Signatur mit `CLEANMUSIC_SKIP_VMP_SIGN=1` überspringen
(dann ist Spotify-Wiedergabe nicht nutzbar).

---
 
## Community

Fragen, Ideen und Austausch: **Discord** → https://discord.gg/XqYMZJXJjA

Bugs und Funktionswünsche bitte weiterhin über die
[GitHub-Issues](https://github.com/BellocccYT/cleanmusic/issues) – dort bleiben sie
auffindbar und lassen sich mit Logs und Screenshots nachvollziehen.

Neue Versionen postet `.github/workflows/discord-changelog.yml` automatisch in
`#changelogs`, sobald der Build die Dateien hochgeladen hat. Der Text kommt aus
`docs/releases/<tag>.md` (zugleich der Text der GitHub-Release); ohne diese Datei wird
nichts gepostet. Nachholen: Actions → „Discord-Changelog“ → Run workflow.

## Unterstützen

CleanMusic ist kostenlos und Open Source – und bleibt es. Wer die Weiterentwicklung
unterstützen möchte, kann das freiwillig über
[Ko-fi](https://ko-fi.com/belloccc) tun (auch in der App unter
*Einstellungen → System*).

**Supporter-Extras:** Ein paar optische Extras – 7 Themes, die Live-Hintergründe,
37 Songtext-Effekte, 7 Visualizer-Stile sowie Player-Skins, App-Symbole, Profil-Rahmen und
Designs für die Teilen-Bilder (Einstellungen → Darstellung → „Extras“) – sind mit ♥ markiert.
Nach der Installation sind
sie **7 Tage frei**; danach springen sie auf den Standard zurück und fragen einmal nach einem
Code. Den Code bekommt **jeder kostenlos, auch ohne Spende** – er steht offen auf der
[Ko-fi-Seite](https://ko-fi.com/belloccc) und im [Discord](https://discord.gg/XqYMZJXJjA).
Eine Spende ist freiwillig und kauft nichts Exklusives. Wer CleanMusic schon vor 1.27.0
genutzt hat, hat alles bereits frei.

**Saison-Extras:** Das Winter-Paket (Theme „Frost“, Live-Hintergrund „Schneefall“,
Songtext-Stil „Schneekugel“, Visualizer „Eiskristalle“, App-Symbol, Profil-Rahmen und
Teilen-Karte „Frost“) ist vom 1. Dezember bis 6. Januar für alle frei (❄) und danach ein
normales Supporter-Extra.

**Gewinnspiel-Codes:** Bei Gewinnspielen (z. B. im Discord oder auf Twitch) gibt es ab und zu
Codes der Form `GW-XXXX-XXXX-XXXX-XXXX`. Einlösen unter *Einstellungen → System → Code
einlösen* – je nach Code gibt es das Gold-Paket (Player-Skin, App-Symbol, Profil-Rahmen und
Teilen-Karte in Gold), den Diamant-Rahmen, seit 2.15 das Holo-, Glut- oder Galaxie-Paket (je
Theme, Player-Skin, App-Symbol, Profil-Rahmen und Teilen-Karte), das Sammler-Paket (alles davon
in einem Code) oder alle Supporter-Extras. Was es zu gewinnen gibt, steht direkt unter dem
Eingabefeld. Gold, Diamant, Holo, Glut und Galaxie gibt es nur über Gewinnspiel-Codes; sie sind
rein optisch. Gewinnspiel-Codes sind **immer kostenlos**
und werden nie verkauft oder gegen Spenden vergeben. In der App steckt nur eine Liste
gesalzener Hashes, keine Codes im Klartext; neue Codes gelten ab dem nächsten Release.

## Rechtliches

Die eingebetteten Player sind die offiziellen Web-Angebote der Anbieter; es
gelten deren Nutzungsbedingungen. Für eine **Veröffentlichung** einer solchen
App brauchst du bei den meisten Diensten eine Freigabe (Spotify, Apple, TIDAL
haben eigene Partner-/Review-Prozesse). Für den privaten Gebrauch ist das
Einbetten der offiziellen Player der pragmatische, aber nicht garantierte Weg.

CleanMusic selbst umgeht keine technischen Schutzmaßnahmen und verbreitet
keine Audiodateien. **Plugins sind nicht Teil von CleanMusic:** Sie werden
nicht mitgeliefert, sind standardmäßig aus und laufen auf Verantwortung der
Nutzer:innen. Ein Plugin kann eine Quelle auf eine Weise nutzen, die deren
Bedingungen nicht erlauben.

Die vollständige Einordnung inklusive GitHub-/AppImage-Risiken steht in
[LEGAL.md](LEGAL.md).

---

## Struktur

```
AGENTS.md               Kontext und Regeln für künftige Code-Sitzungen
main.js                 Electron-Hauptprozess, Fenster, IPC, Widevine, Dateiscan,
                        Katalog/Charts/Radio, Vorschläge, Cutter-Quellen, Plugin-Lader,
                        Discord-Steuerung, Smoke-Test
discord-rpc.js          Discord Rich Presence über den lokalen Discord-IPC
preload.js              schmale, sichere Bridge für den Renderer
renderer/
  index.html            App-Shell
  styles.css            Layout und Farben (über Theme-Variablen)
  themes.js             die Farbpaletten
  assets/               Logo, Fenster-Icon und Assistenten-Musik
  core/text.js          reine Text-/Zeit-/Format-Helfer (getestet)
  core/storage.js       localStorage-Helfer (getestet)
  core/persist.js       alle localStorage-Schlüssel an einer Stelle (getestet)
  audio/queue.js        reine Queue-Helfer: Shuffle, Restore, Upcoming (getestet)
  onboarding-music.js   leise Hintergrundmusik im Erste-Schritte-Assistenten
  services.js           Dienste-Registry (URLs + offizielle Such-URLs)
  creator-data.js       Cutter-Modus: Kategorien, NCS-Playlists, YouTube-Klassiker
  visualizer.js         Web-Audio-Visualizer (Kreis, Balken, Welle, Mini) und
                        optionale Audio-Kette (Angleichen, Boost, Limiter)
  app.js                Navigation, Webviews, Bibliothek, Favoriten, Playlists,
                        Vorschläge, Cutter-Modus, Vollbild-Player, Player
  musickit.html/.js     optionale Apple-MusicKit-Wiedergabe
docs/                   Plugin-API und Screenshots für die README
extras/plugins/         optionale Plugins zum Selbst-Hinzufügen (OBS-Overlay, Streamer.bot)
build/                  App-Icons (aus tools/make-icons.js)
tools/                  Hilfsskripte (Icons erzeugen)
plugins/                Lokale Plugin-Dateien – nicht Teil des Repositorys oder der Builds
THIRD-PARTY-NOTICES.md  Lizenzhinweise der Theme-Paletten
```

## Nächste sinnvolle Schritte

Der Fahrplan zu **1.0** steht in [docs/PLAN-1.0.md](docs/PLAN-1.0.md) (Warteschlange + Autoplay,
Epidemic Sound und Artlist, Erste-Schritte-Assistent, Installer – fertig), der zu **2.0** in
[docs/PLAN-2.0.md](docs/PLAN-2.0.md). Als Nächstes:

- **2.1: Gemeinsam hören** (Social S3, Plan in [docs/PLAN-SOCIAL.md](docs/PLAN-SOCIAL.md)).
- **Englische Oberfläche** (Deutsch/Englisch umschaltbar, README auf Englisch).

0. ~~**Streamer.bot Phase 2:** Titelwechsel als WebSocket-Ereignis~~ – erledigt in
   Plugin 1.3.0 (Action mit Argumenten, Action-Liste, Passwort, Auto-Reconnect). Plan:
   [docs/PLAN-STREAMERBOT.md](docs/PLAN-STREAMERBOT.md). Offen bleibt nur ein
   Auswahlfeld für die Action (braucht dynamische Optionslisten in der Plugin-API).

1. **Cloud-freier Sync** zwischen PCs über einen selbst gewählten Ordner.
3. **Cutter-Extras:** BPM-Filter, Wellenform mit Schnittmarken, Sounds per Drag & Drop in den Editor.
4. **Scrobbling** (Last.fm / ListenBrainz) für lokale Titel, Radio und volle Titel.
5. **ISRC-Matching** für Playlist-Import/Export zwischen Diensten.
6. **MusicKit-Token-Generator** (JWT aus `.p8` lokal erzeugen).
