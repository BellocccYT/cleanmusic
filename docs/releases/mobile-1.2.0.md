## CleanMusic Android 1.2.0

Das große Nachhol-Update: alles, was seit Android 1.1.4 in CleanMusic dazugekommen ist und auf dem Handy funktioniert – dazu der Geräte-Abgleich.

### Geräte & Abgleich
- **Handy und PC koppeln – ohne Konto:** Einstellungen → System → „Geräte & Abgleich“. Am PC „Gerät hinzufügen“ zeigt einen QR-Code; mit der normalen Kamera scannen oder den Code abtippen. Ein Kopplungscode gilt 10 Minuten und nur einmal.
- **Abgeglichen werden** Favoriten, Playlists und Ordner, „Später hören“, Einstellungen, „Mehr/Weniger davon“ und die Hörzeit für den Rückblick.
- **Ende-zu-Ende verschlüsselt:** Der Server sieht nur verschlüsselte Datensätze, keinen Namen, keine E-Mail, kein Passwort. Den Notfall-Code zeigt CleanMusic beim Einschalten einmal – gut aufheben, damit holst du deine Daten auf ein neues Gerät.
- Zugangsdaten liegen im Android-Keystore. Links wie `cleanmusic://sync?c=…` öffnet die App direkt.
- Datenschutz: https://bellocccyt.github.io/cleanmusic/privacy/social/#abgleich

### Hören
- **Podcasts:** suchen, abonnieren, „Neue Folgen“ auf der Startseite, Weiterhören an der letzten Stelle, Tempo 0,75–2×. Folgen werden gestreamt, nicht heruntergeladen.
- **Artists folgen:** „Neu von deinen Artists“ auf der Startseite.
- **Meine Sender:** Radiosender haben eine eigene Favoriten-Liste in der Radio-Ansicht.
- **Tempo** (0,8–1,25×, wahlweise mit Tonhöhe), **Fokus-Timer**, **Hintergrund-Geräusche** (Regen, Kamin, Wellen, Wind, Rauschen) und **Karaoke-Modus** (Gesang leiser, wo die Aufnahme es zulässt).
- **Musik-Wecker:** klingelt, solange CleanMusic läuft – kein Aufwecken aus dem Ruhezustand.

### Suchen & Importieren
- **Alben & Soundtracks** in der Suche, mit vollständiger Titelliste; Cover-Projekte sind als „Cover“ markiert.
- **Artist-Profil** oben in der Suche, wenn du nach einem Artist suchst.
- **Playlist-Import:** Titel vorher abwählen; nicht gefundene Titel bekommen auf Wunsch einen ähnlichen Ersatz vom selben Artist.
- **Lokale Musik als Playlist:** „In Playlist umwandeln“ macht aus deinen Dateien eine normale CleanMusic-Playlist, die sich teilen lässt. Die Dateien bleiben unverändert.

### Songtext
- **Zehn neue Motion-Stile** – Film, Kassette, Polaroid, VHS, Schneekugel, Reels, Lockscreen, Nachtfahrt, Arcade und Aquarium; insgesamt 33.
- **Passender Songtext:** CleanMusic wählt die Fassung, die zu Länge und Version des Titels passt (keine Karaoke-/Cover-Fassungen mehr), und der Zeitversatz gilt pro Titel.

### Extras & mehr
- **Erfolge** (abschaltbar) mit Profil-Abzeichen und **„Dein Jahr 2026“** – der Jahresrückblick bis 31. Dezember.
- **Gewinnspiel-Codes** unter Einstellungen → System → „Code einlösen“, mit Liste der Pakete: Gold, Diamant, Holo, Glut, Galaxie und Sammler. Gewinnspiel-Codes sind immer kostenlos.
- **Winter-Extras** bis 6. Januar für alle frei.
- **Weniger Akkulast:** Visualizer, Hintergründe und Songtext-Bühne zeichnen nur noch so oft, wie nötig. Unter Einstellungen → Darstellung → „Leistung & GPU“ lässt sich alles selbst einstellen.

### Technisch
- Nicht auf Android: Party-Modus, ListenBrainz, Playlist-Export, „Jetzt läuft“ bei Radiosendern, Freunde/Gemeinsam hören, App-Symbole und die Hardwarebeschleunigung – diese Teile sind auf dem Handy ausgeblendet.
- TV Lite bleibt wie bisher.
- Keine Änderung an Download-Regeln oder vorhandenen Nutzerdaten.
- Version `mobile-1.2.0` (versionCode 7), Asset `CleanMusic-Android-1.2.0.apk`.
