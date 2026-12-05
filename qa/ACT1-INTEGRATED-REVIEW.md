# ANT-021 Act 1 integrated review

The private review branch starts from merged regression baseline `9246ac3fea1f3c6224d3d50f932f491535150f4f`. The browser runtime is `f60f99658a1eea6ad9b60644a2b2739b10b3c141`. The test receipts record the exact version under each check. Start the offline reviewer with `node server.mjs` on Node 24 and open `http://127.0.0.1:4174/`. The bundled 3D view uses WebGL2, so open it in a browser with hardware acceleration enabled.

## Review changes

- The web room retains its eight zones, 800 independently addressable ice nodes, existing fitted walls, separate film targets and automation console. Three irregular Bay E infill nodes now form dry caps at the fixed basin before they make genuine underwater entries. Each cap has its own vertical motion, colour and spatial impact. The original cliff and other 797 nodes hold during the scored releases.
- The eight-part illustrative tender follows one route through the rear picture, rear depth passage and fitted relief. Five floes respond across the passage. The approved front file keeps its original front mapping and its native 24 fps source frames.
- The front texture latches the first presented approved frame before the 30 fps show epoch. An observed presentation error can trim media transport by at most ±0.4%, with no corrective seek and a nominal 1× show. The display adjustment changes neither show time nor file bytes. The vessel blend and clipping shaders and the actual first-use draws are warmed before the room reports ready. A focused GPU rehearsal through 00:58–01:10 measured a 30.89 ms worst native frame gap and 15.03 ms worst front-frame timing residual.
- The entry document measures the fitted doorway and route against actual obstacle triangles. West native comparisons use one exposure and unchanged fixture transforms. The room retains 12 Perspex meshes with clear, clouded white and blue finishes.
- The local entry point now references plain app and stylesheet paths. This addresses the blocked paths observed in the Sites owner dispatch check. The deployed v2 content is unchanged.

[Editable cues and timing](ACT1-INTEGRATED-CUES.md) · [Math and actuator checks](ACTUATOR-TESTS.md) · [Captive construction study](ACT1-FINAL-BENCH.md)

## Acceptance evidence

