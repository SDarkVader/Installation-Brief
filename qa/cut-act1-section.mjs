import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { AGY_ICE_TRAVEL, connectAgyVerticalCells } from '../dist/vertical-cells.js';
import { ACT1_CALVING_CUES, ACT1_CALVING_START, ACT1_RELEASES, act1CalvingAt } from '../dist/act1-calving.js';

const assetPath = new URL('../dist/', import.meta.url);
const model = Buffer.concat(await Promise.all(['ant021-model.00.bin', 'ant021-model.01.bin'].map(file =>
  readFile(new URL(file, assetPath)))));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const modelSha256 = sha256(model);
assert.equal(modelSha256, 'd28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1');
assert.equal(model.readUInt32LE(0), 0x46546c67);
assert.equal(model.readUInt32LE(8), model.length);
const jsonLength = model.readUInt32LE(12);
const gltf = JSON.parse(model.subarray(20, 20 + jsonLength));
const binaryOffset = 28 + jsonLength;

function accessor(index) {
  const entry = gltf.accessors[index];
  const view = gltf.bufferViews[entry.bufferView];
  const size = { SCALAR: 1, VEC3: 3 }[entry.type];
  const Type = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[entry.componentType];
  assert.ok(Type && size && !view.byteStride && !entry.sparse && view.buffer === 0);
  const offset = binaryOffset + (view.byteOffset ?? 0) + (entry.byteOffset ?? 0);
  const values = new Type(model.buffer, model.byteOffset + offset, size * entry.count).slice();
  return new THREE.BufferAttribute(values, size);
}

function exactNativeMesh(name) {
  const index = gltf.nodes.findIndex(node => node.name === name);
  assert.ok(index >= 0, name);
  const node = gltf.nodes[index];
  assert.ok(gltf.scenes[gltf.scene ?? 0].nodes.includes(index), `${name} is expected to be an exact scene root`);
  const { primitives } = gltf.meshes[node.mesh];
  assert.equal(primitives.length, 1);
  const primitive = primitives[0];
  assert.ok(primitive.mode === undefined || primitive.mode === 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', accessor(primitive.attributes.POSITION));
  if (primitive.attributes.NORMAL !== undefined) geometry.setAttribute('normal', accessor(primitive.attributes.NORMAL));
  if (primitive.indices !== undefined) geometry.setIndex(accessor(primitive.indices));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial());
  mesh.name = name;
  if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(mesh.position, mesh.quaternion, mesh.scale);
  else {
    mesh.position.fromArray(node.translation ?? [0, 0, 0]);
    mesh.quaternion.fromArray(node.rotation ?? [0, 0, 0, 1]);
    mesh.scale.fromArray(node.scale ?? [1, 1, 1]);
  }
  return mesh;
}

const root = new THREE.Group();
const cliff = exactNativeMesh('Act1_Stationary_Ice_Cliff');
const water = exactNativeMesh('Act1_Level_Water_Surface');
root.add(cliff, water);
const field = connectAgyVerticalCells(THREE, root);
root.updateMatrixWorld(true);
const address = 'E-08-06';
const selected = field.focus(address);
assert.ok(selected);
const selectedMesh = field.group.children.find(mesh => mesh.userData.verticalIceBay === selected.bay);
const activePositions = selectedMesh.geometry.getAttribute('position');
const vertex = new THREE.Vector3();
const cellXs = [];
for (let index = 0; index < activePositions.count; index++) {
  if (field.hitCell({ object: selectedMesh, face: { a: index } }) === address) {
    cellXs.push(vertex.fromBufferAttribute(activePositions, index).applyMatrix4(selectedMesh.matrixWorld).x);
  }
}
assert.ok(cellXs.length > 3);
const movingXMin = Math.min(...cellXs), movingXMax = Math.max(...cellXs);
const sectionX = (movingXMin + movingXMax) / 2;
const waterDatum = AGY_ICE_TRAVEL.waterline;
const EPS = 1e-9;

// A coordinate-plane cut yields Y/Z segments, without projecting off-plane surfaces.
function cut(mesh, owner) {
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const count = index?.count ?? position.count;
  const vertices = Array.from({ length: 3 }, () => new THREE.Vector3());
  const intersections = [];
  for (let i = 0; i < count; i += 3) {
    const indices = [0, 1, 2].map(n => index?.getX(i + n) ?? i + n);
    vertices.forEach((v, j) => v.fromBufferAttribute(position, indices[j]).applyMatrix4(mesh.matrixWorld));
    const distances = vertices.map(v => v.x - sectionX);
    if (distances.every(d => d < -EPS) || distances.every(d => d > EPS)) continue;
    assert.ok(!distances.every(d => Math.abs(d) <= EPS), 'Section plane hits an entirely coplanar triangle');
    const points = [];
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3, a = vertices[j], b = vertices[k];
      const d = distances[j], e = distances[k];
      if (Math.abs(d) <= EPS) points.push([a.z, a.y]);
      if ((d < -EPS && e > EPS) || (d > EPS && e < -EPS)) {
        const t = d / (d - e);
        points.push([a.z + (b.z - a.z) * t, a.y + (b.y - a.y) * t]);
      }
    }
    if (points.length === 2 && Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) > EPS) {
      intersections.push({ id: owner?.(indices[0]) ?? mesh.name, points });
    }
  }
  return intersections;
}

