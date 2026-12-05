# Live Act 1 recorder

The capture runs a fresh local Chromium session against the isolated review source. It uses the ordinary room controls and the app's show clock. It binds loopback on an available port and uses a temporary Chrome profile. The injected observer makes front, rear and visitor-eye scissor views from the same scene update. It also records the live post-compressor Web Audio mix. The capture does not change the app, set its clock, or use a deployment.

From this checkout, use Node.js 22 or newer, Chromium or Chrome, and FFmpeg with FFprobe on `PATH`:

```sh
node qa/record-integrated-act1.cjs
```

The default take is 184 wall-clock seconds with the show at 1×. On Windows, the recorder defaults to the standard Chrome installation and uses the available hardware renderer. `CHROMIUM`, `FFMPEG` and `FFPROBE` can select installed binaries. `ACT1_SOURCE` can point to the exact `dist` directory of a private checkout, and `ACT1_OUT` selects a new output directory. Set `ACT1_SWIFTSHADER=1` to explicitly pilot with a software renderer. `ACT1_DPR` controls the observation canvas resolution without changing the show clock.

For an initial hardware check:

```sh
ACT1_PILOT=1 ACT1_SECONDS=13 node qa/record-integrated-act1.cjs
```

To reproduce the focused hardware check around the vessel transition, use `ACT1_PILOT=1 ACT1_SECONDS=12 ACT1_PILOT_START=58`. The receipt records the intentional pre-launch seek separately from the uninterrupted acceptance take.

The default full action schedule starts the guided arrival, visits the island and West wall, returns to the standing view, triggers Bay E in the first roaming window, visits the East wall and returns for the handoff. Set `ACT1_SCHEDULE` to a local JSON file of `[seconds, CSS selector, label]` rows when a different approved camera path is needed.

The recorder writes the MP4 and separate native screen timestamps, scene-composite timestamps, show state, frame mapping and machine receipt. It retains every native screen timestamp and writes JPEG payloads for frames selected by the delivery grid. The output video holds the most recent native frame if Chromium cannot supply a new one at the delivery cadence. The receipt reports the longest hold and native cadence. The full capture verifies the display transport and recorded in-room events. The physical exhibition equipment has its own test scope.