| Check | Result | Evidence |
| --- | --- | --- |
| Frozen front and room sources | **Pass.** Two joined GLB parts and the exact approved video match baseline hashes. The 6.840 m chord, 1.250 m sag, 3.090 m height and 7.434 m developed width are recorded as review dimensions. | [Source identities](#source-identities) and [dimension regression](verify-room-dimensions.mjs) |
| Arrival relationship and clearance | **Digital pass.** The jamb opening is 1.300 m. The limiting post-jamb route-normal width is 1.517 m and the distinct toe-to-jamb shortest span is 1.480 m. There were no camera-centre contacts at 601 positions. The final island-side centred diameter is 0.916 m. The model has no floor under 167 exterior positions. | [Signed plan and continuous arrival](act1-final-arrival/) |
| West recess optics and geometry | **Geometry pass, diffuse wash partial.** The exact view cut measures 198.989 mm lip to visible throat. Sampled projection is ≤90.077 mm against 95 mm. All 13 West emitters are accounted for. No sampled direct centre ray reached a visitor position. Blue hotspots are still visible in the scored native render. | [Frame 3811 off/on, neutral, oblique and section](act1-final-wall/) |
| Whole-room Perspex water | **Digital pass.** Four mounting groups, 12 fitted meshes, three finishes and live rise, fall and surge in the room. Scenic water remains illustrative. | [Matched low and high browser frames and fit receipt](room-water/) |
| Three actual water entries | **Digital pass.** Each cap starts 20 mm clear of the water, contacts it about 0.444 seconds after release and holds at least 18 mm below the Y=0.860 m local surface. The original cliff and non-scored nodes stay fixed. | [Exact mesh and LED receipt](act1-water-entry-exact.json) · [Matched browser section](act1-cap-browser/matched-cap-pair.png) · [Equal-axis sections](act1-water-entry-section.png) · [Hold section](act1-water-entry-section.hold.png) |
| Each piece moves, independently | **Digital pass.** The 30 fps suite sweeps the complete 20-minute show and all 800 cell positions. The native mesh isolation test probes every single address and restores its original geometry. | [Actuator logic and witness files](ACTUATOR-TESTS.md) · [Current suite](act1-regression-summary.json) |
| Rear picture/relief and vessel | **Digital passage pass, projection registration partial.** Exact geometry and visitor views confirm the seam and berth. The backdrop physically sits above the basin. At 01:02 the intermediate hull is visibly projected above the basin before the two halves meet at the common seam. The passage is labelled illustrative. | [Vessel route and geometry](ACT1-VESSEL.md) · [Visitor eye at 01:06](act1-vessel-in-room/show-66.jpg) |
| Phone controls, archive, sound and replay | **Browser verified.** Eight bays, separate master and front file upload transports, view restored from single-node mode, all eight scored scenes, saved playback and positional effects. All eight bay slots, the rear master and the front accept local file selection. The exhaustive checks used runtime `8e77631`. The final `f60f996` build passed the 390 px startup and full-room restore check. Both used Chromium touch emulation. | [Phone receipt](act1-phone-verification.json) · [Archive ledger](../dist/trust-show-records.js) · [Automation](ROOM-CONTROL-PHYSICAL-LOOP.md) |
| Full 00:00–03:04 witness | **First full take failed the strict front presentation gate.** It retained all three scored entries and the recorded sound. Its reported p95 was 41.967 ms and the worst residual 249.100 ms during a 1.396 s browser stall. The evidence is retained separately. | [First full take and diagnostic receipts](https://github.com/SDarkVader/Installation-Brief/tree/268e0718e3dabdaa167f6121f26ff333dd419573/qa/act1-live-e682fcd2) |
| Owner-only Site | **Access protection verified, boot paths fail.** Signed-out access returned 401. Owner dispatch read the v2 entry page. Its query-string script and stylesheet returned 403, while their plain paths returned the exact corresponding v2 files. Shared Chrome could not initialize for an owner-browser playback check. | [Read-only deployed Site receipt](act1-hosted-site.json) |
| Physical travel, guarding, light and sound | **Untested.** The separate one-axis study estimates stroke, speed, load, loom and guarding. It distinguishes the earlier rotary bench. The lowest costed three-axis vertical example exceeds the remaining allowance before labour. | [Bench constraints and estimates](ACT1-FINAL-BENCH.md) |

Blender 5.2.3 reopened the native editable copy with 1,412 objects, including 800 individually named ice meshes and 769,268 animation keys. Each Bay E cap independently reads −48 mm at its hold frame and returns to zero. The browser owns the live water shader, rear film composition and audio. The editable Blender scene is installed on Steve-PC at `C:\Users\steve\Documents\ANT-021\Act1_Blender_Work\ANT-021_Act1_Integrated_Editable.blend`. Its native file is on a separate private branch. [Native Blender file](https://github.com/SDarkVader/Installation-Brief/blob/dd3ecade5f672cacc9896bb7ad847a7b489fb44d/blender/ANT-021_Act1_Integrated_Editable.blend) · [GLB-based fallback](../blender/ANT-021_Act1_Integrated_GLTF_Editable.blend) · [Blender builder](../blender/build-act1-editable.py)

## Source identities

| Artifact | SHA-256 |
| --- | --- |
| Frozen native Antigravity source | `5d4d880e340739859c784fbbab35cf8795f575b5825aa8bc9fab3add76ee585f` |
| Joined fitted GLB | `d28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1` |
| Approved front MP4, 1492 × 620, 782 frames at 24 fps | `b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be` |
| Native editable Act 1 review | `7b94eec6977cd830f39eeac7cf5139e43dd49ab802006f423a3f76e0ba4a8f71` |
| GLB-based editable fallback | `d167fd5b42c92c596d91a643c21d0ad905b6cb5c0751775a72d96e46b8429cad` |

The [R0.8 Notion record](https://app.notion.com/p/42d59e49d35c819db172e90e8615b242) provides the earlier West study and references. The current dimensions come from the integrated candidate. Historical credits and dates remain attached to their source records. The tender and staged ice releases are labelled illustrative.

Three delegated sessions completed through the project OpenAI API, using GPT-6.2 Astra high for exact geometry, GPT-6.2 Sol medium for synchronization, and GPT-6.1 Sol low for wall and arrival checks. The API returned request and turn IDs with findings. It did not return dollar charges or token usage in these responses. [API receipts](act1-api/)
