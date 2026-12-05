'use strict';

// Alexa (5.5.0): Flow by voice, through a custom skill on the user's own
// Amazon account (development mode, no certification). Amazon calls this
// server straight at POST /api/alexa (https, levels 3 and 4 only); there is no
// Lambda and no account linking. Every request is checked to be Amazon's
// (alexaVerify.js) and to be for this server's skill.
//
// Pairing, once: a profile asks for a code in the app (POST /api/alexa/pair,
// 4 digits, 10 minutes) and the user says "Alexa, sag Flow verbinde 4821".
// That Alexa user (and, where Alexa tells the voice apart, that person) is
// then kept with the profile in server.json (config alexa.links) until it is
// disconnected in the app. The skill's id is learned at the first pairing, and
// requests for any other skill are refused from then on (forgotten again once
// no Alexa is paired). Pairing lets Alexa control the profile's players and
// start its playlists by name, or a song of its library by title, nothing more.
//
// Which player: the profile's apps connected now (sessions.players()): one
// playing, else the one that played last, else any. Commands go through
// sessions.controlPlayer() as a controller's (from.alexa: the volume changes
// whether or not the host shares it with its members).
//
// The app's routes (signed in, the profile's own):
//   GET  /api/alexa               { links: [{ id, at, voice }], code, reachable, endpoint, volumeStep }
//   POST /api/alexa/pair          { code, expiresIn }
//   POST /api/alexa/unlink { id | all }   the status again

const crypto = require('crypto');
const { DEFAULT_NAME } = require('@flow/core/profiles');
const { ALL_SONGS_ID } = require('@flow/core/libraryModel');
const { PUBLIC_LEVEL } = require('@flow/core/password');
const { createVerifier, VerifyError } = require('./alexaVerify');
const { MAX_ALEXA_LINKS, SKILL_ID } = require('./config');

const CODE_LIFE_MS = 10 * 60 * 1000;
// Wrong codes: this many per Alexa user within WRONG_WINDOW_MS, and this many
// from anyone, and every code waiting is thrown away.
const MAX_WRONG = 5;
const MAX_WRONG_ALL = 30;
const WRONG_WINDOW_MS = 10 * 60 * 1000;

class AlexaError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---- what Alexa says ----

