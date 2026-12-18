# Flow: license and third-party software

Copyright (C) 2026 Ceeser

Flow is free software: you can redistribute it and/or modify it under the terms
of the GNU Affero General Public License, version 3, as published by the Free
Software Foundation (`AGPL-3.0-only`), with the additional permission below. It
comes WITHOUT ANY WARRANTY, without even the implied warranty of
merchantability or fitness for a particular purpose. The full text is in
[LICENSE](https://github.com/Ceeser1/Flow/blob/main/LICENSE); the source code is
at https://github.com/Ceeser1/Flow.

## Additional permission (section 7 of the AGPL)

If you modify Flow's Android app, or any covered work, by linking or combining
it with Google Play services client libraries (such as
`com.google.android.gms:play-services-code-scanner`, the QR code scanner, and
the Google libraries it needs), or a modified version of those libraries, the
licensor of Flow grants you additional permission to convey the resulting work.
The Corresponding Source for a non-source form of such a combination need not
include the source code of those libraries.

## ffmpeg and ffprobe

The Windows and Linux desktop apps and the Flow Server for Windows come with
`ffmpeg` and `ffprobe`, unmodified, as programs of their own that Flow starts.
They are Copyright (C) the FFmpeg developers and licensed under the GNU General
Public License, version 3 or later. Its text comes with them, and is in
[licenses/GPL-3.0.txt](https://github.com/Ceeser1/Flow/blob/main/licenses/GPL-3.0.txt).

| For | Build | Source code |
|---|---|---|
| Windows | 9.0.1 essentials, by gyan.dev | [ffmpeg 9.0.1](https://ffmpeg.org/releases/ffmpeg-9.0.1.tar.xz), [the build and its libraries](https://www.gyan.dev/ffmpeg/builds/) |
| Linux | n9.0.2-31-gc89d6ee1ca (linux64-gpl), by BtbN | [ffmpeg at c89d6ee1ca](https://github.com/FFmpeg/FFmpeg/tree/c89d6ee1ca), [the build scripts and its libraries](https://github.com/BtbN/FFmpeg-Builds) |

## Other software in Flow's downloads

| Software | In | License |
|---|---|---|
| [Electron](https://github.com/electron/electron) (with Chromium and Node.js) | Windows and Linux apps | MIT; Chromium's parts under their own, in `LICENSES.chromium.html` beside the app |
| [Node.js](https://github.com/nodejs/node/blob/main/LICENSE) | Flow Server for Windows | MIT, its parts under their own |
| [Capacitor](https://github.com/ionic-team/capacitor) | Android and iPhone apps | MIT |
| [AndroidX and Media3](https://github.com/androidx) | Android app | Apache License 2.0 |
| [Google code scanner](https://developers.google.com/ml-kit/vision/barcode-scanning/code-scanner) | Android app | Google's own terms, not open source |

yt-dlp does not come with Flow.
