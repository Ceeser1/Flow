# Flow Server for Windows: developer notes

How to install and use it: [docs/english/server-windows.md](../../docs/english/server-windows.md).

The Flow Server's installer for Windows (released as
`Flow-Windows-Server-Setup.<version>.exe`) puts the server (the one in
`apps/linux-server`), the Node.js it runs on and ffmpeg into
`Program Files\Flow Server`, asks what `install.sh` asks on Linux (level 3,
Caddy set up by the installer, is Linux only), and starts it with Windows.

## What the installer sets up

After the questions it registers the **Flow Server** task and opens Windows
Firewall for it:

- The task starts the server with Windows, before anyone signs in, as your
  account but without your password stored and without a window ("Run
  whether user is logged on or not", "Do not store password"). The server
  therefore reaches local disks but no network drives that need a sign-in.
  A server that fails is started again after 5 seconds.
- The firewall rule lets in the server's port, for the server's `node.exe`
  only: from the home network, plus Tailscale's addresses at level 2 and a
  proxy on the internet at level 4. UDP 7878 is let in from the home network
  when the apps may find the server.

At the end the window shows the addresses to enter in Flow (Settings, Flow
Server).

Run over an installed server, the installer first offers three choices:
**Only update** (everything stays as it is set up; the server is updated and
restarted), **Reinstall (change config)** (the questions again; Enter keeps
each answer as it is) and **Uninstall**. `/S` only updates. The library (`%LOCALAPPDATA%\Flow\server`) and the
music are never touched by the installer, and stay when it is uninstalled.

The Start menu has Flow Server Settings (the questions again), Start, Stop
and Restart, the Log, the Command Line (a window where `flow-server` works),
the Tray Icon and Uninstall; see the user guide.

## The tray icon

The server runs before anyone signs in and without a window, so it shows
nothing by itself. `Flow Server Tray.exe` does: it starts when you sign in
(the installer adds it for the account it was installed from) and shows
Flow's icon in the notification area while the server answers on its port,
a grey one while it doesn't. Left click opens the Command Line; right click
has whether it runs, Command Line, Settings, Start, Stop, Restart, Log,
"Show this icon when Windows starts" and "Close this icon".

`"Flow Server Tray.exe" --status` gives exit code 0 while the server answers
(else 1), and `--quit` closes the icon of this sign-in.

The settings can also be given on the command line, as `install.sh` takes
them (`--level`, `--music`, `--port`, `--url`, `--proxy`, `--proxy-at`,
`--yes`, `--downloads`, `--no-discovery`...):

```bat
"C:\Program Files\Flow Server\node.exe" "C:\Program Files\Flow Server\app\windows\setup.js" --help
```

`Flow-Windows-Server-Setup.<version>.exe /S` installs without questions: what was set
up before, else level 1 (2 when Tailscale is up on the PC) with the defaults.

## Files

| | |
|---|---|
| `src/setup.js` | the questions, the task, the firewall; start, stop, restart, log, uninstall |
| `src/run.js` | what the task runs: the server in a child process, its output in the log, restarted when it fails; stops it as on Ctrl+C when setup.js asks (`flow-server.stop`); updates a yt-dlp in the tools folder daily |
| `src/windows.js` | shared and testable: where things are, the task's XML, the firewall's rules, the options |
| `tray/tray.cs` | the tray icon (C# 5, for the C# compiler that comes with Windows) |
| `tray/compile.js` | compiles it into `Flow Server Tray.exe` (build.js uses it) |
| `installer.nsi` | the NSIS installer |
| `build.js` | stages the files in `dist\stage` and runs makensis |

## Building

```sh
npm run dist -w apps/windows-server
```

Builds `dist\Flow Server Setup <version>.exe` (about 75 MB; released as
`Flow-Windows-Server-Setup.<version>.exe`) on Windows. It
carries the Node.js the build runs on (`FLOW_NODE_EXE` picks another
`node.exe`), `apps/linux-server`'s and `packages/core`'s `src`, and
`ffmpeg.exe` and `ffprobe.exe` from `apps/desktop/tools` (not in the repo; see
the main README), with the licenses (`licenses\`). makensis is electron-builder's NSIS, fetched once by
`app-builder-lib` (`MAKENSIS` points at another).

`npm test -w apps/windows-server` runs setup.js from start to end on a free
port with Windows' own commands stood in for (`FLOW_SERVER_SETUP_FAKE`), so
it needs no administrator and leaves no task or firewall rule behind.
