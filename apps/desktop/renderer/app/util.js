'use strict';

// Formatting, sorting and small helpers for the window. Written so that
// test/util.test.js can require it under node as well: the window loads it as
// a plain script and gets `Util` as a global.

(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./i18n').t : root.T);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Util = api;
}(typeof self !== 'undefined' ? self : this, (T) => {
  const pad2 = (n) => String(n).padStart(2, '0');

  /** 3:05, or 1:02:03 from an hour up. */
  function fmtClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
  }

  /** dd.mm.yy hh:mm */
  function fmtDate(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${pad2(d.getFullYear() % 100)} `
      + `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  /** dd.mm.yy, the day of a moment. */
  function fmtDay(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${pad2(d.getFullYear() % 100)}`;
  }

  /** dd:hh:mm, time listened: 2 days, 3 hours and 5 minutes is 02:03:05. */
  function fmtListened(seconds) {
    const minutes = Math.floor(Math.max(0, Number(seconds) || 0) / 60);
    return `${pad2(Math.floor(minutes / 1440))}:${pad2(Math.floor(minutes / 60) % 24)}:${pad2(minutes % 60)}`;
  }

  /** 23:45, the clock time of a moment. */
  function fmtTimeOfDay(ms) {
    const d = new Date(ms);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  /** 00:01:23.456, the trim fields' format (LWClipper's fmtTime). */
  function fmtPrecise(seconds) {
    const v = Math.max(0, Number(seconds) || 0);
    const h = Math.floor(v / 3600);
    const m = Math.floor((v - h * 3600) / 60);
    const s = v - h * 3600 - m * 60;
    return `${pad2(h)}:${pad2(m)}:${s.toFixed(3).padStart(6, '0')}`;
  }

  /** Accepts 90, 1:30, 01:30.5 or 00:01:30.500. Throws on anything else. */
  function parsePrecise(text) {
    const raw = String(text || '').trim().replace(/,/g, '.');
    if (!raw) throw new Error('empty time');
    const parts = raw.split(':');
    if (parts.length > 3) throw new Error('not a time');
    let total = 0;
    for (const part of parts) {
      const v = Number(part);
      if (part === '' || !Number.isFinite(v)) throw new Error('not a time');
      total = total * 60 + v;
    }
    if (total < 0) throw new Error('negative time');
    return total;
  }

  /** file:/// URL for a path, the same as Node's pathToFileURL. */
  function fileUrl(filePath) {
    const raw = String(filePath || '');
    // Only a Windows path (C:\... or \\server\share) uses \ between folders:
    // elsewhere \ is a character a file name may have.
    const win = /^([A-Za-z]:|\\\\)/.test(raw);
    const p = win ? raw.replace(/\\/g, '/') : raw;
    // The phone serves its files itself (Capacitor), at addresses of its own.
    if (typeof window !== 'undefined' && window.flow && window.flow.fileUrl) return window.flow.fileUrl(p);
    const enc = (seg) => encodeURIComponent(seg);
    if (!win) return 'file://' + (p.startsWith('/') ? '' : '/') + p.split('/').map(enc).join('/');
    if (p.startsWith('//')) {
      const [host, ...rest] = p.slice(2).split('/');
      return 'file://' + host + '/' + rest.map(enc).join('/');
    }
    const parts = p.split('/');
    return 'file:///' + parts.map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : enc(seg))).join('/');
  }

  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

  /** Ascending comparison where empty text and missing values always go last. */
  function compareValues(a, b) {
    const emptyA = a === '' || a === null || a === undefined;
    const emptyB = b === '' || b === null || b === undefined;
    if (emptyA || emptyB) return emptyA === emptyB ? 0 : (emptyA ? 1 : -1);
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return collator.compare(String(a), String(b));
  }

  /**
   * One click on a column header: ascending, then descending, then back to the
   * list's own order. A different column always starts at ascending, or at
   * `first` ('desc': the highest first, as a quality).
   */
  function cycleSort(state, key, first = 'asc') {
    const second = first === 'asc' ? 'desc' : 'asc';
    if (!state || state.key !== key) return { key, dir: first };
    if (state.dir === first) return { key, dir: second };
    return { key: null, dir: null };
  }

  /**
   * rows sorted by `state` using `valueOf(row, key)`, or in their given order
   * when there is no sort. Stable, and empty values stay last either way.
   */
  function sortRows(rows, state, valueOf) {
    if (!state || !state.key) return rows.slice();
    const sign = state.dir === 'desc' ? -1 : 1;
    return rows
      .map((row, i) => ({ row, i, v: valueOf(row, state.key) }))
      .sort((x, y) => {
        const ex = x.v === '' || x.v === null || x.v === undefined;
        const ey = y.v === '' || y.v === null || y.v === undefined;
        if (ex !== ey) return ex ? 1 : -1;
        return (sign * compareValues(x.v, y.v)) || (x.i - y.i);
      })
      .map((x) => x.row);
  }

  /** Case- and accent-insensitive "contains" for the search boxes. */
  function fold(text) {
    return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  function matches(query, ...fields) {
    const q = fold(query).trim();
    if (!q) return true;
    const hay = fold(fields.join(' \u0000 '));
    return q.split(/\s+/).every((word) => hay.includes(word));
  }

  // ---- long lists (100 000 songs): what a search and a sort need, made once a song ----

  // A song (the object of the library as it came) -> its names folded, for the search.
  const hays = new WeakMap();
  // A song -> { [column]: its sort key }.
  const sortKeys = new WeakMap();

  // A song -> its title folded (a list's own search looks at titles only).
  const titles = new WeakMap();

  /** A song's title folded, made once per song. */
  function titleHay(song) {
    let t = titles.get(song);
    if (t === undefined) {
      t = fold(song.title);
      titles.set(song, t);
    }
    return t;
  }

  /**
   * fn(song): whether a song has `value` in a field, as the Search page
   * lists them: an artist alone or all of a song's artists together (split
   * at the commas), an album, genre, info or mix as a whole; case and
   * accents aside.
   */
  function fieldMatcher(key, value) {
    const want = fold(value).trim();
    if (key === 'artist') {
      return (song) => {
        const parts = String(song.artist || '').split(',').map((p) => fold(p).trim()).filter(Boolean);
        return parts.includes(want) || parts.join(', ') === want;
      };
    }
    return (song) => fold(String(song[key] || '').trim()) === want;
  }

  /** A song's names in one folded text (title, artist, mix, album, genre, info), made once per song. */
  function songHay(song) {
    let hay = hays.get(song);
    if (hay === undefined) {
      hay = fold([song.title, song.artist, song.mix, song.album, song.genre, song.subGenre].join(' \u0000 '));
      hays.set(song, hay);
    }
    return hay;
  }

  /** A search's words, folded ([] for none). */
  function queryWords(query) {
    const q = fold(query).trim();
    return q ? q.split(/\s+/) : [];
  }

  /** Whether a folded text holds every word. */
  function hasWords(hay, words) {
    for (const w of words) if (!hay.includes(w)) return false;
    return true;
  }

  /**
   * A text as a key that sorts as the column sorts (no case, no accents,
   * numbers by their value: "2" before "10") when compared as plain text,
   * which is many times faster than comparing in the language's order.
   */
  function sortKey(text) {
    return fold(text).trim().replace(/\d+/g, (d) => {
      const n = d.replace(/^0+(?=\d)/, '');
      return String.fromCharCode(48 + Math.min(n.length, 16)) + n;
    });
  }

  /** A song's sort key of a text column (`field`), made once per song. */
  function songSortKey(song, field) {
    let keys = sortKeys.get(song);
    if (!keys) {
      keys = {};
      sortKeys.set(song, keys);
    }
    if (!(field in keys)) keys[field] = sortKey(song[field] || '');
    return keys[field];
  }

  /**
   * rows sorted by `state` with keyOf(row, key): sortKey texts or numbers,
   * compared as they are. Stable; empty ones last either way. The rows
   * themselves when there is no sort.
   */
  function sortByKeys(rows, state, keyOf) {
    if (!state || !state.key) return rows;
    const sign = state.dir === 'desc' ? -1 : 1;
    const items = rows.map((row, i) => ({ row, i, k: keyOf(row, state.key) }));
    items.sort((x, y) => {
      const ex = x.k === '' || x.k === null || x.k === undefined;
      const ey = y.k === '' || y.k === null || y.k === undefined;
      if (ex !== ey) return ex ? 1 : -1;
      const c = x.k < y.k ? -1 : (x.k > y.k ? 1 : 0);
      return (sign * c) || (x.i - y.i);
    });
    return items.map((x) => x.row);
  }

  /**
   * Rows sorted ascending by sortByKeys as they would be descending, in one
   * pass: the runs of equal keys reversed as a whole (each keeps its order),
   * the empty ones still last.
   */
  function reverseSorted(asc, key, keyOf) {
    const isEmpty = (k) => k === '' || k === null || k === undefined;
    const keys = asc.map((r) => keyOf(r, key));
    let filled = asc.length;
    while (filled > 0 && isEmpty(keys[filled - 1])) filled -= 1;
    const out = [];
    let end = filled;
    while (end > 0) {
      const k = keys[end - 1];
      let start = end - 1;
      while (start > 0 && keys[start - 1] === k) start -= 1;
      for (let i = start; i < end; i += 1) out.push(asc[i]);
      end = start;
    }
    for (let i = filled; i < asc.length; i += 1) out.push(asc[i]);
    return out;
  }

  /** "Title - Artist - (Mix)", the way the player shows a song. */
  function songLine(song) {
    if (!song) return '';
    let line = song.title || T('common.untitled');
    if (song.artist) line += ' - ' + song.artist;
    if (song.mix) line += ' - (' + song.mix + ')';
    return line;
  }

  /** "12 songs" / "1 song" */
  function plural(n, word) {
    // common.count.songs, .sharedPlaylists, .otherDevices ...
    const key = `common.count.${word.replace(/ (\w)/g, (_, c) => c.toUpperCase())}s`;
    const text = T(key, { count: n });
    return text === key ? `${n} ${word}${n === 1 ? '' : 's'}` : text;
  }

  /** "just now", "5 minutes ago", "3 hours ago", "2 days ago" ... "1 year ago" */
  function fmtAgo(ms, now = Date.now()) {
    const seconds = Math.max(0, (now - ms) / 1000);
    const steps = [
      [60 * 60 * 24 * 365, 'year'],
      [60 * 60 * 24 * 30, 'month'],
      [60 * 60 * 24 * 7, 'week'],
      [60 * 60 * 24, 'day'],
      [60 * 60, 'hour'],
      [60, 'minute'],
    ];
    for (const [size, word] of steps) {
      if (seconds >= size) return T('common.ago', { time: T(`common.ago.${word}`, { count: Math.floor(seconds / size) }) });
    }
    return T('common.ago.justNow');
  }

  /**
   * A Flow Server's name as this device shows it: the one given it here
   * (Settings' serverNames, by server id), else its own. label: the given
   * one with its own after it, "Pi Upstairs (Pi)".
   */
  function serverName(names, id, own) {
    const original = String(own || 'Flow Server');
    const given = id && names && typeof names[id] === 'string' ? names[id].trim() : '';
    const renamed = !!given && given !== original;
    return {
      name: renamed ? given : original, original, renamed, label: renamed ? `${given} (${original})` : original,
    };
  }

  /**
   * A Flow Server's address as typed, with https:// in front where it means
   * https: a website's name ("example.org/flow"). A server at home or on the
   * tailnet (an IP address, localhost, a name without a dot, .local, .lan,
   * .ts.net, a port other than 443) stays as typed: plain http. The same
   * rule as @flow/core/address meansHttps (test/renderer.test.js checks).
   */
  function serverAddress(address) {
    const a = String(address || '').trim();
    if (!a || /^https?:\/\//i.test(a)) return a;
    const m = /^(\[[^\]]*\]|[^:]*)(?::(\d*))?$/.exec(a.split(/[/?#]/)[0]);
    if (!m) return a;
    const host = m[1].toLowerCase();
    if (m[2] !== undefined && m[2] !== '443') return a;
    const ipv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host.split('.').every((n) => Number(n) <= 255);
    if (!host || host.startsWith('[') || ipv4 || host === 'localhost' || !host.includes('.')) return a;
    return /\.(local|lan|home|internal|home\.arpa|ts\.net)\.?$/.test(host) ? a : `https://${a}`;
  }

  return {
    fmtClock, fmtDate, fmtDay, fmtListened, fmtTimeOfDay, fmtPrecise, parsePrecise, fileUrl,
    compareValues, cycleSort, sortRows, fold, matches, titleHay, fieldMatcher, songHay, queryWords, hasWords, sortKey, songSortKey, sortByKeys, reverseSorted, songLine, plural, fmtAgo, serverName, serverAddress,
  };
}));
