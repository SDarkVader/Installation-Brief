# Boat Landing in the full room

Use **Boat Landing**, select **Bay 1 · A** through **Bay 8 · H**, then select **View landing** and **Approach**. Hold freezes the tender and the ice together. Back away retracts the board before the tender reverses, then restores the intact coast. Reset restores the bay immediately. Drag, zoom and resize the view from the same room.

The plan uses one 190.4 × 61.6 mm tender model at 56% scale on the fitted sea. The bow starts 20–30 mm from the nearest obstruction and reaches at least 95.2 mm behind the original shore at berth. The first 10–12 mm of movement uses independently tested open water while the selected ice drops. The rest of the route requires all 100 pieces to complete their measured descent. The existing rim stays in place, and a recessed interior tray receives the pieces beneath the coast. Seven boards seat against native ice and Bay E uses a small fitted seat inside the existing basin. [Exact layout and clearances](boat-landing-layout-exact.json)

## Act 1 timing

| Show time | Action |
| --- | --- |
| 01:06–01:14 | Bay F lowers and the tender enters along its centreline. |
| 01:14–01:16 | The board lowers to its measured seat. |
| 01:16–01:23 | The tender holds at berth. |
| 01:23–01:31 | The board retracts, then the tender reverses into the basin. |
| 01:31–01:35 | The ice returns to exact rest. |

The approved front film and separate Bay E water-entry cue retain their original timing. The normal ice score and individual inspection retain their established limits. Landing travel is a separate, surveyed digital path. The eight bay tests check all 800 addresses at 30 fps and use a conservative continuous swept envelope between samples. The physical loaded stroke, guide clearance and guarding need their own tests. [Timed test](verify-boat-landing-controller.mjs) · [Eight-scene travel](ACTUATOR-TESTS.md)

The recessed tray and revised concealed frames clear the modeled sweep. The inner liner retains its 99 original contact addresses, and the new travel adds zero contact addresses. The exact check preserves the native front bed, outer rim and water mesh. [Plunge well and frame proof](boat-landing-pocket-exact.json) · [Board and hull timing proof](boat-landing-timing-and-geometry.json)

Per-node power, colour and level use the same address as per-piece sound. A renderer-buffer test exercised a red override on F‑09‑02 while the other 799 stayed unchanged. [LED test](verify-ice-node-lighting.mjs)

The private Blendstra cutaway contains eight 29-second clips sampled from the same controller and 800 named ice meshes. Its private full-shell GLB companion retains the enclosed room. The browser remains the reference for interactive control, film and sound. [Private Blendstra review](https://blendstra.com/studio?workspace=wsp_816786f2f8ced68922a0d7b529616880cf8b6f22&project=02c6b8ba-3cc8-44cb-bfd1-7a80c6f4cb1e&version=95165f98-0aa2-4a75-9a7e-3f7cee36d721) · [Clip and source checksums](full-room-landing-blendstra/export-receipt.json) · [Bay F berth in room context](full-room-landing-blendstra/bay-f-room.png)

[Browser receipt](full-room-landing-browser/receipt.json) records Bay F in desktop Chromium and Bay B with emulated phone touch. The continuous desktop recording has 18 native frames from the software renderer, with capture gaps up to 5.57 seconds. Physical handset performance remains untested. [Bay F crossing](full-room-landing-browser/bay-f-continuous-landing.mp4) · [Bay B phone view](full-room-landing-browser/bay-b-touch-room.jpg)

Site version 6 serves the complete room from the owner-only root. All 33 authenticated route checks matched the uploaded bytes. All four signed-out checks returned 401. [Open the room](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site) · [Site receipt](full-room-landing-site.json)

[Proposal pricing](FULL-ROOM-LANDING-PRICING.md) · [API review and usage receipt](full-room-landing-api-review.json)

## Animation and screenshots

| View | Evidence |
| --- | --- |
| Bay F, intact start | ![Tender facing the intact Bay F coast](full-room-landing-browser/bay-f-continuous-landing-start.jpg) |
| Bay F, berth | ![Tender at berth in the lowered Bay F coast](full-room-landing-browser/bay-f-continuous-landing-berthed.jpg) |
| Bay B, landscape phone emulation | ![Bay B and its controls in landscape Chromium](full-room-landing-browser/bay-b-touch-room.jpg) |
| Bay F, Blendstra cutaway | ![Wide view of the fitted coast and room around the berth](full-room-landing-blendstra/bay-f-room.png) |

The browser animation shows one continuous run from intact ice to board deployment. The GIF plays at 2× and repeats captured frames between software-rendered updates. The eight 29-second Blendstra clips include approach, berth, withdrawal and restoration. [Preview GIF](full-room-landing-browser/bay-f-landing-preview.gif) · [Original recording](full-room-landing-browser/bay-f-continuous-landing.mp4) · [Private Blendstra animation](https://blendstra.com/studio?workspace=wsp_816786f2f8ced68922a0d7b529616880cf8b6f22&project=02c6b8ba-3cc8-44cb-bfd1-7a80c6f4cb1e&version=95165f98-0aa2-4a75-9a7e-3f7cee36d721)
