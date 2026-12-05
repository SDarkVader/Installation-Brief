# Act 1 vessel through the rear picture

The illustrative tender approaches inside the room’s rear panorama. Its picture comes from the eight native vessel meshes. The same hull emerges onto a rear projection extension, passes the Bay E seam and stops at the Bay F berth. All three stages use one signed route in metres and the same show clock. The authorized front picture retains its single approved film texture.

| Show time | Frame | Visible action |
| --- | ---: | --- |
| 00:38 | 1141 | The tender enters the rear picture to the right of the background painting’s ship. |
| 00:58 | 1741 | The vessel has advanced and appears larger on the same illustrated waterline. |
| 01:00–01:04.8 | 1801–1945 | The vessel image moves from the backdrop to a shallow rear extension, then reaches the basin waterline. |
| 01:06 | 1981 | The vessel crosses the Bay E seam at 0.220 m/s. Its extension and native relief halves coincide at X 4.470, Y 0.865, Z −6.860 m. |
| 01:23 | 2491 | The vessel stops at the F berth at X 4.860, Y 0.865, Z −6.860 m. |
| 03:05–03:10 | 5551–5701 | The berthed vessel fades out and the nearest brash drifts back. |

The fitted rear picture spans X 3.110–5.650 m, Y 1.245–1.735 m, at Z −7.216 m. The native basin is lower, at Y 0.860 m. The difference is represented by the visible rear-only depth passage before the two halves meet at the basin. At the seam the original width and length are 0.110 × 0.340 m at the registered Y 0.865 m waterline. The original clay and clear ice geometry leave 9.97 mm between the hull and the forwardmost stationary cliff envelope. Five of the original brash pieces are displaced at some point during the passage. The digital sweep retains a minimum 8.00 mm gap from the hull’s beam envelope to a conservative sphere enclosing each brash piece, including its wave tilt. These checks cover the simulated meshes and motion. Physical clearances require the installation’s own checks.

The protected front video is 1492 × 620 at 24 fps and uses SHA-256 `b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be`. The separate `act1-vessel-witness/` images record the earlier test chart. The integrated route is documented in `act1-vessel-exact.json`. Run `node qa/verify-act1-vessel.mjs` for the exact GLB geometry and swept checks. Run `node qa/verify-act1-vessel-in-room.cjs <loopback-origin>` for the actual integrated viewport at selected clock times.
