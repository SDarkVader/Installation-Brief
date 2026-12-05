import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { AGY_ICE_TRAVEL, connectAgyVerticalCells } from '../dist/vertical-cells.js';
import { ICE_PERFORMANCE_LIMITS, ICE_SCENES, ICE_SHOW_LENGTH, icePerformanceAt,
  icePlanPosition } from '../dist/ice-performance.js';

const dist = new URL('../dist/', import.meta.url);
const bytes = await Promise.all(['ant021-model.00.bin', 'ant021-model.01.bin',
  'media/ANT-021_Approved_Panorama_Slower_Approach.mp4', 'ice-performance.js', 'vertical-cells.js', 'app.js']
  .map(file => readFile(new URL(file, dist))));
const source = Buffer.concat(bytes.slice(0, 2));
const sha256 = value => createHash('sha256').update(value).digest('hex');
assert.equal(sha256(source), 'd28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1');
assert.equal(sha256(bytes[2]), 'b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be');

const jsonLength = source.readUInt32LE(12);
const gltf = JSON.parse(source.subarray(20, 20 + jsonLength));
const node = gltf.nodes.find(candidate => candidate.name === 'Act1_Stationary_Ice_Cliff');
const [primitive] = gltf.meshes[node.mesh].primitives;
function attribute(index) {
  const entry = gltf.accessors[index];
  const view = gltf.bufferViews[entry.bufferView];
  const size = { SCALAR: 1, VEC3: 3 }[entry.type];
  const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[entry.componentType];
  assert.ok(Type && size && !view.byteStride && !entry.sparse && view.buffer === 0);
  const offset = 28 + jsonLength + (view.byteOffset ?? 0) + (entry.byteOffset ?? 0);
  const data = new Type(source.buffer, source.byteOffset + offset, size * entry.count);
  return new THREE.BufferAttribute(data.slice(), size);
}

const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', attribute(primitive.attributes.POSITION));
geometry.setAttribute('normal', attribute(primitive.attributes.NORMAL));
geometry.setIndex(attribute(primitive.indices));
const cliff = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial());
cliff.name = node.name;
assert.equal(node.matrix, undefined);
cliff.position.fromArray(node.translation ?? [0, 0, 0]);
cliff.quaternion.fromArray(node.rotation ?? [0, 0, 0, 1]);
cliff.scale.fromArray(node.scale ?? [1, 1, 1]);
const root = new THREE.Group();
root.add(cliff);
const coast = connectAgyVerticalCells(THREE, root);
const rest = coast.status();
assert.equal(rest.cellCount, 800);
assert.deepEqual(rest.bays, Object.fromEntries([...'ABCDEFGH'].map(bay => [bay, 100])));

function centroid(polygon) {
  const [x0, z0] = polygon[0];
  let doubleArea = 0;
  let momentX = 0;
  let momentZ = 0;
  for (let i = 1; i < polygon.length - 1; i++) {
    const [ax, az] = polygon[i];
    const [bx, bz] = polygon[i + 1];
    const area = (ax - x0) * (bz - z0) - (bx - x0) * (az - z0);
    doubleArea += area;
    momentX += area * (ax + bx - 2 * x0);
    momentZ += area * (az + bz - 2 * z0);
  }
  return [x0 + momentX / (3 * doubleArea), z0 + momentZ / (3 * doubleArea)];
}

const plan = rest.cells.map(({ id, footprint }) => ({ id, uv: icePlanPosition(centroid(footprint), rest.bounds) }));
assert.ok(plan.every(node => node.uv.every(value => value > 0 && value < 1)));

// Identify exact shared edges so the sweep can measure relative neighbour travel.
const edges = new Map();
for (const [index, { footprint }] of rest.cells.entries()) {
  const points = footprint.map(point => point.map(value => Math.round(value * 1e9)).join(','));
  for (const [i, point] of points.entries()) {
    const key = [point, points[(i + 1) % points.length]].sort().join('|');
    const members = edges.get(key) ?? [];
    members.push(index);
    edges.set(key, members);
  }
}
const neighbours = [...edges.values()].filter(members => members.length === 2);
assert.ok(neighbours.length > 2000);

