# Complete Room Boat Landing browser verification

The receipt records response hashes from the room actually loaded by Chromium. The desktop capture and phone result identify their own source versions. The earlier desktop interaction pass used a previous concealed frame trim and is retained as `desktopPriorRuntime` if the capture binds a different release.

- Desktop Bay F used the visible Boat Landing controls. The forward route crossed the basin's front plane. The eight-part tender reached the berth and unfolded its board against the selected ice step. The selected 100 ice surfaces lowered, with another 700 held. A separate desktop pass verified camera orbit, drawer resizing, Hold, Back away, Reset and an LED edit isolated to F‑09‑02.
- Chromium's Pixel 7 profile used browser-native one-finger touch. The viewpoint moved during the Bay B approach. The selected 100 pieces lowered, with 700 held, and the bay returned to its original geometry. The control rail remained next to the scene at 390 × 664 and 664 × 390 CSS pixels. The JPEG records the final landscape state.
- The MP4 uses real Chrome screencast timestamps retained without frame interpolation. The stills are browser captures taken before Approach and after the board has reached the berth. Browser audio was muted for this capture. The receipt records the actual software renderer and gaps between native frames. Hardware GPU performance, physical Android touch, and installed actuator and speaker outputs remain unverified.

Run the review server from this candidate and pass its local URL to the harness.

```sh
PORT=4209 node server.mjs
```

```sh
ANT021_LANDING_STILLS=1 node qa/verify-full-room-landing-browser.cjs http://127.0.0.1:4209/
```
