# Flow for iPhone: developer notes

How to install and use the iPhone app: [docs/english/install-iphone.md](../../docs/english/install-iphone.md).

The iPhone app is the Android app's twin: the same page and the same
`window.flow`, with a Swift side in place of Android's Java. It is built and
tested in the iOS Simulator on GitHub's Macs.

What the iPhone does differently:

- No share target and no QR code scanner. Each extension of an app costs a
  free Apple ID one of its 10 App IDs a week; Flow and its widget take two.
- No guest in other servers' sessions.
- Needs iOS 18.4 or later: from 18.4 iOS plays Ogg Opus itself, the format
  most songs from YouTube are in. Ogg Vorbis (.ogg) iOS does not play:
  downloads are saved as MP3 instead, a Flow Server with ffmpeg sends a
  Vorbis song as Opus (converted once and kept), and a Vorbis file of the
  phone's own is not imported, and says why.

## Release builds

The ipa that installs on an iPhone comes from the iOS workflow's runs on
GitHub (the artifact `Flow-ipa-<run>`, kept 30 days). As the repository is
public, it is uploaded only sealed with the owner's key (the secret
`FLOW_IPA_KEY`), and opened with:

```
node apps/ios/scripts/sealed.js open Flow-<version>.ipa.sealed Flow.ipa --key-file <the key's file>
```

It is released as `Flow-iOS.<version>.ipa`.

## Building

There is no Mac here: GitHub's Macs build it (`.github/workflows/ios.yml`), on
every push to the `ios` branch. The Xcode project is made by
[XcodeGen](https://github.com/yonaskolb/XcodeGen) from `project.yml` and is not
kept in the repository. On a Mac with Xcode:

```
npm ci                                  # in the repository's root
node apps/ios/scripts/build-web.js      # public/ (the page) and Version.xcconfig
cd apps/ios && xcodegen generate        # Flow.xcodeproj
open Flow.xcodeproj
```

The version is the one in `apps/ios/package.json` (the same for every Flow
package; build number as Android's versionCode, 3.0.0 -> 30000).

### Trying it out in the Simulator

`testing/run.js` starts a Flow Server with a test song of each kind
(ffmpeg, oggenc), installs the Debug build on a Simulator, runs a steps file
against the page (`testing/steps/`) and saves screenshots, a video and the
logs. The CI runs, on iOS 26 (iPhone 17) and iOS 18 (iPhone SE):

- `steps/smoke.js`: the server found, every kind of song, playing on in the
  background, the main screens;
- `steps/offline.js`: songs downloaded and played with the server gone,
  files imported (names, pictures, waveforms);
- `steps/effects.js`: Song Transition and Equalize volume, measured;
- `steps/widget.js`: what the widget shows, its buttons, and its Play
  starting Flow when it is not running;
- `steps/sessions.js`: a second device (the test script) joins the iPhone's
  Active Session, pauses and plays it, and it stays while Flow is out of
  sight; then the iPhone joins another device's session, plays along in step
  with it (Play here), follows its Pause and Play, and its own buttons go to
  the host.

Others are chosen when the workflow is started by hand.

```
node apps/ios/testing/run.js --app apps/ios/build/Build/Products/Debug-iphonesimulator/Flow.app \
  --steps apps/ios/testing/steps/smoke.js --out out --video
```

Only Debug builds answer the test runner (`App/Harness.swift`). What installs
on an iPhone (a Release build) the workflow uploads only sealed, and nothing
without the repository's secret `FLOW_IPA_KEY`.

## How it fits together

Capacitor app showing the desktop renderer (`apps/desktop/renderer`) in its
phone layout, with the Android app's `window.flow` (`apps/android/src`,
bundled as `public/flow-ios.js` by `scripts/build-web.js`). Its native side is
Swift in `App/`, with the plugins and calls of the Android app's Java:

- `FlowSync.swift`: `window.FlowSync`, what the page needs answered at once
  (files, secrets, the phone's name), through `prompt()`, the one
  synchronous way out of a WKWebView. Secrets are encrypted with a key in the
  Keychain.
- `FlowPaths.swift`: an iPhone app's folders move with every update, so the
  page keeps Flow's paths as `/Flow/files` and `/Flow/cache`
  (`Library/Flow`, `Library/Caches/Flow`).
- `FlowNative.swift`: downloads and uploads (`Transfers.swift`), finding a
  Flow Server (`Discovery.swift`: iOS allows no broadcast, so every address of
  the home network is asked directly; the first search waits for the answer
  to iOS's "find devices on your local network" question and asks again once
  it is allowed), iOS's file picker and the songs' names,
  covers and waveforms (`AudioFiles.swift`), where the sound comes out.
- `FlowPlayer.swift` / `FlowAudio.swift`: the player (an AVQueuePlayer)
  with the operations, states and events of the Android player, so the page's
  audio engine (`apps/android/src/engine.js`) is the same; the lock screen and
  Control Center.
- `StreamLoader.swift`: the songs from a Flow Server, fetched for the player
  by Flow itself (as Android's `Streams.java`): with the newest token, signed
  in again when the server ended this app's session (`ServerSignIn.swift`),
  and tried again for a while when the network drops.
- `SessionKeeper.swift`: keeps this phone's Active Session on the server
  while Flow is out of sight.
- `WidgetFeed.swift`: the widget's song, written into the App Group shared
  with the widget (`Widget/FlowWidget.swift`, WidgetKit); its buttons are
  App Intents (`Shared/WidgetShared.swift`) that run in Flow's process.
- `FlowLog.swift`: `Library/Flow/logs/flow.log`.
