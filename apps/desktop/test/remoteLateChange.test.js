'use strict';

// A change made while another is on its way to the server (src/remote.js): it
// came into the queue behind the send under way and was only sent with the
// next change, a reconnect or the next start. A real Flow Server behind a
// proxy that holds every POST /api/commands for a moment, as a slow
// connection does.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-remote-late-'));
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

test('a change made while another is being sent goes right after it', async () => {
  const server = await startServer({
    home: path.join(scratch, 'server', 'home'), music: path.join(scratch, 'server', 'music'), port: 0, host: '127.0.0.1', detectTailscale: async () => null, discoveryPort: null,
  });
  let posts = 0;
  const proxy = http.createServer((req, res) => {
    const forward = () => {
      const up = http.request({
        host: '127.0.0.1', port: server.port, method: req.method, path: req.url, headers: req.headers,
      }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      });
      up.on('error', () => res.destroy());
      req.pipe(up);
    };
    if (req.method === 'POST' && req.url.startsWith('/api/commands')) {
      posts += 1;
      setTimeout(forward, 300);
    } else forward();
  });
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  try {
    library.load();
    settings.set({ serverOn: true, serverHome: `127.0.0.1:${proxy.address().port}` });
    remote.init({ confirmUpload: async () => true, onNotice: () => {}, onLive: () => {} });
    await until(() => remote.status().state === 'online', 'online');
    const names = async () => (await (await fetch(`http://127.0.0.1:${server.port}/api/library`)).json()).library.playlists
      .filter((p) => !p.favourites).map((p) => p.name).sort();

    remote.command('createPlaylist', { playlistId: 'first1', name: 'First' });
    await until(() => posts === 1, 'the first send');
    // The first is held by the proxy now: this one comes into the queue behind it.
    remote.command('createPlaylist', { playlistId: 'second2', name: 'Second' });
    await until(async () => (await names()).length === 2, 'the second change on the server', 5000);
    assert.deepEqual(await names(), ['First', 'Second']);
    await until(() => remote.status().queued === 0, 'nothing left waiting');
    // Sent once each: nothing asks again and again.
    await wait(500);
    assert.equal(posts, 2);
  } finally {
    remote.stop();
    proxy.close();
    await server.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
