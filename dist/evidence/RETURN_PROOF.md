# ANT-021 R0.8 — Return Proof & Master Diff Audit

> **Status:** Digital v2 review build (`ANT-021_R0.8_AGY_Review_v01.blend`), WebGL GLB (`30,151,344` B), 9 Cycles OPTIX stills/plates, 3 H.264 30 fps proof videos, and evidence JSONs are complete and verified. Physical venue/bench checks remain **owed** prior to procurement or public deployment (Section 4).

---

## 1. Return Proof Summary (4-Item Verification Matrix)

| # | Result | Evidence File / Timecode | Status |
|---|---|---|---|
| **1** | **Side Entrance & Arrival Clearance + Source Integrity:** Master `.blend` untouched (`b891ff84...`, `Panorama_Picture` `290` verts unchanged); rear exhibit remapped to `X = [3.10, 5.66] m`, yielding `1.300 m` doorway clear, `1.4804 m` tightest walkable arrival turn (`>= 1.300 m`), and `1.719 m` West corridor. | `evidence/source_identity.json`, `evidence/entrance_clearance.json`, `renders/01_entrance_clearance_plan.png`, `videos/01_arrival_walk.mp4` (`00:00.00–00:04.90`, `147` frames @ `30 fps`, doorway -> turn -> room) | **Pass** *(digital geometry & render/video)* |
| **2** | **Organic Carved Wall Recesses, Throat Envelope & Concealed Lighting:** Legacy E01/E02/W01 pods replaced by `4,640`-vert rock-hugging fissures `AGY_CarvedWall_E01/E02/W01` (`89.0 / 76.97 / 89.0 mm <= 95 mm`); `28` concealed lights yield `0` direct emitter sightlines (`1.15–1.70 m`); West V-cut clearance `21.4 mm` (`> 18 mm`); dramatic f=3811 OFF vs ON contrast at `AgX +0.14 EV`. | `evidence/wall_envelope_and_sightlines.json`, `renders/02_west_f3811_light_comparison.png` (`f=3811` OFF vs ON), `renders/02_east_E01_carved_wall.png`, `renders/02_west_throat_section.png` (`Z=1.540 m` profile) | **Pass** *(digital geometry & render)* |
| **3** | **Seamless Rear Panorama, Museum Joinery & A–H Record Integrity:** All 8 mullions & Z-sashes retired; opaque `Act1_E_Backdrop_Response` deleted; continuous `coast.webp` + soft-feathered Gaussian Bay E glow + above-landscape `ILLUSTRATIVE` captions (`Z=1.825 m`); museum-grade fluted oak stations, routed Island, clear glass overguard. | `evidence/ah_record_audit.json`, `renders/04_room_hero_wide_view.png`, `renders/04_wooden_stations_east_west.png`, `renders/03_articulation_oblique_visitor.png` (`f=4175`), `videos/03_continuous_calving_cue.mp4` (`00:00.00–00:13.97`) | **Pass** *(digital visual; Notion `B/C/D` & Zone footage awaited — see §3–4)* |
| **4** | **Bay E Captive Articulation & Single-Fragment Isolation:** Level water `Z=0.860 m`, `20,480`-vert stationary cliff (`0.0 mm` delta), `4` Bay E seracs (`E_Frag_01..04`) with `9.52 mm` min gap (`0` collisions over 47 poses), cutaway mechanics, feathered radial ripples, and `0.0 mm` isolation neighbour delta (`E_Frag_02` to `88.94°` + RGB sweep). | `evidence/articulation_cue_data.json`, `evidence/articulation_verification.json`, `evidence/isolation_test_receipt.json`, `renders/03_articulation_ortho_side_section.png`, `renders/03_calving_before_during_after.png` (`f=3860/3945/4068/4190`), `videos/03_continuous_calving_cue.mp4` (`00:00.00–00:13.97`: intact `00:00`, E-F01 `00:02`, E-F02 `00:06`, E-F03 `00:10`, E-F04 `00:12`), `videos/03_fragment_isolation_test.mp4` (`00:00.00–00:03.90`) | **Pass** *(digital cue & isolation; physical bench tests owed — see §4)* |

