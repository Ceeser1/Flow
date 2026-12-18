# Install Flow on Android

Flow plays the songs of your [Flow Server](README.md#the-flow-server-optional)
and songs kept on the phone itself. It keeps playing with the screen off.

**You need:** Android 8 or newer, and an up-to-date **Android System
WebView** (phones with the Play Store keep it up to date by themselves).

## Install

Flow is not in the Play Store. You install its file yourself.

1. Download `Flow-Android.<version>.apk` from the
   [Releases page](https://github.com/Ceeser1/Flow/releases) on the phone,
   or copy it onto the phone over USB.
2. Tap the file. Android asks whether your browser (or Files app) may install
   unknown apps: allow it, go back, and tap **Install**.
3. Open Flow.

## Connect to your Flow Server

When Flow starts for the first time, it looks for your Flow Server on the home
network. If it doesn't find it, you have two options:

- **Scan a QR code:** on a device that is already connected, open
  **Settings → Flow Server → Share**. Scan that code with **Scan a QR code**
  on the phone.
- **Type in the address** the server showed when it was installed, for
  example `192.168.0.20:7878`, and the password if it has one.

Then pick your profile, if the server has profiles.

## Let Flow play in the background

Android stops apps in the background to save battery, and some phones
(Samsung among them) are strict about it. The first time music plays, Flow
offers **Allow background use**: tap it and allow it.

On a **Samsung** phone, also check **Settings → Battery → Background usage
limits**: Flow must not be in **Sleeping apps** or **Deep sleeping apps**.

You can find this again in Flow under **Settings → App → Playing with the
screen off**.

## Add songs

- **Share a link to Flow** (Share → Flow, from YouTube or a browser): your
  Flow Server downloads it, if the server is set up for downloads.
- **Songs already on the phone:** **Add Songs → Open local file(s)** or
  **Open local folder**.
- **Listen without the server:** open a playlist and tap **Download**. Its
  songs are then kept on the phone.

## Update

Download the new `Flow-Android.<version>.apk` and install it the same way.
It installs over the old version. Your songs, downloads and settings stay.
