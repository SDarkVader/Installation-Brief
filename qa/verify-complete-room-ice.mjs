import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as THREE from '../dist/vendor/three.module.min.js';
import { connectAgyVerticalCells } from '../dist/vertical-cells.js';
import { ACT1_CALVING_START, ACT1_CALVING_CUES, ACT1_RELEASES, act1CalvingAt } from '../dist/act1-calving.js';

const sourceFile = process.argv[2];
const receiptFile = process.argv[3] ?? fileURLToPath(new URL('complete-room-ice-exact.json', import.meta.url));
const sourceBytes = sourceFile ? await readFile(sourceFile) : Buffer.concat(await Promise.all([
  '../dist/ant021-model.00.bin', '../dist/ant021-model.01.bin',
].map(file => readFile(new URL(file, import.meta.url)))));
const adapterBytes = await readFile(new URL('../dist/vertical-cells.js', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const TOLERANCE = .000002;

assert.equal(sourceBytes.readUInt32LE(0), 0x46546c67);
assert.equal(sourceBytes.readUInt32LE(8), sourceBytes.length);
const jsonLength = sourceBytes.readUInt32LE(12);
const gltf = JSON.parse(sourceBytes.subarray(20, 20 + jsonLength));
const binaryOffset = 28 + jsonLength;
const node = gltf.nodes.find(candidate => candidate.name === 'Act1_Stationary_Ice_Cliff');
assert.ok(node?.mesh !== undefined);
assert.equal(gltf.meshes[node.mesh].primitives.length, 1);
const primitive = gltf.meshes[node.mesh].primitives[0];
function accessor(index) {
  const entry = gltf.accessors[index];
  const view = gltf.bufferViews[entry.bufferView];
  const size = { SCALAR: 1, VEC3: 3 }[entry.type];
  const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[entry.componentType];
  assert.ok(Type && size && !view.byteStride && !entry.sparse && view.buffer === 0);
  const offset = binaryOffset + (view.byteOffset ?? 0) + (entry.byteOffset ?? 0);
  return new THREE.BufferAttribute(new Type(sourceBytes.buffer, sourceBytes.byteOffset + offset, size * entry.count).slice(), size);
}
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', accessor(primitive.attributes.POSITION));
geometry.setAttribute('normal', accessor(primitive.attributes.NORMAL));
geometry.setIndex(accessor(primitive.indices));
const sourceMesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial());
sourceMesh.name = node.name;
assert.equal(node.matrix, undefined, 'This GLB revision must expose its exact local transform');
sourceMesh.position.fromArray(node.translation ?? [0, 0, 0]);
sourceMesh.quaternion.fromArray(node.rotation ?? [0, 0, 0, 1]);
sourceMesh.scale.fromArray(node.scale ?? [1, 1, 1]);
const root = new THREE.Group();
root.add(sourceMesh);
const grid = connectAgyVerticalCells(THREE, root);
const initial = grid.status();
assert.equal(initial.cellCount, 800);
assert.deepEqual(initial.bays, Object.fromEntries([...`ABCDEFGH`].map(bay => [bay, 100])));
assert.equal(initial.originalSurfaceCells + initial.submergedInfillCells, 800);
assert.equal(sourceMesh.visible, false);
assert.equal(grid.group.children.length, 8);

function bytes(array) {
  return Buffer.from(array.buffer, array.byteOffset, array.byteLength);
}
function polygonArea(polygon) {
  const [originX, originZ] = polygon[0];
  let doubleArea = 0;
  for (let i = 1; i < polygon.length - 1; i++) {
    const [x, z] = polygon[i], [nextX, nextZ] = polygon[i + 1];
    doubleArea += (x - originX) * (nextZ - originZ) - (z - originZ) * (nextX - originX);
  }
  return Math.abs(doubleArea) * .5;
}
function containsPoint(polygon, x, z) {
  let positive = false, negative = false;
  for (let i = 0; i < polygon.length; i++) {
    const [ax, az] = polygon[i], [bx, bz] = polygon[(i + 1) % polygon.length];
    const cross = (bx - ax) * (z - az) - (bz - az) * (x - ax);
    const allowance = Math.hypot(bx - ax, bz - az) * TOLERANCE;
    positive ||= cross > allowance;
    negative ||= cross < -allowance;
    if (positive && negative) return false;
  }
  return true;
}
function triangleAreaSum(position, index) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let sum = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    sum += b.sub(a).cross(c.sub(a)).length() * .5;
  }
  return sum;
}

