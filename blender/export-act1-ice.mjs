import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as THREE from '../dist/vendor/three.module.min.js';
import { connectAgyVerticalCells } from '../dist/vertical-cells.js';
import { ICE_SCENES, icePerformanceAt } from '../dist/ice-performance.js';
import { ACT1_WATER_CAP, ACT1_WATER_RELEASES, act1WaterEntryAt } from '../dist/act1-water-entry.js';

const [directory, option] = process.argv.slice(2);
assert.ok(directory && (!option || option === '--include-glb'), 'Usage: node blender/export-act1-ice.mjs OUTPUT_DIR [--include-glb]');
const out = resolve(directory);
const dist = new URL('../dist/', import.meta.url);
const provenanceFiles = ['app.js', 'ice-performance.js', 'vertical-cells.js', 'act1-water-entry.js'];
const sourceFiles = ['ant021-model.00.bin', 'ant021-model.01.bin', ...provenanceFiles];
const bytes = Object.fromEntries(await Promise.all(sourceFiles.map(async name => [name, await readFile(new URL(name, dist))])));
const source = Buffer.concat(sourceFiles.slice(0, 2).map(name => bytes[name]));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const sourceHash = sha256(source);
assert.equal(sourceHash, 'd28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1');
assert.equal(source.readUInt32LE(0), 0x46546c67);
assert.equal(source.readUInt32LE(8), source.length);

const jsonLength = source.readUInt32LE(12);
const gltf = JSON.parse(source.subarray(20, 20 + jsonLength));
const cliffIndex = gltf.nodes.findIndex(node => node.name === 'Act1_Stationary_Ice_Cliff');
const primitiveList = gltf.meshes[gltf.nodes[cliffIndex].mesh].primitives;
assert.equal(primitiveList.length, 1);
const [primitive] = primitiveList;

function attribute(index) {
  const entry = gltf.accessors[index];
  const view = gltf.bufferViews[entry.bufferView];
  const itemSize = { SCALAR: 1, VEC3: 3 }[entry.type];
  const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[entry.componentType];
  assert.ok(Type && itemSize && !view.byteStride && !entry.sparse && view.buffer === 0);
  const offset = 28 + jsonLength + (view.byteOffset ?? 0) + (entry.byteOffset ?? 0);
  const data = new Type(source.buffer, source.byteOffset + offset, itemSize * entry.count);
  return new THREE.BufferAttribute(data.slice(), itemSize);
}

const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', attribute(primitive.attributes.POSITION));
geometry.setAttribute('normal', attribute(primitive.attributes.NORMAL));
geometry.setIndex(attribute(primitive.indices));
const cliff = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial());
const parents = new Map(gltf.nodes.flatMap((node, index) => (node.children ?? []).map(child => [child, index])));
const path = [];
for (let nodeIndex = cliffIndex; nodeIndex !== undefined; nodeIndex = parents.get(nodeIndex)) path.unshift(nodeIndex);
assert.ok(gltf.scenes[gltf.scene ?? 0].nodes.includes(path[0]));
const root = new THREE.Group();
let parent = root;
for (const nodeIndex of path) {
  const node = gltf.nodes[nodeIndex];
  const object = nodeIndex === cliffIndex ? cliff : new THREE.Group();
  object.name = node.name;
  if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
  else {
    object.position.fromArray(node.translation ?? [0, 0, 0]);
    object.quaternion.fromArray(node.rotation ?? [0, 0, 0, 1]);
    object.scale.fromArray(node.scale ?? [1, 1, 1]);
  }
  parent.add(object);
  parent = object;
}
root.updateMatrixWorld(true);

const grid = connectAgyVerticalCells(THREE, root, { waterEntryCaps: true });
const rest = grid.status();
assert.equal(rest.cellCount, 800);
assert.deepEqual(rest.bays, Object.fromEntries([...'ABCDEFGH'].map(bay => [bay, 100])));
assert.deepEqual(rest.waterEntryCapIds, ACT1_WATER_RELEASES.map(release => release.id));

const point = new THREE.Vector3();
const normal = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();
const meshData = [];
let vertexCursor = 0;
const cells = rest.cells.map(cell => {
  assert.ok(grid.setSolo(cell.id), cell.id);
  const visible = grid.group.children.filter(mesh => mesh.visible);
  assert.equal(visible.length, 1);
  const [mesh] = visible;
  const { start, count } = mesh.geometry.drawRange;
  assert.ok(count >= 3 && count % 3 === 0, cell.id);
  assert.equal(grid.hitCell({ object: mesh, face: { a: start } }), cell.id);
  assert.equal(grid.hitCell({ object: mesh, face: { a: start + count - 1 } }), cell.id);
  const position = mesh.geometry.getAttribute('position');
  const normals = mesh.geometry.getAttribute('normal');
  const uv = mesh.geometry.getAttribute('uv');
  const rgb = mesh.geometry.getAttribute('color');
  const data = new Float32Array(count * 11);
  const bounds = { low: Infinity, high: -Infinity };
  normalMatrix.getNormalMatrix(mesh.matrixWorld);
  for (let index = start; index < start + count; index++) {
    point.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
    normal.fromBufferAttribute(normals, index).applyNormalMatrix(normalMatrix);
    data.set([point.x, -point.z, point.y, normal.x, -normal.z, normal.y,
      uv.getX(index), uv.getY(index), rgb.getX(index), rgb.getY(index), rgb.getZ(index)], (index - start) * 11);
    bounds.low = Math.min(bounds.low, point.y);
    bounds.high = Math.max(bounds.high, point.y);
  }
  assert.ok(data.every(Number.isFinite), cell.id);
  meshData.push(Buffer.from(data.buffer));
  const startVertex = vertexCursor;
  vertexCursor += count;
  return { id: cell.id, bay: cell.bay, cap: cell.waterEntryCap, startsAt: startVertex, count,
    origin: [cell.center[0], -cell.center[2], 0], restBoundsZ: bounds };
});
grid.setSolo(null);

