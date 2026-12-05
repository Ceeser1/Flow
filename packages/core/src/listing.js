'use strict';

// Reading whole playlists, shared by the desktop app and the Flow Server: a
// YouTube playlist, a SoundCloud set, a Bandcamp album, or a Spotify, Deezer
// or Amazon Music playlist or album, each of whose songs is looked for on
// YouTube, then on SoundCloud, Bandcamp and the Internet Archive (findSong).
// Each app makes a lister with createLister(),
// handing over its media tools (media.js) and its library, so songs it
// already has are marked.
//
//   list()      reads the list without downloading anything and marks what is
//               already in the library.
//   peek()      only its name and how many songs it has, quickly (a queued
//               link's line, 4.4).
//   download()  fetches the chosen songs one after another into the cache.
//   search()    the uploads that can be a song whose name was typed instead of
//               a link (songSearch.js); the one picked is downloaded as a link.
//
// One at a time on purpose: many downloads at once is what gets a client
// throttled. Only the lookups of a Spotify, Deezer or Amazon list's songs run
// four at a time, since a search is small.

const fs = require('fs');
const model = require('./libraryModel');
const spotify = require('./spotify');
const deezer = require('./deezer');
const amazonMusic = require('./amazonMusic');
const otherSites = require('./otherSites');
const songSearch = require('./songSearch');
const { parseTitle, cleanUploader } = require('./titleParser');
const { normalizeListUrl, sourceKey, splitLinks, joinLinks } = require('./text');
const { fillInfo } = require('./songInfo');
const { tr } = require('./lang');

const SEARCH_RESULTS = 5;
const SEARCH_PARALLEL = 4;
// The embed page has been seen to stop at this many songs.
const SPOTIFY_PAGE_LIMIT = 100;
const MIX_LIMIT = 50;
// Of another site's results, how many are read to find one that can be
// downloaded (SoundCloud's uploads by labels often cannot: DRM).
const READ_TRIES = 2;
const QUALITY_RANK = { good: 2, shaky: 1, none: 0 };
// Words typed instead of a link (search): YouTube's results asked for (a
// page's worth), the YouTube Music songs read for their artist and length;
// with "Search for more", the other sites' hits read (for their lengths, and
// to leave out what cannot be downloaded), then YouTube further down, at most
// this many pages; the uploads listed of the first page, the other sites',
// and each of YouTube's further pages.
const TYPED_RESULTS = 10;
const TYPED_MUSIC_READS = 2;
const TYPED_OTHER_READS = 4;
const TYPED_PAGES = 10;
const TYPED_LISTED = [8, 8, TYPED_RESULTS];

/**
 * A cancel token for work that runs several processes, possibly at once:
 * cancel() stops every one of them. `sub()` hands out the token each process
 * is run with.
 */
function groupToken(ytdlpArgs = null) {
  const subs = new Set();
  const group = {
    cancelled: false,
    // What every yt-dlp run of the group gets on top (one server download's cookies).
    ytdlpArgs,
    cancel() {
      group.cancelled = true;
      for (const t of subs) {
        if (t.cancel) t.cancel();
        else t.cancelled = true;
      }
    },
    sub() {
      const t = { cancelled: group.cancelled, ytdlpArgs: group.ytdlpArgs };
      subs.add(t);
      return t;
    },
    done(t) {
      subs.delete(t);
    },
  };
  return group;
}

function cancelled() {
  const err = new Error(tr('common.cancelled', 'Canceled.'));
  err.cancelled = true;
  return err;
}

async function withSub(group, fn) {
  // Nothing new is started once the import is cancelled.
  if (group.cancelled) throw cancelled();
  const t = group.sub();
  try {
    return await fn(t);
  } finally {
    group.done(t);
  }
}

function removeQuietly(file) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // Still open somewhere; the startup sweep of the cache gets it.
  }
}

const UNAVAILABLE_RE = /^\[(private|deleted|unavailable)( video)?\]$/i;