const expectedSourceArea = triangleAreaSum(geometry.getAttribute('position'), geometry.index);
const sourceAreaDifference = Math.abs(expectedSourceArea - initial.clippedSourceArea);
assert.ok(sourceAreaDifference < 0.00001, `Source surface area drift ${sourceAreaDifference} m²`);
const ranges = new Map();
const meshes = grid.group.children.map(mesh => {
  const position = mesh.geometry.getAttribute('position');
  const data = bytes(position.array), rest = Buffer.from(data);
  const fixed = ['normal', 'uv', 'color'].map(name => {
    const live = bytes(mesh.geometry.getAttribute(name).array);
    return { name, live, rest: Buffer.from(live) };
  });
  const glow = bytes(mesh.geometry.getAttribute('aCellGlow').array);
  const record = { mesh, position, data, rest, glow, glowRest: Buffer.from(glow), fixed };
  for (let start = 0; start < position.count;) {
    const id = grid.hitCell({ object: mesh, face: { a: start } });
    assert.ok(id && !ranges.has(id), `Missing or non-contiguous vertex ownership at ${start}`);
    let stop = start + 1;
    while (stop < position.count && grid.hitCell({ object: mesh, face: { a: stop } }) === id) stop++;
    assert.ok(stop > start + 2 && (stop - start) % 3 === 0);
    ranges.set(id, { record, start, stop });
    start = stop;
  }
  return record;
});
assert.equal(ranges.size, 800);

const areas = new Map(), edgeCounts = new Set(), atlasEdges = new Map();
const { x0, x1, z0, z1 } = initial.bounds;
const totalExtentArea = (x1 - x0) * (z1 - z0);
const roundedPoint = ([x, z]) => `${Math.round(x * 1e9)},${Math.round(z * 1e9)}`;
const nearBoundary = (a, b) => [x0, x1, z0, z1].some((bound, index) => {
  const axis = index < 2 ? 0 : 1;
  return Math.max(Math.abs(a[axis] - bound), Math.abs(b[axis] - bound)) < TOLERANCE;
});
let coveredVertices = 0;
for (const cell of initial.cells) {
  const data = grid.footprint?.(cell.id) ?? cell.footprint;
  const polygon = data?.polygon ?? data?.points ?? data;
  assert.ok(Array.isArray(polygon) && polygon.length >= 3, `Missing fracture footprint for ${cell.id}`);
  assert.ok(polygon.every(point => point.length === 2 && point.every(Number.isFinite)));
  const area = polygonArea(polygon);
  assert.ok(area > .0000001, `${cell.id} footprint area is ${area} m²`);
  assert.ok(Math.abs(cell.planAreaM2 - area) < 1e-8, `${cell.id} footprint metadata differs from polygon area`);
  areas.set(cell.id, area);
  edgeCounts.add(polygon.length);
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const [aKey, bKey] = [roundedPoint(a), roundedPoint(b)];
    const key = [aKey, bKey].sort().join('|');
    assert.notEqual(aKey, bKey, `${cell.id} has a collapsed footprint edge`);
    const entry = atlasEdges.get(key) ?? { cells: [], boundary: nearBoundary(a, b) };
    entry.cells.push(cell.id);
    atlasEdges.set(key, entry);
  }
  const { record, start, stop } = ranges.get(cell.id);
  for (let i = start; i < stop; i++) {
    assert.ok(containsPoint(polygon, record.position.getX(i), record.position.getZ(i)),
      `${cell.id} has a rendered vertex outside its footprint`);
    coveredVertices++;
  }
}
let interiorEdges = 0, perimeterEdges = 0;
for (const { cells, boundary } of atlasEdges.values()) {
  assert.equal(cells.length, boundary ? 1 : 2, `Unexpected atlas adjacency for ${cells.join(', ')}`);
  assert.equal(cells.length, new Set(cells).size);
  if (boundary) perimeterEdges++;
  else interiorEdges++;
}

