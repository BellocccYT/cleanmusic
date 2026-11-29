# Vertrag: Quellen-Helfer (lokal)

Stand: 28.11.2026 · gilt für Handy, PWA und alles, was keine App-eigene Extraktion
enthalten darf.

Der Helfer ist ein kleiner HTTP-Dienst auf **deinem** Rechner. Er benutzt eine
Quelle (derzeit `yt-dlp`) und liefert Suche und Ton. Die App-Seite spricht nur
diesen Vertrag – im App-Code steht keine Extraktionslogik und keine Erwähnung
der Quelle.

Referenz-Umsetzung: `extras/plugins/source-helper.js` (nicht im Repository, `plugins/`
ist per `.gitignore` ausgeschlossen). Prüflauf: `extras/plugins/source-helper-check.cjs`.

## Regeln

- **Kein Download.** Der Helfer liefert nur Abspielbares und leitet Ton durch.
  Es wird nichts auf Platte geschrieben.
- **Nur was die Quelle geliefert hat.** Weitergeleitet werden ausschließlich
  Adressen aus einer Auflösung, nie eine vom Client übergebene URL.
- **Token bei allem außer `/health`.** Header `X-CM-Token` oder `?k=` (nötig für
  `<audio>`, das keine Header setzen kann).
- **Standard nur `127.0.0.1`.** `--lan` öffnet zusätzlich im lokalen Netz.
- **Kein YouTube-/DRM-Umgehen im App-Code.** Rechte an den Inhalten liegen bei
  den Rechteinhabern; die Quelle ist eine Nutzer-Installation.

## Endpunkte

Alle Antworten sind JSON (`/stream` ausgenommen), immer mit
`Access-Control-Allow-Origin: *`, damit PWA und Audio-Kette funktionieren.

### `GET /diag`

Selbsttest (Token nötig): Version, ob Cookies/Proxy gesetzt sind, und ob `yt-dlp`
von **diesem** Rechner aus suchen kann. Mit `?resolve=1&ref=<videoId>` zusätzlich
eine Auflösung. Damit lässt sich „Cloud-IP gesperrt" in einem Aufruf von
„falsch konfiguriert" unterscheiden.

```json
{"helper":"ok","source":"yt-dlp","version":"2026.10.26","cookies":false,"proxy":false,
 "search":{"ok":true,"ms":3473,"hits":1,"title":"…"}}
```

### `GET /health`

Ohne Token. Für „läuft der Helfer?“ und die Version.

```json
{ "ok": true, "source": "yt-dlp", "version": "2026.10.26", "bin": "yt-dlp.exe", "port": 4791, "resolved": 1 }
```

### `GET /auth`

Nur zum Prüfen des Passworts (Verbindungs-Dialog der App): mit gültigem Token
`200 {"ok":true}`, sonst `401`. Liefert keine Daten.

### `GET /helper.json`

Ohne Token. Damit findet die Web-App die Quelle selbst und zeigt sie als
Plugin („Quellen-Helfer“). `ok: false` heißt: der Helfer läuft, aber yt-dlp
fehlt – dann bleibt es bei den Vorschauen.

```json
{ "helper": true, "source": "yt-dlp", "version": "2026.10.26", "ok": true, "token": "…" }
```

Der Token steht hier absichtlich mit drin: wer die ausgelieferte Seite laden
kann, hat ihn ohnehin im HTML.

### `GET /app/…`

Liefert die gebaute Web-App (`site/app/`, entsteht mit `npm run build:web`).
Damit ist `http://<PC>:4791/app/` die **vollständige Oberfläche mit vollem
Ton** – gleiche Herkunft, kein CORS, kein Mixed Content. Fehlt der Build,
antwortet der Helfer mit einem Hinweis.

### `GET /search?q=<text>&limit=<1–25>`

```json
{ "items": [
  { "refId": "LrM_Y39Gmhk", "title": "Kevin MacLeod: Monkeys Spinning Monkeys",
    "artist": "Kevin MacLeod", "duration": 130,
    "artwork": "https://i.ytimg.com/vi/LrM_Y39Gmhk/hqdefault.jpg",
    "link": "https://www.youtube.com/watch?v=LrM_Y39Gmhk" }
] }
```

`duration` in Sekunden, `artwork` nur `https://`. Ein unbekanntes `limit` bedeutet 10.

### `GET /resolve?ref=<refId>`

```json
{
  "refId": "LrM_Y39Gmhk",
  "url": "https://rr4---sn-….googlevideo.com/videoplayback?…",
  "stream": "http://127.0.0.1:4791/stream/LrM_Y39Gmhk?k=<token>",
  "duration": 130,
  "title": "Kevin MacLeod: Monkeys Spinning Monkeys",
  "artist": "Kevin MacLeod",
  "artwork": "https://i.ytimg.com/vi/LrM_Y39Gmhk/hqdefault.jpg",
  "headers": { "User-Agent": "…" },
  "alternates": ["https://…"],
  "expires": 0,
  "format": "m4a · mp4a.40.2 · 130 kbps",
  "link": "https://www.youtube.com/watch?v=LrM_Y39Gmhk"
}
```

- `url`: direkt abspielbar (Desktop, kein CORS-Thema).
- `stream`: über den Helfer geleitet – **das ist die Adresse für Browser/PWA**
  (anderer Host, eigener CORS-Kopf, Range).
