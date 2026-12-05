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
4. **Boat Landing review.** The visitor-controlled tender was revised to cross into Bay F instead of travelling along the frontage. Three shoreline pieces lower toward the landing, a short board extends at berth, and local light and sound respond. The current demo adds independent camera movement and resizable controls. [Boat Landing recording](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-proof.mp4) · [Full development and release history](CHANGELOG.md)

The application could use the room and Boat Landing as demo material. A delivery plan would set out the 15–20 minute experience, the media and permissions to agree with the Trust, and how to test the interaction and access needs with visitors in a room. The online preview is owner-only, and the recordings and screenshots provide review material. The concept work used AI assistance. Venue fit, physical actuation, lighting and installed sound still need verification. [Archive credit and rights ledger](dist/trust-show-records.js) · [Remaining physical checks](qa/ACT1-FINAL-BENCH.md)

## Open the review

- The owner-only Site opens on **Boat Landing**. Use **Full room** for the installation, films and eight-scene controls. [Boat Landing](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site) · [Full room](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site/room.html)
- The full Act 1 verification uses runtime `f60f996` and runs 00:00–03:04 at 1×. [Exact Act 1 review and acceptance results](qa/ACT1-INTEGRATED-REVIEW.md)
- The separate 38.4-second coast animation uses 3× illustrative travel and condensed timing. [Blendstra versions and export details](blender/act1-blendstra/README.md)

The VTX-style console uses compact system fonts, graphite panels and lime highlights. Drag the divider on a phone or PC to give the scene or controls more room. With the divider focused, use the left and right arrow keys. Longer panels scroll within the rail while you watch the scene. [Boat Landing on phone](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-phone-resized.png) · [Boat Landing on desktop](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-desktop-resized.png) · [Full room on phone](qa/room-side-splitter/phone-390-default-room.png)

## Boat Landing in two views

**Sheltered passage** and **Strong wake** use the same tender route with different ice, brash and water responses. An amber LED marks the landing. The rig panel exposes positional sound and landing light controls.

![The tender outside the display opening with the three shoreline pieces raised](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-entry-far.png)

*Before entry. The three shoreline pieces stand high and the tender is outside the threshold.*

![The tender fully inside the display at the lowered ice shelf, with the board extended and the amber LED lit](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-entry-arrival.png)

*At berth. The hull has cleared the threshold, the local ice has lowered, and the entry LED marks the landing.* [Phone view with the sound and lighting controls](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-phone-rig.png)

Drag the landing view to look around while the tender moves. Pan with right-drag or two fingers. Zoom with the wheel or pinch. **Reset view** brings back the route framing. [Boat Landing controls](blender/act1-blendstra/shallow-bay-review/viewer/README.md) · [Mouse and touch camera checks](blender/act1-blendstra/shallow-bay-review/viewer/evidence/camera-motion/receipt.json)

The proof shows the Ice Pressure preset applied across Bay F and an actual inward crossing with stereo sound. The recording ends with a separately captured docked view. [Crossing and sound proof](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-proof.mp4) · [Recording receipt](blender/act1-blendstra/shallow-bay-review/viewer/evidence/boat-landing-proof.json)

## The full room

![Full-room visitor view with the rear archive panorama, articulated coast and room controls at 01:06 in Act 1](qa/act1-vessel-in-room/show-66.jpg)

The full room shows eight archive zones, the fitted coast and eight scored ice scenes. Each bay has 100 independently addressable ice pieces. Visitors can walk the room, choose records, and tune the lighting, spatial sound and automation. The approved front film runs with the room show on the 30 fps clock. [Full-room cues and timing](qa/ACT1-INTEGRATED-CUES.md)

## Sound assignments

In **Full room → Ice**, choose a bay and piece, then select a clip under **Sound**. Use **Preview** to hear it from that position, or **Apply to bay** to assign it to that bay’s 100 pieces. Individual assignments can be adjusted afterward. The sound plays as the assigned piece starts moving. Enable headphone sound before previewing.

At **Boat Landing**, open **Sound & lighting** and choose a preset to try a different mix. Select **Apply across Bay F** to assign the preset's ice sounds to all 100 Bay F addresses for this browser. The three shoreline pieces play their assigned cues as they move on approach. The other 97 Bay F pieces keep their assignments for use in the full room. [Boat Landing controls and sound presets](blender/act1-blendstra/shallow-bay-review/viewer/README.md)

## Repository baseline

The integrated Act 1 and Boat Landing changes are recorded in PR #3. The earlier alongshore model and pre-integration `main` remain available on archive branches. The Site has its own version history. [Chronological review and release history](CHANGELOG.md) · [Review PR #3](https://github.com/SDarkVader/Installation-Brief/pull/3)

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
- [Browser source](dist/) contains the room app, controls, media, model pieces, vendor code and asset attribution. The two model parts join to the exact Antigravity GLB. The approved 32.6-second film keeps its original bytes and mapping.
- The frozen Antigravity room and the integrated editable file are separate Blender 5.2.3 models. The integrated file has 1,412 objects, including all 800 named ice meshes. [Frozen native source](blender/ANT-021_R0.8_AGY_Review_v01.blend) · [Integrated editable scene](https://github.com/SDarkVader/Installation-Brief/blob/dd3ecade5f672cacc9896bb7ad847a7b489fb44d/blender/ANT-021_Act1_Integrated_Editable.blend)
- [Boat Landing](blender/act1-blendstra/shallow-bay-review/README.md) describes the isolated shallow-bay scene, its deterministic conditions, and how to run and verify it offline.
- [Test evidence](qa/README.md) identifies the scope and revision of each receipt. The Act 1 report records the same-candidate playback, measured arrival, matched walls, phone-sized controls and remaining physical checks.
- [Regression suite](qa/README.md#automated-regression) runs on pull requests and pushes to `main`. Run the same suite locally with `node qa/run-regressions.mjs` on Node 24.
