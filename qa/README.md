# Review evidence

[Current complete-room walkthrough, screenshots and subsystem evidence](COMPLETE-ENVIRONMENT.md).

[Review and release history](../CHANGELOG.md) puts the room builds, failed and passing captures, Blendstra previews, and Site releases in UTC order. [Integrated Act 1 evidence](ACT1-INTEGRATED-REVIEW.md) identifies the runtime under each test. [Boat Landing verification](../blender/act1-blendstra/shallow-bay-review/README.md) covers the separate interactive bay.

## Automated regression

Use Node 24 and run `node qa/run-regressions.mjs` from the repository root. The suite reads the bundled assets and writes its logs and `summary.json` to a temporary directory. Pass an output directory as the first argument to keep the receipts in a chosen location.

GitHub Actions runs the same command for pull requests to `main` and pushes to `main`. The run’s `ant021-regression-receipts` artifact contains the individual logs and computed geometry receipts. [Workflow](../.github/workflows/regression.yml)

| Area | Coverage |
| --- | --- |
| Room and show | Four phases, roaming, eight contiguous scene windows, A–H archive assignments, caption values and bundled archive media. |
| Dimensions | The approved picture and film aspect, fitted entrance, and West and Perspex clearances against the reviewed limits. |
| Motion mathematics | Full 30 fps sweep, footage cue alignment, signed vertical travel, exact returns and per-node isolation. The water-entry, sea and vessel checks cover real mesh contact, basin fit and digital registration. [Actuator logic and math](ACTUATOR-TESTS.md) |
| Approval-film timing | Production clock under simulated ideal and offset presentation callbacks, one launch seek, trim boundaries, late callbacks and an explicit pause/seek. [Clock regression](verify-act1-film-clock.mjs) |
| Inward Boat Landing | Shipped GLB, 800 ice addresses, both 30 fps clips, three moving shoreline pieces, threshold crossing and model clearances. [Bundled geometry regression](../blender/act1-blendstra/shallow-bay-review/verify-shallow-bay.mjs) |
| Cell sound mapping | Per-piece and 100-piece bay assignment, shared storage, onset gating, drop and rise, and cue limits. [Sound mapping tests](verify-cell-sound-map.mjs) |
| Automation and lighting | Saved-run decoding, cue editing and replay logic, and the RGBW lighting patch in a dry run. |

To add a check, add its command to `checks` in [run-regressions.mjs](run-regressions.mjs). Use temporary paths for generated data and keep the check independent of live devices and credentials. Browser rendering, physical dimensions and bench measurements have their own evidence below.

## Review receipts

| Check | Evidence | Result |
| --- | --- | --- |
| 800 irregular ice pieces, vertical travel and source outline | [Exact GLB receipt](complete-room-ice-exact.json) | Passed. Every piece was exercised in both directions. The other 799 meshes held in every isolation check. |
| Fitted rear sea and moving brash | [Geometry receipt](articulated-sea-exact.json) | Passed. Water stays within the authored basin perimeter. The 12 original brash pieces follow the surface. |
| Wave shape and local response in software WebGL | [Rendered sea frames and receipts](current-sea/) | Passed scoped rendering and in-room control checks. Exhibition frame rate remains untested. |
| Archive and cue routing | [Show routing receipt](coast-show-routing.json) | Passed 14 record assignments, four starts, independence of visitor selections and bay-local response. This uses a logic rig. |
| Whole room and normal controls | [Earlier complete-room regression](previous-room-mainline/browser-qa.json) | Passed 12 groups on the preceding version. The new sea and archive changes have separate scoped checks above. |
| Approved front film | [Playback receipt](previous-room-mainline/complete-room-front-browser.json) | Passed native playback, seek, wrap and local replacement on the preceding version. The approved film and model hashes match. |
| Local launcher and video seeking | [HTTP smoke test](local-server-smoke.json) | Passed the room, manifest, records, GLB parts and MP4 byte-range responses. |
| Individual and bay sound | [Native Chromium receipt](cell-sound-in-room.json) · [Ice control screenshot](cell-sound-in-room.png) | Confirmed all 800 addresses, exact assignment to the 100 pieces in Bay F, and audio from the selected piece on preview and motion. |
| Resizable full-room side rail | [Live canvas and control measurements](room-side-splitter/receipt.json) · [Phone](room-side-splitter/phone-390-resized.png) · [Desktop](room-side-splitter/desktop-1280-resized.png) | Chromium updated both layout and WebGL drawing size after touch, mouse and keyboard resize. Scrolling stayed within the controls. |
| Boat Landing camera and audio | [Independent camera test](../blender/act1-blendstra/shallow-bay-review/viewer/evidence/camera-motion/receipt.json) · [Crossing with stereo sound and separate docked still](../blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-proof.mp4) | Mouse and touch moved the camera independently while the boat advanced. The earlier fixed camera recording shows the preset, threshold crossing, ice and single entry LED. |
| Editable master and assets | [Blender open and hash receipt](native-blender.json) | Blender 5.2.3 LTS opened 612 objects at 30 fps with the approved screen object and packed assets. |
| Integrated Act 1 and physical acceptance | [Current acceptance table](ACT1-INTEGRATED-REVIEW.md) | Installed sightlines, venue clearances, loaded motion, guarding, acoustic routing and fabrication checks remain open. |

## Reproduce the geometry checks

Run `node qa/verify-articulated-sea.mjs` and `node qa/verify-complete-room-ice.mjs` from the root. They read the two bundled GLB parts and write fresh JSON receipts beside the scripts.

## Native source identity

- Blender master `5d4d880e340739859c784fbbab35cf8795f575b5825aa8bc9fab3add76ee585f`
- Concatenated Antigravity GLB `d28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1`
- Approved panorama MP4 `b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be`
