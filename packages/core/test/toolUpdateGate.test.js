'use strict';

// A server's yt-dlp runs and the other process that updates yt-dlp
// (src/toolUpdateGate.js): the update waits for the runs and the minute after
// them, and runs asked for while it works wait for it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const toolTemp = require('../src/toolTemp');
const gate = require('../src/toolUpdateGate');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flow-update-gate-'));
const FAST = { pollMs: 20, settleMs: 60 };

test('the update waits for the server\'s runs and a while after; a run asked for while it works waits for it', async () => {
  const dir = scratch();
  const served = gate.serve(dir, { lingerMs: 200, beatMs: 40 });
  const seen = [];
  try {
    let endA;
    const a = toolTemp.withTemp(() => new Promise((resolve) => {
      seen.push('A starts');
      endA = resolve;
    }));
    await wait(30);
    assert.ok(fs.existsSync(path.join(dir, gate.BUSY)), 'the server says that it downloads');
    const said = [];
    let endUpdate;
    const updated = gate.update(dir, () => new Promise((resolve) => {
      seen.push('update starts');
      assert.ok(fs.existsSync(path.join(dir, gate.LOCK)), 'the updater says that it updates');
      endUpdate = () => {
        seen.push('update ends');
        resolve('new version');
      };
    }), { ...FAST, say: (t) => said.push(t) });
    await wait(250);
    assert.deepEqual(seen, ['A starts'], 'not while a run is under way');
    assert.equal(said.length, 1, 'it says once that it waits');
    endA();
    await a;
    seen.push('A ends');
    await wait(120);
    assert.deepEqual(seen, ['A starts', 'A ends'], 'nor right after the last run (the next song of a batch follows)');
    await wait(350);
    assert.deepEqual(seen, ['A starts', 'A ends', 'update starts']);
    // A download asked for now waits until yt-dlp is the new one.
    const b = toolTemp.withTemp(async () => {
      seen.push('B starts');
    });
    await wait(700);
    assert.deepEqual(seen, ['A starts', 'A ends', 'update starts'], 'no run while yt-dlp is replaced');
    endUpdate();
    assert.deepEqual(await updated, { done: true, result: 'new version' });
    await b;
    assert.deepEqual(seen, ['A starts', 'A ends', 'update starts', 'update ends', 'B starts']);
    assert.equal(fs.existsSync(path.join(dir, gate.LOCK)), false, 'the updater\'s file is gone');
  } finally {
    served.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a run that begins in the moment the updater decides is seen: the update waits again', async () => {
  const dir = scratch();
  const served = gate.serve(dir, { lingerMs: 100, beatMs: 40 });
  try {
    let started = 0;
    let endRun;
    // The updater has said "updating" and waits its moment (settleMs): a run already past the look starts now.
    const updated = gate.update(dir, async () => {
      started = Date.now();
      return 'ok';
    }, { pollMs: 20, settleMs: 300 });
    await wait(20);
    // As a run that looked a moment before the updater's file was there.
    fs.rmSync(path.join(dir, gate.LOCK), { force: true });
    const run = toolTemp.withTemp(() => new Promise((resolve) => {
      endRun = resolve;
    }));
    fs.writeFileSync(path.join(dir, gate.LOCK), 'x');
    await wait(500);
    assert.equal(started, 0, 'the update did not start under the run');
    const ended = Date.now();
    endRun();
    await run;
    assert.deepEqual(await updated, { done: true, result: 'ok' });
    assert.ok(started - ended >= 100, 'and only after the while that follows a run');
  } finally {
    served.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('what a server or an updater that is gone left behind holds no one up; a server that never stops downloading is left for the next day', async () => {
  const dir = scratch();
  const old = new Date(Date.now() - 60 * 60 * 1000);
  try {
    // A busy file nobody touches any more: the server crashed.
    fs.writeFileSync(path.join(dir, gate.BUSY), '1');
    fs.utimesSync(path.join(dir, gate.BUSY), old, old);
    assert.deepEqual(await gate.update(dir, async () => 'ok', FAST), { done: true, result: 'ok' });
    // A fresh one that stays: given up after the longest wait, nothing replaced.
    fs.writeFileSync(path.join(dir, gate.BUSY), '1');
    let ran = false;
    assert.deepEqual(await gate.update(dir, async () => {
      ran = true;
    }, { ...FAST, maxWaitMs: 150 }), { done: false });
    assert.equal(ran, false);
    assert.equal(fs.existsSync(path.join(dir, gate.LOCK)), false);
    fs.rmSync(path.join(dir, gate.BUSY));
    // An updater's file an hour old: the server's runs do not wait for it.
    const served = gate.serve(dir, { lingerMs: 50, beatMs: 40 });
    try {
      fs.writeFileSync(path.join(dir, gate.LOCK), '1');
      fs.utimesSync(path.join(dir, gate.LOCK), old, old);
      const t = Date.now();
      await toolTemp.withTemp(async () => {});
      assert.ok(Date.now() - t < 400);
    } finally {
      served.close();
    }
    assert.equal(fs.existsSync(path.join(dir, gate.BUSY)), false, 'a server that stops takes its file along');
    // No server folder at all: the update just runs.
    assert.deepEqual(await gate.update(path.join(dir, 'nowhere'), async () => 'ok', FAST), { done: true, result: 'ok' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
