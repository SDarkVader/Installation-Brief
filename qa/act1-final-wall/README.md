# West wall · native frame 3811

[Lights on](west-3811-on.jpg) and [lights off](west-3811-off.jpg) use the saved West camera at native frame 3811, 127 seconds at 30 fps. Blender 5.2.3 LTS rendered the frozen Antigravity source in Cycles CPU at AgX +0.14 EV. The off plate disables the 13 West emitters and the West material’s continuous frost emission. The paired views retain all eight main scenic fixtures at their original transforms, aim, colour and level. [Render receipt](receipt.json)

[Neutral diagnostic](west-3811-neutral.jpg) keeps that camera and exposure under a neutral key and fill. The [native visitor oblique](west-3811-visitor-oblique.jpg) uses the scored lighting. The white rim, blue inner faces and tapered recess are visible. The scored shots retain discrete bright blue patches inside the recess, so the evenness of the intended diffuse wash remains open.

The render imports all 12 current Perspex meshes and fixes the illustrative waterline at 1.182 m. The clear, clouded white and blue layers are true copies of the current web geometry. The Blender optical materials approximate the WebGL shading. The [matched low and high water views](../room-water/README.md) record the browser treatment through its range.

The digital dimension check measured the West cassette at a maximum 90.000 mm from the review datum. The layered Perspex measured up to 60.476 mm from the native shell and 90.077 mm from the review datum. These sampled dimensions are within the 95 mm study limit. The corresponding 1.536 m cut in the same GLB measures 198.989 mm from lip to visible throat. [Fresh dimensions](dimensions.json) · [Dimensioned cut](../west-light/west-section-1p536m.png)

Native West geometry blocked all 416 sampled rays to the centres of the 13 emitters across four visitor positions and eight heights from 1.15–1.70 m. Actual emitter extent, reflected glare, optical diffusion and fabrication tolerances require physical verification. The render process verified the source file hash before and after the work.

Reproduce with `node qa/act1-final-wall/export-perspex.mjs dist /path/to/perspex.json`, then run the Blender script in background with a separate output folder. Use `node qa/verify-room-dimensions.mjs` for the digital fit. [Native render script](render-native.py)
