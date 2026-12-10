'use strict';

// The server's HTTP side. Everything is JSON under /api except a song's audio,
// which is sent as it is, in pieces when asked (Range), so the apps can seek.
//
//   GET  /api/hello                    who this is; open to anyone (and, to askers on
//                                      a private network, its Tailscale address)
//   GET  /api/check                    what the server saw of this request (through
//                                      a proxy?), for flow-server doctor; open to anyone
//   POST /api/login   { password, device } -> { token }
//   POST /api/pair    { password }      a pairing code for a QR code (pairing.js): { code, expiresIn }
//                                      ('' without a server password); 403 for a wrong password
//   POST /api/pair/redeem { code }      open to anyone: the password, once: { password }; 404
//                                      for a code used or too old
//   GET  /api/library [?since=rev&as=profileId]
//                                      what changed for the profile since its copy's
//                                      revision (4.3, library.js changes): { rev, full,
//                                      songs, playlists, ..., profile, rules }; all of it
//                                      (full) without since or when too old; 204 when
//                                      nothing did. Songs come without stats and stars.
//   GET  /api/stats [?since=srev]      the profile's songs' stats since its stats
//                                      revision (4.3, statsChanges): { rev, full, songs,
//                                      playlistListened? }
//   GET  /api/statistics               { statistics, srev }: the profile's Statistics totals
//   GET  /api/shared                   { playlists }: the playlists others share, by their
//                                      details (name, owner, songCount, seconds; 4.3)
//   GET  /api/shared/:id               { playlist }: one of them with its songs
//   POST /api/commands { commands, rev?, srev?, client? }
//                                      { rev, srev, results } (see @flow/core/commands); with
//                                      the app's revisions also what changed since
//                                      (changes, stats), which its live channel then
//                                      does not send again
//   PUT  /api/songs/:id?meta=...       upload a song; the body is the file:
//                                      { existing, id, rev, names? }. One the
//                                      server has already is not taken: its
//                                      names come back (an app asks when they
//                                      differ); meta.onExisting "new" takes it
//                                      as a song of its own all the same
//                                      (meta.convert { alwaysMp3, quality, keepMp3 }:
//                                      the app's MP3 choice; Ogg Vorbis becomes MP3
//                                      regardless, in the background after the batch)
//   GET  /api/songs/:id/audio          the song's file; with ?vorbis=0 (an app that
//                                      cannot play Ogg Vorbis: the iPhone) such a
//                                      song as Ogg Opus, converted once (vorbis.js)
//   GET  /api/songs/:id/peaks          { peaks }: its waveform, for an app's trim
//   GET  /api/songs/:id/lyrics         { lyrics: { found, synced, plain, instrumental, source, v } }
//                                      (only with the "lyrics" feature; lyrics.js), 502
//                                      when LRCLIB cannot be reached
//   PUT  /api/songs/:id/lyrics { lines: [{ t, end, text }] | null }
//                                      { lyrics }: lyrics written or edited in an
//                                      app, kept for good (source "own"); null
//                                      gives the song looked-up ones again
//                                      (feature "ownLyrics"), 400 when only some
//                                      lines have times
//   GET  /api/lyrics                   { songs: { <song id>: stamp } }: the songs
//                                      with lyrics kept (found or not), the stamp
//                                      changing with them (feature "lyricsSync":
//                                      the apps keep copies)
//   POST /api/lyrics { ids }           { lyrics: { <song id>: { ...lyrics, v } } }:
//                                      those of up to 200 songs, v their stamp
//   POST /api/songs/:id/trim { start, end, base, cut }
//                                      its file cut (only when /api/hello lists
//                                      the "trim" feature): { song, rev } or
//                                      { skipped: 'gone' | 'repeat' | 'changed', rev };
//                                      403 for a song another profile uploaded
//   GET  /api/songs/:id/cover[?v=&size=]  the song's cover (4.3.1: WebP, size
//                                      big 512 x 512 or small 128 x 128); with ?v=
//                                      its current version, cached for good
//   POST /api/covers { ids, size }     several covers in one answer (4.3.1, at most
//                                      100): the body is a 4-byte length, a JSON
//                                      index [{ id, v, n }] and the pictures one
//                                      after another (cover.packCovers)
//   PUT  /api/songs/:id/cover[?size=]  an app's cover for a song that has none;
//                                      the body is the picture: { cover }. A WebP
//                                      512 x 512 is kept as it is (its 128 x 128
//                                      follows with ?size=small); anything else
//                                      is made into both
//   POST /api/rescan                   look through the music folder again
//   GET  /api/live?client=<id>&device=<name>
//                                      the app's live channel: events as they
//                                      happen (live.js), while the app is connected
//   GET  /api/time                     { time }: the server's clock, for playing in step
//   GET  /api/sessions/songs/:gid/audio   a song a guest brought into this app's session (sessions.js)
//   GET  /api/sessions                 { sessions, mine, request }: Active Sessions
//   POST /api/sessions { type, ... }   taking part in them (sessions.js)
//   GET  /api/radio/stream?u=&s=       an Internet Radio station played through, for
//                                      the web player (5.3.1, feature "radioRelay";
//                                      radioRelay.js): the sound only
//   GET  /api/radio/now?s=             { meta, title, name }: what that stream plays
//   POST /api/radio/check { url }      Add Radio's check: { url, name, checked }, or
//                                      { error, code } (core radioStream.js)
//   POST /api/alexa                    Amazon's requests for the Flow skill (5.5.0, feature
//                                      "alexa"; alexa.js): open to anyone, checked to be
//                                      Amazon's by their signature (alexaVerify.js) and for
//                                      this server's skill; 400 otherwise
//   GET  /api/alexa                    the signed-in profile's paired Alexas: { links, code,
//                                      reachable, endpoint, volumeStep }
//   POST /api/alexa/pair               a code to say to Alexa: { code, expiresIn }
//   POST /api/alexa/unlink { id | all }   paired Alexas taken off: the status again
//
// Downloads by the server (downloads.js; only when /api/hello lists the
// "download" feature). Without the "downloadQueue" feature (servers before
// 4.4) one batch per profile, and the routes below without :id are that
// one; with it a profile may have several, taking turns with every
// profile's, and :id (12 hex) names one of them:
//   GET    /api/downloads              { batch } (null: none; the oldest)
//   GET    /api/downloads?queue=1      also { batches (the profile's), queue
//                                      (every profile's waiting and downloading
//                                      ones: id, own, profileName, name, count, url,
//                                      state, place), done (what its batches that
//                                      finished by themselves did lately) }
//   POST   /api/downloads { url, kind, options, queue, auto, review }   a new batch: { batch };
//                                      409 with one already unless queue: true;
//                                      auto: { complete, finish } (finishes by itself)
//   DELETE /api/downloads              cancel the whole batch (the oldest)
//   DELETE /api/downloads/:id          cancel that one (the profile's only)
//   POST   /api/downloads/:id/choose { indexes }   a list read for an app that
//                                      chooses its songs (POST with review: true,
//                                      feature "downloadReview", 4.4.1) waits as
//                                      state 'review' (its items with status and
//                                      match); the songs ticked: { batch }
//   .../api/downloads/:id/items/:i/... as below, for that batch
//   POST   /api/downloads/check { url }   a playlist's Update (feature "downloadCheck"):
//                                      its link read, nothing downloaded: { listing }; the
//                                      songs ticked come back as POST /api/downloads
//                                      { items, name, source }
//   POST   /api/downloads/search { query, page }   uploads for a song's name typed
//                                      instead of a link (only with the "search"
//                                      feature): { query, artist, title, page, results }
//   GET    /api/downloads/items/:i/peaks           the song's waveform
//   GET    /api/downloads/items/:i/audio           the prepared song (Range, ?t=)
//   GET    /api/downloads/items/:i/cover           the cover found for it (item.cover: its version)
//   POST   /api/downloads/items/:i/finish { meta, start, end, playlistIds, playlist, existing }
//                                      saved into the library: { song, batch }
//   POST   /api/downloads/items/:i/retry           a song that failed, again
//   DELETE /api/downloads/items/:i     one song thrown away
//
//   GET  /api/profiles                 { profiles: [{ id, name, pin }], current }
//   POST /api/profiles { name, pin, device }        a new profile, signed in: { token, profile }
//   POST /api/profiles/login { profileId, pin, device }                  { token, profile }
//   POST /api/profiles/logout                       back to no profile
//   POST /api/profiles/rename { name, pin }         the signed-in profile (pin: its current one)
//   POST /api/profiles/pin { pin, newPin }          its PIN changed ("" for none; the master
//                                      admin's needs 4 characters, an admin's cannot be none);
//                                      only with the "pin" feature. The first profile needs a PIN
//                                      (it becomes the admin), and only a profile with one is an admin.
//   POST /api/profiles/delete { pin }               the signed-in profile, with its playlists (pin: its current one)
//
// With a password set, every other route needs the token from /api/login:
// "Authorization: Bearer <token>", or ?t=<token> on the audio (an <audio>
// element cannot send headers). Signing in to a profile gives a new token
// that says which profile it is; without a password that token is only needed
// for the profile. Profiles are behind the password, names included. Answers carry CORS headers, since the apps'
// windows are pages of their own and the equalizer can only read audio that
// says it may be read.
//
// From the internet (level 3 or 4, see @flow/core/password) the server is
// behind a proxy that does the https. Then:
//   - A proxy on this machine, or one in trustedProxies, says who the caller
//     is (X-Forwarded-For); the wrong-password waits go by that address, not
//     the proxy's. Anyone else's X-Forwarded-For is not believed.
//   - Plain http straight from a public address (this port forwarded on the
//     router) gets no answer at all: the password would cross the internet
//     unencrypted. Nor does plain http through the proxy from outside.
//   - Without a strong password nobody gets past /api/hello: at level 3 or
//     4, and whenever a request came through a proxy from outside. Except
//     the home network (atHome below): it needs no password at any level,
//     as long as the server can tell the caller is on it.
//   - A token there is a session, not a key to keep: it ends after
//     SESSION_IDLE without a request, or SESSION_MAX in all, or when the
//     server is restarted, and then only the password (POST /api/login)
//     opens a new one. A token from before (kept by an app, or from a lower
//     level) does not let anyone in. Signing in to a profile does not renew a
//     session; only the password does. /api/hello says "session: true" there,
//     so an app signs in with its password each time it starts, not with the
//     token it kept.

