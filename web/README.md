# CleanMusic Web

Dieselbe CleanMusic-Oberfläche als installierbare Web-App. Läuft im Browser und
auf dem Handy – **ohne deinen PC**, ohne Installation, ohne Konto.

- Erreichbar unter `https://bellocccyt.github.io/cleanmusic/app/`
- „Zum Home-Bildschirm“ / „Installieren“ → eigenes Fenster, eigenes Icon
- Service Worker: die Oberfläche liegt offline bereit und startet auch im Flugmodus
- Alles bleibt lokal: Favoriten, Playlists, Verlauf und Einstellungen in `localStorage`

## Was drin ist

Suche (Apple + Deezer), 30-Sekunden-Vorschauen, Radio, Charts, Neuerscheinungen,
Favoriten, Playlists, Verlauf, „Zuletzt gehört“, Mixes, Rezepte/Smart-Playlists,
Songtexte mit allen Motion-Stilen, Themes, Live-Hintergründe, Plattenspieler,
Vollbild-Player, Warteschlange mit Autoplay, Backup als JSON, Teilen von Listen.

## Was hier nicht geht (und warum)

| Fehlt | Grund |
| --- | --- |
| Plugins, volle Titel, Downloads, Cutter, lokale Ordner | brauchen den Hauptprozess (Node/Dateien) – nur in der Desktop-App |
| Discord, Mini-Player, Tray, Startmenü, Fernbedienung | Desktop-Systemfunktionen |
| Spotify-/YouTube-Listen importieren | Fremdseiten erlauben kein direktes Auslesen im Browser (CORS) |
| Selbst-Update | die Web-App aktualisiert sich beim Neuladen (Service Worker) |
| Volle Titel ohne PC | erst mit dem Quellen-Helfer (siehe `docs/CONTRACT-SOURCE-HELPER.md`) |

## Volle Titel (Helfer) – mit Passwort in der App

Läuft der Quellen-Helfer (`docs/CONTRACT-SOURCE-HELPER.md`) auf dem Rechner
oder auf einem Server, verbindet die Web-App sich **im Dialog**, nicht über die
Adresszeile:

- Kopfzeile → **„Mit PC verbinden“** (Stecker-Symbol), oder der Dialog öffnet
  sich von selbst, wenn ein Passwort fehlt.
- **Adresse** (z. B. `https://cleanmusic-production.up.railway.app`) und
  **Passwort** (`CM_PASSWORD`) eintippen → „Verbinden“.
- Beides liegt nur lokal (`cleanmusic.helper.url`/`.token` als JSON); in der
  Adresszeile steht **nichts** davon. Ein Link mit `?helper=…&token=…` wird
  beim Laden sofort bereinigt (`history.replaceState`), damit nichts in
  Verlauf, Screenshots oder geteilten Links landet.

Danach erscheint der Helfer als Quelle „Helfer“: volle Titel in der Suche, im
Player `VOLL · HELFER`. Falsches Passwort meldet „Passwort falsch“, ein
fehlendes öffnet den Dialog – statt still auf die Vorschau zurückzufallen.

```powershell
CleanMusic mit vollem Ton starten.cmd      # baut die App, startet den Helfer, öffnet /app/
```

- **Mit PC:** `http://localhost:4791/app/` (oder `http://<LAN-IP>:4791/app/` am Handy)
- **Ohne PC:** `https://bellocccyt.github.io/cleanmusic/app/` – Vorschauen, Radio, alles andere

Technisch ist der Helfer ein Plugin in `pluginsList`/`pluginSearch`/
`pluginResolve`/`pluginMatch`. Abspieladresse ist immer `/stream/<id>` des
Helfers (nicht die googlevideo-Adresse): gleiche Herkunft, CORS-frei, und die
Audio-Kette samt Visualizer funktioniert. Das Passwort prüft `GET /auth`
(401 bei falsch), damit der Dialog vor dem Speichern weiß, ob es stimmt.

### Unterwegs, wenn der PC aus ist

Der Helfer kann genauso auf einem Raspberry Pi, NAS oder kleinen Server laufen –
dann ist der PC egal. Mit Docker:

```bash
docker compose -f extras/plugins/source-helper.compose.yml up -d --build
```

Dazu ein HTTPS-Zugang (Cloudflare Tunnel, Tailscale oder eigener Proxy) und
**einmal** am Handy koppeln:

```
https://bellocccyt.github.io/cleanmusic/app/?helper=https://music.deinedomain.de
```

