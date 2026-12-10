'use strict';

// What systemd's flow-ytdlp-update timer runs once a day (install.sh), as
// root, since yt-dlp is in /usr/local/bin: `yt-dlp -U`, once the server's
// downloads are done, and with the server's new yt-dlp runs held back for the
// seconds it takes (@flow/core/toolUpdateGate.js: a yt-dlp that runs while
// its file is swapped fails, and the download with it). With the server
// downloading for six hours on end it leaves it for the next day.
//
//   node ytdlpUpdate.js --home <the server's folder> --exe /usr/local/bin/yt-dlp
//
// It touches nothing of the server but the one file that says "updating".

const { spawn } = require('child_process');
const gate = require('@flow/core/toolUpdateGate');

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] || '' : '';
};
const home = arg('--home');
const exe = arg('--exe');
if (!home || !exe) {
  console.error('Usage: node ytdlpUpdate.js --home <the server\'s folder> --exe <yt-dlp>');
  process.exit(2);
}

gate.update(home, () => new Promise((resolve) => {
  const child = spawn(exe, ['-U'], { stdio: 'inherit' });
  child.on('error', (err) => {
    console.error(err.message);
    resolve(1);
  });
  child.on('exit', (code) => resolve(code === null ? 1 : code));
}), { say: (text) => console.log(`yt-dlp update: ${text}`) }).then((r) => {
  if (!r.done) console.log('yt-dlp update: the server downloaded all the time; tried again tomorrow');
  process.exit(r.done ? r.result : 0);
}, (err) => {
  console.error(err.message);
  process.exit(1);
});
