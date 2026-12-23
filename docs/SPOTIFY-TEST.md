# Spotify-Test – Schritt für Schritt

Diese Anleitung ist für den Test auf deinem Windows-PC gedacht. CleanMusic testet
dort das **offizielle Spotify Web Playback SDK**. Dafür brauchst du:

- einen **Spotify-Premium-Account**,
- **CleanMusic ab Version 2.18.0** (Setup oder portable),
- Internet (CleanMusic lädt beim ersten Start das Widevine-CDM über den
  ECS-Component-Updater; Chrome oder Edge sind nicht mehr nötig).

Du legst dafür eine eigene kleine Spotify-Entwickler-App an. Dein Konto ist der
Besitzer der App und braucht deshalb Premium. Die App bleibt privat; es wird
nichts veröffentlicht oder hochgeladen.

---

## 1. Spotify-Entwickler-App anlegen

1. Öffne <https://developer.spotify.com/dashboard> und melde dich mit deinem
   **Spotify-Premium-Konto** an.
2. Klicke auf **Create app**.
3. Fülle das Formular aus:
   - **App name:** egal, z. B. `CleanMusic Test` (der Name sollte nicht
     „Spotify“ heißen oder wie Spotify klingen).
   - **App description:** egal, z. B. `Privater Test`.
   - **Redirect URI:** genau diese Adresse eintragen:
     `http://127.0.0.1:4793/callback`
     (wichtig: `127.0.0.1`, nicht `localhost`, kein Schrägstrich am Ende).
   - Bei „Which API/SDKs are you planning to use?“ **Web API** und
     **Web Playback SDK** ankreuzen.
   - Die Bedingungen und Design Guidelines akzeptieren und **Save** klicken.
4. **User Management:** Du bist der Besitzer der App und damit **automatisch
   zugelassen** – du musst dich nicht selbst eintragen und zählst nicht zum
   Limit. Andere Konten (maximal 5) könnten unter „User Management“ mit vollem
   Namen und der Spotify-E-Mail hinzugefügt werden; für deinen eigenen Test ist
   das nicht nötig.
5. Öffne die App und kopiere die **Client-ID**. Das **Client-Secret** brauchst
   du **nicht** und sollst du auch nicht weitergeben (CleanMusic nutzt PKCE ohne
   Client-Secret).

---

## 2. CleanMusic starten

1. Starte CleanMusic.
2. Windows SmartScreen zeigt vermutlich eine Warnung, weil die EXE nicht
   signiert ist: **Weitere Informationen → Trotzdem ausführen**.
3. Öffne in CleanMusic **Einstellungen → Verbindungen** und klicke auf
   **Jetzt testen** (ganz oben, „Spotify direkt in CleanMusic“;
   bis Version 2.19.0 heißt der Knopf „Spotify-Test öffnen“).

---

## 3. Im Spotify-Test anmelden

1. Oben im Fenster prüfen, ob **Widevine-CDM: gefunden (Version …)** steht.
   Steht dort „nicht gefunden“, Internet prüfen, CleanMusic komplett beenden und
   neu starten (das CDM wird beim Start einmalig heruntergeladen) und den
   Spotify-Test erneut öffnen.
2. Trag deine **Client-ID** ein und klicke **Client-ID speichern**.
3. Prüfe, ob die angezeigte **Redirect-URI** mit der im Dashboard eingetragenen
   Adresse übereinstimmt (`http://127.0.0.1:4793/callback`).
4. Klicke **Mit Spotify anmelden**. Dein Browser öffnet sich:
   - Melde dich mit deinem Premium-Konto an.
   - Erlaube den Zugriff (Wiedergabe, E-Mail, Profil, Wiedergabestatus,
     Wiedergabe steuern).
   - Im Browser erscheint „Anmeldung erfolgreich“. Du kannst das Browserfenster
     schließen und zurück zu CleanMusic gehen.
5. Falls die Meldung kommt, dass **Port 4793 belegt** ist: Im Testfenster
   erscheint dann ein Feld für einen anderen Port (1024–65535). Anderen Port
   eintragen, **Port übernehmen** und nochmal **Mit Spotify anmelden**. Spotify
   akzeptiert bei PKCE jeden Loopback-Port, solange der Pfad `/callback` gleich
   bleibt.

Hinweis: „Abmelden“ löscht die gespeicherten Tokens (`spotify.json`) vollständig
von deinem PC. Den Zugriff kannst du zusätzlich unter
<https://www.spotify.com/account/apps/> widerrufen.

---

## 4. SDK verbinden und Testtitel abspielen

1. Klicke **SDK verbinden**. CleanMusic wartet höchstens **15 Sekunden** auf
   `connect()`. Unten siehst du die SDK-Ereignisse mit Uhrzeit
   (`ready`, `not_ready`, `initialization_error`, `authentication_error`,
   `account_error`, `playback_error` …).
2. Wenn das Gerät erschienen ist (Ereignis `ready`), klicke
   **Testtitel abspielen**. Es wird ein fester Testtitel über die Spotify-Web-API
   gestartet.
3. Warte ein paar Sekunden:
   - Hörst du Ton?
   - Zeigt die Zeile „Player-State“ „läuft“ und eine steigende Position?
4. Klicke danach auf **Bericht kopieren** und poste den kopierten Text im
   [CleanMusic-Discord](https://discord.gg/XqYMZJXJjA). Er enthält **keine** Tokens, keine Client-ID, keine E-Mail,
   keinen Benutzernamen, keine Konto-ID und keine Gerätenamen.

---

## 5. Wenn etwas nicht klappt

- **Timeout bei `connect()`:** Bitte trotzdem „Bericht kopieren“ und schicken –
  das ist genau die Information, die wir brauchen.
- **`initialization_error`:** Widevine/CDM oder EME ist nicht bereit. Internet
  prüfen, CleanMusic neu starten; wenn es bleibt, Bericht mitschicken.
- **`account_error`:** Das angemeldete Konto hat kein Spotify Premium.
- **`authentication_error`:** Nochmal „Abmelden“ und neu anmelden.
- **`playback_error`:** Bericht mitschicken; bitte notieren, ob Ton zu hören war.

---

## Datenschutz in Kurzform

- Tokens werden nur auf deinem PC verschlüsselt über den Windows-Schlüsselspeicher
  (`safeStorage`) in `<userData>\spotify.json` gespeichert.
- CleanMusic lädt nichts hoch, zeichnet nichts auf und analysiert den
  Spotify-Ton nicht (kein Equalizer, kein Visualizer, kein Crossfade für
  Spotify-Titel).
- Der Bericht wird lokal erzeugt und erst von dir selbst verschickt.
