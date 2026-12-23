# Bauplan: Geräte koppeln & geräteübergreifender Abgleich

Stand: 01.12.2026 · Entscheidungen des Betreibers: **echter Abgleich** (inkl. Löschen), **Kopplung
per QR-Code statt Konto mit Name + Passwort** (erste Fassung mit Passwort ist verworfen).

## Konto mit Kontonummer und zweitem Faktor (2.19, 23.12.2026)

Aus „Geräte & Abgleich“ wird das **CleanMusic-Konto** (Einstellungen → Profil), wie bei Mullvad nur mit
einer Nummer:

- **Kontonummer:** 20 Ziffern (19 zufällig ≈ 63 Bit + Luhn-Prüfziffer), Blöcke zu vier. Sie ersetzt den
  Notfall-Code: `CMSync.recoveryKeys(nummer)` streckt sie mit PBKDF2-SHA-256 (600 000 Runden, Salz
  `cleanmusic-account-v1`), danach dieselben HKDF-Infos wie bisher (`cm-rec-auth`/`cm-rec-wrap`). Der Server
  merkt keinen Unterschied – **Anmelden mit Nummer läuft auf dem Live-Server ohne Deploy**. Alte
  25-stellige Notfall-Codes gehen weiter (vor 2.19 gab es in der App kein Feld, um sie einzugeben).
- **Zweiter Faktor (braucht den Deploy):** `lib/totp.js` (RFC 6238, SHA-1, 6 Ziffern, 30 s, ±1 Schritt) und
  `server/social/src/totp.js` (Tabelle `sync_totp`): `POST /v1/sync/totp/start` → Geheimnis,
  `/totp/confirm {otp}` → 8 Ersatz-Codes (nur Hashes gespeichert), `/totp/off {otp}`. Verlangt bei `recover`
  und `recovery` (neue Nummer); Koppeln per QR von einem angemeldeten Gerät braucht ihn nicht. Kein Code gilt
  zweimal, 5 Fehlversuche je 15 Minuten und 20 am Tag. Fehler: `zweifaktor`, `zweifaktor-falsch`,
  `zweifaktor-gesperrt` (429), `zweifaktor-an`, `zweifaktor-fehlt`. `sessions`/`recover`/`create` liefern
  `account: { created, totp, backupCodes }`; fehlt `totp`, zeigt die App „Kommt, sobald der Server
  aktualisiert ist“.
- **Mehr Datensätze:** `account:main` (Nummer für die eigenen Geräte), `month:<Gerät>:<JJJJ-MM>` (gepackt),
  `stats:<Gerät>` (nur noch Wochen), `achievements:main`, `extras:main`, `follow:<id>`, `podcast:<Feed>`,
  `credit:<id>`, `social:main` (Schlüssel des Freunde-Kontos, vom Hauptprozess mit dem Datenschlüssel
  versiegelt). Fortschritt wird verbunden (Maximum/Vereinigung), nie als gelöscht gemeldet.
  Ältere Versionen überspringen unbekannte Typen. Hörzeit anderer Geräte liegt in
  `cleanmusic.syncpeers.v1` und zählt in Rückblick, „Dein Jahr“ und Erfolgen mit (`accountMonths()`).

Der Rest dieses Plans beschreibt den Stand vor 2.19.

## Ziel

PC, Handy und Web-App werden einmal miteinander gekoppelt, danach sind Favoriten, Playlists, Ordner,
„Später hören“, Einstellungen, Geschmack und Hörzeit überall gleich. Löschen auf einem Gerät löscht auch
auf den anderen. Kein Name, kein Passwort, keine E-Mail.

**Ende-zu-Ende-verschlüsselt:** Der Server sieht keine Inhalte, nur verschlüsselte Datensätze mit Größe
und Zeitstempel. Folge: *Alle Geräte weg und kein Notfall-Code = Daten weg.* So steht es beim Einschalten
im Dialog.

Nicht Teil davon: lokale Dateien selbst (nur ihre Einträge), Plugin-Daten, eigene Songtext-Bilder,
Cutter-Projekte (später möglich), Social-Freunde (eigene Kennung, Verknüpfung später).

## Ablauf für Nutzer

1. **Einschalten** (Einstellungen → System → **Geräte & Abgleich**): „Abgleich einschalten“ legt eine
   anonyme Abgleich-Gruppe an. Einmal wird ein **Notfall-Code** gezeigt (25 Zeichen, „Kopieren“ /
   „Als Datei speichern“, darf übersprungen werden).
