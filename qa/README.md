# Review evidence

| Check | Evidence | Result |
| --- | --- | --- |
| 800 irregular ice pieces, vertical travel and source outline | [Exact GLB receipt](complete-room-ice-exact.json) | Passed. Every piece was exercised in both directions. The other 799 meshes held in every isolation check. |
| Fitted rear sea and moving brash | [Geometry receipt](articulated-sea-exact.json) | Passed. Water stays within the authored basin perimeter. The 12 original brash pieces follow the surface. |
| Wave shape and local response in software WebGL | [Rendered sea frames and receipts](current-sea/) | Passed scoped rendering and in-room control checks. Exhibition frame rate remains untested. |
| Archive and cue routing | [Show routing receipt](coast-show-routing.json) | Passed 14 record assignments, four starts, independence of visitor selections and bay-local response. This uses a logic rig. |
| Whole room and normal controls | [Earlier complete-room regression](previous-room-mainline/browser-qa.json) | Passed 12 groups on the preceding version. The new sea and archive changes have separate scoped checks above. |
| Approved front film | [Playback receipt](previous-room-mainline/complete-room-front-browser.json) | Passed native playback, seek, wrap and local replacement on the preceding version. The approved film and model hashes match. |
| Local launcher and video seeking | [HTTP smoke test](local-server-smoke.json) | Passed the room, manifest, records, GLB parts and MP4 byte-range responses. |
| Editable master and assets | [Blender open and hash receipt](native-blender.json) | Blender 5.2.3 LTS opened 612 objects at 30 fps with the approved screen object and packed assets. |
| Integrated Act 1 and physical acceptance | [Installation brief](../INSTALLATION_BRIEF.md) | Pending the uninterrupted synchronized run, installed sightlines, venue clearances, loaded motion, guarding, acoustic routing and fabrication checks. |

## Reproduce the geometry checks

Run `node qa/verify-articulated-sea.mjs` and `node qa/verify-complete-room-ice.mjs` from the root. They read the two bundled GLB parts and write fresh JSON receipts beside the scripts.

## Native source identity

- Blender master `5d4d880e340739859c784fbbab35cf8795f575b5825aa8bc9fab3add76ee585f`
- Concatenated Antigravity GLB `d28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1`
- Approved panorama MP4 `b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be`
