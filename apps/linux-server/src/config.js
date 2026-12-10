'use strict';

// Where the server keeps its things, and server.json: the port, the name the
// apps show, the music folder, the password, the profiles (their names and
// PINs; what is in them is in library.json), whether the apps may find it on
// the network by themselves, how far it can be reached (its level, public
// address and trusted proxies), where new songs go in the music folder, the
// rules its admins set, and the devices signed in.
//
// Administration (3.5): a profile can be an admin, and one of them the master
// admin. The first profile a server ever has becomes an admin by itself (on a
// server from before, the oldest one, once: adminSeeded); more are made on
// the command line (flow-server admin), or in an app by the master. The
// master is made only on the command line or by install.sh; its PIN needs at
// least 4 characters, a strong one recommended since it can change the
// password from an app.
//
//   home   FLOW_SERVER_HOME, else ~/.local/share/flow-server on Linux
//          (XDG_DATA_HOME when set) and %LOCALAPPDATA%\Flow\server on Windows.
//   music  FLOW_SERVER_MUSIC, else the musicDir in server.json, else ~/flow-music.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeJsonAtomic, readJson } = require('@flow/core/jsonFile');
const { DEFAULT_PORT } = require('@flow/core/address');
const { parseLevel, isStrongPassword } = require('@flow/core/password');
const { isName: isBackupName } = require('@flow/core/backup');

// An app's install id, as it sends it.
const CLIENT_ID = /^[\w-]{8,64}$/;
const MAX_PROFILE_NAME = 40;
// The addresses a profile was seen at that are kept, newest first.
const MAX_IPS = 100;

/** An IP address as kept: lower case, without IPv6's ::ffff: in front of IPv4; '' for anything else. */
function cleanIp(v) {
  const a = String(v || '').trim().toLowerCase().replace(/^::ffff:/, '');
  return /^[0-9a-f.:]{2,45}$/.test(a) ? a : '';
}