2. **Gerät hinzufügen** auf einem schon gekoppelten Gerät: zeigt einen **QR-Code** (10 Minuten gültig,
   einmal nutzbar) plus den Code als Text und „Link kopieren“.
3. **Neues Gerät:**
   - Handy: mit der normalen Kamera-App scannen → `https://bellocccyt.github.io/cleanmusic/k/#K1-…`
     → „In CleanMusic öffnen“ (`cleanmusic://sync?c=K1-…`) bzw. „In der Web-App verbinden“
     (`/cleanmusic/app/#sync=K1-…`). Kein eigener Scanner in der App nötig.
   - PC/anderes Gerät ohne Kamera: „Mit Code verbinden“ → Code abtippen (5×5 Zeichen, Tippfehler wie
     O/0 werden verziehen) oder den kopierten Link einfügen.
   - Das neue Gerät fragt einmal: „Mit deinem Abgleich verbinden? Deine Daten auf diesem Gerät werden
     zusammengeführt.“ – danach gleicht es ab.
4. **Geräte:** Liste mit Gerätenamen („Windows-PC“, „Pixel 8“, „Browser“) und „zuletzt aktiv“,
   einzeln trennbar, höchstens 10. Das Gerät mit dem QR-Code sieht das neue Gerät erscheinen
   („✓ Pixel 8 ist verbunden“) über die Geräteliste.
5. **Notfall:** Alle Geräte verloren → auf einem neuen Gerät „Mit Notfall-Code wiederherstellen“.
   Der Code lässt sich auf einem gekoppelten Gerät neu erzeugen (der alte verfällt).
6. **Abgleich löschen:** löscht sofort alles auf dem Server (Gruppe, Datensätze, Geräte). Die lokalen
   Daten bleiben auf jedem Gerät.

Später, falls nötig: umgekehrter QR (der PC zeigt einen Code, das gekoppelte Handy scannt und bestätigt –
wie „Mit Handy anmelden“). Für den Anfang reicht Code abtippen/Link schicken für den Fall „Handy zuerst“.

## Schlüssel (alles auf dem Gerät, WebCrypto)

```
dataKey  = 32 B zufällig beim Einschalten   → verschlüsselt alle Datensätze (AES-256-GCM)
Kopplung: code = 25 Zeichen (125 Bit), nur im QR/Link, nie beim Server
  linkAuth = HKDF(code, "cm-link-auth")     → Server speichert SHA-256(linkAuth)
  linkWrap = HKDF(code, "cm-link-wrap")     → verpackt dataKey für genau diese Kopplung
Notfall: code = 25 Zeichen
  recoveryAuth = HKDF(code, "cm-rec-auth")  → Server speichert SHA-256(recoveryAuth)
  recWrap      = HKDF(code, "cm-rec-wrap")  → verpackt dataKey
```

- Der Server findet eine Kopplung bzw. Gruppe über den Hash – ohne Namen, ohne Gruppen-Nummer im Code.
  125 Bit lassen sich nicht erraten; die Rate-Limits sind nur gegen Lärm.
- Auf dem Gerät gespeichert: Sitzungstoken und `dataKey` – Desktop über `safeStorage` im Hauptprozess,
  Android in den App-Einstellungen (App-privat), Web als nicht exportierbarer `CryptoKey` in IndexedDB.
  Codes werden nie gespeichert.

## Server

Im bestehenden Worker `server/social/` (EU-Jurisdiktion, gleiche Rate-Limits/IP-Präfix-Logik):

- Im `SocialHub`: `sync_accounts` (id, rec_wrapped, rec_hash eindeutig, created, seen),
  `sync_sessions` (Token-Hash, Gruppe, Gerätename, created, seen; 180 Tage ohne Nutzung = weg) und
  `sync_links` (Hash von linkAuth, Gruppe, verpackter dataKey, Ablauf; 10 Minuten, einmalig,
  höchstens 3 offene je Gruppe).
- Datensätze in einer **eigenen Durable Object je Gruppe** (`SyncVault`, `idFromName('v:'+id)`),
  damit eine große Gruppe den Hub nicht bremst.
- Grenzen: 256 KB je Datensatz, 8 MB und 5000 Datensätze je Gruppe, Push höchstens 200 Datensätze,
  Einschalten 3/Tag je IP-Präfix (plus Proof-of-Work wie Social), Kopplung einlösen 20/15 min,
  Notfall-Code 10/15 min je IP-Präfix.
