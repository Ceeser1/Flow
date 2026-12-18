# Install the Flow Server on Windows

This guide sets up a Flow Server on a Windows PC (Windows 10 or 11, 64-bit).
The installer brings everything the server needs: nothing else has to be
installed first.

For a Raspberry Pi or another Linux machine, see
[Install the Flow Server on Linux](server-linux.md).

## Install

1. Download `Flow-Windows-Server-Setup.<version>.exe` from the
   [Releases page](https://github.com/Ceeser1/Flow/releases).
2. Sign in to Windows with the account the server should run as, then run
   the setup. If Windows shows **"Windows protected your PC"**, click
   **More info**, then **Run anyway**. Windows asks for administrator rights
   once.
3. After copying its files, the setup asks how the server should be set up:

| Question | What to answer |
|---|---|
| **How far the server can be reached** | **1** = home network only. **2** = also away from home through Tailscale: install [Tailscale for Windows](https://tailscale.com/download) and sign in, the setup waits. **4** = the internet through a web server or tunnel of your own: read [Use Flow away from home](server-remote-access.md) first. (Level 3 is only on Linux.) |
| **The music folder** | Enter keeps `flow-music` in your user folder. |
| **Downloads by the server** | Optional. With **yes**, the Flow apps can have the server download songs from links. See [below](#downloads-by-the-server). |
| **Where new songs go** | Separate `Uploads` and `Downloads` folders or not, and whether uploads keep the folders they had on your PC. |
| **Find the server on the network** | **Yes**, so the apps find the server by themselves. |
| **Password** | Optional for levels 1 and 2, required for level 4. |
| **Master admin** | **Yes**, with your name and a PIN. This profile can manage the server from the apps (**Settings → Administration**). |

At the end, the setup shows the server's address for the apps.

### What the setup changes on your PC

- The server starts with Windows, even before anyone signs in, and runs
  without a window. If it stops, it is started again after a few seconds.
- Windows Firewall lets the Flow apps in from your home network (and from
  Tailscale at level 2).
- A **tray icon** shows whether the server is running. Windows may hide new
  icons behind the **^** arrow: drag it next to the clock to keep it in view.

The server runs as your account, so it can read music on local disks, but
not on network drives that need a sign-in.

### Downloads by the server

Flow does not come with the download tool **yt-dlp**. If you answered yes:

1. Download `yt-dlp.exe` from
   [yt-dlp's latest release](https://github.com/yt-dlp/yt-dlp/releases/latest).
2. Put it into the folder the setup opens
   (`%LOCALAPPDATA%\Flow\server\tools`).

The server keeps yt-dlp up to date by itself.

## Connect the Flow apps

In each Flow app, open **Settings → Flow Server** and tick **Use a Flow
Server**. The apps find the server by themselves when "Find the server on the
network" is on. If not, enter its address, for example
`http://192.168.0.20:7878`, under **Home Server in WiFi/LAN**. Enter the
password if you set one.

Give the PC a fixed IP address in your router (a "DHCP reservation"), so its
address never changes.

## The Start menu

| Entry | What it does |
|---|---|
| **Flow Server Settings** | Asks the setup questions again |
| **Start / Stop / Restart Flow Server** | Starts, stops or restarts the server |
| **Flow Server Log** | Opens the server's log |
| **Flow Server Command Line** | A window for the server's commands (see [Run your Flow Server](server-manual.md#useful-commands)) |
| **Flow Server Tray Icon** | Shows the tray icon again after it was closed |
| **Uninstall Flow Server** | Removes the server |

Right-click the tray icon for the same choices.

## Update the server

Download the new `Flow-Windows-Server-Setup.<version>.exe` and run it. It
asks what to do:

- **Only update**: everything stays as it is set up.
- **Reinstall (change config)**: the questions again. Enter keeps each answer
  as it was.
- **Uninstall**: removes the server.

Your library (`%LOCALAPPDATA%\Flow\server`) and your songs are never touched,
not even by uninstalling.

## Next steps

- [Use Flow away from home](server-remote-access.md)
- [Run your Flow Server](server-manual.md): password, profiles, backups and useful commands
