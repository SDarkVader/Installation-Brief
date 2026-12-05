# ANT-021 R0.8 → AGY Review v2 — Decision Register & Open Questions

---

## 1. Locked Constraints (`renders/_refs/CODEX-PROMPT.md` & `REVIEW-NOTES.md`)

| ID | Rule / Constraint | Source | Compliance Status in Review Copy |
|---|---|---|---|
| **L-01** | **Preserve all originals:** Do not modify `ANT-021_R0.8_Living_Coast_Master.blend`, `ANT-021_R0.8_Interior_Review.blend`, Steve's open session, or `Panorama_Picture`. | `CODEX-PROMPT.md` | **Pass** — Master SHA-256 `b891ff84...` & `Panorama_Picture` (`290` verts) verified unchanged in `evidence/source_identity.json`. |
| **L-02** | **No live publish / no hardware purchase / no Trust contact / no safety claim from a render.** | `CODEX-PROMPT.md` | **Pass** — Local review package only (`127.0.0.1:4174`); explicit disclaimer in `evidence/CAPTIVE_CALVING_BENCH.md` and `docs/04_COSTS_AND_BOM.md`. |
| **L-03** | **Side entrance & arrival:** Preserve `1.30 m` doorway study reference; measure tightest walkable arrival turn including protrusions; show annotated plan + continuous walk video. | `CODEX-PROMPT.md §1` | **Pass (v1/v2)** — `doorway_clear_m = 1.300 m`, `tightest_walkable_arrival_turn_m = 1.4804 m` (`X = [3.10, 5.66] m`). *(Physical site check still owed.)* |
| **L-04** | **Wall atmosphere & 95 mm envelope:** Organic carved recesses readable in neutral light too (`white rim -> blue inward -> dark blind throat`); `0` unshielded emitter sightlines; West study `<= 95 mm` allowance (`5 mm` margin is NOT fabrication tolerance); f=3811 OFF/ON at fixed exposure (`AgX +0.14 EV`). | `CODEX-PROMPT.md §2`, `REVIEW-NOTES.md` | **Pass (v2 build)** — `mod_carved_walls.py` built `4,640`-vert organic fissures (`E01` `89.0 mm`, `E02` `76.97 mm`, `W01` `89.0 mm`, `<= 95 mm`); `28` concealed lights with `0` unshielded sightlines; `21.4 mm` West V-cut clearance. *(Cycles plates pending `@renderer`.)* |
| **L-05** | **Front `Panorama_Picture` frozen; rear 8-zone seamless:** Keep front approved panorama untouched; remove rear vertical dividers/mullions; keep all `A–H` controls independent without resetting neighbours; keep timed captions above landscape and mark unverified/illustrative events `ILLUSTRATIVE`. | `CODEX-PROMPT.md §3` | **Pass (v2 build)** — `Panorama_Picture` untouched; rear mullions retired; opaque white `Act1_E_Backdrop_Response` deleted in favour of soft-feathered shader spray glow + WebGL 8-zone feathered `CanvasTexture` compositor (`web/panorama_zones.json`). |
| **L-06** | **Captive ice shelf geometry & isolation:** Level water datum (`Z = 0.860 m`); tall stationary cliff; irregular varied fragments (`>= 3`); independent axes, timing, and diffused RGB LED caps; `0` inter-fragment collisions; captive hardware (NO free-fall, NO exposed pinch). | `CODEX-PROMPT.md §4` | **Pass (v2 build)** — `20,480`-vert PBR glacier cliff (`0.0 mm` delta), `4` irregular Bay E seracs (`E_Frag_01..04`, `662` verts each), `9.52 mm` min gap (`0` collisions), cutaway mechanics, feathered radial ripples. *(Videos/isolation receipt pending `@renderer`.)* |

---

## 2. Key Architectural Decisions Made

