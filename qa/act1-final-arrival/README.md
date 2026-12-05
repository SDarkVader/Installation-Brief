# Guided arrival · measured plan

[Continuous outside-to-inside walk](guided-arrival.mp4) from the current integrated capture. The visitor pane follows one trusted Arrival Walk action. All 153 delivered frames decode and the largest native frame gap in this interval was 31 ms. [Capture and crop receipt](walk-capture.json)

The five-second guided app route travels 3.910 m at a 1.58 m eye height. The [annotated plan](arrival-signed-plan.png) and [signed crosscut receipt](signed-route.json) trace the same camera curve and timing. The receipt records 601 stations and 175,033 projected obstacle triangles over a 1 mm–2.10 m height band. Left offsets are negative and right offsets positive relative to the direction of travel.

| Measurement | Digital result |
| --- | ---: |
| Clear width at the original jamb plane | 1.300 m |
| Tightest crosscut normal to the path after the jambs | 1.517 m from the left jamb to the rear spine |
| Shortest distance between the separate toe and opposite jamb footprints | 1.480 m |
| Smallest clear diameter centred on the camera in the modelled interior | 0.916 m at the island end point |
| Camera-centre overlaps with projected obstacles | 0 across all 601 samples |

The fitted floor supports every sampled point inside the portal. The 167 unsupported samples lie on the exterior approach outside the fitted model. The plan measures the model and the guided camera path. Survey the exterior floor, venue clear widths and accessible turning space before fit-out. The centred clearance belongs to this camera line and is reported alongside the edge-to-edge dimensions.

From the repository root, run `node qa/act1-final-arrival/export-route.mjs /path/to/scratch/arrival` and then `python qa/act1-final-arrival/measure-route.py --input-prefix /path/to/scratch/arrival --output /path/to/proof`. Use `node qa/verify-room-dimensions.mjs` to reproduce the toe-to-jamb comparison.
