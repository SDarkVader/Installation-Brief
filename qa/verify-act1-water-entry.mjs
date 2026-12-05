import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { connectAgyVerticalCells } from '../dist/vertical-cells.js';
import { connectArticulatedSea } from '../dist/articulated-sea.js';
import { ICE_SCENES, icePerformanceAt } from '../dist/ice-performance.js';
import { ACT1_WATER_CAP, ACT1_WATER_ENTRY_END, ACT1_WATER_ENTRY_START, ACT1_WATER_IMPACTS,
  ACT1_WATER_RELEASES, act1WaterEntryAt } from '../dist/act1-water-entry.js';

const dist = new URL('../dist/', import.meta.url);
const read = path => readFile(new URL(path, dist));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const model = Buffer.concat(await Promise.all(['ant021-model.00.bin', 'ant021-model.01.bin'].map(read)));
assert.equal(sha(model), 'd28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1');
const jsonLength = model.readUInt32LE(12);
const gltf = JSON.parse(model.subarray(20, 20 + jsonLength));

function attribute(index) {
  const entry = gltf.accessors[index];
  const view = gltf.bufferViews[entry.bufferView];
  const size = { SCALAR: 1, VEC3: 3 }[entry.type];
  const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[entry.componentType];
  assert.ok(Type && size && !view.byteStride && !entry.sparse && view.buffer === 0);
  const offset = 28 + jsonLength + (view.byteOffset ?? 0) + (entry.byteOffset ?? 0);
  return new THREE.BufferAttribute(new Type(model.buffer, model.byteOffset + offset, size * entry.count).slice(), size);
}

function nativeMesh(name) {
  const nodeIndex = gltf.nodes.findIndex(node => node.name === name);
  assert.ok(nodeIndex >= 0 && gltf.scenes[gltf.scene ?? 0].nodes.includes(nodeIndex));
  const node = gltf.nodes[nodeIndex];
  assert.ok(!node.matrix && !node.translation && !node.rotation && !node.scale,
    'The source cliff and sea positions must be in the same world coordinate system.');
  const [primitive] = gltf.meshes[node.mesh].primitives;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attribute(primitive.attributes.POSITION));
  geometry.setAttribute('normal', attribute(primitive.attributes.NORMAL));
  geometry.setIndex(attribute(primitive.indices));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide }));
  mesh.name = name;
  return mesh;
}

const cliffName = 'Act1_Stationary_Ice_Cliff';
const waterName = 'Act1_Level_Water_Surface';
const referenceRoot = new THREE.Group();
referenceRoot.add(nativeMesh(cliffName));
const reference = connectAgyVerticalCells(THREE, referenceRoot);

const root = new THREE.Group();
root.add(nativeMesh(cliffName), nativeMesh(waterName));
const coast = connectAgyVerticalCells(THREE, root, { waterEntryCaps: true });
const sea = connectArticulatedSea(THREE, root);
const initial = coast.status();
const releaseIds = ACT1_WATER_RELEASES.map(release => release.id);
assert.equal(initial.cellCount, 800);
assert.deepEqual(initial.bays, reference.status().bays);
assert.equal(initial.originalSurfaceCells, reference.status().originalSurfaceCells);
assert.equal(initial.clippedSourceArea, reference.status().clippedSourceArea);
assert.deepEqual(initial.waterEntryCapIds, releaseIds);
assert.equal(initial.originalSurfaceCells + initial.submergedInfillCells + initial.waterEntryCapIds.length, 800);

function vertexRanges(surface) {
  const ranges = new Map();
  for (const mesh of surface.group.children) {
    const vertices = mesh.geometry.getAttribute('position').count;
    let first = 0;
    let cell = surface.hitCell({ object: mesh, face: { a: 0 } });
    for (let index = 1; index <= vertices; index++) {
      const id = index < vertices ? surface.hitCell({ object: mesh, face: { a: index } }) : null;
      if (id === cell) continue;
      assert.ok(cell && !ranges.has(cell));
      ranges.set(cell, { mesh, first, after: index });
      first = index;
      cell = id;
    }
  }
  return ranges;
}