| Decision | Rationale | Alternatives Considered |
|---|---|---|
| **D-01: Remap rear exhibit X-span `[2.30, 5.70] -> [3.10, 5.66] m`** | Opens the side arrival turn (`1.4804 m` at `Threshold_jamb_-1`, `1.719 m` past West rear cassettes) without altering room shell or `1.300 m` doorway. | Re-angling doorway camera only (rejected by `CODEX-PROMPT §1`: must fix display/route relationship). |
| **D-02: Separate walkable route clearance from rear/east structural shadow gaps** | `Act1_Rear_Toe <-> Rear_threshold_return` (`0.1332 m`) and `East_rear_cassettes` (`0.2237 m`) are behind-cabinet wall shadow gaps, not visitor walkway. Reporting both explicitly avoids misleading pass/fail numbers. | Moving cabinet further away from north/east walls (would encroach on central `Island` `1.75 m` circulation). |
| **D-03: Separate West V-cut throat clearance (`21.4 mm`, `Y=[3.05, 3.45]`) from outer flange contact (`1.1 mm`)** | At `Y=3.50`, the cassette outer mounting flange intentionally meets the curved wall shell (`1.1 mm`); the critical hidden-emitter V-cut zone (`Y=[3.05, 3.45]`) maintains `21.4 mm > 18 mm` without altering West cassette vertex positions. | Moving West cassette vertices (rejected to preserve Steve's exact `0.7649 m` front / `0.534 m` shell relationship). |
| **D-04: Freeze front `Panorama_Picture`; split rear into 8 feathered logical zones (`A–H`)** | Complies strictly with `CODEX-PROMPT §3` ("do not alter [front panorama] to fix the rear join") while giving curatorial `A–H` phase control (`Orientation` / `Exploration` / `Interconnection` / `Reflection`) without vertical mullion bars. | Physical 8-screen hardware split with mullions (rejected — caused the jagged joins and dead zones in R0.8). |
| **D-05: Counterweighted `<= 120 mm` CoM + 1.5:1 reduction (vs 9g servo or direct drive)** | Un-counterweighted `242 mm` fragment (`~171 mm` CoM) creates `~87%` overload on small/direct 6V servos; `9g` micro servo stalls below load. Counterweight (`m <= 0.130 kg`, `CoM <= 120 mm`) + `1.5:1` reduction drops peak shaft torque to `~32%` (`< 50%`) of `SER0063` continuous rating. | `12V Actuonix L12-P` linear actuator kept open as alternative bench option (non-backdrivable, higher cost/slower stroke). |
| **D-06: Deterministic MCU (`Pico 2` / `ESP32-S3`) owns motion & safety; `Pi Zero 2 W` is show-clock logger only** | Linux SBCs cannot guarantee hard real-time end-limits or `< 250 ms` fault cutoff; separating show-clock/logging onto `Pi Zero 2 W` with a `250 ms` hardware watchdog keeps motion safe even if Linux hangs. | Driving servos directly from Raspberry Pi GPIO (rejected for safety & jitter). |

---

## 3. Authoritative A–H Archive & Scenic Ledger (`ah_record_audit.json` + Companion `support/`)

In the offline Blender build (`evidence/ah_record_audit.json`), `verified_authoritative_from_notion` was initially `false`, flagging mismatches between packed `.blend` textures (`B.png`, `C.png`, `D.png`) and scene timeline markers. Companion data from ChatGPT's parallel support run (`R0.8-Execution-Review-v02/support/` — Notion `42d59e49...`, `records.mjs`, `PROVENANCE.md`, `living-coast.json`) resolves the **authoritative A–H archive vs illustrative scenic pairing**:

| Bay | Station / Physical Feature | Authoritative Archive / Data Record (`records.mjs` / `PROVENANCE.md`) | Scenic Backdrop / Relief Label |
|---|---|---|---|
| **A** | `Ice Core` | `DATA / Dome C upper/deeper core · rev. 26 Nov 2007 · Jouzel et al./NOAA` | `ILLUSTRATIVE / Shearing coastal ice` |
| **B** | `Sea-Ice Table` | `DATA / Mean winter max 1981–2010 (18.71M km²) vs 10 Sep 2023 (16.96M km²) · NASA/NSIDC` | `ILLUSTRATIVE / Sled and camp on the ridge` |
| **C** | `Expedition Journal` | `ARCHIVE / Endurance in the pack · 1915 · Hurley/NLA` & `CATALOGUE / Base A radio request · 1957 · UKAHT` | `ILLUSTRATIVE / Field party and survey tripod` |
| **D** | `Survey Crate` | `ARCHIVE / Nimrod survey map · pub. 1909 · RGS/LoC` & `ARCHIVE / Stonington specimen · 14 May 1947 · NHM London` *(NHM licence/digitisation date gap logged)* | `ILLUSTRATIVE / Layered ice shoulder` |
| **E** | `Ship Lantern` *(Active Bay)* | `ARCHIVE / James Caird launch · 24 Apr 1916 · Hurley/Canterbury` & `Endurance in the ice · 1915 · Hurley/NLA` | `ILLUSTRATIVE / Sharp summit above the ice front` + 3-release timed calving cue (`f3841–4290`) |
| **F** | `Observation Bench` | `SATELLITE / Pine Island before/after calving · 24 & 26 Jan 2017 · NASA/USGS` | `ILLUSTRATIVE / Upright ice above coastal water` |
| **G** | `Wildlife Lens` | `FOOTAGE / Adélie penguin · 2012 · Lauren Farmer CC BY 3.0` & `DATA / Port Lockroy midge · 27 May 1905 · W. Block/AADC` | `ILLUSTRATIVE / Glacier edge and shoreline` |
| **H** | `Reflection Cairn` | `ARCHIVE / Ronne winterers · 1947–48 · UKAHT` & `CATALOGUE / Marsden · 1964–68 / 29 Oct 2011 · BAS` | `ILLUSTRATIVE / Field equipment on the sunlit shore` |

- **Review Copy Resolution:** Removed all `8` vertical mullions and Z-sliding sashes; registered continuous `coast.webp` to Bay E's sharp peak landmark; prefixed all Bay E calving captions with `ILLUSTRATIVE` with zero invented historical dates; and mapped the 8 zones in `web/panorama_zones.json`.
- **Budget Cap Note (from Companion `support/`):** Full UK industrial safety-equipped Bay E prototype BOM (`Pilz PNOZ s4` + dual `LC1D18BD` contactors) totals **`£5,728–£6,399`**, exceeding the `£5,000` prototype target cap (see `docs/04_COSTS_AND_BOM.md` comparing lean bench vs industrial exhibition safety builds).

---

## 4. Open Venue, Client & Engineering Questions Still Owed

1. **Client / Curatorial — Authoritative Zone Footage & A–H Record (`Awaiting Steve`):**
   - Which authoritative video/image assets should populate each of the `8` rear panorama zones (`A–H`) across the `4` phases (`Orientation` / `Exploration` / `Interconnection` / `Reflection`), and which exact wording resolves the `B/C/D` artwork-vs-timeline discrepancy against the Notion record?
2. **Venue — Structural Wall & Threshold Survey:**
   - Is fixing removable scenic foam/timber sub-frames into the gallery wall allowed (assumed *not* cut-into per `CODEX-PROMPT §2`), and do site dimensions confirm the `1.300 m` doorway and `1.4804 m` arrival sweep?
   - How will the `north_wall_shadow_gap_m` (`0.1332 m`) and `east_wall_shadow_gap_m` (`0.2237 m`) behind/beside the rear cabinet be skirted or trimmed for cleaning/cable access?
3. **Fabrication — West Throat & Wall Recess 1:1 Mock-up:**
   - Does a 1:1 CNC/foam mock-up of `West` (`21.4 mm` V-cut clearance) and `AGY_CarvedWall_E01/E02/W01` (`<= 91 mm` roomward projection) allow installation tolerances without exceeding the `95 mm` allowance (`5 mm` margin is NOT a fabrication tolerance)?
4. **Bench Prototype — Actuator & Endurance Decision Gate:**
   - Physical `10,000`-cycle dummy-rig test needed to choose between **Option B (`6V SER0063/DS3218 + 1.5:1 + counterweight`)** and **Option C (`12V Actuonix L12-P`)**, and to verify acoustic noise, `< 250 ms` watchdog cutoff, and UK electrical / BS EN ISO 13857 guard compliance.
