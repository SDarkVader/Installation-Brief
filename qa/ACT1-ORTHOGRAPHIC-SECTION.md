# Act 1 orthographic calving check

At **02:15.2**, E-08-06 moves down **50.0 mm** while the other 799 cell positions hold. Its lowest point in the cut remains **264.7 mm above** the fixed **0.860 m** water datum. The result verifies single-piece motion. The geometry at this time fails the water-entry requirement. [Section drawing](ACT1-Orthographic-Section-E-08-06.png) · [Mesh and cue receipt](act1-orthographic-section.json)

The section cuts the native cliff and the runtime triangle buffers at **world X 4.635807 m**, midway across E-08-06’s actual rendered vertices. The larger address polygon’s centre is X 4.622103 m. A cut at that centre misses this clipped piece. The main before/after plots have matched framing and equal depth and elevation scale. The local overlay magnifies both axes equally. The water reference comes from the native GLB surface. Dynamic scenic wave motion is outside the section.

## Water-entry feasibility at the current 50 mm limit

Bay E contains 79 source-backed cells and 21 already-submerged generated infills. Thirty-two source-backed cells have a rendered vertex in the **0.860–0.910 m** entry band. Twenty-seven still qualify when added seam skirts are excluded. Only **E-04-09** and **E-06-09** have native faces entirely above water at rest and a native vertex in that band. Their first source contacts occur after 3.23 mm and 1.07 mm of descent respectively. Their skirts already straddle the water datum, their tops remain well above it after a 50 mm descent, and the third nearest dry native face would take 67.14 mm to first contact.

| Scripted cell | Native face condition at rest | Current drop | First native contact against fixed datum |
|---|---|---:|---:|
| E-04-00 | Already straddles the waterline | 43 mm | Already in contact |
| E-08-06 | Lowest native vertex is Y 1.174629 m | 50 mm | 314.63 mm descent |
| E-07-08 | Lowest native vertex is Y 1.163515 m | 46 mm | 303.51 mm descent |

The two elevated scheduled pieces would need lower starting geometry or a different path to reach the water within the supported motion. Three clear entries require three distinct initially dry fragments that visibly cross the datum at separate times.

From the review folder, reproduce with `node qa/cut-act1-section.mjs` and then `python qa/plot-act1-section.py`. The receipt identifies the app revision, native GLB and exact production adapter and cue hashes.
