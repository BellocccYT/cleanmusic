# Rechtliche Einordnung

> Keine Rechtsberatung. Das ist eine technische und praktische Einschätzung,
> keine Freigabe. Für eine Veröffentlichung solltest du im Zweifel eine
> Anwältin oder einen Anwalt fragen.

## Was CleanMusic technisch macht

- Es lädt die **offiziellen Web-Player** der Anbieter in einem eingebetteten
  Chromium-Fenster (`<webview>`), mit eigenem, persistentem Login.
- Werbung, Login, Bezahlung, Wiedergabe und DRM laufen **vollständig beim
  Anbieter**. CleanMusic blockiert keine Werbung, umgeht keine
  Zugriffsbeschränkungen und entschlüsselt keine Streams.
- Zusätzlich werden **30-Sekunden-Vorschauen** über die offiziellen,
  öffentlichen Schnittstellen von Apple (iTunes Search API) und Deezer geladen
  und im eigenen `<audio>`-Player abgespielt. Vorschläge kommen aus
  öffentlichen Deezer-Endpunkten (Artist-Radio, verwandte Artists).
- Lokale Dateien und öffentliche Radiostreams werden direkt abgespielt.
- Im Cutter-Modus: frei lizenzierte Musik und Soundeffekte (CC0/CC BY/Public Domain)
  von den Urhebern, Openverse, Wikimedia Commons und dem Internet Archive sowie
  NCS-Kategorien mit offiziellen Vorschauen – jeweils mit Lizenzangabe und Credit-Text.
- Optional: Discord Rich Presence über den lokalen Discord-Client.
- Favoriten und Playlists sind reine lokale Listen (Metadaten + Links), es
  werden keine Audiodaten gespeichert.
- Der lokale Geschmack („Mehr davon“ / „Weniger davon“, frühe Skips) und die daraus
  gebauten Mixes bleiben ausschließlich auf deinem Gerät. Für Vorschläge werden – wie
  bei Favoriten und Verlauf – nur Artist-Namen an die öffentliche Deezer-API geschickt.
- Rückblick-Bilder werden lokal aus Statistik, Text und Theme-Farben erstellt und enthalten
  keine Cover. Optionale automatische Backups schreiben ein JSON ausschließlich in den von dir
  ausgewählten Ordner und behalten dort höchstens fünf CleanMusic-Backup-Dateien.
- Eigene Live-Hintergründe bleiben am ausgewählten Speicherort. Videos laufen stumm und werden
  nicht in die Musik-Wiedergabe oder Audio-Kette geleitet; du bist für die Rechte an eigenen
  Hintergrunddateien verantwortlich.
- **Optional:** ein Plugin-Lader. CleanMusic bringt **keine** Plugins mit; ein
  Plugin ist eine Datei, die der Nutzer selbst in den Plugin-Ordner legt und
  bewusst aktiviert (siehe Abschnitt „Plugins“).

Ohne Plugins ist das deutlich weniger invasiv als ein Downloader oder ein
Client mit reverse-engineerter API. Es ist aber **nicht dasselbe wie eine
ausdrückliche Erlaubnis** des Anbieters.

## Der entscheidende Punkt

Ein WebView-Wrapper ist ein **Graubereich**, keine klar erlaubte Integration:

- Die Nutzungsbedingungen der Dienste erlauben grundsätzlich nur die Nutzung
  über die offiziellen Clients und die offiziell dokumentierten Schnittstellen.
- Spotify verbietet in den Nutzerrichtlinien unter anderem:
  - Reverse-Engineering und das Erstellen abgeleiteter Werke (§ 1),
  - das Kopieren, Weiterverbreiten, Aufzeichnen oder öffentliche Zugänglichmachen
    von Inhalten (§ 2),
  - das Umgehen von Zugriffsbeschränkungen (§ 9),
  - **das Umgehen oder Blockieren von Werbung** (§ 10).
- CleanMusic verstößt nicht gegen § 10 (Werbung bleibt erhalten) und nicht
  gegen § 9 (kein Geo-/DRM-Bypass). Ein Wrapper kann aber als „abgeleitetes
  Werk" oder als nicht genehmigte Weitergabe der Dienst-Oberfläche ausgelegt
  werden.
- Marken und Logos der Dienste dürfen nicht so verwendet werden, dass eine
  Zugehörigkeit oder Unterstützung suggeriert wird.

