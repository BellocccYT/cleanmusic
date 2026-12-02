# CleanMusic Social – Server (Weg B, Phase S1)

Cloudflare Worker + ein Durable Object (`SocialHub`, SQLite) für Konten, Freunde,
„Hört gerade“ und Reaktionen. Plan: [`docs/PLAN-SOCIAL.md`](../../docs/PLAN-SOCIAL.md).
**Nicht Teil des Electron-Builds** – eigener Ordner, eigene `package.json`.

Live seit 25.11.2026: `https://cleanmusic-social.cleanmusic.workers.dev` (steht als `DEFAULT_SERVER`
in `lib/social-protocol.js`). Neu veröffentlichen: `npx wrangler deploy` in diesem Ordner, angemeldet
mit dem CleanMusic-Cloudflare-Konto – vorher mit `npx wrangler whoami` prüfen.

- `src/index.js` – Worker: leitet `/v1/*` an das Durable Object in der EU-Jurisdiktion,
  reicht nur das IP-Präfix (/24 bzw. /48) weiter.
- `src/hub.js` – Durable Object: Lebenszyklus, SQL-Helfer, Signatur-/Nonce-Prüfung
  im Ablauf, Rate-Limits, WebSocket-Weiterleitung, Alarm alle 10 Minuten.
- `src/config.js` – gemeinsame Konstanten, Basisschema und Rate-Tabelle.
- `src/security.js` – ECDSA-Prüfung, Nonces, Proof-of-Work, IP-Präfix-Hash.
- `src/accounts.js` – Konten, Namen, Freunde, Aktivität, Reaktionen, Melden, Blockieren,
  Kontolöschung.
- `src/codes.js` (2.8) – Freundescodes für eine Person oder für mehrere (Zähler, einzeln
  zurückziehen, „ohne Nachfrage“), Einlösen, Bremse für falsche Codes.
- `src/routes.js` – Endpunkt-Tabelle (welche Funktion welchen Pfad bedient).
- `src/admin.js` – Betreiber-Endpunkte (`ADMIN_TOKEN`).
- `src/cleanup.js` – Aufräumlauf (Nonces, Limits, Codes, Aktivität, Reaktionen,
  Meldungen, inaktive Konten).
- `src/requests.js` (2.1) – Freundschaftsanfragen; `src/presence.js` (2.1) – Online-Status (opt-in).
- `src/groups.js` (S2), `src/rooms.js` (S3) – Gruppen und gemeinsame Räume.
- `../../lib/social-names.js`, `../../lib/social-protocol.js` – gemeinsam mit der App
  (Namensfilter, Zufallsnamen, Kürzel, signierter Text, Freundescodes).

## Aufbau in einem Satz

Der Worker prüft nur Herkunft und Präfix und reicht weiter; das Durable Object
authentifiziert, begrenzt Raten, öffnet **eine** Transaktion und ruft darin die
Endpunkt-Tabelle auf. Jede Funktion bekommt das Hub-Objekt als erstes Argument
und nutzt dessen `all`/`one`/`run`-Helfer – so bleibt Storage an einer Stelle,
und die Feature-Module sind ohne Cloudflare-Abhängigkeit testbar.

