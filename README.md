# ANT-021 R0.8 · A Place in Time

**A Place in Time** is an independent Antarctic installation study being developed for a possible submission to the UK Antarctic Heritage Trust (UKAHT).

## UK Antarctic Heritage Trust brief

The Trust’s *Creative Coder / Freelancer* brief calls for a working 15–20 minute prototype for groups to test together in a room. It should use historic and contemporary media supplied by the Trust and make the room’s sound and images respond to what visitors do. The Trust wants the stories and controls to be accessible to a mixed audience, including people encountering Antarctic heritage for the first time. A desktop prototype can support development if it has an agreed route to room-scale testing.

The commission covers co-design with Trust staff, a design and delivery plan covering interactions and data, testing and feedback at agreed milestones, and editable, documented code. It also asks for material that can support funding and partner conversations, and advice on adapting the experience for other locations or platforms. The published freelance fee is **£5,000 including VAT**. The prototype is due **30 April 2027**.

The Trust asks for a quote covering costs, deliverables, timing, working arrangements and licensing terms, a demo or portfolio link, and a short cover letter. The application deadline is **17:00 GMT on 18 December 2026**, and the quote must remain valid for at least 30 days from that deadline. Proposed AI use on the commission requires agreement from the UKAHT project lead. [Official UKAHT brief and application](https://careers.ukaht.org/jobs/8775986-creative-coder-freelancer/0ce9648d-1095-48b9-8d42-14ee78cd7acc)

## Development of a possible submission

The proposal is to let visitors explore one shared Antarctic coast through expedition photographs, scientific observations and contemporary footage. As different people look at different records, the surrounding film, moving ice relief, light and spatial sound connect their choices to the same landscape.

1. **Spatial study, R0.1–R0.4.** The early studies tested circulation and sightlines around an archive island in an illustrative 8 m × 8 m room. The fitted coastline and continuous curved picture gave the room a common horizon. [Project data and source models](https://app.notion.com/p/42c59e49d35c81099df6e76b234ea644)
2. **Interactive room, R0.5–R0.6.** The walkable browser room and editable Blender scene brought together credited archive records, local visitor choices and a shared 20-minute show. Visitors could open records independently while the shared sequence continued. [R0.6 integrated candidate](https://app.notion.com/p/42c59e49d35c8182a575c9ea16ea8b56)
3. **Living Coast and Act 1, R0.7–R0.8.** Eight archive zones were fitted into a single coast with independently moving ice, concealed wall lighting and a Perspex waterline study. The 184-second Act 1 capture recorded the synchronized panorama and three staged ice entries, with all eight archive contributions available through the handoff to Exploration. [Living Coast development](https://app.notion.com/p/42d59e49d35c819db172e90e8615b242) · [Integrated Act 1 evidence](qa/ACT1-INTEGRATED-REVIEW.md)
4. **Boat Landing in the room.** The tender starts centred on an intact coast. Its path crosses the original ice face as all 100 pieces in the selected bay lower. The board reaches the berth, and Back away returns the coast to rest. All eight bays are selectable. Bay 6 (F) is the scored Act 1 landing. [Landing design and verification](qa/FULL-ROOM-LANDING.md) · [Development and release history](CHANGELOG.md)

The application could use the room and Boat Landing as demo material. A delivery plan would set out the 15–20 minute experience, the media and permissions to agree with the Trust, and how to test the interaction and access needs with visitors in a room. The online preview is owner-only, and the recordings and screenshots provide review material. The concept work used AI assistance. Venue fit, physical actuation, lighting and installed sound still need verification. [Archive credit and rights ledger](dist/trust-show-records.js) · [Remaining physical checks](qa/ACT1-FINAL-BENCH.md)

## Open the review

- In the owner-only room, select **Boat Landing**, choose a bay, then use **View landing** and **Approach**. Controls stay next to the same room you can walk, orbit and zoom. [Full room](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site)
- Watch the landing from intact ice to berth, or select any of the eight 29-second clips in the private model. [Browser recording](qa/full-room-landing-browser/bay-f-continuous-landing.mp4) · [Blendstra clips and verification](qa/FULL-ROOM-LANDING.md)
- Earlier Act 1 evidence covers 00:00–03:04 at 1× on runtime `f60f996`. [Act 1 acceptance results](qa/ACT1-INTEGRATED-REVIEW.md)

The VTX-style console uses compact system fonts, graphite panels and lime highlights. Drag the divider on a phone or PC to give the scene or controls more room. With the divider focused, use the left and right arrow keys. Longer panels scroll within the rail while you watch the scene. [Room controls on phone](qa/room-side-splitter/phone-390-default-room.png)

## Boat Landing in motion

![Bay F browser capture showing the tender approach, the ice lowering and the board extending](qa/full-room-landing-browser/bay-f-landing-preview.gif)

The preview plays the desktop capture at 2× speed. The recorded cue starts against intact ice and ends at berth. The Blendstra review includes all eight bays and their return to rest. [Full browser recording](qa/full-room-landing-browser/bay-f-continuous-landing.mp4) · [Eight Blendstra clips](qa/FULL-ROOM-LANDING.md#animation-and-screenshots)

| Bay F at the start | Bay B on a phone-sized browser |
| --- | --- |
| ![Centred tender facing intact ice in the room](qa/full-room-landing-browser/bay-f-continuous-landing-start.jpg) | ![Landscape phone layout with room and landing controls side by side](qa/full-room-landing-browser/bay-b-touch-room.jpg) |

## Earlier shallow-bay study

**Sheltered passage** and **Strong wake** use the same tender route with different ice, brash and water responses. An amber LED marks the landing. The rig panel exposes positional sound and landing light controls.

![The tender outside the display opening with the three shoreline pieces raised](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-entry-far.png)

*Before entry. The three shoreline pieces stand high and the tender is outside the threshold.*

![The tender fully inside the display at the lowered ice shelf, with the board extended and the amber LED lit](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-entry-arrival.png)

*At berth. The hull has cleared the threshold, the local ice has lowered, and the entry LED marks the landing.* [Phone view with the sound and lighting controls](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-phone-rig.png)

The earlier three-piece, isolated viewer remains available as a recorded comparison. Its stereo proof ends with a separately captured docked view. [Earlier crossing and sound proof](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-proof.mp4) · [Earlier viewer and presets](blender/act1-blendstra/shallow-bay-review/viewer/README.md)

## The full room

![Full-room visitor view with the rear archive panorama, Bay F at berth and the Boat Landing controls](qa/full-room-landing-browser/bay-f-continuous-landing-berthed.jpg)

The full room shows eight archive zones, the fitted coast and eight scored ice scenes. Each bay has 100 independently addressable ice pieces. Visitors can walk the room, choose records, and tune the lighting, spatial sound and automation. The approved front film runs with the room show on the 30 fps clock. [Full-room cues and timing](qa/ACT1-INTEGRATED-CUES.md)

## Sound and light assignments

In **Full room → Ice**, choose a bay and piece, then select a clip under **Sound**. Use **Preview** to hear it from that position, or **Apply to bay** to assign it to that bay’s 100 pieces. Individual assignments can be adjusted afterward. The sound plays as the assigned piece starts moving. Enable headphone sound before previewing.

Select **Light this node** from the same Ice control, or choose **Ice node** on the Lighting desk and enter its address. Each of the 800 addresses has its own power, colour and level. The bay controls remain available for grouped lighting.

## Repository baseline

PR #4 records the eight-bay landing in the full room. PR #3 records the earlier Act 1 integration and shallow-bay study. The alongshore model and pre-integration `main` are available on archive branches, and the Site has its own version history. [Chronological review and release history](CHANGELOG.md) · [Full-room landing PR #4](https://github.com/SDarkVader/Installation-Brief/pull/4) · [Act 1 PR #3](https://github.com/SDarkVader/Installation-Brief/pull/3)

## Open the room offline

Run `node server.mjs` from this folder, then open `http://127.0.0.1:4174/`. The room, film and controls are bundled locally. The walkthrough needs a WebGL2 browser and uses the graphics hardware when available. [Room console and verification](qa/ROOM-CONSOLE.md)

- **View** opens the entrance route, visitor viewpoints and walking controls.
- **Ice** shows the whole relief from above or at an angle. A–H contain 800 irregular pieces with independent vertical motion and colour.
- **Water / LEDs** controls the Perspex waterline and the fitted room fixtures. ICE-A through ICE-H let the operator tune the ice washes in each show phase.
- **Films & archive** shows sourced records on the rear picture, selects local video files and restores the approved front film. One bay can change without resetting another.
- **Sound** controls ambience and local positional sources.
- **Automation** records, edits and replays lighting and sound cues on the same 30 fps show clock. Saved runs can be exported as JSON.

## Source and proof

- [Internal installation brief](INSTALLATION_BRIEF.md) records the geometry, visitor experience, cue timings and acceptance evidence still owed.
- [Commission and fabrication pricing](qa/FULL-ROOM-LANDING-PRICING.md) separates the £5,000 illustrative software scope from bench and installation costs.
- [Browser source](dist/) contains the room app, controls, media, model pieces, vendor code and asset attribution. The two model parts join to the exact Antigravity GLB. The approved 32.6-second film keeps its original bytes and mapping.
- The frozen Antigravity room and the integrated editable file are separate Blender 5.2.3 models. The integrated file has 1,412 objects, including all 800 named ice meshes. [Frozen native source](blender/ANT-021_R0.8_AGY_Review_v01.blend) · [Integrated editable scene](https://github.com/SDarkVader/Installation-Brief/blob/dd3ecade5f672cacc9896bb7ad847a7b489fb44d/blender/ANT-021_Act1_Integrated_Editable.blend)
- [Boat Landing](blender/act1-blendstra/shallow-bay-review/README.md) describes the isolated shallow-bay scene, its deterministic conditions, and how to run and verify it offline.
- [Test evidence](qa/README.md) identifies the scope and revision of each receipt. The Act 1 report records the same-candidate playback, measured arrival, matched walls, phone-sized controls and remaining physical checks.
- [Regression suite](qa/README.md#automated-regression) runs on pull requests and pushes to `main`. Run the same suite locally with `node qa/run-regressions.mjs` on Node 24.