const fps = 30;
const endSecond = 184;
const samples = endSecond * fps + 1;
const motion = new Float32Array(samples * cells.length);
const capLight = new Float32Array(samples * ACT1_WATER_RELEASES.length * 4);
const app = bytes['app.js'].toString('utf8');
const clockStart = app.indexOf('\nfunction scoreTime() {');
const clockEnd = app.indexOf('\nconst showJournal', clockStart);
assert.ok(clockStart > 0 && clockEnd > clockStart, 'Production score function is unavailable.');
const scoreTime = new Function('ICE_SCENES', 'filmLength', 'state',
  `${app.slice(clockStart, clockEnd)}\nreturn scoreTime();`);
const state = { followShow: true, showTime: 0 };
const black = [0, 0, 0, 0];
const linearColour = new THREE.Color();
const act1CapMin = new Map();
let fullFieldFrames = 0;

for (let frame = 0; frame < samples; frame++) {
  state.showTime = frame / fps;
  const performance = icePerformanceAt(scoreTime(ICE_SCENES, 782 / 24, state));
  const entry = act1WaterEntryAt(state.showTime);
  grid.update({ elapsed: state.showTime, epoch: 0 }, entry?.cues ?? [],
    !entry && performance.active ? performance.offsetAt : undefined);
  const status = grid.status();
  if (!entry && status.movedCount === 800) fullFieldFrames++;
  if (entry) {
    assert.ok(status.movedCount <= 1, `More than one moving cap at ${frame}`);
    assert.ok(status.offsets.every(([id, value]) => value === 0 || id === entry.activeId));
    for (const [index, release] of ACT1_WATER_RELEASES.entries()) {
      const spot = entry.lights.find(light => light.id === release.id);
      if (spot) linearColour.set(spot.colour);
      capLight.set(spot ? [linearColour.r, linearColour.g, linearColour.b, spot.intensity] : black,
        (frame * ACT1_WATER_RELEASES.length + index) * 4);
    }
  }
  for (const [index, [id, offset]] of status.offsets.entries()) {
    assert.equal(id, cells[index].id);
    motion[frame * cells.length + index] = offset;
    if (cells[index].cap) act1CapMin.set(id, Math.min(offset, act1CapMin.get(id) ?? 0));
  }
}
assert.ok(fullFieldFrames > 0);
for (const release of ACT1_WATER_RELEASES) {
  const cap = cells.find(cell => cell.id === release.id);
  const offset = act1CapMin.get(cap.id);
  assert.equal(offset, release.height);
  assert.ok(cap.restBoundsZ.low > ACT1_WATER_CAP.datum && cap.restBoundsZ.high + offset < ACT1_WATER_CAP.datum);
}
assert.ok(motion.subarray(-cells.length).every(value => value === 0));

const metadata = { schema: 1, fps, samples, endSecond, blenderFirstFrame: 1, cellCount: cells.length,
  sourceNativeSha256: '5d4d880e340739859c784fbbab35cf8795f575b5825aa8bc9fab3add76ee585f',
  sourceGlbSha256: sourceHash, runtimeSha256: Object.fromEntries(provenanceFiles.map(name => [name, sha256(bytes[name])])),
  vertexCursor, fullFieldFrames, waterDatumM: ACT1_WATER_CAP.datum,
  releases: ACT1_WATER_RELEASES.map(({ id, second, contactSecond, coveredSecond, returnSecond, height }) =>
    ({ id, second, contactSecond, coveredSecond, returnSecond, height })), cells };
await mkdir(out, { recursive: true });
await Promise.all([
  writeFile(resolve(out, 'act1-ice.json'), JSON.stringify(metadata)),
  writeFile(resolve(out, 'act1-ice-mesh.f32'), Buffer.concat(meshData)),
  writeFile(resolve(out, 'act1-ice-motion.f32'), Buffer.from(motion.buffer)),
  writeFile(resolve(out, 'act1-ice-caps.f32'), Buffer.from(capLight.buffer)),
  ...(option ? [writeFile(resolve(out, 'ant021-source.glb'), source)] : []),
]);
console.log(JSON.stringify({ cells: cells.length, samples, triangles: vertexCursor / 3,
  sourceHash, endSecond, fullFieldFrames, capMinM: Object.fromEntries(act1CapMin), directory: out }, null, 2));