function cellAttribute({ mesh, first, after }, name) {
  const { array, itemSize } = mesh.geometry.getAttribute(name);
  return array.subarray(first * itemSize, after * itemSize);
}

function bytes(array) {
  return Buffer.from(array.buffer, array.byteOffset, array.byteLength);
}

const refRanges = vertexRanges(reference);
const ranges = vertexRanges(coast);
assert.equal(ranges.size, 800);
for (const [id, range] of ranges) {
  if (releaseIds.includes(id)) continue;
  for (const attribute of ['position', 'normal', 'uv', 'color']) {
    assert.ok(bytes(cellAttribute(range, attribute)).equals(bytes(cellAttribute(refRanges.get(id), attribute))),
      `Rest ${attribute} changed for ${id}`);
  }
}

const rest = new Map([...ranges].map(([id, range]) => [id, cellAttribute(range, 'position').slice()]));
const tolerance = .000002;
const fps = 30;
const point = (array, index) => Array.from(array.subarray(index * 3, index * 3 + 3));

function elevation(array) {
  let low = Infinity;
  let high = -Infinity;
  for (let i = 1; i < array.length; i += 3) {
    low = Math.min(low, array[i]);
    high = Math.max(high, array[i]);
  }
  return [low, high];
}

// Every basin triangle that can meet the cap's projected bounds contributes to
// a conservative water height bound for the entire installed cap footprint.
const waterPosition = sea.mesh.geometry.getAttribute('position');
const waterIndices = Array.from(sea.mesh.geometry.index.array);
function localWaterTriangles(cap) {
  const xs = [], zs = [];
  for (let i = 0; i < cap.length; i += 3) {
    xs.push(cap[i]);
    zs.push(cap[i + 2]);
  }
  const bounds = { left: Math.min(...xs), right: Math.max(...xs), back: Math.min(...zs), front: Math.max(...zs) };
  const triangles = [];
  for (let i = 0; i < waterIndices.length; i += 3) {
    const triangle = waterIndices.slice(i, i + 3);
    const waterX = triangle.map(index => waterPosition.getX(index));
    const waterZ = triangle.map(index => waterPosition.getZ(index));
    if (Math.max(...waterX) < bounds.left || Math.min(...waterX) > bounds.right ||
        Math.max(...waterZ) < bounds.back || Math.min(...waterZ) > bounds.front) continue;
    triangles.push(triangle);
  }
  assert.ok(triangles.length > 0);
  return triangles;
}

const ray = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
const measures = ACT1_WATER_RELEASES.map(release => {
  const cap = rest.get(release.id);
  const [minimum, maximum] = elevation(cap);
  assert.ok(Math.abs(minimum - ACT1_WATER_CAP.bottom) < tolerance);
  assert.ok(Math.abs(maximum - ACT1_WATER_CAP.top) < tolerance);
  assert.ok(coast.focus(release.id).waterEntryCap && !coast.focus(release.id).fromOriginal);
  const uses = new Map();
  for (let i = 0; i < cap.length / 3; i += 3) {
    const triangle = [point(cap, i), point(cap, i + 1), point(cap, i + 2)];
    for (const [j, [x, y, z]] of triangle.entries()) {
      ray.set(new THREE.Vector3(x, 1.5, z), down);
      assert.ok(ray.intersectObject(sea.mesh).length, `${release.id} extends off the fitted basin`);
      const key = [[x, y, z], triangle[(j + 1) % 3]].map(vertex => vertex.join('/')).sort().join('|');
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...uses.values()].every(count => count === 2), `${release.id} cap must be a closed mesh`);
  const triangles = localWaterTriangles(cap);
  return { release, triangles, waterVertices: [...new Set(triangles.flat())], restY: [minimum, maximum],
    dryMarginM: Infinity, coveredMarginM: Infinity, holdFrames: 0, peakTravelM: 0,
    seenCrossingFrames: [] };
});