- `wrangler.toml`: Migration `v2` mit `new_sqlite_classes = ["SyncVault"]`. Deploy nur mit dem
  CleanMusic-Cloudflare-Konto (wie bisher).

## Datenmodell für den Abgleich

Jeder Datensatz: `{ type, id, updatedAt, device, deleted, data }` – verschlüsselt als Ganzes; der
Server sieht nur `k = HMAC(dataKey, type + ":" + id)`, `updatedAt`, `deleted` und die Größe.

| Typ | id | Inhalt | Regel |
|---|---|---|---|
| `fav` | Eintrags-ID | Titel-Eintrag (`storable`) | neuester gewinnt |
| `playlist` | Playlist-ID | Name, Ordner, Smart-Regeln, Einträge | neuester gewinnt (ganze Liste) |
| `folder` | Ordner-ID | Name, Reihenfolge | neuester gewinnt |
| `later` | Eintrags-ID | Eintrag | neuester gewinnt |
| `settings` | `main` | `BACKUP_SETTINGS` | neuester gewinnt |
| `taste` | `main` | Feedback (Mehr/Weniger) | neuester gewinnt je Schlüssel |
| `stats` | Geräte-ID | Hörzeit **dieses** Geräts | jedes Gerät schreibt nur seinen eigenen; Anzeige = Summe |
| `history` | Geräte-ID | letzte 200 Plays dieses Geräts | Anzeige = zusammengeführt |

- **Änderungen erkennen ohne jede Stelle in `app.js` anzufassen:** Nach jedem Speichern
  (`persistCollection`, `persistLater`, Einstellungen …) vergleicht `renderer/core/sync.js` den neuen
  Stand mit dem zuletzt abgeglichenen (Hash je Datensatz) und merkt geänderte/gelöschte Schlüssel vor.
- **Gleichzeitiges Bearbeiten:** neuester `updatedAt` gewinnt (Gerätezeit, bei Gleichstand die
  Geräte-ID); bei Playlists also die ganze Liste. Für eine Musik-App reicht das; Gelöschtes bleibt
  90 Tage als Grabstein, damit ein länger ausgeschaltetes Gerät es nicht zurückbringt.
- **Koppeln eines Geräts mit Daten:** alles Lokale wird zusätzlich hochgeladen (nichts geht
  verloren), Einstellungen kommen aus der Gruppe.

## Wann wird abgeglichen

Beim Start, 5 s nach einer Änderung (gebündelt), beim Verstecken/Schließen, sonst alle 2 min solange
das Fenster sichtbar ist. Ohne Netz: Änderungen bleiben vorgemerkt. Anzeige: kleiner Status in den
Einstellungen („Abgeglichen vor 1 Min.“), kein Dauer-Symbol.

## Plattformen

- **Gemeinsam:** `renderer/core/sync.js` (rein, testbar: Schlüssel ableiten, ver-/entschlüsseln,
  Datensätze bauen, Unterschiede, Zusammenführen) und der Ablauf in `renderer/app.js`
  (Abschnitt „Geräte & Abgleich“, Einstellungen → System). QR-Code auf dem Desktop über das schon
  vorhandene Paket `qrcode` im Hauptprozess (wie bei der Handy-Fernbedienung).
- **Desktop:** Renderer darf nur `connect-src 'self'` → HTTP über `main.js` (`sync-request`,
  feste Endpunktliste, nur die Social-Adresse, `redirect: 'error'`), Token/dataKey per `safeStorage`;
  Deep Link `cleanmusic://sync?c=K1-…` (`parseDeepLink`: nur dieses Format, Rückfrage vor dem Koppeln).
- **Android:** `mobile/src/native.js` mit `CapacitorHttp`, Host in die Allowlist; die APK bekommt einen
  Intent-Filter für `cleanmusic://sync`, damit der Link aus der Kamera-App direkt in die App führt.
- **Web-App:** `web/bridge.js` mit `fetch`; der Worker erlaubt CORS nur für
  `https://bellocccyt.github.io` und `http://localhost:4780`. Link-Seite `site/k/` liest den Code nur aus
  dem `#`-Fragment (geht nie an einen Server).

## Datenschutz/Recht

- Datenschutzseite `site/privacy/social/` um „Geräte & Abgleich“ ergänzen: gespeichert werden
  Prüfwerte (Hashes) der Codes, verschlüsselte Datensätze mit Zeitstempel/Größe, Gerätenamen der
  gekoppelten Geräte, IP-Präfix-Hash für Rate-Limits (24 h). Keine E-Mail, kein Name, keine Inhalte im
  Klartext. Mindestalter wie Social (16).
