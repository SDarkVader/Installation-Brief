# Act 1 · Blendstra cutaway

The full companion cutaway GLB keeps the 800 individually named ice pieces and the original room surfaces. The continuous ceiling, exterior fitted section and three cornice meshes are hidden in this review derivative. The native Blender master remains separate. The following table lists clips in the companion file.

| Clip | Starts and scope |
| --- | --- |
| Act 1 | 00:00–03:04 of the production score. Exact 30 fps motion values with redundant flat keys removed. |
| Bay E | 01:38–01:58 excerpt, three 48 mm drops. |
| Opening coast | First 21 seconds, all 800 motion tracks. |
| Eight scenes | 00:00, 00:21.5, 00:46, 01:12.5, 01:34, 01:59.5, 02:24 and 02:47.5 in the reel. Sampled at 6 fps from the corresponding production motion scene. Half-second rest gaps separate scenes. |

The installation browser remains the reference for approved-film playback, the animated water shader, positional sound and interactive controls. The cutaway uses static room materials, including a lossless PNG re-encode of one WebP texture for prepared import.

The focused Blendstra preview saved at 20:52:38 UTC on 5 December 2026 keeps the fitted floor, front panorama surface, rear backdrop, basin and selected wall inserts around the articulated coast. It plays two clips. Both address all 800 pieces: the exact 184-second Act 1 track and a 191.5-second eight-scene reel sampled at 3 fps. The companion file has the four clips above. [Exact Act 1 preview](https://blendstra.com/studio?workspace=wsp_816786f2f8ced68922a0d7b529616880cf8b6f22&project=b790f217-c3f5-4ded-8712-2e9d1ff529ec&version=d3698cb3-70c8-429d-8056-7af2b79a0951)

## Coastline collapse review

The separate 38.4-second review was saved at 21:19:06 UTC. Its first playback frame starts all 800 cells high. A newly authored collapse uses nominal travel limits of +35 mm and −50 mm, reaches the low point at the shore after 1.65 seconds and propagates to the rear after 2.95 seconds. Eight different motion patterns then play in 3–5-second beats. Displayed travel is **3× illustrative** (+105 mm and −150 mm). The exaggerated low pose exposes some ice tips below the basin edge. [Coast collapse review](https://blendstra.com/studio?workspace=wsp_816786f2f8ced68922a0d7b529616880cf8b6f22&project=55fcc03e-9a11-40af-9415-11fcd42fad45&version=fa7254a7-4fb3-41be-a884-24abaab926a5)

Rebuild on the same runtime revision with Node.js, Python, NumPy and Pillow.

```sh
node blender/export-act1-ice.mjs /tmp/act1-stage --include-glb
node blender/act1-blendstra/export-reel.mjs /tmp/act1-stage
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-articulation.glb
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-preview.glb --lite
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-focus.glb --focus
python blender/act1-blendstra/compose-review.py /tmp/act1-stage /tmp/act1-reading-review.glb --readable
```