function areaStatistics(values) {
  values.sort((a, b) => a - b);
  const total = values.reduce((sum, value) => sum + value, 0);
  const mean = total / values.length;
  const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
  return { minimumM2: values[0], medianM2: values[Math.floor(values.length / 2)], maximumM2: values.at(-1),
    totalM2: total, coefficientOfVariation: deviation / mean, distinctAreaBandsAtSquareMm: new Set(values.map(value => Math.round(value * 1e6))).size };
}
const footprint = areaStatistics([...areas.values()]);
const baySizeVariation = Object.fromEntries([...`ABCDEFGH`].map(bay =>
  [bay, areaStatistics([...areas].filter(([id]) => id[0] === bay).map(([, area]) => area))]));
assert.ok(edgeCounts.size > 1, 'Physical fracture polygons share one edge count');
assert.ok(footprint.coefficientOfVariation > .10, 'Physical fracture sizes vary by less than 10% coefficient of variation');
for (const [bay, stats] of Object.entries(baySizeVariation)) {
  assert.ok(stats.maximumM2 / stats.minimumM2 > 1.3, `Bay ${bay} still looks like equal-size pieces`);
  assert.ok(stats.distinctAreaBandsAtSquareMm > 12, `Bay ${bay} has fewer than 13 distinct mm² area bands`);
}
assert.ok(Math.abs(footprint.totalM2 - totalExtentArea) < .00001, 'Tessellation area does not match source extent');

function assertDelta(id, expected, measure = grid.proof(id)[0]) {
  const [found, x, minY, maxY, z] = measure;
  assert.equal(found, id);
  assert.ok(Math.max(x, z) < TOLERANCE, `${id} moved horizontally by ${x}, ${z}`);
  assert.ok(Math.max(Math.abs(minY - expected), Math.abs(maxY - expected)) < TOLERANCE,
    `${id} Y does not match ${expected}: ${minY}, ${maxY}`);
  return Math.max(x, z, Math.abs(minY - expected), Math.abs(maxY - expected));
}

let greatestErrorM = 0;
let isolationChecks = 0;
const signedTravel = [-initial.travelM.down, initial.travelM.up];
for (const { id } of initial.cells) {
  for (const delta of signedTravel) {
    assert.equal(grid.setOverride(id, { height: delta, colour: '#80bcff', intensity: .6 }), true);
    greatestErrorM = Math.max(greatestErrorM, assertDelta(id, delta));
    const target = ranges.get(id);
    const lo = target.start * 12, hi = target.stop * 12;
    for (const record of meshes) {
      for (const [live, rest] of [[record.data, record.rest], [record.glow, record.glowRest]]) {
        if (record === target.record) {
          assert.equal(live.subarray(0, lo).compare(rest.subarray(0, lo)), 0, `${id} leaks before its first vertex`);
          assert.equal(live.subarray(hi).compare(rest.subarray(hi)), 0, `${id} leaks after its final vertex`);
        } else {
          assert.equal(live.compare(rest), 0, `${id} leaks into ${record.mesh.name}`);
        }
      }
    }
    isolationChecks++;
  }
}
grid.setOverride(null);
for (const record of meshes) {
  assert.equal(record.data.compare(record.rest), 0, `${record.mesh.name} failed exact rest restoration`);
  assert.equal(record.glow.compare(record.glowRest), 0, `${record.mesh.name} retained an isolated glow`);
  for (const attribute of record.fixed) assert.equal(attribute.live.compare(attribute.rest), 0, `${attribute.name} changed`);
}

