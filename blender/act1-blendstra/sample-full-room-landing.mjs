// Sample exact browser motion and board geometry at 30 fps for the portable GLB.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import * as THREE from '../../dist/vendor/three.module.min.js';
import {LANDING_LAYOUT} from '../../dist/boat-landing-layout.js';
import {LANDING_SHOW, sampleBoatLanding} from '../../dist/boat-landing.js';
import {createBoatLandingVessel} from '../../dist/boat-landing-vessel.js';
import {fitLandingPocket} from '../../dist/boat-landing-pocket.js';

const [sourcePath, destination] = process.argv.slice(2);
if (!destination) throw new Error('Usage: node sample-full-room-landing.mjs ORIGINAL.glb OUTPUT.json');
const fps = 30;
const duration = LANDING_SHOW.end - LANDING_SHOW.start;
const raw = await readFile(sourcePath);
const source = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)));
const root = new THREE.Group();
const instances = source.nodes.map(node => {
  const object = node.mesh === undefined ? new THREE.Group() : new THREE.Mesh();
  object.name = node.name;
  if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
  if (node.translation) object.position.fromArray(node.translation);
  if (node.rotation) object.quaternion.fromArray(node.rotation);
  if (node.scale) object.scale.fromArray(node.scale);
  return object;
});
source.nodes.forEach((node, i) => {
  if (node.children?.length) instances[i].add(...node.children.map(child => instances[child]));
});
root.add(...source.scenes[source.scene ?? 0].nodes.map(i => instances[i]));
const nativePocketParts = source.nodes.filter(node =>
  node.name === 'Act1_Water_Basin' || /^Act1_[A-H]_Frame$/.test(node.name));
