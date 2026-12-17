# @flow/core tests: developer notes

These are the tests for `packages/core`, the code that every Flow app and the
Flow Server share: the library model, the commands that change a library, title
parsing, profiles, playlists, lyrics, radio and more. The desktop app, the web
player, the Android and iOS apps and the Flow Server all use the same rules from
`src/`, so a mistake there shows up everywhere. These tests catch it first.

The apps don't load anything from this folder, and the release files don't
include it. You need it only while you work on Flow.

## Running them

You need Node 18 or newer. Run `npm install` once in the repo root (the QR
test needs the `jsqr` package from it).

```sh
npm test                      # from the repo root: every workspace's tests, core's included
npm test -w @flow/core        # from the repo root: only these
node --test                   # from packages/core: the same
node --test test/lyrics.test.js   # from packages/core: one file
```

They take a few seconds. Every file uses Node's own test runner
(`node:test`, `node:assert`), so there is nothing else to install.

Run them before you commit a change to `packages/core/src`, and add or change a
test along with whatever you changed there.

## What they need

- **No internet.** Every lookup (lyrics, album and genre, playlist import,
  SponsorBlock, covers, radio) gets a fake answer. Radio streams come from a
  small server the test starts on this machine.
- **No Flow Server and no real library.** Each test makes the library, profiles
  and songs it needs. Files go into a temp folder that is deleted afterwards.
- **ffmpeg, for some tests only.** `cover`, `media` and `tags` make real
  pictures and sounds with ffmpeg. They use the desktop
  app's copy in `apps/desktop/tools` if it is there, or else one on the PATH.
  Without ffmpeg, those tests are skipped instead of failing.

## What each file covers

**Library and changes**

| File | Covers |
| --- | --- |
| `libraryModel.test.js` | The library itself: songs, playlists, cleaning and checking what is stored |
| `commands.test.js` | Commands sent to a Flow Server: what each one does; the last change wins |
| `libraryPatch.test.js` | A library's changes sent as small patches instead of the whole library |
| `libraryMerge.test.js` | A server's changes merged into an app's copy, checked against the old full merge over many random changes |
| `lockedRows.test.js` | A song or playlist that was saved or sent is never changed in place, only replaced by a changed copy |
| `journalFile.test.js` | The library file and its journal of changes on disk |
| `actions.test.js` | The window's library changes: into Local Files without a server, as commands with one |
| `backup.test.js` | Weekly library backups: which are kept, and restoring one |

**Profiles, playlists and sharing**

| File | Covers |
| --- | --- |
| `profiles.test.js` | Profiles: shared songs, own playlists, favourites and stats |
| `groups.test.js` | Playlist groups |
| `collab.test.js` | Collaborative playlists: asking to join, the owner answering, members adding and removing songs |
| `share.test.js` | Share links: making them and reading them back |
| `qr.test.js` | QR codes, read back with a QR reader |
| `listening.test.js` | What was listened to and when, and how it travels with the library |
| `privateStats.test.js` | The app's Private Statistics, and listens kept out of the server's stats during a Jam |
| `password.test.js` | Password strength levels |

**Songs and downloads**

| File | Covers |
| --- | --- |
| `titleParser.test.js` | Artist and title guessed from a video's title and uploader |
| `songSearch.test.js` | Words typed into Add Songs: telling them from a link, ranking results |
| `import.test.js` | Playlist import from Spotify, Amazon Music and Deezer, and matching each song to a YouTube upload |
| `formats.test.js` | Audio formats and qualities, and the ffmpeg arguments for each |
| `media.test.js` | The shared media tools: download progress, listing, ffmpeg |
| `tags.test.js` | A saved song's tags written again with ffmpeg |
| `cover.test.js` | Cover art: finding, cutting and checking pictures |
| `songInfo.test.js` | Albums and genres from Apple's and Discogs' search |
| `lyrics.test.js` | Lyrics lookup, the lyrics client and its folder |
| `sponsorblock.test.js` | SponsorBlock segments for the trim editor |
| `cookies.test.js` | Browser cookies for a download: only the site a link needs |
| `toolTemp.test.js` | yt-dlp's own temp folder for each run, and cleaning it up |
| `toolUpdateGate.test.js` | A yt-dlp update waits for running downloads, and new ones wait for the update |

**Radio, server addresses and the rest**

| File | Covers |
| --- | --- |
| `radio.test.js` | Internet radio: station addresses, playlist files (.pls, .m3u) and the stream inside them |
| `radioStream.test.js` | Song titles read from a live radio stream |
| `address.test.js` | Server addresses: completing them, https, Tailscale and private networks |
| `discovery.test.js` | Finding Flow Servers on the local network |
| `client.test.js` | The shared client code also runs in the Android app's WebView, so it must not need Node's own modules |
| `vizPicture.test.js` | Pictures and videos picked as a visualizer background |

## Writing a new test

Put it in a file named `<name>.test.js` in this folder. `node --test` finds it
by that name. Start it like the others:

```js
'use strict';

// What this file tests, in a line or two.

const test = require('node:test');
const assert = require('node:assert/strict');
const thing = require('../src/thing');

test('what it should do, in plain words', () => {
  assert.equal(thing.doIt(1), 2);
});
```

Keep tests offline: pass a fake `fetch`, or start a small local server as
`radioStream.test.js` does. Make temp files under `os.tmpdir()` and delete them
in `test.after`. If a test needs ffmpeg, skip it when ffmpeg isn't found, as
`cover.test.js` does.
