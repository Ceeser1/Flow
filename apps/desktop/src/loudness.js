'use strict';

// "Equalize volume": how loud each song is, measured once in the background
// with ffmpeg's EBU R128 meter (the loudness measure streaming services use)
// and kept in the library as song.loudness, in LUFS. The player turns every
// song up or down to the same target from it (player.js).
//
// One song at a time, at low priority, so it never gets in the way of playing
// or downloading. Results are saved in batches: every save sends the whole
// library to the window, which redraws its lists.

const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const tools = require('./tools');
const { parseLoudness, LOUDNESS_FILTER } = require('@flow/core/tags');

const BATCH = 25;
const BATCH_MS = 20000;

let child = null;

function measure(file) {
  return new Promise((resolve) => {
    const ffmpeg = tools.findFfmpeg();
    if (!ffmpeg) return resolve(null);
    const proc = spawn(ffmpeg, [
      '-hide_banner', '-nostats', '-nostdin', '-i', file,
      '-vn', '-af', LOUDNESS_FILTER, '-f', 'null', '-',
    ], { windowsHide: true });
    child = proc;
    try {
      os.setPriority(proc.pid, os.constants.priority.PRIORITY_LOW);
    } catch {
      // Normal priority then.
    }
    const err = [];
    proc.stderr.on('data', (d) => err.push(String(d)));
    proc.on('error', () => resolve(null));
    proc.on('close', (code) => {
      if (child === proc) child = null;
      // An ffmpeg that failed measured nothing, whatever it printed.
      resolve(code === 0 ? parseLoudness(err.join('')) : null);
    });
  });
}

/**
 * Keeps measuring songs without a loudness until there are none left.
 * `library` and `enabled()` are handed in by main.js. Calling it while it runs
 * makes it look again once it is through.
 */
function createFiller(library, model, enabled) {
  let running = false;
  let again = false;
  let stopped = false;
  const failed = new Set(); // not measurable this session; not tried again

  const todo = () => library.get().songs.filter((s) => (s.loudness === null || s.loudness === undefined)
    && !failed.has(s.id) && fs.existsSync(s.file));

  async function run() {
    if (stopped || !enabled()) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    let results = [];
    let lastSave = Date.now();
    const flush = () => {
      if (!results.length) return;
      const batch = results;
      results = [];
      lastSave = Date.now();
      library.mutate((d) => {
        for (const r of batch) {
          // Trimmed meanwhile: measured again.
          const s = model.songById(d, r.id);
          if (s && s.cut === r.cut) model.updateSong(d, r.id, { loudness: r.loudness });
        }
      });
    };
    try {
      for (const song of todo()) {
        if (stopped || !enabled()) break;
        const loudness = await measure(song.file);
        if (loudness === null) failed.add(song.id);
        else results.push({ id: song.id, loudness, cut: song.cut });
        if (results.length >= BATCH || Date.now() - lastSave > BATCH_MS) flush();
      }
    } finally {
      // A save that fails (a full disk) must not leave this running for good.
      try {
        flush();
      } finally {
        running = false;
      }
    }
    if (again) {
      again = false;
      run();
    }
  }

  return {
    run: () => {
      run().catch(() => {});
    },
    stop() {
      stopped = true;
      if (child) {
        try {
          child.kill();
        } catch {
          // Already gone.
        }
      }
    },
  };
}

module.exports = { parseLoudness, measure, createFiller };
