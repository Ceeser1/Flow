'use strict';

// yt-dlp's own temp folder per run (toolTemp.js): the environment points the
// temp variables there, the folder goes when the run is over, however it
// ended, and the sweep takes only what is older than an hour.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const toolTemp = require('../src/toolTemp');

test('a run\'s environment: TMP, TEMP and TMPDIR are its folder, whatever case the old ones had, the rest kept', () => {
  const env = toolTemp.envFor('X:\\run', { Path: 'p', Temp: 'old', tmp: 'old', HOME: 'h' });
  assert.deepEqual(env, { Path: 'p', HOME: 'h', TMP: 'X:\\run', TEMP: 'X:\\run', TMPDIR: 'X:\\run' });
});

test('withTemp gives a folder of its own and removes it after, also when the run throws', async () => {
  let seen = null;
  const out = await toolTemp.withTemp(async (env) => {
    seen = env.TMP;
    assert.ok(fs.existsSync(seen));
    assert.equal(path.dirname(seen), toolTemp.baseDir());
    fs.mkdirSync(path.join(seen, '_MEI12345'));
    fs.writeFileSync(path.join(seen, '_MEI12345', 'python3.dll'), 'x');
    return 7;
  });
  assert.equal(out, 7);
  assert.equal(fs.existsSync(seen), false);
  await assert.rejects(toolTemp.withTemp(async (env) => {
    seen = env.TMP;
    throw new Error('killed');
  }), /killed/);
  assert.equal(fs.existsSync(seen), false);
});

test('two runs at once each have their own folder', async () => {
  const a = toolTemp.open();
  const b = toolTemp.open();
  assert.notEqual(a.dir, b.dir);
  await a.close();
  assert.equal(fs.existsSync(a.dir), false);
  assert.equal(fs.existsSync(b.dir), true);
  await b.close();
});

test('the sweep removes run folders older than an hour and leaves newer ones', async () => {
  const old = toolTemp.open();
  const fresh = toolTemp.open();
  const hoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  fs.utimesSync(old.dir, hoursAgo, hoursAgo);
  await toolTemp.sweep();
  assert.equal(fs.existsSync(old.dir), false);
  assert.equal(fs.existsSync(fresh.dir), true);
  await fresh.close();
});