/** [{ ip, device, at }], newest first: one entry per address and device. */
function cleanIps(list) {
  const out = [];
  const seen = new Set();
  for (const e of Array.isArray(list) ? list : []) {
    const ip = cleanIp(e && e.ip);
    if (!ip) continue;
    const device = String(e.device || '').slice(0, 80);
    const key = `${ip} ${device}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ip, device, at: Number(e.at) || 0 });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX_IPS);
}

/** A PIN's hash as kept; `strong`: it was good enough for the internet (only known for PINs set since 3.5). */
function cleanPin(v) {
  if (!v || typeof v !== 'object' || !v.salt || !v.hash) return null;
  return { salt: String(v.salt), hash: String(v.hash), strong: v.strong === true };
}

// Alexa (5.5.0, alexa.js): the skill this server answers (learned at its
// first pairing, '' until then and again once no Alexa is paired), how many
// percentage points "louder" turns it up, and the Alexa users (and, where
// Alexa knows the voice, persons) paired with a profile ('' the Default / Shared).
const SKILL_ID = /^amzn1\.ask\.skill\.[\w.-]{1,120}$/;
const ALEXA_ID = /^amzn1\.[\w.-]{1,500}$/;
const MAX_ALEXA_LINKS = 50;

function cleanAlexa(v, profileIds) {
  const a = v && typeof v === 'object' ? v : {};
  const links = [];
  for (const l of Array.isArray(a.links) ? a.links : []) {
    if (!l || !ALEXA_ID.test(String(l.userId || ''))) continue;
    const personId = ALEXA_ID.test(String(l.personId || '')) ? String(l.personId) : '';
    const profileId = String(l.profileId || '');
    if (profileId && !profileIds.has(profileId)) continue;
    if (links.some((x) => x.userId === l.userId && x.personId === personId)) continue;
    links.push({
      userId: String(l.userId), personId, profileId, at: Number(l.at) || Date.now(),
    });
  }
  const step = Math.round(Number(a.volumeStep));
  return {
    skillId: SKILL_ID.test(String(a.skillId || '')) ? String(a.skillId) : '',
    volumeStep: step >= 1 && step <= 50 ? step : 10,
    links: links.slice(-MAX_ALEXA_LINKS),
  };
}

function defaultHome() {
  if (process.env.FLOW_SERVER_HOME) return process.env.FLOW_SERVER_HOME;
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(local, 'Flow', 'server');
  }
  const data = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(data, 'flow-server');
}

function clean(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const port = Math.round(Number(r.port));
  const secret = (v) => (v && typeof v === 'object' && v.salt && v.hash ? { salt: String(v.salt), hash: String(v.hash) } : null);
  // The hash can't say how good the password was, so that is kept with it:
  // from level 3 on only a strong one lets anyone in.
  const pw = secret(r.password) && { ...secret(r.password), strong: r.password.strong === true };
  const publicUrl = /^https:\/\/[^\s/?#]+[^\s?#]*$/i.test(String(r.publicUrl || '')) ? String(r.publicUrl).replace(/\/+$/, '') : '';
  const profiles = [];
  for (const p of Array.isArray(r.profiles) ? r.profiles : []) {
    if (!p || !/^[\w-]{1,64}$/.test(String(p.id || '')) || !String(p.name || '').trim()) continue;
    if (profiles.some((x) => x.id === p.id)) continue;
    // One master only: the first one named.
    const master = p.master === true && !profiles.some((x) => x.master);
    profiles.push({
      id: String(p.id),
      name: String(p.name).trim().slice(0, MAX_PROFILE_NAME),
      createdAt: Number(p.createdAt) || Date.now(),
      pin: cleanPin(p.pin),
      admin: master || p.admin === true,
      master,
      // Signing in to it is refused; its playlists, stats and songs stay.
      disabled: !master && p.disabled === true,
      // Where it was made ('' for profiles from before 3.5), and the addresses
      // and devices it signed in or connected from since.
      createdIp: cleanIp(p.createdIp),
      ips: cleanIps(p.ips),
      // Its last sign-in, sign-out or connection ending; 0: not since 3.5.
      lastSeenAt: Number(p.lastSeenAt) || 0,
    });
  }
  // The first profile ever, or on a server from before 3.5 the oldest one,
  // becomes an admin. Once: an admin taken away later is not made again.
  // Only a profile with a PIN is an admin (the first one needs one); on a
  // server from before whose profiles all have none, the first to get one.
  let adminSeeded = r.adminSeeded === true;
  const withPin = profiles.filter((p) => p.pin);
  if (!adminSeeded && profiles.some((p) => p.admin)) adminSeeded = true;
  else if (!adminSeeded && withPin.length) {
    withPin.reduce((a, b) => (b.createdAt < a.createdAt ? b : a)).admin = true;
    adminSeeded = true;
  }
  const profileIds = new Set(profiles.map((p) => p.id));
  return {
    // Tells the apps it is still the same server when its address changes,
    // and a different one when the same address now leads elsewhere.
    id: /^[0-9a-f]{16,64}$/.test(String(r.id || '')) ? String(r.id) : crypto.randomBytes(12).toString('hex'),
    port: port > 0 && port < 65536 ? port : DEFAULT_PORT,
    // When the server was set up (ms; the Default / Shared's Statistics). 0
    // until the library sets it (3.6; on a server from before, its oldest song).
    createdAt: Math.max(0, Number(r.createdAt) || 0),
    name: String(r.name || os.hostname() || 'Flow Server').slice(0, 60),
    musicDir: typeof r.musicDir === 'string' ? r.musicDir : '',
    // Answering the apps' search on the local network (discovery.js): off
    // until asked for.
    discovery: r.discovery === true,
    // How far the server can be reached (@flow/core/password): the installer
    // says, from 1 (home network) to 4 (the internet through your own proxy).
    // null: never said (a server from before levels), which counts as 1 for
    // the password and still tells the apps its Tailscale address.
    level: parseLevel(r.level),
    // Levels 3 and 4: the https address the apps use from outside, which
    // they are told so they can fill it in.
    publicUrl,
    // Proxies on other machines whose X-Forwarded-For is believed; one on
    // this machine always is.
    trustedProxies: (Array.isArray(r.trustedProxies) ? r.trustedProxies : [])
      .map((a) => String(a || '').trim().toLowerCase().replace(/^::ffff:/, ''))
      .filter((a) => /^[0-9a-f.:]{2,45}$/.test(a))
      .slice(0, 16),
    password: pw,
    // Downloads (downloads.js): whether the server offers them (null: never
    // said, which means yes when yt-dlp and ffmpeg are there; install.sh
    // asks), how many run at once, and how many days a batch nobody looks at
    // is kept before it is thrown away.
    downloads: typeof r.downloads === 'boolean' ? r.downloads : null,
    downloadJobs: Math.min(3, Math.max(1, Math.round(Number(r.downloadJobs)) || 1)),
    downloadKeepDays: Math.min(365, Math.max(1, Math.round(Number(r.downloadKeepDays)) || 30)),
    // Where new songs go in the music folder (library.js addUploaded):
    // separateFolders puts the apps' uploads into Uploads/ and the server's
    // downloads into Downloads/; keepFolders keeps an upload's folders and
    // file name from the app's music folder. Both off until install.sh asks.
    separateFolders: r.separateFolders === true,
    keepFolders: r.keepFolders === true,
    // flow-server tag-songs asked for the songs from before to be written
    // (library.js checkTagRequest), until the running server takes it.
    tagSongs: r.tagSongs === true,
    // flow-server restore asked for this backup (backups.js) to be put back,
    // until the running server takes it.
    restoreRequest: isBackupName(r.restoreRequest) ? r.restoreRequest : '',
    // The admins' rules: who may make profiles ('admins': an admin, or anyone
    // while there is none yet), and who may delete a song for everyone
    // ('owner': the profile that added it, and the admins).
    profileCreation: r.profileCreation === 'admins' ? 'admins' : 'anyone',
    // Apps of other Flow Servers on the home network may ask to join this
    // server's Active Sessions (guests.js, 4.0); on until an admin turns it off
    // (a server from before keeps what it has saved).
    guests: r.guests !== false,
    songDelete: r.songDelete === 'owner' ? 'owner' : 'anyone',
    alexa: cleanAlexa(r.alexa, profileIds),
    adminSeeded,
    profiles,
    tokens: (Array.isArray(r.tokens) ? r.tokens : [])
      .filter((t) => t && t.hash)
      .map((t) => ({
        hash: String(t.hash),
        device: String(t.device || '').slice(0, 80),
        // The app's own install id (apps since 2.8): two apps on machines of
        // the same name are two devices. '' from older apps.
        client: CLIENT_ID.test(String(t.client || '')) ? String(t.client) : '',
        createdAt: Number(t.createdAt) || Date.now(),
        lastSeenAt: Number(t.lastSeenAt) || 0,
        // The profile this device is signed in to; null: none.
        profileId: profileIds.has(t.profileId) ? String(t.profileId) : null,
        // Made on the home network without the password (levels 3 and 4).
        ...(t.noPassword ? { noPassword: true } : {}),
      })),
  };
}

/** The server's config and folders. `opts` overrides (tests, command line). */
function open(opts = {}) {
  const home = path.resolve(opts.home || defaultHome());
  fs.mkdirSync(home, { recursive: true });
  const file = path.join(home, 'server.json');
  let config = clean(readJson(file));
  const musicDir = path.resolve(opts.music || process.env.FLOW_SERVER_MUSIC || config.musicDir
    || path.join(os.homedir(), 'flow-music'));
  fs.mkdirSync(musicDir, { recursive: true });

  // server.json is also written by the command line (set-password, --level)
  // while the service runs. What the service holds in memory must not be
  // written back over that, so it is read again whenever the file changed
  // (looked at once a second at most, and before every write).
  const stampOf = () => {
    try {
      const st = fs.statSync(file);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return '';
    }
  };
  let stamp = '';
  let checkedAt = 0;
  const save = () => {
    writeJsonAtomic(file, config);
    stamp = stampOf();
  };
  const reload = (force) => {
    const now = Date.now();
    if (!force && Math.abs(now - checkedAt) < 1000) return;
    checkedAt = now;
    const seen = stampOf();
    if (seen && seen !== stamp) {
      config = clean(readJson(file));
      stamp = seen;
    }
  };
  save();

  return {
    home,
    musicDir,
    libraryFile: path.join(home, 'library.json'),
    stateFile: path.join(home, 'state.json'),
    get() {
      reload(false);
      return config;
    },
    set(patch) {
      reload(true);
      config = clean({ ...config, ...patch });
      save();
      return config;
    },
  };
}

// ---- the password ----
//
// Kept as a scrypt hash. Signing in with it gives a device a token, which is
// what every later request carries; the token is kept as a hash too, so
// server.json never holds anything that gets in by itself.

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return { salt, hash };
}

/** The server password as server.json keeps it: its hash, and whether it was strong. */
function passwordEntry(password) {
  return { ...hashPassword(password), strong: isStrongPassword(password) };
}

function checkPassword(stored, password) {
  if (!stored) return true;
  const { hash } = hashPassword(password, stored.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(stored.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/** A profile's PIN as kept, or null for none. */
function pinEntry(pin) {
  const p = String(pin || '');
  return p ? { ...hashPassword(p), strong: isStrongPassword(p) } : null;
}

/**
 * A profile name cleaned up, or an Error saying why it cannot be used.
 * `exceptId`: the profile being renamed.
 */
function checkProfileName(profiles, name, exceptId = null) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  const fail = (status, message) => Object.assign(new Error(message), { status });
  if (!clean) throw fail(400, 'Please enter a name for the profile.');
  if (clean.length > MAX_PROFILE_NAME) throw fail(400, `Profile names can be at most ${MAX_PROFILE_NAME} characters.`);
  if (['none', 'default', 'default / shared', '+ new'].includes(clean.toLowerCase())) throw fail(400, `"${clean}" cannot be a profile's name.`);
  const clash = profiles.find((p) => p.id !== exceptId && p.name.toLowerCase() === clean.toLowerCase());
  if (clash) throw fail(409, `A profile called "${clash.name}" already exists.`);
  return clean;
}

/** A new profile's id. */
const newProfileId = () => crypto.randomBytes(6).toString('hex');

module.exports = {
  open, defaultHome, hashPassword, passwordEntry, pinEntry, checkPassword, hashToken, checkProfileName, newProfileId, cleanIp, cleanIps,
  DEFAULT_PORT, CLIENT_ID, MAX_IPS, MAX_ALEXA_LINKS, SKILL_ID,
};
