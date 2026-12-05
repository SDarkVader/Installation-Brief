# Act 1 · Blendstra cutaway

The full cutaway GLB keeps the 800 individually named ice pieces and the original room surfaces. The continuous ceiling, exterior fitted section and three cornice meshes are hidden in this review derivative. The native Blender master remains separate.

| Clip | Starts and scope |
| --- | --- |
| Act 1 | 00:00–03:04 of the production score. Exact 30 fps motion values with redundant flat keys removed. |
| Bay E | 01:38–01:58 excerpt, three 48 mm drops. |
| Opening coast | First 21 seconds, all 800 motion tracks. |
| Eight scenes | 00:00, 00:21.5, 00:46, 01:12.5, 01:34, 01:59.5, 02:24 and 02:47.5 in the reel. Sampled at 6 fps from the corresponding production motion scene. Half-second rest gaps separate scenes. |

The installation browser remains the reference for approved-film playback, the animated water shader, positional sound and interactive controls. The cutaway uses static room materials, including a lossless PNG re-encode of one WebP texture for prepared import.

The lightweight preview preserves the exact triangles of the visible room and all 800 motion tracks. It omits the duplicate opening clip, compacts hidden mesh data and uses textures up to 256 px, with two key colour textures up to 512 px. The full source and lightweight preview are separate files. The focused viewer variant keeps the fitted floor, front panorama surface, rear backdrop, basin and selected wall inserts around the complete articulated coast. It uses a simple blue ice material, and scene context is reduced for Blendstra. It retains the exact 184-second Act 1 track and a 3 fps eight-scene reel. The full Blender scene and original approved film remain separate.

## Coastline collapse review

The [private 38.4-second review](https://blendstra.com/studio?workspace=wsp_816786f2f8ced68922a0d7b529616880cf8b6f22&project=55fcc03e-9a11-40af-9415-11fcd42fad45&version=fa7254a7-4fb3-41be-a884-24abaab926a5) opens with the 800 cells at their high position. The front edge goes from +35 mm to −50 mm in the source motion, reaching its low point at 1.65 seconds. The same drop propagates toward the rear, where it reaches the low point at 2.95 seconds. Eight different motion patterns then play in shorter beats of 3–5 seconds. The review shows vertical travel at **3×** so the movement reads across the whole coast. The fixed water plane, floor and pictures remain in place. [Exact Act 1 animation](https://blendstra.com/studio?workspace=wsp_816786f2f8ced68922a0d7b529616880cf8b6f22&project=b790f217-c3f5-4ded-8712-2e9d1ff529ec&version=d3698cb3-70c8-429d-8056-7af2b79a0951)

Rebuild on the same runtime revision with Node.js, Python, NumPy and Pillow.

```sh
node blender/export-act1-ice.mjs /tmp/act1-stage --include-glb
node blender/act1-blendstra/export-reel.mjs /tmp/act1-stage
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-articulation.glb
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-preview.glb --lite
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-focus.glb --focus
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-reading-review.glb --readable
```
