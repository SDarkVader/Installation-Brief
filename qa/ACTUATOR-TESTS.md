# Virtual actuator test

The room runs its 800 actuators in the browser. The same 30 fps clock advances the eight footage scenes and the linked lighting, Perspex waterline and sound. Single-node inspection can override one piece and restore the full field. This test uses the installed digital cliff and the production motion score.

## Timing and control logic

- The show uses elapsed seconds on a monotonic clock. Its zero-based frame is `floor(30 × t)`. The approved film keeps its native 24 fps and has `782 / 24 = 32.583333… s` per loop. At show rate, a scene starting at `T` with a film mark `m` waits `delay = (m − T mod D + D) mod D`, where `D` is the film duration. Scene motion then evaluates at `τ = max(0, t − T − delay)` inside that scene. The phase and roaming boundaries use the show clock independently of this wait. [Show scheduling](../dist/app.js)
- A bound master clip uses the clip’s playhead and the operator’s selected marker. The elapsed portion of the marked segment maps onto the authored motion duration. Each A–H archive remains independently selectable. During the show, a timed field owns those actuator positions. In a quiet interval an independent visitor cue can move its addressed bay. Holding a piece freezes the other positions during inspection. Releasing it restores the previously programmed pose, and the next show update samples the current clock. [Cue ownership and isolation](../dist/vertical-cells.js)
- For each scene, `energy` is the same eased pulse evaluated over the authored motion duration with its peak at the chosen time. The wall’s normalized level target is `min(1, baseLevel + 0.24 × energy)`. The wall approaches its target by `1 − exp(−5 × Δt)` per render update. Each scene also carries the tint, surge and highlighted Perspex finish. These settings are scenic interpretations. [Scene definitions](../dist/ice-performance.js)

| Scene | Scene start (show seconds) | Film mark (s) | Motion start (show seconds) | Motion duration (s) |
| --- | ---: | ---: | ---: | ---: |
| The coast in view | 0 | 0 | 0.000 | 21 |
| At the water’s edge | 120 | 3 | 133.333 | 24 |
| Between the floes | 180 | 7 | 202.500 | 26 |
| Light through the ice | 480 | 11 | 499.750 | 21 |
| Blue at the shore | 540 | 15 | 568.917 | 25 |
| The bright face | 900 | 19 | 931.333 | 24 |
| White over blue | 960 | 24 | 968.917 | 23 |
| A quieter coast | 1080 | 30 | 1105.250 | 24 |

## Motion and geometry

1. The cliff’s native triangles are clipped to 800 irregular plan polygons. For sites `a` and `b`, the points `p` nearer `a` lie on the half-plane `(b − a) · p ≤ (‖b‖² − ‖a‖²) / 2`. Intersecting these half-planes with the fitted coastline bounds forms each footprint. Each channel retains a vertex range and its source rest coordinates. A scene samples each polygon’s area centroid using `x = (cx − xmin)/(xmax − xmin)` and `z = (cz − zmin)/(zmax − zmin)` over the whole coast. [Cut geometry and adapter](../dist/vertical-cells.js)
2. Each scene adds and subtracts spatially weighted pulses. Set `u = clip(v, 0, 1)`, then `E(v) = 6u⁵ − 15u⁴ + 10u³`. For start `a`, rise `r`, hold `h` and fall `f`, `P(τ) = E((τ − a)/r) × [1 − E((τ − a − r − h)/f)]`. Shore contours use weights of the form `G(d, w) = exp(−(d/w)²)`. [Executable formulas for all eight scenes](../dist/ice-performance.js)
3. Clamp the signed scene sum to `[-1, +1]`. Multiply its negative side by 50 mm and its positive side by 35 mm. For example, the exact first-scene function at coast centre `(0.5, 0.5)` and `τ = 6 s` returns +25.147 mm. The native inspection range is −50 to +65 mm. The renderer transforms one world-vertical metre into mesh-local coordinates and adds `localVertical × offsetMetres` to every vertex of that piece’s original buffer. This preserves world X and Z and lets rest match the original floating-point coordinates exactly. [Limits and world-to-local translation](../dist/vertical-cells.js)
4. The overlap check uses the separating-axis theorem on the convex footprints. After the plan bounding-box check, it projects both footprints onto the normals of both polygons’ edges. A separating or shared axis has zero interior overlap within the numerical tolerance. With no horizontal translation, this topology test applies to every vertical pose. [Exact geometric checks](verify-actuator-field.mjs)

## Results

| Check | Result |
| --- | --- |
| Whole show | **Passed.** Checked 36,001 time samples across 20 minutes. All 800 pieces moved both up and down in each of the eight scenes. Every scene returned to the exact rest geometry. |
| Axis and travel | **Passed.** Travel ranged from −49.06 mm to +35.00 mm. Peak frame step was 1.33 mm at 30 fps. No measured X/Z drift. |
| Manual isolation | **Passed.** Checked both travel endpoints for every piece. In a hold test in each bay, one piece moved while the other 799 held. Releasing the hold restored the paused pose exactly. |
| Neighbour overlap | **Passed for the virtual model.** The projected interiors stayed separate. The largest height difference across a shared edge was 45.13 mm. Shared edges have zero nominal plan clearance. |
| Legacy status label | **Mismatch.** The diagnostic snapshot can label the original three-piece calving cue while the active show is running the full-field score. The position-buffer checks read the actual motion. |

[Exact frame, geometry and isolation receipt](actuator-field-test.json) · [Eight-scene baseline](eight-ice-scenes-exact.json) · [Room controls and mobile proof](ROOM-CONSOLE.md)

From the review branch, run `node qa/verify-actuator-field.mjs` for the production show-clock sweep and `node qa/verify-complete-room-ice.mjs '' /tmp/ant021-ice-isolation.json` for the all-node signed isolation and geometry checks. The virtual tests do not need board firmware; a future fitted rig will need separate loaded travel, clearance, stop and thermal measurements.