Kurz: **Technisch sauber, rechtlich grau.** Für den privaten Gebrauch ist das
Risiko meist gering. Für eine öffentliche Distribution ist es real.

## Wenn du es auf GitHub stellst

Das ist möglich, aber mit Risiken:

1. **Kein offizieller Segen.** Spotify, Apple & Co. können verlangen, dass die
   App entfernt wird. GitHub reagiert auf DMCA- und Markenbeschwerden.
2. **Keine Marken/Logos bündeln.** Nutze neutrale Namen und keine offiziellen
   Icons. „CleanMusic" ist neutral; „Spotify Launcher" wäre es nicht.
3. **Kein Monetarisieren.** Keine Spenden-Buttons, keine Pro-Version, keine
   Werbung, kein Verkauf – das verschärft die rechtliche Bewertung deutlich.
4. **Keine Assets oder Keys** der Anbieter mitliefern.
5. **Disclaimer** in README und App: „Inoffizielles Projekt, nicht mit Spotify,
   Apple, Google, Amazon, TIDAL, Deezer oder SoundCloud verbunden."
6. **Bereit sein zu reagieren.** Wenn ein Anbieter oder GitHub sich meldet:
   Dienst entfernen oder das Projekt umbenennen. Das ist kein Weltuntergang,
   aber einplanen.

Der Quellcode selbst ist in der Regel unproblematisch. Die Kombination aus
Name, UI und gebündelten Diensten ist der Punkt, an dem Beschwerden ansetzen.

## Plugins

CleanMusic enthält einen allgemeinen Plugin-Lader. Plugins werden nicht
mitgeliefert und sind standardmäßig ausgeschaltet. Ein Plugin wird erst nach
einer bewussten Aktivierung und einer Rückfrage geladen. Plugins laufen mit den
Rechten des App-Hauptprozesses; installiere daher nur Dateien, denen du
vertraust.

Eine `.js`-Datei, die du über *Einstellungen → Plugins* auswählst oder auf den
Plugin-Bereich ziehst, wird von CleanMusic in deinen Profil-Plugin-Ordner
kopiert. Die App prüft nicht, ob die Datei vertrauenswürdig oder ihr Verhalten
zulässig ist.

Nutzer:innen sind selbst dafür verantwortlich, welche Plugins sie installieren
und verwenden. Ein Plugin kann Dienste oder Inhalte auf eine Weise nutzen, die
den Nutzungsbedingungen des jeweiligen Anbieters widerspricht. CleanMusic prüft
oder genehmigt Plugins nicht und übernimmt keine Verantwortung für ihr
Verhalten.

## Downloads („Nur Cutting“)

- Standardmäßig **aus**. Eingeschaltet lädt CleanMusic nur Dateien, deren Lizenz
  das ausdrücklich erlaubt: **CC0, CC BY oder Public Domain**, und nur von
  bekannten Quellen freier Musik (incompetech.com, Freesound, Jamendo, ccMixter,
  Wikimedia). Lizenz und Quelle prüft der Hauptprozess, nicht nur die Oberfläche.
- Neben jeder Datei liegt eine `.txt` mit Titel, Urheber, Lizenz-Link und
  Credit-Text. Bei CC BY **musst** du diesen Credit in deinem Video angeben.
- Streams der Dienste, 30-Sekunden-Vorschauen, NCS-Titel (eigene
  Nutzungsbedingungen, Download nur bei NCS selbst) und alles, was Plugins
  liefern, sind vom Download ausgeschlossen. Einen Modus „alles
  herunterladen“ gibt es nicht und wird es nicht geben – das würde Urheber- und
  Nutzungsrechte der Dienste verletzen.

## Podcasts (öffentliche Feeds, nur Streaming)

- Podcasts sind **öffentliche RSS-/Atom-Feeds**. CleanMusic lädt nur den Feed
  (nur `http(s)`, Größen- und Zeitlimit, höchstens drei Weiterleitungen, keine
  lokalen/privaten Ziele) und **streamt** die Folgen direkt über die
  `enclosure`-Adresse im Player.
- Es gibt **keinen Download-Knopf** für Folgen – weder in der Oberfläche noch
  über die Brücken (`main.js`, Android, Web-App). Podcast-Folgen werden nicht
  gespeichert, nicht in den Cutter-Modus übernommen und nicht ins Schnittprogramm
  gezogen.