## Endpunkte

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/v1/status` | öffentlich: an/aus, PoW-Schwierigkeit, Grenzen |
| POST | `/v1/account` | Konto anlegen (Proof-of-Work), Zufallsname |
| DELETE | `/v1/account` | alles sofort löschen (geht auch bei Not-Aus) |
| POST | `/v1/name` | eigener Name (Filter, 1×/Tag) oder `{ random: true }` |
| POST | `/v1/friend-code` | Code für eine Person (24 h, max. 10 offen – ein 11. verdrängt den ältesten); 2.1: `{ requests: true }` = Einlösen schickt eine Anfrage; 2.8: `{ uses: 2–30, days: 1\|7, auto }` = Code für mehrere (max. 3 offen, sonst 409 `zu-viele-codes`), `auto` = ohne Nachfrage; Antwort mit `id`, `max`, `uses`; `{ revoke: true }` zieht alle zurück, `{ revoke: true, id }` einen |
| POST | `/v1/friend/redeem` | Code einlösen (max. 200 Freunde); Frage-Code → Anfrage (2.1: 202 `pending` mit `requests: true`, sonst 409 `anfrage-gesendet`); Mehrfach-Codes zählen je Person einmal und öffnen keine abgelehnte Anfrage neu |
| POST | `/v1/friend/accept` · `/v1/friend/decline` | 2.1: Anfrage annehmen bzw. still ablehnen, `{ withdraw: true }` zieht die eigene zurück (7 Tage, max. 20 eigene offen, bis 100 warten bei dir) |
| POST | `/v1/presence` | 2.1: „Mir online zeigen“ `{ show }` (Standard aus, nur Minuten-Zeitstempel, 6 min) |
| POST | `/v1/friend/remove` | Freundschaft beenden |
| GET | `/v1/friends` | Freunde, Aktivität (10 min), `online`, Reaktionen (24 h), Blockierte, 2.1: `requests`/`sent`, 2.8: `codes` (eigene offene Codes mit Zähler) |
| POST | `/v1/activity` | eigener Song als Referenz oder `{ clear: true }` |
| POST | `/v1/react` | 🔥 ❤️ 😂 🎧 👀 auf den aktuellen Song eines Freundes |
| POST | `/v1/report` | Melden (`name`/`spam`/`other`); 3× Name → Zufallsname |
| POST | `/v1/block` | Blockieren (sofort, einseitig) bzw. `{ block: false }` |
| POST | `/v1/group` | S2: Gruppe erstellen (Name wie eigene Namen gefiltert, max. 10 je Konto) |
| POST | `/v1/group/code` | Gruppencode `G1-…` (24 h, für mehrere, jedes Mitglied darf einladen) |
| POST | `/v1/group/join` · `/v1/group/leave` · `/v1/group/kick` | Beitreten (max. 30), Verlassen, Entfernen (nur Leitung) |
| GET | `/v1/groups` | eigene Gruppen mit Mitgliedern, Wochenkarten der aktuellen Woche und Playlist |
| POST | `/v1/week` | eigene Wochenkarte (nur in Gruppen, nur diese/letzte Woche) |
| POST | `/v1/group/track` · `/v1/group/track/remove` | Gruppen-Playlist (max. 200, Entfernen durch Leitung oder Hinzufügende) |
| POST · GET | `/v1/room` | S3: Raum starten (Code `R1-…`, nur Hash gespeichert) bzw. eigener Raum (Mitglieder, Host, letzter Stand) |
| POST | `/v1/room/join` · `/v1/room/leave` · `/v1/room/kick` | Beitreten (max. 20, ein Raum je Konto), Verlassen (`close: true` = für alle beenden), Entfernen (nur Host) |
| GET | `/v1/room/live` | WebSocket (signierter Handshake, Hibernation): `state` (nur Host), `react`, `time`; `ping` → `pong` automatisch |

Jede Anfrage außer `/v1/status` ist signiert: ECDSA P-256 über
`CM-SOCIAL-1 · Methode · Pfad · Zeit (±5 min) · Nonce · SHA-256(Body)` in den Headern
`cm-key`, `cm-time`, `cm-nonce`, `cm-sig`. Nonces werden 10 Minuten gemerkt.

Rate-Limits je Schlüssel (neue Konten < 24 h enger, seit 2.8 deutlich lockerer): Codes
erzeugen 30/h (15/h), Code einlösen 60/h (30/h), davon falsche/abgelaufene Codes 20/h (10/h),
Anfragen beantworten 150/h (60/h), Freundesliste 60/min, Aktivität 1/15 s, Reaktionen 30/min
(10/min), Meldungen 10/Tag (3/Tag). Je Netz (gehashtes IP-Präfix, Salz wechselt täglich):
1200 Anfragen/10 min, 3 neue Konten pro Tag. Jede 429 lautet `{ error: 'zu-oft', what,
retryAt, message }` mit `Retry-After` – `what` ist der Name der Grenze (z. B. `code`,
`redeemMiss`, `ip`), `retryAt` das Fensterende in Serverzeit.

## Testen (ohne Cloudflare-Konto)

```powershell
cd server/social
npm install
npm test
```

`npm test` bündelt den Worker mit esbuild (wie `wrangler deploy`) und startet ihn mit
Durable Object in Miniflare. Zusätzlich laufen reine Tests ohne Miniflare für
`ipPrefix`, die Rate-Tabelle und das Basisschema (`test/ip.test.js`). `npm run check`
prüft alle Quelldateien mit `node --check`; `npm run deploy:dry` baut das Bundle
ohne zu veröffentlichen.

Lokal ausprobieren: `npm run dev` startet `wrangler dev --local` auf
`http://127.0.0.1:8787` – diese Adresse kannst du in CleanMusic unter
**Freunde → Social-Server** (Ansicht „Erweitert“) eintragen.

