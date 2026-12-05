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

// The app's daily `yt-dlp -U` swaps yt-dlp's file: a yt-dlp running or
// starting at that moment failed with "zlib.error ... incorrect header check".

test('a run that replaces the tool waits for the runs under way, and holds up no run while it waits', async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const log = [];
  const run = (name, ms) => toolTemp.withTemp(async () => {
    log.push(`${name} starts`);
    await wait(ms);
    log.push(`${name} ends`);
    return name;
  });
  const a = run('a', 120);
  const update = toolTemp.withTempAlone(async (env) => {
    log.push('update starts');
    assert.ok(fs.existsSync(env.TMP));
    await wait(80);
    log.push('update ends');
    return 'updated';
  });
  await wait(30);
  // Asked for while the update still waits for `a`: not held up by it.
  const b = run('b', 150);
  await wait(10);
  assert.deepEqual(log, ['a starts', 'b starts']);
  assert.equal(await update, 'updated');
  assert.deepEqual(log, ['a starts', 'b starts', 'a ends', 'b ends', 'update starts', 'update ends']);
  assert.deepEqual(await Promise.all([a, b]), ['a', 'b']);
});

test('runs asked for while the tool is replaced start once that is over, also when it failed', async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const log = [];
  const update = toolTemp.withTempAlone(async () => {
    log.push('update starts');
    await wait(100);
    log.push('update ends');
    throw new Error('no connection');
  });
  await wait(20);
  const c = toolTemp.withTemp(async () => {
    log.push('c starts');
    return 3;
  });
  const d = toolTemp.withTempAlone(async () => {
    log.push('second update starts');
    return 4;
  });
  await assert.rejects(update, /no connection/);
  assert.equal(await c, 3);
  assert.equal(await d, 4);
  assert.deepEqual(log.slice(0, 2), ['update starts', 'update ends']);
  assert.deepEqual(log.slice(2).sort(), ['c starts', 'second update starts']);
  // Nothing left waiting or counted: a run right after starts at once.
  assert.equal(await toolTemp.withTemp(async () => 5), 5);
  assert.equal(await toolTemp.withTempAlone(async () => 6), 6);
});
