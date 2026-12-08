# Verteilung & Reichweite

Stand: 08.12.2026 (App 2.13.0)

Dieses Dokument sammelt die Kanäle, die für eine kostenlose Desktop-App wirklich
funktionieren, und was dafür im Repository vorbereitet ist. Es geht **nicht** um
Features – die App hat genug. Es geht darum, dass Leute sie finden.

## Ausgangslage

Vorhanden:

- GitHub-Releases mit Setup, Portable und AppImage
- Website auf GitHub Pages (`site/`), aber nur deutsch
- README, aber nur deutsch
- Chrome-Erweiterung im Chrome Web Store (veröffentlicht)
- Web-App (PWA) und Android-APK, aber ohne Store-Eintrag
- iCUE-Widget, OBS-Plugins, Streamer.bot-Integration (alles nur im Repository)

Fehlt:

- kein Paketmanager-Eintrag (winget/Chocolatey/Scoop)
- kein Microsoft-Store-Eintrag
- keine englische Außendarstellung (die App selbst kann Englisch)
- keine Landingpages für die Anwendungsfälle (Cutter, Stream, TV)

## Grundsatz

Reichweite entsteht aus drei Dingen, in dieser Reihenfolge:

1. **Auffindbarkeit** – Store-Suche, `winget search`, Google. Das ist der einzige
   Kanal, der ohne Publikum funktioniert.
2. **Empfehlung** – jemand sagt jemandem „nimm das". Passiert nur, wenn der erste
   Eindruck hält (siehe 2.12.0: ein Release, das nicht startet, kostet mehr als
   drei neue Features bringen).
3. **Inhalt** – das, was die App produziert (Songtext-Stile, Visualizer, Wrapped).
   Nicht das, was die App *ist*.

Social Feeds sind für eine Desktop-App der schwächste Kanal: Der Nutzen zeigt sich
erst nach der Installation, und „noch ein Musik-Player" hat keinen Hook in einer
Sekunde.

---

## Kanal 1: winget (vorbereitet)

Im Repo:

- `tools/make-winget.js` erzeugt die vier Manifeste für ein Release
- `packaging/winget/manifests/b/Belloccc/CleanMusic/<version>/`
- Paket-ID: `Belloccc.CleanMusic`, Installer: die Setup-EXE (`nullsoft`, Scope user)

Ablauf **nach jedem Release**:

```powershell
node tools/make-winget.js            # liest Version aus package.json
winget validate --manifest "packaging\winget\manifests\b\Belloccc\CleanMusic\<version>"
```

Dann einreichen – der bequemste Weg ist WingetCreate, es legt Fork, Branch und PR selbst an:

```powershell
winget install Microsoft.WingetCreate
wingetcreate.exe submit --prtitle "New package: Belloccc.CleanMusic version <version>" --token <PAT> "packaging\winget\manifests\b\Belloccc\CleanMusic\<version>"
```

`<PAT>` ist ein GitHub-Token mit Scope `public_repo` (Fine-grained reicht: „Public repositories" +
Contents/Pull requests write). Alternativ von Hand: `microsoft/winget-pkgs` forken, den Ordner nach
`manifests/b/Belloccc/CleanMusic/<version>/` legen, PR gegen `master`.

Der Bot prüft Schema, Installer-URL und SHA-256 automatisch (`wingetbot`). Review dauert meist 1–3 Tage.
Danach: `winget install CleanMusic` und `winget search music` finden die App. **Folgeversionen** sind
einfacher: `wingetcreate update Belloccc.CleanMusic -u <setup-url> -v <version> --submit`.

Hinweis: Die Portable-EXE gehört **nicht** in dasselbe Manifest. Wenn sie rein soll, als eigenes Paket
(`CleanMusic.Portable`) mit `InstallerType: portable`.

## Kanal 2: Microsoft Store (vorbereitet)

Im Repo:

- `package.json` → `build.appx` (Identität, Sprachen, Fähigkeiten)
- `build/store/appmanifest.xml` – eigenes Manifest mit `cleanmusic://`
- `build/appx/*.png` – Kacheln, erzeugt von `tools/make-store-assets.js`
  (`npx electron tools/make-store-assets.js`)
- `npm.cmd run build:store` → `release/CleanMusic <version>.appx`
- `main.js` erkennt Store-Builds (`process.windowsStore`): Update-Suche meldet
  „Updates kommen über den Microsoft Store", `cleanmusic://` registriert Windows
  aus dem Manifest, die App fasst die Registry nicht an