// Vertical translation preserves each polygon's projected interior.
const epsilon = 2e-7;
const footprints = rest.cells.map(({ footprint }) => {
  const across = footprint.map(([x]) => x);
  const depth = footprint.map(([, z]) => z);
  const axes = footprint.flatMap(([x, z], index) => {
    const [nextX, nextZ] = footprint[(index + 1) % footprint.length];
    const length = Math.hypot(nextX - x, nextZ - z);
    return length > epsilon ? [[(nextZ - z) / length, (x - nextX) / length]] : [];
  });
  for (const [index, [x, z]] of footprint.entries()) {
    assert.ok(Number.isFinite(x) && Number.isFinite(z));
    const [ax, az] = footprint[(index + 1) % footprint.length];
    const [bx, bz] = footprint[(index + 2) % footprint.length];
    assert.ok((ax - x) * (bz - az) - (az - z) * (bx - ax) >= -(epsilon ** 2),
      'The projected separating axis test requires convex footprints');
  }
  return { footprint, axes, xMin: Math.min(...across), xMax: Math.max(...across),
    zMin: Math.min(...depth), zMax: Math.max(...depth) };
});

function projection(polygon, [dx, dz]) {
  const values = polygon.map(([x, z]) => x * dx + z * dz);
  return [Math.min(...values), Math.max(...values)];
}
function signedOverlap(a, b, axis) {
  const [aMin, aMax] = projection(a.footprint, axis);
  const [bMin, bMax] = projection(b.footprint, axis);
  return Math.min(aMax, bMax) - Math.max(aMin, bMin);
}
function leastProjectedOverlap(a, b) {
  return Math.min(...[...a.axes, ...b.axes].map(axis => signedOverlap(a, b, axis)));
}

let pairCount = 0;
let satPairCount = 0;
let greatestAxisPenetrationM = 0;
for (let i = 0; i < footprints.length; i++) {
  const a = footprints[i];
  for (let j = i + 1; j < footprints.length; j++) {
    pairCount++;
    const b = footprints[j];
    if (a.xMax < b.xMin - epsilon || b.xMax < a.xMin - epsilon ||
        a.zMax < b.zMin - epsilon || b.zMax < a.zMin - epsilon) continue;
    satPairCount++;
    const penetration = leastProjectedOverlap(a, b);
    greatestAxisPenetrationM = Math.max(greatestAxisPenetrationM, penetration);
    assert.ok(penetration <= epsilon, `${plan[i].id} and ${plan[j].id} overlap by ${penetration} m in the plan`);
  }
}
for (const [a, b] of neighbours) {
  assert.ok(Math.abs(leastProjectedOverlap(footprints[a], footprints[b])) <= epsilon,
    `${plan[a].id}/${plan[b].id} do not share a coincident edge`);
}

const fps = 30;
const finalFrame = ICE_SHOW_LENGTH * fps;
const filmDuration = 782 / 24;
const app = bytes[5].toString('utf8');
const clockStart = app.indexOf('\nfunction scoreTime() {');
const clockEnd = app.indexOf('\nconst showJournal', clockStart);
assert.ok(clockStart > 0 && clockEnd > clockStart, 'Production show-clock function is missing');
// Run the production show-mode branch with only its clock inputs. This keeps the
// test independent of browser rendering and checks the real footage scheduling.
const showScoreTime = new Function('ICE_SCENES', 'filmLength', 'state',
  `${app.slice(clockStart,clockEnd)}\nreturn scoreTime();`);
const sceneryClock = {followShow:true,showTime:0};
const restBytes = coast.group.children.map(mesh => Buffer.from(mesh.geometry.getAttribute('position').array.slice().buffer));
const scenes = ICE_SCENES.map(scene => ({ id: scene.id, measuredMinM: 0, measuredMaxM: 0, activeSamples: 0, maxStepM: 0,
  firstActiveShowFrame:null,lastActiveShowFrame:null }));
