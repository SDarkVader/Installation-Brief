# ANT-021 R0.8 · A Place in Time

**A Place in Time** is a walkable Antarctic installation concept developed for a possible submission to the UK Antarctic Heritage Trust. In the illustrative 8 m × 8 m room, visitors move from the side entrance to an oak archive island and explore a shared Antarctic coast through expedition records, film, moving ice, light and spatial sound.

![Interior of the enclosed R0.8 room, with ceiling, carved walls, oak island and rear panorama](dist/renders/04_room_hero_wide_view.png)

*Enclosed-room design render. The current interactive visitor view below shows the integrated coast and controls.*

[Open the owner-only room](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site) · [Environment and interaction development](qa/COMPLETE-ENVIRONMENT.md)

## The show

The shared 20-minute show is the organising experience. **Orientation** establishes the coastline and brings up the ambient sound. In **Exploration**, different people can open records at the oak stations while the same horizon and room score continue. **Interconnection** brings footage, moving relief, the Perspex waterline and sound into shared cues. **Reflection** shifts the room toward warmer archive light. Across the four phases, eight scored ice scenes make the physical coast part of what the surrounding pictures and sound tell visitors.

[Act 1 timing and transitions](qa/ACT1-INTEGRATED-CUES.md) · [Recorded Act 1, 3:04](https://github.com/SDarkVader/Installation-Brief/blob/8bf3ec1c2e5e173811c2209ed563ecce8eb8ba0e/qa/act1-live-f60f9965/ANT-021_Act1_Live.mp4) · [Eight scored ice scenes](qa/ACTUATOR-TESTS.md)

The Act 1 recording documents the integrated show rehearsal. The live room includes the later eight-bay landing revision.

## The visitor experience

![Current interactive room viewed from the visitor camera](qa/full-room-visuals/visitor-room.jpg)

- **Arrive and explore.** Follow the side entrance around to the central oak island. From there, walk among the archive stations and choose standing, seated or child eye height. The rear panorama carries a continuous coastline, with a sharp peak in Bay E used as a landmark between the picture and tactile relief.
- **Read the archive together.** The eight A–H zones let visitors choose expedition photographs, scientific observations and film locally while the shared room sequence continues. Timed captions sit above the landscape. The front film keeps its approved mapping. Local video files can be selected from the console. [Records and credits](dist/trust-show-records.js) · [Show cues](qa/ACT1-INTEGRATED-CUES.md)
- **Watch the coast respond.** Eight scored scenes drive the vertical movement of 800 irregular ice pieces. In Boat Landing, a single tender approaches an intact face. The selected bay's 100 pieces lower to make space for the hull and board, then return as the tender withdraws. Bay F is the scored landing, and all bays are selectable. [Motion maths and tests](qa/ACTUATOR-TESTS.md) · [Current landing and animation proof](qa/FULL-ROOM-LANDING.md)
- **See and hear the room change.** Carved ice faces use concealed lighting to carry a diffuse white rim through cool blue toward a dark throat. The Perspex relief shows a changing waterline using clear, clouded white and blue finishes. The room console controls water, wall and room lighting, and independent colour and level on each ice piece. Positional audio from the library can be assigned to one piece or a whole bay. Lighting and sound runs can be recorded, edited, replayed and exported on the shared 30 fps clock. [Console and controls](qa/ROOM-CONSOLE.md) · [Lighting output and physical loop](qa/ROOM-CONTROL-PHYSICAL-LOOP.md)

| Current oak archive island | West ice recess study |
| --- | --- |
| ![Central oak island and archive display](qa/full-room-visuals/archive-island.jpg) | ![Visitor-height view of the West carved ice fissure](qa/act1-final-wall/west-3811-visitor-oblique.jpg) |
| **Perspex high-water study** | **Articulated coast study** |
| ![Perspex water wall in the room](qa/room-water/west-water-high.jpg) | ![Close view of the irregular ice relief](qa/previous-room-mainline/ice-oblique-f3991.png) |

[Guided arrival study](qa/act1-final-arrival/guided-arrival.mp4) · [Current full-room landing recording](qa/full-room-landing-browser/bay-f-continuous-landing.mp4) · [Eight private Blendstra animations](qa/FULL-ROOM-LANDING.md#animation-and-screenshots)

## More views of the enclosed installation

These R0.8 design studies show separate areas of the enclosure and the route between them.

| East and West oak stations | East carved-ice wall |
| --- | --- |
| ![East and West archive stations inside the enclosure](dist/renders/04_wooden_stations_east_west.png) | ![Interior view of the East E01 carved-ice wall](dist/renders/02_east_E01_carved_wall.png) |
| **Entrance and turn** | **Coast from the visitor side** |
| ![Plan of the entrance, turn and first view](dist/renders/01_entrance_clearance_plan.png) | ![Oblique visitor view of the tactile coastline](dist/renders/03_articulation_oblique_visitor.png) |

## UK Antarctic Heritage Trust brief

The Trust’s *Creative Coder / Freelancer* brief calls for a working 15–20 minute prototype for groups to test together in a room. It should use historic and contemporary media supplied by the Trust and make the room’s sound and images respond to what visitors do. The Trust wants the stories and controls to be accessible to a mixed audience, including people encountering Antarctic heritage for the first time. A desktop prototype can support development if it has an agreed route to room-scale testing.

The commission covers co-design with Trust staff, a design and delivery plan covering interactions and data, testing and feedback at agreed milestones, and editable, documented code. It also asks for material that can support funding and partner conversations, and advice on adapting the experience for other locations or platforms. The published freelance fee is **£5,000 including VAT**. The prototype is due **30 April 2027**.

The Trust asks for a quote covering costs, deliverables, timing, working arrangements and licensing terms, a demo or portfolio link, and a short cover letter. The application deadline is **17:00 GMT on 18 December 2026**, and the quote must remain valid for at least 30 days from that deadline. Proposed AI use on the commission requires agreement from the UKAHT project lead. [Official UKAHT brief and application](https://careers.ukaht.org/jobs/8775986-creative-coder-freelancer/0ce9648d-1095-48b9-8d42-14ee78cd7acc)

## Development and delivery

Early R0.1–R0.4 studies established circulation and sightlines. R0.5–R0.6 brought the walkable room, local archive choices and shared 20-minute score together. R0.7–R0.8 fitted the continuous coast, 800-piece relief, carved lighting recesses and Perspex water study. The current revision integrates the eight selectable landings into that environment and verifies the digital fit and cue timing. [Chronological development](CHANGELOG.md) · [Integrated Act 1 evidence](qa/ACT1-INTEGRATED-REVIEW.md)

The concept uses AI-assisted development. The software scope is costed separately from fabrication. Venue fit, installed lighting and sound, loaded motion and guarding require physical verification. [Installation brief](INSTALLATION_BRIEF.md) · [Pricing](qa/FULL-ROOM-LANDING-PRICING.md) · [Bench checks](qa/ACT1-FINAL-BENCH.md)

## Run and verify

Run `node server.mjs` and open `http://127.0.0.1:4174/` in a WebGL2 browser. The resizable control rail keeps the scene visible while editing on desktop and phone. Use `node qa/run-regressions.mjs` on Node 24 for the reproducible checks. [Browser source and assets](dist/) · [Test evidence](qa/README.md)
