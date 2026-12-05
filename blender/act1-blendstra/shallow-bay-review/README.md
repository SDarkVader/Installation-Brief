# Boat Landing · Bay F

The tender enters the exhibit from the viewer side and steers straight into Bay F at X 4.740 m, toward negative Z. The review asset scales the exact eight-piece native shape to 56%, making it 190.4 × 61.6 mm. The fitted basin has about 231 mm of useful fore-to-aft depth and a continuous front sill. The review uses a 142 mm entrance cut, a short shallow-water approach, and a low ice shelf to fit the full inward path. The original basin and full-size 340 × 110 mm tender remain in the production source.

| Clip time | Boat and ice |
| --- | --- |
| 00:00 | The bow begins 88.8 mm outside the front plane. Three selected pieces stand 46–56 mm above the water. |
| 00:04.08 | The bow reaches the opening. |
| 00:09.8, frame 294 | The bow advances toward the low landing. Strong Wake has already lowered F-09-02 by 26.7 mm, with a wider visible wake and more loose brash movement. |
| 00:12.82 | The stern crosses the opening and the whole hull is inside. |
| 00:12.88–00:14.00 | The short board extends from the bow toward the low ice shelf. |
| 00:14.00, frame 420 | The hull stops at (4.740, 0.865, −6.815) m, with its nose 4.80 mm from the shelf. All three landing pieces form a low step. |

**Sheltered Passage** and **Strong Wake** both run for 14 seconds on the same lane. Apply the chosen animation at `progress × 14 seconds`. As the bow closes on each address, F-09-00, F-09-01 and F-09-02 lower in sequence. Strong Wake begins the sequence farther ahead and lowers the pieces farther. The other 797 addresses retain their fitted positions. The review board leaves a 2.0 mm separation from the bow and a 0.3 mm separation just above the shelf.

| Model clearance | Minimum |
| --- | ---: |
| Hull to bed over the declared 63 mm depth | 33.28 mm |
| Hull to either retained front sill edge | 40.20 mm |
| Hull to nearest moving landing ice | 15.43 mm |
| Hull to held ice | 16.28 mm |
| Hull to loose brash | 9.00 mm |
| Hull to landing shelf | 4.80 mm |

The digital checks include all 420 linearly interpolated intervals in each state. The 29.72 mm draft, modeled depth and clearance figures apply to this illustrative study. The verification also confirms matching vertex and index bytes for all 800 coast meshes, the main static sea, and all eight native vessel meshes. The 48° **Boat Landing · visitor oblique** and 51° **Boat Landing · waterline detail** cameras frame the route. `receipt.json` records the camera coordinates, pose keys and geometry. `geometry-validation.json` and `glb-validation.json` contain the saved-file checks.

Rebuild with Node.js, Python and NumPy. Point the script at the original native GLB if it is in another directory.

```sh
python build-shallow-bay.py --native /path/to/ant021-source.glb
node verify-shallow-bay.mjs /path/to/ant021-source.glb
```

The [alongshore archive branch](https://github.com/SDarkVader/Installation-Brief/tree/archive/boat-landing-alongshore-306ae97/blender/act1-blendstra/shallow-bay-review) preserves the earlier model and all of its receipts. [Browser launch and verification](viewer/README.md)
