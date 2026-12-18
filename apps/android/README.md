# Flow for Android: developer notes

How to install and use the Android app: [docs/english/install-android.md](../../docs/english/install-android.md).

The phone app plays from a Flow Server and from songs kept on the phone. It
cannot download with yt-dlp itself (the server does that), and has no
visualizers or background equalizer.

## Releases

A release APK is signed with Flow's key. The key never goes into this
repository: it lives in `~/FlowSigning` (`flow-release.jks` and
`keystore.properties`), or wherever the environment variable `FLOW_SIGNING`
names its `keystore.properties`. Every release must be signed with this same
key, or phones cannot update Flow; keep a copy of that folder somewhere safe.

```
npm run release -w apps/android      # dist/Flow-<version>.apk, signed (released as Flow-Android.<version>.apk)
```

The version is the one in `apps/android/package.json` (3.0.0 -> versionCode
30000), the same for every Flow package.

## How it fits together

Capacitor app showing the desktop renderer (`apps/desktop/renderer`) in its
phone layout. `scripts/build-web.js` copies the renderer into `www/` and
bundles `src/main.js` as `www/flow-android.js`, which the page loads before
its own scripts (after `web/webview-check.js`, which stops a WebView too old
for Flow). That is the phone's `window.flow`: the same calls as the desktop's
preload, answered in the page by the shared client (`@flow/core/client`)
instead of in Electron's main process. What the client needs from the phone
comes from native pieces in `android/app/src/main/java/io/github/ceeser1/flow/`:

- `FlowSync` (`window.FlowSync`): what must answer at once, as Node does on the
  desktop: the app's files (settings, the library, covers), secrets (Android
  Keystore), the phone's name.
- `FlowNative` (a Capacitor plugin): what takes a while: files downloaded and
  uploaded, Flow Servers looked for on the network (UDP), local files picked
  and read, waveforms, links shared to Flow, the output, orientation, battery
  settings, the Back button, and the QR code scanner
  (`play-services-code-scanner`).
- `FlowPlayer`, `PlaybackService`, `FlowAudio`: the native player (Media3
  ExoPlayer) that plays on in the background, holds the songs coming next and
  moves on by itself; `src/engine.js` is the page's side of it.
- `FlowWidget`, `FlowWidgetTall`: the home screen widgets.

## Building

Needs Android Studio (its SDK and bundled Java).

```
npm run sync -w apps/android     # copies the renderer into www/ and into the Android project
npm run open -w apps/android     # opens apps/android/android in Android Studio
```

Or from a terminal, with `JAVA_HOME` set to Android Studio's `jbr` folder and
`ANDROID_HOME` to the SDK:

```
cd apps/android/android
gradlew assembleDebug            # app/build/outputs/apk/debug/app-debug.apk
```

The Gradle wrapper is on 9.1 rather than Capacitor's 8.14: Android Studio
2026.2 ships Java 25, which Gradle 8.14 cannot run on.

Keystores (`*.jks`, `*.keystore`) are ignored by git and must stay out of the
repo.

## Testing on the emulator

`npm test -w apps/android` runs the unit tests (the engine, local files,
shares, the bundle).

`testing/harness.js` installs the debug APK on the emulator, starts Flow and
runs a steps file against its WebView over the DevTools protocol (debug
builds allow that), saving screenshots:

```
emulator -avd <name> -no-window -no-snapshot-save -no-boot-anim -no-audio
node apps/android/testing/harness.js [--build] [--no-install] [--keep] steps.js out/
```

A steps file exports `[{ name, key, tap, shell, run, js, wait, shot, screen }]`;
see the top of the harness. It drives `emulator-5554` (or `FLOW_ADB_SERIAL`,
which must be an emulator) and refuses a phone.

The emulator reaches the PC as `10.0.2.2`: a Flow Server running on the PC (or
in WSL) is at `10.0.2.2:7878`. Discovery does not get through the emulator's
network; type the address in. The emulator's audio clock moves in steps of
about a tenth of a second, so how closely Play here keeps in step is for a
real phone to show.
