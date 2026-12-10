'use strict';

// A Flow Server: the library, its music folder and the HTTP side put
// together. main.js starts one from the command line; the tests start their
// own on a free port.

const path = require('path');
const configMod = require('./config');
const { createLibrary } = require('./library');
const { createHttpServer, PROTOCOL } = require('./http');
const { createDownloads } = require('./downloads');
const { createLive } = require('./live');
const { createPush } = require('./push');
const { createSessions } = require('./sessions');
const { createActivity } = require('./activity');
const { createBackups } = require('./backups');
const { createLyricsStore } = require('./lyrics');
const { createAlexa } = require('./alexa');
const model = require('@flow/core/libraryModel');
const tools = require('./tools');
const toolUpdateGate = require('@flow/core/toolUpdateGate');
const tailscaleMod = require('./tailscale');
const { startDiscovery } = require('./discovery');
const { DISCOVERY_PORT } = require('@flow/core/discovery');
const { version } = require('../package.json');

const RESCAN_MS = 5 * 60 * 1000;
const TAG_CHECK_MS = 5000;
const TRASH_MS = 24 * 60 * 60 * 1000;

/**
 * opts: { home, music, port, host, log, detectTailscale, discoveryPort, livePingMs, coverDeps, convertQuietMs, lookupInfo, lookupLyrics, fillLyrics, lyricsPauseMs, alexaVerify }.
 * alexaVerify: how Alexa's requests are checked (tests; left out: Amazon's signature, alexaVerify.js).
 * Resolves { port, config, library, tailscale, close }. discoveryPort: the UDP
 * port the apps' search is answered on (null: not at all; left out: the
 * default port if the server's settings say so).
 * Port 0 picks a free one. coverDeps: fakes for finding covers (library.js).
 * lookupInfo: how albums and genres are looked up (songInfo.lookupInfo; left
 * out: they are not). lookupLyrics: how a song's lyrics are looked up (left
 * out: LRCLIB's, @flow/core/lyrics). fillLyrics: whether the songs' lyrics are
 * looked up in the background before anyone asks (left out: they are not);
 * lyricsPauseMs: that filler's pause between songs.
 */
async function startServer(opts = {}) {
  const log = opts.log || (() => {});
  const config = configMod.open({ home: opts.home, music: opts.music });
  const library = createLibrary(config, log, {
    coverDeps: opts.coverDeps || null, convertQuietMs: opts.convertQuietMs, lookupInfo: opts.lookupInfo || null,
    // Tests: the drive the music folder lies on (library.js scan).
    ...(opts.deviceOf ? { deviceOf: opts.deviceOf } : {}),
  });
  // The Tailscale address, looked for again now and then: Tailscale may come
  // up after the server does when the machine boots.
  const detectTailscale = opts.detectTailscale || tailscaleMod.detect;
  let tailscale = null;
  const lookForTailscale = async () => {
    try {
      tailscale = await detectTailscale();
    } catch {
      tailscale = null;
    }
  };
  // Downloads by the server itself; batches left from before a restart carry on.
  const downloads = createDownloads({ config, library, tools, log });
  // The apps' live channels (the Active Sessions); nothing about them outlives a restart.
  const live = createLive({ log, pingMs: opts.livePingMs });
  // Songs guests bring into a session live in <home>/session-songs, for that session only.
  const sessionLib = sessionLibrary(library);
  const sessions = createSessions({
    live, library: sessionLib, log, songDir: path.join(config.home, 'session-songs'),
  });
  // Alexa (5.5.0): voice commands from Amazon for the paired profiles' players.
  const alexa = createAlexa({
    config, sessions, library: sessionLib, log, verify: opts.alexaVerify,
  });
  // What the admins see of the profiles: addresses, last seen, failed sign-ins.
  const activity = createActivity({ config });
  // The library's data once a week, the last 6 kept (never the songs' files).
  const backups = createBackups({ config, library, log });
  // The songs' lyrics from LRCLIB, kept once looked up; with fillLyrics,
  // every song's in the background, one every few seconds.
  // Each song in the library carries the stamp of its lyrics (4.3.1): the
  // apps ask for a song's only when it changed. Looked at after every change
  // of the library (a rename asks for others) and of the lyrics.
  let stampTimer = null;
  const stampLyrics = () => {
    if (stampTimer) return;
    stampTimer = setTimeout(() => {
      if (stampTimer === -1) return;
      stampTimer = null;
      library.setLyricsStamps(lyrics.index(library.data.songs));
    }, 200);
  };
  const lyrics = createLyricsStore({
    dir: path.join(config.home, 'lyrics'), lookup: opts.lookupLyrics, log, pauseMs: opts.lyricsPauseMs, onChange: stampLyrics,
  });
  // The library's changes go to the apps on their live channels (4.3).
  const push = createPush({ library, live, delayMs: opts.pushDelayMs });
  // And that the downloads changed (4.6, feature "downloadsLive"): an app
  // showing them asks for them then (GET /api/downloads?queue=1), instead of
  // every few seconds. Nothing of the batches is in the event: what an app
  // may see of them is decided where it asks.
  downloads.onChange(() => {
    for (const c of live.clients()) if (!c.probe) live.send(c.client, 'downloads', {});
  });
  const fillLyrics = () => (opts.fillLyrics ? lyrics.fill(() => library.data.songs) : null);
  const server = createHttpServer({
    config, library, version, log, tailscale: () => tailscale, downloads, live, sessions, activity, backups, lyrics, push, alexa,
  });

  const port = opts.port !== undefined ? opts.port : config.get().port;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, opts.host || '0.0.0.0', resolve);
  });

  // The apps' "who is here?" on the network is answered on its own UDP port.
  const wantedDiscoveryPort = opts.discoveryPort !== undefined ? opts.discoveryPort : (config.get().discovery ? DISCOVERY_PORT : null);
  const discovery = wantedDiscoveryPort === null ? null : await startDiscovery({
    port: wantedDiscoveryPort,
    info: () => ({
      id: config.get().id, name: config.get().name, port: server.address().port, protocol: PROTOCOL, guests: config.get().guests,
    }),
    log,
  });

  // Songs dropped into the folder by hand turn up within a few minutes (or at
  // once through an app's "Synchronize now").
  await lookForTailscale();
  await library.scan().catch((err) => log(`Scan failed: ${err.message}`));
  // yt-dlp is updated by another process (the Windows server's runner, the
  // Linux timer): it waits for this server's downloads, and they for it.
  const updateGate = toolUpdateGate.serve(config.home);
  library.queueLoudness();
  library.queueCovers();
  library.queueInfo();
  library.checkTagRequest();
  backups.checkRequest();
  backups.weekly();
  lyrics.sweep(new Set(library.data.songs.map((s) => s.id)));
  library.setLyricsStamps(lyrics.index(library.data.songs));
  fillLyrics();
  library.onChange(fillLyrics);
  library.onChange(stampLyrics);
  const timers = [
    setInterval(() => library.scan().catch(() => {}), RESCAN_MS),
    setInterval(() => library.emptyTrash(), TRASH_MS),
    setInterval(() => downloads.expire(), TRASH_MS),
    setInterval(lookForTailscale, RESCAN_MS),
    setInterval(fillLyrics, RESCAN_MS),
    // flow-server tag-songs, run beside it, asks through server.json.
    setInterval(() => library.checkTagRequest(), TAG_CHECK_MS),
    // So does flow-server restore.
    setInterval(() => backups.checkRequest(), TAG_CHECK_MS),
  ];

  return {
    port: server.address().port,
    config,
    library,
    downloads,
    live,
    sessions,
    alexa,
    activity,
    backups,
    tailscale: () => tailscale,
    discovery: () => discovery,
    close() {
      if (discovery) discovery.close();
      for (const t of timers) clearInterval(t);
      clearTimeout(stampTimer);
      stampTimer = -1;
      downloads.stop();
      updateGate.close();
      backups.stop();
      sessions.stop();
      push.stop();
      const lyricsDone = lyrics.stop();
      live.close();
      // Its ffmpeg runs still going end first: they hold files in the music folder.
      const working = library.stop();
      const closed = new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      return Promise.all([working, closed, lyricsDone]).then(() => {});
    },
  };
}