const attributes = {POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv'};
function loadAccessor(index) {
  const accessor = source.accessors[index];
  const view = source.bufferViews[accessor.bufferView];
  const offset = raw.byteOffset + 28 + raw.readUInt32LE(12) + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const array = {5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array}[accessor.componentType];
  const width = {SCALAR: 1, VEC2: 2, VEC3: 3}[accessor.type];
  assert.ok(!view.byteStride && view.buffer === 0);
  return new THREE.BufferAttribute(new array(raw.buffer, offset, accessor.count * width).slice(), width);
}
const oldGeometry = new Map();
for (const node of nativePocketParts) {
  const [primitive] = source.meshes[node.mesh].primitives;
  const part = root.getObjectByName(node.name);
  for (const [semantic, key] of Object.entries(attributes)) {
    if (Object.hasOwn(primitive.attributes, semantic)) part.geometry.setAttribute(key, loadAccessor(primitive.attributes[semantic]));
  }
  if (primitive.indices !== undefined) part.geometry.setIndex(loadAccessor(primitive.indices));
  oldGeometry.set(part, part.geometry);
}
const pocket = fitLandingPocket(THREE, {root, layout: LANDING_LAYOUT});
assert.ok(pocket.fitted);
const pocketParts = [...oldGeometry].filter(([part, geometry]) => part.geometry !== geometry)
  .map(([part]) => ({
    name: part.name,
    attributes: Object.fromEntries(Object.entries(attributes).flatMap(([semantic, key]) => {
      const attribute = part.geometry.getAttribute(key);
      return attribute ? [[semantic, {width: attribute.itemSize, values: [...attribute.array]}]] : [];
    })),
    indices: part.geometry.index ? [...part.geometry.index.array] : null,
  }));

const native = root.getObjectByName('Relief vessel aperture');
assert.equal(native.parent, root);
const nativeNames = native.children.map(part => part.name);
const floats = [...new Set(Object.values(LANDING_LAYOUT).flatMap(layout => Object.keys(layout.brash ?? {})))];
assert.ok(floats.every(name => root.getObjectByName(name)));

const vessel = createBoatLandingVessel(THREE, {root});
assert.equal(vessel.status().meshCount, nativeNames.length);
const hinge = root.getObjectByName('Landing board · captive bow hinge');
assert.ok(hinge);
const [bed] = hinge.children;
assert.ok(bed.children.length > 0);
function boardPart(part) {
  const geometry = part.geometry;
  return {
    name: part.name,
    position: part.position.toArray(),
    rotation: part.quaternion.toArray(),
    scale: part.scale.toArray(),
    vertices: [...geometry.attributes.position.array],
    normals: [...geometry.attributes.normal.array],
    indices: geometry.index ? [...geometry.index.array] : Array.from({length: geometry.attributes.position.count}, (_, i) => i),
    finish: {
      colour: part.material.color.toArray(),
      roughness: part.material.roughness,
      metalness: part.material.metalness,
    },
  };
}
const boardParts = bed.children.map(boardPart);
const pins = hinge.children.slice(1);
const shoes = root.getObjectByName('Landing board · fixed bow hinge shoes');
assert.equal(shoes.children.length, 2);
assert.equal(pins.length, 2);

const seat = root.getObjectByName('Landing E · fitted ice seat');
const keys = ['position', 'rotation', 'scale', 'boardPosition', 'boardRotation', 'boardVisible', 'mountPosition', 'mountVisible', 'seatVisible'];
const sampleReceipt = ['boat-landing.js', 'boat-landing-layout.js', 'boat-landing-vessel.js', 'boat-landing-pocket.js'];
const sources = {};
for (const name of sampleReceipt) {
  const bytes = await readFile(new URL(`../../dist/${name}`, import.meta.url));
  sources[name] = createHash('sha256').update(bytes).digest('hex');
}
const clips = Object.entries(LANDING_LAYOUT).map(([bay, layout]) => {
  const ids = Object.keys(layout.drops);
  assert.equal(ids.length, 100);
  assert.ok(ids.every(id => id.startsWith(`${bay}-`)));
  const frames = [];
  let boardScale = null;
  let pinTranslations = null;
  let shoeTranslations = null;
  for (let frame = 0; frame <= duration * fps; frame++) {
    const pose = sampleBoatLanding(LANDING_LAYOUT, bay, frame / fps);
    vessel.update(pose);
    if (hinge.visible) {
      boardScale = bed.scale.toArray();
      pinTranslations = pins.map(pin => pin.position.toArray());
      shoeTranslations = shoes.children.map(shoe => shoe.position.toArray());
    }
    frames.push({
      position: native.position.toArray(), rotation: native.quaternion.toArray(),
      scale: native.visible ? native.scale.toArray() : [0, 0, 0], boardPosition: hinge.position.toArray(),
      boardRotation: hinge.quaternion.toArray(), boardVisible: hinge.visible,
      mountPosition: shoes.position.toArray(), mountVisible: shoes.visible,
      seatVisible: Boolean(vessel.status().seat?.fittedInsertVisible),
      brash: floats.map(name => root.getObjectByName(name).position.toArray()),
      offsets: ids.map(id => pose.offsets.get(id)),
    });
  }
  assert.ok(boardScale, `Bay ${bay} never deployed a boarding board`);
  assert.equal(frames[0].boardVisible, false);
  assert.equal(frames.at(-1).boardVisible, false);
  assert.ok(frames[0].offsets.every(value => value === 0));
  assert.deepEqual(frames[0].offsets, frames.at(-1).offsets);
  assert.deepEqual(frames[0].position, frames.at(-1).position);
  const visible = frames.findIndex(frame => frame.boardVisible);
  const mountsVisible = frames.findIndex(frame => frame.mountVisible);
  for (const frame of frames.slice(0, mountsVisible)) frame.mountPosition = frames[mountsVisible].mountPosition;
  // Match the first real pose during hidden frames instead of leaking a GLB
  // initial transform from the previous bay into an animated board.
  for (const frame of frames.slice(0, visible)) {
    frame.boardPosition = frames[visible].boardPosition;
    frame.boardRotation = frames[visible].boardRotation;
  }
  const tracks = Object.fromEntries(keys.map(key => [key, frames.map(frame => frame[key])]));
  tracks.offsets = frames.map(frame => frame.offsets);
  tracks.brash = frames.map(frame => frame.brash);
  return {bay, ids, name: `Bay ${bay} · tender round trip`, boardScale, pinTranslations, shoeTranslations, seat: layout.seat, tracks};
});
assert.deepEqual(clips.map(clip => clip.bay), [...'ABCDEFGH']);
await writeFile(destination, JSON.stringify({fps, duration, sources, nativeNames, boardParts, pins: pins.map(boardPart), bedPosition: bed.position.toArray(), shoes: shoes.children.map(boardPart),
  pocket, pocketParts,
  seatPart: seat && boardPart(seat), floats, clips}));