function waterExtents(indices) {
  const elevations = indices.map(index => waterPosition.getY(index));
  return [Math.min(...elevations), Math.max(...elevations)];
}

let samples = 0;
let largestLateralM = 0;
let largestActiveNodeCount = 0;
const startFrame = ACT1_WATER_ENTRY_START * fps;
const endFrame = ACT1_WATER_ENTRY_END * fps;
for (let frame = startFrame; frame <= endFrame; frame++) {
  const time = frame / fps;
  const event = act1WaterEntryAt(time);
  assert.equal(icePerformanceAt(time).active, false, 'Water entry must fit a quiet field interval');
  coast.update(time, event?.cues ?? []);
  coast.setCueLights(event?.lights ?? []);
  sea.update({ time, level: .34, surge: .14, calvingCalm: event?.calm,
    bays: { E: { lift: coast.bayMotion('E'), pulse: (event?.waterPulse ?? 0) * .84 } } });
  const status = coast.status();
  assert.ok(status.movedCount <= 1);
  assert.ok(status.offsets.every(([id, offset]) => Math.abs(offset) <= tolerance || id === event.activeId));
  assert.ok(status.cueLights.every(({ id }) => id === event.activeId));
  largestActiveNodeCount = Math.max(largestActiveNodeCount, status.movedCount);
  samples++;
  for (const measure of measures) {
    const { release, restY, waterVertices } = measure;
    const age = time - release.second;
    const position = cellAttribute(ranges.get(release.id), 'position');
    const [low, high] = elevation(position);
    const [waterLow, waterHigh] = waterExtents(waterVertices);
    const [id, maxX, minY, maxY, maxZ] = coast.proof(release.id)[0];
    assert.equal(id, release.id);
    assert.ok(minY >= -.048 - tolerance && maxY <= tolerance);
    assert.ok(maxY - minY <= tolerance);
    largestLateralM = Math.max(largestLateralM, maxX, maxZ);
    measure.peakTravelM = Math.min(measure.peakTravelM, minY);
    if (age >= -.9 && age <= 0) {
      assert.ok(low > waterHigh);
      measure.dryMarginM = Math.min(measure.dryMarginM, low - waterHigh);
    }
    if (age > 0 && age < release.rise && low <= waterHigh && high > waterLow) {
      measure.seenCrossingFrames.push(frame);
    }
    if (age >= release.rise && age <= release.rise + release.hold) {
      assert.ok(high < waterLow && Math.abs(restY[1] - high - .048) < tolerance);
      measure.coveredMarginM = Math.min(measure.coveredMarginM, waterLow - high);
      measure.holdFrames++;
    }
  }
}

for (const [id, range] of ranges) {
  assert.ok(bytes(cellAttribute(range, 'position')).equals(bytes(rest.get(id))), `${id} did not return to its exact rest`);
  assert.ok(cellAttribute(range, 'aCellGlow').every(value => value === 0), `${id} retained event LED spill`);
}
assert.equal(largestLateralM, 0);
assert.equal(largestActiveNodeCount, 1);
assert.ok(ACT1_WATER_ENTRY_END < ICE_SCENES[1].start);

for (const scene of ICE_SCENES) {
  const movedCaps = new Set();
  for (const elapsed of [scene.motionPeak, 9, 15, 19]) {
    const time = scene.start + elapsed;
    const { offsetAt } = icePerformanceAt(time);
    reference.update(time, [], offsetAt);
    coast.update(time, [], offsetAt);
    const offsets = coast.status().offsets;
    assert.deepEqual(offsets, reference.status().offsets);
    for (const [id, offset] of offsets) if (releaseIds.includes(id) && Math.abs(offset) > .001) movedCaps.add(id);
  }
  assert.equal(movedCaps.size, 3, `${scene.id} must retain all three cap addresses in its full field`);
}