- Verantwortlicher wie bei Social (vom Betreiber vorgegeben, nichts ergänzen).
- Alles freiwillig: ohne Abgleich bleibt CleanMusic wie bisher rein lokal.

## Formate, die App und Server teilen (verbindlich für Phase 2)

- Gemeinsames Modul `lib/sync-protocol.js` (`window.CMSyncProtocol` im Browser): Endpunkte,
  `LIMITS`, `cleanRecord`, `isNewer`, Codes (`codeFrom`/`parseCode`/`formatCode`, `linkFromText`,
  `linkUrl`, `deepLink`), `corsOrigin`.
- Alle Schlüssel/Token/Hashes: **base64url ohne Padding**; 32-Byte-Werte sind genau 43 Zeichen.
- Codes: 25 Zeichen Crockford-Base32 aus 16 Zufallsbytes (125 Bit), kanonisch ohne Bindestriche in
  Großbuchstaben; angezeigt als `XXXXX-XXXXX-XXXXX-XXXXX-XXXXX`. Kopplungs-Links tragen das Präfix
  `K1-` (`K1-<code>`), damit sie sich in Text und Links erkennen lassen.
- `linkAuth = HKDF-SHA-256(UTF-8(code), salt leer, info "cm-link-auth", 32)`,
  `linkWrap = HKDF(…, "cm-link-wrap", 32)`; `recoveryAuth`/`recWrap` genauso mit `"cm-rec-auth"`/
  `"cm-rec-wrap"`.
- Verpacken/Verschlüsseln: AES-256-GCM, Ausgabe `IV (12) ‖ Chiffrat ‖ Tag (16)` als base64url.
- Datensatz-Schlüssel: `k = HMAC-SHA-256(dataKey, type + ":" + id)`; Inhalt `blob` =
  AES-GCM(dataKey, JSON `{ type, id, data }`), bei Löschen `data: null` und `del: true`.
- Geräte-ID (`dev`): 4–24 Zeichen `[A-Za-z0-9_-]`, einmal je Installation zufällig.
- Einschalten: Proof-of-Work wie Social über `powInput("sync:" + recoveryAuth, Tag, Zähler)`.

## API (Stand Phase 1)

Öffentlich (`POST`, JSON): `create {recoveryAuth, recoveryWrapped, device, pow}` → 201 `{token, session,
account}` · `link/redeem {linkAuth, device}` → `{token, session, account, wrapped}` (Kopplung ist danach
verbraucht) · `recover {recoveryAuth, device}` → `{token, session, account, recoveryWrapped}`.

Mit `Authorization: Bearer <token>`: `link {linkAuth, wrapped}` → 201 `{expires}` · `link/cancel`
(alle offenen Kopplungen der Gruppe weg) · `recovery {recoveryAuth, recoveryWrapped}` (neuer
Notfall-Code, der alte verfällt) · `logout` · `GET sessions` → `{account, sessions[{id, device,
created, seen, current}]}` · `session/revoke {id}` · `delete {confirm: "loeschen"}` ·
`GET pull?since=&limit=` → `{records[{k, seq, at, dev, del, blob}], seq, more, reset, count, bytes,
limits}` · `push {records[{k, at, dev, del, blob}]}` → `{accepted[{k, seq}], rejected[{k, reason,
seq?}], seq, count, bytes}`. Gründe für Ablehnung: `aelter` (Server hat Neueres → erst pullen), `voll`,
`zu-gross`, `zukunft`, `schluessel`, `zeit`, `geraet`, `form`, `inhalt`.

Fehlercodes: 401 `sitzung`/`code`, 409 `code-vergeben`, 410 `abgelaufen`, 429 `zu-oft`, 503 `aus`
(Not-Aus `POST /v1/admin/switch {sync: false}`, `GET /v1/status` meldet `sync`).

## Phasen

1. ✅ **Server** (01.12.2026, noch nicht deployt; am selben Tag von Name + Passwort auf Kopplung
   umgebaut): `server/social/src/sync.js` (Gruppen, Kopplungen, Notfall-Code, Sitzungen, Aufräumen) +
   `src/vault.js` (`SyncVault`, Push/Pull, Grabsteine, Grenzen), CORS im Worker (`src/index.js`),
   `wrangler.toml` Binding `VAULT` + Migration `v2`. Tests: `server/social/test/sync.test.js`
   (Miniflare), `test/sync-protocol.test.js` (in `test:unit`).
