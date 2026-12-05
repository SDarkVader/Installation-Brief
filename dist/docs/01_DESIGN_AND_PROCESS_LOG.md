# ANT-021 R0.8 → AGY Review v01 — Design & Process Log

---

## Phase 0 — Source Audit & Handover Baseline (`Master.blend`)
- Inspected `C:\Users\steve\Documents\ANT-021\R0.8\ANT-021_R0.8_Living_Coast_Master.blend` (SHA-256 `b891ff8423b4ffd029ae971c1fc4ed9701af12cfd64807e6b77a3f4998d61dd1`) and `renders/_refs/` (`CODEX-PROMPT.md`, `REVIEW-NOTES.md`, `START-HERE.md`, plus 6 reference images).
- Identified core R0.8 defects to fix in a separate review copy (`ANT-021_R0.8_AGY_Review_v01.blend`) without touching originals or `Panorama_Picture`:
  1. Rear exhibit footprint (`X = [2.30, 5.70] m`) obstructed the side entrance turn.
  2. `E01/E02/W01` read as proud surface fixtures rather than carved-ice recesses (`73669.jpg` backlit-slit counterexample vs `73670.jpg` / `73671.jpg` concealed rim-to-throat gradation).
  3. Rear display read as 8 separated bay screens with vertical mullions and Z-sliding sashes, plus `B/C/D` artwork-vs-timeline marker conflicts (`ah_record_audit.json`).
  4. Calving shelf read as stepped uniform blocks moving together rather than a level water datum, tall stationary cliff, and irregular independently articulated captive fragments (`73668.jpg`).

---

## Phase 1 — Initial Review Build (v1) & Audit Refinements
- **Clearance & Sightline Audit Fixes (`#6` -> `#10`):**
  - Remapped rear exhibit X-span to `[3.10, 5.66] m`, opening walkable arrival turn to `1.4804 m` (`>= 1.300 m` doorway `1.300 m`), while reporting rear/east structural shadow gaps separately (`0.1332 m`, `0.2237 m`).
  - Separated West V-cut throat clearance (`21.4 mm > 18 mm` across `Y=[3.05, 3.45]`) from outer flange contact (`1.1 mm`).
  - Tucked `AGY_WallLight_*` behind front lips and aimed West fissure lights `-X` (`60°` spread), reducing `direct_unshielded_emitter_sightlines` from `21` to `0` across `25` concealed lights and `8` visitor eye heights (`1.15–1.70 m`).
- **WebGL Server & Docs Fixes (`#14` -> `#15`):**
  - Eliminated `/favicon.ico` 404 console error, routed KHR West fissure lights cleanly into `wallLights`, and fixed `CAPTIVE_CALVING_BENCH.md` BOM C2 PSU double-counting (`£4,136` parts) and labour alignment (`24–32 h`).

---

## Phase 2 — Blunt v1 Visual Audit & Museum-Grade v2 Overhaul (`In Progress`)
Visual inspection of v1 Cycles stills (`02_east_E01_carved_wall.png`, `02_west_f3811_light_comparison.png`, `03_articulation_oblique_visitor.png`) flagged four unacceptable visual flaws:
1. Boxy rectangular `AGY_CarvedWall_E01/E02/W01` slabs protruding abruptly from the curved room shell.
2. Flat, un-recessed oak archive desks/island/cabinet panels with stretched oak UVs and an opaque clumsy `Act1_Public_Overguard`.
3. Weak West f=3811 OFF-vs-ON lighting contrast and blocky faceting on West cassette rims.
4. Opaque white `Act1_E_Backdrop_Response` rectangle sitting across the rear coast backdrop.

**v2 Museum-Grade Architecture Built & Verified (`#27`, `#29`, `#30`):**
- **Wooden Stations (`scripts/mod_wooden_stations.py`, `@woodworker`):** Box-projected `Oiled quarter-sawn oak` (`0.55 m/tile`) & `Banded blue schist` (`0.60 m/tile`) UVs, bevelled edges, recessed vertical fluted oak alcoves (`64` East / `52` West slat segments) with `14 mm` blackened-bronze shadow-gap surrounds, slim brass framed print niches, `2850 K` concealed cove & reading-lamp lighting, routed circular `Island` (`8` lens recesses, `8` escutcheons, `8` radial brass bars, `56` plinth flutes, `2700 K` toe-kick glow), `8` rear fluted shaker doors + brass plaques, and low-iron clear museum glass overguard (`14` lights in `AGY_Station_Lights`).
- **Organic Carved Wall Fissures (`scripts/mod_carved_walls.py`, `@wall-sculptor`):** `4,640`-vert smooth-shaded rock-hugging fissures raycast onto `Fitted section` tapering flush to `0.0 mm` at edges (`E01` `89.0 mm`, `E02` `76.97 mm`, `W01` `89.0 mm` `<= 95 mm`), `5` concealed sapphire-cyan `10 W` grazers per fissure (`28` total concealed lights, `0` direct sightlines across `8` eye heights `1.15–1.70 m`), smooth-shaded West cassette rim (`63,492` polys, `0.0000 mm` vertex delta, `21.4 mm` V-cut clearance) + `12 W` inward West fissure curves, and calibrated `0.45x` interior bounce.
- **Glacier Articulation & Water (`scripts/mod_glacier_articulation.py`, `@builder`):** Deletion of opaque white `Act1_E_Backdrop_Response`; `20,480`-vert PBR glacier cliff (`shade_smooth`) with organic diagonal Bay E scar + `3.5 W` `AGY_BayE_Pocket_Fill`, `4` jagged serac columns (`E_Frag_01..04`, `662` verts each, `9.52 mm` min gap, `0` collisions) locking seamlessly at rest, flush crystalline LED caps (`1.6 -> 11.0 -> 5.5` emission), detailed cutaway mechanics (`Ø10 mm` pivot shafts, pillow blocks, brass counterweights, elastomer dampers, servos/linkages/silicone cables), `Act1_Water_Basin` + `Act1_Level_Water_Surface` (`Z=0.860 m`) + `12` brash-ice chunks + `3` feathered radial splash rings (`Alpha=0.0` at rest), and soft-feathered Gaussian Zone E spray glow embedded in `Mat_AGY_Continuous_Coast_Backdrop`.
- **8-Zone WebGL Compositor (`web/`, `@web-builder`):** Rebuilt `web/ant021_r08_agy_review.glb` (`30,151,344` bytes); live soft-feathered `CanvasTexture` compositor (`web/panorama_zones.json`) across zones `A–H` supporting 4 show phases + local zone events with zero visible borders at rest, plus `East/West Oak Station` and `Central Oak Island` camera presets.

- **v2 Cycles OPTIX GPU + OIDN Visual & Video Verification (`@renderer`, `#36`):**
  - Rendered all `9` final stills/composed plates under `renders/` at `AgX +0.14 EV` (`OPTIX` on RTX 4070 Ti SUPER) including `04_room_hero_wide_view.png`, `04_wooden_stations_east_west.png`, and full-cabinet `03_articulation_ortho_side_section.png`.
  - Rendered and encoded all `3` `1280×720` `30 fps` H.264 MP4 proof videos (`01_arrival_walk.mp4` `4.90 s`, `03_continuous_calving_cue.mp4` `13.97 s`, `03_fragment_isolation_test.mp4` `3.90 s`) and recorded `evidence/isolation_test_receipt.json` (`E_Frag_02` max `88.94°`, `isolation_neighbour_max_delta_mm: 0.0`).