function measure(seconds) {
  const cue = act1CalvingAt(seconds);
  assert.ok(cue);
  field.update({ elapsed: seconds - ACT1_CALVING_START, epoch: 0 }, ACT1_CALVING_CUES);
  field.setCueLights(cue.lights);
  const segments = field.group.children.flatMap(mesh => cut(mesh, first =>
    field.hitCell({ object: mesh, face: { a: first } })));
  const selectedIntersections = segments.filter(segment => segment.id === address);
  assert.ok(selectedIntersections.length > 1);
  const points = selectedIntersections.flatMap(segment => segment.points);
  const yCoordinates = points.map(point => point[1]);
  const depthCoordinates = points.map(point => point[0]);
  const status = field.status();
  const displacements = field.proof();
  assert.equal(displacements.length, 800);
  assert.ok(displacements.every(([id, dx, dyMin, dyMax, dz]) => dx === 0 && dz === 0 &&
    (id === address || (dyMin === 0 && dyMax === 0))));
  return { seconds, showFrame: 1 + Math.round(30 * seconds), caption: cue.caption,
    yMin: Math.min(...yCoordinates), yMax: Math.max(...yCoordinates),
    zMin: Math.min(...depthCoordinates), zMax: Math.max(...depthCoordinates),
    movedIds: status.cells.filter(cell => cell.offset !== 0).map(cell => cell.id),
    appliedOffsetM: status.cells.find(cell => cell.id === address).offset,
    worldDisplacementProof: field.proof(address)[0], segments };
}

const original = cut(cliff);
const waterPlane = cut(water);
assert.ok(original.length > 1 && waterPlane.length > 0);
const highestWaterIdentityErrorM = Math.max(...waterPlane.flatMap(segment => segment.points.map(([, y]) => Math.abs(y - waterDatum))));
assert.ok(highestWaterIdentityErrorM < .000001);
const rest = measure(ACT1_CALVING_START);
const released = measure(135.2);
assert.deepEqual(rest.movedIds, []);
assert.deepEqual(released.movedIds, [address]);
assert.equal(released.appliedOffsetM, -.050);
assert.deepEqual(rest.segments.filter(segment => segment.id !== address), released.segments.filter(segment => segment.id !== address));
assert.equal(released.zMin, rest.zMin);
assert.equal(released.zMax, rest.zMax);
assert.ok(Math.abs(released.yMax - rest.yMax + .050) < .000001);
assert.ok(Math.abs(released.yMin - rest.yMin + .050) < .000001);
const offset = released.yMax - rest.yMax;
const bounds = field.status().bounds;