const TEXTS = {
  en: {
    launch: 'Flow is listening. Say for example: play playlist Evening Mix, louder, or what\'s playing.',
    launchReprompt: 'What should Flow do?',
    more: 'Anything else?',
    help: 'You can say: pause, resume, next, previous, louder, quieter, volume 40, play playlist and its name, play song and its title, play my favourites, shuffle on, or what\'s playing. Always name Flow, for example: Alexa, tell Flow to play the next song.',
    fallback: 'I didn\'t get that. Say for example: Alexa, tell Flow next song.',
    bye: 'Bye.',
    notLinked: 'This Alexa is not connected to Flow yet. In Flow, open Settings, Flow Server, and press Connect Alexa. Then say: Alexa, tell Flow to connect, and the code.',
    codeMissing: 'Say the four digit code Flow shows, for example: connect 4 8 2 1.',
    codeWrong: 'That code is wrong or has run out. Get a new one in Flow.',
    tooManyTries: 'Too many wrong codes. Wait a few minutes.',
    linked: 'Connected. This Alexa now controls Flow for {profile}.',
    linkedVoice: 'Connected. Your voice now controls Flow for {profile}.',
    noPlayer: 'No Flow of {profile} is connected to the server right now. Open Flow on a device and try again.',
    unreachable: 'Flow on {device} is not answering right now. Try again in a moment.',
    failed: 'That did not work: {reason}',
    paused: 'Paused.',
    resumed: 'Playing.',
    next: 'Next song.',
    previous: 'Previous song.',
    startOver: 'From the start.',
    louder: 'Louder.',
    quieter: 'Quieter.',
    volumeSet: 'Volume {percent} percent.',
    volumeBad: 'Say a volume from 0 to 100.',
    shuffleOn: 'Shuffle on.',
    shuffleOff: 'Shuffle off.',
    repeatOn: 'Repeat on.',
    repeatOff: 'Repeat off.',
    playing: 'Playing {name}.',
    playingSong: 'Playing {title} by {artist}.',
    onDevice: ' On {device}.',
    noPlaylist: 'I found no playlist called {query}.',
    whichPlaylist: 'Which playlist? Say for example: play playlist Evening Mix.',
    noSong: 'I found no song called {query}.',
    whichSong: 'Which song? Say for example: play the song In the End.',
    nowPlaying: '{title} by {artist}.',
    nowPlayingTitle: '{title}.',
    nowPaused: 'Paused: ',
    nothingPlaying: 'Nothing is playing right now.',
    allSongs: 'All Songs',
    favourites: 'your Favourites',
    defaultProfile: 'Default / Shared',
  },
  de: {
    launch: 'Flow hört zu. Sag zum Beispiel: spiel Playlist Abendmix, lauter, oder was läuft gerade.',
    launchReprompt: 'Was soll Flow tun?',
    more: 'Noch etwas?',
    help: 'Du kannst sagen: Pause, weiter, nächster Song, vorheriger Song, lauter, leiser, Lautstärke 40, spiel Playlist und ihren Namen, spiel Song und seinen Titel, spiel meine Favoriten, Zufallswiedergabe an, oder was läuft gerade. Sag dabei immer Flow, zum Beispiel: Alexa, sag Flow nächster Song.',
    fallback: 'Das habe ich nicht verstanden. Sag zum Beispiel: Alexa, sag Flow nächster Song.',
    bye: 'Tschüss.',
    notLinked: 'Diese Alexa ist noch nicht mit Flow verbunden. Öffne in Flow die Einstellungen, Flow Server, und tippe auf Alexa verbinden. Sag dann: Alexa, sag Flow verbinde, und den Code.',
    codeMissing: 'Sag den vierstelligen Code aus Flow, zum Beispiel: verbinde 4 8 2 1.',
    codeWrong: 'Dieser Code stimmt nicht oder ist abgelaufen. Hol dir in Flow einen neuen.',
    tooManyTries: 'Zu viele falsche Codes. Warte ein paar Minuten.',
    linked: 'Verbunden. Diese Alexa steuert jetzt Flow von {profile}.',
    linkedVoice: 'Verbunden. Deine Stimme steuert jetzt Flow von {profile}.',
    noPlayer: 'Gerade ist kein Flow von {profile} mit dem Server verbunden. Öffne Flow auf einem Gerät und versuch es noch einmal.',
    unreachable: 'Flow auf {device} antwortet gerade nicht. Versuch es gleich noch einmal.',
    failed: 'Das hat nicht geklappt: {reason}',
    paused: 'Pausiert.',
    resumed: 'Weiter geht\'s.',
    next: 'Nächster Song.',
    previous: 'Vorheriger Song.',
    startOver: 'Von vorne.',
    louder: 'Lauter.',
    quieter: 'Leiser.',
    volumeSet: 'Lautstärke {percent} Prozent.',
    volumeBad: 'Sag eine Lautstärke von 0 bis 100.',
    shuffleOn: 'Zufallswiedergabe an.',
    shuffleOff: 'Zufallswiedergabe aus.',
    repeatOn: 'Wiederholen an.',
    repeatOff: 'Wiederholen aus.',
    playing: 'Spiele {name}.',
    playingSong: 'Spiele {title} von {artist}.',
    onDevice: ' Auf {device}.',
    noPlaylist: 'Ich habe keine Playlist {query} gefunden.',
    whichPlaylist: 'Welche Playlist? Sag zum Beispiel: spiel Playlist Abendmix.',
    noSong: 'Ich habe keinen Song {query} gefunden.',
    whichSong: 'Welcher Song? Sag zum Beispiel: spiel den Song In the End.',
    nowPlaying: '{title} von {artist}.',
    nowPlayingTitle: '{title}.',
    nowPaused: 'Pausiert: ',
    nothingPlaying: 'Gerade läuft nichts.',
    allSongs: 'alle Songs',
    favourites: 'deine Favoriten',
    defaultProfile: 'Standard / Gemeinsam',
  },
};

const langOf = (locale) => (/^de/i.test(String(locale || '')) ? 'de' : 'en');

function say(lang, key, vars = {}) {
  const text = TEXTS[lang][key] || TEXTS.en[key] || key;
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
}

// ---- finding a playlist by what was said ----