CI: `.github/workflows/server.yml` läuft bei Änderungen an `server/social/**`
oder `lib/social-*.js` mit Node 22: `npm ci`, `npm run check`, `npm test`.

## Vor jedem Deploy

```powershell
cd server/social
npm run check        # node --check für alle Quelldateien
npm test             # 17 Tests: Miniflare-Integration + reine Helfer
npm run deploy:dry   # Bundle bauen, nichts veröffentlichen
npx wrangler whoami  # richtiges Cloudflare-Konto?
npx wrangler deploy
```

Danach `GET https://…/v1/status` prüfen (`ok`, `enabled`, `pow`) und in der App
den Freunde-Tab öffnen. Bei einem Fehler: vorherigen Stand erneut deployen
(Cloudflare behält die letzte Version im Dashboard) oder Not-Aus setzen.

## Veröffentlichen (macht der Betreiber selbst)

1. Kostenloses Cloudflare-Konto anlegen: <https://dash.cloudflare.com/sign-up>.
2. Im Terminal anmelden (öffnet den Browser):

   ```powershell
   cd server/social
   npx wrangler login
   ```

3. Optional, für Not-Aus und Sperren ohne neues Deploy – ein langes Zufalls-Token:

   ```powershell
   npx wrangler secret put ADMIN_TOKEN
   ```

4. Veröffentlichen:

   ```powershell
   npx wrangler deploy
   ```

   Wrangler zeigt danach die Adresse, z. B. `https://cleanmusic-social.<dein-name>.workers.dev`.
5. Adresse in der App eintragen:
   - für dich: **Freunde → Social-Server** (Ansicht „Erweitert“), Rückfrage bestätigen;
   - für alle: `DEFAULT_SERVER` in `lib/social-protocol.js` setzen und ein Release bauen.
6. Vor dem Start: Datenschutzseite `site/privacy/social/` vervollständigen (Verantwortlicher,
   Impressum, Auftragsverarbeitung mit Cloudflare, Mindestalter) und den Entwurfs-Hinweis
   entfernen.

Limits des kostenlosen Tarifs (Anfragen pro Tag, Durable-Object-Speicher) vorher in der
Cloudflare-Doku prüfen.

## Betrieb

- **Not-Aus:** `SOCIAL_ENABLED = "false"` in `wrangler.toml` (+ `wrangler deploy`) oder ohne
  Deploy mit Token:
  `curl -X POST -H "Authorization: Bearer <TOKEN>" -d '{"enabled":false}' https://…/v1/admin/switch`.
  Status und „Konto löschen“ funktionieren weiter.
- **PoW-Schwierigkeit:** `POW_BITS` (8–28, Standard 20 ≈ 1–3 s) oder `{"pow": 22}` an
  `/v1/admin/switch`.
- **Sperren:** `POST /v1/admin/ban` mit `{"id":"<Konto-ID>"}` löscht das Konto und sperrt den
  Schlüssel; `{"id":"…","banned":false}` hebt die Sperre auf.
- **Meldungen ansehen:** `GET /v1/admin/reports`.
- Ohne `ADMIN_TOKEN` (mind. 32 Zeichen) gibt es die `/v1/admin/*`-Adressen nicht.
- `LOCAL_DEV` und `TEST_LIMITS` sind nur für lokale Läufe gedacht und dürfen nie in
  `wrangler.toml` stehen (ohne `LOCAL_DEV` liegen die Daten in der EU-Jurisdiktion).
