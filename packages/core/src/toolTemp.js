'use strict';

// A temp folder of its own for each yt-dlp run. yt-dlp's release files are
// PyInstaller one-file programs: every run unpacks itself (about 30 MB) into
// a new _MEI folder in TEMP and removes it when it exits by itself. A run
// that is killed (a cancel, a timeout) cannot, and its folder stayed in TEMP
// for good. Each run now gets TMP, TEMP and TMPDIR pointing to a folder of
// its own inside Flow-yt-dlp in TEMP, which is removed once the run is over,
// however it ended. Runs side by side (four searches at once) each remove
// only their own. What a crash leaves is swept once it is an hour old, at the
// first run of the next start, never while its Flow or a program still uses
// it (see sweep).

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const FOLDER = 'Flow-yt-dlp';
const STALE_MS = 60 * 60 * 1000;
const TEMP_VARS = /^(tmp|temp|tmpdir)$/i;

let swept = false;

const baseDir = () => path.join(os.tmpdir(), FOLDER);

/** Removes a folder and what is in it; never throws. Windows may hold a killed run's files a moment longer. */
async function removeDir(dir) {
  try {
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  } catch {
    // Still held: the sweep of a later start takes it.
  }
}

/** Whether the process with this id still runs (one of another user counts too). */
function running(pid) {
  if (pid === process.pid) return true;
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/**
 * Removes the run folders older than an hour (what a crash left). Several
 * Flows share the folder (the app, a second copy of it, a Flow Server of the
 * same user), so a folder is left alone while the Flow that made it (its name
 * starts with that one's process id) still runs: a yt-dlp of it may still use
 * it. On Linux a yt-dlp can even outlive its Flow. A folder is renamed before
 * it is removed: Windows refuses that while a program still uses it, so a
 * folder in use is never half deleted.
 */
async function sweep(maxAgeMs = STALE_MS, now = Date.now()) {
  const base = baseDir();
  let names;
  try {
    names = await fs.promises.readdir(base);
  } catch {
    return;
  }
  for (const name of names) {
    const dir = path.join(base, name);
    try {
      const st = await fs.promises.stat(dir);
      if (now - st.mtimeMs <= maxAgeMs) continue;
      const owner = /^(\d+)-[0-9a-f]+$/.exec(name);
      if (owner && running(Number(owner[1]))) continue;
      const gone = path.join(base, `gone-${crypto.randomBytes(4).toString('hex')}`);
      await fs.promises.rename(dir, gone);
      await removeDir(gone);
    } catch {
      // Gone already, or still in use: a later start tries again.
    }
  }
}

/** The environment of a run: this process's own, with the temp folder variables set to `dir`. */
function envFor(dir, base = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(base)) if (!TEMP_VARS.test(k)) env[k] = v;
  env.TMP = dir;
  env.TEMP = dir;
  env.TMPDIR = dir;
  return env;
}

/**
 * A new temp folder for one run: { dir, env, close }. Give `env` to the
 * process; call close() once it has ended (it removes the folder and never
 * throws). Without a folder (TEMP not writable) env is null and the run uses
 * TEMP as before.
 */
function open() {
  if (!swept) {
    swept = true;
    sweep().catch(() => {});
  }
  const dir = path.join(baseDir(), `${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    return { dir: null, env: null, close: async () => {} };
  }
  return { dir, env: envFor(dir), close: () => removeDir(dir) };
}

/** Runs `fn(env)` with a temp folder of its own, removing the folder after. */
async function withTemp(fn) {
  const t = open();
  try {
    return await fn(t.env);
  } finally {
    await t.close();
  }
}

module.exports = { open, withTemp, sweep, envFor, baseDir, FOLDER };
