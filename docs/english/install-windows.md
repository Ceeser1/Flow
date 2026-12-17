# Install Flow on Windows

Flow runs on Windows 10 and 11 (64-bit).

## Install

1. Download `Flow-Windows-Client-Setup.<version>.exe` from the
   [Releases page](https://github.com/Ceeser1/Flow/releases).
2. Run it. If Windows shows **"Windows protected your PC"**, click
   **More info**, then **Run anyway**. Windows shows this for programs it
   doesn't know yet.
3. Choose the install folder (or keep `C:\Program Files\Flow`) and finish.
   Windows asks for administrator rights once.
4. Start Flow from the Start menu or the desktop shortcut.

## Add your music

Flow keeps its songs in **`Music\FlowPlayer`** in your user folder.

- **Songs you already have:** open **Add Songs** and choose
  **Open local file(s)** or **Open local folder**. You can also copy music
  files straight into `Music\FlowPlayer`, and Flow picks them up.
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

The songs on this PC are uploaded to the server, so you have the same
library on every device. Deleting a song from this PC does not delete it on
the server.

## Update

Download the new `Flow-Windows-Client-Setup.<version>.exe` and run it.
It installs over the old version. Your songs, playlists and settings stay.

## Uninstall

Use **Settings → Apps** in Windows, or **Uninstall Flow** in the Start menu.
Your music in `Music\FlowPlayer` and Flow's data in
`%LOCALAPPDATA%\Flow` are not deleted. Delete those folders yourself if you
don't need them any more.
