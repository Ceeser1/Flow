'use strict';

// Alexa (src/alexa.js, src/alexaVerify.js, 5.5.0): Amazon's signature check
// with a test chain made for it (test/fixtures/alexa: a root of our own and a
// leaf for echo-api.amazon.com; test only), the playlist names, and over HTTP
// pairing and commands reaching a simulated app.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createVerifier, certUrlOk } = require('../src/alexaVerify');
const {
  findPlaylist, findSong, songAsked, normalize,
} = require('../src/alexa');
const { startServer } = require('../src/server');
const { connect } = require('../testing/liveClient');

process.env.FLOW_SERVER_FFMPEG = 'off';

const FIX = path.join(__dirname, 'fixtures', 'alexa');
const read = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const CERT_URL = 'https://s3.amazonaws.com/echo.api/echo-api-cert-12.pem';
const SKILL = 'amzn1.ask.skill.11111111-2222-3333-4444-555555555555';
const USER = 'amzn1.ask.account.TESTUSER';

const sign = (raw) => crypto.sign('sha256', raw, read('leaf.key')).toString('base64');

function alexaBody(request, { skill = SKILL, user = USER, person = '', attributes = null, locale = 'de-DE' } = {}) {
  return {
    version: '1.0',
    session: {
      new: !attributes, sessionId: 'amzn1.echo-api.session.x', application: { applicationId: skill }, user: { userId: user }, ...(attributes ? { attributes } : {}),
    },
    context: { System: { application: { applicationId: skill }, user: { userId: user }, ...(person ? { person: { personId: person } } : {}) } },
    request: {
      requestId: 'amzn1.echo-api.request.x', timestamp: new Date().toISOString(), locale, ...request,
    },
  };
}

const intent = (name, slots = {}) => ({
  type: 'IntentRequest',
  intent: { name, slots: Object.fromEntries(Object.entries(slots).map(([k, value]) => [k, { name: k, value }])) },
});

// ---- the signature ----

test('only Amazon\'s certificate addresses are taken', () => {
  assert.ok(certUrlOk('https://s3.amazonaws.com/echo.api/echo-api-cert.pem'));
  assert.ok(certUrlOk('https://s3.amazonaws.com:443/echo.api/echo-api-cert.pem'));
  assert.ok(certUrlOk('https://S3.AMAZONAWS.COM/echo.api/../echo.api/echo-api-cert.pem'));
  assert.ok(!certUrlOk('http://s3.amazonaws.com/echo.api/echo-api-cert.pem'));
  assert.ok(!certUrlOk('https://notamazon.com/echo.api/echo-api-cert.pem'));
  assert.ok(!certUrlOk('https://s3.amazonaws.com/EcHo.aPi/echo-api-cert.pem'));
  assert.ok(!certUrlOk('https://s3.amazonaws.com/invalid.path/echo-api-cert.pem'));
  assert.ok(!certUrlOk('https://s3.amazonaws.com:563/echo.api/echo-api-cert.pem'));
  assert.ok(!certUrlOk('https://s3.amazonaws.com/echo.api/../invalid.path/echo-api-cert.pem'));
});

