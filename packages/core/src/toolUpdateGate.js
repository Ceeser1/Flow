'use strict';

// A Flow Server's yt-dlp is updated by another process than the server: the
// Windows server's runner once a day, systemd's timer on Linux (as root, the
// file is in /usr/local/bin). `yt-dlp -U` swaps yt-dlp's file, and a yt-dlp
// that runs, or starts, at that moment ends with "zlib.error ... incorrect
// header check" (toolTemp.js has the whole story): a download on the server
// failed for it. So the two meet through two small files in the server's
// folder:
//
//   yt-dlp.busy      the server's: there while one of its yt-dlp runs is
//                    under way and for a minute after the last one (the songs
//                    of a batch follow each other, a search its link), touched
//                    every 20 s; one not touched for 90 s is a server that is
//                    gone.
//   yt-dlp.updating  the updater's: there while it replaces yt-dlp. The
//                    server starts no yt-dlp while it is (an update takes
//                    seconds); one older than 15 minutes is an updater that
//                    is gone.
//
// The updater waits until the server's downloads are done (up to 6 hours, then
// it leaves it for the next day), says that it updates, gives a run that began
// in the same moment a moment to say so, and updates.

const fs = require('fs');
const path = require('path');
const toolTemp = require('./toolTemp');

const BUSY = 'yt-dlp.busy';
const LOCK = 'yt-dlp.updating';
const BEAT_MS = 20 * 1000;
const LINGER_MS = 60 * 1000;
const STALE_BUSY_MS = 90 * 1000;
const STALE_LOCK_MS = 15 * 60 * 1000;
const MAX_WAIT_MS = 6 * 60 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** How long ago a file was written; Infinity when it is not there. */
function age(file) {
  try {
    return Date.now() - fs.statSync(file).mtimeMs;
  } catch {
    return Infinity;
  }
}

function remove(file) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // Left; it goes stale by itself.
  }
}

/**
 * The server's side, for the server whose folder is `dir`: its yt-dlp runs
 * (toolTemp.withTemp) are told to the updater, and wait while it updates.
 * close() ends it.
 */
function serve(dir, { lingerMs = LINGER_MS, beatMs = BEAT_MS, staleLockMs = STALE_LOCK_MS } = {}) {
  const busy = path.join(dir, BUSY);
  const lock = path.join(dir, LOCK);
  let beat = null;
  let linger = null;
  const touch = () => {
    try {
      fs.writeFileSync(busy, String(process.pid));
    } catch {
      // No folder to say it in: the updater does not wait.
    }
  };
  const clear = () => {
    clearInterval(beat);
    clearTimeout(linger);
    beat = null;
    linger = null;
    remove(busy);
  };
  // What a server that ended without a goodbye left.
  remove(busy);
  const hooks = {
    held: () => age(lock) < staleLockMs,
    active(count) {
      clearTimeout(linger);
      linger = null;
      if (count > 0) {
        touch();
        if (!beat) {
          beat = setInterval(touch, beatMs);
          if (beat.unref) beat.unref();
        }
      } else if (beat) {
        linger = setTimeout(clear, lingerMs);
        if (linger.unref) linger.unref();
      }
    },
  };
  toolTemp.setOutside(hooks);
  return {
    close() {
      clear();
      toolTemp.setOutside(null, hooks);
    },
  };
}

/**
 * The updater's side: runs `run()` (which replaces yt-dlp) once the server
 * in `dir` has no yt-dlp run under way and had none for a minute, holding
 * the server's new runs back while it works. Gives { done: true, result }
 * or, when the server downloaded all the time, { done: false }. `say` hears
 * once that it waits.
 */
async function update(dir, run, {
  maxWaitMs = MAX_WAIT_MS, pollMs = 5000, settleMs = 1500, staleBusyMs = STALE_BUSY_MS, say = () => {},
} = {}) {
  const busy = path.join(dir, BUSY);
  const lock = path.join(dir, LOCK);
  const isBusy = () => age(busy) < staleBusyMs;
  const end = Date.now() + maxWaitMs;
  let told = false;
  for (;;) {
    while (isBusy()) {
      if (Date.now() >= end) return { done: false };
      if (!told) {
        told = true;
        say('the server is downloading: waiting until it is done');
      }
      await sleep(pollMs);
    }
    try {
      fs.writeFileSync(lock, String(process.pid));
    } catch {
      // No server folder: no server to hold back.
    }
    // A run that began in this very moment has said so by now.
    await sleep(settleMs);
    if (!isBusy()) break;
    remove(lock);
  }
  try {
    return { done: true, result: await run() };
  } finally {
    remove(lock);
  }
}

module.exports = { serve, update, BUSY, LOCK };
