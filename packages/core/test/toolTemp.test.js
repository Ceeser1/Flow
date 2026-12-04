'use strict';

// yt-dlp's own temp folder per run (toolTemp.js): the environment points the
// temp variables there, the folder goes when the run is over, however it
// ended, and the sweep takes only what is older than an hour.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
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

/** A run folder as a Flow with process id `pid` made it, `hours` old. */
function runFolder(pid, hours) {
  const dir = path.join(toolTemp.baseDir(), `${pid}-${Math.random().toString(16).slice(2, 10)}`);
  fs.mkdirSync(path.join(dir, '_MEI1'), { recursive: true });
  fs.writeFileSync(path.join(dir, '_MEI1', 'python3.dll'), 'x');
  const then = new Date(Date.now() - hours * 60 * 60 * 1000);
  fs.utimesSync(dir, then, then);
  return dir;
}

test('the sweep removes old run folders of a Flow that is gone, never newer ones or those of a Flow still running', async () => {
  // The id of a process that has ended.
  const gone = spawnSync(process.execPath, ['-e', '0']).pid;
  const left = runFolder(gone, 2);
  const fresh = runFolder(gone, 0.5);
  const ours = runFolder(process.pid, 2);
  await toolTemp.sweep();
  assert.equal(fs.existsSync(left), false);
  assert.equal(fs.existsSync(fresh), true);
  assert.equal(fs.existsSync(ours), true);
  for (const dir of [fresh, ours]) fs.rmSync(dir, { recursive: true, force: true });
});