test('a request signed with Amazon\'s certificate passes; anything else does not', async () => {
  let fetched = 0;
  const fetch = async (url) => {
    fetched += 1;
    assert.equal(url, CERT_URL);
    return read('leaf.pem') + read('root.pem');
  };
  const verify = createVerifier({ fetch, roots: [read('root.pem')] });
  const body = alexaBody({ type: 'LaunchRequest' });
  const raw = Buffer.from(JSON.stringify(body));
  const headers = { signaturecertchainurl: CERT_URL, 'signature-256': sign(raw) };
  await verify(headers, raw, body);
  await verify(headers, raw, body);
  assert.equal(fetched, 1, 'the chain is kept');

  // The body changed after signing.
  const other = Buffer.from(JSON.stringify({ ...body, extra: 1 }));
  await assert.rejects(verify(headers, other, body), /signature does not match/);
  await assert.rejects(verify({ ...headers, 'signature-256': '' }, raw, body), /not signed/);
  await assert.rejects(verify({ ...headers, signaturecertchainurl: 'https://evil.example/echo.api/x.pem' }, raw, body), /Amazon's certificates/);
  // Too old (a replay).
  const old = alexaBody({ type: 'LaunchRequest', timestamp: new Date(Date.now() - 200000).toISOString() });
  const oldRaw = Buffer.from(JSON.stringify(old));
  await assert.rejects(verify({ ...headers, 'signature-256': sign(oldRaw) }, oldRaw, old), /too old/);

  // A root this machine does not trust (Node's own list has not ours).
  const untrusted = createVerifier({ fetch });
  await assert.rejects(untrusted(headers, raw, body), /trusted root/);
  // A chain going on past the trusted root (Amazon's does: its root cross-signed by an older one).
  const past = createVerifier({ fetch: async () => read('leaf.pem') + read('root.pem') + read('other.pem'), roots: [read('root.pem')] });
  await past(headers, raw, body);
  // Signed by the root of no chain given: the leaf alone, anchored by the root it names.
  const alone = createVerifier({ fetch: async () => read('leaf.pem'), roots: [read('root.pem')] });
  await alone(headers, raw, body);
  // A certificate for another name.
  const wrongName = createVerifier({ fetch: async () => read('other.pem') + read('root.pem'), roots: [read('root.pem')] });
  await assert.rejects(wrongName(headers, raw, body), /not for echo-api.amazon.com/);
  // Out of date.
  const later = createVerifier({ fetch, roots: [read('root.pem')], now: () => Date.parse('2200-01-01') });
  const lateBody = alexaBody({ type: 'LaunchRequest', timestamp: '2200-01-01T00:00:00Z' });
  const lateRaw = Buffer.from(JSON.stringify(lateBody));
  await assert.rejects(later({ ...headers, 'signature-256': sign(lateRaw) }, lateRaw, lateBody), /out of date/);
});

// ---- playlist names ----

test('a playlist is found by what was said, roughly', () => {
  const lists = [
    { id: 'fav', name: 'Favourites', own: true, favourites: true },
    { id: 'p1', name: 'Abendmix', own: true },
    { id: 'p2', name: 'Rock & Roll Classics', own: true },
    { id: 'p3', name: 'Workout 2024', own: true },
    { id: 'p4', name: 'Abendmix', own: false },
    { id: 'p5', name: 'Café del Mar', own: false },
  ];
  assert.equal(normalize('Die Playlist Abendmix'), 'abendmix');
  assert.equal(findPlaylist('abendmix', lists).id, 'p1', 'its own before one shared');
  assert.equal(findPlaylist('abend mix', lists).id, 'p1');
  assert.equal(findPlaylist('meine playlist abendmixx', lists).id, 'p1');
  assert.equal(findPlaylist('rock and roll classics', lists).id, 'p2');
  assert.equal(findPlaylist('workout', lists).id, 'p3');
  assert.equal(findPlaylist('cafe del mar', lists).id, 'p5');
  assert.equal(findPlaylist('alle songs', lists).id, 'all');
  assert.equal(findPlaylist('everything', lists).id, 'all');
  assert.equal(findPlaylist('favourites', lists).id, 'fav');
  assert.equal(findPlaylist('meine favoriten', lists).id, 'favourites');
  assert.equal(findPlaylist('jazz', lists), null);
  assert.equal(findPlaylist('', lists), null);
});

test('a song is found by its title, with or without its artist', () => {
  const songs = [
    { id: 'n1', title: 'In the End', artist: 'Some Cover Band', mix: '' },
    { id: 'n2', title: 'In the End', artist: 'Linkin Park', mix: 'Remastered' },
    { id: 'n3', title: 'Numb', artist: 'Linkin Park', mix: '' },
    { id: 'n4', title: 'Lied von der Erde', artist: 'Gustav Mahler', mix: '' },
    { id: 'n5', title: 'Teardrop', artist: 'Massive Attack', mix: '' },
    { id: 'n6', title: 'Don\'t Stop Me Now', artist: 'Queen', mix: '' },
  ];
  assert.equal(findSong('in the end', songs).id, 'n1', 'the same title: the first (newest) one');
  assert.equal(findSong('in the end von linkin park', songs).id, 'n2', 'the artist named decides');
  assert.equal(findSong('in the end by linkin park', songs).id, 'n2');
  assert.equal(findSong('linkin park in the end', songs).id, 'n2');
  assert.equal(findSong('in the end remastered', songs).id, 'n2', 'with its mix');
  assert.equal(findSong('lied von der erde', songs).id, 'n4', 'a title with "von" in it');
  assert.equal(findSong('tear drop', songs).id, 'n5');
  assert.equal(findSong('dont stop me now', songs).id, 'n6');
  assert.equal(findSong('numm', songs).id, 'n3', 'roughly');
  assert.equal(findSong('bohemian rhapsody', songs), null);
  assert.equal(findSong('', songs), null);

  assert.equal(songAsked('Lied Numb'), 'Numb');
  assert.equal(songAsked('das lied Numb'), 'Numb');
  assert.equal(songAsked('den Song In the End'), 'In the End');
  assert.equal(songAsked('Titel Teardrop'), 'Teardrop');
  assert.equal(songAsked('the song Numb'), 'Numb');
  assert.equal(songAsked('Abendmix'), null);
  assert.equal(songAsked('Songs der Woche'), null);
});

// ---- over HTTP ----

async function withServer(fn, { verify } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-alexa-test-'));
  const server = await startServer({
    home: path.join(root, 'home'),
    music: path.join(root, 'music'),
    port: 0,
    host: '127.0.0.1',
    detectTailscale: async () => null,
    discoveryPort: null,
    alexaVerify: verify || (async () => {}),
  });
  try {
    await fn({ server, base: `http://127.0.0.1:${server.port}` });
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function ask(base, body, headers = {}) {
  const r = await fetch(`${base}/api/alexa`, { method: 'POST', body: JSON.stringify(body), headers });
  const json = await r.json();
  return { status: r.status, json, text: json.response && json.response.outputSpeech ? json.response.outputSpeech.text : '' };
}

const api = async (base, route, body) => (await fetch(`${base}${route}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })).json();

test('over HTTP: pairing once, then the commands reach the app that plays', async () => {
  await withServer(async ({ server, base }) => {
    const hello = await api(base, '/api/hello');
    assert.ok(hello.features.includes('alexa'));
    const song = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(997, 7)]);
    await fetch(`${base}/api/songs/s1?meta=${encodeURIComponent(JSON.stringify({ title: 'Teardrop', artist: 'Massive Attack', format: 'mp3' }))}`, { method: 'PUT', body: song });
    await fetch(`${base}/api/commands`, {
      method: 'POST',
      body: JSON.stringify({
        commands: [{ cid: 'c1', at: Date.now(), type: 'createPlaylist', playlistId: 'p1', name: 'Abendmix' },
          { cid: 'c2', at: Date.now(), type: 'addSongToPlaylists', songId: 's1', playlistIds: ['p1'] }],
      }),
    });

    // Not paired yet.
    let r = await ask(base, alexaBody(intent('AMAZON.PauseIntent')));
    assert.equal(r.status, 200);
    assert.match(r.text, /noch nicht mit Flow verbunden/);
    r = await ask(base, alexaBody(intent('AMAZON.PauseIntent'), { locale: 'en-US' }));
    assert.match(r.text, /not connected to Flow yet/);

    // A code from the app, said to Alexa.
    const { code, expiresIn } = await api(base, '/api/alexa/pair', {});
    assert.match(code, /^\d{4}$/);
    assert.equal(expiresIn, 600);
    let status = await api(base, '/api/alexa');
    assert.equal(status.code.code, code);
    assert.equal(status.reachable, false, 'level 1: Amazon cannot reach it');
    const wrongCode = code === '1234' ? '4321' : '1234';
    r = await ask(base, alexaBody(intent('PairIntent', { code: wrongCode })));
    assert.match(r.text, /stimmt nicht/);
    r = await ask(base, alexaBody(intent('PairIntent', { code })));
    assert.match(r.text, /Verbunden.*Standard \/ Gemeinsam/);
    status = await api(base, '/api/alexa');
    assert.equal(status.links.length, 1);
    assert.equal(status.code, null, 'a code is used once');
    assert.equal(server.config.get().alexa.skillId, SKILL, 'the skill is learned at the first pairing');
    // Another skill is turned away from then on.
    r = await ask(base, alexaBody(intent('AMAZON.PauseIntent'), { skill: 'amzn1.ask.skill.other' }));
    assert.equal(r.status, 400);

    // No app connected.
    r = await ask(base, alexaBody(intent('AMAZON.PauseIntent')));
    assert.match(r.text, /kein Flow von Standard \/ Gemeinsam/);

    // Two apps; the one playing gets the commands.
    const pc = await connect(base, 'pc-aaaaaaaa', { device: 'Ceeser-PC' });
    const phone = await connect(base, 'phone-bbbbbbbb', { device: 'Phone' });
    await pc.next('hello');
    await phone.next('hello');
    await fetch(`${base}/api/sessions`, {
      method: 'POST',
      body: JSON.stringify({
        client: 'pc-aaaaaaaa', type: 'state', state: { songId: 's1', title: 'Teardrop', artist: 'Massive Attack', playing: true, position: 3, volume: 0.5 },
      }),
    });

    r = await ask(base, alexaBody(intent('AMAZON.PauseIntent')));
    assert.equal(r.text, 'Pausiert.');
    assert.equal(r.json.response.shouldEndSession, true);
    let c = await pc.next('control');
    assert.equal(c.action, 'pause');
    assert.equal(c.from.alexa, true);
    assert.equal(c.from.device, 'Alexa');

    r = await ask(base, alexaBody(intent('VolumeUpIntent')));
    assert.equal(r.text, 'Lauter.');
    c = await pc.next('control');
    assert.deepEqual([c.action, c.args], ['volumeBy', { delta: 0.1 }]);
    r = await ask(base, alexaBody(intent('VolumeSetIntent', { percent: '40' })));
    assert.equal(r.text, 'Lautstärke 40 Prozent.');
    assert.deepEqual((await pc.next('control')).args, { value: 0.4 });
    r = await ask(base, alexaBody(intent('VolumeSetIntent', { percent: '400' })));
    assert.match(r.text, /von 0 bis 100/);

    r = await ask(base, alexaBody(intent('WhatsPlayingIntent')));
    assert.equal(r.text, 'Teardrop von Massive Attack. Auf Ceeser-PC.');

    r = await ask(base, alexaBody(intent('PlayPlaylistIntent', { playlist: 'abend mix' })));
    assert.equal(r.text, 'Spiele Abendmix. Auf Ceeser-PC.');
    c = await pc.next('control');
    assert.equal(c.action, 'playPlaylist');
    assert.equal(c.args.contextId, 'p1');
    assert.deepEqual(c.args.ids, ['s1']);
    r = await ask(base, alexaBody(intent('PlayPlaylistIntent', { playlist: 'jazz' })));
    assert.equal(r.text, 'Ich habe keine Playlist jazz gefunden.');

    // A song by its title: it plays, and All Songs on from there.
    r = await ask(base, alexaBody(intent('PlaySongIntent', { song: 'teardrop von massive attack' })));
    assert.equal(r.text, 'Spiele Teardrop von Massive Attack. Auf Ceeser-PC.');
    c = await pc.next('control');
    assert.equal(c.action, 'playSong');
    assert.deepEqual([c.args.songId, c.args.ids, c.args.contextId], ['s1', ['s1'], 'all']);
    r = await ask(base, alexaBody(intent('PlaySongIntent', { song: 'bohemian rhapsody' }), { locale: 'en-US' }));
    assert.equal(r.text, 'I found no song called bohemian rhapsody.');
    r = await ask(base, alexaBody(intent('PlaySongIntent')));
    assert.match(r.text, /Welcher Song/);
    assert.equal(r.json.response.shouldEndSession, false);
    // Alexa handing "spiel Lied Teardrop" to the playlists: still the song.
    r = await ask(base, alexaBody(intent('PlayPlaylistIntent', { playlist: 'Lied Teardrop' })));
    assert.equal(r.text, 'Spiele Teardrop von Massive Attack. Auf Ceeser-PC.');
    assert.equal((await pc.next('control')).action, 'playSong');

    r = await ask(base, alexaBody(intent('PlayAllIntent'), { locale: 'en-GB' }));
    assert.equal(r.text, 'Playing All Songs. On Ceeser-PC.');
    assert.equal((await pc.next('control')).args.contextId, 'all');

    // "Alexa, öffne Flow": a dialog that stays open.
    r = await ask(base, alexaBody({ type: 'LaunchRequest' }));
    assert.equal(r.json.response.shouldEndSession, false);
    assert.deepEqual(r.json.sessionAttributes, { dialog: true });
    r = await ask(base, alexaBody(intent('AMAZON.NextIntent'), { attributes: { dialog: true } }));
    assert.equal(r.text, 'Nächster Song.');
    assert.equal(r.json.response.shouldEndSession, false);
    assert.equal((await pc.next('control')).action, 'next');
    r = await ask(base, alexaBody(intent('AMAZON.StopIntent'), { attributes: { dialog: true } }));
    assert.equal(r.text, 'Tschüss.');
    // Stop said straight away pauses.
    r = await ask(base, alexaBody(intent('AMAZON.StopIntent')));
    assert.equal(r.text, 'Pausiert.');
    assert.equal((await pc.next('control')).action, 'pause');

    // The PC gone: the phone (the only one left) gets them.
    pc.close();
    await new Promise((res) => setTimeout(res, 100));
    r = await ask(base, alexaBody(intent('AMAZON.ResumeIntent')));
    assert.equal(r.text, 'Weiter geht\'s.');
    assert.equal((await phone.next('control')).action, 'play');

    // Disconnected in the app: Alexa asks to pair again, and the skill is forgotten.
    status = await api(base, '/api/alexa/unlink', { all: true });
    assert.equal(status.links.length, 0);
    assert.equal(server.config.get().alexa.skillId, '');
    r = await ask(base, alexaBody(intent('AMAZON.PauseIntent')));
    assert.match(r.text, /noch nicht mit Flow verbunden/);
    phone.close();
  });
});

test('over HTTP: too many wrong codes, and a voice paired on its own', async () => {
  await withServer(async ({ base }) => {
    const { code } = await api(base, '/api/alexa/pair', {});
    const wrongCode = (c) => String((Number(code) + c) % 9000 + 1000);
    for (let i = 1; i <= 5; i += 1) await ask(base, alexaBody(intent('PairIntent', { code: wrongCode(i) })));
    let r = await ask(base, alexaBody(intent('PairIntent', { code })));
    assert.match(r.text, /Zu viele falsche Codes/);
    // Another Alexa user, a voice it knows.
    r = await ask(base, alexaBody(intent('PairIntent', { code }), { user: 'amzn1.ask.account.OTHER', person: 'amzn1.ask.person.ANNA' }));
    assert.match(r.text, /Deine Stimme/);
    const status = await api(base, '/api/alexa');
    assert.deepEqual(status.links.map((l) => l.voice), [true]);
    // That Alexa without the voice (someone else speaking) is not paired.
    r = await ask(base, alexaBody(intent('AMAZON.PauseIntent'), { user: 'amzn1.ask.account.OTHER' }));
    assert.match(r.text, /noch nicht/);
  });
});

test('over HTTP: an unsigned request is turned away with the real check', async () => {
  await withServer(async ({ base }) => {
    const r = await ask(base, alexaBody(intent('AMAZON.PauseIntent')), { SignatureCertChainUrl: CERT_URL });
    assert.equal(r.status, 400);
    assert.match(r.json.error, /not signed/);
    const bad = await fetch(`${base}/api/alexa`, { method: 'POST', body: 'nope' });
    assert.equal(bad.status, 400);
  }, { verify: createVerifier({ fetch: async () => { throw new Error('not fetched in this test'); } }) });
});