---

## 2. Source Identity & Exact Change List from `Master.blend`

### Untouched Original Proof
- **Master Source:** `C:\Users\steve\Documents\ANT-021\R0.8\ANT-021_R0.8_Living_Coast_Master.blend`
  - **Verified SHA-256:** `b891ff8423b4ffd029ae971c1fc4ed9701af12cfd64807e6b77a3f4998d61dd1`
- **Interior Review Companion:** `C:\Users\steve\Documents\ANT-021\R0.8\ANT-021_R0.8_Interior_Review.blend`
  - **Verified SHA-256:** `a3601281de3bf271cec81159a234ca8ab67e753cb612f776d69eda404a1849e1`
- **`Panorama_Picture` Unchanged Proof (`evidence/source_identity.json`):**
  - `panorama_picture_verified_unchanged`: `true` | `panorama_verts`: `290` | `panorama_bbox`: `[0.58, 7.42, 0.92, 2.17, 0.015, 3.105]` | `panorama_material`: `"Panorama • fixed reference for native review"`

### Exact Modifications Built into `ANT-021_R0.8_AGY_Review_v01.blend` (v2)
1. **Side Entrance & Rear Exhibit Remapping (`scripts/build_ant021_r08_agy.py`, `X = [2.30, 5.70] -> [3.10, 5.66] m`):**
   - Stationary rear structural elements (`Act1_Rear_Toe`, `Act1_Rear_Spine`, `Act1_Archive_*`, `Act1_Public_Overguard`, `Act1_Overguard_Anchor_Cleats`, `Act1_*_Frame/_Service_Cover/_Cover_Hardware/_Register/_Covered_Cartridge`) remapped in world X to `[3.10, 5.66] m`; `Relief vessel aperture` relocated to Bay F (`Y=6.86 m, Z=0.865 m`).
   - Verified `doorway_clear_m = 1.300 m`, `tightest_walkable_arrival_turn_m = 1.4804 m` (`Act1_Rear_Toe <-> Threshold_jamb_-1`), `Act1_Rear_Toe <-> West_rear_cassettes = 1.719 m`, `Act1_Rear_Toe <-> Island = 1.752 m`, `Act1_Rear_Toe <-> AGY_CarvedWall_E01 = 1.5447 m`; structural shadow gaps recorded separately (`north_wall_shadow_gap_m = 0.1333 m`, `east_wall_shadow_gap_m = 0.2238 m`).
2. **Legacy Retirement (`Legacy_Disabled` collection, hidden viewport & render, animation stripped):**
   - Retired moving banks, guides, seam reveals, sashes, stray Bay E legacy meshes (`Act1_F_Berth_Ice_Shoulder`, `Act1_Water_Edge`, `Act1_Channel_Bed`, `Act1_Far_Shore_Frost_And_Moraine`), legacy pods (`E01/E02/W01 •*`, `W01 receiver*`), and `Living Coast • W01 concealed mounting study`. Deleted `Act1_E_Backdrop_Response`.
3. **Organic Carved-Ice Wall Fissures & Calibrated Lighting (`scripts/mod_carved_walls.py`):**
   - Built `4,640`-vert smooth-shaded rock-hugging S-curved fissures `AGY_CarvedWall_E01` (`89.0 mm` proj), `E02` (`76.97 mm`), and `W01` (`89.0 mm`, all `<= 95.0 mm`) raycast flush to `0.0 mm` onto `Fitted section` with `Mat_AGY_CarvedIce_Recess` (`fitted-wall` -> `icecap` white rim -> `blueice`/`blueinterior` -> `#010409` matte throat).
   - Concealed `15` (`5` per fissure, `10.0 W`, `54°`) `AGY_WallLight_*` grazers + re-aimed/smooth-shaded `West` cassette (`63,492` polys, `0.0000 mm` vertex delta, `13` `Fissure reveal • West concealed *` scaled to `12.0 W` at `f=3811`, `56°`, aimed `-X/±Y`) + scaled `Diffuse interior bounce` by `0.45x`.
   - Verified `concealed_light_count = 28`, `direct_unshielded_emitter_sightlines = 0` (`8` eye heights `1.15–1.70 m`), `west_throat_vcut_clearance_mm = 21.4 mm` (`Y=[3.05, 3.45]`), `west_flange_edge_gap_mm = 1.1 mm`.