/** A Spotify (Deezer, Amazon) song by its names, the same in each of its lists. */
function trackName(t) {
  return `${t.artists || ''}|${t.title || ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** A song the library already has: same source, else same names at the same length. */
function existingSong(data, {
  url, key, meta, duration = 0,
}) {
  const bySource = (key || url) ? model.findBySource(data, { key, url }) : null;
  if (bySource) return bySource;
  if (meta && meta.title) return model.findSameSong(data, meta, duration);
  return null;
}

function existingInfo(song) {
  if (!song) return null;
  return { id: song.id, artist: song.artist, title: song.title, mix: song.mix };
}

function asCandidate(e) {
  return {
    id: e.id,
    title: String(e.title || ''),
    channel: String(e.channel || e.uploader || ''),
    duration: Number(e.duration) || 0,
  };
}

/**
 * Runs `fetchOne(item, report)` for each item, one after another, and tells
 * the window about each. fetchOne resolves { media, song } or, for a song the
 * library already has, { existingId }. onProgress:
 *   { phase: 'item', index, status: 'current' | 'failed' | 'cancelled', reason? }
 *   { phase: 'item', index, status: 'ready', media, song } once in the cache
 *   { phase: 'item', index, status: 'library', existingId }
 *   { phase: 'download', index, number, total, title, frac, text } meanwhile.
 * Resolves { ready, fromLibrary, failed, cancelled }.
 */
async function eachItem(items, group, onProgress, fetchOne) {
  const summary = { ready: 0, fromLibrary: 0, failed: 0, cancelled: false };
  for (let n = 0; n < items.length; n += 1) {
    const it = items[n];
    if (group.cancelled) {
      summary.cancelled = true;
      break;
    }
    const report = (frac, text) => onProgress({
      phase: 'download', index: it.index, number: n + 1, total: items.length, title: it.title, frac, text,
    });
    onProgress({ phase: 'item', index: it.index, status: 'current' });
    report(null, tr('core.listing.reading', 'Reading...'));
    try {
      const got = await fetchOne(it, report);
      if (group.cancelled) {
        // Ready just as the import was cancelled: the window has let go of
        // it already, so its file goes now.
        if (got.media) removeQuietly(got.media.path);
        summary.cancelled = true;
        break;
      }
      if (got.existingId) {
        summary.fromLibrary += 1;
        onProgress({ phase: 'item', index: it.index, status: 'library', existingId: got.existingId });
        continue;
      }
      summary.ready += 1;
      onProgress({ phase: 'item', index: it.index, status: 'ready', media: got.media, song: got.song });
    } catch (err) {
      if (group.cancelled) {
        summary.cancelled = true;
        onProgress({ phase: 'item', index: it.index, status: 'cancelled' });
        break;
      }
      summary.failed += 1;
      onProgress({
        phase: 'item', index: it.index, status: 'failed', reason: (err && err.message) || tr('import.song.failed', 'failed'), noAudio: !!(err && err.noAudio),
      });
    }
  }
  return summary;
}

/**
 * media: what createMedia() made; library(): the library data songs are
 * looked up in (the server passes the profile's view); lookupInfo: the
 * album and genre of a song its source does not name (songInfo.lookupInfo),
 * or null for none.
 */
function createLister({ media, library, lookupInfo = null }) {
  /** A yt-dlp playlist (YouTube, SoundCloud, Bandcamp ...) as checklist items. */
  async function listWithYtDlp(url, group, onProgress) {
    onProgress({ phase: 'listing', text: tr('core.listing.readingPlaylist', 'Reading the playlist...') });
    // A YouTube Mix is made up as it goes and runs to hundreds of songs: only
    // its start is taken.
    const mix = /[?&]list=RD/.test(url);
    const range = mix ? ['-I', `1:${MIX_LIMIT}`] : [];
    const read = (flat) => withSub(group, (t) => media.readJson(
      [...(flat ? ['--flat-playlist'] : []), '--yes-playlist', ...range, '-J', url], t));
    let info = await read(true);
    if (info._type !== 'playlist') return { single: true, info };

    let entries = Array.isArray(info.entries) ? info.entries.filter(Boolean) : [];
    // Songs the list has that yt-dlp cannot read (SoundCloud: DRM protected,
    // gone, not for this country) are left out of what it gives: counted, so
    // the checklist can say that they are missing.
    let unreadable = (Array.isArray(info.entries) ? info.entries.length : 0) - entries.length;
    if (entries.some((e) => /Tab$/i.test(String(e.ie_key || '')) || e._type === 'playlist')) {
      throw new Error(tr('core.link.severalLists', 'This link holds several lists (a channel?). Open the list you want, e.g. its Videos tab, and paste that link.'));
    }
    // SoundCloud's quick listing often leaves the titles out; read it fully then.
    const untitled = entries.filter((e) => !e.title).length;
    if (entries.length && untitled > entries.length / 2) {
      onProgress({ phase: 'listing', text: tr('core.listing.readingSongs', 'Reading {count} songs...', { count: entries.length }) });
      const listed = entries.length;
      info = await read(false);
      const all = Array.isArray(info.entries) ? info.entries : [];
      entries = all.filter(Boolean);
      unreadable = Math.max(unreadable, listed - entries.length, all.length - entries.length);
    }

    const data = library();
    const items = entries.map((e, index) => {
      const title = String(e.title || e.fulltitle || tr('core.link.songNumber', 'Song {number}', { number: index + 1 }));
      const link = e.webpage_url || e.url || '';
      const key = e.id ? sourceKey(e.ie_key || e.extractor_key || info.extractor_key || '', e.id) : '';
      const unavailable = UNAVAILABLE_RE.test(title.trim());
      const uploader = cleanUploader(e.channel || e.uploader || '');
      const meta = parseTitle(title, uploader, { uploader });
      return {
        index,
        title,
        duration: Number(e.duration) || 0,
        url: link,
        key,
        status: unavailable || !link ? 'unavailable' : 'ok',
        note: unavailable ? title.replace(/[[\]]/g, '') : '',
        existing: unavailable ? null : existingInfo(existingSong(data, {
          url: link, key, meta, duration: e.duration,
        })),
      };
    });
    return {
      source: String(info.extractor_key || info.extractor || 'playlist').replace(/Tab$|Playlist$|Set$/i, '') || tr('common.playlist', 'Playlist'),
      sourceUrl: info.webpage_url || url,
      name: String(info.title || tr('common.importedPlaylist', 'Imported playlist')),
      truncated: mix && items.length >= MIX_LIMIT ? 'mix' : false,
      unreadable: Math.max(0, unreadable),
      items,
    };
  }

  /**
   * The YouTube upload for one Spotify (Deezer, Amazon Music) song: { quality, cand, diff }.
   *   1. YouTube Music's song search. Its first fitting result is nearly always
   *      the album audio; the search gives titles only, so its length is read
   *      once to be sure.
   *   2. If that finds nothing within 5 seconds, the ordinary search, with every
   *      result scored (spotify.pickMatch).
   */
  async function matchOnYouTube(track, group) {
    let fromMusic = null;
    try {
      const res = await withSub(group, (t) => media.readJson(
        ['--flat-playlist', '-J', '-I', `1:${SEARCH_RESULTS}`, spotify.musicSearchUrl(track)], t));
      const hit = spotify.pickMusicResult(track, (res.entries || []).filter(Boolean));
      if (hit) {
        let cand = asCandidate(hit);
        if (!cand.duration || !cand.channel) {
          const info = await withSub(group, (t) => media.readJson(
            ['--no-playlist', '-j', `https://www.youtube.com/watch?v=${hit.id}`], t));
          cand = asCandidate({ ...info, id: hit.id });
        }
        const diff = Math.abs(cand.duration - track.duration);
        fromMusic = { quality: diff <= 5 ? 'good' : (diff <= 20 ? 'shaky' : 'none'), cand, diff };
        if (fromMusic.quality === 'good') return fromMusic;
      }
    } catch {
      if (group.cancelled) throw cancelled();
      // YouTube Music did not answer; the ordinary search still may.
    }

    const res = await withSub(group, (t) => media.readJson(
      ['--flat-playlist', '-J', `ytsearch${SEARCH_RESULTS}:${spotify.searchQuery(track)}`], t));
    const pick = spotify.pickMatch(track, (res.entries || []).filter(Boolean).map(asCandidate));
    const rank = { good: 2, shaky: 1, none: 0 };
    if (fromMusic && rank[fromMusic.quality] >= rank[pick.quality] && fromMusic.diff <= (pick.diff ?? Infinity)) {
      return fromMusic;
    }
    return pick;
  }

  /**
   * A search result of another site read with yt-dlp: its length, and
   * whether it can be downloaded at all (it throws if not). null for an
   * Archive upload of a whole album, whose songs have no links of their own.
   */
  async function readCandidate(found, group) {
    const info = await withSub(group, (t) => media.readJson(['--no-playlist', '-J', found.url], t));
    if (info._type === 'playlist') return null;
    return {
      id: String(info.id),
      title: String(info.title || found.title),
      channel: found.channel || String(info.artist || info.creator || info.uploader || ''),
      duration: Number(info.duration) || 0,
      url: info.webpage_url || found.url,
      key: sourceKey(info.extractor_key || '', info.id),
    };
  }

  // Where a song is looked for when YouTube has no good upload of it, in turn.
  // timed: the search gives lengths, so a result too long or short is not read.
  const OTHER_SITES = [
    {
      name: 'SoundCloud',
      timed: true,
      search: async (track, group) => {
        const res = await withSub(group, (t) => media.readJson(
          ['--flat-playlist', '-J', `scsearch${SEARCH_RESULTS}:${spotify.searchQuery(track)}`], t));
        return (res.entries || []).filter(Boolean).map((e) => ({ ...asCandidate(e), url: e.webpage_url || e.url }));
      },
    },
    { name: 'Bandcamp', search: (track) => otherSites.searchBandcamp(track) },
    { name: 'Internet Archive', search: (track) => otherSites.searchArchive(track) },
  ];

  /**
   * A song's best upload on one other site: its search ranked by names (and
   * length, where it gives them), then the best few read until one can be
   * downloaded. { quality, cand, diff, site } or null.
   */
  async function matchOnSite(track, site, group) {
    const ranked = spotify.rankMatches(track, await site.search(track, group));
    if (group.cancelled) throw cancelled();
    let best = null;
    for (const r of ranked.slice(0, READ_TRIES)) {
      if (site.timed && r.quality === 'none') break;
      let cand = null;
      try {
        cand = await readCandidate(r.cand, group);
      } catch {
        if (group.cancelled) throw cancelled();
        // Cannot be downloaded (DRM, a preview only); the next one may.
      }
      if (!cand) continue;
      const pick = { ...spotify.pickMatch(track, [cand]), site: site.name };
      if (!best || QUALITY_RANK[pick.quality] > QUALITY_RANK[best.quality]) best = pick;
      if (best.quality === 'good') break;
    }
    return best;
  }

  /**
   * Where a Spotify (Deezer, Amazon Music) song is downloaded from: its YouTube
   * upload (matchOnYouTube), else the first good one of the other sites in
   * turn; of uploads none of which is good, the earliest site's best.
   * Resolves { quality, cand: { id, title, channel, duration, url, key },
   * diff, site }.
   */
  async function findSong(track, group) {
    let best = null;
    let failed = null;
    try {
      const yt = await matchOnYouTube(track, group);
      if (yt && yt.cand) {
        const url = `https://www.youtube.com/watch?v=${yt.cand.id}`;
        best = { ...yt, site: 'YouTube', cand: { ...yt.cand, url, key: sourceKey('Youtube', yt.cand.id) } };
      }
    } catch (err) {
      if (group.cancelled) throw cancelled();
      failed = err;
    }
    for (const site of OTHER_SITES) {
      if (best && best.quality === 'good') break;
      let pick = null;
      try {
        pick = await matchOnSite(track, site, group);
      } catch {
        if (group.cancelled) throw cancelled();
        // The site did not answer; the next may.
      }
      if (pick && (!best || QUALITY_RANK[pick.quality] > QUALITY_RANK[best.quality])) best = pick;
    }
    if (!best && failed) throw failed;
    return best || { quality: 'none', cand: null, diff: null, site: '' };
  }

  /** A search result as the page lists it: where it is, and its key there. */
  const youTubeResult = (c) => ({
    ...c, site: 'YouTube', url: `https://www.youtube.com/watch?v=${c.id}`, key: sourceKey('Youtube', c.id),
  });

  /**
   * YouTube's uploads for typed words: its ordinary search, and at the same
   * time YouTube Music's songs (the album audio), whose search gives titles
   * only, so the first that can be the song are read for their artist and
   * length. Fails only when both do.
   */
  async function searchYouTube(parsed, group) {
    const plain = withSub(group, (t) => media.readJson(
      ['--flat-playlist', '-J', `ytsearch${TYPED_RESULTS}:${parsed.query}`], t));
    const music = (async () => {
      const res = await withSub(group, (t) => media.readJson(
        ['--flat-playlist', '-J', '-I', `1:${TYPED_RESULTS}`, songSearch.musicSearchUrl(parsed.query)], t));
      const hits = songSearch.musicHits(parsed, (res.entries || []).filter(Boolean)).slice(0, TYPED_MUSIC_READS);
      const read = await Promise.allSettled(hits.map((hit) => withSub(group, (t) => media.readJson(
        ['--no-playlist', '-j', `https://www.youtube.com/watch?v=${hit.id}`], t))));
      return read.map((r, i) => (r.status === 'fulfilled'
        ? { ...asCandidate({ ...r.value, id: hits[i].id }), album: String(r.value.album || ''), fromMusic: true, order: i }
        : null)).filter(Boolean);
    })();
    const [p, m] = await Promise.allSettled([plain, music]);
    if (group.cancelled) throw cancelled();
    if (p.status === 'rejected' && m.status === 'rejected') throw p.reason;
    // Live streams and announced ones have no length.
    const fromPlain = p.status === 'fulfilled'
      ? (p.value.entries || []).filter((e) => e && e.id && Number(e.duration) > 0).map((e, i) => ({ ...asCandidate(e), order: i }))
      : [];
    const seen = new Set();
    return [...(m.status === 'fulfilled' ? m.value : []), ...fromPlain]
      .filter((c) => !seen.has(c.id) && seen.add(c.id))
      .map(youTubeResult);
  }

  /**
   * The other sites' uploads for typed words ("Search more sites"):
   * SoundCloud, Bandcamp and the Internet Archive at once. The first hits of
   * each are read before they are listed: Bandcamp's and the Archive's search
   * give no length, and what cannot be downloaded is left out (SoundCloud's
   * labels' uploads are DRM, an Archive item holding an album has no links of
   * its own).
   */
  async function searchOtherSites(parsed, group) {
    const track = { title: parsed.title, artists: parsed.artist };
    const readSome = async (hits, site) => {
      const read = await Promise.allSettled(hits.slice(0, TYPED_OTHER_READS).map((h) => readCandidate(h, group)));
      return read.filter((r) => r.status === 'fulfilled' && r.value).map((r, i) => ({ ...r.value, site, order: i }));
    };
    const soundcloud = withSub(group, (t) => media.readJson(
      ['--flat-playlist', '-J', `scsearch${SEARCH_RESULTS}:${parsed.query}`], t))
      .then((res) => readSome((res.entries || []).filter((e) => e && e.id)
        .map((e) => ({ ...asCandidate(e), url: e.webpage_url || e.url })), 'SoundCloud'));
    const sites = await Promise.allSettled([
      soundcloud,
      otherSites.searchBandcamp(track).then((hits) => readSome(hits, 'Bandcamp')),
      otherSites.searchArchive(track).then((hits) => readSome(hits, 'Internet Archive')),
    ]);
    if (group.cancelled) throw cancelled();
    if (sites.every((s) => s.status === 'rejected')) throw sites[0].reason;
    return sites.flatMap((s) => (s.status === 'fulfilled' ? s.value : []));
  }

  /**
   * YouTube's ordinary search further down ("Search for more" from its
   * second time on): page 2 is its results 11 to 20, page 3 21 to 30 ...
   */
  async function searchYouTubeFurther(parsed, page, group) {
    const skip = TYPED_RESULTS * (page - 1);
    const res = await withSub(group, (t) => media.readJson(
      ['--flat-playlist', '-J', `ytsearch${skip + TYPED_RESULTS}:${parsed.query}`], t));
    if (group.cancelled) throw cancelled();
    return (res.entries || []).slice(skip).filter((e) => e && e.id && Number(e.duration) > 0)
      .map((e, i) => youTubeResult({ ...asCandidate(e), order: i }));
  }

  /**
   * Songs for words typed instead of a link ("Linkin Park - Numb"), best
   * first (songSearch.rankSearch). `page` is how many times "Search for
   * more" was asked: 0 YouTube's and YouTube Music's first, 1 the other
   * sites' (`more: true` is the same), 2 and on YouTube's further down
   * (searchYouTubeFurther), up to TYPED_PAGES; a page may repeat uploads of
   * an earlier one, and the app lists those once. Resolves { query, artist,
   * title, page, results: [{ id, title, channel, duration, url, key, site,
   * quality, versions, album?, existing }] }, where existing is the library
   * song of the same upload, or null.
   */
  async function search(text, group, { page = 0, more = false } = {}) {
    const parsed = songSearch.parseQuery(text);
    if (!parsed.query) throw new Error(tr('core.link.typeOrPaste', 'Type the name of a song, or paste a link.'));
    const p = more ? 1 : Math.max(0, Math.floor(Number(page) || 0));
    let found = [];
    if (p === 0) found = await searchYouTube(parsed, group);
    else if (p === 1) found = await searchOtherSites(parsed, group);
    else if (p <= TYPED_PAGES) found = await searchYouTubeFurther(parsed, p, group);
    const data = library();
    const results = songSearch.rankSearch(parsed, found).slice(0, TYPED_LISTED[Math.min(p, 2)]).map((r) => {
      const { order, fromMusic, ...rest } = r;
      return { ...rest, existing: existingInfo(model.findBySource(data, { key: r.key, url: r.url })) };
    });
    return { query: parsed.query, artist: parsed.artist, title: parsed.title, page: p, results };
  }

  /** A Spotify playlist or album, each song looked up on YouTube. */
  async function listSpotify(ref, url, group, onProgress, seen = null) {
    onProgress({ phase: 'listing', text: tr('core.listing.readingSpotify', 'Reading the Spotify playlist...') });
    const page = await spotify.fetchSpotify(ref);
    if (group.cancelled) throw cancelled();
    // A full page may be the whole list or its start: the playlist's own
    // page tells (0 when it cannot, and the warning says "the first 100").
    let truncated = false;
    let sourceTotal = 0;
    if (page.tracks.length >= SPOTIFY_PAGE_LIMIT) {
      sourceTotal = await spotify.fetchSongCount(ref);
      if (group.cancelled) throw cancelled();
      truncated = sourceTotal && sourceTotal <= page.tracks.length ? false : 'spotify';
      if (!truncated) sourceTotal = 0;
    }
    return listByName(page, {
      source: 'Spotify',
      sourceUrl: `https://open.spotify.com/${ref.type}/${ref.id}`,
      truncated,
      sourceTotal,
    }, group, onProgress, seen);
  }

  /** A Deezer playlist, album or song, each song looked up on YouTube. */
  async function listDeezer(ref, url, group, onProgress, seen = null) {
    onProgress({ phase: 'listing', text: tr('core.listing.readingDeezer', 'Reading the Deezer playlist...') });
    const page = await deezer.fetchDeezer(await deezer.resolveShortLink(ref), () => group.cancelled);
    if (group.cancelled) throw cancelled();
    return listByName(page, { source: 'Deezer', sourceUrl: page.url, truncated: false }, group, onProgress, seen);
  }

  /** An Amazon Music playlist, album or song, each song looked up on YouTube. */
  async function listAmazonMusic(ref, url, group, onProgress, seen = null) {
    onProgress({ phase: 'listing', text: tr('core.listing.readingAmazon', 'Reading the Amazon Music playlist...') });
    const page = await amazonMusic.fetchAmazonMusic(ref, () => group.cancelled, (done, total) => {
      onProgress({ phase: 'listing', text: tr('core.listing.readingAmazon.song', 'Reading the Amazon Music playlist: song {done} of {total}...', { done, total }) });
    });
    if (group.cancelled) throw cancelled();
    return listByName(page, {
      source: 'Amazon Music',
      sourceUrl: amazonMusic.pageUrl(ref),
      truncated: page.total > page.tracks.length ? 'amazon' : false,
    }, group, onProgress, seen);
  }

  /**
   * A list known by its songs' names only (page: { name, tracks: [{ title,
   * artists, duration, playable }] }), each song looked for (findSong).
   * seen: of several links read together (listMany), the names of the songs
   * the links before listed, which are left out here (not looked for twice);
   * this list's are added to it. `listed` is then how many the page had.
   */
  async function listByName(page, { source, sourceUrl, truncated, sourceTotal = 0 }, group, onProgress, seen = null) {
    let tracks = page.tracks;
    if (seen) {
      tracks = tracks.filter((t) => {
        const name = trackName(t);
        if (seen.has(name)) return false;
        seen.add(name);
        return true;
      });
    }
    const data = library();
    const items = tracks.map((t, index) => {
      const meta = { ...parseTitle(`${t.artists} - ${t.title}`), album: String(t.album || ''), genre: '', subGenre: '' };
      return {
        index,
        title: [t.artists, t.title].filter(Boolean).join(' - '),
        duration: t.duration,
        meta,
        track: { title: t.title, artists: t.artists, duration: t.duration },
        url: '',
        key: '',
        status: t.playable ? 'pending' : 'unavailable',
        note: t.playable ? '' : tr('core.match.notPlayable', 'not playable on {source}', { source }),
        match: null,
        existing: existingInfo(existingSong(data, { meta, duration: t.duration })),
      };
    });

    // Songs the library has by name need no search.
    const todo = items.filter((it) => it.status === 'pending' && !it.existing);
    for (const it of items) if (it.status === 'pending' && it.existing) it.status = 'ok';
    let done = 0;
    const total = todo.length;
    // Songs found in the library so far: by name before, by upload during the search.
    const known = () => items.filter((it) => it.existing).length;
    onProgress({ phase: 'matching', done, total, known: known() });

    const next = () => todo.shift();
    const worker = async () => {
      for (let it = next(); it; it = next()) {
        if (group.cancelled) throw cancelled();
        let pick = null;
        try {
          pick = await findSong(it.track, group);
        } catch (err) {
          if (group.cancelled) throw cancelled();
          it.status = 'notfound';
          it.note = err.message;
        }
        if (it.status === 'pending') {
          if (!pick || !pick.cand || pick.quality === 'none') {
            it.status = 'notfound';
            it.note = pick && pick.cand ? tr('core.match.closestOff', 'closest upload is {seconds} s off', { seconds: Math.round(pick.diff) }) : tr('core.match.nothingFound', 'nothing found on YouTube, SoundCloud, Bandcamp or the Internet Archive');
            if (pick && pick.cand) it.match = { ...pick.cand, diff: pick.diff, quality: 'none', site: pick.site };
          } else {
            it.status = 'ok';
            it.match = { ...pick.cand, diff: pick.diff, quality: pick.quality, site: pick.site };
            it.url = pick.cand.url;
            it.key = pick.cand.key;
            // The very upload may already be in the library under other names.
            const same = model.findBySource(library(), { key: it.key });
            if (same) it.existing = existingInfo(same);
          }
        }
        done += 1;
        onProgress({ phase: 'matching', done, total, known: known(), title: it.title });
      }
    };
    await Promise.all(Array.from({ length: SEARCH_PARALLEL }, worker));

    const out = { source, sourceUrl, name: page.name, truncated, items };
    if (seen) out.listed = page.tracks.length;
    // How many songs the list has where it came from, when more than are listed.
    if (truncated && sourceTotal > items.length) out.sourceTotal = sourceTotal;
    return out;
  }

  /**
   * Reads a playlist link. Resolves { single: true, probed } when the link is
   * one song after all, or the listing: { source, sourceUrl, name, truncated,
   * sourceTotal?, items: [{ index, title, duration, url, key, status, note,
   * meta?, track?, match?, existing? }] }. status is 'ok', 'unavailable' or
   * 'notfound'. sourceTotal: how many songs the list has where it came from,
   * when more than are listed (a Spotify playlist's). unreadable: how many
   * of the list's songs yt-dlp could not read (protected, gone) and left out.
   */
  async function list(rawUrl, group, onProgress, { knownArtists = [] } = {}) {
    const links = splitLinks(rawUrl);
    if (links.length > 1) return listMany(links, group, onProgress, { knownArtists });
    return listOne(rawUrl, group, onProgress, { knownArtists });
  }

  /** One link of list(); seen as for listByName. */
  async function listOne(rawUrl, group, onProgress, { knownArtists = [] } = {}, seen = null) {
    const ref = spotify.parseSpotifyUrl(rawUrl);
    if (ref) return listSpotify(ref, rawUrl, group, onProgress, seen);
    if (spotify.isSpotifyTrackUrl(rawUrl)) {
      throw new Error(tr('core.spotify.singleSong', 'Single Spotify songs cannot be downloaded. Paste a Spotify playlist or album link, or the song\'s YouTube link.'));
    }
    const dz = deezer.parseDeezerUrl(rawUrl);
    if (dz) return listDeezer(dz, rawUrl, group, onProgress, seen);
    const amazon = amazonMusic.parseAmazonMusicUrl(rawUrl);
    if (amazon) return listAmazonMusic(amazon, rawUrl, group, onProgress, seen);
    const url = normalizeListUrl(rawUrl);
    if (!url) throw new Error(tr('core.link.notALink', 'That does not look like a link.'));
    const listing = await listWithYtDlp(url, group, onProgress);
    if (listing.single) return { single: true, probed: media.probedFrom(listing.info, url, rawUrl, knownArtists) };
    return listing;
  }

  /**
   * Several links pasted at once (text.splitLinks), read one after another
   * as one list: its name is the first link's, and each song keeps the link
   * it was found in (listUrl, the playlist it came from once saved; '' for a
   * link that is one song). A song an earlier link listed already is left
   * out (by its names for a Spotify, Deezer or Amazon list, else by its
   * upload). A link that cannot be read is skipped; only when none can is
   * that an error. sourceUrl is all the links again (joinLinks), so a
   * playlist's Update reads them all together. links: what each link gave,
   * [{ url, name, songs, listed, truncated, sourceTotal, single?, error? }];
   * truncated is 'links' when one failed or was cut short (an Update then
   * removes nothing), and onProgress's texts say which link is being read.
   */
  async function listMany(links, group, onProgress, { knownArtists = [] } = {}) {
    const seen = new Set();
    const keys = new Set();
    const items = [];
    const parts = [];
    let first = null;
    for (let n = 0; n < links.length; n += 1) {
      if (group.cancelled) throw cancelled();
      const which = { number: n + 1, total: links.length };
      const report = (p) => onProgress(p.phase === 'listing'
        ? { ...p, text: tr('core.listing.linkOf', 'Link {number} of {total}: {text}', { ...which, text: p.text || '' }) }
        : { ...p, link: n + 1, links: links.length });
      let got;
      try {
        got = await listOne(links[n], group, report, { knownArtists }, seen);
      } catch (err) {
        if (group.cancelled) throw cancelled();
        parts.push({
          url: links[n], name: '', songs: 0, listed: 0, truncated: false, sourceTotal: 0,
          error: (err && err.message) || tr('core.link.couldNotRead', 'The link could not be read.'),
        });
        continue;
      }
      if (got.single) {
        const p = got.probed;
        const fresh = !(p.key && keys.has(p.key));
        if (fresh) {
          if (p.key) keys.add(p.key);
          items.push({
            index: items.length,
            title: p.title,
            duration: p.duration,
            url: p.url,
            key: p.key || '',
            status: 'ok',
            note: '',
            existing: existingInfo(existingSong(library(), {
              key: p.key, url: p.url, meta: p.guess, duration: p.duration,
            })),
            listUrl: '',
          });
        }
        parts.push({ url: links[n], name: p.title, songs: fresh ? 1 : 0, listed: 1, truncated: false, sourceTotal: 0, single: true });
        continue;
      }
      if (!first) first = got;
      const url = got.sourceUrl || links[n];
      let songs = 0;
      for (const it of got.items) {
        // A name list's songs were sorted out by their names already (seen);
        // a yt-dlp list's are known by their uploads, else by their titles.
        if (it.key && keys.has(it.key)) continue;
        if (!it.track && !it.key) {
          const name = String(it.title || '').toLowerCase();
          if (seen.has(name)) continue;
          seen.add(name);
        }
        if (it.key) keys.add(it.key);
        items.push({ ...it, index: items.length, listUrl: url });
        songs += 1;
      }
      parts.push({
        url,
        name: got.name,
        songs,
        listed: got.listed || got.items.length,
        truncated: got.truncated || false,
        sourceTotal: Number(got.sourceTotal) || 0,
        unreadable: Number(got.unreadable) || 0,
      });
    }
    if (!items.length) {
      const failed = parts.find((p) => p.error);
      if (failed) throw new Error(failed.error);
    }
    const one = parts.find((p) => !p.error);
    return {
      source: first ? first.source : 'Playlist',
      sourceUrl: joinLinks(parts.map((p) => p.url)),
      name: first ? first.name : ((one && one.name) || tr('common.importedPlaylist', 'Imported playlist')),
      truncated: parts.some((p) => p.error || p.truncated) ? 'links' : false,
      unreadable: parts.reduce((n, p) => n + (p.unreadable || 0), 0),
      links: parts,
      items,
    };
  }

  /**
   * A link's name and song count, quickly and without looking anything up
   * on YouTube (4.4: a queued link's line in the Client or Server queue; the
   * whole read stays for its turn, list()). { name, count, single, source,
   * sourceTotal }: single for a link that is one song (count 1, name its
   * title); sourceTotal as list()'s, a Spotify playlist's songs in all when
   * its embed page lists only the first 100. opts.song: the link is to be
   * read as one song (YouTube's watch?v=...&list=... answered "This song
   * only"). Several links pasted at once: the first list's name, the counts
   * added up; one that cannot be read is left out, unless none can.
   */
  async function peek(rawUrl, group, { song = false } = {}) {
    const links = song ? [String(rawUrl || '').trim()] : splitLinks(rawUrl);
    if (links.length > 1) {
      let first = null;
      let count = 0;
      let error = null;
      for (const link of links) {
        if (group.cancelled) throw cancelled();
        try {
          const got = await peekOne(link, group, {});
          if (!first || (first.single && !got.single)) first = got;
          count += got.count;
        } catch (err) {
          if (group.cancelled) throw cancelled();
          error = error || err;
        }
      }
      if (!first) throw error || new Error(tr('core.link.couldNotRead', 'The link could not be read.'));
      return {
        name: first.name, count, single: false, source: first.source, sourceTotal: 0,
      };
    }
    return peekOne(links[0] || '', group, { song });
  }

  async function peekOne(rawUrl, group, { song }) {
    const done = (got) => {
      if (group.cancelled) throw cancelled();
      return {
        name: String(got.name || '').trim() || tr('common.importedPlaylist', 'Imported playlist'),
        count: Math.max(0, Number(got.count) || 0),
        single: !!got.single,
        source: got.source || '',
        sourceTotal: Number(got.sourceTotal) || 0,
      };
    };
    const ref = spotify.parseSpotifyUrl(rawUrl);
    if (ref) {
      const page = await spotify.fetchSpotify(ref);
      let sourceTotal = 0;
      if (page.tracks.length >= SPOTIFY_PAGE_LIMIT) {
        const all = await spotify.fetchSongCount(ref);
        if (all > page.tracks.length) sourceTotal = all;
      }
      return done({
        name: page.name, count: page.tracks.length, source: 'Spotify', sourceTotal,
      });
    }
    if (spotify.isSpotifyTrackUrl(rawUrl)) {
      throw new Error(tr('core.spotify.singleSong', 'Single Spotify songs cannot be downloaded. Paste a Spotify playlist or album link, or the song\'s YouTube link.'));
    }
    const dz = deezer.parseDeezerUrl(rawUrl);
    if (dz) {
      const r = await deezer.resolveShortLink(dz);
      const got = await deezer.peekDeezer(r);
      return done({ ...got, single: r.type === 'track', source: 'Deezer' });
    }
    const amazon = amazonMusic.parseAmazonMusicUrl(rawUrl);
    if (amazon) {
      const got = await amazonMusic.peekAmazonMusic(amazon);
      return done({ ...got, single: got.count === 1 && (amazon.type === 'track' || !!amazon.trackId), source: 'Amazon Music' });
    }
    const url = song ? String(rawUrl || '').trim() : normalizeListUrl(rawUrl);
    if (!url) throw new Error(tr('core.link.notALink', 'That does not look like a link.'));
    // As listWithYtDlp reads it: a Mix only up to its start.
    const mix = !song && /[?&]list=RD/.test(url);
    const args = song
      ? ['--no-playlist', '-J', url]
      : ['--flat-playlist', '--yes-playlist', ...(mix ? ['-I', `1:${MIX_LIMIT}`] : []), '-J', url];
    const info = await withSub(group, (t) => media.readJson(args, t));
    if (info._type !== 'playlist') {
      return done({
        name: info.title || info.fulltitle || '', count: 1, single: true, source: info.extractor_key || info.extractor || '',
      });
    }
    const entries = Array.isArray(info.entries) ? info.entries.filter(Boolean) : [];
    return done({
      name: info.title || '',
      count: entries.length || Number(info.playlist_count) || 0,
      source: String(info.extractor_key || info.extractor || '').replace(/Tab$|Playlist$|Set$/i, ''),
    });
  }

  /**
   * A downloaded song's names with its album and genre: the list's own (a
   * Spotify album's, Deezer's, Amazon's), else the upload's page's (YouTube
   * Music's, Bandcamp's, SoundCloud's), else Apple's search, then Discogs'
   * for what is still empty (the Info). Never fails: what cannot be found
   * stays empty.
   */
  async function withInfo(meta, probed) {
    let out = fillInfo(meta, probed.guess);
    if (lookupInfo && (!out.album || !out.genre || !out.subGenre)) {
      try {
        out = fillInfo(out, await lookupInfo({ ...out, duration: probed.duration }));
      } catch {
        // Neither could be asked: the song is saved without them.
      }
    }
    return out;
  }

  /**
   * Downloads the chosen new songs into the cache, one after another.
   * items: [{ index, title, url, meta? }]; a ready song comes with
   * song { url, key, title, meta, artistFromChannel } for saving it later
   * (meta with its album and genre, see withInfo), and an upload the library
   * already has is reported as 'library' (see eachItem).
   */
  function download(items, opts, group, onProgress, { knownArtists = [] } = {}) {
    return eachItem(items, group, onProgress, async (it, report) => {
      const probed = await withSub(group, (t) => media.probe(it.url, t, { knownArtists }));
      // Another link to an upload the library already has, or the same song
      // (its names at the same length) from another upload.
      const fromSource = it.meta && it.meta.title;
      const same = existingSong(library(), {
        key: probed.key, url: probed.url, meta: fromSource ? it.meta : probed.guess, duration: probed.duration,
      });
      if (same) return { existingId: same.id };
      const file = await withSub(group, (t) => media.download(probed, opts,
        (stage, frac, text) => report(frac, text), t));
      const meta = await withInfo(fromSource ? it.meta : { artist: probed.guess.artist, title: probed.guess.title, mix: probed.guess.mix }, probed);
      return {
        media: file,
        song: {
          url: probed.url,
          key: probed.key,
          title: probed.title,
          meta,
          artistFromChannel: !fromSource && !!probed.guess.artistFromChannel,
          // For its cover (@flow/core/cover): a Spotify (Deezer, Amazon) song's upload was
          // found by a search already (YouTube Music's, or another site's).
          thumbnails: probed.thumbnails,
          noSearch: !!fromSource,
        },
      };
    });
  }

  return {
    list, listMany, peek, download, search, withInfo, listWithYtDlp, listSpotify, listDeezer, listAmazonMusic, matchOnYouTube, findSong,
  };
}

module.exports = {
  createLister, groupToken, cancelled, withSub, eachItem, existingSong, existingInfo, removeQuietly,
};
