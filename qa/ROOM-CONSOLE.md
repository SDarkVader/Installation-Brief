# ANT-021 room console

In **Films & archive**, choose one of eight footage scenes and select **Play scene in room**. The director’s marks are on the original 32.583-second film. The show uses its existing 30 fps clock and triggers the vertical sequence when the approved film reaches the corresponding mark. The photograph dates and attributions remain on their own records. The wall waterline, lighting and terrain motion illustrate the footage. They do not represent measured sea-level data.

**Back to room** exits individual ice inspection. The room also comes back when switching to Films & archive, Water, Lighting, Sound or Automation. The show clock stays active while a node is being inspected. Retain top-down and oblique views in Ice. The three-piece legacy test remains available from the orthographic section and in the earlier evidence. It is separate from the whole-field show.

For a local clip, use **Video Inputs** to choose a display target and a file. Choose the scene and scrub to the cue frame, then select **Link this clip position to scene**. A master clip can carry multiple scene marks. Local clips and their marks are session-local. A–H display choices remain independent.

In **Lighting**, select the entire room, a fixture group or an individual source. Adjust power, level and colour. **LED effects** keeps the phase controls, white mix, fade and aim. **Water** lets you audition each Perspex finish or all three moving as one wall. Enable sound in **Sound** once per browser session, then adjust master, ambient or local gain and the individual source positions.

In **Automation**, start a named run or choose **Record**. Record lighting, LED, water and sound edits as you switch tabs. Cue programming lets you add, move and remove settings by absolute 30 fps frame. Save locally or export JSON for transfer. During replay the run controls these four tracks. Stopping or completing the replay restores the previous manual settings. [Example run](../dist/media-review/room-console-demo.json)

## Proof and dependencies

| Check | Evidence |
| --- | --- |
| All 800 pieces through each scene | The native scene geometry passes signed vertical travel in all eight scenes, zero lateral displacement and complete return to rest. [Exact pose verification](eight-ice-scenes-exact.json) |
| Virtual actuator logic and timed tests | The 20-minute production show-clock sweep checks every 30 fps sample. Includes the motion equations, cue priority, signed travel and isolation. [Actuator test and math](ACTUATOR-TESTS.md) |
| Mobile controls and automation replay | The Windows GPU test used a 390 × 664 touch viewport. It verified room restoration and all eight scenes, plus fixture colour, level and power, sound, water, reload persistence and JSON import. [Final screenshots and test receipts](https://github.com/SDarkVader/Installation-Brief/tree/ee3e95fc83632c6445f272d688483601d95e4b47/qa/room-mobile/924c02d) |
| West waterline and fitted shell | The matched native section goes from .786 m to 1.301 m. Maximum sampled roomward offset is 60.476 mm against the fitted shell and 90.077 mm against the review datum. [Images and fit](room-water/README.md) |
| Artwork and room proof | The previous review retains its own uninterrupted 3:04 playback and physical-interpretation limits. [Original return evidence](ACT1-RETURN-PROOF.md) |
| Bench lighting loop | Bench addressing, UK equipment candidates and a dry-run transport. Physical cabling, optical performance, installed speaker levels and mechanical operation await tests. [Bench handoff](ROOM-CONTROL-PHYSICAL-LOOP.md) |
| OpenAI API delegation | Two GPT‑6.2 Sol review sessions completed at different reasoning settings. No billing totals were returned. [API request receipts](room-console-api-reviews.json) |
