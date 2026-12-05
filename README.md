# ANT-021 R0.8 · A Place in Time

Private source and evidence for the Antarctic installation review.

## Open the review

- The owner-only Site opens on **Boat Landing**. Use **Full room** for the installation, films and eight-scene controls. [Boat Landing](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site) · [Full room](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site/room.html)
- The full Act 1 verification uses runtime `f60f996` and runs 00:00–03:04 at 1×. [Exact Act 1 review and acceptance results](qa/ACT1-INTEGRATED-REVIEW.md)
- The separate 38.4-second coast animation uses 3× illustrative travel and condensed timing. [Blendstra versions and export details](blender/act1-blendstra/README.md)

## Repository baseline

GitHub `main` contains the reviewed room console and regression workflow through `9246ac3`. The integrated Act 1 and Boat Landing changes are on `review/act1-integrated`. The Sites source has its own version history. [Chronological review and release history](CHANGELOG.md) · [Review PR #3](https://github.com/SDarkVader/Installation-Brief/pull/3)

## Open the room offline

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
- The frozen Antigravity room and the integrated editable file are separate Blender 5.2.3 models. The integrated file has 1,412 objects, including all 800 named ice meshes. [Frozen native source](blender/ANT-021_R0.8_AGY_Review_v01.blend) · [Integrated editable scene](https://github.com/SDarkVader/Installation-Brief/blob/dd3ecade5f672cacc9896bb7ad847a7b489fb44d/blender/ANT-021_Act1_Integrated_Editable.blend)
- [Boat Landing](blender/act1-blendstra/shallow-bay-review/README.md) describes the isolated shallow-bay scene, its deterministic conditions, and how to run and verify it offline.
- [Test evidence](qa/README.md) identifies the scope and revision of each receipt. The Act 1 report records the same-candidate playback, measured arrival, matched walls, phone-sized controls and remaining physical checks.
- [Regression suite](qa/README.md#automated-regression) runs on pull requests and pushes to `main`. Run the same suite locally with `node qa/run-regressions.mjs` on Node 24.