4. **Museum-Grade Wooden Stations (`scripts/mod_wooden_stations.py`):**
   - Box-projected `Oiled quarter-sawn oak` (`0.55 m/tile`) & `Banded blue schist` (`0.60 m/tile`); bevelled edges; East (`64` slats) & West (`52` slats) recessed fluted oak alcoves with `14 mm` blackened-bronze surrounds, brass print niches + museum glass, `2850 K` coves & reading spots; circular `Island` with `8` routed lens recesses, `8` brass escutcheons, `8` radial brass bars, `56` plinth flutes, `2700 K` toe-kick glow; `8` rear shaker/reeded oak doors + brass plaques + low-iron clear museum glass `Act1_Public_Overguard` (`14` lights in `AGY_Station_Lights`).
5. **Seamless Rear Backdrop & Bay E Captive Articulation (`scripts/mod_glacier_articulation.py`):**
   - Built `Act1_Rear_Continuous_Backdrop` (`coast.webp` with soft-feathered Gaussian Zone E spray glow inside shader, `0.0` at rest) + `Act1_Rear_Caption_Rail` (`Z=1.825 m`, `ILLUSTRATIVE` captions).
   - Built `20,480`-vert PBR glacier cliff (`Act1_Stationary_Ice_Cliff`) with diagonal Bay E scar + `3.5 W` `AGY_BayE_Pocket_Fill`, `4` contoured serac fragments (`E_Frag_01..04`, `662` verts each, `9.52 mm` min gap, `0` collisions) with flush crystalline LED caps (`1.6 -> 11.0 -> 5.5` emission), precision cutaway mechanics (`Ø10 mm` pivot shafts, pillow blocks, brass counterweights, elastomer dampers, servos/linkages/cables), and `Act1_Water_Basin` (`Z=0.860 m` + `12` brash-ice chunks + `3` feathered radial splash rings).
   - Saved `ANT-021_R0.8_AGY_Review_v01.blend` and exported visible-only `web/ant021_r08_agy_review.glb` (`30,151,344` bytes).

---

## 3. Explicit A–H Artwork-vs-Timeline Audit (`evidence/ah_record_audit.json` + Companion `support/`)

- **Offline Blender Check (`evidence/ah_record_audit.json`):** `verified_authoritative_from_notion: false` — packed `.blend` textures (`B.png`, `C.png`, `D.png`) conflicted with standalone scene timeline markers (`B • Sea-ice lead`, `C • Field camp`, `D • Survey setup`).
- **Authoritative Ledger Integrated from Companion `R0.8-Execution-Review-v02/support/` (Notion `42d59e49...`, `records.mjs`, `PROVENANCE.md`, `living-coast.json`):**

