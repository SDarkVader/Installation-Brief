# ANT-021 R0.8 → AGY Review v01 — Master Package Index

> **Status:** Living package index; final v2 render/video metrics and any companion ChatGPT outputs will be updated once `@builder`, `@renderer`, and `@coordinator` post final `[done]` receipts.

---

## 1. Untouched Original Sources (`C:\Users\steve\Documents\ANT-021\R0.8\`)
- `ANT-021_R0.8_Living_Coast_Master.blend` (`50,300,512` bytes, SHA-256 `b891ff8423b4ffd029ae971c1fc4ed9701af12cfd64807e6b77a3f4998d61dd1`) — **Untouched master** (`Panorama_Picture` `290` verts unchanged).
- `ANT-021_R0.8_Interior_Review.blend` (`50,510,392` bytes, SHA-256 `a3601281de3bf271cec81159a234ca8ab67e753cb612f776d69eda404a1849e1`) — **Untouched companion**.
- `open-interior-review.py`, `blender-launch-receipt.json` — Existing launch/receipt files.

---

## 2. Review Copy Scenes & WebGL Export (`C:\Users\steve\Documents\ANT-021\R0.8_AGY_Review_v01\`)
- `ANT-021_R0.8_AGY_Review_v01.blend` — Versioned v2 museum-grade review scene (`@builder`, `@woodworker`, `@wall-sculptor`).
- `web/ant021_r08_agy_review.glb` — Exported visible-only v2 WebGL GLB (`30,151,344` bytes).
- `START_REVIEW_WEB.bat` — One-click Windows launcher for `node web/server.mjs` -> `http://127.0.0.1:4174`.

---

## 3. Blender & Plate-Composition Scripts (`scripts\`)
- `scripts/build_ant021_r08_agy.py` — Master scene build & evidence JSON generator (`@builder`).
- `scripts/mod_wooden_stations.py` — Museum-grade quarter-sawn oak alcove, island, and rear cabinet joinery (`@woodworker`).
- `scripts/mod_carved_walls.py` — Organic rock-hugging `E01/E02/W01` wall fissures & calibrated West/East lighting (`@wall-sculptor`).
- `scripts/mod_glacier_articulation.py` — High-res PBR glacier cliff, 4 serac fragments, cutaway mechanics, water basin & feathered coast shader (`@builder`).
- `scripts/render_ant021_proofs.py` — Cycles OPTIX GPU + OIDN still & video proof renderer (`@renderer`).
- `scripts/compose_plates.ps1` — PowerShell `.NET System.Drawing` annotated diagram/plate composer (`@renderer`).

---

## 4. Offline Interactive WebGL Reviewer (`web\`)
- `web/server.mjs` — Zero-dependency Node HTTP server (`127.0.0.1:4174`, CORS, byte-range MP4 streaming, `/api/manifest`).
- `web/index.html`, `web/style.css`, `web/app.js` — Dark Antarctic engineering UI with Three.js `0.170.0` offline ES importmap (`web/vendor/`), camera presets, lighting controls, continuous/isolated Bay E cue, 8-zone panorama compositor, and Proofs & Evidence drawer.
- `web/panorama_zones.json` — 8-zone (`A–H`) rear panoramic phase & local event definition.
- `web/vendor/` — Offline Three.js `0.170.0` (`three.module.min.js`, `OrbitControls.js`, `GLTFLoader.js`, `BufferGeometryUtils.js`).
- `web/assets/` — Unpacked `coast.webp`, `A.png`–`H.png`, `record-0.jpg`–`record-3.jpg`.

---