2. ✅ **Kern** (06.12.2026): `renderer/core/sync.js` (`window.CMSync`) + `test/sync.test.js` (12 Prüfungen,
   in `test:unit`): HKDF-Schlüssel (`linkAuth`/`linkWrap`, `recoveryAuth`/`recWrap`), SHA-256 der Prüfwerte,
   AES-256-GCM ver-/entschlüsseln (IV 12 ‖ Chiffrat ‖ Tag 16, base64url), Datenschlüssel mit Kopplungs- oder
   Notfall-Code verpacken/auspacken, Datensatz-Schlüssel per HMAC, Datensätze bauen/öffnen (inkl. Grabstein
   und 256-KB-Grenze), Diff über Hashes je Datensatz, Zusammenführen (neuester gewinnt, Geräte-ID als
   Gleichstand, `apply`/`upload`), Grabsteine mit 90 Tagen, Hörzeit-Summe über Geräte (Monate/Wochen, Deckel
   600 Titel). Die Formatregeln sind gegen `lib/sync-protocol.js` abgesichert (Paritätstest für `isNewer`,
   `LIMITS.recordChars` und `cleanRecord`). Keine UI, kein Netzwerk, kein Deploy.
3. ✅ **Desktop** (06.12.2026): `sync-main.js` (Sitzungstoken + Datenschlüssel per `safeStorage`, nur die
   Endpunktliste aus `lib/sync-protocol.js`, PoW für „Einschalten“, QR über `qrcode`, Smoke-Basis für einen
   lokalen Fake), IPC `sync-status/secrets/request/adopt/disable/touch/forget/qr`, Deep Link
   `cleanmusic://sync?c=K1-…`, Panel „Geräte & Abgleich“ (Einschalten mit Notfall-Code, Gerät hinzufügen per
   QR + Code, Code eingeben, Geräteliste mit Entfernen, Notfall-Code erneuern, Abgleich jetzt, ausschalten,
   abmelden, alles löschen, weicher Hinweis bei Servern ohne Sync), Ablauf in `renderer/app.js` (Sammeln,
   Diff über Hashes, Pull/Merge/Push, Grabsteine, 5-s-Bündelung, 2-Minuten-Takt, beim Verstecken) und
   `SMOKE_SYNC` gegen einen lokalen Fake-Worker (zwei Geräte koppeln, Favorit/Playlist/Einstellung/Löschen,
   falscher Code, Gerät entfernen).
4. ✅ **Android + Web** (06.12.2026): `renderer/core/sync.js` kennt jetzt die Endpunktliste und das
   Proof-of-Work (`solvePow` mit eigenem, schnelllem SHA-256, gibt alle 40.000 Versuche ab – der Desktop
   behält seine Node-Fassung), `renderer/core/sync-client.js` (`window.CMSyncClient`, vor app.js) hält
   Token + Datenschlüssel hinter einem Speicher-Adapter und spricht nur die feste `/v1/sync/*`-Liste an.
   Android: `mobile/src/native.js` mit `CapacitorHttp` (Host-Allowlist nur der CleanMusic-Worker),
   `SecureStore`-Plugin (AES-256-GCM, Schlüssel im Android-Keystore, `MainActivity` registriert es),
   Intent-Filter `cleanmusic://` + `onNewIntent` → `window.CMCleanDeepLink` (dieselben Formatregeln wie
   `main.js`), `bridge.onDeepLink`; Web: `web/bridge.js` mit `fetch` (`redirect: 'error'`), Token im
   Browser-Speicher (`cleanmusic.sync.device.v1`, bewusst **nicht** in persist.js/Backups). Link-Seite
   `site/k/` (Code nur aus dem `#`-Fragment, Kopieren, Deep Link). Kein QR auf Handy/Web (kein
   QR-Generator dort) – Link + Code. `smoke:mobile` prüft den ganzen Weg gegen einen Fake-Worker im
   Renderer (PoW 8 Bit, zwei Geräte, Favorit/Playlist/Einstellung/Löschen, falscher Code, Entfernen,
   Panel) – 58 Prüfungen. Test `test/sync.test.js` 14 Prüfungen (Endpunkt-/Server-/PoW-Parität,
   SHA-256 gegen `node:crypto`).
5. **Live:** Worker deployen (Cloudflare-Anmeldung durch den Betreiber), Datenschutzseite, Release.
