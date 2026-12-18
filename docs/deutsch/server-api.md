# Flow Server API

Alles, was ein Flow Server beantwortet, und wie du es aufrufst. Dies ist eine
Referenz für Entwickler: Die Flow-Apps nutzen genau diese Routen, und ein
Skript, ein Testtool oder ein anderer Client kann sie genauso nutzen. Der Code
liegt in `apps/linux-server/src/http.js` (Routen), `sessions.js`, `downloads.js`,
`live.js` und `packages/core/src/commands.js`.

Ein Client sollte sich nicht nach der Versionsnummer des Servers richten. Er
prüft `features` in [`GET /api/hello`](#get-apihello), um zu sehen, was der
Server kann.

Inhalt: [Grundlagen](#grundlagen) · [Anmelden](#anmelden) ·
[Server-Infos](#server-infos) · [Koppeln](#koppeln-qr-codes) · [Bibliothek](#bibliothek) ·
[Befehle](#befehle) · [Songs](#songs) · [Profile](#profile) ·
[Administration](#administration) · [Internetradio](#internetradio) ·
[Live-Kanal](#live-kanal) · [Aktive Sessions](#aktive-sessions) ·
[Alexa](#alexa) · [Gäste von anderen Servern](#gäste-von-anderen-servern) ·
[Downloads durch den Server](#downloads-durch-den-server) ·
[Den Server finden (UDP)](#den-server-finden-udp)

## Grundlagen

- **Adresse:** `http://<server>:7878` im Heimnetz oder über Tailscale (7878
  ist der Standardport, `--port` ändert ihn). Auf Stufe 3 oder 4 zusätzlich
  die vorgeschaltete https-Adresse, die einen Pfad haben kann
  (`https://example.com/flow`); die Routen unten kommen dahinter.
- **Format:** Anfragen und Antworten sind JSON (`Content-Type: application/json`),
  außer Songdateien, Cover und dem Live-Kanal. Ein JSON-Body darf höchstens
  8 MB groß sein. Ein `/` am Ende eines Pfads wird ignoriert.
- **HEAD** funktioniert überall, wo GET funktioniert.
- **CORS:** Jede Antwort erlaubt jeden Origin, die Methoden GET, HEAD, POST,
  PUT, DELETE, OPTIONS und die Header `Authorization`, `Content-Type`, `Range`.
  Eine OPTIONS-Anfrage bekommt 204.
- **Fehler:** ein Statuscode und `{ "error": "<message fit to show the user>" }`,
  manchmal mit weiteren Feldern (`retryIn` bei einem abgelehnten
  Session-Beitritt). Übliche Codes: 400 ungültige Anfrage, 401 Passwort nötig
  oder Session beendet, 403 nicht erlaubt (oder der Server lehnt diese Art von
  Verbindung grundsätzlich ab, siehe [Anmelden](#anmelden)), 404 nicht
  gefunden, 409 Konflikt mit dem aktuellen Zustand, 413 zu groß, 415 falscher
  Dateityp, 429 zu viele Versuche, 501 Feature ausgeschaltet, 503 zu viele
  Apps verbunden.
- **IDs:** Song-, Playlist- und Profil-IDs bestehen aus 1-64 Zeichen aus
  `A-Z a-z 0-9 _ -`. Die Installations-ID einer App (`client`) hat 8-64
  derselben Zeichen; jede Flow-Installation erzeugt sich eine und behält sie.
- **`rev`:** die Revision der Bibliothek, eine Zahl, die bei jeder Änderung
  steigt. Viele Antworten enthalten sie, damit eine App weiß, ob sie die
  Bibliothek neu abrufen muss.

### Beispiel

```sh
S=http://192.168.1.50:7878
curl $S/api/hello
TOKEN=$(curl -s -X POST $S/api/login -H 'Content-Type: application/json' \
  -d '{"password":"secret","device":"My script","client":"my-script-0001"}' | jq -r .token)
curl -H "Authorization: Bearer $TOKEN" $S/api/library | jq '.library.songs | length'
```

## Anmelden

**Ohne Server-Passwort** ist jede Route offen; du brauchst keinen Token (er
dient dann nur dazu, anzugeben, für welches Profil eine Anfrage ist).

**Mit Passwort** braucht jede Route außer `/api/hello`, `/api/check` und
`/api/login` einen Token:

- den Header `Authorization: Bearer <token>`, oder
- `?t=<token>` in der Adresse (für Audio und Cover in einem `<audio>`- oder
  `<img>`-Element, das keine Header senden kann).

### POST /api/login

```json
{ "password": "secret", "device": "Living room PC", "client": "a1b2c3d4e5f6" }
```

→ `{ "token": "..." }`

- `device`: ein Name für das Gerät, den `flow-server devices` anzeigt
  (höchstens 80 Zeichen; fehlt er, die Adresse des Aufrufers).
- `client`: die Installations-ID der App, optional. Damit ersetzt eine erneute
  Anmeldung nur den alten Token dieser App, sodass sich zwei PCs mit demselben
  Namen nicht gegenseitig abmelden.
- 401 `Wrong password.` / `This server needs its password.`
- 429 nach falschen Versuchen: Jeder falsche Versuch von derselben Adresse
  wartet doppelt so lange wie der vorige (1 s, 2 s, 4 s ... bis zu 5 Minuten);
  nach 30 falschen Versuchen innerhalb von 10 Minuten, egal von wo, warten
  alle.

`flow-server set-password` meldet jedes Gerät ab: Ihre Tokens funktionieren
sofort nicht mehr.

### Stufe 3 und 4 (aus dem Internet erreichbar)

- Ein Token ist eine **Session**: Sie endet nach 30 Minuten ohne Anfrage, nach
  insgesamt 24 Stunden oder wenn der Server neu startet. Danach bekommt jede
  Anfrage 401, bis der Client das Passwort erneut an `/api/login` sendet.
  `/api/hello` meldet `"session": true`; ein Client sollte sich deshalb bei
  jedem Start mit dem Passwort anmelden, statt einen gespeicherten Token
  wiederzuverwenden.
- Das **Heimnetz braucht dort kein Passwort** (eine private Adresse, direkt
  verbunden oder über einen Proxy, der `X-Forwarded-For` weitergibt).
  `/api/hello` meldet dann `"password": false`.
- Ohne starkes Passwort kommt niemand von außen über `/api/hello` hinaus
  (403).

### Anfragen, die abgewiesen werden (403)

Auf jeder Stufe: einfaches http direkt von einer öffentlichen Adresse und
einfaches http über einen Proxy von außen. Auf Stufe 1 und 2: alles, was ein
Proxy von außen weitergibt.

## Server-Infos

### GET /api/hello

Für jeden offen (es gelten nur die Ablehnungen oben).

```json
{
  "app": "flow-server",
  "protocol": 2,
  "features": ["profiles", "admin", "pin", "statistics", "radioStats", "smartPlaylists", "pair", "playlistGroups", "followedInGroups", "sharedGroups", "multiGroups", "radioFavs", "radioRelay", "collabPlaylists", "download", "search", "downloadCheck", "downloadQueue", "downloadReview", "downloadsLive", "sessions", "sessionRules", "trim", "lyrics", "ownLyrics", "lyricsSync", "guests", "alexa"],
  "version": "<the server's version>",
  "id": "<server id>",
  "name": "Flow Server",
  "password": true,
  "tailscale": { "ip": "100.64.0.5", "dns": "pi.tailnet.ts.net", "port": 7878 },
  "publicUrl": "https://music.example.com",
  "session": true
}
```

- `features`: was dieser Server kann (Tabelle unten). Ein Client prüft ein
  Feature, bevor er die zugehörigen Routen oder Felder nutzt.
- `password`: ob sich dieser Aufrufer anmelden muss.
- `tailscale`: nur ab Stufe 2 und nur für Aufrufer in einem privaten Netz, die
  nicht über einen Proxy kamen.
- `publicUrl`: nur auf Stufe 3 und 4.
- `session`: nur auf Stufe 3 und 4, außerhalb des Heimnetzes.

**Features**

Immer vorhanden:

| Feature | Bedeutung |
|---|---|
| `profiles` | [Profile](#profile) |
| `admin` | die Routen der [Administration](#administration) |
| `pin` | ein Profil ändert seine eigene PIN: `POST /api/profiles/pin` |
| `statistics` | die Gesamtwerte der Statistik: `GET /api/statistics` |
| `radioStats` | Internetradio-Hören zählt in der Statistik mit: der Befehl `recordRadioListen`, `statistics.radio` |
| `smartPlaylists` | die `rules` einer Playlist bleiben erhalten (siehe [Befehle](#befehle)) |
| `pair` | Kopplungscodes für QR-Codes, siehe [Koppeln](#koppeln-qr-codes) |
| `playlistGroups` | Playlist-Gruppen: ihre Befehle, `groups` in der Bibliothek |
| `followedInGroups` | auch gefolgte Playlists in Gruppen: `followed` einer Gruppe |
| `sharedGroups` | geteilte und gefolgte Gruppen: `shared` einer Gruppe; `sharedGroups`, `groupFollows` und `groupSkips` in der Bibliothek |
| `multiGroups` | eine Playlist in mehreren Gruppen: ihre `groups`, `addPlaylistToGroup`, `removePlaylistFromGroup` |
| `radioFavs` | die Lieblingsradios jedes Profils: `radioFavs` in der Bibliothek, `setRadioFavourite`, `renameRadio` |
| `radioRelay` | Internetradio, über den Server abgespielt, siehe [Internetradio](#internetradio) |
| `collabPlaylists` | gemeinsame Playlists, siehe [Befehle](#befehle) |

Nur wenn der Server es kann:

| Feature | Wann | Bedeutung |
|---|---|---|
| `download`, `search`, `downloadCheck`, `downloadQueue`, `downloadReview` | yt-dlp und ffmpeg sind vorhanden, und Downloads sind nicht ausgeschaltet | [Downloads durch den Server](#downloads-durch-den-server): Stapel, Suche nach dem Namen eines Songs, „Aktualisieren“ einer Playlist, die Warteschlange, die Auswahl der Songs |
| `downloadsLive` | mit `download` | das Ereignis `downloads` des Live-Kanals, siehe [Live-Kanal](#live-kanal) |
| `sessions`, `sessionRules` | immer bei einem laufenden Server | [Aktive Sessions](#aktive-sessions) und die Regeln eines Hosts („nur einreihen“, Stimmen fürs Überspringen) |
| `trim` | ffmpeg ist vorhanden | `POST /api/songs/<id>/trim` |
| `lyrics`, `ownLyrics`, `lyricsSync` | immer bei einem laufenden Server | `GET` und `PUT /api/songs/<id>/lyrics`, `GET` und `POST /api/lyrics` |
| `guests` | ein Admin lässt Gäste von anderen Servern herein | [Gäste von anderen Servern](#gäste-von-anderen-servern) |
| `alexa` | immer bei einem laufenden Server | [Alexa](#alexa) |

### GET /api/check

Für jeden offen. Wie der Server diese Anfrage einordnet, für `flow-server
doctor`:

```json
{ "proxied": true, "trusted": true, "ip": "203.0.113.7", "proto": "https", "level": 3, "locked": null }
```

`locked`: warum niemand von außen hereingelassen wird (kein starkes Passwort),
sonst null.

### GET /api/time

→ `{ "time": 1760270000000 }`: die Uhr des Servers in ms, um synchron mit
anderen Geräten abzuspielen.

## Koppeln (QR-Codes)

Mit `pair` in den Features. Eine App teilt den Server als QR-Code: einen
`flow://connect`-Link mit `id`, `name`, `home`- und `remote`-Adresse des
Servers und, falls der Server ein Passwort hat, statt des Passworts einem
einmaligen `code`:

| Route | Body | Antwort |
|---|---|---|
| `POST /api/pair` | `{ password }` | `{ code, expiresIn }`: Das Passwort wird unter dem Code 10 Minuten lang im Speicher gehalten (`code: ""` ohne Server-Passwort); 403 bei falschem Passwort |
| `POST /api/pair/redeem` | `{ code }` | für jeden offen: `{ password }`, nur einmal; 404 bei einem schon benutzten oder zu alten Code. Bei falschen Codes gilt dieselbe Wartezeit wie bei falschen Passwörtern |

## Bibliothek

In Protokoll 2 wird die Bibliothek als Änderungen übertragen: Der Server führt
eine Revision (`rev`), die bei jeder Änderung weiterzählt, die eine App
anzeigt (die Namen eines Songs, eine Playlist, ein Folgen, der Name eines
Profils), aber nie beim Hören. Eine App hält eine Kopie, fragt nach den
Änderungen seit ihrer `rev` und bekommt den Rest über ihren
[Live-Kanal](#live-kanal) zugeschickt. Die Statistikwerte der Songs kommen
getrennt (`GET /api/stats`), die Gesamtwerte der Statistik und die Playlists,
die andere teilen, nur dann, wenn eine App sie anzeigt. Gelöschte Songs oder
Playlists merkt sich der Server 30 Tage lang; eine App, deren Stand älter ist,
bekommt wieder alles.

### GET /api/library

Query: `since=<rev>` und `as=<profile id>` (beide optional).

- 204 ohne Body, wenn sich seit `since` für das Profil, an dem dieser Token
  angemeldet ist, nichts geändert hat und `as` dieses Profil ist (leer für
  keines).
- Ohne `since`, mit einem zu alten (oder unbekannten) oder mit einem anderen
  `as` (die App hat das Profil gewechselt): alles, als eine Bibliothek.

```json
{
  "rev": 412,
  "full": true,
  "library": { "songs": [...], "playlists": [...], "groups": [...], "follows": [...], "groupFollows": [...], "groupSkips": {...}, "sharedPlaylists": [...], "sharedGroups": [...], "radioFavs": [...], "profileNames": {...}, "ignoredFiles": [] },
  "profile": { "id": "9f3a1c0b7e2d", "name": "Sam", "pin": false, "createdAt": 1760270000000, "admin": false, "master": false },
  "rules": { "createProfiles": true, "songDelete": "anyone" }
}
```

- Sonst das, was sich seit `since` geändert hat:

```json
{
  "rev": 415, "full": false, "from": 412,
  "songs": [...], "deletedSongs": ["s9"],
  "playlists": [...], "deletedPlaylists": ["p3"],
  "follows": [...], "groupFollows": [...], "groupSkips": {...}, "groups": [...], "sharedPlaylists": [...], "sharedGroups": [...], "unshared": ["p7"],
  "profileNames": {...},
  "profile": {...}, "rules": {...}
}
```

`songs` und `playlists` enthalten jeden geänderten (oder neuen) Eintrag
vollständig; `follows`, `groupFollows`, `groupSkips`, `groups`, `sharedGroups`,
`radioFavs` und `profileNames` kommen nur, wenn sie sich geändert haben
(`groups` und `radioFavs` vollständig, alle dieses Profils; `sharedGroups`
vollständig, alle, die die anderen mit ihm teilen). `profile` ist ohne Profil
null. `rules`: die Regeln der Admins, soweit sie diesen Aufrufer betreffen: ob
er Profile anlegen darf, und `songDelete` `"owner"`, wenn nur die Person, die
einen Song hinzugefügt hat (und die Admins), ihn für alle löschen darf.
Antworten über 1 KB kommen gzip-komprimiert, wenn der Aufrufer
`Accept-Encoding: gzip` sendet.

| Feld | |
|---|---|
| `songs` | `[{ id, file, title, artist, mix, album, genre, subGenre, infoLooked, duration, format, sourceUrl, sourceKey, sourcePlaylistUrl, addedAt, addedBy, loudness, cover, cut, lyrics? }]`. `file` ist relativ zum Musikordner. Keine Statistikwerte oder Sterne: Die hat jedes Profil für sich (`GET /api/stats`, Favoriten) |
| `playlists` | `[{ id, name, createdAt, entries: [{ songId, addedAt }], source, shared, rules, favourites?, groups? }]`, die eigenen dieses Profils, darunter seine Favoriten. `groups`: die IDs der Playlist-Gruppen, in denen sie ist, auch mehrere gleichzeitig; fehlt, solange sie in keiner ist |
| `groups` | die Playlist-Gruppen dieses Profils, Ordner für Playlists: `[{ id, name, createdAt, followed? }]`. Eine Gruppe darf leer sein. `followed`: die IDs der Playlists, denen dieses Profil folgt und die es in die Gruppe gelegt hat (die Playlist eines anderen Profils hat keine `groups` des Profils, das ihr folgt); auch in mehreren Gruppen, verschwindet, wenn das Profil ihr nicht mehr folgt oder ihr Besitzer sie nicht mehr teilt. `shared`: `true`, solange die anderen Profile die Gruppe sehen |
| `sharedPlaylists` | die Playlists anderer, denen dieses Profil folgt, mit ihren Songs: `{ id, name, createdAt, entries, ownerId, ownerName, favourites? }`; auch die in den Gruppen, denen es folgt, außer denen, denen es dort nicht mehr folgt (alle anderen: `GET /api/shared`) |
| `follows` | IDs der geteilten Playlists, denen dieses Profil folgt |
| `radioFavs` | die Lieblingsradios dieses Profils, die neuesten zuerst: `[{ id, name, url, favicon, homepage, country, countryCode, tags, codec, bitrate, own, listedName? }]` (`id`: die Sender-ID von radio-browser.info oder `url:<address>` für einen über seine Adresse hinzugefügten Sender, `own: true`); `listedName`, solange er einen eigenen Namen hat (der Name, mit dem er kam) |
| `sharedGroups` | die Gruppen, die die anderen Profile mit diesem teilen: `[{ id, name, createdAt, ownerId, ownerName, playlists }]`; `playlists`: die IDs der geteilten Playlists darin (die des Besitzers und die, denen der Besitzer folgt und die noch geteilt sind) |
| `groupFollows` | IDs der geteilten Gruppen, denen dieses Profil folgt (ein Folgen wartet, solange die Gruppe nicht geteilt ist, und verschwindet, wenn sie gelöscht wird) |
| `groupSkips` | `{ [groupId]: [playlistId] }`, die Playlists, denen dieses Profil in einer Gruppe, der es folgt, nicht mehr folgt: nur für diese Gruppe |
| `profileNames` | `{ [profileId]: name }`, für `addedBy` der Songs (`"default"`: Standard / Gemeinsam) |

- `cover`: die Version des Covers (siehe [Cover](#get-apisongsidcover)), `"-"`,
  wenn keins gefunden wurde, null, wenn noch nicht danach gesucht wurde.
- `lyrics`: der Stempel der Lyrics, die der Server für den Song speichert
  (gefunden oder nicht); fehlt, solange er keine speichert. Er ändert sich,
  wenn sie sich ändern. Eine App hält also eine Kopie und fragt die Lyrics
  eines Songs nur ab, wenn sein Stempel nicht zu ihrer Kopie passt.
- „Alle Songs“ wird nicht gespeichert: Es sind einfach alle Songs. Favoriten
  sind eine eigene Playlist jedes Besitzers (`favourites: true`, ID
  `fav-<profile id>`, `fav-default` für Standard / Gemeinsam): geteilt, gefolgt
  und heruntergeladen wie jede andere, aber nie umbenannt, gelöscht, mit Regeln
  versehen oder einem anderen Besitzer übertragen. Einen Song markierst du mit
  einem Stern über `setFavourite` oder indem du ihn zu dieser Liste hinzufügst;
  andere sehen sie als „Sams Favoriten“.

### GET /api/stats

Query: `since=<stats rev>` (optional). Die Statistikwerte der Songs des
angemeldeten Profils, mit einer eigenen Revision, die bei jedem gezählten
Hören weiterzählt:

```json
{ "rev": 88, "full": false, "from": 86, "songs": { "s1": { "plays": 4, "stops": 0, "skips": 1, "sessions": 5, "listened": 1210, "lastPlayedAt": 1760270000000 } }, "playlistListened": { "p1": 3600 } }
```

Ohne `since` (oder mit einem zu alten): alle Songs, die welche haben
(`full: true`). `playlistListened` (gehörte Sekunden pro Liste: `{ [playlistId | "all" |
"favourites" | "smart:..."]: seconds }`) kommt, wenn es sich geändert hat.

### GET /api/statistics

→ `{ "statistics": { since, seconds, listens, months, days, sessions, run, late, longest, radio }, "srev": 88 }`:
die Gesamtwerte der Statistik des angemeldeten Profils, für den Moment, in dem
eine App sie anzeigt. `since`: wann sie begonnen haben; `listens`: Hörvorgänge
von 30 Sekunden oder mehr. Sie wachsen nur: Wer Songs löscht, senkt sie nicht.
`srev`: die Stats-Revision, auf deren Stand sie sind. `statistics` ist null
für ein Profil, das noch keine hat.

`radio` (`radioStats`): Internetradio, getrennt von den Songs gezählt:
`{ seconds, listens, months, days, stations }`, `months` und `days` die
Sekunden pro `"YYYY-MM"` und `"YYYY-MM-DD"`, `stations` `{ [key]: { name,
seconds, listens } }` für die meistgehörten Sender.

### GET /api/shared

→ `{ "playlists": [{ id, name, createdAt, ownerId, ownerName, favourites?, songCount, seconds }] }`:
die Playlists, die die anderen mit diesem Profil teilen, nur mit ihren
Eckdaten.

### GET /api/shared/\<id\>

→ `{ "playlist": { id, name, createdAt, entries, ownerId, ownerName, favourites? } }`:
eine davon mit ihren Songs (404, wenn sie nicht mehr geteilt ist). Eine, der
das Profil folgt, kommt stattdessen mit der Bibliothek und bleibt dort auf dem
aktuellen Stand.

### POST /api/rescan

Durchsucht den Musikordner sofort (das passiert auch alle fünf Minuten).
→ `{ "added": 2, "removed": 0, "moved": 1, "rev": 413 }`

## Befehle

### POST /api/commands

Jede Änderung an der Bibliothek (außer Uploads, Zuschnitten und Covern) ist
ein Befehl. Du kannst bis zu 5000 auf einmal senden:

```json
{
  "commands": [
    { "cid": "c-001", "at": 1760270000000, "type": "createPlaylist", "playlistId": "p-roadtrip", "name": "Road trip" },
    { "cid": "c-002", "at": 1760270000500, "type": "addSongsToPlaylist", "playlistId": "p-roadtrip", "songIds": ["s1", "s2"] }
  ]
}
```

→ `{ "rev": 414, "srev": 88, "results": [{ "cid": "c-001", "ok": true, "value": "p-roadtrip" }, { "cid": "c-002", "ok": true }] }`

Stehen die Revisionen deiner Kopie im Body (`"rev": 412, "srev": 87`),
enthält die Antwort auch, was sich seitdem geändert hat: `changes` (wie `GET
/api/library?since=`) und `stats` (wie `GET /api/stats?since=`). Schickst du
auch die `client`-ID der App mit, sendet ihr Live-Kanal diese Änderungen
nicht noch einmal.

- `cid`: eindeutig pro Befehl. Ein doppelt gesendeter Befehl (weil seine
  Antwort verloren ging) zählt nur einmal; der zweite bekommt
  `skipped: "repeat"`.
- `at`: wann die Änderung gemacht wurde (ms; fehlt es, gilt „jetzt“). Die
  letzte Änderung gewinnt: Ein Befehl, der älter ist als die letzte Änderung
  an derselben Sache, wird übersprungen (`"stale"`). Ein Löschen gewinnt immer.
- Befehle wirken auf das angemeldete Profil: seine Playlists, Favoriten und
  Statistiken. Die Namen eines Songs (`editSong`) und das Löschen eines Songs
  gelten für alle.
- Jedes Ergebnis ist `{ cid, ok: true }`, eventuell mit `value` (eine neue
  ID), `skipped` (`repeat`, `stale`, `gone`: der Song oder die Playlist
  existiert nicht mehr, `exists`, `known`) oder `deletedSongs`; oder
  `{ cid, ok: false, error }`. Schlägt ein Befehl fehl, laufen die anderen
  trotzdem weiter.

| `type` | Argumente | Wirkung |
|---|---|---|
| `createPlaylist` | `playlistId`, `name`, `source?`, `rules?` | eine neue Playlist mit der ID, die der Client gewählt hat; ein schon vergebener Name bekommt „ (2)“. `value`: ihre ID. Mit `rules` eine smarte Playlist |
| `setPlaylistRules` | `playlistId`, `rules` | ändert die Regeln einer smarten Playlist (`null`: keine) |
| `renamePlaylist` | `playlistId`, `name` | |
| `deletePlaylist` | `playlistId`, `deleteSongs?` | mit `deleteSongs: true` auch die Songs, die in keiner anderen Playlist und in keinen Favoriten irgendeines Profils stehen (`deletedSongs` listet sie auf) |
| `setPlaylistSource` | `playlistId`, `source: { url, kind }` | der Link, aus dem eine Playlist importiert wurde |
| `setPlaylistShared` | `playlistId`, `shared` | andere Profile dürfen sie sehen und ihr folgen |
| `followPlaylist` / `unfollowPlaylist` | `playlistId` | die geteilte Playlist eines anderen Profils |
| `setPlaylistCollab` | `playlistId`, `on` | `collabPlaylists`: macht die geteilte Playlist des Besitzers zur gemeinsamen Playlist oder nicht (aus: Mitglieder und Anfragen bleiben, aber ohne ihre Rechte). Nicht für Favoriten oder eine smarte Playlist; nie von „Standard / Gemeinsam“ aus (`ok: false`); nicht geteilt: `ok: false` |
| `requestCollab` | `playlistId`, `on` | bittet darum, bei der gemeinsamen Playlist eines anderen Profils mitzumachen (`on: false`: zieht die Anfrage zurück). Nicht von „Standard / Gemeinsam“ aus |
| `answerCollab` | `playlistId`, `profileId`, `approve` | der Besitzer nimmt eine Anfrage an (das Profil folgt der Playlist sofort) oder lehnt sie ab |
| `removeCollaborator` | `playlistId`, `profileId` | der Besitzer entfernt ein Mitglied; es folgt der Playlist weiter |
| `leaveCollab` | `playlistId` | ein Mitglied verlässt die gemeinsame Playlist eines anderen Profils; es folgt ihr weiter |
| `createGroup` | `groupId`, `name` | eine neue Playlist-Gruppe mit der ID, die der Client gewählt hat; ein schon vergebener Name bekommt „ (2)“. `value`: ihre ID |
| `renameGroup` | `groupId`, `name` | |
| `deleteGroup` | `groupId` | die Gruppe verschwindet, ihre Playlists bleiben (in keiner Gruppe). Gewinnt immer, wie das Löschen einer Playlist |
| `addPlaylistToGroup` / `removePlaylistFromGroup` | `playlistId`, `groupId` | `multiGroups`: in eine weitere Gruppe hinein oder aus einer heraus, die übrigen Gruppen bleiben; eigene oder gefolgte Playlists wie bei `setPlaylistGroup`; kommt eine eigene in eine geteilte Gruppe, wird sie ebenfalls geteilt |
| `setRadioFavourite` | `station`, `on`, `index?` | `radioFavs`: ein Sender in die Lieblingsradios dieses Profils (an den Anfang oder an `index`: ein Rückgängig) oder aus ihnen heraus (`on: false`); ein schon enthaltener behält Platz und Namen |
| `renameRadio` | `stationId`, `name` | der eigene Name eines Lieblingssenders; `""` gibt ihm den ursprünglichen Namen zurück. `skipped: "gone"`, wenn er kein Favorit ist |
| `setPlaylistGroup` | `playlistId`, `groupId` | die Playlist nur in diese Gruppe (aus allen anderen heraus) oder mit `""` aus allen; `skipped: "gone"`, wenn die Gruppe oder die Playlist nicht mehr da ist. Nicht für Favoriten. Auch eine Playlist, der dieses Profil folgt (dann in `followed` der Gruppe geführt); eine nicht gefolgte ergibt `skipped: "gone"`, also folgt eine App ihr zuerst (`followPlaylist`, dann dieser Befehl, in einem Stapel) |
| `setGroupShared` | `groupId`, `shared` | die anderen Profile sehen die Gruppe (mit ihren geteilten Playlists) und können ihr folgen. Ist sie geteilt, wird auch jede Playlist des Besitzers darin geteilt (außer smarten), ebenso jede, die später hineinkommt; wird die Gruppe nicht mehr geteilt, bleiben diese geteilt |
| `followGroup` / `unfollowGroup` | `groupId` | die geteilte Gruppe eines anderen Profils; ihre Playlists kommen mit ihren Songs wie gefolgte, ohne in `follows` zu stehen. Nicht die eigene |
| `setGroupPlaylistFollowed` | `groupId`, `playlistId`, `on` | folgt einer Playlist in einer Gruppe, der dieses Profil folgt, oder nicht, nur für diese Gruppe (`groupSkips`); `skipped: "gone"`, wenn das Profil der Gruppe nicht folgt |
| `addSongToPlaylists` | `songId`, `playlistIds` | ein Song in mehrere Playlists |
| `addSongsToPlaylist` | `playlistId`, `songIds` | mehrere Songs in eine Playlist |
| `removeFromPlaylist` | `playlistId`, `songId` | |
| `deleteSong` | `songId` | für alle; die Datei kommt für 30 Tage in `.flow-trash`, der Song mit ihr (ein Admin kann ihn wiederherstellen). Mit der Regel `songDelete: "owner"` dürfen das nur das Profil, das ihn hinzugefügt hat, und die Admins (sonst `ok: false` mit dem Grund; `deletePlaylist` behält diese Songs dann) |
| `editSong` | `songId`, `artist`, `title`, `mix` | neue Namen (Titel erforderlich); die Datei wird umbenannt und ihre Tags werden neu geschrieben |
| `setFavourite` | `songId`, `on` | in die Favoriten-Playlist des Profils oder aus ihr heraus |
| `setLoudness` | `songId`, `loudness` | die gemessene Lautheit, für „Lautstärke angleichen“ |
| `setDuration` | `songId`, `duration` | nur, wenn der Server die Länge nicht kennt (sonst `skipped: "known"`) |
| `recordListen` | `songId`, `listened`, `duration`, `contextId?`, `tz?`, `jamMember?` | eine Wiedergabe: `listened` Sekunden von `duration` gehört; zählt in die Statistiken des Profils, `listening` und `statistics`. `tz`: `Date.getTimezoneOffset()` der App, für Tag und Stunde der Wiedergabe (ohne: die des Servers). Von einem Profil aus zählt sie auch für „Standard / Gemeinsam“ (dessen Statistiken und `statistics`), außer bei `jamMember: true` (die App war Mitglied einer Jam, deren Host-Wiedergabe dort zählt); ein Jam-Mitglied auf „Standard / Gemeinsam“ zählt nirgends (`skipped: "jam"`) |
| `recordAwayListen` | `listened`, `duration`, `tz?` | eine Wiedergabe eines Songs aus der Session eines anderen Servers (als Gast dort): zählt nur in `statistics` des Profils, für keinen Song |
| `recordRadioListen` | `station`, `name`, `listened`, `tz?`, `listen?` | `radioStats`: ein gehörtes Stück Internetradio, `listened` Sekunden des Senders `station` (seine ID) mit dem Namen `name`; mit `listen: true` zählt es auch als eine Wiedergabe dieses Senders. Zählt nur in `statistics.radio` |

`trimSong` und `addSong` sind Befehle, die die Apps nur auf ihre eigene Kopie
anwenden (ein Zuschnitt oder Upload, der angezeigt wird, bevor der Server ihn
hat). Der Server nimmt sie nicht als Befehle an, sondern nur über
[`POST /api/songs/<id>/trim`](#post-apisongsidtrim) und
[den Upload](#put-apisongsidmetajson).

Die drei Playlist-Befehle `addSongToPlaylists`, `addSongsToPlaylist` und
`removeFromPlaylist` funktionieren auch für die Playlist eines anderen Profils,
bei der dieses Profil Mitglied ist, solange sie geteilt und als gemeinsame
Playlist eingeschaltet ist: Der Server übernimmt die Änderung in die Playlist
des Besitzers, jeden neuen Eintrag mit `addedBy` (dem Profil), und zählt die
hinzugefügten und entfernten Songs jedes Profils in `collab.counts` der
Playlist. Die eigene Playlist des Besitzers trägt `collab: { on,
members, requests, counts }`; ein anderes Profil sieht seinen Teil in der
geteilten Zeile (`GET /api/shared`, `sharedPlaylists`): `collab: { on, me }`
(`me`: `member`, `requested` oder `""`), ein Mitglied außerdem
`members: [{ id, added,
removed }]`, der Besitzer zuerst.

Die `rules` einer smarten Playlist sind `{ match: "all" | "any", conditions,
sort, limit }`. Jede Bedingung ist `{ field, op, value }`: `artist`, `title`,
`album`, `genre`, `info` oder `mix` mit `contains`, `notContains`, `is`,
`isNot` oder `startsWith` und einem Text; `added` oder `lastPlayed` mit
`within` oder `notWithin` und einer Anzahl Tage; `length` (Minuten), `plays`
oder `fullListens` mit `gt` oder `lt` und einer Zahl; `favourite` mit `is` und
`true` oder `false`. Höchstens 12; weitere werden verworfen. `sort` ist
`added`, `title`, `artist`, `plays`, `lastPlayed` oder `length`, `limit`
höchstens 5000 Songs (0: kein Limit). Der Server speichert nur die Regeln:
Jede App ermittelt die Songs aus ihrer eigenen Bibliothek und Statistik. Songs
lassen sich einer solchen Playlist nicht von Hand hinzufügen oder aus ihr
entfernen, und sie kann nicht geteilt werden.

## Songs

`<id>` ist die ID eines Songs aus der Bibliothek.

### PUT /api/songs/\<id\>?meta=\<json\>

Lädt einen Song hoch. Der Body ist die Audiodatei selbst (höchstens 2 GB),
`meta` sind die Angaben zum Song als URL-kodiertes JSON:

| `meta`-Feld | |
|---|---|
| `format` | erforderlich: `mp3`, `m4a`, `aac`, `opus`, `ogg`, `oga`, `flac` oder `wav` (sonst 415) |
| `artist`, `title`, `mix` | die Namen (`title` ist standardmäßig „Untitled“) |
| `duration` | Sekunden |
| `sourceUrl`, `sourceKey`, `sourcePlaylistUrl` | woher er heruntergeladen wurde |
| `addedAt`, `favouriteAt`, `stats`, `loudness`, `cut` | aus der App übernommen |
| `playlistIds` | die Playlists des Profils, in die er kommen soll |
| `onExisting` | `"new"`: auch annehmen, wenn der Server ihn schon hat |
| `convert` | `{ "alwaysMp3", "quality", "keepMp3" }`: die Einstellung „Songs als MP3 auf den Server laden“ der App (die Phones senden sie). Mit `alwaysMp3` wandelt der Server den Song in MP3 mit `quality` kbit/s um (64 bis 320, sonst 192), auch ein MP3, wenn `keepMp3` `false` ist |
| `path` | wo die Datei im Musikordner der App liegt, etwa `Linkin Park/Hybrid Theory/In the End.mp3`. Ein Server, der hochgeladene Ordnerstrukturen beibehält (`--keep-folders`), speichert sie dort, innerhalb seines Musikordners (und mit `--separate-folders` innerhalb von `Uploads/`); sonst wird sie als „Interpret - Titel“ gespeichert. `..`, führende Punkte und Zeichen, die Dateisysteme ablehnen, werden entfernt, und höchstens 12 Ordner bleiben erhalten |

Die `<id>` bleibt erhalten, wenn sie frei ist, damit die Playlists der App
weiter auf den Song zeigen.

- → `{ "existing": false, "id": "<id>", "rev": 415 }`: angenommen.
- → `{ "existing": true, "id": "<id there>", "rev": 415, "names": { "artist", "title", "mix" } }`:
  Der Server hat ihn schon (dieselbe ID, dieselbe Quelle oder dieselben Namen
  und dieselbe Länge); die Datei wurde nicht gespeichert. Sende ihn mit
  `onExisting: "new"` noch einmal, um ihn als eigenen Song zu behalten.

Ein Upload wird so gespeichert, wie er ankommt, und erst danach im Hintergrund
umgewandelt, sobald 15 Sekunden lang kein Upload mehr kam (damit ein Stapel
zuerst hochgeladen wird): nach `convert` in MP3, und eine Ogg-Vorbis-Datei
immer in MP3 mit 192 kbit/s (oder der `convert`-Qualität), wie bei den
eigenen Downloads des Servers. Der Song behält seine ID; sein `format` und
seine Datei ändern sich, was die Bibliothek mit einer neuen `rev` zeigt. Die
alte Datei kommt in den Papierkorb. Ein Server ohne ffmpeg behält jeden Upload
so, wie er ist.

```sh
curl -X PUT -H "Authorization: Bearer $TOKEN" --data-binary @song.mp3 \
  "$S/api/songs/my-song-1?meta=$(jq -rn '{format:"mp3",artist:"Daft Punk",title:"Veridis Quo"}|@uri')"
```

### GET /api/songs/\<id\>/audio

Die Datei des Songs, so wie sie ist, mit `Range` zum Spulen (206, oder 416
außerhalb des Bereichs). `?vorbis=0`: ein Ogg-Vorbis-Song stattdessen als Ogg
Opus (für iOS; einmal mit ffmpeg umgewandelt, dann behalten).

### GET /api/songs/\<id\>/peaks

→ `{ "peaks": [ ... ] }`: die Wellenform des Songs, für einen Zuschneide-Editor.
Braucht ffmpeg.

### POST /api/songs/\<id\>/trim

Nur, wenn `/api/hello` `trim` auflistet. Schneidet die Datei des Songs auf
`start`..`end` Sekunden zu; die ungeschnittene Datei kommt in den Papierkorb.

```json
{ "start": 3.2, "end": 241.5, "base": "", "cut": "t-8c1e2a" }
```

- `cut`: eine ID für diesen Zuschnitt, vom Client gewählt; `base`: der
  aktuelle `cut` des Songs (leer bei einem nicht zugeschnittenen Song).
- → `{ "song": { ... }, "rev": 416 }`, oder `{ "skipped": "repeat" | "changed" | "gone", "rev" }`:
  schon erledigt, inzwischen von einer anderen App zugeschnitten (nicht
  angewendet), gelöscht.
- 403 für einen Song, den ein anderes Profil hochgeladen hat: Nur wer ihn
  hochgeladen hat, darf ihn zuschneiden.

### GET /api/songs/\<id\>/cover

Das Cover in einer von zwei Größen, beide als WebP: 512 x 512 (`?size=big`,
der Standard) oder das Vorschaubild in 128 x 128 (`?size=small`); 404, wenn
der Song keins hat. Ein älteres Cover (ein JPEG in 512 x 512) wird für beide
Größen so ausgeliefert, wie es ist, bis der Server daraus die zwei Größen
gemacht hat (im Hintergrund, bei jedem Start geprüft; seine Version bleibt).
Mit `?v=<version>` (dem Feld `cover` des Songs) darf es dauerhaft gecacht
werden. `ETag` / `If-None-Match` funktionieren (304; das ETag des
Vorschaubilds endet auf `-s`). Der `Content-Type` ist der des Bildes.

### POST /api/covers

Mehrere Cover in einer Antwort, für die Zeilen, die eine Liste zeigt: `{ ids:
[...] (at most 100), size: "small" | "big" }`. Die Antwort ist binär
(`application/octet-stream`): eine 4-Byte-Länge in Big-Endian, ein JSON-Index
`[{ id, v, n }]` (der Song, die Version seines Covers, die Länge des Bildes)
dieser Länge, dann die Bilder nacheinander in dieser Reihenfolge. Songs ohne
Cover (oder unbekannte IDs) werden weggelassen.

### PUT /api/songs/\<id\>/cover

Der Body ist das Cover in 512 x 512: Ein WebP wird so behalten, wie es ist,
ein anderes Bild (höchstens 4 MB) wird mit ffmpeg in die zwei Größen
umgewandelt. Ohne ffmpeg wird nur ein Bild in 512 x 512 angenommen und für
beide Größen gezeigt. Gespeichert wird es nur, wenn der Song noch kein Cover
hat. → `{ "cover": "<version>", "rev": 417 }`. Mit `?size=small` ist der Body
das Vorschaubild als WebP in 128 x 128 (nach dem großen gesendet; sonst 415),
die Antwort ist das `cover` des Songs; kommt keins, macht der Server es aus
dem großen.

### GET /api/songs/\<id\>/lyrics

Mit `lyrics` in den Features. Die Lyrics des Songs, auf LRCLIB nachgeschlagen
(bei einem Song, den LRCLIB nicht hat: auf lyrics.ovh, der Text ohne Zeiten)
und gespeichert: vom Server im Hintergrund für jeden Song, einer alle 5
Sekunden, oder beim ersten Abruf (nichts gefunden: nach einer Woche erneut
gesucht; Song umbenannt oder zugeschnitten: sofort):

```json
{ "lyrics": { "found": true, "synced": [{ "t": 12.4, "text": "..." }], "plain": "...", "instrumental": false, "source": "LRCLIB" } }
```

`synced` (die Zeilen mit ihren Zeiten in Sekunden) ist null, wenn LRCLIB keine
hat oder deren Länge um mehr als 4 Sekunden von der des Songs abweicht;
`plain` ist der Text ohne Zeiten. `source`: woher der Text kommt, `LRCLIB`,
`lyrics.ovh` (fehlt es: LRCLIB) oder `own` (in einer App geschrieben, siehe
unten; dann auch `"own": true`, und eine Zeile kann ein `end` haben). 502,
wenn LRCLIB nicht erreichbar ist.

### PUT /api/songs/\<id\>/lyrics

Mit `ownLyrics` in den Features. Lyrics, die in einer App geschrieben oder
bearbeitet wurden, dauerhaft gespeichert: Sie werden nie wieder nachgeschlagen,
egal wie der Song umbenannt wird.

```json
{ "lines": [{ "t": 12.5, "end": 15.2, "text": "In my dreams" }, { "t": 16, "end": null, "text": "..." }] }
```

`t` und `end` in Sekunden (`end` null: bis zur nächsten Zeile). Entweder hat
jede Zeile mit Text ihr `t` oder keine (dann wird nur der Text gespeichert,
`synced` null); eine Zeile ohne Text ist eine Pause. `{ "lines": null }` (oder
keine Zeile mit Text) entfernt sie: Die Lyrics des Songs werden wieder
nachgeschlagen. →
`{ "lyrics": { ... } }` wie bei GET; 400, wenn nur manche Zeilen Zeiten haben,
404 für einen Song, den der Server nicht hat.

### GET /api/lyrics

Mit `lyricsSync` in den Features, für eine App, die Kopien der Lyrics behält.
Jeder Song, für den der Server eine Antwort hat (Lyrics gefunden oder der
Vermerk, dass keine gefunden wurden), jeweils mit einem Stempel, der sich
ändert, sobald sich diese Antwort ändert:

```json
{ "songs": { "<song id>": "<stamp>" } }
```

Noch nicht nachgeschlagene Songs werden weggelassen. Die Lyrics eines
einzelnen Songs (`GET` und
`PUT /api/songs/<id>/lyrics`) tragen denselben Stempel als `v`.

### POST /api/lyrics

Mit `lyricsSync`. Die Lyrics mehrerer Songs in einer Antwort:

```json
{ "ids": ["<song id>", "<song id>"] }
```

Höchstens 200 IDs werden gelesen, der Rest wird ignoriert. →
`{ "lyrics": { "<song id>": { ...as GET /api/songs/<id>/lyrics answers, "v": "<stamp>" } } }`;
Songs, für die der Server nichts gespeichert hat, werden weggelassen (hier wird
nichts nachgeschlagen).

## Profile

Wer sich einen Server teilt, kann jeweils ein eigenes Profil haben: Die Songs
gehören allen, Playlists, Favoriten und Statistiken jedem Profil selbst. Ohne
Profil gilt eine Anfrage für „Standard / Gemeinsam“. Hat der Server ein
Passwort, brauchen diese Routen zuerst den Token von `/api/login`.

| Route | Body | Antwort |
|---|---|---|
| `GET /api/profiles` | | `{ profiles: [{ id, name, pin, createdAt, admin, master }], current, createProfiles }` (`pin`: ob es eine PIN hat; `current`: die Profil-ID dieses Tokens oder null; `createProfiles`: ob dieser Aufrufer ein Profil anlegen darf) |
| `POST /api/profiles` | `{ name, pin?, device?, client? }` | ein neues Profil, gleich angemeldet: `{ token, profile }`. 409 bei einem schon vergebenen Namen, 403, wenn nur Admins Profile anlegen dürfen (das erste auf einem Server darf immer angelegt werden) |
| `POST /api/profiles/login` | `{ profileId, pin?, device?, client? }` | `{ token, profile }`. 403 bei falscher PIN (wartet wie beim Passwort) oder einem deaktivierten Profil, 404 nicht mehr vorhanden |
| `POST /api/profiles/logout` | | `{}`: dieser Token gehört wieder zu keinem Profil |
| `POST /api/profiles/rename` | `{ name, pin? }` | `{ profile }`. `pin` ist die aktuelle PIN des Profils: 403, wenn es eine hat und sie falsch ist oder fehlt (wartet wie beim Passwort) |
| `POST /api/profiles/pin` | `{ pin?, newPin }` | `pin` in den Features: `{ profile }`. `pin`: die aktuelle, geprüft wie beim Umbenennen; `newPin`: die neue, `""` für keine. Die des Master-Admins braucht mindestens 4 Zeichen (400). Andere Geräte, die mit dem Profil angemeldet sind, bleiben angemeldet |
| `POST /api/profiles/delete` | | `{ pin }`: löscht das angemeldete Profil mit seinen Playlists, Favoriten und Statistiken (die Songs bleiben); `pin` ist seine aktuelle PIN, geprüft wie beim Umbenennen (403 `Enter the current PIN.` / `Wrong current PIN.`), bei einem Profil ohne PIN nicht nötig |

Der `token` aus der Anmeldung an einem Profil ersetzt den alten: Verwende ab
dann diesen. Profilnamen haben höchstens 40 Zeichen; Umbenennen, PIN und
Löschen antworten mit 409, wenn kein Profil angemeldet ist.

Das allererste Profil eines Servers ist ein Admin und braucht deshalb eine
PIN: `POST
/api/profiles` antwortet ohne PIN mit 400. Nur ein Profil mit PIN ist ein
Admin: Ein Admin kann seine eigene PIN nicht entfernen (400), und ein Profil,
dessen PIN zurückgesetzt wird, verliert die Admin-Rechte. `master`: der eine
Master-Admin, der nur auf dem Server angelegt wird
(`flow-server admin master <name>` oder der Installer).

## Administration

Mit `admin` in den Features von `/api/hello`, für einen Token, der an einem
Admin-Profil angemeldet ist; alle anderen bekommen 403. Mit *master*
markierte Routen gibt es nur für den Master-Admin. Hier ändert niemand das
eigene Profil oder das des Masters.

| Route | Body | Antwort |
|---|---|---|
| `GET /api/admin/server` | | `{ name, version, startedAt, createdAt, songs, profiles, musicBytes, trashBytes, disk: { free, size }, ytdlp, ffmpeg, downloads, level, password, master }` |
| `GET /api/admin/profiles` | | `{ profiles: [{ id, name, createdAt, lastSeen, addedSongs, listens, seconds, admin, master, disabled, pin, devices }], me }`. `lastSeen`: `"now"`, solange eine App des Profils verbunden ist, sonst ms (0: nie). `listens`: Wiedergaben von 30 Sekunden oder länger; `seconds`: gehörte Zeit |
| `POST /api/admin/profiles` | `{ name, pin? }` | ein Profil für jemand anderen; der Admin bleibt an seinem eigenen angemeldet: `{ profile }` |
| `GET /api/admin/profiles/<id>/ips` | | `{ createdIp, ips: [{ ip, device, at }] }`: wo es angelegt wurde (`""`, wenn unbekannt), und die neuesten 100 Adressen und Geräte, von denen aus es angemeldet oder verbunden wurde |
| `POST /api/admin/profiles/<id>/delete` | `{ songs }` | löscht es; `songs: true` löscht auch jeden Song, den es hinzugefügt hat, für alle (in den Papierkorb): `{ deletedSongs }` |
| `POST /api/admin/profiles/<id>/pin` | | seine PIN wird entfernt und mit ihr die Admin-Rechte: `{ revokedAdmin }` |
| `POST /api/admin/profiles/<id>/signout` | | seine Geräte werden davon abgemeldet (sie bleiben am Server): `{ devices }` |
| `POST /api/admin/profiles/<id>/disable` | `{ disabled }` | Anmelden daran wird verweigert (seine Geräte werden davon abgemeldet) oder wieder erlaubt |
| `POST /api/admin/profiles/<id>/admin` | `{ admin }` | *master*: zum Admin gemacht oder Admin wieder entzogen; 409, wenn ein Profil ohne PIN Admin werden soll |
| `GET /api/admin/signins` | | `{ failures: [{ at, kind: "pin" \| "password", profileId, profileName, ip, device }] }`, die neuesten 500 |
| `POST /api/admin/signins/clear` | | |
| `GET /api/admin/uploads` | | `{ uploads: [{ songId, title, artist, mix, at, by, ip, device }] }`: die von den Apps hochgeladenen Songs, die noch auf dem Server sind, neueste zuerst (die neuesten 100); `by` ist der Name des Profils |
| `POST /api/admin/uploads/delete` | `{ songId }` | `{ rev }`: der Song wird für alle gelöscht, in den Papierkorb; 404, wenn er schon weg ist |
| `GET /api/admin/playlists` | | jede Playlist auf dem Server mit ihrem Besitzer: `{ playlists: [{ id, name, ownerId, songs, seconds, smart, shared }], owners: [{ id, name, master }] }`. `ownerId` und die IDs der Besitzer: ein Profil oder `"default"` (Standard / Gemeinsam). Bei einer smarten Playlist sind `songs` und `seconds` null (die Apps ermitteln ihre Songs aus ihren Regeln) |
| `POST /api/admin/playlists/owner` | `{ id, owner }` | die Playlist geht an einen anderen Besitzer: dieselbe Playlist (ID, Songs, Regeln, Freigabe), sodass alle, die ihr folgen, ihr weiter folgen; der neue Besitzer folgt ihr nicht mehr, und ein Name, den er schon hat, bekommt „ (2)“: `{ name, rev }`. 404 für eine Playlist oder einen Besitzer, die es nicht gibt; 403 für die Playlists des Master-Admins, außer der Master fragt selbst |
| `GET /api/admin/downloads` | | die Server-Downloads aller Profile (mit der Warteschlange mehrere pro Profil): `{ batches: [{ key, profileId, profileName, state, name, url, createdAt, songs, saved, open, failed }] }`, `key` ist die ID des Stapels |
| `POST /api/admin/downloads/cancel` | `{ key }` | dieser Download wird abgebrochen (die ID eines Profils: alle seine Downloads) |
| `GET /api/admin/sessions` | | jede Aktive Session: `{ sessions: [...] }`, wie `/api/sessions` sie auflistet, mit `shared` |
| `POST /api/admin/sessions/end` | `{ id }` | ihre Mitglieder sind draußen (sie bekommen `left`); ein Host, der noch spielt, hat wieder eine eigene Session |
| `GET /api/admin/trash` | | `{ items: [{ name, at, size, title, artist, by, addedBy, restorable }], bytes }` (`by`: wer es gelöscht hat, `addedBy`: wer es hinzugefügt hat; Namen, leer, wenn unbekannt) |
| `POST /api/admin/trash/restore` | `{ name }` | wieder wie vorher (`restorable`: seine ID, Namen, Statistiken, Favoriten und Plätze in Playlists): `{ songId, rev }`; sonst als neuer Song: `{ scanned, rev }` |
| `POST /api/admin/trash/empty` | | jede Datei darin wird endgültig gelöscht: `{ deleted }` |
| `GET` / `POST /api/admin/rules` | `{ profileCreation?: "anyone" \| "admins", songDelete?: "anyone" \| "owner", guests?: true \| false }` | die Regeln: `{ profileCreation, songDelete, guests, discovery }`. `guests`: Gäste von anderen Servern werden hereingelassen; ausgeschaltet, ist jeder Gast sofort draußen. `discovery` (nur lesbar): ob der Server auf die Netzwerksuche antwortet; ohne sie findet ihn kein Gast |
| `GET /api/admin/backups` | | `{ backups: [{ name, createdAt, reason, size, songs, playlists, profiles }], keep }`, neueste zuerst |
| `POST /api/admin/backups/make` | | legt jetzt eins an: `{ backup }` |
| `POST /api/admin/backups/restore` | `{ name }` | *master*: die Bibliothek und die Profile werden auf den Stand des Backups zurückgesetzt (vorher wird ein Backup vom jetzigen Stand angelegt): `{ songs, back, missing, kept, profiles }` |
| `POST /api/admin/password` | `{ current, password }` oder `{ current, remove: true }` | *master*: das Server-Passwort wird geändert (oder entfernt, nur bei Stufe 1 und 2). Alle Geräte werden abgemeldet; das eigene Gerät des Masters bekommt `{ token }`. 403 bei falschem `current` |

## Internetradio

Mit `radioRelay` in den Features: Die Sender des Web-Players laufen über den
Server. Eine Seite kann die meisten Sender nicht selbst in ihr Web Audio holen
(sie senden keinen CORS-Header), keinen über einfaches http von einer
https-Seite abspielen und nicht lesen, was ein Sender gerade spielt. Der
Server fragt nie sich selbst oder die eigenen Dienste des Rechners an
(Loopback, Link-Local) und reicht nur Ton weiter (eine Webseite oder alles
andere wird abgewiesen). Höchstens 2 Streams gleichzeitig pro App, 12
insgesamt.

### GET /api/radio/stream?u=\<address\>&s=\<name\>

Der Sender unter `u`, durchgereicht (`?t=` für den Token, wie beim Audio eines
Songs): nur der Ton, ohne seine ICY-Metadaten, mit
`Access-Control-Allow-Origin: *`. Bei einer `.pls` / `.m3u` wird ihr erster
Stream genommen. `s`: der eigene Name der App für diesen Stream (6 bis 64
Buchstaben, Ziffern, `-`, `_`), um abzufragen, was er spielt. 403 für eine
Adresse, die nicht angefragt werden darf, 415, wenn dort kein Stream ist (eine
Seite, HLS), 503 bei zu vielen Streams, 502 / 504, wenn der Sender nicht
erreichbar ist.

### GET /api/radio/now?s=\<name\>

`{ meta, title, name }`: ob der Sender angibt, was er spielt (ICY-Metadaten),
was das gerade ist (`"Artist - Title"`, so wie er es sendet; `""`: nichts) und
sein `icy-name`. Bleibt nach dem Ende des Streams noch eine Minute erhalten;
unbekannt: `{ gone: true }`.

### POST /api/radio/check `{ url }`

Die Prüfung von „Radio hinzufügen“, nach denselben Regeln:
`{ url, name, checked }` (`url`: die eigene Adresse des Streams, bei einer
Playlist ihr erster Stream; `name`: sein `icy-name`; `checked: false`, wenn kein Tontyp
angegeben war). Sonst 400 / 502 mit `{ error,
code }`, wobei `code` eins von `notAnAddress`, `noAnswer`, `unreachable`,
`httpError`, `noStream`, `hls`, `webPage`, `refused` ist.

## Live-Kanal

### GET /api/live?client=\<install id\>&device=\<name\>&rev=\<rev\>&srev=\<stats rev\>

Ein Server-Sent-Events-Stream (`text/event-stream`), der offen bleibt, solange
die App verbunden ist; der Server schickt darüber Ereignisse, sobald sie
passieren. Einer pro App: Ein zweiter mit derselben `client` ersetzt den
ersten. `device` ist der Name, den andere Geräte sehen. Hat die App beim
Anmelden ihre `client` mitgeschickt, darf mit ihrem Token nur sie selbst ihren
Kanal öffnen (403).

```
event: hello
data: {"client":"a1b2c3d4e5f6","serverTime":1760270000000,"pingMs":15000}

: ping 1760270015000

event: library
data: {"rev":416,"full":false,"from":415,"songs":[...],"playlists":[],...}

event: stats
data: {"rev":89,"full":false,"from":88,"songs":{"s1":{...}}}

event: sessions
data: {"sessions":[...]}

event: downloads
data: {}
```

- Zuerst `hello`, dann alle 15 Sekunden ein `: ping`-Kommentar.
- `rev` und `srev`: die Revisionen der Kopie der App. Ab diesen schickt der
  Server `library` (wie `GET /api/library?since=`) und `stats` (wie
  `GET /api/stats?since=`), sobald sich etwas ändert, das dieses Profil sieht,
  und gleich beim Öffnen des Kanals das, was fehlt. Schnell aufeinander
  folgende Änderungen kommen gesammelt (innerhalb von etwa 2 Sekunden).
  `{ "rev": 420,
  "stale": true }`, wenn zu viel fehlt: Dann `GET /api/library` (oder
  `/api/stats`) abfragen. Ohne sie (oder mit `-1`) wird nichts davon
  geschickt. Ein Kanal, dessen Profil wechselt (davon abgemeldet), bekommt
  nichts mehr, bis er neu geöffnet wird.
- Der Token wird bei jedem Ping erneut geprüft: Ein geändertes Passwort oder
  eine beendete Anmeldung schließt den Stream mit `end { reason: "auth" }`.
  Andere Gründe: `replaced`, `shutdown`.
- `downloads` (`downloadsLive`): Die Downloads des Servers haben sich
  geändert. Das Ereignis enthält nichts: Ein Client, der sie anzeigt, fragt
  erneut `GET /api/downloads?queue=1` ab.
- 503, wenn schon 200 Apps verbunden sind.
- Hinter einem Proxy muss er ungepuffert weitergereicht werden
  (`proxy_buffering off` in nginx; der Server schickt außerdem
  `X-Accel-Buffering: no`).

```sh
curl -N -H "Authorization: Bearer $TOKEN" "$S/api/live?client=my-script-0001&device=Terminal"
```

## Aktive Sessions

Geräte am Server, die zusammen hören. Jede App, die etwas abspielt, ist eine
Session mit sich selbst als Host; andere bitten um Beitritt, und was sie
drücken, führt der Host aus. Nur im Speicher gehalten: Ein Neustart beendet
sie alle. Ein Client braucht einen offenen Live-Kanal, um mitzumachen; dort
bekommt er auch die Antworten.

### GET /api/sessions?client=\<install id\>

```json
{
  "sessions": [{
    "id": "4e1f0a9c2b7d6e83", "name": "Sam - Living room speakers",
    "host": { "client": "...", "profileName": "Sam", "device": "Living room PC" },
    "song": { "id": "s1", "title": "Veridis Quo", "artist": "Daft Punk", "mix": "" },
    "playing": true, "listeners": 1,
    "members": [{ "client": "...", "profileName": "Sam", "device": "Living room PC", "mode": "host", "joinedAt": 1760270000000 }]
  }],
  "mine": { "session": { "id", "name", "hostClient", "members", "allowVolume", "rules", "votes", "songs" }, "state": { ... }, "host": false },
  "request": { "requestId": "...", "sessionId": "...", "expiresIn": 42000 }
}
```

`mine` ist außerhalb einer Session null, `request` ist null, solange keine
Beitrittsanfrage offen ist.

### POST /api/sessions

`{ "client": "<install id>", "type": "<type>", ... }` (`client` darf fehlen,
wenn der Token die App nennt). → `{ "ok": true, ... }`

| `type` | Felder | Antwort / Wirkung |
|---|---|---|
| `state` | `state` (siehe unten) | die Wiedergabe des Hosts, bei jeder Änderung und alle paar Sekunden, solange er spielt. → `{ sessionId }` |
| `join` | `sessionId`, `mode`: `"remote"` (nur steuern) oder `"here"` (spielt mit) | fragt beim Host an. → `{ requestId, expiresIn }`. 429 mit `retryIn` für eine Minute nach einer Ablehnung; 409 voll (8 Geräte) |
| `cancelJoin` | | zieht die Anfrage zurück |
| `answer` | `requestId`, `accept` | Annehmen / Ablehnen durch den Host. → `{ accepted }` |
| `control` | `action` und ihre Felder, auf oberster Ebene | ein Tastendruck eines Mitglieds, an den Host geschickt. → `{ sent: true }`. Höchstens 30 pro 10 Sekunden (429) |
| `mode` | `mode`: `"remote"` oder `"here"` | ein Mitglied wechselt |
| `leave` | | raus aus der Session; ein Host übergibt an das nächste Mitglied |

**`state`** (die Wiedergabe des Hosts; alles optional):
`songId`, `title`, `artist`, `mix`, `duration`, `playing`, `position`,
`repeat`, `shuffle`, `contextId`, `contextName`, `ids` (die Songs dessen, was
läuft, in Reihenfolge; weglassen, wenn unverändert), `queue` (`{ contextId, currentId,
shuffle, manual, auto, used, cursor, history }`), `at` (wann `position`
gelesen wurde, in Serverzeit), `name` („Profil - Ausgabegerät“), `shared`
(false: für andere nicht gelistet), `allowVolume`, `volume` (0-1),
`crossfade` (Sekunden), `outputDelay` (ms) und die Regeln des Hosts für seine
Mitglieder, `queueOnly` und `skipVote` (siehe unten).

**`control`-Aktionen:**

| `action` | Felder |
|---|---|
| `toggle`, `play`, `pause`, `next`, `prev`, `queueClear` | |
| `seek` | `position` (Sekunden) |
| `shuffle`, `repeat` | `on` |
| `queueAdd` | `songId` |
| `queueRemove`, `queuePlay` | `part` (`"manual"` oder `"auto"`), `index` |
| `queueMove` | `part`, `from`, `to` |
| `playSong` | `songId`, `ids?`, `contextName?`, `contextId?` |
| `playPlaylist` | `playlistId` oder `name` (`"all"` / „All Songs“ geht auch); wird aus der Bibliothek ermittelt |
| `volume` | `value` (0-1); nur, wenn der Host es erlaubt (403) |
| `volumeBy` | `delta` (-1 bis 1, ausgehend vom aktuellen Wert); nur, wenn der Host es erlaubt (403) |
| `skipVote` | `on` (false zieht die Stimme zurück); nur, wo der Host Abstimmungen will (sonst 409). → `{ voted, votes, needed }`, oder `{ voted: false, skipped: true }`, wenn diese Stimme die Abstimmung entschieden hat |

**Die Regeln des Hosts** (`sessionRules` in den `features` von hello), gesetzt
in seinem `state` und den Mitgliedern als `session.rules` angezeigt
(`{ queueOnly, skipVote }`):

- `queueOnly`: Von einem Mitglied wird `control` nur für `queueAdd` (und
  `volume`, wo erlaubt) angenommen; alles andere wird mit 403 und `rule:
  "queueOnly"` beantwortet. Mit `skipVote` dazu bleiben `next` und
  `skipVote` erlaubt (die Abstimmung).
- `skipVote`: Das `next` eines Mitglieds ist seine Stimme (wie `skipVote` mit
  `on: true`) und wird auch so beantwortet. Sobald mehr als die Hälfte der
  Mitglieder den laufenden Song überspringen will (der Host zählt nicht mit:
  1 von 1, 2 von 2, 2 von 3, 3 von 4 ...), bekommt der Host `control` mit
  `action: "next"` und `args: { vote:
  { votes, needed } }`, und jedes Mitglied ein `session`-Ereignis mit `skipped:
  { votes, needed }`. `session.votes` ist `{ clients, needed }`: wer
  abgestimmt hat und wie viele Stimmen nötig sind. Stimmen gelten für den
  laufenden Song: Sie verfallen, wenn sich die `songId` des Hosts ändert, mit
  einem Mitglied, das geht (die übrigen Stimmen werden neu gezählt), und mit
  einem anderen Host. Drückt der Host selbst auf Weiter, ist das kein `control`,
  und der Song wird sofort übersprungen.

Steuerungen, die keine Mitglieder sind (`controlSession`, `controlPlayer` in
`sessions.js`), sind nicht an die Regeln gebunden.

```sh
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"client":"my-script-0001","type":"control","action":"seek","position":60}' $S/api/sessions
```

**Ereignisse auf dem Live-Kanal:**

| Ereignis | An | Daten |
|---|---|---|
| `sessions` | alle, wenn sich die Liste ändert | `{ sessions }` |
| `joinRequest` | den Host | `{ requestId, sessionId, client, profileName, device, ip, expiresIn }`, dazu `guest: true` mit `serverName` bei einem Gast von einem anderen Server |
| `joinCancelled` | den Host | `{ requestId, sessionId }`: zurückgezogen oder abgelaufen |
| `joinResult` | wer gefragt hat | `{ requestId, sessionId, ok: true, session, state }`, oder `ok: false` mit `reason`: `declined` (+ `retryIn`), `expired`, `full`, `ended`, `unshared` |
| `session` | jedes Mitglied, wenn sich Mitglieder, die Regeln des Hosts oder die Stimmen ändern | `{ session }`, mit `joined` / `left` (ein Mitglied), `hostChanged` und `vote: { by, on }` (ein Mitglied hat fürs Überspringen gestimmt oder die Stimme zurückgezogen) oder `skipped: { votes, needed }` |
| `state` | die Mitglieder | `{ sessionId, state }` |
| `control` | den Host | `{ sessionId, action, args, from: { client, profileName, device } }`; `from.alexa: true` bei Befehlen von Alexa (das eigene Profil der App: Ihr `volume` und `volumeBy` werden ausgeführt, auch wo der Host seine Lautstärke nicht freigibt) |
| `hostChanged` | den neuen Host | `{ sessionId, previous: { client, profileName, device }, reason, state, session }` |
| `left` | ein Mitglied, das draußen ist | `{ sessionId, reason }`: `left`, `dropped`, `joinedOther`, `ended`, `idle` |

Eine Beitrittsanfrage läuft nach einer Minute ab. Ein Host, dessen Live-Kanal
abbricht, übergibt nach 15 Sekunden, wenn er bis dahin nicht zurück ist. Geht
das letzte Mitglied, endet die Session.

Zu den Mitgliedern einer Session (`session.members`) können Gäste von anderen
Servern gehören (`guest: true`, `serverName`), und `session.songs` listet die
Songs, die Gäste mitgebracht haben, sobald jeder vollständig da ist: `[{ id, title, artist, mix,
duration, format, by }]`. Die Steuerungen nehmen ihre IDs wie die der
Bibliothek (`queueAdd`, `playSong`), und ein Mitglied streamt einen davon über:

### GET /api/sessions/songs/\<id\>/audio

Ein Song, den ein Gast in die Session dieser App mitgebracht hat, mit Range;
`?client=<install
id>` (und `?t=` bei Passwort) nennt die App. 404 für eine App außerhalb dieser
Session.

## Alexa

Mit `alexa` in den `features` von hello. Der Flow-Skill ist ein Custom Skill
in deinem eigenen Amazon-Konto (Entwicklungsmodus); Amazon ruft den Server
direkt auf, er braucht also eine https-Adresse im Internet (Stufe 3 oder 4).
Die Interaktionsmodelle des Skills liegen in `apps/alexa-skill/`; seine
Einrichtung steht in [alexa.md](alexa.md).

### POST /api/alexa

Amazons Anfragen für den Skill, für alle offen (kein Token). Jede wird so
geprüft, wie Amazon es verlangt: `SignatureCertChainUrl` (https,
`s3.amazonaws.com`, ein Pfad unter `/echo.api/`), ihre Zertifikatskette
(Gültigkeitsdaten, das Endzertifikat für `echo-api.amazon.com`, signiert bis
zu einem vertrauenswürdigen Root-Zertifikat), `Signature-256` über den Body
genau so, wie er gesendet wurde, und ein Zeitstempel innerhalb von 150
Sekunden. Dann die ID des Skills: Sie wird beim ersten Koppeln gelernt, danach
wird jeder andere Skill abgewiesen. 400 für alles, was durchfällt. Die Antwort
ist das JSON der Alexa-Antwort.

Was Alexa kann, sobald ein Alexa-Nutzer (oder eine Stimme, die Alexa erkennt)
mit einem Profil gekoppelt ist: Pause, Fortsetzen, Stopp, Weiter, Zurück, von
vorn, Zufallswiedergabe und Wiederholen an/aus, lauter/leiser
(`alexa.volumeStep` Punkte in `server.json`, anfangs 10), Lautstärke auf einen
Prozentwert, eine Playlist nach ihrem Namen abspielen (ungefähr abgeglichen;
die eigenen des Profils zuerst), einen Song aus der Bibliothek des Profils
nach seinem Titel, wahlweise mit Interpret (`PlaySongIntent`, Slot `song`;
ungefähr abgeglichen, bei Gleichstand der neueste; gesendet als `playSong` mit
„Alle Songs“ als Liste und `contextId` `all`), „Alle Songs“, die Favoriten
und was gerade läuft. Die Befehle gehen an die App des Profils, die gerade spielt,
sonst an die, die zuletzt gespielt hat, sonst an irgendeine verbundene
(`control` mit `from.alexa`).

### GET /api/alexa

Die gekoppelten Alexas des angemeldeten Profils (ohne Anmeldung: Standard /
Gemeinsam):

```json
{
  "links": [{ "id": "3f2a9c01b4d7", "at": 1764300000000, "voice": false }],
  "code": { "code": "4821", "expiresIn": 512 },
  "reachable": true,
  "endpoint": "https://music.example.com/api/alexa",
  "volumeStep": 10
}
```

`code`: ein Code, der darauf wartet, gesagt zu werden, oder null.
`reachable`: Stufe 3 oder 4 mit öffentlicher Adresse. `endpoint`: was du in
der Einrichtung des Skills einträgst.

### POST /api/alexa/pair

Ein neuer Code für das Profil, `{ code, expiresIn }`: 4 Ziffern, einmalig, 10
Minuten gültig; der vorige verfällt. Zu Alexa gesagt („Alexa, sag Flow
verbinde 4821“), koppelt er diesen Alexa-Nutzer (und die Person, wenn Alexa
die Stimme kennt) mit dem Profil. Nach fünf falschen Codes von einem
Alexa-Nutzer muss dieser 10 Minuten warten; dreißig falsche von irgendwem
verwerfen alle wartenden Codes.

### POST /api/alexa/unlink `{ id }` oder `{ all: true }`

Eine gekoppelte Alexa des Profils oder alle werden entfernt; die Antwort ist
wieder der Status. Ist keine Alexa mehr gekoppelt, wird auch die ID des Skills
vergessen.

## Gäste von anderen Servern

Solange der Server sie hereinlässt (Regeln unter Administration,
`guests: true`, Standard bei einem neuen Server; `guests` in den Features und
in der Antwort auf die Netzwerksuche). Eine App eines anderen Servers im
Heimnetz oder eine ohne Server tritt den Sessions dieses Servers als Gast bei.
Jede Route antwortet mit 403, wenn der Aufrufer nicht von einer privaten
Adresse kommt, und allen, solange keine Gäste hereingelassen werden. Der Token
eines Gasts kommt von `hello`, wird nur im Speicher gehalten (weg nach einem
Neustart oder nach 12 Stunden ohne Nutzung) und als `Authorization: Bearer`
oder `?gt=` (für Audio) gesendet. Höchstens 50 Gäste gleichzeitig (darüber
503). Ein Gast ist nie Host: Sind nur noch Gäste übrig, endet die Session
(`left` mit `reason: "hostLeft"`). Nichts, was ein Gast hört, wird hier
gezählt.

| Route | Body | Antwort |
|---|---|---|
| `POST /api/guest/hello` | `{ client, device, profileName, serverName }` | `{ token, id, name }`: der Token des Gasts und dieser Server |
| `GET /api/guest/sessions` | | `{ sessions }`: die geteilten, wie `/api/sessions` sie auflistet |
| `GET /api/guest/live?client=<install id>` | | der Live-Kanal des Gasts, mit den Ereignissen, die ein Mitglied bekommt |
| `POST /api/guest/session` | `{ type, ... }` | `join`, `cancelJoin`, `control`, `mode` und `leave` wie bei `/api/sessions`; alles andere 403. `playPlaylist` wird abgewiesen (403) |
| `GET /api/guest/time` | | `{ time }` |
| `GET /api/guest/library` | | während einer Session hier: `{ songs }`, die Songs dieses Servers (Namen, Album, Genre, Länge, Cover und Lautheit; nie eine Datei oder wer sie hinzugefügt hat); sonst 403 |
| `GET /api/guest/songs/<id>/audio` | | während einer Session hier: die Datei eines Songs, mit Range, ein Song der Bibliothek oder einer, den ein Gast mitgebracht hat |
| `GET /api/guest/songs/<id>/cover` | | sein Cover |
| `PUT /api/guest/songs/<id>?meta=<json>` | die Datei | einer der eigenen Songs des Gasts in seine Session (`meta`: `{ title, artist, mix, duration, format }`) → `{ id }`. Wird nur für diese Session gehalten. Höchstens 60 pro Session, je 300 MB (413) und zusammen 3 GB; `format` eins von mp3, m4a, aac, ogg, opus, flac, wav, webm (sonst 415). Zweimal gesendet: nur einmal gehalten |

## Downloads durch den Server

Nur, wenn `/api/hello` `download` aufführt (sonst 501). Der Server liest einen
Link, lädt dessen Songs im Hintergrund herunter und legt sie beiseite, bis ein
Client jeden davon abschließt (zuschneidet und benennt). Ohne `downloadQueue`
in `/api/hello` (ältere Server): ein Stapel pro Profil (ohne Profile einer für
alle). Mit `downloadQueue` darf ein Profil bis zu 20 Stapel haben, siehe
**Die Warteschlange** unten; die Routen ohne `<id>` meinen dann den ältesten
Stapel des Profils.

| Route | Body | Antwort |
|---|---|---|
| `GET /api/downloads` | | `{ batch }`, null, wenn es keinen gibt (der älteste) |
| `GET /api/downloads?queue=1` | | `{ batch, batches, queue, done }`, siehe **Die Warteschlange** |
| `POST /api/downloads` | `{ url, kind, options, cookies?, queue?, auto?, review? }` oder `{ items, name, source?, options, queue?, auto? }` | ein neuer Stapel: `{ batch }`. 409, wenn schon einer offen ist, außer mit `queue: true` |
| `DELETE /api/downloads` | | bricht den ganzen Stapel ab (den ältesten): `{ batch: null }` |
| `DELETE /api/downloads/<id>` | | bricht diesen Stapel ab, nur einen des eigenen Profils (sonst 404) |
| `/api/downloads/<id>/items/<i>/...` | | jede `items`-Route unten, für diesen Stapel |
| `POST /api/downloads/search` | `{ query, page? }` | Uploads zum Namen eines Songs, siehe unten; lädt nichts herunter |
| `POST /api/downloads/check` | `{ url, cookies? }` | „Aktualisieren“ einer Playlist (`downloadCheck`), siehe unten; lädt nichts herunter |
| `POST /api/downloads/<id>/choose` | `{ indexes }` | die ausgewählten Songs eines Stapels in `review`, siehe unten |
| `GET /api/downloads/items/<i>/peaks` | | `{ peaks }` eines Songs in `ready` |
| `GET /api/downloads/items/<i>/audio` | | die vorbereitete Datei, mit `Range` (und `?t=`) |
| `GET /api/downloads/items/<i>/cover` | | das gefundene Cover (`?v=` ist das `cover` des Eintrags); 404, wenn keins da ist |
| `POST /api/downloads/items/<i>/finish` | siehe unten | in der Bibliothek gespeichert: `{ song, batch, playlistId, rev }` |
| `POST /api/downloads/items/<i>/retry` | | einen Song in `failed` noch einmal versuchen: `{ batch }` |
| `DELETE /api/downloads/items/<i>` | | einen Song verwerfen: `{ batch }` |

**Starten:** `url` ist ein http(s)-Link ins Internet oder ein `spotify:`-Link
(nie dieser Rechner oder das Heimnetz: 400). `kind`: `"song"` (nur dieser
eine, auch bei einem Link in eine Playlist hinein) oder `"list"`. `options`:
`{ alwaysMp3, quality (64-320, default 192), keepMp3 }`. `cookies`: der Text
einer Cookie-Datei im Netscape-Format, für Seiten, die einen angemeldeten
Besucher verlangen; nur die Zeilen der Seite des Links bleiben erhalten. Oder,
für Uploads aus einer Suche: `items`, bis zu 50 `{ url, title, duration }`
(jeweils ein solcher Link), und `name` (die Suchwörter): Der Stapel ist sofort
`ready`, seine `source` ist `{ url: "", name, kind: "search" }`, und es
entsteht keine Playlist, außer ein Abschließen verlangt eine.

**Die Warteschlange** (nur mit `downloadQueue` in `/api/hello`): Die Stapel
aller Profile kommen abwechselnd dran, der älteste zuerst. Ein neuer Stapel
ist `queued`, solange ein anderer an der Reihe ist (er wird gelesen oder hat
noch Songs, die auf den Download warten), und startet, sobald dessen letzter
Song begonnen hat. Ein Stapel, dessen Songs alle da sind, wartet auf das
Abschließen durch seinen Client, ohne die anderen aufzuhalten. `batch.place`
ist sein Platz in der Warteschlange (1: als Nächstes, 0: wartet nicht), und
`batch.peek` sein Name und seine Songanzahl, sofort gelesen (auch bei einem
Stapel, der gleich gelesen wird, während das vollständige Lesen weiterläuft):
`{ name, count, single, sourceTotal }` oder `{ error }` (das vollständige
Lesen gehört weiterhin zu seiner Runde). `GET ?queue=1` ergänzt `batches` (die
eigenen des Profils, der älteste zuerst), `queue` (die Stapel aller Profile,
die noch warten oder herunterladen, in ihrer Reihenfolge: `{ id, own,
profileName, name, count, url, single, state ("queued", "listing" or
"downloading"), place, createdAt }`; nur `own`-Stapel lassen sich abbrechen
oder ansehen) und `done`. Ein Client aus der Zeit vor der Warteschlange sieht
einen `queued`-Stapel als `listing`, mit „Waiting for its turn“ als
Fortschritt. `auto: { complete, finish }` (im Client „Song-Abfrage automatisch
annehmen (Alle laden)“ und „‚Alle abschließen‘ automatisieren“; `finish` nur
mit `complete`): Mit `complete` wird ein einzelner Song übersprungen, den die
Bibliothek schon hat. Mit `finish` speichert der Stapel jeden Song so, wie er
kam, sobald alle da sind (nicht zugeschnitten, mit den gelesenen Namen), in
eine Playlist, die nach der Liste benannt ist (die eigene Playlist des Profils
mit diesem Namen, falls es eine hat; die Songs der Liste, die die Bibliothek
schon hat, kommen auch hinein), einen einzelnen Song nur in „Alle Songs“, und
endet. `done` ist das, was solche Stapel in den letzten 10 Minuten erledigt
haben: `[{ id, name, url, single, at, saved, added, failed: [{ title, reason
}], playlistId, skipped?, existing? }]`.

**Songs auswählen** (nur mit `downloadReview` in `/api/hello`): Ein neuer
Stapel mit `review: true` (im Client ist „Song-Abfrage automatisch annehmen“
nicht angehakt; ignoriert mit `auto.complete`, bei einem einzelnen Song und
bei `items`) ist nach dem Lesen seiner Liste `review` statt `ready`: Noch wird
nichts heruntergeladen, und wie ein Stapel, der aufs Abschließen wartet, hält
er niemanden auf. Seine Einträge tragen dann `status` (`"ok"`, `"notfound"`
oder `"unavailable"`) und `match` (der Upload, dem ein Song von Spotify,
Deezer oder Amazon Music zugeordnet wurde: `{ id, url, site, title, channel,
duration, quality }`, oder null), für die Checkliste des Clients.
`POST /api/downloads/:id/choose { indexes }` schickt die angehakten Songs
(`queued`-Songs zum Herunterladen, `library`-Songs zum Hinzufügen zur
Playlist): Die anderen fliegen aus dem Stapel, der dann `ready` ist und sie
herunterlädt, wenn er an der Reihe ist (`{ batch }`; 400, wenn keiner seiner
Songs dabei ist, 409, wenn er nicht in `review` ist). Abbrechen geht wie bei
jedem Stapel mit `DELETE /api/downloads/:id`.

**Mehrere Links auf einmal:** `url` darf beliebig viele Links enthalten,
durch Kommas getrennt
(`"https://open.spotify.com/album/a, https://www.youtube.com/playlist?list=b"`;
Leerzeichen drumherum zählen nicht), von beliebigen Seiten, jeder so geprüft
wie ein einzelner Link. Sie werden nacheinander als eine Liste gelesen
(`kind` ist dann immer `list`): `source.url` des Stapels sind wieder alle
(`a, b`), sein `name` der Name der Liste des ersten Links, und jeder
gespeicherte Song behält den Link, in dem er gefunden wurde, als
`sourcePlaylistUrl` (die erstellte Playlist behält alle als Quelle, sodass ihr
„Aktualisieren“ sie alle zusammen liest). Ein Song, den ein früherer Link
schon aufgeführt hat, wird ausgelassen. Ein Link, der sich nicht lesen lässt,
wird übersprungen (sein Eintrag in `links` hat ein `error`); nur wenn sich
keiner lesen lässt, schlägt der Stapel fehl. „Aktualisieren“ einer Playlist
(`POST /api/downloads/check`) nimmt denselben Text und beantwortet jeden
Eintrag mit seiner `listUrl`; schick diese in den `items` des Stapels mit den
angehakten Songs zurück.

**„Aktualisieren“ einer Playlist** (nur mit `downloadCheck` in
`/api/hello`): `POST /api/downloads/check` liest den Link einer Playlist, die
von dort importiert wurde, ohne einen Stapel anzulegen und ohne etwas
herunterzuladen. → `{ listing }`: `{ single: true }`, wenn der Link jetzt ein
einzelner Song ist, sonst `{ name, source, sourceUrl, truncated, sourceTotal,
unreadable, links?, items }`, die Einträge so, wie ein Stapel sie auflistet
(`existing`: der Song der Bibliothek mit derselben Quelle). Der Client zeigt,
was neu ist, und schickt die ausgewählten Songs als neuen Stapel:
`{ items, name, source }`. Eine neuere Prüfung desselben Links durch dasselbe
Profil stoppt diese (409); 502, wenn sich der Link nicht lesen lässt.

**Nach Namen suchen** (nur mit `search` in `/api/hello`): `query` ist der Name
eines Songs, wie er eingetippt wurde (`"Linkin Park - Numb"`, „Interpret -
Titel“ wird am Bindestrich getrennt; höchstens 200 Zeichen, sonst 400). `page`
(Standard 0) gibt an, wie oft nach mehr gefragt wurde: 0 sucht auf YouTube und
YouTube Music, 1 auf SoundCloud, Bandcamp und im Internet Archive, ab 2 in
YouTubes Ergebnissen weiter unten (11-20, 21-30 ...; nichts nach Seite 10).
Eine Seite kann Uploads einer früheren wiederholen. Das dauert ein paar
Sekunden (bis zu 90; dann 504); eine neuere Suche desselben Profils stoppt
diese (409). Es wird nichts heruntergeladen: Schick die `url` des gewählten
Uploads als neuen Stapel mit `kind: "song"`, oder mehrere als `items`.

```json
{
  "query": "Linkin Park - Numb", "artist": "Linkin Park", "title": "Numb", "page": 0,
  "results": [{
    "id": "...", "title": "Numb", "channel": "Linkin Park", "duration": 187, "album": "Meteora",
    "site": "YouTube", "url": "https://www.youtube.com/watch?v=...", "key": "youtube:...",
    "quality": "good", "versions": [], "existing": null
  }]
}
```

- `results`: die besten zuerst, höchstens 8 (10 auf YouTubes weiteren
  Seiten). `quality`: `good` (der Song selbst, vom Künstler oder von YouTube
  Music), `shaky` oder `none`. `versions`: Wörter im Titel, die ihn zu einer
  anderen Version machen und nicht eingetippt wurden (`live`, `lyrics`,
  `remix` ...). `existing`: der Song der Bibliothek aus genau diesem Upload,
  oder null. `album` nur bei Songs von YouTube Music.

**Der Stapel:**

```json
{
  "id": "...", "state": "ready", "error": "",
  "source": { "url": "...", "name": "Road trip", "kind": "spotify" },
  "single": false, "truncated": false, "sourceTotal": 0, "unreadable": 0, "links": null,
  "options": { "alwaysMp3": false, "quality": 192, "keepMp3": true },
  "cookies": false, "playlistId": null, "createdAt": 0, "expiresAt": 0,
  "progress": null,
  "items": [{
    "index": 0, "title": "...", "duration": 245, "url": "...", "state": "ready", "error": "",
    "meta": { "artist": "...", "title": "...", "mix": "" }, "artistFromChannel": false,
    "existing": null, "summary": "...", "cover": "<version>", "progress": null
  }]
}
```

- `state` des Stapels: `listing` (der Link wird gelesen; frag regelmäßig
  nach, `progress` ist solange `{ frac, text }`), `ready`, `failed` (`error`;
  brich ihn ab). `source.kind` ist die Seite des Links (`youtube`, `spotify`,
  ...), `name` der Name der Liste.
- `state` eines Eintrags: `queued`, `downloading` (mit
  `progress: { frac, text }`), `converting`, `ready`, `failed` (`error`),
  `library` (die Bibliothek hat ihn schon; `existing` sagt, welchen),
  `saving`, `saved`, `added`, `discarded`.
- `truncated`: `false`, oder warum die Liste gekürzt ist: `spotify` (die
  Spotify-Seite zeigt nur die ersten 100 Songs), `amazon`, `mix` (die ersten
  50 eines YouTube-Mix), `server` (mehr als 500). `sourceTotal`: wie viele
  Songs die Liste dort hat, wo sie herkommt (eine Spotify-Playlist), wenn es
  mehr sind als aufgelistet, sonst 0. `unreadable`: wie viele Songs der Liste
  yt-dlp gar nicht lesen konnte (geschützt, gelöscht, für den Server nicht
  verfügbar) und in `items` ausgelassen hat; die Apps zeigen das über der
  Checkliste an. Bei mehreren Links: `links` (sonst null) ist das, was jeder
  geliefert hat, `[{ url, name, songs, listed, truncated, sourceTotal,
  single?, error? }]` (`songs` die übernommenen, `listed` die, die der Link
  hatte, vor Abzug derer, die schon ein früherer Link hatte), und `truncated`
  ist `links`, wenn einer fehlgeschlagen ist oder gekürzt wurde (`server` über
  500).
- Höchstens 500 Songs pro Stapel. Ein Stapel, den sich 30 Tage lang niemand
  ansieht, wird verworfen.

**Einen Song abschließen** (nur in `ready`):

```json
{
  "meta": { "artist": "Daft Punk", "title": "Veridis Quo", "mix": "" },
  "start": 0, "end": 245,
  "playlistIds": [],
  "playlist": { "name": "Road trip", "mergeInto": null },
  "existing": [3, 7]
}
```

- `start`/`end`: der Zuschnitt in Sekunden. `title` ist Pflicht.
- `playlist`: die eigene Playlist des Stapels, angelegt durch den ersten
  abgeschlossenen Song (`mergeInto`: die ID einer bestehenden Playlist, die
  stattdessen genutzt wird); null für keine.
- `existing`: Indizes von `library`-Einträgen, die in dieselben Playlists
  kommen.
- `batch` in der Antwort ist null, sobald jeder Song erledigt ist.

## Den Server finden (UDP)

Aus, außer der Server wurde mit `--discovery` gestartet. Ein Client sendet
dieses Datagramm als Broadcast an UDP-Port 7878 (immer 7878, egal welchen Port
der Server hat):

```json
{"app":"flow-discover","v":1}
```

Jeder Server, der es empfängt, antwortet direkt dem Absender:

```json
{"app":"flow-server","id":"<server id>","name":"Flow Server","port":7878,"protocol":2}
```

Die Antwort enthält außerdem `"guests": true`, solange der Server Gäste von
anderen Servern in seine Sessions lässt.

Nur Anfragen von einer privaten Adresse werden beantwortet, höchstens 30-mal
pro Minute je Absender. Schick die Frage ein paar Mal (Datagramme gehen
verloren) und sammle ein paar Sekunden lang Antworten.
