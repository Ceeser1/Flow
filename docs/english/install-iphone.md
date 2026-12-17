# Install Flow on iPhone

Flow plays the songs of your [Flow Server](README.md#the-flow-server-optional)
and songs kept on the phone itself. It keeps playing with the screen locked,
and has a home screen widget.

**You need:** iOS 18.4 or newer (iPhone XS / XR and newer), an Apple ID, and
a computer for the one-time setup of SideStore.

## Why SideStore?

Flow is not in the App Store. An iPhone only runs such an app when it is
signed with your own Apple ID. **SideStore** (free) does that for you on the
phone.

With a free Apple ID, the signature lasts 7 days. SideStore renews it on the
phone; open SideStore now and then so it can. Your songs and settings stay
through every renewal and update.

## Install

1. **Set up SideStore once.** Follow the guide on
   [sidestore.io](https://sidestore.io). It needs a computer for the first
   setup.
2. **Get Flow onto the phone.** Download `Flow-iOS.<version>.ipa` from the
   [Releases page](https://github.com/Ceeser1/Flow/releases) in Safari on the
   iPhone. It goes into the Files app (Downloads).
3. **Install it with SideStore.** In SideStore, open **My Apps**, tap **+**,
   and pick the `.ipa` file. SideStore signs it with your Apple ID and
   installs it.
4. **Open Flow.** iOS asks whether Flow may find devices on your local
   network: tap **Allow**. Flow needs this to find your Flow Server.

A free Apple ID can register 10 app IDs a week. Flow uses two of them (the
app and its widget).

## Connect to your Flow Server

When Flow starts for the first time, it looks for your Flow Server on the
home network. If it doesn't find it, type in the address the server showed
when it was installed, for example `192.168.0.20:7878`, and the password if
it has one. Then pick your profile, if the server has profiles.

## Good to know

- **Songs on the phone:** **Add Songs → Open local file(s)** or **Open local
  folder** imports them from the Files app.
- **Listen without the server:** open a playlist and tap **Download**.
- **Ogg Vorbis files** (`.ogg`) don't play on an iPhone. Songs on a Flow
  Server with ffmpeg are converted for the iPhone automatically. An `.ogg` file
  of your own on the phone can't be imported.
- There is no "Share to Flow" and no QR code scanner on the iPhone. Type in
  the server's address instead.

## Update

Download the new `Flow-iOS.<version>.ipa` and install it through SideStore
the same way. It replaces the old version; your songs and settings stay.
