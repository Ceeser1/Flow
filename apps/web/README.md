# Flow in the browser: developer notes

How to set up and use the web player: [docs/english/install-web-player.md](../../docs/english/install-web-player.md).

The web player is Flow's window in a browser, playing the songs of a Flow
Server. It is a folder of plain files for any web server, with no service of
its own: the browser talks straight to the Flow Server whose address is typed
in. The page holds no music and no library.

- **Layout:** the desktop app's, or the phone app's on a phone-sized screen.
  `?ui=mobile` or `?ui=desktop` on the address picks one.
- **Not in the browser:** local files, downloads for offline, downloading
  with yt-dlp in the browser, finding servers on the network, guests in other
  servers' sessions, backups, the lyrics editor.
- **What the browser keeps:** the settings, the server and the profile in
  localStorage; the server's password and profile PINs only in the browser's
  session. The library is fetched again on every visit.
- **Addresses:** a page opened over https can only reach servers over https
  (or `localhost:7878`); browsers block plain http from it. The Flow Server
  allows requests from any page (CORS), so the web player may be on another
  website than the server.

## Building

```
npm run build -w apps/web     # into apps/web/dist/
npm test -w apps/web
```

`dist/` is the whole web player (released zipped in a `flow-web/` folder as
`Flow-Web-Player.<version>.zip`): copy it to the web server, into any folder.
Every address in it is relative. Every script and style is loaded with
`?v=<build>`, so a web server that keeps them cached for long still hands out
the new ones after an update.

To try it on this computer:

```
npm run build -w apps/web
npm run serve -w apps/web -- --flow http://127.0.0.1:7878
```

That serves the page at `http://127.0.0.1:8090/link/` and passes `/flow/` on
to the Flow Server given, so the page can use either the server's own address
or `http://127.0.0.1:8090/flow`.

## How it works

The page is the desktop app's window (`apps/desktop/renderer`), as on the
phone. `src/main.js` gives it the same `window.flow` the desktop's
`preload.js` does, answered in the page by the shared client
(`@flow/core/client`), as the Android app's `src/main.js` does:

- `src/env.js`: what the shared client gets from the page. Local Files is
  always empty, covers are shown straight from the server (`streamCovers`,
  `fileUrl`), the device's name is the browser and its system ("Firefox -
  Windows").
- `src/storage.js`: what is kept where (localStorage, sessionStorage, memory).
- `src/memfs.js`: files in the page's memory, for the parts of the shared
  client that write some (the Lyrics folder, a download's cover).
- `src/http.js`: requests through the page's `fetch`, the live channel read
  as a stream.

The window hides what a browser cannot do by its caps
(`@flow/core/client/caps` WEB) and reads `Store.web` where the words differ.
