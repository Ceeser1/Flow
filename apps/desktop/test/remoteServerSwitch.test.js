'use strict';

// Another server's address put into Settings while changes are on their way
// (src/remote.js): the run under way went on with the new server and sent it
// what was made for the one left. Two real Flow Servers, the first behind a
// proxy that holds every POST /api/commands for a moment.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-remote-switch-'));
process.env.FLOW_HOME = path.join(scratch, 'home');
process.env.FLOW_MUSIC = path.join(scratch, 'music');
process.env.FLOW_SERVER_FFMPEG = 'off';

const { startServer } = require('../../linux-server/src/server');
const settings = require('../src/settings');
const library = require('../src/library');
const remote = require('../src/remote');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(fn, what, ms = 10000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await wait(25);
  }
}

test('a run of changes ends where the server changes under it: the new one gets none of them', async () => {
  const start = (name) => startServer({
    home: path.join(scratch, name, 'home'), music: path.join(scratch, name, 'music'), port: 0, host: '127.0.0.1', detectTailscale: async () => null, discoveryPort: null,
  });
  const one = await start('one');
  const two = await start('two');
  let posts = 0;
  let breaks = false;
  const proxy = http.createServer((req, res) => {
    const forward = () => {
      const up = http.request({
        host: '127.0.0.1', port: one.port, method: req.method, path: req.url, headers: req.headers,
      }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      });
      up.on('error', () => res.destroy());
      req.pipe(up);
    };
    if (req.method === 'POST' && req.url.startsWith('/api/commands')) {
      posts += 1;
      // The connection breaks instead (the last part of the test).
      if (breaks) setTimeout(() => res.destroy(), 500);
      else setTimeout(forward, 700);
    } else forward();
  });
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const names = async (server) => (await (await fetch(`http://127.0.0.1:${server.port}/api/library`)).json()).library.playlists
    .filter((p) => !p.favourites).map((p) => p.name);
  const change = (patch) => {
    settings.set(patch);
    remote.reconfigure(patch);
  };
  try {
    library.load();
    settings.set({ serverOn: true, serverHome: `127.0.0.1:${proxy.address().port}` });
    remote.init({ confirmUpload: async () => true, onNotice: () => {}, onLive: () => {} });
    await until(() => remote.status().state === 'online', 'online');

    // More than one send holds (200): the second would go once the first is answered.
    for (let i = 0; i < 230; i += 1) remote.command('createPlaylist', { playlistId: `list${i}`, name: `List ${i}` });
    await until(() => posts === 1, 'the first send');
    // The first 200 are held by the proxy: the other server's address now.
    change({ serverHome: `127.0.0.1:${two.port}` });
    await until(() => remote.status().state === 'online' && remote.status().queued === 0, 'online with the second server');
    await wait(1500);
    assert.deepEqual(await names(two), [], 'nothing made for the first server reaches the second');
    assert.equal((await names(one)).length, 200, 'what was on its way arrived');

    // Back with the first: what was left waiting for it goes there.
    change({ serverHome: `127.0.0.1:${proxy.address().port}` });
    await until(async () => (await names(one)).length === 230, 'the rest on the first server', 15000);
    assert.deepEqual(await names(two), []);

    // A send to the first server that fails only after the second is in use:
    // that failure is not the second one's (it went offline for it before).
    await until(() => remote.status().state === 'online' && remote.status().queued === 0, 'nothing waiting on the first');
    breaks = true;
    const before = posts;
    remote.command('createPlaylist', { playlistId: 'late1', name: 'Late' });
    await until(() => posts > before, 'the send that will break');
    change({ serverHome: `127.0.0.1:${two.port}` });
    await until(() => remote.status().state === 'online', 'online with the second server again');
    const states = new Set();
    for (let i = 0; i < 60; i += 1) {
      states.add(remote.status().state);
      await wait(25);
    }
    assert.deepEqual([...states], ['online'], 'the second server stays connected when a request to the first fails');
    assert.deepEqual(await names(two), []);
  } finally {
    remote.stop();
    proxy.close();
    await one.close();
    await two.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
