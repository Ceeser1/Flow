# Flow Server API

Everything a Flow Server answers, and how to call it. This is a reference for
developers: the Flow apps use exactly these routes, and a script, a test tool
or another client can use them the same way. The code is in
`apps/linux-server/src/http.js` (routes), `sessions.js`, `downloads.js`,
`live.js` and `packages/core/src/commands.js`.

A client should not go by the server's version number. It checks
`features` in [`GET /api/hello`](#get-apihello) for what the server can do.

Contents: [Basics](#basics) · [Signing in](#signing-in) ·
[Server info](#server-info) · [Pairing](#pairing-qr-codes) · [Library](#library) ·
[Commands](#commands) · [Songs](#songs) · [Profiles](#profiles) ·
[Administration](#administration) · [Internet Radio](#internet-radio) ·
[Live channel](#live-channel) · [Active Sessions](#active-sessions) ·
[Alexa](#alexa) · [Guests from other servers](#guests-from-other-servers) ·
[Downloads by the server](#downloads-by-the-server) ·
[Finding the server (UDP)](#finding-the-server-udp)

## Basics

- **Address:** `http://<server>:7878` on the home network or Tailscale (7878
  is the default port, `--port` changes it). At level 3 or 4 also the https
  address in front of it, which may have a path (`https://example.com/flow`);
  the routes below go after it.
- **Format:** requests and answers are JSON (`Content-Type: application/json`),
  except song files, covers and the live channel. A JSON body may be at most
  8 MB. A trailing `/` on a path is ignored.
- **HEAD** works wherever GET does.
- **CORS:** every answer allows any origin, the methods GET, HEAD, POST, PUT,
  DELETE, OPTIONS and the headers `Authorization`, `Content-Type`, `Range`.
  An OPTIONS request gets 204.
- **Errors:** a status code and `{ "error": "<message fit to show the user>" }`,
  sometimes with more fields (`retryIn` for a declined session join). Common
  codes: 400 bad request, 401 password needed or session ended, 403 not
  allowed (or the server refuses this kind of connection at all, see
  [Signing in](#signing-in)), 404 not found, 409 conflict with the current
  state, 413 too large, 415 wrong file type, 429 too many tries, 501 feature
  off, 503 too many apps connected.
- **Ids:** song, playlist and profile ids are 1-64 characters of
  `A-Z a-z 0-9 _ -`. An app's install id (`client`) is 8-64 of the same; each
  Flow install makes one for itself and keeps it.
- **`rev`:** the library's revision, a number that goes up with every change.
  Many answers carry it so an app knows whether to fetch the library again.

### Example

```sh
S=http://192.168.1.50:7878
curl $S/api/hello
TOKEN=$(curl -s -X POST $S/api/login -H 'Content-Type: application/json' \
  -d '{"password":"secret","device":"My script","client":"my-script-0001"}' | jq -r .token)
curl -H "Authorization: Bearer $TOKEN" $S/api/library | jq '.library.songs | length'
```

## Signing in

**Without a server password** every route is open; no token is needed (one
is only used to say which profile a request is for).

**With a password**, every route except `/api/hello`, `/api/check` and
`/api/login` needs a token:

- the header `Authorization: Bearer <token>`, or
- `?t=<token>` in the address (for audio and covers in an `<audio>` or
  `<img>` element, which cannot send headers).

### POST /api/login

```json
{ "password": "secret", "device": "Living room PC", "client": "a1b2c3d4e5f6" }
```

→ `{ "token": "..." }`

- `device`: a name for the device, shown by `flow-server devices` (at most
  80 characters; the caller's address when left out).
- `client`: the app's install id, optional. With it, signing in again
  replaces only this app's old token, so two PCs of the same name don't sign
  each other out.
- 401 `Wrong password.` / `This server needs its password.`
- 429 after wrong tries: each wrong one from the same address waits twice as
  long as the one before (1 s, 2 s, 4 s ... up to 5 minutes); after 30 wrong
  ones within 10 minutes from anywhere, everyone waits.

`flow-server set-password` signs every device out: their tokens stop working
at once.

### Levels 3 and 4 (reachable from the internet)

- A token is a **session**: it ends after 30 minutes without a request, after
  24 hours in all, or when the server restarts. Then every request gets 401
  until the client sends the password to `/api/login` again. `/api/hello`
  says `"session": true`, so a client should sign in with the password each
  time it starts rather than reuse a saved token.
- The **home network needs no password** there (a private address, connected
  directly or through a proxy that passes on `X-Forwarded-For`).
  `/api/hello` then says `"password": false`.
- Without a strong password, nobody from outside gets past `/api/hello`
  (403).

### Requests that get no answer (403)

At any level: plain http straight from a public address, and plain http
through a proxy from outside. At level 1 and 2: anything a proxy passes on
from outside.

## Server info

### GET /api/hello

Open to anyone (only the refusals above apply).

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

- `features`: what this server can do (table below). A client checks for a
  feature before it uses the routes or fields that belong to it.
- `password`: whether this caller has to sign in.
- `tailscale`: only at level 2 and up, only to callers on a private network
  that did not come through a proxy.
- `publicUrl`: only at level 3 and 4.
- `session`: only at level 3 and 4, away from home.

**Features**

Always there:

| Feature | Means |
|---|---|
| `profiles` | [Profiles](#profiles) |
| `admin` | the [Administration](#administration) routes |
| `pin` | a profile changes its own PIN: `POST /api/profiles/pin` |
| `statistics` | the Statistics totals: `GET /api/statistics` |
| `radioStats` | Internet Radio listens are counted in the Statistics: the `recordRadioListen` command, `statistics.radio` |
| `smartPlaylists` | a playlist's `rules` are kept (see [Commands](#commands)) |
| `pair` | pairing codes for QR codes, see [Pairing](#pairing-qr-codes) |
| `playlistGroups` | playlist groups: their commands, `groups` in the library |
| `followedInGroups` | followed playlists in groups too: a group's `followed` |
| `sharedGroups` | groups shared and followed: a group's `shared`; `sharedGroups`, `groupFollows` and `groupSkips` in the library |
| `multiGroups` | a playlist in several groups: its `groups`, `addPlaylistToGroup`, `removePlaylistFromGroup` |
| `radioFavs` | each profile's Favourite Radios: `radioFavs` in the library, `setRadioFavourite`, `renameRadio` |
| `radioRelay` | Internet Radio played through the server, see [Internet Radio](#internet-radio) |
| `collabPlaylists` | collaborative playlists, see [Commands](#commands) |

Only when the server can do it:

| Feature | When | Means |
|---|---|---|
| `download`, `search`, `downloadCheck`, `downloadQueue`, `downloadReview` | yt-dlp and ffmpeg are there, and downloads are not turned off | [Downloads by the server](#downloads-by-the-server): batches, searching by a song's name, a playlist's Update, the queue, choosing the songs |
| `downloadsLive` | with `download` | the live channel's `downloads` event, see [Live channel](#live-channel) |
| `sessions`, `sessionRules` | always on a running server | [Active Sessions](#active-sessions), and a host's rules ("queue only", votes to skip) |
| `trim` | ffmpeg is there | `POST /api/songs/<id>/trim` |
| `lyrics`, `ownLyrics`, `lyricsSync` | always on a running server | `GET` and `PUT /api/songs/<id>/lyrics`, `GET` and `POST /api/lyrics` |
| `guests` | an admin lets guests from other servers in | [Guests from other servers](#guests-from-other-servers) |
| `alexa` | always on a running server | [Alexa](#alexa) |

### GET /api/check

Open to anyone. What the server made of this request, for `flow-server
doctor`:

```json
{ "proxied": true, "trusted": true, "ip": "203.0.113.7", "proto": "https", "level": 3, "locked": null }
```

`locked`: why nobody from outside is let in (no strong password), else null.

### GET /api/time

→ `{ "time": 1760270000000 }`: the server's clock in ms, for playing in step
with other devices.

## Pairing (QR codes)

With `pair` in the features. An app shares the server as a QR code, a
`flow://connect` link with the server's `id`, `name`, `home` and `remote`
address and, when the server has a password, a one-time `code` in its place:

| Route | Body | Answer |
|---|---|---|
| `POST /api/pair` | `{ password }` | `{ code, expiresIn }`: the password kept in memory for 10 minutes under the code (`code: ""` without a server password); 403 for a wrong password |
| `POST /api/pair/redeem` | `{ code }` | open to anyone: `{ password }`, once; 404 for a code used or too old. Wrong codes wait as wrong passwords do |

## Library

In protocol 2 the library travels as what changed: the server keeps
a revision (`rev`) that moves with every change an app shows (a song's
names, a playlist, a follow, a profile's name), never with a listen. An app
keeps a copy, asks for what changed since its `rev`, and gets the rest
pushed on its [live channel](#live-channel). The stats of the songs travel
apart (`GET /api/stats`), the Statistics totals and the playlists others
share only when an app shows them. Songs or playlists gone are remembered for
30 days; an app further back than that gets everything again.

### GET /api/library

Query: `since=<rev>` and `as=<profile id>` (both optional).

- 204 with no body when nothing changed since `since` for the profile this
  token is signed in to, and `as` is that profile (empty for none).
- Without `since`, with one too old (or unknown), or with another `as`
  (the app switched profiles): everything, as one library.

```json
{
  "rev": 412,
  "full": true,
  "library": { "songs": [...], "playlists": [...], "groups": [...], "follows": [...], "groupFollows": [...], "groupSkips": {...}, "sharedPlaylists": [...], "sharedGroups": [...], "radioFavs": [...], "profileNames": {...}, "ignoredFiles": [] },
  "profile": { "id": "9f3a1c0b7e2d", "name": "Sam", "pin": false, "createdAt": 1760270000000, "admin": false, "master": false },
  "rules": { "createProfiles": true, "songDelete": "anyone" }
}
```

- Otherwise what changed since `since`:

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

`songs` and `playlists` hold the whole of each one that changed (or is new);
`follows`, `groupFollows`, `groupSkips`, `groups`, `sharedGroups`,
`radioFavs` and `profileNames` come only when they changed (`groups`
and `radioFavs` whole, all of this
profile's; `sharedGroups` whole, all the others share with it). `profile` is null
without one. `rules`: the admins' rules as they touch this caller:
whether it may make profiles, and `songDelete` `"owner"` when only who added
a song (and the admins) may delete it for everyone. Answers over 1 KB come
gzipped to a caller that sends `Accept-Encoding: gzip`.

| Field | |
|---|---|
| `songs` | `[{ id, file, title, artist, mix, album, genre, subGenre, infoLooked, duration, format, sourceUrl, sourceKey, sourcePlaylistUrl, addedAt, addedBy, loudness, cover, cut, lyrics? }]`. `file` is relative to the music folder. No stats or stars: those are each profile's own (`GET /api/stats`, Favourites) |
| `playlists` | `[{ id, name, createdAt, entries: [{ songId, addedAt }], source, shared, rules, favourites?, groups? }]`, this profile's own, its Favourites among them. `groups`: the ids of the playlist groups it is in, several at once, left out while it is in none |
| `groups` | this profile's playlist groups, folders of playlists: `[{ id, name, createdAt, followed? }]`. A group may be empty. `followed`: the ids of the playlists this profile follows that it put into the group (another profile's playlist has no `groups` of the follower's); in several groups too, gone when unfollowed or when its owner no longer shares it. `shared`: `true` while the other profiles see the group |
| `sharedPlaylists` | the playlists of others this profile follows, with their songs: `{ id, name, createdAt, entries, ownerId, ownerName, favourites? }`; also those in the groups it follows, but those it unfollowed there (the others: `GET /api/shared`) |
| `follows` | ids of the shared playlists this profile follows |
| `radioFavs` | this profile's Favourite Radios, the newest first: `[{ id, name, url, favicon, homepage, country, countryCode, tags, codec, bitrate, own, listedName? }]` (`id`: radio-browser.info's station id, or `url:<address>` for one added by its address, `own: true`); `listedName` while it has a name of its own (the name it came with) |
| `sharedGroups` | the groups the other profiles share with this one: `[{ id, name, createdAt, ownerId, ownerName, playlists }]`; `playlists`: the ids of the shared playlists in it (the owner's, and those the owner follows that are still shared) |
| `groupFollows` | ids of the shared groups this profile follows (a follow waits while the group is not shared, and goes when it is deleted) |
| `groupSkips` | `{ [groupId]: [playlistId] }`, the playlists this profile unfollowed inside a group it follows: for that group only |
| `profileNames` | `{ [profileId]: name }`, for the songs' `addedBy` (`"default"`: Default / Shared) |

- `cover`: the cover's version (see [covers](#get-apisongsidcover)), `"-"`
  when none was found, null when not looked for yet.
- `lyrics`: the stamp of the lyrics the server keeps for the song
  (found or not), left out while it keeps none. It changes when they do, so
  an app keeps a copy and asks for a song's lyrics only when its stamp is
  not the copy's.
- "All Songs" is not stored: all songs. Favourites are a playlist of
  each owner's own (`favourites: true`, id `fav-<profile id>`, `fav-default`
  for the Default / Shared): shared, followed and downloaded like any other,
  but never renamed, deleted, given rules or given to another owner. Star a
  song with `setFavourite` or by adding it to that list; others see it as
  "Sam's Favorites".

### GET /api/stats

Query: `since=<stats rev>` (optional). The signed-in profile's songs' stats,
with a revision of their own that moves with every listen it counts:

```json
{ "rev": 88, "full": false, "from": 86, "songs": { "s1": { "plays": 4, "stops": 0, "skips": 1, "sessions": 5, "listened": 1210, "lastPlayedAt": 1760270000000 } }, "playlistListened": { "p1": 3600 } }
```

Without `since` (or too old): all songs that have any (`full: true`).
`playlistListened` (seconds listened per list: `{ [playlistId | "all" |
"favourites" | "smart:..."]: seconds }`) comes when it changed.

### GET /api/statistics

→ `{ "statistics": { since, seconds, listens, months, days, sessions, run, late, longest, radio }, "srev": 88 }`:
the signed-in profile's Statistics totals, for when an app shows them.
`since`: when they started; `listens`: listens of 30 seconds or more. They
only grow: deleting songs does not lower them. `srev`: the stats revision
they are at. `statistics` is null for a profile that has none yet.

`radio` (`radioStats`): Internet Radio, counted apart from the songs:
`{ seconds, listens, months, days, stations }`, `months` and `days` the
seconds per `"YYYY-MM"` and `"YYYY-MM-DD"`, `stations` `{ [key]: { name,
seconds, listens } }` for the most heard stations.

### GET /api/shared

→ `{ "playlists": [{ id, name, createdAt, ownerId, ownerName, favourites?, songCount, seconds }] }`:
the playlists the others share with this profile, by their details only.

### GET /api/shared/\<id\>

→ `{ "playlist": { id, name, createdAt, entries, ownerId, ownerName, favourites? } }`:
one of them with its songs (404 when it is no longer shared). One the profile
follows comes with the library and stays in step there instead.

### POST /api/rescan

Looks through the music folder now (it also does every five minutes).
→ `{ "added": 2, "removed": 0, "moved": 1, "rev": 413 }`

## Commands

### POST /api/commands

Every change to the library (except uploads, trims and covers) is a command.
Send up to 5000 at once:

```json
{
  "commands": [
    { "cid": "c-001", "at": 1760270000000, "type": "createPlaylist", "playlistId": "p-roadtrip", "name": "Road trip" },
    { "cid": "c-002", "at": 1760270000500, "type": "addSongsToPlaylist", "playlistId": "p-roadtrip", "songIds": ["s1", "s2"] }
  ]
}
```

→ `{ "rev": 414, "srev": 88, "results": [{ "cid": "c-001", "ok": true, "value": "p-roadtrip" }, { "cid": "c-002", "ok": true }] }`

With the copy's revisions in the body (`"rev": 412, "srev": 87`) the
answer also carries what changed since: `changes` (as `GET
/api/library?since=`) and `stats` (as `GET /api/stats?since=`). With the
app's `client` id too, its live channel does not send those again.

- `cid`: unique per command. A command sent twice (its answer got lost)
  counts once; the second gets `skipped: "repeat"`.
- `at`: when the change was made (ms; now when left out). The last change
  wins: a command older than the last change to the same thing is skipped
  (`"stale"`). A delete always wins.
- Commands act on the signed-in profile: its playlists, favourites and stats.
  A song's names (`editSong`) and deleting a song are for everyone.
- Each result is `{ cid, ok: true }`, maybe with `value` (a new id),
  `skipped` (`repeat`, `stale`, `gone`: the song or playlist no longer exists,
  `exists`, `known`) or `deletedSongs`; or `{ cid, ok: false, error }`. One
  command failing does not stop the others.

| `type` | Arguments | Does |
|---|---|---|
| `createPlaylist` | `playlistId`, `name`, `source?`, `rules?` | a new playlist with the id the client chose; a name taken already gets " (2)". `value`: its id. With `rules` a smart playlist |
| `setPlaylistRules` | `playlistId`, `rules` | a smart playlist's rules changed (`null`: none) |
| `renamePlaylist` | `playlistId`, `name` | |
| `deletePlaylist` | `playlistId`, `deleteSongs?` | with `deleteSongs: true` also the songs no other playlist or favourite of any profile has (`deletedSongs` lists them) |
| `setPlaylistSource` | `playlistId`, `source: { url, kind }` | the link a playlist was imported from |
| `setPlaylistShared` | `playlistId`, `shared` | other profiles may see and follow it |
| `followPlaylist` / `unfollowPlaylist` | `playlistId` | another profile's shared playlist |
| `setPlaylistCollab` | `playlistId`, `on` | `collabPlaylists`: the owner's shared playlist a collaboration or not (off keeps its members and requests, without their rights). Not Favourites or a smart playlist; never from the Default / Shared (`ok: false`); not shared: `ok: false` |
| `requestCollab` | `playlistId`, `on` | asks to join another profile's collaboration (`on: false`: takes the request back). Not from the Default / Shared |
| `answerCollab` | `playlistId`, `profileId`, `approve` | the owner: a request approved (the profile follows the playlist at once) or declined |
| `removeCollaborator` | `playlistId`, `profileId` | the owner: a member out; it keeps following |
| `leaveCollab` | `playlistId` | a member leaves another profile's collaboration; it keeps following |
| `createGroup` | `groupId`, `name` | a new playlist group with the id the client chose; a name taken already gets " (2)". `value`: its id |
| `renameGroup` | `groupId`, `name` | |
| `deleteGroup` | `groupId` | the group goes, its playlists stay (in no group). Always wins, like a delete of a playlist |
| `addPlaylistToGroup` / `removePlaylistFromGroup` | `playlistId`, `groupId` | `multiGroups`: into one more group, or out of one, its other groups kept; own or followed playlists as for `setPlaylistGroup`; into a shared group an own one is shared too |
| `setRadioFavourite` | `station`, `on`, `index?` | `radioFavs`: a station into this profile's Favourite Radios (first, or at `index`: an Undo) or out of them (`on: false`); one already in keeps its place and name |
| `renameRadio` | `stationId`, `name` | a favourite station's own name; `""` gives it back the one it came with. `skipped: "gone"` when it is no favourite |
| `setPlaylistGroup` | `playlistId`, `groupId` | the playlist into that group only (out of every other), or `""` out of all; `skipped: "gone"` when the group or the playlist is no longer there. Not Favourites. Also a playlist this profile follows (kept in the group's `followed`); one not followed is `skipped: "gone"`, so an app follows it first (`followPlaylist`, then this, in one batch) |
| `setGroupShared` | `groupId`, `shared` | the other profiles see the group (with its shared playlists) and can follow it. Shared, every playlist of the owner's in it is shared too (not a smart one), and one put into it later; no longer shared, they stay shared |
| `followGroup` / `unfollowGroup` | `groupId` | another profile's shared group; its playlists come with their songs as followed ones do, without being in `follows`. Not one's own |
| `setGroupPlaylistFollowed` | `groupId`, `playlistId`, `on` | a playlist followed or not inside a group this profile follows, for that group only (`groupSkips`); `skipped: "gone"` when the group is not followed |
| `addSongToPlaylists` | `songId`, `playlistIds` | one song into several playlists |
| `addSongsToPlaylist` | `playlistId`, `songIds` | several songs into one playlist |
| `removeFromPlaylist` | `playlistId`, `songId` | |
| `deleteSong` | `songId` | for everyone; the file goes to `.flow-trash` for 30 days, the song with it (an admin can restore it). With the rule `songDelete: "owner"` only the profile that added it and the admins may (`ok: false` with the reason otherwise; `deletePlaylist` then keeps those songs) |
| `editSong` | `songId`, `artist`, `title`, `mix` | new names (title required); the file is renamed and its tags rewritten |
| `setFavourite` | `songId`, `on` | into the profile's Favourites playlist, or out of it |
| `setLoudness` | `songId`, `loudness` | the measured loudness, for Equalize volume |
| `setDuration` | `songId`, `duration` | only when the server doesn't know the length (`skipped: "known"` otherwise) |
| `recordListen` | `songId`, `listened`, `duration`, `contextId?`, `tz?`, `jamMember?` | a listen: `listened` seconds heard of `duration`; counted into the profile's stats, `listening` and `statistics`. `tz`: the app's `Date.getTimezoneOffset()`, for the day and hour it was heard (the server's own without it). From a profile it counts for the Default / Shared too (its stats and `statistics`), unless `jamMember: true` (the app was a member of a Jam, whose host's listen counts there); a Jam member on the Default counts nowhere (`skipped: "jam"`) |
| `recordAwayListen` | `listened`, `duration`, `tz?` | a listen to a song of another server's session (as a guest there): counted in the profile's `statistics` only, not for any song |
| `recordRadioListen` | `station`, `name`, `listened`, `tz?`, `listen?` | `radioStats`: a piece of Internet Radio heard, `listened` seconds of the station `station` (its id) named `name`; with `listen: true` it also counts as one listen of that station. Counted in `statistics.radio` only |

`trimSong` and `addSong` are commands the apps apply to their own copy only
(a trim or an upload shown before the server has it). The server does not
take them as commands, only through [`POST /api/songs/<id>/trim`](#post-apisongsidtrim) and
[the upload](#put-apisongsidmetajson).

The three playlist commands `addSongToPlaylists`, `addSongsToPlaylist` and
`removeFromPlaylist` also work on another profile's playlist this profile is a
member of while it is shared and its collaboration on: the server
puts the change into the owner's playlist, each new entry with `addedBy`
(the profile), and counts each profile's songs added and removed in the
playlist's `collab.counts`. The owner's own playlist carries `collab: { on,
members, requests, counts }`; another profile sees its part on the shared
row (`GET /api/shared`, `sharedPlaylists`): `collab: { on, me }` (`me`:
`member`, `requested` or `""`), and a member also `members: [{ id, added,
removed }]`, the owner first.

A smart playlist's `rules` are `{ match: "all" | "any", conditions,
sort, limit }`. Each condition is `{ field, op, value }`: `artist`, `title`,
`album`, `genre`, `info` or `mix` with `contains`, `notContains`, `is`,
`isNot` or `startsWith` and a text; `added` or `lastPlayed` with `within` or
`notWithin` and a number of days; `length` (minutes), `plays` or
`fullListens` with `gt` or `lt` and a number; `favourite` with `is` and
`true` or `false`. At most 12; others are dropped. `sort` is `added`,
`title`, `artist`, `plays`, `lastPlayed` or `length`, `limit` at most 5000
songs (0: no limit). The server only keeps the rules: each app works out the
songs from its own library and stats. Songs cannot be added to such a
playlist or taken out by hand, and it cannot be shared.

## Songs

`<id>` is a song's id from the library.

### PUT /api/songs/\<id\>?meta=\<json\>

Uploads a song. The body is the audio file itself (at most 2 GB), `meta` the
song's details as URL-encoded JSON:

| `meta` field | |
|---|---|
| `format` | required: `mp3`, `m4a`, `aac`, `opus`, `ogg`, `oga`, `flac` or `wav` (else 415) |
| `artist`, `title`, `mix` | the names (`title` defaults to "Untitled") |
| `duration` | seconds |
| `sourceUrl`, `sourceKey`, `sourcePlaylistUrl` | where it was downloaded from |
| `addedAt`, `favouriteAt`, `stats`, `loudness`, `cut` | carried over from the app |
| `playlistIds` | the profile's playlists to put it into |
| `onExisting` | `"new"`: take it even if the server has it already |
| `convert` | `{ "alwaysMp3", "quality", "keepMp3" }`: the app's "Upload songs to the server as MP3" choice (the phones send it). With `alwaysMp3` the server converts the song into MP3 at `quality` kbit/s (64 to 320, else 192), an MP3 too when `keepMp3` is `false` |
| `path` | where the file is in the app's music folder, like `Linkin Park/Hybrid Theory/In the End.mp3`. A server set to keep uploaded folder structures (`--keep-folders`) saves it there, inside its music folder (and inside `Uploads/` with `--separate-folders`); otherwise it is saved as "Artist - Title". `..`, leading dots and characters file systems refuse are taken out, and at most 12 folders are kept |

The `<id>` is kept when it is free, so the app's playlists keep pointing at
the song.

- → `{ "existing": false, "id": "<id>", "rev": 415 }`: taken.
- → `{ "existing": true, "id": "<id there>", "rev": 415, "names": { "artist", "title", "mix" } }`:
  the server has it already (the same id, the same source, or the same names
  and length); the file was not stored. Send again with `onExisting: "new"`
  to keep it as a song of its own.

An upload is stored as it comes and converted afterwards, in the background,
once no upload has come in for 15 seconds (so a batch goes up first): into
MP3 by `convert`, and an Ogg Vorbis file into MP3 at 192 kbit/s (or the
`convert` quality) always, as the server's own downloads. The song keeps its
id; its `format` and file change, which the library shows with a new `rev`.
The old file goes to the trash. A server without ffmpeg keeps every upload as
it is.

```sh
curl -X PUT -H "Authorization: Bearer $TOKEN" --data-binary @song.mp3 \
  "$S/api/songs/my-song-1?meta=$(jq -rn '{format:"mp3",artist:"Daft Punk",title:"Veridis Quo"}|@uri')"
```

### GET /api/songs/\<id\>/audio

The song's file as it is, with `Range` for seeking (206, or 416 out of range).
`?vorbis=0`: an Ogg Vorbis song as Ogg Opus instead (for iOS; converted once
with ffmpeg, then kept).

### GET /api/songs/\<id\>/peaks

→ `{ "peaks": [ ... ] }`: the song's waveform, for a trim editor. Needs ffmpeg.

### POST /api/songs/\<id\>/trim

Only when `/api/hello` lists `trim`. Cuts the song's file to `start`..`end`
seconds; the uncut file goes to the trash.

```json
{ "start": 3.2, "end": 241.5, "base": "", "cut": "t-8c1e2a" }
```

- `cut`: an id for this trim, chosen by the client; `base`: the song's
  current `cut` (empty for an untrimmed song).
- → `{ "song": { ... }, "rev": 416 }`, or `{ "skipped": "repeat" | "changed" | "gone", "rev" }`:
  done already, trimmed by another app since (not applied), deleted.
- 403 for a song another profile uploaded: only the uploader trims it.

### GET /api/songs/\<id\>/cover

The cover in one of two sizes, both WebP: 512 x 512 (`?size=big`,
the default) or its 128 x 128 thumbnail (`?size=small`); 404 when it has
none. An older cover (a 512 x 512 JPEG) is served as it is for both sizes
until the server has made it into the two (in the background, checked at
every start; its version stays). With `?v=<version>` (the song's
`cover` field) it may be cached for good. `ETag` / `If-None-Match` work
(304; the thumbnail's ETag ends in `-s`). The `Content-Type` is the
picture's.

### POST /api/covers

Several covers in one answer, for the rows a list shows: `{ ids:
[...] (at most 100), size: "small" | "big" }`. The answer is binary
(`application/octet-stream`): a 4-byte big-endian length, a JSON index
`[{ id, v, n }]` (the song, its cover's version, the picture's length) of
that length, then the pictures one after another in that order. Songs
without a cover (or unknown ids) are left out.

### PUT /api/songs/\<id\>/cover

The body is the 512 x 512 cover, a WebP kept as it is, or another picture
(at most 4 MB) made into the two sizes with ffmpeg. Without ffmpeg only a
512 x 512 picture is taken, and shown for both sizes. Kept only when the
song has no cover yet. → `{ "cover": "<version>", "rev": 417 }`. With
`?size=small` the body is its 128 x 128 WebP thumbnail (sent after
the big one; 415 otherwise), answered with the song's `cover`; without one
the server makes it from the big one.

### GET /api/songs/\<id\>/lyrics

With `lyrics` in the features. The song's lyrics, looked up on LRCLIB
(a song it does not have: on lyrics.ovh, the words without their times) and
kept: by the server in the background for every song, one every 5
seconds, or the first time they are asked for (none found: asked again after
a week; the song renamed or trimmed: at once):

```json
{ "lyrics": { "found": true, "synced": [{ "t": 12.4, "text": "..." }], "plain": "...", "instrumental": false, "source": "LRCLIB" } }
```

`synced` (the lines with their times in seconds) is null when LRCLIB has
none, or when its length is more than 4 seconds off the song's; `plain` is
the words without times. `source`: where the words came from, `LRCLIB`,
`lyrics.ovh` (left out: LRCLIB) or `own` (written in an app, below; then
also `"own": true`, and a line may have its `end`). 502 when
LRCLIB cannot be reached.

### PUT /api/songs/\<id\>/lyrics

With `ownLyrics` in the features. Lyrics written or edited in an
app, kept for good: never looked up again, whatever the song is renamed to.

```json
{ "lines": [{ "t": 12.5, "end": 15.2, "text": "In my dreams" }, { "t": 16, "end": null, "text": "..." }] }
```

`t` and `end` in seconds (`end` null: until the next line). Every line with
words has its `t`, or none has (then only the words are kept, `synced`
null); a line without words is a pause. `{ "lines": null }` (or no line
with words) takes them away: the song's lyrics are looked up again. →
`{ "lyrics": { ... } }` as GET answers; 400 when only some lines have times,
404 for a song the server does not have.

### GET /api/lyrics

With `lyricsSync` in the features, for an app that keeps copies of
the lyrics. Every song the server has an answer for (lyrics found, or the
note that none were), each with a stamp that changes whenever that answer
does:

```json
{ "songs": { "<song id>": "<stamp>" } }
```

Songs not looked up yet are left out. The lyrics of one song (`GET` and
`PUT /api/songs/<id>/lyrics`) carry the same stamp as `v`.

### POST /api/lyrics

With `lyricsSync`. The lyrics of several songs in one answer:

```json
{ "ids": ["<song id>", "<song id>"] }
```

At most 200 ids are read, the rest is ignored. →
`{ "lyrics": { "<song id>": { ...as GET /api/songs/<id>/lyrics answers, "v": "<stamp>" } } }`;
songs the server has nothing kept for are left out (nothing is looked up
here).

## Profiles

People sharing a server can each have a profile: the songs are everyone's,
playlists, favourites and stats each profile's own. Without a profile a
request is for "Default / Shared". With a server password, these routes need
the token from `/api/login` first.

| Route | Body | Answer |
|---|---|---|
| `GET /api/profiles` | | `{ profiles: [{ id, name, pin, createdAt, admin, master }], current, createProfiles }` (`pin`: whether it has one; `current`: this token's profile id or null; `createProfiles`: whether this caller may make one) |
| `POST /api/profiles` | `{ name, pin?, device?, client? }` | a new profile, signed in: `{ token, profile }`. 409 for a name taken, 403 when only admins may make profiles (the first one on a server always may) |
| `POST /api/profiles/login` | `{ profileId, pin?, device?, client? }` | `{ token, profile }`. 403 wrong PIN (waits as for the password) or a disabled profile, 404 gone |
| `POST /api/profiles/logout` | | `{}`: this token is for no profile again |
| `POST /api/profiles/rename` | `{ name, pin? }` | `{ profile }`. `pin` is the profile's current PIN: 403 when it has one and that is wrong or missing (waits as for the password) |
| `POST /api/profiles/pin` | `{ pin?, newPin }` | `pin` in the features: `{ profile }`. `pin`: the current one, checked as for rename; `newPin`: the new one, `""` for none. The master admin's needs at least 4 characters (400). Other devices signed in to it stay signed in |
| `POST /api/profiles/delete` | | `{ pin }`: deletes the signed-in profile with its playlists, favourites and stats (the songs stay); `pin` is its current PIN, checked as for rename (403 `Enter the current PIN.` / `Wrong current PIN.`), not needed for a profile without one |

The `token` from signing in to a profile replaces the old one: use it from
then on. Profile names are at most 40 characters; rename, pin and delete answer
409 without a profile signed in.

The first profile a server ever has is an admin, so it needs a PIN: `POST
/api/profiles` answers 400 without one. Only a profile with a PIN is an admin:
an admin cannot remove its own (400), and one whose PIN is reset loses admin. `master`: the one master admin, made on the
server only (`flow-server admin master <name>`, or the installer).

## Administration

With `admin` in `/api/hello`'s features, for a token signed in to an
admin profile; 403 for anyone else. Routes marked *master* only for the
master admin. Nobody changes their own profile or the master's here.

| Route | Body | Answer |
|---|---|---|
| `GET /api/admin/server` | | `{ name, version, startedAt, createdAt, songs, profiles, musicBytes, trashBytes, disk: { free, size }, ytdlp, ffmpeg, downloads, level, password, master }` |
| `GET /api/admin/profiles` | | `{ profiles: [{ id, name, createdAt, lastSeen, addedSongs, listens, seconds, admin, master, disabled, pin, devices }], me }`. `lastSeen`: `"now"` while an app of it is connected, else ms (0: never). `listens`: listens of 30 seconds or more; `seconds`: time listened |
| `POST /api/admin/profiles` | `{ name, pin? }` | a profile for someone else; the admin stays signed in to its own: `{ profile }` |
| `GET /api/admin/profiles/<id>/ips` | | `{ createdIp, ips: [{ ip, device, at }] }`: where it was made (`""` when not known) and the newest 100 addresses and devices it signed in or connected from |
| `POST /api/admin/profiles/<id>/delete` | `{ songs }` | deletes it; `songs: true` also every song it added, for everyone (to the trash): `{ deletedSongs }` |
| `POST /api/admin/profiles/<id>/pin` | | its PIN taken away, and admin with it: `{ revokedAdmin }` |
| `POST /api/admin/profiles/<id>/signout` | | its devices are signed out of it (they stay on the server): `{ devices }` |
| `POST /api/admin/profiles/<id>/disable` | `{ disabled }` | signing in to it refused (its devices signed out of it), or allowed again |
| `POST /api/admin/profiles/<id>/admin` | `{ admin }` | *master*: an admin made or taken back; 409 to make one of a profile without a PIN |
| `GET /api/admin/signins` | | `{ failures: [{ at, kind: "pin" \| "password", profileId, profileName, ip, device }] }`, the newest 500 |
| `POST /api/admin/signins/clear` | | |
| `GET /api/admin/uploads` | | `{ uploads: [{ songId, title, artist, mix, at, by, ip, device }] }`: the songs the apps uploaded that are still on the server, newest first (the newest 100); `by` is the profile's name |
| `POST /api/admin/uploads/delete` | `{ songId }` | `{ rev }`: the song deleted for everyone, to the trash; 404 when it is gone already |
| `GET /api/admin/playlists` | | every playlist on the server with its owner: `{ playlists: [{ id, name, ownerId, songs, seconds, smart, shared }], owners: [{ id, name, master }] }`. `ownerId` and the owners' ids: a profile, or `"default"` (the Default / Shared). A smart playlist's `songs` and `seconds` are null (the apps work its songs out from its rules) |
| `POST /api/admin/playlists/owner` | `{ id, owner }` | the playlist given to another owner: the same playlist (id, songs, rules, sharing), so its followers keep following it; the new owner no longer follows it, and a name it has already gets " (2)": `{ name, rev }`. 404 for a playlist or owner not there; 403 for the master admin's playlists unless the master asks |
| `GET /api/admin/downloads` | | every profile's server downloads (several each with the queue): `{ batches: [{ key, profileId, profileName, state, name, url, createdAt, songs, saved, open, failed }] }`, `key` the batch's id |
| `POST /api/admin/downloads/cancel` | `{ key }` | that download cancelled (a profile's id: all of its downloads) |
| `GET /api/admin/sessions` | | every Active Session: `{ sessions: [...] }` as `/api/sessions` lists them, with `shared` |
| `POST /api/admin/sessions/end` | `{ id }` | its members are out (told `left`); a host still playing has a session of its own again |
| `GET /api/admin/trash` | | `{ items: [{ name, at, size, title, artist, by, addedBy, restorable }], bytes }` (`by`: who deleted it, `addedBy`: who added it; names, empty when not known) |
| `POST /api/admin/trash/restore` | `{ name }` | back as it was (`restorable`: its id, names, stats, favourites and playlist places): `{ songId, rev }`; else as a new song: `{ scanned, rev }` |
| `POST /api/admin/trash/empty` | | every file in it gone for good: `{ deleted }` |
| `GET` / `POST /api/admin/rules` | `{ profileCreation?: "anyone" \| "admins", songDelete?: "anyone" \| "owner", guests?: true \| false }` | the rules: `{ profileCreation, songDelete, guests, discovery }`. `guests`: guests from other servers let in; turned off, every guest is out at once. `discovery` (read only): whether the server answers the network search, without which no guest finds it |
| `GET /api/admin/backups` | | `{ backups: [{ name, createdAt, reason, size, songs, playlists, profiles }], keep }`, newest first |
| `POST /api/admin/backups/make` | | one made now: `{ backup }` |
| `POST /api/admin/backups/restore` | `{ name }` | *master*: the library and the profiles put back as they were (a backup of now made first): `{ songs, back, missing, kept, profiles }` |
| `POST /api/admin/password` | `{ current, password }` or `{ current, remove: true }` | *master*: the server password changed (or taken away, levels 1 and 2 only). Every device is signed out; the master's own gets `{ token }`. 403 for a wrong `current` |

## Internet Radio

With `radioRelay` in the features: the web player's stations play through the
server. A page cannot let its Web Audio hear most stations itself (they send
no CORS header), nor play one on plain http from an https page, nor read what
a station plays. The server never asks itself or the machine's own services
(loopback, link-local) and passes on sound only (a web page or anything else
is refused). At most 2 streams at once per app, 12 in all.

### GET /api/radio/stream?u=\<address\>&s=\<name\>

The station at `u` played through (`?t=` for the token, as a song's audio):
the sound only, its ICY metadata taken out, `Access-Control-Allow-Origin: *`.
A `.pls` / `.m3u` is followed to its first stream. `s`: the app's own name
for this stream (6 to 64 letters, digits, `-`, `_`), to ask what it plays.
403 for an address not to be asked, 415 for no stream there (a page, HLS),
503 with too many streams, 502 / 504 when the station cannot be reached.

### GET /api/radio/now?s=\<name\>

`{ meta, title, name }`: whether the station says what it plays (ICY
metadata), what that is now (`"Artist - Title"` as it sends it; `""` none) and
its `icy-name`. Kept a minute after the stream ended; unknown: `{ gone: true }`.

### POST /api/radio/check `{ url }`

Add Radio's check, by the same rules: `{ url, name, checked }` (`url`: the
stream's own address, a playlist's first stream; `name`: its `icy-name`;
`checked: false` when no sound type was named). Else 400 / 502 with `{ error,
code }`, `code` one of `notAnAddress`, `noAnswer`, `unreachable`,
`httpError`, `noStream`, `hls`, `webPage`, `refused`.

## Live channel

### GET /api/live?client=\<install id\>&device=\<name\>&rev=\<rev\>&srev=\<stats rev\>

A Server-Sent Events stream (`text/event-stream`), kept open while the app
is connected; the server pushes events on it as they happen. One per app: a
second one of the same `client` replaces the first. `device` is the name
shown to other devices. With a token from an app that sent its `client` when
signing in, only that app may open its channel (403).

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

- `hello` first, then a `: ping` comment every 15 seconds.
- `rev` and `srev`: the revisions of the app's copy. From them on the
  server sends `library` (as `GET /api/library?since=`) and `stats` (as
  `GET /api/stats?since=`) whenever something this profile sees changes,
  at once for what is missing when the channel opens. Changes quickly one
  after another come together (within about 2 seconds). `{ "rev": 420,
  "stale": true }` when too much is missing: ask `GET /api/library` (or
  `/api/stats`). Without them (or `-1`) none are sent. A channel whose profile
  changes (signed out of it) gets none until opened again.
- The token is checked again at each ping: a changed password or an ended
  session closes the stream with `end { reason: "auth" }`. Other reasons:
  `replaced`, `shutdown`.
- `downloads` (`downloadsLive`): the server's downloads changed. It carries
  nothing: a client that shows them asks `GET /api/downloads?queue=1` again.
- 503 when 200 apps are connected already.
- Through a proxy it has to be passed on unbuffered (`proxy_buffering off`
  in nginx; the server also sends `X-Accel-Buffering: no`).

```sh
curl -N -H "Authorization: Bearer $TOKEN" "$S/api/live?client=my-script-0001&device=Terminal"
```

## Active Sessions

Devices on the server listening together. Every app that plays something is
a session with itself as host; others ask to join, and their buttons are
carried out by the host. Kept in memory only: a restart ends them all. A
client needs its live channel open to take part; it hears back there.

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

`mine` is null outside a session, `request` null without an open request to
join.

### POST /api/sessions

`{ "client": "<install id>", "type": "<type>", ... }` (`client` may be left
out when the token names the app). → `{ "ok": true, ... }`

| `type` | Fields | Answer / effect |
|---|---|---|
| `state` | `state` (below) | the host's playback, on every change and every few seconds while playing. → `{ sessionId }` |
| `join` | `sessionId`, `mode`: `"remote"` (control only) or `"here"` (plays along) | asks the host. → `{ requestId, expiresIn }`. 429 with `retryIn` for a minute after a decline; 409 full (8 devices) |
| `cancelJoin` | | takes the request back |
| `answer` | `requestId`, `accept` | the host's Accept / Decline. → `{ accepted }` |
| `control` | `action` and its fields, at the top level | a member's button, sent to the host. → `{ sent: true }`. At most 30 per 10 seconds (429) |
| `mode` | `mode`: `"remote"` or `"here"` | a member switches |
| `leave` | | out of the session; a host hands over to the next member |

**`state`** (the host's playback; all optional):
`songId`, `title`, `artist`, `mix`, `duration`, `playing`, `position`,
`repeat`, `shuffle`, `contextId`, `contextName`, `ids` (the songs of what
plays, in order; leave out when unchanged), `queue` (`{ contextId, currentId,
shuffle, manual, auto, used, cursor, history }`), `at` (when `position` was
read, in server time), `name` ("Profile - Output device"), `shared` (false:
not listed for others), `allowVolume`, `volume` (0-1), `crossfade`
(seconds), `outputDelay` (ms), and the host's rules for its
members, `queueOnly` and `skipVote` (below).

**`control` actions:**

| `action` | Fields |
|---|---|
| `toggle`, `play`, `pause`, `next`, `prev`, `queueClear` | |
| `seek` | `position` (seconds) |
| `shuffle`, `repeat` | `on` |
| `queueAdd` | `songId` |
| `queueRemove`, `queuePlay` | `part` (`"manual"` or `"auto"`), `index` |
| `queueMove` | `part`, `from`, `to` |
| `playSong` | `songId`, `ids?`, `contextName?`, `contextId?` |
| `playPlaylist` | `playlistId` or `name` (`"all"` / "All Songs" works too); worked out from the library |
| `volume` | `value` (0-1); only when the host allows it (403) |
| `volumeBy` | `delta` (-1 to 1, from where it is); only when the host allows it (403) |
| `skipVote` | `on` (false takes the vote back); only where the host asks for votes (409 otherwise). → `{ voted, votes, needed }`, or `{ voted: false, skipped: true }` when it settled the vote |

**The host's rules** (`sessionRules` in the hello's `features`),
set in its `state` and shown to the members as `session.rules`
(`{ queueOnly, skipVote }`):

- `queueOnly`: a member's `control` is taken for `queueAdd` (and `volume`,
  where allowed) only; anything else is answered 403 with `rule:
  "queueOnly"`. With `skipVote` too, `next` and `skipVote` stay (the vote).
- `skipVote`: a member's `next` is its vote (as `skipVote` with `on: true`)
  and answered like one. Once more than half of the members want the song
  playing skipped (the host is not counted: 1 of 1, 2 of 2, 2 of 3, 3 of 4
  ...), the host gets `control` with `action: "next"` and `args: { vote:
  { votes, needed } }`, and every member a `session` event with `skipped:
  { votes, needed }`. `session.votes` is `{ clients, needed }`: who has
  voted, and how many it takes. Votes are for the song playing: gone when
  the host's `songId` changes, with a member that leaves (the votes left
  are counted again) and with another host. The host's own Next is not a
  control and skips at once.

Controllers that are no members (`controlSession`, `controlPlayer` in
`sessions.js`) are not bound by the rules.

```sh
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"client":"my-script-0001","type":"control","action":"seek","position":60}' $S/api/sessions
```

**Events on the live channel:**

| Event | To | Data |
|---|---|---|
| `sessions` | everyone, when the list changes | `{ sessions }` |
| `joinRequest` | the host | `{ requestId, sessionId, client, profileName, device, ip, expiresIn }`, and `guest: true` with `serverName` for a guest from another server |
| `joinCancelled` | the host | `{ requestId, sessionId }`: taken back or run out |
| `joinResult` | who asked | `{ requestId, sessionId, ok: true, session, state }`, or `ok: false` with `reason`: `declined` (+ `retryIn`), `expired`, `full`, `ended`, `unshared` |
| `session` | every member, when members, the host's rules or the votes change | `{ session }`, with `joined` / `left` (a member), `hostChanged`, and `vote: { by, on }` (a member voted to skip, or took it back) or `skipped: { votes, needed }` |
| `state` | the members | `{ sessionId, state }` |
| `control` | the host | `{ sessionId, action, args, from: { client, profileName, device } }`; `from.alexa: true` for Alexa's commands (the app's own profile: its `volume` and `volumeBy` are carried out even where the host does not share its volume) |
| `hostChanged` | the new host | `{ sessionId, previous: { client, profileName, device }, reason, state, session }` |
| `left` | a member that is out | `{ sessionId, reason }`: `left`, `dropped`, `joinedOther`, `ended`, `idle` |

A request to join runs out after a minute. A host whose live channel drops
hands over after 15 seconds unless it is back. The last member out ends the
session.

A session's members (`session.members`) may include guests from
other servers (`guest: true`, `serverName`), and `session.songs` lists the
songs guests brought, once each is all there: `[{ id, title, artist, mix,
duration, format, by }]`. The controls take their ids like the library's
(`queueAdd`, `playSong`), and a member streams one from:

### GET /api/sessions/songs/\<id\>/audio

A song a guest brought into this app's session, with Range; `?client=<install
id>` (and `?t=` with a password) names the app. 404 for an app outside that
session.

## Alexa

With `alexa` in the hello's `features`. The Flow skill is a custom
skill on the user's own Amazon account (development mode); Amazon calls the
server straight, so it needs an https address on the internet (level 3 or 4).
The skill's interaction models are in `apps/alexa-skill/`; its setup is
in [alexa.md](alexa.md).

### POST /api/alexa

Amazon's requests for the skill, open to anyone (no token). Each one is
checked as Amazon asks: `SignatureCertChainUrl` (https, `s3.amazonaws.com`,
a path under `/echo.api/`), its certificate chain (dates, the leaf for
`echo-api.amazon.com`, signed up to a trusted root), `Signature-256` over the
body exactly as sent, and a timestamp within 150 seconds. Then the skill's id:
learned at the first pairing, any other skill is refused from then on. 400
for anything that fails. The answer is the Alexa response JSON.

What Alexa can do once an Alexa user (or a voice Alexa recognises) is paired
with a profile: pause, resume, stop, next, previous, start over, shuffle and
repeat on/off, louder/quieter (`alexa.volumeStep` points in `server.json`,
10 at first), volume to a percent, play a playlist by its name (roughly
matched; the profile's own first), a song of the profile's library by its
title, optionally with its artist (`PlaySongIntent`, slot `song`; roughly
matched, the newest first on a tie; sent as `playSong` with All Songs as the
list and `contextId` `all`), All Songs, Favourites, and what's playing.
The commands go to the profile's app that plays, else the one that played
last, else any connected (`control` with `from.alexa`).

### GET /api/alexa

The signed-in profile's (the Default / Shared without one) paired Alexas:

```json
{
  "links": [{ "id": "3f2a9c01b4d7", "at": 1764300000000, "voice": false }],
  "code": { "code": "4821", "expiresIn": 512 },
  "reachable": true,
  "endpoint": "https://music.example.com/api/alexa",
  "volumeStep": 10
}
```

`code`: one waiting to be said, or null. `reachable`: level 3 or 4 with a
public address. `endpoint`: what to enter in the skill's setup.

### POST /api/alexa/pair

A new code for the profile, `{ code, expiresIn }`: 4 digits, once, for 10
minutes; its earlier one is gone. Said to Alexa ("Alexa, tell Flow to
connect 4821"), it pairs that Alexa user (and the person, where Alexa knows
the voice) with the profile. Five wrong codes from one Alexa user wait 10
minutes; thirty from anyone throw away every code waiting.

### POST /api/alexa/unlink `{ id }` or `{ all: true }`

One paired Alexa of the profile, or all of them, taken off; the status again.
With no Alexa paired any more, the skill's id is forgotten too.

## Guests from other servers

While the server lets them in (Administration rules, `guests: true`,
the default for a new server;
`guests` in the features and in the discovery answer). An app of another
server on the home network, or one with no server, joins this server's
sessions as a guest. Every route answers 403 to a caller that is not on a
private address, and to all while guests are not let in. A guest's token
comes from `hello`, is kept in memory only (gone with a restart, or after 12
hours unused), and is sent as `Authorization: Bearer` or `?gt=` (for audio).
At most 50 guests at once (503 past that). A guest is never the host: with only guests left, the session ends
(`left` with `reason: "hostLeft"`). Nothing a guest hears is counted here.

| Route | Body | Answer |
|---|---|---|
| `POST /api/guest/hello` | `{ client, device, profileName, serverName }` | `{ token, id, name }`: the guest's token, and this server |
| `GET /api/guest/sessions` | | `{ sessions }`: the shared ones, as `/api/sessions` lists them |
| `GET /api/guest/live?client=<install id>` | | the guest's live channel, with the events a member gets |
| `POST /api/guest/session` | `{ type, ... }` | `join`, `cancelJoin`, `control`, `mode` and `leave` as on `/api/sessions`; anything else 403. `playPlaylist` is refused (403) |
| `GET /api/guest/time` | | `{ time }` |
| `GET /api/guest/library` | | while in a session here: `{ songs }`, this server's songs (names, album, genre, length, cover and loudness; never a file or who added it); 403 otherwise |
| `GET /api/guest/songs/<id>/audio` | | while in a session here: a song's file, with Range, a library song or one a guest brought |
| `GET /api/guest/songs/<id>/cover` | | its cover |
| `PUT /api/guest/songs/<id>?meta=<json>` | the file | one of the guest's own songs into its session (`meta`: `{ title, artist, mix, duration, format }`) → `{ id }`. Kept for that session only. At most 60 a session, 300 MB each (413) and 3 GB together; `format` one of mp3, m4a, aac, ogg, opus, flac, wav, webm (415 otherwise). Sent twice: kept once |

## Downloads by the server

Only when `/api/hello` lists `download` (else 501). The server reads a link,
downloads its songs in the background and keeps them aside until a client
finishes (trims and names) each one. Without `downloadQueue` in `/api/hello`
(older servers): one batch per profile (without profiles, one for
everybody). With it a profile may have up to 20 batches, see **The queue**
below; the routes without `<id>` then mean the profile's oldest one.

| Route | Body | Answer |
|---|---|---|
| `GET /api/downloads` | | `{ batch }`, null when there is none (the oldest) |
| `GET /api/downloads?queue=1` | | `{ batch, batches, queue, done }`, see **The queue** |
| `POST /api/downloads` | `{ url, kind, options, cookies?, queue?, auto?, review? }` or `{ items, name, source?, options, queue?, auto? }` | a new batch: `{ batch }`. 409 with one open already, unless `queue: true` |
| `DELETE /api/downloads` | | cancels the whole batch (the oldest): `{ batch: null }` |
| `DELETE /api/downloads/<id>` | | cancels that batch, the profile's own only (404 otherwise) |
| `/api/downloads/<id>/items/<i>/...` | | each `items` route below, for that batch |
| `POST /api/downloads/search` | `{ query, page? }` | uploads for a song's name, below; downloads nothing |
| `POST /api/downloads/check` | `{ url, cookies? }` | a playlist's Update (`downloadCheck`), below; downloads nothing |
| `POST /api/downloads/<id>/choose` | `{ indexes }` | the songs picked of a batch in `review`, below |
| `GET /api/downloads/items/<i>/peaks` | | `{ peaks }` of a `ready` song |
| `GET /api/downloads/items/<i>/audio` | | the prepared file, with `Range` (and `?t=`) |
| `GET /api/downloads/items/<i>/cover` | | the cover found (`?v=` the item's `cover`); 404 without one |
| `POST /api/downloads/items/<i>/finish` | below | saved into the library: `{ song, batch, playlistId, rev }` |
| `POST /api/downloads/items/<i>/retry` | | a `failed` song again: `{ batch }` |
| `DELETE /api/downloads/items/<i>` | | one song thrown away: `{ batch }` |

**Starting:** `url` is an http(s) link on the internet or a `spotify:` link
(never this machine or the home network: 400). `kind`: `"song"` (just that
one, even from a link into a playlist) or `"list"`. `options`: `{ alwaysMp3,
quality (64-320, default 192), keepMp3 }`. `cookies`: a Netscape cookie
file's text, for sites that need a signed-in visitor; only the link's site's
lines are kept. Or, for uploads picked from a search: `items`, up to 50
`{ url, title, duration }` (each such a link), and `name` (the search's words):
the batch is `ready` at once, its `source` `{ url: "", name, kind: "search" }`,
and no playlist is made unless a finish asks for one.

**The queue** (only with `downloadQueue` in `/api/hello`): the batches
of every profile take turns, oldest first. A new one is `queued` while
another has the turn (being read, or with songs still waiting to download)
and starts once that one's last song has started. A batch whose songs have
all come waits for its client's finish without holding up the others.
`batch.place` is its place in the queue (1: next, 0: not waiting) and
`batch.peek` its name and song count, read at once (also for a batch read
right away, while its whole read goes on): `{ name, count, single,
sourceTotal }`, or `{ error }` (the whole read is still its turn's). `GET ?queue=1` adds `batches` (the profile's own, oldest
first), `queue` (every profile's batches still waiting or downloading, in
their order: `{ id, own, profileName, name, count, url, single, state
("queued", "listing" or "downloading"), place, createdAt }`; only `own` ones
can be cancelled or looked into) and `done`. A client from before the queue
sees a `queued` batch as `listing`, with "Waiting for its turn" as its
progress. `auto: { complete, finish }` (a client's "Auto-accept songs
lookup (Download all)" and "Automate 'Finish all'"; `finish` only with `complete`):
with `complete` a single song the library has already is skipped; with
`finish` the batch saves every song as it came once all have come (untrimmed,
the names read), into a playlist named after the list (the profile's own of
that name, if it has one; the list's songs the library has go in too), a
single song into All Songs only, and ends. `done` is what such batches did in
the last 10 minutes: `[{ id, name, url, single, at, saved, added, failed:
[{ title, reason }], playlistId, skipped?, existing? }]`.

**Choosing the songs** (only with `downloadReview` in `/api/hello`):
a new batch with `review: true` (a client's "Auto-accept songs lookup"
unticked; ignored with `auto.complete`, for a single song and for `items`)
is `review` once its list is read, instead of `ready`: nothing downloads
yet, and like a batch waiting for its finish it holds no one up. Its items
then carry `status` (`"ok"`, `"notfound"` or `"unavailable"`) and `match`
(the upload a Spotify, Deezer or Amazon Music song was matched to: `{ id,
url, site, title, channel, duration, quality }`, or null), for the client's
checklist. `POST /api/downloads/:id/choose { indexes }` sends the songs
ticked (`queued` ones to download, `library` ones to add to the playlist):
the others leave the batch, which is `ready` and downloads them at their
turn (`{ batch }`; 400 with none of its songs, 409 when it is not in
review). Cancelling it is `DELETE /api/downloads/:id` as for any batch.

**Several links at once:** `url` may hold any number of links separated by
commas (`"https://open.spotify.com/album/a, https://www.youtube.com/playlist?list=b"`;
spaces around them do not count), of any sites, each checked as one link is.
They are read one after another as one list (`kind` is then always `list`):
the batch's `source.url` is all of them again (`a, b`), its `name` the first
link's list's, and each song saved keeps the link it was found in as its
`sourcePlaylistUrl` (the playlist made keeps all of them as its source, so
its Update reads them all together). A song an earlier link listed already
is left out. A link that cannot be read is skipped (its entry in `links` has
an `error`); only when none can, the batch fails. A playlist's Update
(`POST /api/downloads/check`) takes the same text and answers each item
with its `listUrl`; send that back in the `items` of the batch of the songs
ticked.

**A playlist's Update** (only with `downloadCheck` in `/api/hello`): `POST
/api/downloads/check` reads the link of a playlist imported from it, without
making a batch and without downloading. → `{ listing }`: `{ single: true }`
when the link is one song now, else `{ name, source, sourceUrl, truncated,
sourceTotal, unreadable, links?, items }`, the items as a batch lists them
(`existing`: the library's song of the same source). The client shows what
is new and sends the songs picked as a new batch: `{ items, name, source }`.
A newer check of the same link by the same profile stops this one (409); 502
when the link cannot be read.

**Searching by name** (only with `search` in `/api/hello`): `query` is a
song's name as typed (`"Linkin Park - Numb"`, "Artist - Title" split at the
dash; at most 200 characters, else 400). `page` (default 0) is how many
times more was asked for: 0 searches YouTube and YouTube Music, 1
SoundCloud, Bandcamp and the Internet Archive, 2 and on YouTube's results
further down (11-20, 21-30 ...; nothing past page 10). A page can repeat
uploads of an earlier one. It takes a few seconds (up to 90; 504 then); a newer search of the
same profile stops this one (409). Nothing is downloaded: send the `url` of
the upload picked as a new batch with `kind: "song"`, or several as `items`.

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

- `results`: best first, at most 8 (10 on YouTube's further pages). `quality`: `good` (the song itself, from
  the artist or YouTube Music), `shaky` or `none`. `versions`: words in the
  title that make it another version and were not typed (`live`, `lyrics`,
  `remix` ...). `existing`: the library song of that very upload, or null.
  `album` only for YouTube Music's songs.

**The batch:**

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

- Batch `state`: `listing` (reading the link; poll, `progress` is
  `{ frac, text }` meanwhile), `ready`, `failed` (`error`; cancel it).
  `source.kind` is the link's site (`youtube`, `spotify`, ...), `name` the
  list's name.
- Item `state`: `queued`, `downloading` (with `progress: { frac, text }`),
  `converting`, `ready`, `failed` (`error`), `library` (the library has it
  already; `existing` says which), `saving`, `saved`, `added`, `discarded`.
- `truncated`: `false`, or why the list is cut short: `spotify` (Spotify's
  page shows only the first 100 songs), `amazon`, `mix` (a YouTube Mix's
  first 50), `server` (more than 500). `sourceTotal`: how many songs the list
  has where it came from (a Spotify playlist), when more than are listed, else
  0. `unreadable`: how many songs of the list yt-dlp could not read at all
  (protected, deleted, not available to the server) and left out of `items`;
  the apps say so above the checklist. Of several links: `links` (else null) is what each gave,
  `[{ url, name, songs, listed, truncated, sourceTotal, single?, error? }]`
  (`songs` those taken, `listed` those the link had, before the ones an
  earlier link had), and `truncated` is `links` when one failed or was cut
  short (`server` past 500).
- At most 500 songs a batch. A batch nobody looks at for 30 days is thrown
  away.

**Finishing a song** (`ready` only):

```json
{
  "meta": { "artist": "Daft Punk", "title": "Veridis Quo", "mix": "" },
  "start": 0, "end": 245,
  "playlistIds": [],
  "playlist": { "name": "Road trip", "mergeInto": null },
  "existing": [3, 7]
}
```

- `start`/`end`: the trim in seconds. `title` is required.
- `playlist`: the batch's own playlist, made by the first song finished
  (`mergeInto`: an existing playlist's id to use instead); null for none.
- `existing`: indexes of `library` items to put into the same playlists.
- `batch` in the answer is null once every song is dealt with.

## Finding the server (UDP)

Off unless the server was started with `--discovery`. A client broadcasts
this datagram to UDP port 7878 (always 7878, whatever the server's port):

```json
{"app":"flow-discover","v":1}
```

Each server that hears it answers the sender directly:

```json
{"app":"flow-server","id":"<server id>","name":"Flow Server","port":7878,"protocol":2}
```

The answer also has `"guests": true` while the server lets guests
from other servers into its sessions.

Only askers on a private address are answered, at most 30 times a minute
each. Send the question a few times (datagrams get lost) and collect answers
for a couple of seconds.
