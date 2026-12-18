# Install Flow on Linux

Flow runs on 64-bit Linux (x86-64). There are two packages:

- **deb** for Debian, Ubuntu, Linux Mint and other Debian-based systems. Take
  this one if you can: it adds Flow to your app menu and works on every
  Ubuntu version.
- **AppImage** for any other Linux. One file you start directly.

## Install the deb

1. Download `Flow-Linux-Deb-Setup.<version>_amd64.deb` from the
   [Releases page](https://github.com/Ceeser1/Flow/releases).
2. Open a terminal in the folder you downloaded it to and run:
   ```sh
   sudo apt install ./Flow-Linux-Deb-Setup.<version>_amd64.deb
   ```
3. Start Flow from your app menu, or type `flow` in a terminal.

**Update:** install the new deb the same way. Your songs and settings stay.

**Uninstall:** `sudo apt remove flow`

## Use the AppImage

1. Download `Flow-Linux-AppImage.<version>.AppImage`.
2. Make it runnable and start it:
   ```sh
   chmod +x Flow-Linux-AppImage.<version>.AppImage
   ./Flow-Linux-AppImage.<version>.AppImage
   ```

The AppImage needs **libfuse2** (`sudo apt install libfuse2`, or your
system's package of that name). On **Ubuntu 24.04 and newer** it does not
start; use the deb there.

**Update:** download the new AppImage and delete the old one.

## Add your music

Flow keeps its songs in **`~/Music/FlowPlayer`**.

- **Songs you already have:** open **Add Songs** and choose
  **Open local file(s)** or **Open local folder**. You can also copy music
  files straight into `~/Music/FlowPlayer`, and Flow picks them up.
- **Songs from a link:** this needs an extra tool that does not come with
  Flow. The **Downloads?** button on the Add Songs page explains what to get
  and where to put it.

To use another music folder, open **Settings → Media Management** and click
**Change** next to **Local Files**.

## Connect to a Flow Server (optional)

If you have a [Flow Server](README.md#the-flow-server-optional):

1. Open **Settings → Flow Server** and tick **Use a Flow Server**.
2. Flow looks for the server on your home network. If it doesn't find it,
   enter the address the server showed when it was installed, for example
   `192.168.0.20:7878`, under **Home Server in WiFi/LAN**.
3. Enter the server password, if it has one.
4. If the server has profiles, pick yours (or create one).

## Where Flow keeps its files

| What | Where |
|---|---|
| Your songs | `~/Music/FlowPlayer` |
| Flow's library, settings and tools | `~/.local/share/Flow` |

Uninstalling Flow does not delete them.