let idleFrames = 0;
let adapterFpsSamples = 0;
let fullReturnTransitions = 0;
const last = new Float64Array(plan.length);
let previousFrameActive = false;
let maxAdjacentDifferenceM = 0;
let maxAdjacentWitness;
for (let frame = 0; frame <= finalFrame; frame++) {
  const time = frame / fps;
  sceneryClock.showTime = time;
  const performance = icePerformanceAt(showScoreTime(ICE_SCENES, filmDuration, sceneryClock));
  if (performance.active) {
    adapterFpsSamples++;
    coast.update(time, [], performance.offsetAt);
    const offsets = coast.status().offsets;
    const scene = scenes[performance.scene.index];
    scene.activeSamples++;
    scene.firstActiveShowFrame ??= frame;
    scene.lastActiveShowFrame = frame;
    for (const [index, [id, offset]] of offsets.entries()) {
      assert.equal(id, plan[index].id);
      assert.ok(offset >= -ICE_PERFORMANCE_LIMITS.down && offset <= ICE_PERFORMANCE_LIMITS.up);
      assert.ok(Math.abs(offset - performance.offsetAt(...plan[index].uv)) < 1e-12);
      scene.measuredMinM = Math.min(scene.measuredMinM, offset);
      scene.measuredMaxM = Math.max(scene.measuredMaxM, offset);
      scene.maxStepM = Math.max(scene.maxStepM, Math.abs(offset - last[index]));
      last[index] = offset;
    }
    for (const [a, b] of neighbours) {
      const delta = Math.abs(last[a] - last[b]);
      if (delta > maxAdjacentDifferenceM) {
        maxAdjacentDifferenceM = delta;
        maxAdjacentWitness = { frame, first: plan[a].id, second: plan[b].id };
      }
    }
  } else {
    idleFrames++;
    assert.equal(performance.energy, 0);
    for (const node of plan) assert.equal(performance.offsetAt(...node.uv), 0);
    if (previousFrameActive) {
      coast.update(time, []);
      const scene = scenes[performance.scene.index];
      for (const offset of last) scene.maxStepM = Math.max(scene.maxStepM, Math.abs(offset));
      for (const [index, mesh] of coast.group.children.entries()) {
        const live = mesh.geometry.getAttribute('position').array;
        assert.equal(Buffer.compare(Buffer.from(live.buffer, live.byteOffset, live.byteLength), restBytes[index]), 0,
          `Exact rest mismatch at frame ${frame}`);
      }
      assert.equal(coast.status().movedCount, 0);
      last.fill(0);
      fullReturnTransitions++;
    }
  }
  previousFrameActive = performance.active;
}
assert.equal(fullReturnTransitions, ICE_SCENES.length);
assert.equal(adapterFpsSamples + idleFrames, finalFrame + 1);
for (const [index, actual] of scenes.entries()) {
  const scene = ICE_SCENES[index];
  const expectedAt = scene.start + (scene.footageSecond - scene.start % filmDuration + filmDuration) % filmDuration;
  assert.ok(actual.firstActiveShowFrame !== null);
  assert.ok(Math.abs(actual.firstActiveShowFrame / fps - expectedAt) <= 1 / fps + 1e-7, scene.id);
  assert.ok(actual.lastActiveShowFrame / fps < scene.end, scene.id);
}

// During a hold, advance the score clock and prove every other position stays exact.
const heldNodes = [];
const manualLimits = [-AGY_ICE_TRAVEL.down, AGY_ICE_TRAVEL.up];
const overTravel = [-.10, .10];
for (const [index, scene] of ICE_SCENES.entries()) {
  const id = `${'ABCDEFGH'[index]}-08-06`;
  const clock = scene.start + scene.motionPeak;
  coast.update(clock, [], icePerformanceAt(clock).offsetAt);
  const before = coast.proof();
  for (const command of [...manualLimits, ...overTravel]) {
    const height = Math.max(manualLimits[0], Math.min(manualLimits[1], command));
    assert.equal(coast.setOverride(id, { height: command, colour: '#78cfff' }), true);
    coast.update(clock + 2, [], icePerformanceAt(clock + 2).offsetAt);
    let count = 0;
    for (const [i, current] of coast.proof().entries()) {
      if (current[0] === id) {
        const [, x, low, high, z] = current;
        assert.ok(x === 0 && z === 0 && Math.abs(low - height) < epsilon && Math.abs(high - height) < epsilon);
      } else {
        assert.deepEqual(current, before[i]);
        count++;
      }
    }
    assert.equal(count, plan.length - 1);
    assert.equal(coast.setOverride(null), true);
    assert.deepEqual(coast.proof(), before);
  }
  heldNodes.push(id);
}
coast.update(ICE_SHOW_LENGTH, []);
assert.equal(coast.status().movedCount, 0);
assert.ok(coast.proof().every(values => values.slice(1).every(value => value === 0)));
console.log(JSON.stringify({
  frames: finalFrame + 1, fps, adapterFpsSamples, idleFrames, fullReturnTransitions, scenes,
  plan: { pairCount, satPairCount, sharedEdgePairs: neighbours.length, toleranceM: epsilon,
    greatestAxisPenetrationM, maxAdjacentDifferenceM, maxAdjacentWitness },
  hold: { heldNodes, signedNativeManualLimitsM: manualLimits, outOfRangeRequestsM: overTravel,
    outOfRangeClamped: true, otherNodesUnchangedPerHold: plan.length - 1, exactPausedPoseRestored: true },
  assets: { sourceSha256: sha256(source), footageSha256: sha256(bytes[2]),
    scoreSha256: sha256(bytes[3]), adapterSha256: sha256(bytes[4]), appSha256: sha256(bytes[5]) },
}, null, 2));
