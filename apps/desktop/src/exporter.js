'use strict';

// Saving into Music\FlowPlayer: the trim cut out of the cached download and the
// artist, title and mix written into the file's own tags, so other players
// show them too. Both the cut and the re-tagging copy the audio stream rather
// than encoding it, so saving never costs quality. (A cut FLAC is the one
// exception, encoded again as FLAC: lossless all the same.) A saved song
// trimmed later (Edit) is cut the same way, in place.

const crypto = require('crypto');
const fs = require('fs');
const { shell } = require('electron');
const path = require('path');
const paths = require('./paths');
const media = require('./media');
const { songFileStem } = require('@flow/core/text');
const settings = require('./settings');
const covers = require('./covers');
const { tagArgs, flowIdText } = require('@flow/core/tags');
const { albumFor } = require('@flow/core/libraryModel');
const { tr } = require('@flow/core/lang');

function samePath(a, b) {
  return !!a && !!b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

/**
 * A free path for "stem.ext": "stem (2).ext" and so on when taken. `current`
 * is a file that may keep its own name; a new name stays in its folder, so a
 * song sorted into a subfolder by hand is renamed where it is. Without one it
 * goes into the music folder.
 */
function uniquePath(stem, ext, current = null) {
  const dir = current ? path.dirname(current) : paths.musicDir();
  let candidate = path.join(dir, `${stem}.${ext}`);
  for (let n = 2; fs.existsSync(candidate) && !samePath(candidate, current); n += 1) {
    candidate = path.join(dir, `${stem} (${n}).${ext}`);
  }
  return candidate;
}

/**
 * Cuts [start, end] out of the cached download into the music folder, with
 * tags (an empty album is the title, as the library keeps it). Resolves
 * { file, duration, format }.
 */
function saveSong(job) {
  const ext = path.extname(job.cachePath).slice(1).toLowerCase();
  return media.cutSong({ ...job, album: albumFor(job.album, job.title) },
    uniquePath(songFileStem(job.artist, job.title, job.mix), ext));
}

/**
 * New artist / title / mix (album, genre, sub-genre) for a saved song: the file is renamed to match and
 * its tags written anew (media.rewriteTags: the other tags stay, the song's
 * flowid and cover go in). Resolves { file, written }: the new path, and
 * whether the tags were written. If ffmpeg cannot write them the file is
 * still renamed, since the library holds the names anyway.
 */
async function retagSong(song, meta) {
  const ext = path.extname(song.file).slice(1).toLowerCase();
  const dest = uniquePath(songFileStem(meta.artist, meta.title, meta.mix), ext, song.file);
  const tmp = path.join(path.dirname(dest), `.flow-retag-${Date.now()}.${ext}`);
  try {
    const picture = song.cover && song.cover !== '-' ? await covers.tagPicture(song.id) : null;
    const ok = await media.rewriteTags(song.file, tmp, {
      meta: {
        ...meta,
        // Not sent (an app from before albums): the song's own.
        album: meta.album !== undefined ? albumFor(meta.album, meta.title) : song.album,
        genre: meta.genre !== undefined ? meta.genre : song.genre,
        subGenre: meta.subGenre !== undefined ? meta.subGenre : song.subGenre,
        sourceUrl: song.sourceUrl,
      },
      flowId: flowIdText(settings.clientId(), song.id),
      picture,
    });
    if (ok) {
      // Over the song's own file in one step: there is no moment without
      // the song, should the rename be refused (the file removed first and
      // the new one then not put there lost it).
      fs.renameSync(tmp, song.file);
      if (song.file !== dest) fs.renameSync(song.file, dest);
      return { file: dest, written: true };
    }
  } catch {
    // Renamed all the same, below.
  }
  fs.rmSync(tmp, { force: true });
  if (!samePath(song.file, dest)) fs.renameSync(song.file, dest);
  return { file: dest, written: false };
}

/**
 * A saved song's file trimmed to [start, end] (seconds), where it is: cut
 * into a copy beside it, the uncut file to the Recycle Bin (`keep`) or
 * deleted, the copy put in its place. Resolves { duration }.
 */
async function trimSong(song, start, end, { keep = true } = {}) {
  const ext = path.extname(song.file);
  const tmp = path.join(path.dirname(song.file), `.flow-trim-${crypto.randomBytes(6).toString('hex')}${ext}`);
  try {
    const { duration } = await media.trimFile({ file: song.file, start, end, duration: song.duration }, tmp);
    try {
      if (keep) await shell.trashItem(song.file);
      else fs.rmSync(song.file);
    } catch {
      throw new Error(tr('desktop.error.fileNotReplaced', 'The file could not be replaced. It may be open in another program.'));
    }
    fs.renameSync(tmp, song.file);
    return { duration };
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

module.exports = { saveSong, retagSong, trimSong, tagArgs, uniquePath };