/**
 * What the sessions need of the library: whether a song is here, and a
 * playlist's songs in order (by id or, for a controller, by name), as the
 * profile sees it. All Songs is the newest first, as the apps show it.
 */
function sessionLibrary(library) {
  let ids = null;
  let rev = -1;
  const songIds = () => {
    if (rev !== library.rev || !ids) {
      ids = new Set(library.data.songs.map((s) => s.id));
      rev = library.rev;
    }
    return ids;
  };
  return {
    songExists: (id) => songIds().has(id),
    playlist(profileId, ref) {
      const v = library.snapshot(profileId && library.profileIds().includes(profileId) ? profileId : null);
      // 'favourites': the profile's Favourites playlist, as the apps call it (4.3).
      const wanted = (p) => (ref.id ? p.id === ref.id || (ref.id === 'favourites' && !!p.favourites) : p.name.toLowerCase() === String(ref.name || '').toLowerCase());
      if (ref.id === model.ALL_SONGS_ID || (!ref.id && String(ref.name || '').toLowerCase() === model.ALL_SONGS_NAME.toLowerCase())) {
        const songs = v.songs.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
        return { id: model.ALL_SONGS_ID, name: model.ALL_SONGS_NAME, ids: songs.map((s) => s.id) };
      }
      const p = (v.playlists || []).find(wanted) || (v.sharedPlaylists || []).find(wanted);
      return p ? { id: p.id, name: p.name, ids: p.entries.map((e) => e.songId) } : null;
    },
    /** The playlists a profile can start by name (Alexa, 5.5.0): its own first, then those shared with it. */
    playlists(profileId) {
      const v = library.snapshot(profileId && library.profileIds().includes(profileId) ? profileId : null);
      const out = [];
      const seen = new Set();
      for (const [list, own] of [[v.playlists || [], true], [v.sharedPlaylists || [], false]]) {
        for (const p of list) {
          if (!p || !p.id || seen.has(p.id)) continue;
          seen.add(p.id);
          out.push({
            id: p.id, name: String(p.name || ''), own, ...(p.favourites ? { favourites: true } : {}),
          });
        }
      }
      return out;
    },
    /** The profile's All Songs, the newest first, for a song asked for by its title (Alexa). */
    allSongs(profileId) {
      const v = library.snapshot(profileId && library.profileIds().includes(profileId) ? profileId : null);
      const songs = v.songs.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).map((s) => ({
        id: s.id, title: String(s.title || ''), artist: String(s.artist || ''), mix: String(s.mix || ''),
      }));
      return { id: model.ALL_SONGS_ID, name: model.ALL_SONGS_NAME, songs };
    },
  };
}

module.exports = { startServer };