Ablauf (einmalig):

1. **Konto:** https://storedeveloper.microsoft.com → „Get started for free" → **Individual developer**.
   Das ist der einzige Einstieg in den aktuellen Flow; direkt über Partner Center, Xbox oder Visual
   Studio landet man im alten Ablauf (bzw. im Cloud-Partner-Programm, das eine Firmen-E-Mail verlangt).
   Für Einzelentwickler ist die Registrierung **kostenlos** (die frühere 19-US-Dollar-Gebühr ist
   entfallen); dafür ist eine Identitätsprüfung mit Ausweis + Selfie nötig. Anmeldung nur mit
   persönlichem Microsoft-Konto, nicht mit einem Firmenkonto. Danach landet man auf „Apps & Games"
   (https://aka.ms/submitwindowsapp).
2. App-Namen `CleanMusic` reservieren.
3. Unter *Product identity* die drei Werte kopieren und in `package.json`
   → `build.appx` eintragen:
   - `Package/Identity/Name` → `identityName` (sieht aus wie `12345Belloccc.CleanMusic`)
   - `Package/Identity/Publisher` → `publisher` (`CN=<GUID>`)
   - `Package/Properties/PublisherDisplayName` → `publisherDisplayName`
4. `npm.cmd run build:store`
5. Im Partner Center einreichen, MS signiert das Paket selbst.

Grenzen, die man kennen muss:

- **Daten liegen getrennt.** MSIX schreibt `%APPDATA%` in einen paket-eigenen
  Bereich. Wer von der Setup-Version kommt, sieht seine Favoriten nicht – Umzug
  nur über Backup (Einstellungen → Sicherung) oder Geräte-Abgleich.
- **Updates kommen vom Store**, nicht von GitHub. Für Nutzer beider Wege heißt
  das: Store-Nutzer bekommen Versionen etwas später.
- Die Store-Version muss eine **höhere** Versionsnummer haben als die zuletzt
  eingereichte, und sie ist vierteilig (`2.13.0.0`).
- Store-Listing braucht: 4+ Screenshots (16:9), Icon 300×300, Beschreibung de/en,
  Altersfreigabe, Datenschutz-URL (`https://bellocccyt.github.io/cleanmusic/privacy/`).

**Notes for certification** (Feld im Partner Center, auf Englisch, kurz) – wichtig, weil
der Prüfer sonst nur „bettet Webseiten ein" sieht und die Ablehnung wegen
„keine eigene Funktion" droht:

```
CleanMusic is a full desktop music player, not a website wrapper.
- Plays local audio files (MP3/FLAC/OGG/M4A) with a 10-band EQ, crossfade and gapless mode.
- Plays 30-second catalogue previews from the Apple Music and Deezer public APIs.
- Embeds the official web players of Spotify, YouTube Music, Deezer, Apple Music,
  Qobuz and Bandcamp as separate tabs (no DRM handling, no stream downloads).
- Cutter mode: searches CC0/CC BY/public-domain audio and downloads only those files,
  with licence and credit file. No download button for any stream.
- Optional OBS/Discord integrations, no telemetry, no account required.
No test account is needed: the app works without login.
```

Der Store-Build meldet Updates über den Store (`upd.store`), der eigene Updater ist aus –
das ist Voraussetzung dafür, dass MSIX-Pakete überhaupt zugelassen werden.

## Kanal 3: Browser-Add-ons

Die Erweiterung ist MV3 und läuft in jedem Chromium-Browser.

- **Edge Add-ons**: ZIP aus dem Chrome-Store-Ordner unverändert einreichen
  (Partner Center für Edge, kostenlos). Gleicher Code, kein zweiter Build.
- **Firefox / AMO**: `npm.cmd run build:firefox` erzeugt das ZIP bereits
  (eigene ID, `background.scripts`, ohne Chrome-Texte). Einreichen, Review
  dauert bei Erweiterungen ohne Remote-Code meist wenige Tage.

Das ist der Kanal mit dem meisten Such-Traffic: Wer „YouTube in Spotify öffnen"
googelt, landet im Store. Deshalb gehören Suchbegriffe in Titel und Beschreibung
(„YouTube-Link in CleanMusic öffnen – Spotify, Apple Music, Deezer"), nicht in
erster Linie ins Repository.

## Kanal 4: deutsche Download-Portale

Diese Seiten leben von kostenlosen Tools und bringen echte Downloads:

| Seite | Warum |
| --- | --- |
| Caschys Blog | nimmt kleine Tools auf, sehr treue Leserschaft |
| Deskmodder | Windows-Publikum, genau die Zielgruppe |
| WinFuture | große Reichweite, Rubrik „Software" |
| ComputerBase (Lesertipps) | technisch, gute Kommentare |
| GIGA | breiter, aber Software-Rubrik |
| netzwelt | Software-Rubrik |
| tarnkappe.info | Datenschutz/Open Source |

Nicht per Massenmail. Pro Portal die Redaktionsadresse bzw. das Kontaktformular
nehmen, eine Mail, ein Thema. Was sie brauchen, alles in einem Block:

```
CleanMusic 2.13.0 – alle Musikdienste in einem Fenster (Windows, Linux, kostenlos, Open Source)

CleanMusic bündelt Spotify, YouTube Music, Deezer, Apple Music, Qobuz und Bandcamp
als offizielle Web-Player in einem Fenster – daneben laufen eigene Dateien und
30-Sekunden-Vorschauen. Dazu Favoriten, Playlists, Smart Mixes, Radio mit
Titelanzeige, Podcasts, Songtexte in 28 Motion-Stilen, Vollbild-Player mit
Visualizer, Discord Rich Presence, Streamer.bot-/OBS-Anbindung und Abgleich
zwischen Geräten ohne Konto.

Der Cutter-Modus ist für Leute, die Videos schneiden: lizenzierte Musik
(CC0, CC BY, Public Domain) mit Lizenz und Credit-Datei direkt zum Mitnehmen –
kein DRM-Bypass, kein Download von Streams.

Kostenlos, MIT-Lizenz, ohne Konto, ohne Telemetrie.
Windows 10/11 (Installer oder portabel), Linux (AppImage).

Download: https://github.com/BellocccYT/cleanmusic/releases/latest
Website:  https://bellocccyt.github.io/cleanmusic/
Größe:    ca. 93 MB (Installer) / 86 MB (portabel)
```

Dazu: ein Screenshot 16:9 (Startseite), einer vom Vollbild-Player, einer vom
Cutter-Modus, Icon als PNG. Wer nachhaken will: nach 5 Werktagen einmal, nicht
öfter.

## Kanal 5: Nischen-Communities

Nach **Anwendungsfall** suchen, nicht nach „Musik":

- Video/Stream: r/VideoEditing, r/obs, r/streamerbot, r/Twitch (Regeln lesen,
  viele Subreddits verbieten Eigenwerbung außer in Sammelthreads)
- Selbsthosting/Open Source: r/selfhosted, r/opensource, r/software
- Lokale Musik: r/musichoarder, r/foobar2000 (nur wenn es zum Thema passt)
- Deutsch: r/de_EDV, ComputerBase-Forum

Regel: erst antworten, dann verlinken. Ein Post, der nur aus einem Link besteht,
wird gelöscht und schadet.

Zusätzlich: AlternativeTo-Eintrag („Alternative zu Spotify-Web-Player"),
Product Hunt einmalig mit echten Screenshots.

## Kanal 6: Auffindbarkeit über die eigene Seite

Die Website ist heute eine Seite. Besser: eine Seite pro Suchintention, jeweils
mit einem Screenshot und einem Download-Knopf:

- `/cutter/` – „kostenlose Musik für YouTube-Videos (CC0, CC BY)"
- `/stream/` – „OBS-Visualizer und Now-Playing für Twitch"
- `/tv/` – existiert schon (Android TV)
- `/app/` – existiert schon (Web-App)
- `/en/` – **fertig**: englische Startseite mit eigener Beschreibung, FAQ und hreflang

Erledigt: `site/en/index.html` (englische Startseite), Sprachumschalter in
Navigation und Fußzeile, `hreflang`-Alternates, `site/sitemap.xml` und
`site/robots.txt`. Gemeinsames Stylesheet `site/landing.css` (vorher inline in
`site/index.html`), damit beide Sprachen nicht auseinanderlaufen.

Dabei repariert: Die Navigationsleiste lief bei Fensterbreiten zwischen 900 und
1100 px rechts aus dem Bild (die Bereichs-Links waren breiter als der Container).
Unter 1060 px werden sie jetzt ausgeblendet, die Links stehen weiter in der
Fußzeile.

Das ist Arbeit, die dauerhaft Traffic bringt, im Gegensatz zu einem Post.

## TikTok, Reels, Shorts

**Keine Kommentar-Akquise.** Unter fremden Videos „probier mal meine App" zu
schreiben bringt fast nichts: Der Kommentar wird als Spam gefiltert, die Leute
sind nicht im Installations-Modus, und es kostet Glaubwürdigkeit. Was geht:

- **Antworten, wo jemand ein Problem beschreibt** („gibt's eine App, die Spotify
  und YouTube Music zusammen macht?"). Dann ohne Link, nur der Name. Das ist
  selten, aber es konvertiert.
- **Nie den Link in den Kommentar.** Links in Kommentaren werden gedrosselt.
  Name nennen, Link steht im Profil.
- **Nicht kommentieren, sondern produzieren.** Die App rendert selbst Content:
  Songtext-Stile, Visualizer, Wrapped-Karten. Ein 8-Sekunden-Clip davon ist ein
  besserer Post als jede Ankündigung, und er lässt sich in Serie herstellen.

Drei Formate, die zu dieser App passen:

1. **„Ein Song, 28 Looks"** – derselbe Ausschnitt durch die Songtext-Stile,
   harter Cut im Takt. Zeigt in 8 Sekunden, was die App kann.
2. **„Dein Jahr in 15 Sekunden"** – Wrapped-Karte als Bildschirmaufnahme.
   Zeitfenster: nur bis 31.12.
3. **„Musik für dein Video, ohne Stress"** – Cutter-Modus: Lizenz suchen,
   runterladen, in die Timeline ziehen. Löst ein echtes Problem.

Beschreibung: ein Satz, kein Link-Block, keine Hashtag-Wand. Drei Hashtags
maximal.

## Features, die Reichweite erzeugen

Falls doch gebaut wird, dann diese – sie erzeugen Verteilung, nicht nur Nutzung:

- **Visualizer/Songtext als stumme Videodatei exportieren** (MediaRecorder,
  ohne Ton – rechtlich sauber, der Nutzer legt eigene Musik drunter). Damit
  entsteht der Content für die Kanäle oben direkt in der App.
- **Creator-Modus**: ein Schalter, der die Oberfläche auf Cutter, Downloads und
  OBS reduziert. Macht den Ein-Satz-Pitch möglich.
- **Bibliotheks-Import** (MusicBee/foobar/iTunes/Ordner) – senkt die
  Wechselkosten, der häufigste Grund, bei seinem Player zu bleiben.
- **Globale Schnellsuche** (Hotkey → tippen → läuft). In 5 Sekunden zeigbar.

Nicht bauen: weitere Songtext-Stile, Erfolge, Themes. Grenznutzen null.

## Messen

Ohne Telemetrie, aber mit Zahlen:

```powershell
gh api repos/BellocccYT/cleanmusic/releases --jq '.[] | "\(.tag_name) " + ([.assets[] | "\(.name)=\(.download_count)"] | join(" "))'
```

Dazu die Installationszahlen im Chrome-Store-Dashboard und (ab Store-Release) im
Partner Center. Nach jeder Aktion eine Woche später vergleichen. Ohne diese Zahl
ist jede Diskussion über Reichweite geraten.

## Konkrete Einreichungen (Schritt für Schritt)

Stand 08.12.2026. Alle drei brauchen ein Konto, das nur du anlegen kannst.

### itch.io (15 Minuten)

1. **Konto:** https://itch.io/register – Benutzername z. B. `belloccc`, danach ist die Seite
   `belloccc.itch.io`. itch erlaubt 13+, Minderjährige brauchen das Einverständnis der Eltern.
2. **„Create new project"** und diese Felder:
   - Title `CleanMusic`, Project URL `cleanmusic`
   - Classification **Tool** (nicht „Game")
   - Kind of project **Downloadable**
   - Pricing **No payments** (Spenden laufen über Ko-fi, nicht über itch – sonst brauchst du
     Auszahlungsdaten und Steuerformulare)
3. **Upload:** `release/CleanMusic-2.13.0-win.zip` (gebaut mit `npm.cmd run pack:itch`,
   112 MB, `CleanMusic.exe` liegt oben im Archiv). Häkchen **Windows** setzen,
   „This file will be played in the browser" **aus**.
   Linux optional: das AppImage als zweiten Upload mit Häkchen **Linux**.
4. **Bilder:** Cover `marketing/social/itch-cover-630x500.png` (Pflicht, erzeugt von
   `npx electron tools/make-store-cover.js`), dazu 3–5 Screenshots aus `marketing/screenshots/`.
5. **Beschreibung:** der englische Block aus `docs/STORE-LISTING.md` (Abschnitt itch.io).
   Der Absatz „Honest limits" gehört dazu – er verhindert genau die Kommentare, die sonst kommen.
6. **„Save & view page"** → Visibility auf **Public**. Der Download-Knopf erscheint sofort.

Hinweis: Ungezippte Builds aktualisieren sich nicht selbst. Die App erkennt neue Versionen trotzdem
und verlinkt auf GitHub – steht so in der Beschreibung.

### AlternativeTo (10 Minuten)

1. **Konto:** https://alternativeto.net – Anmeldung per E-Mail oder GitHub.
2. **„Submit app"** (oben rechts). Felder: Name, kurze Beschreibung (200 Zeichen), lange
   Beschreibung, Lizenz **Open Source**, Plattformen **Windows** + **Linux**, Kategorie **Music**,
   Website, Download-Link.
3. **Der wichtigste Schritt: „Alternative to".** Ohne diesen Eintrag erscheint die App in keinem
   einzigen Vergleich – und genau die Vergleiche sind der Traffic. Eintragen: Spotify, YouTube Music,
   Deezer, Apple Music, MusicBee, foobar2000.
4. **Bilder:** Icon `marketing/social/icon-512.png`, 3 Screenshots.
5. **Moderation:** ein Mensch prüft, das dauert Tage. Abgelehnt wird, was nach Werbung klingt –
   also nie „Spotify kostenlos" oder „Premium gratis". Der ehrliche Text aus `docs/STORE-LISTING.md`
   („AlternativeTo") ist genau dafür geschrieben.

### Chip.de, heise, ComputerBase, Deskmodder, Caschys Blog

**Erst die Warnung:** Chip.de verpackt Fremd-Downloads häufig in den eigenen **„Chip Installer"**.
Der Nutzer lädt dann nicht deine App, sondern einen Wrapper, der weitere Software anbietet. Bei einer
unsignierten Electron-App ist das der schnellste Weg, als Malware wahrgenommen zu werden. Wenn Chip
anfragt: **nur direkte Verlinkung** auf das GitHub-Release akzeptieren, keinen Datei-Upload.

| Portal | Wie | Besonderheit |
| --- | --- | --- |
| **heise Download** | Redaktions-Kontakt über heise.de | hostet das Original, redaktionell gepflegt – bester Fit |
| **ComputerBase** | „Lesertipps" im Forum | kein Wrapper, sehr technisches Publikum |
| **Deskmodder** | Tipp-Formular | Windows-Publikum, genau die Zielgruppe |
| **Caschys Blog** | Tipp-Formular | berichtet regelmäßig über kleine Tools |
| **WinFuture** | Software-Rubrik | große Reichweite, redaktionelle Auswahl |
| **Softpedia** | „Submit software" | direkte Datei, kein Wrapper, internationale Reichweite |

Für alle derselbe Block (aus Kanal 4 oben): Name, Version, Größe, Lizenz, Systemanforderungen,
ein Absatz Beschreibung, Download-Link, 2–3 Screenshots, Icon. Dazu immer der Satz, dass die App
**nicht code-signiert** ist – sonst schreibt es der Redakteur als Warnung.

Zwei Dinge, die die Trefferquote erhöhen:

- **Direktlink statt Datei:** `https://github.com/BellocccYT/cleanmusic/releases/latest`. Dann bleibt
  der Update-Weg intakt und die Portale zeigen keine veraltete Version.
- **Ein Ansprechpartner mit Namen und Adresse.** Bei einem Portal, das veröffentlicht, sollte das
  eine erwachsene Person aus dem Impressum sein – nicht du als 14-Jähriger. Das ist kein Formfehler,
  sondern der Grund, warum Redaktionen überhaupt antworten.

## Reihenfolge (zwei Wochen)
1. Firefox- und Edge-Erweiterung einreichen (Build existiert, wenig Arbeit)
2. winget-PR (`node tools/make-winget.js`, validieren, PR)
3. Englische Landingpage + englisches README (Inhalte liegen in `en.js`)
4. Presse-Block an 5 Portale, mit Screenshots
5. Wrapped-Content bis 31.12. (danach ist das Fenster zu)