Die Adresse landet in `cleanmusic.helper.url`; ab dann startet die installierte
App überall mit vollen Titeln. Der Token bleibt über Neustarts gleich
(`~/.cleanmusic-helper.json`), die Kopplung muss also nicht wiederholt werden.
Schritt für Schritt: `extras/plugins/README.md`, Abschnitt „Unterwegs ohne PC“.

Ohne Helfer bleibt unterwegs trotzdem viel übrig: Katalogsuche mit Vorschauen,
**Live-Radio mit vollen Streams**, Charts, Favoriten, Playlists, Mixes,
Songtexte – nur eben keine vollen Titel aus dem Katalog.

## Playlists und Hörminuten mit dem PC abgleichen

Ein Konto gibt es nicht, also läuft der Abgleich über die **Backup-Datei** – die
enthält Favoriten, Playlists samt Ordnern, Verlauf, „Später hören“, Geschmack,
Einstellungen und seit 2.6.0 auch die **Hörminuten** (`stats`: Monate, Wochen,
Stunden, Top-Titel/-Artists).

| Richtung | Weg |
| --- | --- |
| PC → Handy | Einstellungen → Backup → **Backup speichern**, Datei in die Web-App (Einstellungen → Backup → **Backup laden**) |
| Handy → PC | In der Web-App **Backup speichern** (lädt die Datei herunter), am PC **Backup laden** |

Der Import **ergänzt** und überschreibt nichts: Favoriten und Playlists werden
zusammengeführt, Hörminuten addiert (Monate/Wochen summieren sich, Top-Titel
zählen hoch). Zweimal importieren verdoppelt also nichts an Einträgen – nur
Minuten, wenn dieselbe Datei zweimal eingelesen wird.

Warum nicht automatisch? Automatisch hieße Konto oder Server. Beides gibt es
hier bewusst nicht; der Helfer im eigenen Netz könnte es später tragen, ist aber
kein Cloud-Dienst.

## Bauen und ansehen

```powershell
npm.cmd run build:web      # renderer/ → site/app/ (+ Brücke, Manifest, Service Worker)
npm.cmd run serve:web      # http://localhost:4780/app/
```

`site/app/` ist **nicht** eingecheckt (`.gitignore`). GitHub Pages baut es beim
Deploy selbst (`.github/workflows/pages.yml`), damit es nie veraltet.

Zum Prüfen der Handy-Ansicht am PC: `http://localhost:4780/app/?layout=mobile`
(erzwingt die Tab-Leiste unten), `?layout=desktop` erzwingt die Seitenleiste.

## Aufbau

| Datei | Zweck |
| --- | --- |
| `web/bridge.js` | `window.cm` statt `preload.js`: Netzwerk (Deezer über JSONP), Normalisierung, Songtexte, Backup per Datei, Handy-Hülle mit Tab-Leiste, Quellen-Helfer als Plugin |
| `web/web.css` | schlanke Oberfläche: blendet Cutter, Downloads, lokale Ordner, Social, MusicKit und Sackgassen-Panels aus |
| `web/sw.js` | Service Worker; Code immer erst aus dem Netz, Bilder aus dem Cache |
| `web/manifest.webmanifest` | Name, Icons, Standalone, Startadresse |
| `web/icons/` | 192/512/180 px + maskable, erzeugt aus `build/icon.png` |
| `web/scripts/build.js` | kopiert `renderer/`, setzt CSP/Meta/Brücke ein, schreibt `sw.js` mit Dateiliste und Version |
| `web/scripts/serve.js` | lokaler Testserver für `site/` |

## Technische Notizen

- **Deezer liefert keinen CORS-Kopf.** Katalogabfragen laufen deshalb als JSONP
  (`output=jsonp`), erlaubt über `script-src https://api.deezer.com`. Apple,
  Radio-Browser, LRCLIB und lyrics.ovh gehen direkt per `fetch`.
- **Vorschau-CDN erlaubt CORS** (`*` bei Deezer und Apple), deshalb funktionieren
  Audio-Kette, Visualizer und Byte-Zugriff wie am Desktop.
- **Kein Widevine-Chip**: `app.js` zeigt den Hinweis nur noch in Electron
  (Handy, TV und Web laden keine DRM-Module).
- **Handy-Ansicht** nutzt `mobile/src/mobile.css` plus die Tab-Leiste aus der
  Android-App; die Leiste entsteht in `bridge.js`, sobald der Bildschirm schmal
  oder berührend ist.
- **Neue Version:** `index.html` und `*.js` holt der Service Worker zuerst aus
  dem Netz. Ein Deploy greift also beim nächsten Start, offline bleibt der alte
  Stand nutzbar.