## 5. Evidence JSONs & Engineering Docs (`evidence\` & `docs\`)
- `evidence/source_identity.json` — Master SHA-256 & `Panorama_Picture` integrity proof.
- `evidence/entrance_clearance.json` — Edge-sampled doorway (`1.300 m`) & walkable turn (`1.4804 m`) clearance pairs.
- `evidence/wall_envelope_and_sightlines.json` — Organic recess projections (`E01` `89.0 mm`, `E02` `76.97 mm`, `W01` `89.0 mm`), West `Z=1.54 m` throat section (`21.4 mm` V-cut clearance), `28` concealed lights, `0` unshielded emitter sightlines.
- `evidence/ah_record_audit.json` — Packed `A–H` texture vs timeline marker discrepancy log.
- `evidence/articulation_cue_data.json` — Per-fragment `E_Frag_01..04` pivots, angles, timings, and LED RGB states.
- `evidence/articulation_verification.json` — Collision (`0`, `9.52 mm` min gap), stationary cliff (`20,480` verts, `0.0 mm` delta), and wooden station joinery metrics (`14` lights).
- `evidence/isolation_test_receipt.json` — `E_Frag_02` single-fragment isolation proof (`88.94°` max angle, `0.0 mm` neighbour delta across `16` frozen objects).
- `evidence/CAPTIVE_CALVING_BENCH.md` — Complete captive bench hardware, actuator/controller comparison, safety & BOM spec.
- `evidence/RETURN_PROOF.md` — 4-item return proof table, Master diff list, A–H audit, and owed venue/bench checks.
- `docs/00_PACKAGE_INDEX.md` — This master index.
- `docs/01_DESIGN_AND_PROCESS_LOG.md` — Chronological R0.8 -> v1 -> v2 design & QA log.
- `docs/02_DECISIONS_AND_OPEN_QUESTIONS.md` — Locked constraints, decision register, and open client/venue questions.
- `docs/03_WIRING_LIGHTING_AND_FIRMWARE.md` — Dual/3-rail wiring, hardware interlocks, Pico 2 MicroPython architecture, DMX/sACN & LED spec.
- `docs/04_COSTS_AND_BOM.md` — Consolidated UK GBP parts BOMs (`1-axis`, `Bay E`, `8-bay`, industrial safety comparison), labour separated.
- `docs/05_VISUAL_PROOF_CATALOG.md` — Full catalog of `renders\_refs\`, `renders\`, `videos\`, and live WebGL screenshots.

---

## 6. Reference Photos, Renders & Videos (`renders\` & `videos\`)
- `renders/_refs/` — `CODEX-PROMPT.md`, `REVIEW-NOTES.md`, `START-HERE.md`, and 6 reference images (`73668.jpg`–`73671.jpg`, `R08_Blender_room.png`, `R08_Blender_rear_close.png`).
- `renders/*.png` — All `9` v2 Cycles OPTIX + OIDN stills & annotated plates complete (`01_entrance_clearance_plan.png`, `02_west_f3811_light_comparison.png`, `02_east_E01_carved_wall.png`, `02_west_throat_section.png`, `03_articulation_ortho_side_section.png`, `03_articulation_oblique_visitor.png`, `03_calving_before_during_after.png`, `04_room_hero_wide_view.png`, `04_wooden_stations_east_west.png` — see `docs/05_VISUAL_PROOF_CATALOG.md`).
- `videos/*.mp4` — All `3` v2 `1280×720` `30 fps` H.264 proof videos complete (`01_arrival_walk.mp4` `4.90 s`, `03_continuous_calving_cue.mp4` `13.97 s`, `03_fragment_isolation_test.mp4` `3.90 s` — see `docs/05_VISUAL_PROOF_CATALOG.md`).

---

## 7. Companion ChatGPT Outputs (`R0.8-Execution-Review-v02/support/`)
Integrated from ChatGPT's parallel support run (`#28`) into `docs/02..04` and `web/panorama_zones.json`:
- **Curatorial / Provenance Sources:** Notion `42d59e49d35c819db172e90e8615b242`, `records.mjs`, `PROVENANCE.md`, `living-coast.json` (authoritative `A–H` archive & scenic ledger, incl. NHM London 14 May 1947 licence/digitisation date gap).
- **Industrial Safety & Firmware Spec:** `PS6` (`6V/10A`), `PS5` (`5V/2A`), `PS24` (`24V DC`), `QS1` isolator, **Pilz PNOZ s4 750104 (`SR1`)**, dual series **Schneider LC1D18BD** contactors (`K1/K2`), `U_TRIP`/`U_WD`, `RPI_PICO2-20260406-v1.28.0.uf2` MicroPython, `clock_bridge.mjs` (`50 Hz`), and full industrial Bay E BOM (`£5,728–£6,399`).
- **Physical Wall & Diffuser Lighting (`WALL-ISO-1`):** `Arc LED 24V 16W/m RGBW COB (4000K)` + `17×8 mm` black Al extrusion + SLP UK `2/3 mm` Opal Frost + `sACN Universe 11 / Art-Net 10`.
