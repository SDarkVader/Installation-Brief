# Boat Landing

The authored boat travels 0.305 m inward through a modelled opening in the display sill. At rest it starts completely outside the display. On arrival the stern clears the boundary and the board extends toward the ice shelf. The three high shoreline pieces F‑09‑00, F‑09‑01 and F‑09‑02 lower in sequence. The other 797 ice nodes hold their positions.

Use **Approach**, **Hold**, **Back away** or the distance slider. **Bay condition** samples either Sheltered passage or Strong wake on the same boat route. Holding a position freezes the geometry while you compare ice, brash and water responses. The amber entry LED responds locally. **Sound & lighting** opens the landing sound controls and local lighting desk. Native sound cues play on an inward driven crossing and arrival after you enable sound.

The scene stays on the left and the boat controls stay on the right in portrait, landscape and desktop layouts. Drag the divider, or focus it and press the left and right arrow keys, to resize the two panes. Double-click the divider to reset the width. If the expanded Sound & lighting controls exceed the available height, scroll within that part of the rail while the scene and the main boat controls stay in place.

Drag on the scene to orbit. Use right-drag or a two-finger drag to pan, and the mouse wheel or pinch to zoom. The boat keeps moving while you look around. **Reset view** restores the default framing.

## Boat sound presets

Enable headphone sound under **Sound & lighting** and select a preset. The three ambience loops and approach and arrival cues come from the installation library. **Apply across Bay F** assigns the preset's ice sound pattern to all 100 Bay F pieces in the current browser. Use **Full room → Ice** to preview or adjust any individual piece.

Run the scoped loopback server from the repository root.

```sh
node blender/act1-blendstra/shallow-bay-review/viewer/serve.mjs
```

Open http://127.0.0.1:4176/. A numeric argument selects a different port. The viewer loads only local assets and can run offline.

For static hosting, put the viewer entry files, landing rig files, GLB, authored model module and receipt together at the viewer mount. Copy `three.module.min.js`, `GLTFLoader.js` and `OrbitControls.js` into that mount's `vendor/` folder and `BufferGeometryUtils.js` into `utils/`. Keep `review-sound.js`, `room-lighting-desk.js`, `cell-sound-map.mjs`, `view-splitter.mjs`, `view-splitter.css`, `vtx-console.css` and `media-review/sound/` at the host root when mounting the viewer under `boat-landing/`.

Run the verification using Playwright and Chromium while the local server is running.

```sh
node blender/act1-blendstra/shallow-bay-review/viewer/verify-viewer.cjs http://127.0.0.1:4176/
```

The `evidence/` directory contains the desktop and phone-sized browser receipt, matching before and after screenshots, and views of the crossing and Sound & lighting controls.