- Abonnements, „gehört“-Markierungen und der Hörfortschritt liegen ausschließlich
  **lokal** (`cleanmusic.podcasts.v1`). Es gibt kein Konto, keinen Server und keine
  Telemetrie. Die Suche läuft über die öffentliche iTunes-Search-API.
- Urheberrechte und Nutzungsbedingungen eines Podcasts (z. B. nur Streaming, kein
  Mitschnitt) bleiben unberührt; CleanMusic erleichtert das **Anhören** öffentlicher
  Feeds, nicht das Herunterladen oder Weiterverbreiten.

## Epidemic Sound & Artlist

- Eingebettet werden die **offiziellen Web-Apps**; du meldest dich mit deinem eigenen
  Konto an. Downloads entstehen nur über deren eigene Download-Knöpfe – CleanMusic legt
  sie lediglich im Cutting-Ordner ab und schreibt eine Lizenz-Notiz daneben.
- Die Lizenz kommt von deinem Abo und gilt nach den Bedingungen des jeweiligen Dienstes
  (z. B. nur für verknüpfte Kanäle, neue Veröffentlichungen nur mit aktivem Abo).
  CleanMusic entfernt keine Wasserzeichen und lädt nichts ohne Abo.

## Spotify Web Playback SDK (experimenteller Test)

- Nur Desktop, nur zum privaten Hören und nur mit einer eigenen Spotify-Entwickler-App des
  Nutzers (Client-ID, PKCE, kein Client-Secret). Der Besitzer der App braucht
  Spotify Premium; der App-Besitzer ist automatisch zugelassen, bis zu 5 weitere
  Nutzer können im Dashboard ergänzt werden.
- Kein DRM-Bypass, kein Mitschnitt und keine Analyse des Spotify-Tons, keine
  Downloads und keine inoffiziellen APIs. Das SDK wird offiziell von Spotify
  geladen (`https://sdk.scdn.co/spotify-player.js`); es gelten die Spotify
  Developer Terms und Design Guidelines.
- Access- und Refresh-Token liegen ausschließlich verschlüsselt über
  `safeStorage` in `<userData>/spotify.json` auf dem jeweiligen PC und werden
  nicht in Logs, Diagnose, Backup, Sync oder `localStorage` geschrieben.
  „Abmelden“ löscht die Datei; der Zugriff kann zusätzlich unter
  `spotify.com/account/apps` widerrufen werden.
- Für Widevine läuft der Desktop auf **CastLabs Electron for Content Security**
  (ECS), einem Widevine-/VMP-fähigen Electron-Fork; der Build wird mit CastLabs
  EVS (kostenlos, Konto nötig) für „streaming“ VMP-signiert. Das ist kein
  DRM-Bypass, sondern der lizenzierte Widevine-Weg; ob Spotifys Lizenzserver
  die Wiedergabe akzeptiert, zeigt der Testbericht.

## Spotify-Playlist-Import

- Beim Link-Import lädt CleanMusic ausschließlich die öffentliche Spotify-Einbett-Seite
  einer Playlist. Es wird kein Spotify-Login geöffnet oder verwendet; CleanMusic greift
  weder auf Cookies noch auf Sitzungstokens zu.
- Alternativ wählst du selbst eine CSV- oder JSON-Exportdatei aus. Die Titelnamen und
  Artists werden mit der öffentlichen Deezer-API abgeglichen, um verfügbare Vorschauen
  zu finden.
- Übernommen werden nur Metadaten (Titel, Artist, optional Album/Laufzeit/ISRC) und
  Deezer-Vorschau-Links. CleanMusic lädt oder speichert keine Spotify-Musikdateien.

## Cutter-Modus: Was du in Videos verwenden darfst

**Ausnahme YouTube-Tab (ab 1.4):** Er erscheint nur mit einem aktiven Quellen-Plugin
und ist **nicht lizenzgeprüft**. Jeder Treffer trägt „⚠ Content ID möglich“, es gibt
keinen Download. „Creative Commons“ ist die Angabe des Uploaders bei YouTube –
CleanMusic prüft sie nicht. Ob du einen Titel verwenden darfst, klärst du selbst.

