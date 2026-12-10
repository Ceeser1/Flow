'use strict';

// Browser cookies for downloads (Settings, Media Management): which browsers
// this computer has, and, to share with a Flow Server, the cookies of one
// link's site. yt-dlp reads the browser itself (--cookies-from-browser) and
// writes what it read to a file in the cache; only the site's lines are kept
// and the file is deleted straight away.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const paths = require('./paths');
const tools = require('./tools');
const { runProcess } = require('@flow/core/processRunner');
const toolTemp = require('@flow/core/toolTemp');
const { ytDlpError } = require('@flow/core/media');
const { BROWSERS, cookieSites, cookiesFor } = require('@flow/core/cookies');
const { tr } = require('@flow/core/lang');

// Where each browser keeps its profiles (a list where it can be in more than
// one place); a browser missing here is not offered.
function where() {
  if (process.platform === 'win32') {
    const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const ROAMING = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return {
      firefox: path.join(ROAMING, 'Mozilla', 'Firefox', 'Profiles'),
      chrome: path.join(LOCAL, 'Google', 'Chrome', 'User Data'),
      edge: path.join(LOCAL, 'Microsoft', 'Edge', 'User Data'),
      brave: path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data'),
      opera: path.join(ROAMING, 'Opera Software', 'Opera Stable'),
      vivaldi: path.join(LOCAL, 'Vivaldi', 'User Data'),
      chromium: path.join(LOCAL, 'Chromium', 'User Data'),
      whale: path.join(LOCAL, 'Naver', 'Naver Whale', 'User Data'),
    };
  }
  if (process.platform === 'linux') {
    const home = os.homedir();
    const config = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    return {
      // The snap's Firefox (Ubuntu's own) keeps its profiles in the snap's folder.
      firefox: [path.join(home, '.mozilla', 'firefox'), path.join(home, 'snap', 'firefox', 'common', '.mozilla', 'firefox')],
      chrome: path.join(config, 'google-chrome'),
      edge: path.join(config, 'microsoft-edge'),
      brave: path.join(config, 'BraveSoftware', 'Brave-Browser'),
      opera: path.join(config, 'opera'),
      vivaldi: path.join(config, 'vivaldi'),
      chromium: path.join(config, 'chromium'),
      whale: path.join(config, 'naver-whale'),
    };
  }
  return {};
}

const WHERE = where();

/** The browsers yt-dlp can read on this computer: [{ id, name, found }]. */
function browsers() {
  return BROWSERS.filter((b) => WHERE[b.id]).map((b) => ({ ...b, found: [].concat(WHERE[b.id]).some((dir) => fs.existsSync(dir)) }));
}

/** The arguments every yt-dlp run here gets for the browser chosen ('' off). */
function ytdlpArgs(browser) {
  return browser && WHERE[browser] ? ['--cookies-from-browser', browser] : [];
}

/**
 * The cookies of `url`'s site in `browser`, as a Netscape cookie file's text;
 * '' when the browser has none for it. Rejects with yt-dlp's reason in plain
 * words (browser not there, open, or its cookies locked).
 */
async function siteCookies(url, browser) {
  // Several links pasted at once: the cookies of each one's site.
  const sites = cookieSites(url);
  if (!sites.length || !WHERE[browser]) return '';
  const exe = tools.findYtDlp();
  if (!exe) throw new Error(tr('desktop.error.toolMissing', '{tool} was not found. Please reinstall Flow.', { tool: tools.exe('yt-dlp') }));
  fs.mkdirSync(paths.cacheDir(), { recursive: true });
  const file = path.join(paths.cacheDir(), `cookies-${crypto.randomBytes(6).toString('hex')}.txt`);
  try {
    // about:blank: yt-dlp reads the browser, writes the file and stops, with
    // no page fetched (it then says it cannot open about:, which is fine).
    const r = await toolTemp.withTemp((env) => runProcess(exe, [
      '--ignore-config', '--no-warnings', '--cookies-from-browser', browser, '--cookies', file, '--simulate', 'about:blank',
    ], null, null, null, { env }));
    if (!fs.existsSync(file)) throw new Error(ytDlpError(r.stderrTail || []));
    return cookiesFor(fs.readFileSync(file, 'utf8'), sites);
  } finally {
    fs.rmSync(file, { force: true });
  }
}

module.exports = { browsers, ytdlpArgs, siteCookies, WHERE };
