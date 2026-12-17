# Run your Flow Server

Everything you may need after the server is installed. Most of it is done
from the Flow apps; some of it needs the server's [commands](#useful-commands).

## Profiles

Several people can share one server. The songs are everyone's, but each
**profile** has its own playlists, favourites and listening statistics.

- Profiles are created, renamed and deleted in the apps, under **Settings →
  Flow Server**. Each profile can have a PIN.
- Without a profile, you use **Default / Shared**.
- A new profile starts with a copy of the Default / Shared playlists.
- A profile can **share** a playlist. The others can then see it and
  **follow** it, and the owner can let them add songs too.
- Renaming or deleting a song changes it for everyone.

## Admins

An admin profile gets **Administration** at the end of the apps' Settings.
There an admin sees every profile, every playlist with its owner, failed
sign-ins, recent uploads and the trash, and sets the server's rules (who may
create profiles, who may delete songs for everyone). An admin can also reset a
forgotten PIN, sign a profile out everywhere, disable it, or delete it.

- The first profile on a new server becomes an admin by itself.
- Only a profile with a PIN can be an admin.
- The **master admin** (one per server) can also change the server password
  and make other profiles admins in the apps. The master admin is made on the
  server: by the installer, or with the `admin master` command.

## Password

Without a password, anyone who can reach the server can use it. That is often
fine on a home network. At levels 3 and 4 (internet), a strong password is
required.

- Set or change it with the `set-password` command, or as master admin in
  **Settings → Administration**.
- A new password signs every device out. Each one enters the new password
  once.
- Wrong passwords make the next try wait longer each time, so guessing it
  takes years.

## Your songs

- **Add songs** from any Flow app. Songs on a PC are uploaded to the server.
- **Copy songs into the music folder by hand** (over the network, from a USB
  stick): the server looks through the folder every five minutes, and at once
  when you press **Synchronize now** in an app. Sub-folders work too.
- **Covers and lyrics** are looked up by the server automatically, for every
  song.
- **Deleted songs** go to `.flow-trash` in the music folder and are removed
  after 30 days. Admins can bring them back from **Administration → Trash**.

### Moving the music folder

Run the installer again (**2 Reinstall**, or **Flow Server Settings** on
Windows) and enter the new folder. It asks whether to move everything from the
old folder into the new one. The songs keep their playlists, covers and
statistics.

## Downloads by the server

If the server is set up for downloads, Flow's **Add Songs** page shows
**Download (Server)**. The server downloads the songs in the background,
even when the app is closed, and keeps them aside until you trim, name and
save them in any app of your profile.

- You can queue several downloads; the server works through everyone's
  downloads in turn.
- A list nobody touches for 30 days is thrown away.
- Turn downloads on or off later by running the installer again.

## Backups

The server backs up its library once a week and keeps the last 6 backups. A
backup holds the songs' names, the playlists, favourites, statistics and
profiles, but **not the song files** themselves. Back up your music folder
separately.

- **Back up now:** any admin, in **Settings → Administration → Backups**, or
  the `backup` command.
- **Restore:** the master admin in the same place, or the `restore` command.
  What is there now is backed up first.

## Share the server with a QR code

In an app that is connected, open **Settings → Flow Server → Share**. An
Android phone scans the code with **Scan** and is connected right away, without
typing the address or password. The password itself is never in the code:
on a server with a password, the code works once, within 10 minutes. On a
server without a screen, the `share` command shows the code in the terminal.

## Useful commands

**On Linux**, run them as your normal user. `flow-server` below stands for
`node ~/Flow/apps/linux-server/src/main.js`:

```sh
node ~/Flow/apps/linux-server/src/main.js set-password
```

**On Windows**, open **Flow Server Command Line** from the Start menu and type
`flow-server` with the command.

| Command | What it does |
|---|---|
| `flow-server set-password` | Set or change the server password |
| `flow-server clear-password` | Remove the password (levels 1 and 2 only) |
| `flow-server devices` | The devices signed in |
| `flow-server profiles` | The profiles, which ones are admins |
| `flow-server profiles add "Name"` | Create a profile |
| `flow-server admin master "Name" --create` | Make a profile the master admin (and create it if needed) |
| `flow-server admin grant "Name"` | Make a profile an admin |
| `flow-server admin revoke "Name"` | Take admin away |
| `flow-server backup` | Make a backup now |
| `flow-server backups` | List the backups |
| `flow-server restore <name>` | Restore a backup |
| `flow-server share` | Show the QR code for the apps |
| `flow-server doctor <address>` | Check a server that is reachable from the internet |
| `flow-server --help` | All commands |

**Linux only:**

| Command | What it does |
|---|---|
| `systemctl status flow-server` | Is the server running? |
| `sudo systemctl restart flow-server` | Restart the server |
| `journalctl -u flow-server -f` | Watch the server's log |
| `sh ~/Flow/apps/linux-server/install.sh` | Update, change the setup, or uninstall |

## Where things are

| | Linux | Windows |
|---|---|---|
| Music | `~/flow-music` | `flow-music` in your user folder |
| Library, settings, covers, lyrics, backups | `~/.local/share/flow-server` | `%LOCALAPPDATA%\Flow\server` |
| Log | `journalctl -u flow-server` | **Flow Server Log** in the Start menu |

Uninstalling the server never deletes the library or the music.

## Something doesn't work

- **The apps don't find the server:** type its address in (**Settings → Flow
  Server → Home Server in WiFi/LAN**), for example `192.168.0.20:7878`.
  Finding the server by itself doesn't work across routers or on guest WiFi.
- **The server doesn't start:** look at its log (above). On Linux,
  `journalctl -u flow-server -n 30` shows the last lines.
- **It works at home but not away:** see
  [Use Flow away from home](server-remote-access.md), and run `doctor` from
  outside your home network.