- `alternates`: bis zu drei weitere direkte URLs (andere Formate).
- `expires`: Ablauf in Millisekunden, `0` = unbekannt.
- Ergebnisse werden 5 Minuten zwischengespeichert. Antwortet die Quelle mit
  `403`, `410` oder `429`, löst der Helfer **einmal** neu auf und wiederholt.

### `GET /stream/<refId>?k=<token>`

Leitet den Ton durch. Unterstützt `Range` (206 mit `Content-Range`), liefert
`Accept-Ranges: bytes`, `Content-Type` der Quelle, kein Caching.

### `OPTIONS *`

`204` mit `Access-Control-Allow-Headers: range, x-cm-token`.

### Fehler

`401` Token fehlt · `400` `q`/`ref` fehlt oder falsch · `404` unbekannter Pfad ·
`502` Quelle nicht erreichbar/nicht abspielbar · `500` Sonstiges.
Immer `{ "error": "<schlüssel>", "message": "<lesbarer Satz>" }`.

### `GET /`, `/manifest.webmanifest`, `/icon.svg`, `/qr.svg?u=`

Die Test-Seite liegt im Helfer (`plugins/helper-app.html`) und wird **ohne Token**
ausgeliefert – sie ist der Einstieg, alles andere braucht den Token. Sie bekommt
beim Ausliefern den Token eingesetzt und spricht die Endpunkte oben an:
Suche, Antippen = abspielen, ＋ = einreihen, Warteschlange, Zufall, Spulen,
Lautstärke, Sperrbildschirm (`mediaSession`), Warteschlange in `localStorage`.
`/qr.svg` liefert nur QR-Codes für die **eigene** Adresse.

Alle vier sind Beiwerk: Wer die App baut (PWA oder Capacitor), ersetzt sie durch
die echte Oberfläche und benutzt nur die JSON-Endpunkte.

## Dauerbetrieb und Token

Ohne `--token` nimmt der Helfer den zuletzt gespeicherten aus
`~/.cleanmusic-helper.json` (Rechte 0600) und schreibt den aktuellen dorthin. Er
bleibt damit über Neustarts gleich – sonst wäre die Kopplung am Handy nach jedem
Neustart des Dauerläufers hinfällig.

Für „PC aus, volle Titel unterwegs“:

1. **Immer-an-Gerät:** `Dockerfile` im Projektordner (+ `source-helper.compose.yml`
   `source-helper.compose.yml` (Node 22, `apk add yt-dlp ffmpeg`,
   `restart: unless-stopped`, Volume für den Token).
   `docker compose -f extras/plugins/source-helper.compose.yml up -d --build`
2. **HTTPS-Zugang:** Cloudflare Tunnel (`cloudflared tunnel run cleanmusic`),
   Tailscale (`tailscale serve https / http://127.0.0.1:4791`) oder eigener
   Reverse Proxy mit Let's Encrypt. Ohne HTTPS blockiert der Browser die
   Verbindung von der GitHub-Pages-App aus (Mixed Content).
3. **Einmal koppeln:** `https://bellocccyt.github.io/cleanmusic/app/?helper=https://<adresse>`
   → die App speichert `cleanmusic.helper.url` und spricht den Helfer ab dann
   bei jedem Start an.

**CORS und CSP:** alle JSON-Endpunkte senden `Access-Control-Allow-Origin: *`,
damit die Web-App auf einer anderen Herkunft den Helfer ansprechen darf. Die CSP
der Web-App erlaubt dafür `connect-src https:` sowie `http://127.0.0.1:*` und
`http://localhost:*`.

## Betrieb

```powershell
node extras/plugins/source-helper.js --port 4791                     # Token wird gedruckt
node extras/plugins/source-helper.js --port 4791 --token GEHEIM --lan
```

Doppelklick-Start (Windows): `CleanMusic mit vollem Ton starten.cmd` – startet mit
`--lan --open` und öffnet den Browser.

Der Token steht auch in der Plugin-Karte, wenn der Helfer als CleanMusic-Plugin
läuft (Einstellungen → Plugins → „Quellen-Helfer“).

**Nur eins aktivieren:** dieses Plugin oder das reine yt-dlp-Plugin, sonst
erscheinen Treffer doppelt.

## Was die Clients beachten müssen

| Client | Nötig |
| --- | --- |
| Desktop (Electron) | `url` direkt abspielen, `headers`/`alternates`/`expires` wie bei jedem Plugin |
| PWA über `http://<LAN-IP>:4791` | `stream` benutzen (gleiche Herkunft, kein CORS-Thema) |
| PWA über `https://…` (Pages/Tunnel) | **HTTPS-Helfer nötig** – HTTP-Medien auf HTTPS-Seiten blockieren iOS und Chrome als Mixed Content |
| Capacitor iOS | `stream` + `NSAllowsLocalNetworking`, Abfrage „Lokales Netzwerk erlauben“ |
| Capacitor Android | `stream` + Klartext-HTTP im `network_security_config` für private Adressen |

## Offen (bewusst)

- Keine Songtexte, keine Playlists, keine Empfehlungen – das bleibt bei der App.
- Kein `download` – Downloads gäbe es nur mit bestätigter CC-Lizenz, und die
  prüft die Quelle pro Titel. Bis das jemand sauber baut: nicht anbieten.
- Token wird bei jedem Start neu erzeugt. Dauerhaft merken ist erst nötig, wenn
  mehrere Geräte ihn speichern sollen.