// Words said around a playlist's name, not part of it.
const FILLER = new Set(['die', 'der', 'das', 'den', 'meine', 'mein', 'meinen', 'playlist', 'playliste', 'liste', 'the', 'my', 'a', 'list']);
const ALL_WORDS = new Set(['alle songs', 'alle lieder', 'alles', 'alle meine songs', 'meine songs', 'all songs', 'all my songs', 'everything', 'all']);
const FAV_WORDS = new Set(['favoriten', 'favourites', 'favorites', 'favourite', 'favorite', 'lieblingssongs', 'lieblingslieder', 'liebste songs']);

/** A name as compared: lower case, no accents or punctuation, filler words off its ends. */
function normalize(s) {
  const words = String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  while (words.length > 1 && FILLER.has(words[0])) words.shift();
  while (words.length > 1 && FILLER.has(words[words.length - 1])) words.pop();
  return words.join(' ');
}

function editDistance(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** How alike two normalized names are, 0 to 1. */
function likeness(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const sa = a.replace(/ /g, '');
  const sb = b.replace(/ /g, '');
  if (sa === sb) return 0.98;
  const [short, long] = sa.length <= sb.length ? [sa, sb] : [sb, sa];
  // One inside the other ("abend" in "abendmix"): good, the closer in length the better.
  if (short.length >= 3 && long.includes(short)) return 0.75 + 0.2 * (short.length / long.length);
  // Lengths this far apart can't reach a match: the bound, without the costly distance
  // (a song is looked for among thousands).
  const bound = short.length / long.length;
  if (bound < MATCH_AT) return bound;
  return 1 - editDistance(sa, sb) / long.length;
}

const MATCH_AT = 0.7;

/**
 * The playlist meant by what was said (`query`), of `lists` ([{ id, name, own,
 * favourites }]): { id, name } or null. A name said exactly first, then All
 * Songs and Favourites by their usual words, then the most alike name.
 */
function findPlaylist(query, lists) {
  const q = normalize(query);
  if (!q) return null;
  const exact = lists.find((p) => p.own && normalize(p.name) === q) || lists.find((p) => normalize(p.name) === q);
  if (exact) return { id: exact.id, name: exact.name };
  if (ALL_WORDS.has(q)) return { id: ALL_SONGS_ID, name: null, all: true };
  if (FAV_WORDS.has(q) || [...FAV_WORDS].some((w) => q === `meine ${w}` || q === `my ${w}`)) return { id: 'favourites', name: null, favourites: true };
  let best = null;
  for (const p of lists) {
    const score = likeness(q, normalize(p.name)) + (p.own ? 0.001 : 0);
    if (!best || score > best.score) best = { score, p };
  }
  return best && best.score >= MATCH_AT ? { id: best.p.id, name: best.p.name } : null;
}

// ---- finding a song by what was said ----

// "song In the End", "das Lied ...", "den Titel ...": a song meant, not a playlist (what
// follows is its title). The words Alexa may leave in the playlist's slot.
const SONG_LEAD = /^\s*(?:(?:den|das|the)\s+)?(?:song|lied|titel|title|track)\s+(\S.*)$/i;

/** What was said after "song" / "Lied" / "Titel", or null when it doesn't start with one. */
function songAsked(said) {
  const m = SONG_LEAD.exec(String(said || ''));
  return m ? m[1].trim() : null;
}

/**
 * The song meant by what was said (`query`), of `songs` ([{ id, title, artist,
 * mix }], the first one wins a tie: All Songs' order, the newest first): the
 * song or null. The title alone, with its mix, or with its artist: "In the
 * End von Linkin Park", "in the end by linkin park", "linkin park in the end".
 * A title that has "von" / "by" in it is still found whole.
 */
function findSong(query, songs) {
  const q = normalize(query);
  if (!q) return null;
  const words = q.split(' ');
  const splits = [];
  words.forEach((w, i) => {
    if ((w === 'von' || w === 'by') && i > 0 && i < words.length - 1) splits.push([words.slice(0, i).join(' '), words.slice(i + 1).join(' ')]);
  });
  let best = null;
  for (const s of songs) {
    const t = normalize(s.title);
    if (!t) continue;
    const tm = s.mix ? normalize(`${s.title} ${s.mix}`) : '';
    const titleLike = (x) => Math.max(likeness(x, t), tm ? likeness(x, tm) : 0);
    let score = titleLike(q);
    const a = normalize(s.artist);
    if (a) {
      score = Math.max(score, likeness(q, `${t} ${a}`), likeness(q, `${a} ${t}`));
      // The artist named and right: before a song of the same title by someone else.
      for (const [qt, qa] of splits) {
        const lt = titleLike(qt);
        const la = likeness(qa, a);
        if (lt >= MATCH_AT && la >= MATCH_AT) score = Math.max(score, (lt + la) / 2 + 0.01);
      }
    }
    if (!best || score > best.score) best = { score, s };
  }
  return best && best.score >= MATCH_AT ? best.s : null;
}

// ---- the module ----

/**
 * opts: { config, sessions, library ({ playlists(profileId), allSongs(profileId) }), log, verify
 * (left out: Amazon's signature check), now }.
 */
function createAlexa({
  config, sessions, library, log = () => {}, verify = null, now = Date.now,
}) {
  const check = verify || createVerifier();
  const codes = new Map(); // code -> { profileId, expiresAt }
  const wrong = new Map(); // Alexa user -> [times]
  let wrongAll = [];

  const alexaOf = () => config.get().alexa;
  const saveAlexa = (patch) => config.set({ alexa: { ...alexaOf(), ...patch } });

  function profileName(profileId) {
    if (!profileId) return DEFAULT_NAME;
    const p = config.get().profiles.find((x) => x.id === profileId);
    return p ? p.name : DEFAULT_NAME;
  }

  /** A profile's name as Alexa says it (the Default / Shared in Alexa's language, as the apps show it). */
  const spokenName = (lang, profileId) => (profileId ? profileName(profileId) : say(lang, 'defaultProfile'));

  // ---- pairing (the app's side) ----

  function dropOldCodes() {
    const t = now();
    for (const [code, c] of codes) if (c.expiresAt <= t) codes.delete(code);
  }

  /** A new code for the profile (its earlier one is gone). */
  function newCode(profileId) {
    dropOldCodes();
    for (const [code, c] of codes) if (c.profileId === profileId) codes.delete(code);
    let code;
    do code = String(crypto.randomInt(1000, 10000)); while (codes.has(code));
    codes.set(code, { profileId, expiresAt: now() + CODE_LIFE_MS });
    log(`Alexa: a pairing code was made for ${profileName(profileId)}`);
    return { code, expiresIn: Math.round(CODE_LIFE_MS / 1000) };
  }

  const linkId = (l) => crypto.createHash('sha256').update(`${l.userId}|${l.personId}`).digest('hex').slice(0, 12);

  /** What the app shows: the profile's paired Alexas, its code waiting, whether Amazon can reach this server. */
  function status(profileId) {
    dropOldCodes();
    const cfg = config.get();
    const waiting = [...codes.entries()].find(([, c]) => c.profileId === profileId);
    const reachable = cfg.level >= PUBLIC_LEVEL && !!cfg.publicUrl;
    return {
      links: cfg.alexa.links.filter((l) => l.profileId === profileId).map((l) => ({ id: linkId(l), at: l.at, voice: !!l.personId })),
      code: waiting ? { code: waiting[0], expiresIn: Math.max(0, Math.round((waiting[1].expiresAt - now()) / 1000)) } : null,
      reachable,
      endpoint: cfg.publicUrl ? `${cfg.publicUrl}/api/alexa` : '',
      volumeStep: cfg.alexa.volumeStep,
    };
  }

  /** One of the profile's paired Alexas taken off (`id`), or all of them (`all`). */
  function unlink(profileId, { id, all } = {}) {
    const links = alexaOf().links;
    const left = links.filter((l) => l.profileId !== profileId || (!all && linkId(l) !== String(id || '')));
    if (left.length !== links.length) {
      // No Alexa paired any more: the skill is learned anew at the next pairing.
      saveAlexa({ links: left, ...(left.length ? {} : { skillId: '' }) });
      log(`Alexa: ${links.length - left.length} disconnected from ${profileName(profileId)}`);
    }
    return status(profileId);
  }

  // ---- the requests from Amazon ----

  function reply(text, { end = true, reprompt = null, attributes = null } = {}) {
    return {
      version: '1.0',
      ...(attributes ? { sessionAttributes: attributes } : {}),
      response: {
        outputSpeech: { type: 'PlainText', text },
        ...(reprompt ? { reprompt: { outputSpeech: { type: 'PlainText', text: reprompt } } } : {}),
        shouldEndSession: end,
      },
    };
  }

  /** The profile paired with this Alexa user (this voice first, then the Alexa itself), or null. */
  function linkFor(userId, personId) {
    const links = alexaOf().links;
    return (personId && links.find((l) => l.userId === userId && l.personId === personId))
      || links.find((l) => l.userId === userId && !l.personId) || null;
  }

  function tooManyWrong(userId) {
    const t = now();
    wrongAll = wrongAll.filter((x) => x > t - WRONG_WINDOW_MS);
    const mine = (wrong.get(userId) || []).filter((x) => x > t - WRONG_WINDOW_MS);
    wrong.set(userId, mine);
    return mine.length >= MAX_WRONG;
  }

  function noteWrong(userId) {
    const t = now();
    wrong.get(userId).push(t);
    wrongAll.push(t);
    // Someone is guessing: every code waiting goes (the apps ask for new ones).
    if (wrongAll.length >= MAX_WRONG_ALL) {
      codes.clear();
      wrongAll = [];
      log('Alexa: too many wrong pairing codes; the codes waiting were thrown away');
    }
    if (wrong.size > 1000) for (const [k, v] of wrong) if (!v.length) wrong.delete(k);
  }

  function pair(lang, ids, said) {
    const digits = String(said || '').replace(/\D/g, '');
    if (!digits) return reply(say(lang, 'codeMissing'), { end: false, reprompt: say(lang, 'codeMissing') });
    if (tooManyWrong(ids.userId)) return reply(say(lang, 'tooManyTries'));
    dropOldCodes();
    const code = digits.padStart(4, '0').slice(-4);
    const found = codes.get(code);
    if (!found) {
      noteWrong(ids.userId);
      return reply(say(lang, 'codeWrong'));
    }
    codes.delete(code);
    const a = alexaOf();
    const links = a.links.filter((l) => !(l.userId === ids.userId && l.personId === ids.personId));
    links.push({
      userId: ids.userId, personId: ids.personId, profileId: found.profileId, at: now(),
    });
    saveAlexa({ links: links.slice(-MAX_ALEXA_LINKS), skillId: a.skillId || ids.skillId });
    log(`Alexa: connected to ${profileName(found.profileId)}${ids.personId ? ' (a recognised voice)' : ''}`);
    return reply(say(lang, ids.personId ? 'linkedVoice' : 'linked', { profile: spokenName(lang, found.profileId) }));
  }

  /** The profile's player to control: one playing, else the one that played last, else any. */
  function playerFor(profileId) {
    const mine = sessions.players().filter((p) => (p.profileId || '') === profileId);
    if (!mine.length) return { player: null, count: 0 };
    const latest = (list) => list.slice().sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)[0];
    const playing = mine.filter((p) => p.playing);
    return { player: playing.length ? latest(playing) : latest(mine), count: mine.length };
  }

  /** Carries out a command on the player; the reply, or an error's reply. */
  function command(lang, link, action, args, done) {
    const { player, count } = playerFor(link.profileId);
    if (!player) return { text: say(lang, 'noPlayer', { profile: spokenName(lang, link.profileId) }) };
    try {
      sessions.controlPlayer(player.client, action, args, {
        profileId: link.profileId || null, profileName: profileName(link.profileId), device: 'Alexa', alexa: true,
      });
    } catch (err) {
      if (err.status === 404 && /playlist/i.test(err.message)) return { text: say(lang, 'noPlaylist', { query: args.name || '' }) };
      if (err.status === 404 || err.status === 409) return { text: say(lang, 'unreachable', { device: player.device || 'Flow' }) };
      return { text: say(lang, 'failed', { reason: err.message }) };
    }
    const text = typeof done === 'function' ? done(player) : say(lang, done);
    return { text: count > 1 && (action === 'playPlaylist' || action === 'playSong') ? text + say(lang, 'onDevice', { device: player.device || 'Flow' }) : text };
  }

  function whatsPlaying(lang, link) {
    const { player, count } = playerFor(link.profileId);
    if (!player) return { text: say(lang, 'noPlayer', { profile: spokenName(lang, link.profileId) }) };
    const st = sessions.playerState(player.client);
    if (!st || !st.songId) return { text: say(lang, 'nothingPlaying') };
    let text = st.artist ? say(lang, 'nowPlaying', { title: st.title, artist: st.artist }) : say(lang, 'nowPlayingTitle', { title: st.title || '' });
    if (!st.playing) text = say(lang, 'nowPaused') + text;
    if (count > 1) text += say(lang, 'onDevice', { device: st.hostDevice || player.device || 'Flow' });
    return { text };
  }

  /**
   * A song of the profile's library, by its title (and artist): it plays, and All
   * Songs on from there, as a click on it in All Songs does. Null when none is
   * found and `quiet` (the caller tries a playlist then).
   */
  function playSong(lang, link, query, { quiet = false } = {}) {
    if (!String(query || '').trim()) return quiet ? null : { text: say(lang, 'whichSong'), ask: true };
    const all = library.allSongs(link.profileId || null);
    const song = findSong(query, all.songs);
    if (!song) return quiet ? null : { text: say(lang, 'noSong', { query }) };
    const title = song.title || query;
    return command(lang, link, 'playSong', {
      songId: song.id, ids: all.songs.map((s) => s.id), contextName: all.name, contextId: all.id,
    }, () => (song.artist ? say(lang, 'playingSong', { title, artist: song.artist }) : say(lang, 'playing', { name: title })));
  }

  function playPlaylist(lang, link, query) {
    if (!String(query || '').trim()) return { text: say(lang, 'whichPlaylist'), ask: true };
    // "Spiel Lied ...": Alexa can hand a song asked for to the playlists (their "spiel
    // {playlist}" takes anything); a song by that title plays, else a playlist of that name.
    const songQuery = songAsked(query);
    if (songQuery) {
      const asSong = playSong(lang, link, songQuery, { quiet: true });
      if (asSong) return asSong;
    }
    const found = findPlaylist(query, library.playlists(link.profileId || null));
    if (!found) return { text: say(lang, 'noPlaylist', { query }) };
    const name = found.all ? say(lang, 'allSongs') : found.favourites ? say(lang, 'favourites') : found.name;
    return command(lang, link, 'playPlaylist', { playlistId: found.id, name: query }, () => say(lang, 'playing', { name }));
  }

  const slot = (intent, name) => {
    const s = intent && intent.slots && intent.slots[name];
    return s && s.value !== undefined && s.value !== null ? String(s.value) : '';
  };

  /** The answer to one of Amazon's requests (already checked). */
  function respond(body) {
    const req = body.request || {};
    const lang = langOf(req.locale);
    const system = (body.context && body.context.System) || {};
    const session = body.session || {};
    const ids = {
      userId: String((system.user && system.user.userId) || (session.user && session.user.userId) || ''),
      personId: String((system.person && system.person.personId) || ''),
      skillId: String((system.application && system.application.applicationId) || (session.application && session.application.applicationId) || ''),
    };
    // A dialog opened by "Alexa, öffne Flow" stays open for more.
    const dialog = !!(session.attributes && session.attributes.dialog);
    const answer = (r) => {
      if (r.ask) return reply(r.text, { end: false, reprompt: r.text, attributes: dialog ? { dialog: true } : null });
      return dialog ? reply(r.text, { end: false, reprompt: say(lang, 'more'), attributes: { dialog: true } }) : reply(r.text);
    };

    if (req.type === 'SessionEndedRequest') return { version: '1.0', response: {} };
    if (req.type === 'LaunchRequest') {
      if (!linkFor(ids.userId, ids.personId)) return reply(say(lang, 'notLinked'), { end: false, reprompt: say(lang, 'codeMissing') });
      return reply(say(lang, 'launch'), { end: false, reprompt: say(lang, 'launchReprompt'), attributes: { dialog: true } });
    }
    if (req.type !== 'IntentRequest') return { version: '1.0', response: {} };
    const intent = req.intent || {};
    const name = String(intent.name || '');
    if (name === 'PairIntent') return pair(lang, ids, slot(intent, 'code'));
    if (name === 'AMAZON.HelpIntent') return reply(say(lang, 'help'), { end: false, reprompt: say(lang, 'launchReprompt'), attributes: { dialog: true } });
    if (name === 'AMAZON.CancelIntent' || (name === 'AMAZON.StopIntent' && dialog)) return reply(say(lang, 'bye'));
    if (name === 'AMAZON.FallbackIntent' || name === 'AMAZON.NavigateHomeIntent') return answer({ text: say(lang, 'fallback') });
    const link = linkFor(ids.userId, ids.personId);
    if (!link) return reply(say(lang, 'notLinked'));
    const step = alexaOf().volumeStep / 100;
    switch (name) {
      case 'AMAZON.PauseIntent':
      case 'AMAZON.StopIntent':
        return answer(command(lang, link, 'pause', {}, 'paused'));
      case 'AMAZON.ResumeIntent':
        return answer(command(lang, link, 'play', {}, 'resumed'));
      case 'AMAZON.NextIntent':
        return answer(command(lang, link, 'next', {}, 'next'));
      case 'AMAZON.PreviousIntent':
        return answer(command(lang, link, 'prev', {}, 'previous'));
      case 'AMAZON.StartOverIntent':
        return answer(command(lang, link, 'seek', { position: 0 }, 'startOver'));
      case 'AMAZON.ShuffleOnIntent':
        return answer(command(lang, link, 'shuffle', { on: true }, 'shuffleOn'));
      case 'AMAZON.ShuffleOffIntent':
        return answer(command(lang, link, 'shuffle', { on: false }, 'shuffleOff'));
      case 'AMAZON.LoopOnIntent':
        return answer(command(lang, link, 'repeat', { on: true }, 'repeatOn'));
      case 'AMAZON.LoopOffIntent':
        return answer(command(lang, link, 'repeat', { on: false }, 'repeatOff'));
      case 'VolumeUpIntent':
        return answer(command(lang, link, 'volumeBy', { delta: step }, 'louder'));
      case 'VolumeDownIntent':
        return answer(command(lang, link, 'volumeBy', { delta: -step }, 'quieter'));
      case 'VolumeSetIntent': {
        const percent = Number(slot(intent, 'percent'));
        if (!Number.isFinite(percent) || percent < 0 || percent > 100 || !slot(intent, 'percent')) return answer({ text: say(lang, 'volumeBad'), ask: true });
        const p = Math.round(percent);
        return answer(command(lang, link, 'volume', { value: p / 100 }, () => say(lang, 'volumeSet', { percent: p })));
      }
      case 'PlayPlaylistIntent':
        return answer(playPlaylist(lang, link, slot(intent, 'playlist')));
      case 'PlaySongIntent':
        return answer(playSong(lang, link, slot(intent, 'song')));
      case 'PlayAllIntent':
        return answer(command(lang, link, 'playPlaylist', { playlistId: ALL_SONGS_ID }, () => say(lang, 'playing', { name: say(lang, 'allSongs') })));
      case 'PlayFavouritesIntent':
        return answer(command(lang, link, 'playPlaylist', { playlistId: 'favourites' }, () => say(lang, 'playing', { name: say(lang, 'favourites') })));
      case 'WhatsPlayingIntent':
        return answer(whatsPlaying(lang, link));
      default:
        return answer({ text: say(lang, 'fallback') });
    }
  }

  /**
   * POST /api/alexa: the raw body and headers as they came. Resolves the
   * answer's JSON; rejects with an AlexaError (400) for a request that is not
   * Amazon's or not for this server's skill.
   */
  async function handle(raw, headers) {
    let body;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new AlexaError(400, 'That is not an Alexa request.');
    }
    try {
      await check(headers, raw, body);
    } catch (err) {
      if (err instanceof VerifyError) {
        log(`Alexa: a request was turned away: ${err.message}`);
        throw new AlexaError(400, err.message);
      }
      throw new AlexaError(400, 'Amazon\'s signature could not be checked.');
    }
    const system = (body.context && body.context.System) || {};
    const skillId = String((system.application && system.application.applicationId) || (body.session && body.session.application && body.session.application.applicationId) || '');
    if (!SKILL_ID.test(skillId)) throw new AlexaError(400, 'The request names no skill.');
    const mine = alexaOf().skillId;
    if (mine && mine !== skillId) {
      log('Alexa: a request for another skill was turned away');
      throw new AlexaError(400, 'This Flow Server answers another Alexa skill.');
    }
    return respond(body);
  }

  return {
    handle, newCode, status, unlink, respond,
  };
}

module.exports = {
  createAlexa, findPlaylist, findSong, songAsked, normalize, AlexaError, TEXTS,
};
