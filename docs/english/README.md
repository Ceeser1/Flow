# Flow guides

All Flow files are on the [Releases page](https://github.com/Ceeser1/Flow/releases).
Pick the file for your device, then follow its guide.

## The Flow app

| You have | Download | Guide |
|---|---|---|
| A Windows PC | `Flow-Windows-Client-Setup.<version>.exe` | [Install Flow on Windows](install-windows.md) |
| A Linux PC (Debian, Ubuntu, Mint, ...) | `Flow-Linux-Deb-Setup.<version>_amd64.deb` | [Install Flow on Linux](install-linux.md) |
| A Linux PC (any other) | `Flow-Linux-AppImage.<version>.AppImage` | [Install Flow on Linux](install-linux.md) |
| An Android phone | `Flow-Android.<version>.apk` | [Install Flow on Android](install-android.md) |
| An iPhone | `Flow-iOS.<version>.ipa` | [Install Flow on iPhone](install-iphone.md) |
| A web server, to use Flow in the browser | `Flow-Web-Player.<version>.zip` | [Set up the web player](install-web-player.md) |

The Windows and Linux apps work on their own with the music on that PC. The
phone apps and the web player play from a **Flow Server**.

## The Flow Server (optional)

A Flow Server keeps your music library on one machine at home and streams it
to all your devices. Each person can have their own profile with their own
playlists.

| The server runs on | Download | Guide |
|---|---|---|
| A Raspberry Pi or another Linux machine | `Flow-Linux-Server.<version>.tar.gz` | [Install the Flow Server on Linux](server-linux.md) |
| A Windows PC | `Flow-Windows-Server-Setup.<version>.exe` | [Install the Flow Server on Windows](server-windows.md) |

After installing:

- [Use Flow away from home](server-remote-access.md): Tailscale, or the internet with your own domain
- [Run your Flow Server](server-manual.md): password, profiles and admins, backups, the music folder, downloads, useful commands
- [Control Flow with Alexa](alexa.md) (file `Flow-Alexa-Skill.<version>.zip`)

For developers: [the Flow Server API](server-api.md), every route the
server answers.

## Which version?

Always take the same version for the apps and the server. `<version>` in
the file names stands for the version number, for example `6.0.0`.