const crypto = require('crypto');
const fs = require('fs');
const zlib = require('zlib');
const http = require('http');
const path = require('path');
const { URL } = require('url');
const { AUDIO_EXTS } = require('@flow/core/formats');
const { isPrivateIp, isTailscaleAddress } = require('@flow/core/address');
const { PUBLIC_LEVEL, passwordProblem } = require('@flow/core/password');
const { DEFAULT_OWNER, DEFAULT_NAME } = require('@flow/core/profiles');
const {
  checkPassword, pinEntry, hashToken, checkProfileName: checkName, newProfileId, CLIENT_ID,
} = require('./config');
const { DownloadError } = require('./downloads');
const cover = require('@flow/core/cover');
const { NONE: NO_LYRICS } = require('@flow/core/lyrics');
const tools = require('./tools');
const { SessionError } = require('./sessions');
const { createVorbis } = require('./vorbis');
const { createAdminRoutes } = require('./admin');
const { createPairing, LIFE_MS: PAIR_LIFE_MS } = require('./pairing');
const { createGuests } = require('./guests');
const { createRadioRelay } = require('./radioRelay');

// 2 (4.3): the library comes as what changed (GET /api/library?since=), the
// stats apart from it, Favourites as playlists, changes pushed on the live channel.
const PROTOCOL = 2;
// What this server can do beyond its protocol, for apps that know to ask.
// admin: /api/admin for admin profiles (admin.js).
// smartPlaylists: a playlist's rules are kept (4.0). pair: QR codes' pairing codes (4.0).
// playlistGroups: the groups' commands and each owner's groups in the library (4.5).
// followedInGroups: followed playlists put into groups too, kept in the group's followed (4.5.1).
// sharedGroups: groups shared (with their playlists) and followed, sharedGroups and groupFollows in the library (4.5.3).
// multiGroups: a playlist in several groups (its `groups`), addPlaylistToGroup and removePlaylistFromGroup (4.5.3).
const FEATURES = ['profiles', 'admin', 'pin', 'statistics', 'radioStats', 'smartPlaylists', 'pair', 'playlistGroups', 'followedInGroups', 'sharedGroups', 'multiGroups', 'radioFavs', 'radioRelay', 'collabPlaylists'];
const MAX_JSON = 8 * 1024 * 1024;
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024;
const MAX_COVER = 4 * 1024 * 1024;
// Alexa's requests are a few kilobytes.
const MAX_ALEXA = 256 * 1024;
// Level 3 and 4 sessions: an open app keeps its live channel, whose token is checked
// at every ping, so the idle time only ends the session of an app that was closed or asleep.
const SESSION_IDLE = 30 * 60 * 1000;
const SESSION_MAX = 24 * 60 * 60 * 1000;

const MIME = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.opus': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
};

class HttpError extends Error {
  /** `extra`: more fields for the answer's JSON (an error's code). */
  constructor(status, message, extra = undefined) {
    super(message);
    this.status = status;
    if (extra) this.extra = extra;
  }
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
}

// Answers larger than this go compressed to an app that takes gzip (4.3).
const GZIP_FROM = 1024;

// Answers larger than this are packed beside the server's work (4.3.5: the
// whole library of 100 000 songs, 40 MB, took a third of a second in one go).
const GZIP_APART = 256 * 1024;

