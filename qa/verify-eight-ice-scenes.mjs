import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { connectAgyVerticalCells } from '../dist/vertical-cells.js';
import { ICE_PERFORMANCE_LIMITS, ICE_SCENES, ICE_SHOW_LENGTH, icePerformanceAt,
  icePlanPosition, iceSceneAt } from '../dist/ice-performance.js';

const dist = new URL('../dist/', import.meta.url);
const bytes = await Promise.all(['ant021-model.00.bin', 'ant021-model.01.bin',
  'media/ANT-021_Approved_Panorama_Slower_Approach.mp4', 'ice-performance.js', 'vertical-cells.js']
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

const plan = rest.cells.map(({ id, bay, footprint, planAreaM2 }) => ({ id, bay,
  uv: icePlanPosition(centroid(footprint), rest.bounds), sides: footprint.length, planAreaM2 }));
assert.deepEqual([...new Set(plan.map(node => node.sides))].sort((a, b) => a - b), [3, 4, 5, 6, 7, 8, 9, 10]);
assert.ok(plan.every(node => node.uv.every(value => value > 0 && value < 1)));
assert.ok(new Set(plan.map(node => Math.round(node.planAreaM2 * 1e6))).size > 500);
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

assert.equal(ICE_SCENES.length, 8);
assert.deepEqual(ICE_SCENES.map(scene => scene.start), [0, 120, 180, 480, 540, 900, 960, 1080]);
assert.deepEqual(ICE_SCENES.map(scene => scene.phaseIndex), [0, 0, 1, 1, 2, 2, 3, 3]);
assert.deepEqual([...new Set(ICE_SCENES.map(scene => scene.wall.finish))].sort(), ['blue', 'clear', 'clouded']);
assert.equal(new Set(ICE_SCENES.map(scene => scene.wall.colour)).size, 8);
assert.equal(new Set(ICE_SCENES.map(scene => scene.id)).size, 8);
assert.equal(iceSceneAt(ICE_SHOW_LENGTH), ICE_SCENES.at(-1));
assert.equal(icePerformanceAt(ICE_SHOW_LENGTH).offsetAt(.5, .5), 0);

const frameRate = 30;
const excursions = [];
const shapeSignatures = [];
const initialPositions = coast.group.children.map(bay => bay.geometry.getAttribute('position').array.slice());
const mm = metres => Math.round(metres * 1e5) / 100;
const tolerance = .000002;

for (const [index, scene] of ICE_SCENES.entries()) {
  const next = ICE_SCENES[index + 1];
  assert.equal(iceSceneAt(scene.start), scene);
  assert.equal(iceSceneAt(scene.end - 1 / frameRate), scene);
  assert.equal(scene.end, next?.start ?? ICE_SHOW_LENGTH);
  assert.equal(scene.footageEnd, next?.footageStart ?? 782 / 24);
  assert.ok(scene.footageSecond >= scene.footageStart && scene.footageSecond < scene.footageEnd);
  assert.equal(scene.footageSecond * 24 % 1, 0, `${scene.id} footage anchor is a native source frame`);

  const ranges = plan.map(node => ({ ...node, min: 0, max: 0, previous: 0 }));
  const signature = [];
  let maximumFrameStep = 0;
  let maxActiveNodes = 0;
  let raisedFrame = 0;
  let loweredFrame = 0;
  let peakRaised = 0;
  let peakLowered = 0;
  let sharedEdgeVariance = 0;
  let fieldPairVariance = 0;
  for (let frame = 0; frame <= scene.motionDuration * frameRate; frame++) {
    const { active, energy, offsetAt } = icePerformanceAt(scene.start + frame / frameRate);
    let moving = 0;
    let raised = 0;
    let lowered = 0;
    for (const node of ranges) {
      const offset = offsetAt(...node.uv);
      assert.ok(Number.isFinite(offset) && offset >= -ICE_PERFORMANCE_LIMITS.down && offset <= ICE_PERFORMANCE_LIMITS.up);
      node.min = Math.min(node.min, offset);
      node.max = Math.max(node.max, offset);
      maximumFrameStep = Math.max(maximumFrameStep, Math.abs(offset - node.previous));
      node.previous = offset;
      if (Math.abs(offset) > .001) moving++;
      if (offset > .005) raised++;
      if (offset < -.005) lowered++;
    }
    maxActiveNodes = Math.max(maxActiveNodes, moving);
    if (raised > peakRaised) {
      raisedFrame = frame;
      peakRaised = raised;
    }
    if (lowered > peakLowered) {
      loweredFrame = frame;
      peakLowered = lowered;
    }
    if (frame % frameRate === 0 && frame <= 20 * frameRate) {
      // Three depth bands across eight points, sampled away from bay centres.
      for (const z of [.16, .46, .79]) for (let x = .08; x < 1; x += .12) signature.push(offsetAt(x, z));
      const mean = ranges.reduce((sum, node) => sum + node.previous, 0) / ranges.length;
      sharedEdgeVariance += neighbours.reduce((sum, [a, b]) => sum + (ranges[a].previous - ranges[b].previous) ** 2, 0) / neighbours.length;
      fieldPairVariance += 2 * ranges.reduce((sum, node) => sum + (node.previous - mean) ** 2, 0) / ranges.length;
    }
    if (frame === 0 || frame === scene.motionDuration * frameRate) {
      assert.equal(active, false);
      assert.equal(energy, 0);
      assert.ok(ranges.every(node => node.previous === 0));
    }
  }
  shapeSignatures.push(signature);

  const minExcursion = Math.min(...ranges.map(node => node.max - node.min));
  const positiveNodes = ranges.filter(node => node.max > .005).length;
  const negativeNodes = ranges.filter(node => node.min < -.005).length;
  assert.equal(positiveNodes, 800, `${scene.id} must raise every node`);
  assert.equal(negativeNodes, 800, `${scene.id} must lower every node`);
  assert.ok(minExcursion >= .020, `${scene.id} has a node with less than 20 mm total travel`);
  assert.equal(maxActiveNodes, 800, `${scene.id} never has the entire field in motion together`);
  assert.ok(maximumFrameStep < .002, `${scene.id} jumps more than 2 mm in one show frame`);
  const sharedEdgeChangeRatio = Math.sqrt(sharedEdgeVariance / fieldPairVariance);
  assert.ok(sharedEdgeChangeRatio < .65, `${scene.id} loses continuity across adjacent fragments`);

  let maxHorizontalDrift = 0;
  let maxVerticalError = 0;
  const renderedMoving = new Set();
  for (const frame of [raisedFrame, loweredFrame]) {
    const now = scene.start + frame / frameRate;
    const { offsetAt } = icePerformanceAt(now);
    coast.update(now, [], offsetAt);
    const expected = new Map(ranges.map(node => [node.id, offsetAt(...node.uv)]));
    const proof = coast.proof();
    assert.equal(proof.length, 800);
    for (const [id, x, yLow, yHigh, z] of proof) {
      const target = expected.get(id);
      maxHorizontalDrift = Math.max(maxHorizontalDrift, x, z);
      maxVerticalError = Math.max(maxVerticalError, Math.abs(yLow - target), Math.abs(yHigh - target));
      if (Math.abs(yLow) > .005 && Math.abs(yHigh) > .005) renderedMoving.add(id);
    }
  }
  assert.ok(maxHorizontalDrift < tolerance && maxVerticalError < tolerance,
    `${scene.id} did not produce the expected vertical-only rendered translation`);
  assert.equal(renderedMoving.size, 800, `${scene.id} did not show the field's expected rendered displacement`);
  const end = scene.start + scene.motionDuration;
  coast.update(end, [], icePerformanceAt(end).offsetAt);
  assert.equal(coast.status().movedCount, 0);
  for (const [index, bay] of coast.group.children.entries()) {
    assert.ok(bay.geometry.getAttribute('position').array.every((value, vertex) => value === initialPositions[index][vertex]),
      `${scene.id} failed to restore exact source positions`);
  }

  excursions.push({ id: scene.id, title: scene.title, showSecond: scene.start, footageSecond: scene.footageSecond,
    movedByBay: Object.fromEntries(Object.keys(rest.bays).map(bay => [bay, ranges.filter(node => node.bay === bay && node.max > .005 && node.min < -.005).length])),
    positiveNodes, negativeNodes, maxActiveNodes, minExcursionMm: mm(minExcursion),
    fullRangeMm: [mm(Math.min(...ranges.map(node => node.min))), mm(Math.max(...ranges.map(node => node.max)))],
    maxFrameStepMm: mm(maximumFrameStep), returnedToExactRest: true,
    maxHorizontalDriftM: maxHorizontalDrift, maxVerticalErrorM: maxVerticalError,
    renderedMovingNodes: renderedMoving.size, vertexProofFrames: [raisedFrame, loweredFrame],
    sharedEdgeChangeRatio: Math.round(sharedEdgeChangeRatio * 1000) / 1000 });
}

let closestScenePairMm = Infinity;
for (const [index, signature] of shapeSignatures.entries()) {
  for (const comparison of shapeSignatures.slice(index + 1)) {
    const difference = Math.sqrt(signature.reduce((sum, value, i) => sum + (value - comparison[i]) ** 2, 0) / signature.length);
    closestScenePairMm = Math.min(closestScenePairMm, mm(difference));
  }
}
assert.ok(closestScenePairMm > 5, 'Two scene fields are too similar across time and space');

const visitorCue = { target: 'E', start: 5.5, height: .025, rise: .8, hold: 1, fall: 1.3, priority: -1 };
const overlapTime = 7;
const { offsetAt } = icePerformanceAt(overlapTime);
coast.update(overlapTime, [], offsetAt);
const timedOffsets = coast.status().offsets;
coast.update(overlapTime, [visitorCue], offsetAt);
assert.deepEqual(coast.status().offsets, timedOffsets, 'The timed field must own shared travel');
coast.update(overlapTime, [visitorCue]);
const visitorMoving = coast.status().offsets.filter(([, offset]) => offset !== 0);
assert.equal(visitorMoving.length, 100);
assert.ok(visitorMoving.every(([id]) => id.startsWith('E-')));

console.log(JSON.stringify({ scope: 'Digital movement sampled at 30 fps on all 800 irregular source-model polygons; production vertex buffers checked twice per scene.',
  sourceSha256: sha256(source), footageSha256: sha256(bytes[2]), scoreSha256: sha256(bytes[3]), adapterSha256: sha256(bytes[4]),
  frameRate, checkedNodes: rest.cellCount, checkedSharedEdges: neighbours.length,
  bays: rest.bays, closestScenePairMm, scenes: excursions,
  visitorMotionRouting: { timedFieldOwnsSharedTravel: true, visitorOnlyMovingBay: 'E', visitorOnlyMovingNodes: visitorMoving.length },
  limitation: 'Physical actuation was not tested.' }, null, 2));