Der Cutter-Modus zeigt nur Quellen, deren Nutzung in Videos ausdrücklich
erlaubt ist – **unter Bedingungen**, die CleanMusic an jedem Titel anzeigt:

- **NCS (NoCopyrightSounds):** frei für Videos auf YouTube, Twitch, TikTok &
  Co., **mit Credit** im vorgegebenen Format (CleanMusic erzeugt ihn). Nicht
  frei für Werbung, TV, Kino, Apps/Spiele oder Wiederveröffentlichung – dafür
  braucht es eine Lizenz von NCS. Maßgeblich ist die aktuelle
  [NCS Usage Policy](https://ncs.io/usage-policy).
- **Kevin MacLeod (incompetech.com):** CC BY 4.0 – auch kommerziell und
  monetarisiert erlaubt, **mit Credit**. Wer keinen Credit angeben will, kann
  bei filmmusic.io eine Lizenz kaufen.
- **Openverse (Freesound, Jamendo …):** nur **CC0** (keine Pflichten),
  **CC BY** (Credit Pflicht) und **Public Domain**. Die Lizenz steht an jedem
  Sound; maßgeblich ist die Angabe auf der verlinkten Originalseite.
- **Wikimedia Commons:** nur **CC0**, **CC BY** und **Public Domain** – die
  Lizenz wird aus den Datei-Metadaten der Commons-Dateiseite übernommen.
- **Internet Archive (Netlabel-Veröffentlichungen):** nur **CC0** und
  **CC BY** – die Lizenz wird aus dem Lizenzfeld des jeweiligen Items geprüft;
  Public-Domain-Markierungen von Uploadern übernimmt CleanMusic nicht.
- **Lizenzregel:** Alle drei Quellen liefern die Lizenz **je Datei**. NC, ND, SA,
  Sampling-Lizenzen, eigene/unbekannte Angaben und widersprüchliche Angaben
  werden ausgeschlossen – CleanMusic rät nie, sondern lässt den Titel dann weg.
- **Content ID:** Auch freie Musik kann auf YouTube fälschlich gemeldet werden.
  Der Credit in der Beschreibung ist dann dein Nachweis für den Widerspruch.

Die 30-Sekunden-Vorschauen der NCS-Titel kommen aus Apples offiziellem
Katalog; volle NCS-Titel gibt es kostenlos bei ncs.io oder – mit einem
Quellen-Plugin – in CleanMusic.

## Discord Rich Presence

- Läuft ausschließlich über den **lokalen** Discord-Client (offizielle
  IPC-Schnittstelle, wie bei Spielen). CleanMusic spricht keinen Discord-Server
  direkt an und braucht kein Discord-Konto-Login.
- Standardmäßig **aus**. Eingeschaltet sehen andere in deinem Profil Titel,
  Artist, Cover (abschaltbar) und einen Link zum Titel.
- Die Application-ID gehört zu einer Discord-Application, die du selbst
  anlegst; es gelten die Discord-Developer-Bedingungen. Name und Bild der
  Application keine fremden Marken verwenden („Spotify“ o. Ä.).

## Update-Suche

- Beim Start fragt CleanMusic die öffentliche GitHub-API nach der neuesten
  Veröffentlichung dieses Projekts (abschaltbar). Gesendet wird nur, was jede
  Webanfrage enthält (IP-Adresse, User-Agent „CleanMusic/<Version>“) – keine
  Nutzerdaten, keine Kennung.
- Heruntergeladen wird nur nach Klick auf *Aktualisieren*, nur von GitHub und
  nur die passende Datei des Releases; Größe und SHA-256-Prüfsumme werden vor
  dem Start geprüft.

## Handy-Fernbedienung (ab 1.12)

- Standardmäßig **aus**. Wenn eingeschaltet, startet CleanMusic einen lokalen HTTP-Server für
  die Steuerung im privaten WLAN. Er nimmt nur Loopback- und private IPv4-Absender an, prüft
  zusätzlich den `Host`-Header und begrenzt Anfragen pro IP.
- Jede Anfrage erfordert einen zufälligen Schlüssel; der Vergleich erfolgt zeitkonstant. Der
  QR-Code und Link enthalten diesen Schlüssel. „Neuen Link erzeugen“ macht den vorherigen
  Schlüssel ungültig. Schalte die Funktion aus, wenn du sie nicht verwendest.
- Die Verbindung ist **nicht verschlüsselt**. Verwende sie nur in einem vertrauenswürdigen,
  privaten Netzwerk und erlaube Windows-Firewall-Zugriff ausschließlich für „Private Netzwerke“.
  Personen im selben WLAN können Netzwerkverkehr beobachten; der Link ist wie ein Passwort zu
  behandeln. Keine Cloud, Telemetrie oder lokalen Dateipfade: die Fernbedienung sucht nur im
  öffentlichen Vorschau-Katalog und lädt keine Streams herunter.

## Party-Modus (ab 2.12)

- Standardmäßig **aus**. Beim Start erzeugt CleanMusic einen **eigenen** Schlüssel für die Party;
  er wird beim Beenden ungültig. Der Schlüssel öffnet nur die Gästeseite (Jetzt-läuft, Suche,
  Wunsch senden, eigene Wünsche) – keine Wiedergabesteuerung, keine Lautstärke, keine
  Warteschlangen-Bearbeitung. Der Schlüssel der Handy-Fernbedienung bleibt unverändert.
- Es gelten dieselben Netzwerkregeln wie bei der Fernbedienung (nur Loopback/private IPv4,
  `Host`-Prüfung, Begrenzung pro IP, unverschlüsseltes HTTP im privaten WLAN). Gästenamen
  werden geprüft; es gibt kein Konto, keine E-Mail-Adresse und keinen Server im Internet.
- Angenommene Wünsche laufen durch den normalen Songwunsch-Weg der App; es werden keine
  Streams heruntergeladen. Grenzen (30 Gäste, 3 offene Wünsche je Gast, ein Wunsch alle
  30 Sekunden, keine Duplikate) verhindern Missbrauch.

## ListenBrainz (optional, ab 2.12)

- **Standardmäßig aus.** Nur wenn du es in den Einstellungen einschaltest, sendet CleanMusic
  deinen Hörverlauf an `api.listenbrainz.org` (offene Alternative zu Last.fm). Es gibt kein
  CleanMusic-Konto und keine Verbindung zu anderen Diensten.
- Der **Token** wird ausschließlich verschlüsselt über den Schlüsselspeicher des Betriebssystems
  gespeichert (Electron `safeStorage`); ohne sicheren Speicher bleibt die Funktion aus. „Trennen“
  löscht den Token von der Festplatte.
- Gesendet werden **nur Titel, Artist, Album und Dauer** (plus Zeitpunkt) – keine Dateipfade,
  keine Links, keine Geräte- oder Nutzungsdaten. Radio, Podcasts und 30-Sekunden-Vorschauen
  werden nie gezählt.
- Ohne Netz warten bis zu 500 Einträge im Arbeitsspeicher und werden mit Backoff nachgesendet;
  ein Neustart verwirft ungesendete Einträge. Du kannst die Funktion jederzeit ausschalten.

## CleanMusic-Konto & Geräte-Abgleich (ab 2.12, Kontonummer ab 2.19)

- **Standardmäßig aus.** „Konto erstellen“ legt ein anonymes Konto an – kein Name, keine E-Mail, kein
  Passwort. Die Anmeldung läuft über eine zufällige 20-stellige Kontonummer, auf Wunsch zusätzlich mit
  einem Code aus einer Authenticator-App (TOTP). Weitere Geräte lassen sich auch über einen
  25-stelligen Code (QR/Link) koppeln, der 10 Minuten gilt und einmal nutzbar ist. Der Server
  speichert von Nummer und Codes nur Prüfwerte (SHA-256).
- **Ende-zu-Ende verschlüsselt:** Der Server bekommt ausschließlich verschlüsselte Datensätze
  (AES-256-GCM) mit Zeitstempel und Größe, dazu die Art der Geräte (z. B. „Windows-PC“) und einen
  IP-Präfix-Hash für Rate-Limits (24 h). Inhalte sieht er nie im Klartext; Sitzungstoken,
  Datenschlüssel und Kontonummer liegen auf dem Desktop verschlüsselt im
  Betriebssystem-Schlüsselspeicher (`safeStorage`), auf Android im **Android-Keystore** (AES-256-GCM
  über das `SecureStore`-Plugin); ohne sicheren Speicher bleibt das Konto auf dem jeweiligen Gerät
  aus. Die Web-App hat keinen Keystore und speichert alles im **lokalen Speicher des Browsers** – dort
  gelten die Sicherheitsgrenzen der Website (gleiche Herkunft, keine fremden Skripte).
- **Zweiter Faktor:** Das Geheimnis der Authenticator-App muss der Server zum Prüfen kennen; er
  speichert es deshalb lesbar, die acht Ersatz-Codes nur als Prüfwert. Entschlüsseln lässt sich damit
  nichts.
- **Kontonummer verloren:** Auf einem angemeldeten Gerät lässt sie sich ansehen und gegen eine neue
  tauschen (die alte verfällt). Sind alle Geräte und die Nummer weg, kann niemand die Daten auf dem
  Server lesen – auch der Betreiber nicht.
- Abgeglichen werden Favoriten, Playlists, Ordner, „Später hören“, Einstellungen, Geschmack, Hörzeit
  und Verlauf je Gerät, Erfolge, freigeschaltete Extras, gefolgte Artists, Podcast-Abos, Video-Credits
  und der Schlüssel des Freunde-Kontos. Löschungen reisen als Grabsteine mit. „Alles auf dem Server
  löschen“ entfernt Konto, Datensätze und Geräte sofort; lokale Daten bleiben.

## Spotify-Karte und Community-Playlists (ab 2.19)

- „Mit Spotify anmelden“ auf der Startseite öffnet die offizielle Anmeldeseite von Spotify im
  eingebetteten Web-Player. CleanMusic sieht das Passwort nicht und gehört nicht zu Spotify; es prüft
  nur, ob im Web-Player eine Anmeldung vorhanden ist, um die Karte auszublenden. „Ignorieren“ blendet
  sie dauerhaft aus.
- Community-Playlists kommen aus der öffentlichen Deezer-API (nur `api.deezer.com`, ohne Konto). Es
  werden nur öffentliche Listen gezeigt; Nutzernamen, die wie E-Mail-Adressen, Links oder
  Telefonnummern aussehen, blendet CleanMusic aus. Kein Download, nur die offiziellen Vorschauen.
  Playlists anderer Dienste zeigt die Suche nur, wenn ein vom Nutzer installiertes Quellen-Plugin sie
  liefert; CleanMusic selbst fragt dort nichts ab.

## Android-App (APK, ab mobile-1.1.0)

- Vertrieb ausschließlich als APK über die GitHub-Releases, ohne Play Store und ohne Amazon
  Appstore. Es gibt kein CleanMusic-Konto, keine Anmeldung und keine Telemetrie.
- Keine eingebetteten Streaming-Web-Player und keine DRM-Umgehung. Volle Titel öffnen über
  einen Deep Link in der offiziellen App des jeweiligen Anbieters; 30-Sekunden-Vorschauen von
  Apple Music und Deezer laufen wie auf dem Desktop im eigenen Player.
- Keine Plugins, kein yt-dlp, keine Stream-Downloads und keine Werbeblocker. Der Cutter-Modus
  mit seinen Lizenzprüfungen bleibt dem Handy/Tablet vorbehalten und ist auf dem Fernseher
  nicht enthalten.
- Lokale Musik wird nur nach ausdrücklicher Android-Berechtigung gelesen; es wird nichts
  kopiert oder hochgeladen.
- Der eingebaute Updater lädt ausschließlich APKs aus den eigenen GitHub-Releases, prüft Größe
  und SHA-256 und öffnet den Android-Installer. Android kann zusätzlich die Erlaubnis
  „Unbekannte Apps installieren“ verlangen; die APK ist nicht über einen Store signiert.
- Die TV-Handy-Steuerung übernimmt dieselben Schutzmaßnahmen wie die Desktop-Fernbedienung
  (Schlüssel je Anfrage, nur private Netze, Host-Prüfung, Rate-Limit). Die Verbindung ist
  unverschlüsselt und gehört nur in ein vertrauenswürdiges Heimnetz.
- Feuer-TV-Geräte mit Vega OS können keine Android-APKs ausführen; das ist auf der
  Download-Seite kenntlich gemacht.


- Cutting-Projekte und deren Credits sind lokale Metadaten. Projekt-Credits werden nur als `.txt`
  unter `_Projekte` im ausgewählten Cutting-Ordner gespeichert. Die bisherigen Download- und
  Lizenzprüfungen bleiben unverändert.
- Optionale automatische Backups enthalten dieselben lokalen Metadaten wie das manuelle Backup.
  Sie werden nur in den selbst gewählten Ordner geschrieben; CleanMusic lädt sie nicht hoch und
  löscht dort nur eigene `cleanmusic-backup-*.json`-Dateien, höchstens bis auf fünf.
- Rückblick-Bilder werden lokal aus Hör-Statistik und Theme-Farben erzeugt. Es werden keine Cover
  eingefügt.
- Ein eigenes Hintergrundvideo/GIF bleibt am ursprünglichen Speicherort. Die Wiedergabe ist
  stumm und wird nicht an den Audio-Player, eine Audio-Kette oder einen Streaming-Dienst geleitet.
  Für die Rechte an selbst gewählten Dateien bist du verantwortlich.

## YouTube-Download nur für Creative Commons (ab 1.5)

Das optionale Quellen-Plugin darf im Cutter-Modus nur Videos herunterladen, die YouTube
selbst als **Creative Commons (CC BY)** ausweist; die Lizenz wird je Video geprüft, sonst
gibt es keinen Download. Die Angabe stammt vom Uploader – CleanMusic kann nicht prüfen,
ob er die Rechte wirklich hatte, und Content-ID-Ansprüche sind trotzdem möglich. Die
Credit-.txt nennt Titel, Kanal, Link und Lizenz. Ob YouTubes Nutzungsbedingungen das
Herunterladen erlauben, musst du selbst bewerten.

## Songtexte (LRCLIB und lyrics.ovh)

CleanMusic zeigt Songtexte aus der freien Datenbank LRCLIB an, nur zur Anzeige beim
Hören. Findet LRCLIB nichts, fragt CleanMusic die freie Ausweichquelle lyrics.ovh
(nur Titel und Artist, Klartext ohne Zeitangaben). Songtexte sind meist
urheberrechtlich geschützt – sie im Stream (OBS-Stil „Songtext“) öffentlich zu
zeigen, liegt in deiner Verantwortung.

## Ausschnitte (ab 1.7)

Ausschnitte als WAV speichert CleanMusic nur bei CC0, CC BY und Public Domain (wie „Nur
Cutting“). CC BY verlangt, Änderungen kenntlich zu machen – die Credit-.txt erinnert daran
(„gekürzt“). Zum Messen von Tempo und Wellenform lädt CleanMusic die Datei nur in den
Speicher; gespeichert wird nichts.

## Teilen-Seite (GitHub Pages)

`bellocccyt.github.io/cleanmusic/s/` ist eine statische Seite ohne Cookies, Tracking oder
Speicherung. Titel und Artist stehen nur im Link selbst; die Seite verweist auf die
offiziellen Seiten von Deezer, Apple Music, YouTube Music und Spotify.

## OBS-Overlay-Plugin

- Liegt nur als **optionales Plugin** im Ordner `extras/plugins/` und ist nicht
  Teil der EXE. Es zeigt Titel, Artist und Cover dessen, was in CleanMusic läuft.
- Der Server lauscht ausschließlich auf `127.0.0.1` und beantwortet nur
  Anfragen an `127.0.0.1`/`localhost` – weder andere Geräte im Netzwerk noch
  Webseiten können ihn abfragen.
- Was du im Stream zeigst, verantwortest du selbst: Ein Overlay mit Titel und
  Cover ist üblich; die Musik selbst im Stream zu spielen, braucht die
  passenden Rechte (z. B. freie Musik aus dem Cutter-Modus).

## Streamer.bot-Plugin

- Ebenfalls nur ein **optionales Plugin** in `extras/plugins/`, nicht Teil der EXE.
  Lokaler Server nur auf `127.0.0.1` mit Host-Prüfung; Steuerbefehle nur mit Token.
- Keine Songwünsche aus dem Chat. Was im Stream läuft, verantwortest du selbst –
  Plattform-Regeln (z. B. Twitch-Musikrichtlinien) und Urheberrecht gelten.

## Themes

- Die Community-Themes übernehmen nur **Farbwerte** freier Paletten (MIT-Lizenz).
  Lizenztexte und Rechteinhaber stehen in `THIRD-PARTY-NOTICES.md`, die auch in
  der EXE enthalten ist.

## AppImage / Linux

- AppImages **können nicht unter Windows gebaut werden**. Der Build muss auf
  Linux oder in CI (GitHub Actions, `ubuntu-latest`) laufen. Das Workflow-
  File liegt unter `.github/workflows/build.yml`.
- **Widevine:** Seit 2.18.0 lädt CastLabs Electron das CDM beim ersten Start von
  Google nach, auch unter Linux. Dabei sieht Google die IP-Adresse wie bei jedem
  Download. Das AppImage ist nicht VMP-signiert, deshalb können Dienste die
  Lizenz verweigern.
- Ohne Widevine bleiben YouTube Music und SoundCloud meist nutzbar, die
  DRM-Dienste zeigen einen Fehler und den „Im Browser öffnen"-Fallback.
- Eine garantierte DRM-Wiedergabe gibt es auch damit nicht, die entscheidet der
  jeweilige Anbieter.

## Empfehlung

- **Privat:** so lassen, wie es ist. Ohne Plugins nutzt die App ausschließlich
  offizielle Player und offizielle Vorschau-APIs.
- **Öffentlich auf GitHub:** neutraler Name, keine Logos, klarer Disclaimer,
  keine Monetarisierung (freiwillige Spenden über Ko-fi; der Code für die Supporter-Extras
  ist öffentlich und gilt für jeden – keine Paywall, keine exklusiven Lizenz-Keys, siehe
  „Supporter-Extras“ unten), keine gebündelten Assets – und den Ordner `plugins/`
  nicht mit veröffentlichen. Dann ist es ein nachvollziehbares
  Open-Source-Projekt mit Restrisiko – kein garantierter Bestand.
- **Kommerziell:** ohne Lizenzvereinbarung mit den Anbietern nicht.

## Supporter-Extras und Ko-fi

- Spenden über [Ko-fi](https://ko-fi.com/belloccc) sind **freiwillig** und ohne
  Gegenleistung. Es gibt keinen Verkauf, keine Paywall, keine Lizenz-Keys, keine
  Zahlungsprüfung und keine Ko-fi-Webhooks; die App weiß nicht, ob jemand gespendet hat.
- Ein paar optische Extras (mit ♥ markiert) sind nach der Installation **7 Tage frei**
  und fragen danach einmal nach einem Freischalt-Code. Der Code ist **öffentlich und für
  jeden kostenlos**: Er steht frei sichtbar im „About“-Text der Ko-fi-Seite (nicht hinter
  einer Mitgliedschaft oder einem Kauf), im Discord und im Quelltext
  (`renderer/core/supporter.js`). Eine Spende ist nie Bedingung und schaltet nichts
  Exklusives frei.
- Damit bleibt eine Spende eine Spende (Schenkung ohne Gegenleistung) und wird nicht zum
  Kauf einer digitalen Leistung. Würde der Code exklusiv gegen Geld vergeben, wäre das ein
  Verkauf – mit Impressumspflicht (voller Name) und Verbraucherrecht. Deshalb: den Code
  **nie** nur Spendern geben.
- **Gewinnspiel-Codes** (seit 2.12, `GW-XXXX-XXXX-XXXX-XXXX`, einlösbar unter
  Einstellungen → System) werden **nur kostenlos** verlost oder verschenkt – nie verkauft, nie
  gegen eine Spende, ein Abo oder eine andere Gegenleistung getauscht und nie als
  Spenden-Dankeschön. Was sie öffnen (Gold-, Holo-, Glut-, Galaxie- und Sammler-Paket,
  Diamant-Rahmen, alle Supporter-Extras), ist
  rein optisch; keine Funktion hängt daran. Die Teilnahme an einem Gewinnspiel darf nichts
  kosten (kein Kauf, keine Spende als Bedingung) – sonst wäre es ein Glücksspiel bzw. ein
  Verkauf. In der App liegen nur gesalzene SHA-256-Hashes der Codes
  (`renderer/core/gift-codes.js`), die Klartext-Codes bewahrt der Betreiber außerhalb des
  Repositorys auf.
- **Saison-Extras** (z. B. das Winter-Paket vom 1. Dezember bis 6. Januar) sind während der
  Saison für alle frei und danach normale Supporter-Extras mit demselben öffentlichen Code.
