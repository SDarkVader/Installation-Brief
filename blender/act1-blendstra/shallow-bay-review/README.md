# Boat Landing · Bay F

This illustrative review uses the existing 340 × 110 mm eight-mesh tender, the full 800-address coast and the fitted static sea. It models 82 mm of shallow water over a test bed with 57 mm draft and 25 mm minimum under-keel clearance. The depth is a test assumption. The source room, production show and approved front picture remain separate.

| Time | Position and response |
| --- | --- |
| 00:00.0, frame 0 | Hull centre (4.240, 0.865, −6.859) m. F-09-02 is 28.6 mm above the water. |
| 00:04.2, frame 126 | At X 4.450 m, Sheltered Passage leaves 25.9 mm visible. Strong Wake covers the cell by 7.0 mm. |
| 00:09.8, frame 294 | At X 4.730 m, the selected cell is covered by 8.4 mm in Sheltered Passage and 26.4 mm in Strong Wake. The strong wake and brash spread visibly farther. |
| 00:14.0, frame 420 | The tender reaches X 4.940 m. The cell stays lowered while the hull is near. Reversing the progress brings it back. |

The GLB contains two 14-second clips, **Sheltered Passage** and **Strong Wake**. The nominal entry advances 50 mm/s toward world +X. Apply the selected clip at `progress × 14 seconds`. Holds and reversals follow that same coordinate. The cell responds to the longitudinal distance from the nearest edge of the hull to the nearest edge of its footprint. Sheltered Passage has a nearby 37 mm flex. Strong Wake begins farther ahead and lowers the cell by 55 mm with a longer return falloff. Both states use the same vessel lane. The cell, shoreline ripple, wake and brash respond to position while 799 actuator addresses hold their baseline pose.

The [owner-only Site](https://ant-021-complete-room.tawnyzinnia4.chatgpt.site) opens on Boat Landing. Use **Approach**, **Hold** or **Back away**, and change the bay condition while holding to compare the same boat position. A single amber entry LED responds to position and condition with fixed camera exposure. **Full room** opens the installation and its eight-scene controls. [Browser checks](viewer/evidence/browser-receipt.json) · [Live asset checks](../../../qa/boat-landing-site.json)

The 30 fps check covers all 420 linearly interpolated intervals per state with swept hull bounds, exact cell bounds and full enclosing brash radii. Minimum simulated clearances are 11.68 mm to the selected cell, 11.49 mm to the other cells and 8.00 mm to loose brash. Maximum total brash displacement is approximately 116 mm sheltered and 136 mm strong, including the displacement needed to clear the beam. These figures describe the digital model.

Start with the 49° **Shallow Bay · visitor oblique** camera, then use the 48° **Shallow Bay · waterline detail** camera to inspect the opening, low brash and the tender. World positions and the per-state touchpoints are in `receipt.json`. The Khronos result is in `glb-validation.json`.

Rebuild using Node.js, Python and NumPy. Point the script at the native GLB if it is outside the default export location.

```sh
python build-shallow-bay.py --native /path/to/ant021-source.glb
node verify-shallow-bay.mjs /path/to/ant021-source.glb
node viewer/serve.mjs
```

Open `http://127.0.0.1:4176/` for the local viewer. The geometry verifier compares against `../act1-focus.glb`, rebuilt with the parent README's `--focus` command.