function sectionAtX(array, triangles, x) {
  const segments = [];
  for (const indices of triangles) {
    const triangle = indices.map(index => point(array, index));
    const hits = [];
    for (const [i, a] of triangle.entries()) {
      const b = triangle[(i + 1) % 3];
      if ((a[0] < x) === (b[0] < x)) continue;
      const ratio = (x - a[0]) / (b[0] - a[0]);
      hits.push([a[1] + ratio * (b[1] - a[1]), a[2] + ratio * (b[2] - a[2])]);
    }
    if (hits.length === 2) segments.push(hits);
  }
  return segments;
}

const releases = [];
for (const measure of measures) {
  const { release, triangles, waterVertices, restY, dryMarginM, coveredMarginM, peakTravelM,
    holdFrames, seenCrossingFrames } = measure;
  const time = release.second + 1.5;
  const event = act1WaterEntryAt(time);
  coast.update(time, event.cues);
  coast.setCueLights(event.lights);
  sea.update({ time, level: 1, surge: 1, calvingCalm: event.calm,
    bays: { E: { lift: coast.bayMotion('E'), pulse: 1 } } });
  const range = ranges.get(release.id);
  const restCap = rest.get(release.id);
  const submergedCap = cellAttribute(range, 'position');
  assert.ok(elevation(submergedCap)[1] < waterExtents(waterVertices)[0]);
  assert.ok(cellAttribute(range, 'aCellGlow').some(value => value > 0));
  for (const [id, other] of ranges) {
    if (id === release.id) continue;
    assert.ok(bytes(cellAttribute(other, 'position')).equals(bytes(rest.get(id))));
    assert.ok(cellAttribute(other, 'aCellGlow').every(value => value === 0));
  }
  assert.ok(holdFrames >= 39 && seenCrossingFrames.length > 0);
  assert.ok(Math.abs(seenCrossingFrames[0] / fps - release.contactSecond) <= 1 / fps);
  const x = coast.focus(release.id).center[0] + .00025;
  const capTriangles = Array.from({ length: restCap.length / 9 }, (_, i) => [3 * i, 3 * i + 1, 3 * i + 2]);
  const section = { x, axes: 'world Y elevation, world Z depth, both in metres',
    dryYZ: sectionAtX(restCap, capTriangles, x), holdYZ: sectionAtX(submergedCap, capTriangles, x),
    waterYZ: sectionAtX(waterPosition.array, triangles, x) };
  assert.ok(section.dryYZ.length > 0 && section.holdYZ.length > 0 && section.waterYZ.length > 0);
  releases.push({ id: release.id, onsetSecond: release.second, impactSecond: release.contactSecond,
    firstCrossingFrame: seenCrossingFrames[0], holdFrames, returnSecond: release.returnSecond,
    restY, submergedY: elevation(submergedCap), dryMarginM, coveredMarginM, peakTravelM,
    other799PositionAndGlowUnchanged: true, section });
}
assert.deepEqual(ACT1_WATER_IMPACTS.map(impact => impact.id), releaseIds);

const files = ['vertical-cells.js', 'articulated-sea.js', 'act1-water-entry.js', 'ice-performance.js'];
const hashes = Object.fromEntries(await Promise.all(files.map(async path => [path, sha(await read(path))])));
console.log(JSON.stringify({ scope: 'Exact AGY production cap and sea geometry at 30 fps, with a full-scale orthographic cut through each cap.',
  assets: { modelSha256: sha(model), ...hashes }, windowSeconds: [ACT1_WATER_ENTRY_START, ACT1_WATER_ENTRY_END],
  checkedSamples: samples, waterDatumM: ACT1_WATER_CAP.datum, cellCount: initial.cellCount, bays: initial.bays,
  untouchedRestNodeCount: 797, maximumMovingTogether: largestActiveNodeCount, maximumHorizontalTravelM: largestLateralM,
  exactReturnToRest: true, waterHoldTestedAtMaximumLevelAndSurge: true,
  fullFieldOffsetsMatchAllEightScenes: true, releases }, null, 2));