field.update({ elapsed: 0, epoch: 0 }, ACT1_CALVING_CUES);
const restCells = new Map(field.status().cells.filter(cell => cell.bay === 'E').map(cell => [cell.id, {
  id: cell.id, sourceBacked: cell.fromOriginal, allMin: Infinity, allMax: -Infinity, sourceMin: Infinity, sourceMax: -Infinity,
  verticesIn50mmEntryBand: 0, sourceVerticesIn50mmEntryBand: 0, generatedSkirtVerticesIn50mmEntryBand: 0,
}]));
const materialTint = selectedMesh.geometry.getAttribute('color');
for (let index = 0; index < activePositions.count; index++) {
  const id = field.hitCell({ object: selectedMesh, face: { a: index } });
  const measurement = restCells.get(id);
  assert.ok(measurement);
  const y = vertex.fromBufferAttribute(activePositions, index).applyMatrix4(selectedMesh.matrixWorld).y;
  // The production adapter applies unit RGB to the source faces and tints every
  // generated seam skirt or inset infill. This separates the two surface families.
  const nativeFaceVertex = measurement.sourceBacked && materialTint.getX(index) === 1 &&
    materialTint.getY(index) === 1 && materialTint.getZ(index) === 1;
  const inEntryBand = y >= waterDatum && y <= waterDatum + .050;
  measurement.allMin = Math.min(measurement.allMin, y);
  measurement.allMax = Math.max(measurement.allMax, y);
  if (inEntryBand) measurement.verticesIn50mmEntryBand++;
  if (nativeFaceVertex) {
    measurement.sourceMin = Math.min(measurement.sourceMin, y);
    measurement.sourceMax = Math.max(measurement.sourceMax, y);
    if (inEntryBand) measurement.sourceVerticesIn50mmEntryBand++;
  } else if (measurement.sourceBacked && inEntryBand) measurement.generatedSkirtVerticesIn50mmEntryBand++;
}
const allCellsE = [...restCells.values()];
const sourceCellsE = allCellsE.filter(cell => cell.sourceBacked);
const infillE = allCellsE.filter(cell => !cell.sourceBacked);
assert.equal(allCellsE.length, 100);
assert.ok(sourceCellsE.every(cell => Number.isFinite(cell.sourceMin) && Number.isFinite(cell.sourceMax)));
const waterEntryFeasibility = {
  scope: 'Exact rest world-vertex extents in Bay E. Source faces use unit RGB, separating them from tinted procedural skirts and already submerged infills. The band is a feasibility check with fixed datum and does not prove a fully discrete or visible piece.',
  elevationBandM: [waterDatum, waterDatum + .050],
  sourceBackedCells: sourceCellsE.length,
  alreadySubmergedInfillCells: infillE.filter(cell => cell.allMax < waterDatum).length,
  sourceBackedCellsWithAnyVertexInBand: sourceCellsE.filter(cell => cell.verticesIn50mmEntryBand > 0).map(cell => cell.id),
  sourceBackedCellsWithNativeVertexInBand: sourceCellsE.filter(cell => cell.sourceVerticesIn50mmEntryBand > 0).map(cell => cell.id),
  sourceBackedCellsWithNativeVerticesInBandAndAllNativeVerticesInitiallyAboveWater: sourceCellsE.filter(cell =>
    cell.sourceVerticesIn50mmEntryBand > 0 && cell.sourceMin > waterDatum).map(cell => cell.id),
  scripted: ACT1_RELEASES.map(release => {
    const entry = restCells.get(release.id);
    return { ...entry, commandedTravelM: release.height,
      firstAnyVertexContactTravelM: Math.max(0, entry.allMin - waterDatum),
      firstNativeVertexContactTravelM: Math.max(0, entry.sourceMin - waterDatum),
      completeSourceSubmersionTravelM: Math.max(0, entry.sourceMax - waterDatum),
      endLowestNativeVertexAboveWaterM: entry.sourceMin + release.height - waterDatum,
      endHighestNativeVertexAboveWaterM: entry.sourceMax + release.height - waterDatum,
    };
  }),
  measurementsM: allCellsE,
};

const output = {
  scope: 'Illustrative Act 1 scene study. Exact X-plane triangle intersection on the native cliff and production vertical-cell meshes. No perspective or elevation exaggeration.',
  appRevision: '805f2def52f363797160affbb83836755a56b4e2',
  modelSha256,
  adapterSha256: sha256(await readFile(new URL('vertical-cells.js', assetPath))),
  cueSha256: sha256(await readFile(new URL('act1-calving.js', assetPath))),
  appSha256: sha256(await readFile(new URL('app.js', assetPath))),
  axes: { sectionX, selection: 'Midpoint of the moving cell’s actual mesh X bounds', movingXMin, movingXMax,
    bayPolygonCentroidX: selected.center[0], vertical: 'world +Y', horizontal: 'world +Z towards audience', depthOriginWorldZ: bounds.z0,
    scale: '1:1 between Y and Z', positionsM: true },
  target: { ...selected, actualTopDisplacementM: offset, zSpanM: rest.zMax - rest.zMin,
    topAboveDatumRestM: rest.yMax - waterDatum, topAboveDatumReleasedM: released.yMax - waterDatum,
    minimumReleasedClearanceAboveWaterM: released.yMin - waterDatum,
    entersFixedWaterDatum: rest.yMax > waterDatum && released.yMin <= waterDatum,
    allOther799PositionsUnchanged: true },
  water: { waterDatum, maximumNativeDatumDifferenceM: highestWaterIdentityErrorM, segments: waterPlane,
    practice: 'Fixed design datum. Dynamic surface shimmer and rise are outside this numerical section.' },
  waterEntryFeasibility,
  original,
  rest,
  released,
};
await writeFile(new URL('act1-orthographic-section.json', import.meta.url), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify({ sectionX, fromOriginal: selected.fromOriginal, waterDatum, restTop: rest.yMax,
  releasedTop: released.yMax, offset, sourceSegments: original.length, restSegments: rest.segments.length,
  releasedSegments: released.segments.length, changed: released.movedIds }));
