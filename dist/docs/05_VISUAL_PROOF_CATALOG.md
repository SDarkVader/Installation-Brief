# ANT-021 R0.8 — Visual Proof & Reference Catalog

> **Status:** All `9` v2 Cycles OPTIX + OIDN stills/plates (`AgX +0.14 EV`) and all `3` `1280×720` `30 fps` H.264 proof videos are complete and indexed below (`#36`). Live WebGL browser QA screenshots will be linked upon `@verifier` completion.

---

## 1. Reference Originals (`renders/_refs/references/`)
| File | Role in Review | Key Takeaway Applied |
|---|---|---|
| `R08_Blender_room.png` | Steve's marked visitor room view | Wall fissures must read as carved ice with shadow & depth, not proud curved boxes; arrival clearance verified by walk/plan. |
| `R08_Blender_rear_close.png` | R0.8 Bay C grouped blocks + divided backdrop | Eliminate stepped uniform block banks and vertical backdrop dividers; align continuous coast horizon & Bay E peak. |
| `73668.jpg` | Ice calving into water | Large stationary cliff shedding smaller irregular fragments locally into water; zero full-bank motion. |
| `73669.jpg` | Blue interior + backlit slit counterexample | Avoid bright backlit slit at rear throat; wall recess must darken cleanly with depth. |
| `73670.jpg` | White rim -> cool inward -> dark concealed end | Target brightness order for `Mat_AGY_CarvedIce_Recess` & West cassette lighting. |
| `73671.jpg` | Asymmetric overlapping ice edges | Overlapping irregular fractured lips hiding emitter & bottom termination while keeping real coastal section. |

---

## 2. Final v2 Cycles Stills & Composed Plates (`renders\`, `@renderer`)
| File | Size / Render Time | View / Purpose & Comparison vs `_refs/` | Status |
|---|---|---|---|
| `renders/01_entrance_clearance_plan.png` | `2,261,107` B (`6.53 s` raw) | Top-down ortho plan with `1.300 m` doorway, `1.4804 m` walkable turn & `1.719 m` corridor (`CODEX-PROMPT §1`) | **Complete** |
| `renders/02_west_f3811_light_comparison.png` | `2,932,092` B (`7.74 s` OFF + `7.71 s` ON) | Fixed-exposure (`AgX +0.14 EV`) f=3811 West fissure `OFF` vs `ON` (`73670.jpg` brightness order, `73669.jpg` zero slit) | **Complete** |
| `renders/02_east_E01_carved_wall.png` | `2,149,074` B (`8.63 s`) | East visitor view of rock-hugging `4,640`-vert `E01/E02` organic fissures (`R08_Blender_room.png` / `73671.jpg`) | **Complete** |
| `renders/02_west_throat_section.png` | `123,358` B (diagram) | Measured `Z=1.540 m` horizontal throat cross-section (`shell X=0.534 m`, `21.4 mm` V-cut gap, `93.9 mm <= 95 mm`, `0` sightlines) | **Complete** |
| `renders/03_articulation_ortho_side_section.png` | `1,238,183` B (`5.29 s` + `4.42 s`) | Full-cabinet `ORTHO` side section `Z=0.00..1.98 m`: water `Z=0.860 m`, `E_Frag_02` `0/89°`, shaft/arm/counterweight/hardstop/servo/LED/glass rail | **Complete** |
| `renders/03_articulation_oblique_visitor.png` | `2,788,453` B (`11.34 s` @ `f=4175`) | Hero oblique shot: PBR glacier serac cliff, ripples, LED caps, blue pocket, feathered Gaussian spray, above-picture caption (`73668.jpg`) | **Complete** |
| `renders/03_calving_before_during_after.png` | `1,548,245` B (`~4.6 s`/panel) | 4-panel strip (`f=3860, 3945, 4068, 4190`): intact -> 3 separate releases -> water response + fixed Bay E peak + `ILLUSTRATIVE` caption | **Complete** |
| `renders/04_room_hero_wide_view.png` | `2,872,042` B (`10.12 s`) | Wide museum room hero shot: routed circular oak Island, East/West oak stations, organic wall fissures, seamless rear Living Coast | **Complete** |
| `renders/04_wooden_stations_east_west.png` | `3,029,324` B (`5.45/5.56/5.43 s` panels) | Composite detail plate of East & West recessed fluted oak alcoves, brass niches, reading lamps, and circular oak Island | **Complete** |

---

## 3. Final v2 30 fps H.264 Proof Videos (`videos\`, `1280×720`, `@renderer`)
| File | Size / Frames / Duration | Timecodes & What It Proves | Status |
|---|---|---|---|
| `videos/01_arrival_walk.mp4` | `1,749,246` B / `147` frames / **`4.90 s`** @ `30 fps` (`186.95 s` render) | `00:00.00–00:04.90`: continuous walk `(1.85,8.15,1.58) -> (2.18,7.25,1.58) -> (2.45,5.85,1.58)` through `1.300 m` doorway & `1.4804 m` turn | **Complete** |
| `videos/03_continuous_calving_cue.mp4` | `813,496` B / `419` frames / **`13.97 s`** @ `30 fps` (`f=3841..4261` step 2, `601.98 s` render) | `00:00` intact -> `00:02` E-F01 -> `00:06` E-F02 -> `00:10` E-F03 -> `00:12` E-F04 + ripples, caption, fixed E peak, stationary neighbours | **Complete** |
| `videos/03_fragment_isolation_test.mp4` | `295,778` B / `117` frames / **`3.90 s`** @ `30 fps` (`172.03 s` render) | `00:00.00–00:03.90`: moves & recolours ONLY `E_Frag_02` (max `88.94°` + RGB sweep); `evidence/isolation_test_receipt.json` confirms `0.0 mm` neighbour delta | **Complete** |

---

## 4. Live WebGL Review Screenshots (`http://127.0.0.1:4174`)
- *(Pending final v2 `@verifier` headless Chrome/WebGL QA screenshot paths.)*