function sendJson(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
  const send = (out, gzipped) => {
    if (gzipped) headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = out.length;
    res.writeHead(status, headers);
    res.end(out);
  };
  if (body.length <= GZIP_FROM || !/\bgzip\b/.test(String((res.req && res.req.headers['accept-encoding']) || ''))) {
    send(body, false);
    return;
  }
  if (body.length < GZIP_APART) {
    send(zlib.gzipSync(body, { level: 6 }), true);
    return;
  }
  zlib.gzip(body, { level: 6 }, (err, packed) => {
    if (res.destroyed) return;
    if (err) send(body, false);
    else send(packed, true);
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_JSON) {
        reject(new HttpError(413, 'That request is too large.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try {
        // A body of null, a number or a text is no request: read as none.
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(body && typeof body === 'object' ? body : {});
      } catch {
        reject(new HttpError(400, 'That request is not valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

/** Sends a file, or the part of it the Range header asks for. */
function sendFile(req, res, file) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    throw new HttpError(404, 'The song\'s file is missing on the server.');
  }
  const size = st.size;
  const headers = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    'Last-Modified': st.mtime.toUTCString(),
  };
  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = size ? end - start + 1 : 0;
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || !size) {
    res.end();
    return;
  }
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

/**
 * A song's cover. Its version is the ETag; asked for with ?v= of the current
 * version, it never changes (a new cover is a new version, a new address).
 */
function sendCover(req, res, url, found) {
  if (!found) throw new HttpError(404, 'This song has no cover.');
  // The two sizes of one version are two pictures.
  const etag = `"${found.version}${url.searchParams.get('size') === 'small' ? '-s' : ''}"`;
  const headers = {
    'Content-Type': 'image/jpeg',
    ETag: etag,
    'Cache-Control': url.searchParams.get('v') === found.version ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (String(req.headers['if-none-match'] || '').split(/\s*,\s*/).includes(etag)) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  let body;
  try {
    body = fs.readFileSync(found.file);
  } catch {
    throw new HttpError(404, 'This song has no cover.');
  }
  headers['Content-Type'] = cover.pictureType(body);
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** The size a cover is asked for in: 'small' (128) or 'big' (512, also when left out). */
const coverSize = (url) => (url.searchParams.get('size') === 'small' || url.searchParams.get('size') === '128' ? 'small' : 'big');

/** A request's body, at most `max` bytes. */
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    // Too large by what it says: answered without reading it.
    if (Number(req.headers['content-length']) > max) {
      req.resume();
      reject(new HttpError(413, 'That file is too large.'));
      return;
    }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(new HttpError(413, 'That file is too large.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('aborted', () => reject(new HttpError(400, 'The upload was interrupted.')));
    req.on('error', reject);
  });
}

// Wrong passwords: each one from the same address waits twice as long as the
// one before (1 s, 2 s, 4 s... up to 5 minutes), which makes guessing a password
// hopeless without ever locking out the right one for long. Many addresses
// at once (from the internet, a botnet) are held back together: after
// GLOBAL_TRIES wrong ones within GLOBAL_WINDOW, nobody may try until the
// oldest is out of it. Devices already signed in are not held back.
const GLOBAL_TRIES = 30;
const GLOBAL_WINDOW = 10 * 60 * 1000;

function createThrottle() {
  const failures = new Map(); // ip -> { count, until }
  let recent = []; // when the last wrong tries were, from anywhere
  return {
    check(ip) {
      const now = Date.now();
      const f = failures.get(ip);
      if (f && f.until > now) {
        throw new HttpError(429, `Too many wrong tries. Wait ${Math.ceil((f.until - now) / 1000)} seconds.`);
      }
      recent = recent.filter((t) => t > now - GLOBAL_WINDOW);
      if (recent.length >= GLOBAL_TRIES) {
        throw new HttpError(429, `Too many wrong tries on this server lately. Wait ${Math.ceil((recent[0] + GLOBAL_WINDOW - now) / 60000)} minutes.`);
      }
    },
    fail(ip) {
      const now = Date.now();
      const f = failures.get(ip) || { count: 0, until: 0 };
      f.count += 1;
      f.until = now + Math.min(300000, 1000 * 2 ** (f.count - 1));
      failures.set(ip, f);
      recent.push(now);
      // Many addresses: the ones quiet for an hour are forgotten.
      if (failures.size > 10000) {
        for (const [key, v] of failures) if (v.until < now - 3600000) failures.delete(key);
      }
    },
    ok(ip) {
      failures.delete(ip);
    },
  };
}

// Headers a proxy adds. Any of them on a request means a proxy passed it on,
// whether or not what they say is believed.
const PROXY_HEADERS = ['x-forwarded-for', 'x-real-ip', 'forwarded'];

/** An address without the IPv4-in-IPv6 prefix, brackets or (IPv4) port. */
function bareIp(value) {
  const a = String(value || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, '');
  return /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(a) ? a.replace(/:\d+$/, '') : a;
}

const isLoopback = (ip) => ip === '::1' || /^127\./.test(ip);

function createHttpServer({
  config, library, version, log = () => {}, tailscale = () => null, downloads = null, live = null, sessions = null, activity = null, backups = null,
  lyrics = null, push = null, alexa = null,
}) {
  const throttle = createThrottle();
  // QR codes' pairing codes, in memory only.
  const pairing = createPairing();
  // Guests from other servers in this one's sessions (guests.js).
  const guests = live && sessions ? createGuests({
    config, library, live, sessions, log, helpers: {
      HttpError, sendJson, sendFile, sendCover, readJsonBody,
    },
  }) : null;
  // What is noted about the profiles for the admins (activity.js); left out by tests that need none.
  const note = activity || {
    created() {}, seen() {}, left() {}, failed() {}, uploaded() {},
  };
  // An app gone from its live channel was last seen then.
  if (live) {
    live.onClose((client, info) => {
      if (info && info.profileId) note.left(info.profileId);
    });
  }
  const vorbis = createVorbis({ home: () => config.home, ffmpeg: tools.ffmpeg, log });
  // Internet Radio played through for the web player (5.3.1).
  const radio = createRadioRelay({ log });
  // Sessions of levels 3 and 4 do not outlive the server's run.
  const startedAt = Date.now();

  const trustedProxy = (ip) => isLoopback(ip) || config.get().trustedProxies.includes(ip);

  /**
   * Who a request is from. socket: the machine that connected. ip: the
   * caller, as a trusted proxy says (the last address in X-Forwarded-For it
   * did not add itself), else the socket. proxied: a proxy passed it on.
   * outside: it came through a proxy from outside the home network and the
   * tailnet, or from a proxy that is not trusted (so from who knows where).
   * https: false when the proxy says the caller used plain http.
   */
  function clientOf(req) {
    const socket = bareIp(req.socket.remoteAddress);
    const proxied = PROXY_HEADERS.some((h) => req.headers[h] !== undefined);
    const trusted = proxied && trustedProxy(socket);
    let ip = socket;
    if (trusted) {
      const hops = String(req.headers['x-forwarded-for'] || '').split(',').map(bareIp).filter(Boolean);
      while (hops.length > 1 && trustedProxy(hops[hops.length - 1])) hops.pop();
      ip = hops.pop() || bareIp(req.headers['x-real-ip']) || socket;
    }
    const proto = String(req.headers['x-forwarded-proto'] || (/proto=([a-z]+)/i.exec(String(req.headers.forwarded || '')) || [])[1] || '')
      .split(',')[0].trim().toLowerCase();
    // A proxy that is not trusted is told about once, in the log: its callers
    // all look like it, so the wrong-password waits are shared by them.
    if (proxied && !trusted && !untrustedSeen.has(socket) && untrustedSeen.size < 100) {
      untrustedSeen.add(socket);
      log(`Requests come through a proxy at ${socket} that is not trusted. If it is yours: flow-server --trusted-proxy ${socket}`);
    }
    return {
      socket, ip, proxied, trusted, outside: proxied && (!trusted || !isPrivateIp(ip)), proto, https: proto !== 'http',
    };
  }
  const untrustedSeen = new Set();

  /** Why a request gets no answer at all (see the top), or ''. */
  function refusal(client) {
    if (!isPrivateIp(client.socket) && !config.get().trustedProxies.includes(client.socket)) {
      return 'This Flow Server does not answer the internet over plain http. Use its https address, or Tailscale.';
    }
    if (client.outside && !client.https) return 'This Flow Server is not used over plain http from the internet. Use its https address.';
    // Chosen to be reached from the home network (and Tailscale) only: a
    // proxy still passing the internet on to it (left over from level 3 or
    // 4, or set up by hand) gets nothing.
    const { level } = config.get();
    if (client.outside && level && level < PUBLIC_LEVEL) {
      return `This Flow Server is set to level ${level}, not reachable from the internet. On the server, choose level 3 or 4 with install.sh (on Windows: level 4 in Flow Server Settings) to use it from outside.`;
    }
    return '';
  }

  /**
   * A caller on the home network, as far as can be told: a private address
   * (not Tailscale's, which is away from home), arrived directly or through a
   * proxy that names the caller. Not trusted when it cannot be known: a proxy
   * (on this machine, or one that is trusted) that passed on nothing about
   * who called looks like a caller from home but may be anyone, and so does
   * the loopback.
   */
  function atHome(client) {
    if (client.outside || !isPrivateIp(client.ip) || isLoopback(client.ip) || isTailscaleAddress(client.ip)) return false;
    return client.proxied || !trustedProxy(client.socket);
  }

  /** At level 3 and 4 the home network is let in without the password the internet needs. */
  const openAtHome = (client) => config.get().level >= PUBLIC_LEVEL && atHome(client);

  /** Why a request only gets /api/hello (the server is open to the internet without a strong password), or ''. */
  function lockReason(client) {
    const cfg = config.get();
    if ((cfg.level < PUBLIC_LEVEL && !client.outside) || (cfg.password && cfg.password.strong) || atHome(client)) return '';
    return cfg.password
      ? 'This Flow Server can be reached from the internet, and its password is too weak for that, so it lets no one in. On the server, set a stronger one: flow-server set-password'
      : 'This Flow Server can be reached from the internet but has no password, so it lets no one in. On the server, set one: flow-server set-password';
  }

  function checkExposure(client, isHello) {
    const refused = refusal(client);
    if (refused) throw new HttpError(403, refused);
    const locked = isHello ? '' : lockReason(client);
    if (locked) throw new HttpError(403, locked);
  }

  function tokenOf(req, url) {
    const auth = String(req.headers.authorization || '');
    const m = /^Bearer\s+(\S+)$/i.exec(auth);
    return m ? m[1] : url.searchParams.get('t') || '';
  }

  /** Whether a token's session is over (levels 3 and 4 only; below, a token lasts). */
  function sessionEnded(entry, cfg, now = Date.now()) {
    if (!(cfg.level >= PUBLIC_LEVEL)) return false;
    // Made at home without the password: never a session away from home.
    return !!entry.noPassword || entry.createdAt < startedAt
      || now - Math.max(entry.lastSeenAt, entry.createdAt) > SESSION_IDLE || now - entry.createdAt > SESSION_MAX;
  }

  /**
   * The request's token entry (null: none). Throws 401 unless the request may
   * in; without a password everyone may, and so may the home network at
   * level 3 and 4 (there a token only says which profile this is, whatever
   * its age; a session that ended counts for nothing away from home).
   */
  function requireAuth(req, url, client) {
    return authorize(tokenOf(req, url), client);
  }

  /** requireAuth for a token in hand (an open live stream checks its own again and again). */
  function authorize(token, client) {
    const cfg = config.get();
    const hash = token ? hashToken(token) : '';
    const found = (hash && cfg.tokens.find((t) => t.hash === hash)) || null;
    const open = !cfg.password || openAtHome(client);
    const ended = !!found && !open && sessionEnded(found, cfg);
    const entry = ended || (!found && !open) ? null : found;
    if (!entry && !open) {
      throw new HttpError(401, ended ? 'This session has ended. This server needs its password again.' : 'This server needs its password.');
    }
    // Remembered once an hour at most (a session, once a minute, for its idle
    // time): no write to disk for every request.
    const every = cfg.level >= PUBLIC_LEVEL ? 60000 : 3600000;
    if (entry && Date.now() - entry.lastSeenAt > every) {
      config.set({ tokens: cfg.tokens.map((t) => (t.hash === hash ? { ...t, lastSeenAt: Date.now() } : t)) });
    }
    return entry;
  }

  /**
   * The server's profiles. One the command line made (flow-server profiles
   * add, install.sh) gets its part of the library here, the first time it is
   * looked for: the library is the running server's to write.
   */
  function allProfiles() {
    const list = config.get().profiles;
    const have = library.profileIds();
    for (const p of list) if (!have.includes(p.id)) library.createProfile(p.id);
    return list;
  }

  /** The profile a request is signed in to, or null. A disabled one counts as none. */
  function profileOf(entry) {
    if (!entry || !entry.profileId) return null;
    const p = allProfiles().find((x) => x.id === entry.profileId);
    return p && !p.disabled ? p : null;
  }

  // The admins' routes (admin.js), and deleting a profile, which they share.
  const admin = createAdminRoutes({
    config,
    library,
    downloads,
    live,
    sessions,
    backups,
    activity: activity || {
      lastSeen: (p) => p.lastSeenAt || 0, failed() {}, failures: () => [], clearFailures() {}, uploads: () => [],
    },
    tools,
    version,
    startedAt,
    throttle,
    issueToken,
    createProfile: (name, pin, { entry, ip }) => makeProfile(name, pin, { ip, device: entry ? entry.device : ip }),
    log,
    HttpError,
    sendJson,
    readJsonBody,
    allProfiles,
  });

  /**
   * The admins' rules as they touch the app asking (`profile` signed in to, or
   * null): whether it may make profiles, and whether songs others added are
   * theirs to delete.
   */
  function rulesFor(profile) {
    const cfg = config.get();
    const admin = !!(profile && profile.admin);
    return {
      createProfiles: admin || cfg.profileCreation !== 'admins' || !cfg.profiles.length,
      songDelete: admin ? 'anyone' : cfg.songDelete,
    };
  }

  const publicProfile = (p) => (p ? {
    id: p.id, name: p.name, pin: !!p.pin, createdAt: p.createdAt, admin: !!p.admin, master: !!p.master,
  } : null);

  /** The app's install id from a request body (or the token it carries on from), or ''. */
  function clientIdOf(body, entry) {
    const id = String((body && body.client) || (entry && entry.client) || '');
    return CLIENT_ID.test(id) ? id : '';
  }

  /**
   * A new token for `device`, replacing its old one. `client`: the app's
   * install id; with one, only that app's old token is replaced (two PCs of
   * the same name are two devices), along with one its machine had from
   * before apps sent it. `session`: the token entry it carries on from (a
   * profile signed in to), which keeps the session's start: only the
   * password makes a session a new one (`proven`: it was just given). A
   * token made with neither (a profile signed in to on the home network,
   * which needs no password) only says which profile this is: away from
   * home it is no session.
   */
  function issueToken(device, profileId, session = null, client = '', proven = false) {
    const cfg = config.get();
    const now = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const tokens = cfg.tokens.filter((t) => (client ? t.client !== client && !(t.device === device && !t.client) : t.device !== device));
    const noPassword = session ? !!session.noPassword : !proven;
    tokens.push({
      hash: hashToken(token), device, client, createdAt: session ? session.createdAt : now, lastSeenAt: now, profileId, ...(noPassword ? { noPassword: true } : {}),
    });
    config.set({ tokens: tokens.slice(-50) });
    return token;
  }

  function checkProfileName(name, exceptId = null) {
    try {
      return checkName(config.get().profiles, name, exceptId);
    } catch (err) {
      throw new HttpError(err.status || 400, err.message);
    }
  }

  function setToken(entry, patch) {
    const cfg = config.get();
    config.set({ tokens: cfg.tokens.map((t) => (t.hash === entry.hash ? { ...t, ...patch } : t)) });
  }

  /** A new profile, as kept (the first one is an admin: config.js). */
  function makeProfile(rawName, rawPin, { ip, device }) {
    const name = checkProfileName(rawName);
    const cfg = config.get();
    if (!cfg.profiles.length && !cfg.adminSeeded && !rawPin) throw new HttpError(400, 'The first profile becomes this server\'s admin, so it needs a PIN.');
    const id = newProfileId();
    config.set({ profiles: [...config.get().profiles, { id, name, createdAt: Date.now(), pin: pinEntry(String(rawPin || '')) }] });
    library.createProfile(id);
    log(`Profile made: ${name} (${device})`);
    note.created(id, { ip, device });
    return config.get().profiles.find((p) => p.id === id);
  }

  async function profiles(req, res, entry, action, { ip }) {
    const body = req.method === 'POST' ? await readJsonBody(req) : {};
    const device = String(body.device || (entry && entry.device) || ip).slice(0, 80);
    const current = profileOf(entry);
    if (action === 'list') {
      return sendJson(res, 200, {
        profiles: allProfiles().map(publicProfile),
        current: current ? current.id : null,
        createProfiles: rulesFor(current).createProfiles,
      });
    }
    if (action === 'create') {
      if (!rulesFor(current).createProfiles) throw new HttpError(403, 'On this server only an admin can make new profiles.');
      const made = makeProfile(body.name, body.pin, { ip, device });
      return sendJson(res, 200, { token: issueToken(device, made.id, entry, clientIdOf(body, entry)), profile: publicProfile(made) });
    }
    if (action === 'login') {
      throttle.check(ip);
      const profile = allProfiles().find((p) => p.id === String(body.profileId || ''));
      if (!profile) throw new HttpError(404, 'That profile no longer exists.');
      if (profile.disabled) throw new HttpError(403, `The profile "${profile.name}" has been disabled by an admin.`);
      if (profile.pin && !checkPassword(profile.pin, String(body.pin || ''))) {
        throttle.fail(ip);
        log(`Wrong PIN for profile ${profile.name} from ${ip}`);
        note.failed('pin', { profile, ip, device });
        throw new HttpError(403, 'Wrong PIN for this profile.');
      }
      throttle.ok(ip);
      log(`Signed in: ${device} as ${profile.name}`);
      note.seen(profile.id, { ip, device });
      return sendJson(res, 200, { token: issueToken(device, profile.id, entry, clientIdOf(body, entry)), profile: publicProfile(profile) });
    }
    if (action === 'logout') {
      if (current) note.left(current.id);
      if (entry) setToken(entry, { profileId: null });
      return sendJson(res, 200, {});
    }
    if (!current) throw new HttpError(409, 'Log in to a profile first.');
    // Its own name and PIN change only with its current PIN, and only with it is the profile deleted.
    if (action === 'rename' || action === 'pin' || action === 'delete') {
      throttle.check(ip);
      if (current.pin && !checkPassword(current.pin, String(body.pin || ''))) {
        throttle.fail(ip);
        log(`Wrong PIN for profile ${current.name} from ${ip}`);
        note.failed('pin', { profile: current, ip, device });
        throw new HttpError(403, body.pin ? 'Wrong current PIN.' : 'Enter the current PIN.');
      }
      throttle.ok(ip);
    }
    if (action === 'pin') {
      const pin = String(body.newPin || '');
      // The master admin's PIN as on the command line: at least 4 characters at every level.
      const problem = current.master ? passwordProblem(pin, 1, 'master admin\'s PIN') : '';
      if (problem) throw new HttpError(400, problem);
      if (current.admin && !pin) throw new HttpError(400, 'An admin profile needs a PIN.');
      config.set({ profiles: config.get().profiles.map((p) => (p.id === current.id ? { ...p, pin: pinEntry(pin) } : p)) });
      log(pin ? `Profile ${current.name} changed its PIN` : `Profile ${current.name} removed its PIN`);
      return sendJson(res, 200, { profile: publicProfile({ ...current, pin: !!pin }) });
    }
    if (action === 'rename') {
      const name = checkProfileName(body.name, current.id);
      config.set({ profiles: config.get().profiles.map((p) => (p.id === current.id ? { ...p, name } : p)) });
      log(`Profile renamed: ${current.name} -> ${name}`);
      // Others see the name under the playlists it shares.
      library.touch();
      return sendJson(res, 200, { profile: publicProfile({ ...current, name }) });
    }
    if (action === 'delete') {
      admin.removeProfile(current);
      log(`Profile deleted: ${current.name}`);
      return sendJson(res, 200, {});
    }
    throw new HttpError(404, 'Nothing here.');
  }

  /** A pairing code traded for the password (a QR code scanned); wrong codes wait as wrong passwords do. */
  async function redeemPairing(req, res, { ip }) {
    throttle.check(ip);
    const body = await readJsonBody(req);
    const password = pairing.redeem(body.code);
    if (password === null) {
      throttle.fail(ip);
      throw new HttpError(404, 'That code was used already or is older than 10 minutes. Ask for a new QR code.');
    }
    throttle.ok(ip);
    log(`A pairing code was used from ${ip}`);
    sendJson(res, 200, { password });
  }

  async function login(req, res, { ip }) {
    throttle.check(ip);
    const body = await readJsonBody(req);
    const cfg = config.get();
    // An app that sends no password (it relied on an old token) is turned
    // away at once; that is no guess, so it costs no wait.
    if (cfg.password && !(typeof body.password === 'string' && body.password)) {
      throw new HttpError(401, 'This server needs its password.');
    }
    if (!checkPassword(cfg.password, String(body.password || ''))) {
      throttle.fail(ip);
      log(`Wrong password from ${ip}`);
      note.failed('password', { ip, device: String(body.device || '').slice(0, 80) });
      throw new HttpError(401, 'Wrong password.');
    }
    throttle.ok(ip);
    const device = String(body.device || ip).slice(0, 80);
    // A device signing in again replaces its old token rather than piling up.
    const token = issueToken(device, null, null, clientIdOf(body), true);
    log(`Signed in: ${device}`);
    sendJson(res, 200, { token });
  }

  /** The body of a PUT written to a hidden file in the music folder. */
  function receiveFile(req, ext) {
    return new Promise((resolve, reject) => {
      const tmp = path.join(library.musicDir, `.flow-upload-${crypto.randomBytes(6).toString('hex')}${ext}`);
      const out = fs.createWriteStream(tmp);
      let size = 0;
      let failed = false;
      const fail = (err) => {
        if (failed) return;
        failed = true;
        out.destroy();
        fs.rm(tmp, { force: true }, () => {});
        reject(err);
      };
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_UPLOAD) {
          fail(new HttpError(413, 'That file is too large.'));
          req.destroy();
        }
      });
      req.on('aborted', () => fail(new HttpError(400, 'The upload was interrupted.')));
      req.on('error', fail);
      out.on('error', (err) => fail(new HttpError(507, `The server could not save the file: ${err.message}`)));
      out.on('finish', () => {
        if (failed) return;
        const expected = Number(req.headers['content-length']);
        if (Number.isFinite(expected) && expected !== size) {
          fail(new HttpError(400, 'The upload was interrupted.'));
          return;
        }
        resolve(tmp);
      });
      req.pipe(out);
    });
  }

  async function upload(req, res, url, id, profileId, { ip, device }) {
    let meta;
    try {
      meta = JSON.parse(url.searchParams.get('meta') || '{}');
    } catch {
      throw new HttpError(400, 'The song\'s details could not be read.');
    }
    const ext = '.' + String(meta.format || '').toLowerCase();
    if (!AUDIO_EXTS.includes(ext)) throw new HttpError(415, `${ext} is not a format Flow plays.`);
    // The app was told the song is here under other names and wants it as a new one.
    const asNew = meta.onExisting === 'new';
    const known = (s) => ({ existing: true, id: s.id, rev: library.rev, names: { artist: s.artist, title: s.title, mix: s.mix } });
    const existing = asNew ? null : library.existingFor(id, meta);
    if (existing) {
      // Already here (sent twice, or the same source uploaded by another
      // app): the file is not needed.
      req.resume();
      req.on('end', () => sendJson(res, 200, known(existing)));
      return;
    }
    // The batch's conversions wait until its files are in (library.js).
    library.uploadStarted();
    let tmp;
    try {
      tmp = await receiveFile(req, ext);
    } finally {
      library.uploadEnded();
    }
    const again = asNew ? null : library.existingFor(id, meta);
    if (again) {
      fs.rmSync(tmp, { force: true });
      sendJson(res, 200, known(again));
      return;
    }
    const song = library.addUploaded(tmp, id, meta, meta.playlistIds, profileId);
    log(`Uploaded: ${[song.artist, song.title].filter(Boolean).join(' - ')}`);
    note.uploaded(song.id, { profileId: profileId || '', ip, device });
    sendJson(res, 200, { existing: false, id: song.id, rev: library.rev });
  }

  /**
   * An app's cover for one of the songs: taken when the song has none yet
   * (the server's own search may have found one first). A JPEG; one that is
   * not 512 x 512 is made so with ffmpeg, when there is one.
   */
  async function uploadCover(req, res, id, size) {
    if (!library.data.songs.some((s) => s.id === id)) {
      req.resume();
      throw new HttpError(404, 'That song is not on the server.');
    }
    const picture = await readBody(req, MAX_COVER);
    const dims = cover.imageSize(picture);
    if (!dims) throw new HttpError(415, 'A cover is a picture (WebP, JPEG or PNG).');
    // 4.3.1: the app's own thumbnail of the cover it sent just before.
    if (size === 'small') {
      if (!cover.isWebp(picture) || dims.width !== cover.THUMB || dims.height !== cover.THUMB) throw new HttpError(415, 'A thumbnail is a WebP of 128 x 128.');
      return sendJson(res, 200, { cover: library.setThumbnail(id, picture), rev: library.rev });
    }
    // A WebP of the right size is kept as it is; anything else is made into both sizes.
    // Without ffmpeg (nothing could be made of it) a 512 x 512 picture is kept as it is too.
    const square = dims.width === cover.SIZE && dims.height === cover.SIZE;
    const ready = square && (cover.isWebp(picture) || !tools.ffmpeg());
    if (!ready && !tools.ffmpeg()) throw new HttpError(415, 'This server needs ffmpeg to take that picture.');
    const version = await library.setCover(id, ready ? null : picture, { onlyIfNone: true, big: ready ? picture : null });
    if (!version) throw new HttpError(415, 'The picture could not be read.');
    sendJson(res, 200, { cover: version, rev: library.rev });
  }

  /** Several covers in one answer (POST /api/covers): what the apps' lists show, as they come into sight. */
  async function coverBatch(req, res) {
    const body = await readJsonBody(req);
    const size = body && (body.size === 'small' || body.size === 128) ? 'small' : 'big';
    const items = [];
    for (const id of (Array.isArray(body && body.ids) ? body.ids : []).slice(0, 100).map(String)) {
      if (!cover.ID_RE.test(id)) continue;
      const found = library.coverOf(id, size);
      if (!found) continue;
      try {
        items.push({ id, v: found.version, bytes: fs.readFileSync(found.file) });
      } catch {
        // Gone meanwhile: not in this answer.
      }
    }
    const packed = cover.packCovers(items);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': packed.length, 'Cache-Control': 'no-store' });
    res.end(packed);
  }

  async function route(req, res) {
    cors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const url = new URL(req.url, 'http://flow');
    const p = url.pathname.replace(/\/+$/, '');
    const is = (method, pattern) => (method === req.method || (method === 'GET' && req.method === 'HEAD')) && pattern.test(p);
    const client = clientOf(req);

    if (is('GET', /^\/api\/hello$/)) {
      checkExposure(client, true);
      const cfg = config.get();
      // From home at level 3 and 4 no password is asked for, so none is announced.
      const home = openAtHome(client);
      // Downloading only with yt-dlp and ffmpeg on the machine.
      const features = [...FEATURES, ...(downloads && downloads.available() ? ['download', 'search', 'downloadCheck', 'downloadQueue', 'downloadReview', ...(live ? ['downloadsLive'] : [])] : []), ...(live ? ['sessions', 'sessionRules'] : []),
        ...(tools.ffmpeg() ? ['trim'] : []), ...(lyrics ? ['lyrics', 'ownLyrics', 'lyricsSync'] : []), ...(guests && cfg.guests ? ['guests'] : []), ...(alexa && sessions ? ['alexa'] : [])];
      const answer = {
        app: 'flow-server', protocol: PROTOCOL, features, version, id: cfg.id, name: cfg.name, password: !!cfg.password && !home,
      };
      // Where the server is on the tailnet, for the apps' Remote address. Only
      // to askers on our own networks: not to whoever a proxy passes through.
      // Not at level 1, the home network only.
      const ts = cfg.level === 1 ? null : tailscale();
      if (ts && !client.proxied && isPrivateIp(client.socket)) answer.tailscale = { ip: ts.ip, dns: ts.dns, port: req.socket.localPort };
      // Its https address on the internet, for the same: no secret, anyone
      // who got here through it knows it already.
      if (cfg.level >= PUBLIC_LEVEL && cfg.publicUrl) answer.publicUrl = cfg.publicUrl;
      // Tokens are sessions here: apps sign in with the password each time they start.
      if (cfg.level >= PUBLIC_LEVEL && !home) answer.session = true;
      return sendJson(res, 200, answer);
    }
    if (is('GET', /^\/api\/check$/)) {
      // What the server made of this request, for flow-server doctor: whether
      // a proxy in front passes on who is calling and how. Nothing the
      // caller doesn't know already, except whether the server lets anyone in.
      checkExposure(client, true);
      const locked = lockReason(client);
      return sendJson(res, 200, {
        proxied: client.proxied, trusted: client.trusted, ip: client.ip, proto: client.proto || null, level: config.get().level, locked: locked || null,
      });
    }
    checkExposure(client, false);
    if (is('POST', /^\/api\/login$/)) return login(req, res, client);
    if (is('POST', /^\/api\/pair\/redeem$/)) return redeemPairing(req, res, client);
    // Amazon has no token: its requests are checked by their signature (alexa.js).
    if (alexa && p === '/api/alexa' && req.method === 'POST') return alexaRequest(req, res);
    // A guest: on the home network (Tailscale is away from home), with its own pass.
    if (guests && p.startsWith('/api/guest/')) {
      const home = !client.outside && isPrivateIp(client.ip) && !isTailscaleAddress(client.ip);
      return guests.route(req, res, p, url, client, home);
    }

    if (!p.startsWith('/api/')) throw new HttpError(404, 'Nothing here. This is a Flow Server; open it in the Flow app.');
    const entry = requireAuth(req, url, client);
    const profile = profileOf(entry);
    const profileId = profile ? profile.id : null;

    if (is('GET', /^\/api\/library$/)) {
      const since = url.searchParams.get('since');
      // An app asking about another profile than it is signed in to (it
      // switched, or its profile was deleted) gets the whole library, even
      // at the same revision.
      const as = url.searchParams.get('as') || '';
      const same = as === (profileId || '');
      const c = library.changes(profileId, since === null || !same ? -1 : Number(since));
      if (library.noChanges(c)) {
        res.writeHead(204);
        res.end();
        return;
      }
      return sendJson(res, 200, { ...c, profile: publicProfile(profile), rules: rulesFor(profile) });
    }
    if (is('GET', /^\/api\/stats$/)) {
      const since = url.searchParams.get('since');
      return sendJson(res, 200, library.statsChanges(profileId, since === null ? -1 : Number(since)));
    }
    if (is('GET', /^\/api\/statistics$/)) return sendJson(res, 200, library.statisticsOf(profileId));
    if (is('GET', /^\/api\/shared$/)) return sendJson(res, 200, { playlists: library.sharedDetails(profileId) });
    const shm = /^\/api\/shared\/([\w-]{1,64})$/.exec(p);
    if (shm && is('GET', /./)) {
      const one = library.sharedOne(profileId, shm[1]);
      if (!one) throw new HttpError(404, 'That playlist is no longer shared.');
      return sendJson(res, 200, { playlist: one });
    }
    if (is('GET', /^\/api\/live$/)) return openLive(req, res, url, client, entry);
    if (is('GET', /^\/api\/time$/)) return sendJson(res, 200, { time: Date.now() });
    if (is('POST', /^\/api\/pair$/)) {
      const body = await readJsonBody(req);
      const cfg = config.get();
      if (cfg.password && !checkPassword(cfg.password, String(body.password || ''))) {
        throw new HttpError(403, `The password this app keeps is not the server's any more. Enter it again in Settings.`);
      }
      const code = cfg.password ? pairing.create(String(body.password)) : '';
      if (code) log(`A pairing code was made for ${entry ? entry.device : client.ip}`);
      return sendJson(res, 200, { code, expiresIn: Math.round(PAIR_LIFE_MS / 1000) });
    }
    if (p === '/api/sessions' && (req.method === 'GET' || req.method === 'POST')) return sessionRoute(req, res, url, entry);
    const sm = /^\/api\/sessions\/songs\/([\w-]{1,64})\/audio$/.exec(p);
    if (sm && sessions && (req.method === 'GET' || req.method === 'HEAD')) {
      // The app's install id: its token's, else the one it names (no password: no token).
      const appId = (entry && entry.client) || String(url.searchParams.get('client') || '');
      const file = sessions.songFileFor(appId, sm[1]);
      if (!file) throw new HttpError(404, 'That song is not in your session.');
      return sendFile(req, res, file);
    }
    if (is('POST', /^\/api\/commands$/)) {
      const body = await readJsonBody(req);
      const result = library.runCommands(body.commands, profileId, { admin: !!(profile && profile.admin) });
      // What changed since the app's copy goes back with the answer (4.3), and not again on its live channel.
      const known = (v) => v !== undefined && v !== null && Number.isFinite(Number(v)) && Number(v) >= 0;
      if (known(body.rev) && Number(body.rev) < result.rev) {
        const c = library.changes(profileId, Number(body.rev));
        if (!c.full) result.changes = c;
      }
      if (known(body.srev) && Number(body.srev) < result.srev) {
        const s = library.statsChanges(profileId, Number(body.srev));
        if (!s.full) result.stats = s;
      }
      if (push) {
        const app = (entry && entry.client) || (CLIENT_ID.test(String(body.client || '')) ? String(body.client) : '');
        push.caughtUp(app, { rev: result.changes ? result.rev : null, srev: result.stats ? result.srev : null });
      }
      return sendJson(res, 200, result);
    }
    if (p.startsWith('/api/admin/')) {
      const me = profileOf(entry);
      if (!me || !me.admin) throw new HttpError(403, 'Only an admin profile can do this.');
      return admin.route(req, res, p, me, { entry, ip: client.ip });
    }
    const pm = /^\/api\/profiles(?:\/(login|logout|rename|pin|delete))?$/.exec(p);
    if (pm && (req.method === 'POST' || (req.method === 'GET' && !pm[1]))) {
      return profiles(req, res, entry, pm[1] || (req.method === 'GET' ? 'list' : 'create'), client);
    }
    if (is('POST', /^\/api\/rescan$/)) {
      const result = await library.scan();
      return sendJson(res, 200, { ...result, rev: library.rev });
    }
    let m = /^\/api\/songs\/([\w-]{1,64})\/audio$/.exec(p);
    if (m && (req.method === 'GET' || req.method === 'HEAD')) {
      const file = library.songFile(m[1]);
      if (!file) throw new HttpError(404, 'That song is not on the server.');
      return sendFile(req, res, url.searchParams.get('vorbis') === '0' ? await vorbis.playable(m[1], file) : file);
    }
    m = /^\/api\/songs\/([\w-]{1,64})\/peaks$/.exec(p);
    if (m && is('GET', /./)) {
      const peaks = await library.songPeaks(m[1]);
      if (!peaks) throw new HttpError(404, 'That song is not on the server.');
      return sendJson(res, 200, { peaks });
    }
    if (lyrics && is('GET', /^\/api\/lyrics$/)) return sendJson(res, 200, { songs: lyrics.index(library.data.songs) });
    if (lyrics && is('POST', /^\/api\/lyrics$/)) {
      const body = await readJsonBody(req);
      const ids = new Set((Array.isArray(body && body.ids) ? body.ids : []).slice(0, 200).map(String));
      return sendJson(res, 200, { lyrics: lyrics.many(library.data.songs.filter((s) => ids.has(s.id))) });
    }
    m = /^\/api\/songs\/([\w-]{1,64})\/lyrics$/.exec(p);
    if (m && lyrics && is('GET', /./)) {
      const song = library.data.songs.find((s) => s.id === m[1]);
      if (!song) throw new HttpError(404, 'That song is not on the server.');
      // LRCLIB still busy or out of reach after all its tries: none found
      // (nothing kept, so looked up again when an app asks next time).
      let found;
      try {
        found = await lyrics.get(song);
      } catch {
        found = { ...NO_LYRICS };
      }
      // Its stamp (v), for an app's copy (GET /api/lyrics).
      return sendJson(res, 200, { lyrics: { ...found, v: lyrics.index([song])[song.id] || '' } });
    }
    if (m && lyrics && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const song = library.data.songs.find((s) => s.id === m[1]);
      if (!song) throw new HttpError(404, 'That song is not on the server.');
      let kept;
      try {
        kept = await lyrics.put(song, body && Array.isArray(body.lines) ? body.lines : null);
      } catch (err) {
        throw new HttpError(400, err.message);
      }
      log(`Lyrics of "${[song.artist, song.title].filter(Boolean).join(' - ')}" ${kept.own ? 'edited' : 'taken back to the looked-up ones'}`);
      return sendJson(res, 200, { lyrics: { ...kept, v: lyrics.index([song])[song.id] || '' } });
    }
    m = /^\/api\/songs\/([\w-]{1,64})\/trim$/.exec(p);
    if (m && req.method === 'POST') {
      const body = await readJsonBody(req);
      // Only the profile that uploaded a song trims it (the Default / Shared
      // its own); one without an uploader, or whose uploader is gone, anyone.
      const song = library.data.songs.find((s) => s.id === m[1]);
      const by = song ? song.addedBy : '';
      const owner = by === DEFAULT_OWNER ? DEFAULT_NAME : ((by && profileOf({ profileId: by })) || {}).name;
      if (owner && by !== (profileId || DEFAULT_OWNER)) throw new HttpError(403, `This Song was uploaded by ${owner}. Only that profile can trim this song.`);
      const r = await library.trimSong(m[1], body);
      return sendJson(res, 200, { ...(r.song ? { song: { ...r.song, file: '' } } : {}), skipped: r.skipped, rev: library.rev });
    }
    m = /^\/api\/songs\/([\w-]{1,64})\/cover$/.exec(p);
    if (m && (req.method === 'GET' || req.method === 'HEAD')) return sendCover(req, res, url, library.coverOf(m[1], coverSize(url)));
    if (m && req.method === 'PUT') return uploadCover(req, res, m[1], coverSize(url));
    if (is('POST', /^\/api\/covers$/)) return coverBatch(req, res);
    m = /^\/api\/songs\/([\w-]{1,64})$/.exec(p);
    if (m && req.method === 'PUT') return upload(req, res, url, m[1], profileId, { ip: client.ip, device: entry ? entry.device : '' });
    if (p.startsWith('/api/downloads')) return downloadRoute(req, res, p, profileId, url);
    if (p.startsWith('/api/radio/')) return radioRoute(req, res, p, url, entry, client);
    if (alexa && (p === '/api/alexa' || p.startsWith('/api/alexa/'))) {
      const own = profileId || '';
      if (is('GET', /^\/api\/alexa$/)) return sendJson(res, 200, alexa.status(own));
      if (is('POST', /^\/api\/alexa\/pair$/)) return sendJson(res, 200, alexa.newCode(own));
      if (is('POST', /^\/api\/alexa\/unlink$/)) {
        const body = await readJsonBody(req);
        return sendJson(res, 200, alexa.unlink(own, { id: body && body.id, all: !!(body && body.all) }));
      }
    }
    throw new HttpError(404, 'Nothing here.');
  }

  /** One of Amazon's requests for the Flow skill: its body exactly as it came (its signature is over it). */
  async function alexaRequest(req, res) {
    const raw = await readBody(req, MAX_ALEXA);
    try {
      return sendJson(res, 200, await alexa.handle(raw, req.headers));
    } catch (err) {
      throw new HttpError(err.status || 400, err.message);
    }
  }

  /** Internet Radio through the server (radioRelay.js): the app is its token's, else its address. */
  async function radioRoute(req, res, p, url, entry, client) {
    const app = (entry && (entry.client || entry.hash)) || client.ip;
    if (p === '/api/radio/stream' && (req.method === 'GET' || req.method === 'HEAD')) {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      try {
        await radio.stream(res, { url: url.searchParams.get('u') || '', id: url.searchParams.get('s') || '', app });
      } catch (err) {
        throw new HttpError(err.status || 502, err.message, err.code ? { code: err.code } : undefined);
      }
      return;
    }
    if (p === '/api/radio/now' && req.method === 'GET') {
      return sendJson(res, 200, radio.now(url.searchParams.get('s'), app) || { meta: false, title: '', name: '', gone: true });
    }
    if (p === '/api/radio/check' && req.method === 'POST') {
      const body = await readJsonBody(req);
      try {
        return sendJson(res, 200, await radio.check(String((body && body.url) || '')));
      } catch (err) {
        throw new HttpError(err.status && err.status < 500 ? 400 : 502, err.message, { code: err.code || 'unreachable' });
      }
    }
    throw new HttpError(404, 'Nothing here.');
  }

  /**
   * The live channel (live.js) of the app whose install id is ?client=. With
   * a token that names an app, only that app may open it. ?device= is the
   * name the app goes by; ?probe=1 is flow-server doctor's test.
   */
  function openLive(req, res, url, client, entry) {
    if (!live) throw new HttpError(404, 'Nothing here.');
    const id = String(url.searchParams.get('client') || '');
    if (!CLIENT_ID.test(id)) throw new HttpError(400, 'The live channel needs the app\'s id.');
    if (entry && entry.client && entry.client !== id) throw new HttpError(403, 'That is another app\'s live channel.');
    if (!live.hasRoom(id)) throw new HttpError(503, 'Too many apps are connected to this server right now.');
    const token = tokenOf(req, url);
    const device = String(url.searchParams.get('device') || (entry && entry.device) || client.ip).replace(/\s+/g, ' ').trim().slice(0, 80);
    const describe = (e) => {
      const p = profileOf(e);
      return { profileId: p ? p.id : null, profileName: p ? p.name : '', device, ip: client.ip };
    };
    const first = describe(entry);
    if (first.profileId) note.seen(first.profileId, { ip: client.ip, device }, true);
    // The profile can change under an open channel (signed out of it): the
    // one left was last seen then.
    let was = first.profileId;
    const check = () => {
      const now = describe(authorize(token, client));
      if (now.profileId !== was) {
        if (was) note.left(was);
        if (now.profileId) note.seen(now.profileId, { ip: client.ip, device }, true);
        was = now.profileId;
      }
      return now;
    };
    // The revisions of the app's copy (4.3): its changes come on the channel from there.
    const num = (key) => {
      const v = url.searchParams.get(key);
      return v === null || v === '' || !Number.isFinite(Number(v)) ? -1 : Number(v);
    };
    live.open(req, res, {
      client: id, ...first, probe: url.searchParams.get('probe') === '1', check, rev: num('rev'), srev: num('srev'), syncProfile: first.profileId,
    });
  }

  /**
   * Active Sessions (sessions.js): GET the list and this app's place in it,
   * POST { type, ... } to take part. The app is the one its token names, or
   * (no token naming one) ?client= / the body's client.
   */
  async function sessionRoute(req, res, url, entry) {
    if (!sessions) throw new HttpError(404, 'Nothing here.');
    const body = req.method === 'POST' ? await readJsonBody(req) : {};
    const id = (entry && entry.client) || String(body.client || url.searchParams.get('client') || '');
    if (!CLIENT_ID.test(id)) throw new HttpError(400, 'Sessions need the app\'s id.');
    if (req.method === 'GET') return sendJson(res, 200, sessions.view(id));
    const p = profileOf(entry);
    const signedIn = entry ? {
      profileId: p ? p.id : null, profileName: p ? p.name : '', device: String(entry.device || ''), ip: '',
    } : null;
    return sendJson(res, 200, { ok: true, ...sessions.handle(id, body, signedIn) });
  }

  /** The server's own downloads, those of the profile signed in to (see the top). */
  async function downloadRoute(req, res, p, profileId, url) {
    if (!downloads) throw new HttpError(404, 'This server does not download songs.');
    const is = (method, pattern) => (method === req.method || (method === 'GET' && req.method === 'HEAD')) && pattern.test(p);
    if (is('GET', /^\/api\/downloads$/)) return sendJson(res, 200, downloads.get(profileId, { queue: url.searchParams.get('queue') === '1' }));
    if (is('POST', /^\/api\/downloads$/)) {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { batch: downloads.create(profileId, body) });
    }
    if (is('DELETE', /^\/api\/downloads$/)) {
      downloads.cancel(profileId);
      return sendJson(res, 200, { batch: null });
    }
    if (is('POST', /^\/api\/downloads\/check$/)) {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { listing: await downloads.check(profileId, body) });
    }
    if (is('POST', /^\/api\/downloads\/search$/)) {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await downloads.search(profileId, body));
    }
    const picked = /^\/api\/downloads\/([0-9a-f]{12})\/choose$/.exec(p);
    if (picked && req.method === 'POST') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { batch: downloads.choose(profileId, picked[1], body) });
    }
    const one = /^\/api\/downloads\/([0-9a-f]{12})$/.exec(p);
    if (one && req.method === 'DELETE') {
      downloads.cancel(profileId, one[1]);
      return sendJson(res, 200, { batch: null });
    }
    const m = /^\/api\/downloads(?:\/([0-9a-f]{12}))?\/items\/(\d{1,4})(?:\/(peaks|audio|cover|finish|retry))?$/.exec(p);
    if (!m) throw new HttpError(404, 'Nothing here.');
    const [, id = null, index, what] = m;
    if (what === 'peaks' && is('GET', /./)) return sendJson(res, 200, { peaks: downloads.peaks(profileId, index, id) });
    if (what === 'audio' && is('GET', /./)) return sendFile(req, res, downloads.audioFile(profileId, index, id));
    if (what === 'cover' && is('GET', /./)) return sendCover(req, res, url, downloads.coverFile(profileId, index, id));
    if (what === 'finish' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = await downloads.finish(profileId, index, body, id);
      return sendJson(res, 200, { ...result, rev: library.rev });
    }
    if (what === 'retry' && req.method === 'POST') return sendJson(res, 200, { batch: downloads.retry(profileId, index, id) });
    if (!what && req.method === 'DELETE') return sendJson(res, 200, { batch: downloads.discard(profileId, index, id) });
    throw new HttpError(404, 'Nothing here.');
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((err) => {
      const status = err instanceof HttpError || err instanceof DownloadError || err instanceof SessionError ? err.status : 500;
      if (status === 500) log(`Error on ${req.method} ${req.url.split('?')[0]}: ${err.stack || err}`);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      // An upload refused before its body was read: let the rest arrive and
      // be thrown away, or the app sees a broken connection, not the reason.
      if (!req.complete) req.resume();
      sendJson(res, status, { error: err.message || 'Something went wrong on the server.', ...(err.extra || {}) });
    });
  });
  // Uploads over a slow connection can take a while.
  server.requestTimeout = 0;
  server.headersTimeout = 60000;
  return server;
}

module.exports = { createHttpServer, PROTOCOL };