| Bay | Physical Station | Authoritative Archive / Data Record | Scenic Backdrop / Relief Label |
|---|---|---|---|
| **A** | `Ice Core` | `DATA / Dome C upper/deeper core · rev. 26 Nov 2007 · Jouzel et al./NOAA` | `ILLUSTRATIVE / Shearing coastal ice` |
| **B** | `Sea-Ice Table` | `DATA / Mean winter max 1981–2010 (18.71M km²) vs 10 Sep 2023 (16.96M km²) · NASA/NSIDC` | `ILLUSTRATIVE / Sled and camp on the ridge` |
| **C** | `Expedition Journal` | `ARCHIVE / Endurance in the pack · 1915 · Hurley/NLA` & `CATALOGUE / Base A radio request · 1957 · UKAHT` | `ILLUSTRATIVE / Field party and survey tripod` |
| **D** | `Survey Crate` | `ARCHIVE / Nimrod survey map · pub. 1909 · RGS/LoC` & `ARCHIVE / Stonington specimen · 14 May 1947 · NHM London` *(NHM licence/digitisation date gap logged)* | `ILLUSTRATIVE / Layered ice shoulder` |
| **E** | `Ship Lantern` *(Active Bay)* | `ARCHIVE / James Caird launch · 24 Apr 1916 · Hurley/Canterbury` & `Endurance in the ice · 1915 · Hurley/NLA` | `ILLUSTRATIVE / Sharp summit above the ice front` + 3-release cue (`f3841–4290`) |
| **F** | `Observation Bench` | `SATELLITE / Pine Island before/after calving · 24 & 26 Jan 2017 · NASA/USGS` | `ILLUSTRATIVE / Upright ice above coastal water` |
| **G** | `Wildlife Lens` | `FOOTAGE / Adélie penguin · 2012 · Lauren Farmer CC BY 3.0` & `DATA / Port Lockroy midge · 27 May 1905 · W. Block/AADC` | `ILLUSTRATIVE / Glacier edge and shoreline` |
| **H** | `Reflection Cairn` | `ARCHIVE / Ronne winterers · 1947–48 · UKAHT` & `CATALOGUE / Marsden · 1964–68 / 29 Oct 2011 · BAS` | `ILLUSTRATIVE / Field equipment on the sunlit shore` |

- **Resolution Implemented:** Removed all `8` vertical mullions and Z-sliding sashes that forced artificial A–H bay-by-bay image slicing; replaced with a single continuous `coast.webp` backdrop registered to Bay E's sharp peak landmark, mapped all 8 zones cleanly into `web/panorama_zones.json`, and prefixed all Bay E calving captions with **`ILLUSTRATIVE`** with **zero invented historical dates**.

---

## 4. Physical Venue & Bench Checks Still Owed

1. **Venue Threshold & Structural Shadow-Gap Survey:**
   - Physically tape-measure site doorway (`1.300 m` clear), `Threshold_jamb_-1` arrival sweep (`1.4804 m` modelled), and confirm wall-skirt / maintenance access for the non-walkable structural shadow gaps (`north_wall_shadow_gap_m = 0.1333 m`, `east_wall_shadow_gap_m = 0.2238 m`).
2. **West Throat & Carved-Wall Fabrication Mock-up:**
   - Confirm `west_throat_vcut_clearance_mm = 21.4 mm` (`Y = [3.05, 3.45]`) and `<= 89.0 mm` roomward projection on a full-scale 1:1 foam/CNC section; verify zero sightline glint from `1.15–1.70 m` visitor eye heights and confirm **`5 mm` nominal margin (`95 mm - 90 mm`) is NOT treated as fabrication tolerance**; verify wall-fixing permissions before mounting removable sub-frames.
3. **Captive Calving Bench Prototype Validation (see `evidence/CAPTIVE_CALVING_BENCH.md` & `docs/03..04`):**
   - Build and soak-test 1-fragment dummy rig (`10,000` cycles) to select between **6V digital servo (`SER0063`/`DS3218`) + 1.5:1 reduction + counterweight** vs **12V `Actuonix L12-P` linear actuator**.
   - Measure actual moving mass (`<= 0.130 kg`), CoM (`<= 120 mm`), peak shaft torque (`< 50%` rated), `250 ms` heartbeat watchdog cutoff, current-stall + angle-disagreement latching trip, and software-independent service-guard hardware interlock before any procurement or exhibition installation; resolve budget cap (`£511` lean bench vs `£5,728–£6,399` full industrial `Pilz PNOZ s4` + dual `LC1D18BD` safety build).
4. **Authoritative Curatorial Media & NHM Date Gap (`Awaiting Steve`):**
   - Supply final custom zone footage/image sources for `web/panorama_zones.json` (`A–H` across 4 phases) and confirm NHM London `14 May 1947` specimen licence/digitisation date metadata.
