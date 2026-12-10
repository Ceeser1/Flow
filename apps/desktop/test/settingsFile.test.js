'use strict';

// settings.json on disk (src/settings.js): a file a power cut left damaged is
// read from the .bak the save before it left, instead of costing every
// setting (the server's address, this install's id, the save folder).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-settings-'));
process.env.FLOW_HOME = path.join(scratch, 'home');
process.env.FLOW_MUSIC = path.join(scratch, 'music');

const paths = require('../src/paths');
const settings = require('../src/settings');

test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));

test('a damaged settings.json is read from its .bak, and the next save is whole again', () => {
  settings.set({ serverOn: true, serverHome: '192.168.0.20:7878' });
  const id = settings.clientId();
  settings.set({ volume: 0.5 });
  const file = paths.settingsFile();
  assert.ok(fs.existsSync(`${file}.bak`), 'a save leaves the one before as .bak');
  // What a power cut can leave: the file there, its content gone.
  fs.writeFileSync(file, '\0'.repeat(200));
  const back = settings.load();
  assert.equal(back.serverHome, '192.168.0.20:7878');
  assert.equal(back.clientId, id);
  settings.set({ volume: 0.4 });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).serverHome, '192.168.0.20:7878');
  // Neither file there: the defaults, as at a first start.
  fs.rmSync(file);
  fs.rmSync(`${file}.bak`);
  assert.equal(settings.load().serverHome, settings.DEFAULTS.serverHome);
});
