'use strict';

// Where Flow finds yt-dlp: in its tools folder (%LOCALAPPDATA%\Flow\tools), or
// put beside ffmpeg in the install folder (resources\tools), from where it is
// copied into the tools folder (a Flow update empties the install folder, and
// yt-dlp -U may not write there).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-ytdlp-'));
const home = path.join(scratch, 'home');
const install = path.join(scratch, 'install', 'resources');
fs.mkdirSync(path.join(install, 'tools'), { recursive: true });

// An installed Flow: app.isPackaged, resources where the installer put them.
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { app: { isPackaged: true, getPath: () => home } };
  return load.call(this, request, ...rest);
};
process.env.FLOW_HOME = home;
Object.defineProperty(process, 'resourcesPath', { value: install, configurable: true });

const tools = require('../src/tools');
const name = tools.exe('yt-dlp');
const installed = path.join(install, 'tools', name);
const local = path.join(home, 'tools', name);

test.after(() => {
  Module._load = load;
  fs.rmSync(scratch, { recursive: true, force: true });
});

test('no yt-dlp anywhere: not found, and the help names the tools folder', () => {
  assert.equal(tools.findYtDlp(), null);
  const status = tools.status();
  assert.equal(status.ytDlp, false);
  assert.equal(status.dir, path.join(home, 'tools'));
});

test('one put into the install folder is found and copied into the tools folder', () => {
  fs.writeFileSync(installed, 'yt-dlp, put beside ffmpeg');
  assert.equal(tools.findYtDlp(), local);
  assert.equal(fs.readFileSync(local, 'utf8'), 'yt-dlp, put beside ffmpeg');
  assert.equal(fs.existsSync(`${local}.part`), false);
  assert.equal(tools.status().ytDlp, true);
});

test('the tools folder\'s copy wins over the install folder\'s, also once that is gone', () => {
  fs.writeFileSync(local, 'yt-dlp, updated by -U');
  assert.equal(tools.findYtDlp(), local);
  assert.equal(fs.readFileSync(local, 'utf8'), 'yt-dlp, updated by -U');
  // A Flow update empties the install folder: the copy still downloads.
  fs.rmSync(installed);
  assert.equal(tools.findYtDlp(), local);
});