const targets = [...`ABCDEFGH`];
const timed = [
  { id: 'heave', target: targets, start: 1, height: .050, rise: 4.1, hold: 1.3, fall: 4, stagger: .7, pattern: 'shore' },
  { id: 'settle', target: targets, start: 11.8, height: -.050, rise: 3.8, hold: 1.2, fall: 5.1, stagger: .9, pattern: 'fracture' },
];
const up = new Set(), down = new Set();
let previous = initial.cells.map(() => 0), maxStep = 0;
for (let frame = 0; frame <= 720; frame++) {
  grid.update({ elapsed: frame / 30, epoch: 0 }, timed);
  const cells = grid.status().cells;
  const samples = frame === 174 || frame === 498 ? new Map(grid.proof().map(measure => [measure[0], measure])) : null;
  cells.forEach(({ id, offset }, i) => {
    maxStep = Math.max(maxStep, Math.abs(offset - previous[i]));
    previous[i] = offset;
    if (offset > TOLERANCE) up.add(id);
    if (offset < -TOLERANCE) down.add(id);
    if (samples) greatestErrorM = Math.max(greatestErrorM, assertDelta(id, offset, samples.get(id)));
  });
}
assert.equal(up.size, 800);
assert.equal(down.size, 800);
assert.ok(maxStep < .00068, `Scheduled cue steps ${maxStep}m in a 30 fps frame`);
assert.deepEqual(previous, initial.cells.map(() => 0), 'Scheduled sequence did not return to exact rest');
grid.update({ elapsed: 5.8, epoch: 0 }, timed);
const beforeOverride = grid.proof();
const manualId = 'E-04-03';
grid.setOverride(manualId, { height: -.03, colour: '#dbe8ff' });
grid.update({ elapsed: 8.2, epoch: 0 }, timed);
const duringOverride = grid.proof();
assertDelta(manualId, -.03);
assert.deepEqual(duringOverride.filter(row => row[0] !== manualId), beforeOverride.filter(row => row[0] !== manualId));
grid.setOverride(null);
assert.deepEqual(grid.proof(), beforeOverride, 'Releasing the manual override changed the paused cue pose');
grid.update({ elapsed: 24, epoch: 0 }, timed);
assert.ok(grid.proof().every(row => row.slice(1).every(value => value === 0)));
const releases = ACT1_RELEASES.map(release => {
  const seconds = release.second + release.rise + .1;
  const active = act1CalvingAt(seconds);
  grid.update({elapsed:seconds - ACT1_CALVING_START,epoch:0},ACT1_CALVING_CUES);
  grid.setCueLights(active.lights);
  assertDelta(release.id,release.height);
  const otherBayState = grid.status().cells.filter(cell => cell.bay !== 'E');
  assert.ok(otherBayState.every(cell => cell.offset === 0));
  const target = ranges.get(release.id);
  const start = target.start * 12;
  const end = target.stop * 12;
  assert.notEqual(target.record.glow.subarray(start,end).compare(target.record.glowRest.subarray(start,end)),0);
  assert.ok(meshes.filter(record=>record!==target.record).every(record=>record.glow.compare(record.glowRest)===0));
  assert.ok(active.waterPulse > 0);
  return {id:release.id,second:release.second,showFrame:1 + release.second * 30,travelM:release.height,
    colour:release.colour,caption:active.caption,otherBaysStill:true};
});
grid.update({elapsed:24,epoch:0},ACT1_CALVING_CUES);
grid.setCueLights([]);
assert.ok(grid.proof().every(row=>row.slice(1).every(value=>value===0)));
assert.ok(meshes.every(record=>record.glow.compare(record.glowRest)===0));
const receipt = {
  scope: 'Exact native cliff POSITION, NORMAL and index buffers from the AGY GLB, processed through the production fracture adapter.',
  sourceSha256: hash(sourceBytes), adapterSha256: hash(adapterBytes),
  cells: initial.cellCount, bays: initial.bays, drawMeshes: meshes.length, checkedRenderedVertices: coveredVertices,
  sourceTriangles: initial.sourceTriangleCount, sourceAreaM2: expectedSourceArea, reconstructedSourceAreaDriftM2: sourceAreaDifference,
  originalSurfaceCells: initial.originalSurfaceCells, submergedInfillCells: initial.submergedInfillCells,
  footprint: { ...footprint, atlasAreaM2: totalExtentArea, interiorSharedEdges: interiorEdges, perimeterEdges,
    edgeCounts: [...edgeCounts].sort((a, b) => a - b), byBay: baySizeVariation },
  isolated: { signedTravelM: signedTravel, allOther799VertexAndGlowRangesByteIdentical: true, allCellsCheckedInBothDirections: true,
    checks: isolationChecks, maximumCoordinateErrorM: greatestErrorM, normalsUvAndColourUnchanged: true, exactRestRestored: true,
    heldOverrideRetainsTimedPositionsOn799OtherCells: true, releaseRestoresOriginalPausedCuePose: true },
  timed: { sampledFps: 30, durationSeconds: 24, largestOneFrameOffsetM: maxStep, cellsWithPositiveTravel: up.size, cellsWithNegativeTravel: down.size,
    displacementConfirmedOnPositionBuffersAtFrames: [174, 498], exactRestAtEnd: true },
  act1Releases: releases,
  limitation: 'Scene-local analysis of live-rendered geometry. The browser renderer is checked separately. Physical actuation is outside this receipt.',
};
await writeFile(receiptFile, JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify(receipt));
