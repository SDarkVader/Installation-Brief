# ANT-021 R0.8 · A Place in Time

Private source and evidence for the Antarctic installation review.

## Current baseline

Use `main` for new work. The reviewed room console (`b5caf8f`) was merged in [PR #1](../../pull/1). The previous `main` (`ad04de7`) is preserved on [`archive/pre-room-console-ad04de7`](../../tree/archive/pre-room-console-ad04de7). This GitHub merge did not republish the private review Site.

This separate Act 1 candidate includes the native editable ice animation, integrated cue score, captured evidence and the regression results. [Act 1 review and exact change list](qa/ACT1-INTEGRATED-REVIEW.md)

## Open the room

Run `node server.mjs` from this folder, then open `http://127.0.0.1:4174/`. The room, film and controls are bundled locally. The walkthrough needs a WebGL2 browser and uses the graphics hardware when available. [Room console and verification](qa/ROOM-CONSOLE.md)

- **View** opens the entrance route, visitor viewpoints and walking controls.
- **Ice** shows the whole relief from above or at an angle. A–H contain 800 irregular pieces with independent vertical motion and colour.
- **Water / LEDs** controls the Perspex waterline and the fitted room fixtures. ICE-A through ICE-H let the operator tune the ice washes in each show phase.
- **Films & archive** shows sourced records on the rear picture, selects local video files and restores the approved front film. One bay can change without resetting another.
- **Sound** controls ambience and local positional sources.
- **Automation** records, edits and replays lighting and sound cues on the same 30 fps show clock. Saved runs can be exported as JSON.

## Source and proof

- [Installation brief](INSTALLATION_BRIEF.md) records the geometry, visitor experience, cue timings and acceptance evidence still owed.
- [Browser source](dist/) contains the room app, controls, media, model pieces, vendor code and asset attribution. The two model parts join to the exact Antigravity GLB. The approved 32.6-second film keeps its original bytes and mapping.
- [Editable Blender scene](blender/ANT-021_R0.8_AGY_Review_v01.blend) is the native Antigravity room source. Open it with Blender 5.2.3 LTS. The 800-piece fracture adapter, rear sea and show controls run in the browser source.
- [Test evidence](qa/README.md) identifies the scope and revision of each receipt. The Act 1 report records the same-candidate playback, measured arrival, matched walls, phone-sized controls and remaining physical checks.
- [Regression suite](qa/README.md#automated-regression) runs on pull requests and pushes to `main`. Run the same suite locally with `node qa/run-regressions.mjs` on Node 24.

The runnable Site source was taken from local review revision `5796f214a5b760afb3e22e0addd6c2ea51fb5532`. This repository provides source and evidence. The existing review URLs remain at their own releases.
