import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { LANDING_LAYOUT } from '../dist/boat-landing-layout.js';
import { fitLandingPocket } from '../dist/boat-landing-pocket.js';
import { connectAgyVerticalCells } from '../dist/vertical-cells.js';

const assets = new URL('../dist/', import.meta.url);
const model = Buffer.concat(await Promise.all(['ant021-model.00.bin', 'ant021-model.01.bin']
  .map(file => readFile(new URL(file, assets)))));
const modelSha256 = createHash('sha256').update(model).digest('hex');
assert.equal(modelSha256, 'd28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1');
const jsonLength = model.readUInt32LE(12);
const doc = JSON.parse(model.subarray(20, 20 + jsonLength));

function attribute(index) {
  const entry = doc.accessors[index];
  const view = doc.bufferViews[entry.bufferView];
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3 }[entry.type];
  const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[entry.componentType];
  assert.ok(Type && size && !view.byteStride && !entry.sparse && view.buffer === 0);
  const offset = 28 + jsonLength + (view.byteOffset ?? 0) + (entry.byteOffset ?? 0);
  const values = new Type(model.buffer, model.byteOffset + offset, size * entry.count).slice();
  return new THREE.BufferAttribute(values, size);
}

function nativeMesh(name, frame = false) {
  const id = doc.nodes.findIndex(node => node.name === name);
  const node = doc.nodes[id];
  if (!frame) assert.ok(doc.scenes[doc.scene ?? 0].nodes.includes(id));
  assert.ok(!node.matrix && !node.translation && !node.rotation && !node.scale);
  const [primitive] = doc.meshes[node.mesh].primitives;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attribute(primitive.attributes.POSITION));
  geometry.setAttribute('normal', attribute(primitive.attributes.NORMAL));
  if (frame) geometry.setAttribute('uv', attribute(primitive.attributes.TEXCOORD_0));
  geometry.setIndex(attribute(primitive.indices));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide }));
  mesh.name = name;
  for (let parent = doc.nodes.findIndex(parent => parent.children?.includes(id)); parent >= 0;
    parent = doc.nodes.findIndex(node => node.children?.includes(parent))) {
    const node = doc.nodes[parent];
    assert.ok(!node.rotation && !node.scale && !node.matrix);
    mesh.position.add(new THREE.Vector3(...(node.translation ?? [0, 0, 0])));
  }
  return mesh;
}

const root = new THREE.Group();
const cliff = nativeMesh('Act1_Stationary_Ice_Cliff');
const basin = nativeMesh('Act1_Water_Basin');
const water = nativeMesh('Act1_Level_Water_Surface');
const frames = Object.keys(LANDING_LAYOUT).map(bay => nativeMesh(`Act1_${bay}_Frame`, true));
const nativeFrames = frames.map(frame => frame.geometry);
root.add(cliff, basin, water, ...frames);
const original = basin.geometry;
const waterGeometry = water.geometry;
const bronze = basin.material;
const status = fitLandingPocket(THREE, { root, layout: LANDING_LAYOUT });
assert.equal(fitLandingPocket(THREE, { root, layout: LANDING_LAYOUT }), status);
assert.equal(water.geometry, waterGeometry);
assert.equal(basin.material, bronze);

function triangles(geometry) {
  const points = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const index = geometry.getIndex();
  const count = index?.count ?? points.count;
  return Array.from({ length: count / 3 }, (_, triangle) => [0, 1, 2].map(corner => {
    const i = index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;
    return { point: [points.getX(i), points.getY(i), points.getZ(i)],
      normal: [normals.getX(i), normals.getY(i), normals.getZ(i)] };
  }));
}

const before = triangles(original);
const after = triangles(basin.geometry);
assert.equal(before.length, 60);
assert.equal(after.length, 92);
assert.equal(status.preservedNativeTriangles, 56);
assert.deepEqual(after.slice(0, 56), before.filter((_, index) => index < 8 || index > 11));
assert.ok(after.slice(56).every(triangle => triangle.every(({ point }) => point[1] < .860)));

// The basin's four side edges of the original base close the replacement tray.
// Every edge of this part belongs to two oppositely wound triangle faces.
const tray = [...after.slice(0, 8), ...after.slice(56)];
const seams = new Map();
for (const triangle of tray) {
  const first = new THREE.Vector3(...triangle[0].point);
  const ab = new THREE.Vector3(...triangle[1].point).sub(first);
  const ac = new THREE.Vector3(...triangle[2].point).sub(first);
  assert.ok(ab.cross(ac).dot(new THREE.Vector3(...triangle[0].normal)) > 0);
  for (const [i, { point }] of triangle.entries()) {
    const a = point.join(',');
    const b = triangle[(i + 1) % 3].point.join(',');
    assert.notEqual(a, b);
    const key = [a, b].sort().join('|');
    const edge = seams.get(key) ?? { faces: 0, winding: 0 };
    edge.faces++;
    edge.winding += a < b ? 1 : -1;
    seams.set(key, edge);
  }
}
const openEdges = [...seams].filter(([, { faces, winding }]) => faces !== 2 || winding !== 0);
assert.deepEqual(openEdges, [], 'Each edge of the replacement tray must connect two opposing faces.');

const ray = new THREE.Raycaster();
function basinHeight(x, z) {
  ray.set(new THREE.Vector3(x, .900, z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObject(basin)[0]?.point.y;
}
const tolerance = .000002;
assert.ok(Math.abs(basinHeight(4.38, -6.80) - status.nativeBedY) < tolerance);
assert.ok(Math.abs(basinHeight(4.38, -7.06) - status.floorY) < tolerance);

function clip(triangle, axis, limit, sign) {
  const clipped = [];
  for (const [i, a] of triangle.entries()) {
    const b = triangle[(i + 1) % 3];
    const sideA = sign * (a[axis] - limit);
    const sideB = sign * (b[axis] - limit);
    if (sideA >= 0) clipped.push(a);
    if ((sideA >= 0) === (sideB >= 0)) continue;
    const t = sideA / (sideA - sideB);
    clipped.push(a.map((value, axis) => value + t * (b[axis] - value)));
  }
  return clipped;
}

const { low, high } = status.reservedFrameSpace;
function worldTriangle(triangle, translation) {
  return triangle.map(({ point }) => point.map((value, axis) => value + translation[axis]));
}

function visibleSurfaces(geometry, translation) {
  const surfaces = new Map();
  for (const triangle of triangles(geometry)) {
    const points = clip(worldTriangle(triangle, translation), 2, high[2] + .001, 1);
    if (points.length < 3) continue;
    const normal = triangle[0].normal;
    const axis = normal.findIndex(value => value !== 0);
    const key = `${normal[axis]},${axis},${points[0][axis]}`;
    const first = new THREE.Vector3(...points[0]);
    let area = 0;
    for (let index = 1; index < points.length - 1; index++) {
      const a = new THREE.Vector3(...points[index]).sub(first);
      const b = new THREE.Vector3(...points[index + 1]).sub(first);
      area += a.cross(b).length() / 2;
    }
    if (area > 1e-10) surfaces.set(key, (surfaces.get(key) ?? 0) + area);
  }
  return surfaces;
}

for (const [index, frame] of frames.entries()) {
  const translation = frame.getWorldPosition(new THREE.Vector3()).toArray();
  const expected = visibleSurfaces(nativeFrames[index], translation);
  const actual = visibleSurfaces(frame.geometry, translation);
  assert.deepEqual([...actual.keys()].sort(), [...expected.keys()].sort());
  for (const [key, area] of expected) assert.ok(Math.abs(area - actual.get(key)) < 1e-7);
  for (const position of triangles(frame.geometry)) {
    let triangle = worldTriangle(position, translation);
    for (let axis = 0; axis < 3; axis++) {
      triangle = clip(triangle, axis, low[axis] + tolerance, 1);
      triangle = clip(triangle, axis, high[axis] - tolerance, -1);
    }
    assert.equal(triangle.length, 0, `${frame.name} still occupies the reserved ice sweep`);
  }
}

function planarArea(polygon) {
  return polygon.reduce((area, a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    return area + a[0] * b[1] - a[1] * b[0];
  }, 0) / 2;
}

function projectedCut(triangle, axis, plane) {
  const otherAxis = axis === 0 ? 2 : 0;
  const points = new Map();
  for (const [i, a] of triangle.entries()) {
    const b = triangle[(i + 1) % 3];
    const first = a[axis] - plane;
    const second = b[axis] - plane;
    if (Math.abs(first) < 1e-10) {
      const point = [a[otherAxis], a[1]];
      points.set(point.join(','), point);
    }
    if (first * second >= 0) continue;
    const t = first / (first - second);
    const point = [a[otherAxis] + t * (b[otherAxis] - a[otherAxis]), a[1] + t * (b[1] - a[1])];
    points.set(point.join(','), point);
  }
  return [...points.values()];
}

function overlapWithLiner(polygon, liner) {
  const direction = Math.sign(planarArea(liner));
  for (const [index, a] of liner.entries()) {
    const b = liner[(index + 1) % liner.length];
    const side = point => direction * ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]));
    const inside = [];
    for (const [i, first] of polygon.entries()) {
      const second = polygon[(i + 1) % polygon.length];
      const d = side(first);
      const e = side(second);
      if (d >= 0) inside.push(first);
      if ((d >= 0) === (e >= 0)) continue;
      const t = d / (d - e);
      inside.push(first.map((value, axis) => value + t * (second[axis] - value)));
    }
    polygon = inside;
  }
  return polygon;
}

const linerFaces = before.slice(12).flatMap(triangle => {
  const [{ normal }] = triangle;
  const axis = normal[0] ? 0 : normal[2] ? 2 : null;
  if (axis === null) return [];
  const plane = triangle[0].point[axis];
  if (![[0, 3.118], [0, 5.642], [2, -7.180]].some(([key, value]) => key === axis && Math.abs(value - plane) < tolerance)) return [];
  return [{ axis, plane, face: triangle.map(({ point }) => [point[axis === 0 ? 2 : 0], point[1]]) }];
});
assert.equal(linerFaces.length, 6);
const originalRimContacts = new Set();
const movingRimContacts = new Set();

const field = connectAgyVerticalCells(THREE, root, { waterEntryCaps: true });
const swept = {};
for (const mesh of field.group.children) {
  const bay = mesh.userData.verticalIceBay;
  const { drops } = LANDING_LAYOUT[bay];
  let minFloor = Infinity;
  let minSide = Infinity;
  let minDepth = Infinity;
  const reachesPocket = new Set();
  for (const [index, triangle] of triangles(mesh.geometry).entries()) {
    const id = field.hitCell({ object: mesh, face: { a: index * 3 } });
    const start = triangle.map(vertex => vertex.point);
    const end = start.map(([x, y, z]) => [x, y - drops[id], z]);
    for (const { axis, plane, face } of linerFaces) {
      const coordinates = start.map(point => point[axis]);
      if (plane < Math.min(...coordinates) || plane > Math.max(...coordinates)) continue;
      const section = projectedCut(start, axis, plane);
      if (section.length !== 2) continue;
      const atRest = overlapWithLiner(section, face);
      if (atRest.length) originalRimContacts.add(id);
      const sweep = [...section, ...section.slice().reverse().map(([u, y]) => [u, y - drops[id]])];
      if (Math.abs(planarArea(overlapWithLiner(sweep, face))) > 1e-10) movingRimContacts.add(id);
    }
    for (const [x, y, z] of clip(end, 1, status.nativeBedY, -1)) {
      reachesPocket.add(id);
      minFloor = Math.min(minFloor, y - status.floorY);
      minSide = Math.min(minSide, x - status.opening.left, status.opening.right - x);
      minDepth = Math.min(minDepth, z - status.opening.back, status.opening.front - z);
    }
  }
  assert.ok(reachesPocket.size > 0 && minFloor >= .010 && minSide >= .003 && minDepth >= .004);
  swept[bay] = { addressesReachingBelowBed: reachesPocket.size,
    floorClearanceM: minFloor, sideClearanceM: minSide, depthClearanceM: minDepth };
}

console.log(JSON.stringify({ modelSha256, fit: status, manifoldTrayEdges: seams.size,
  nativeBasinOuterTrianglesAndWaterUnchanged: true, frontBedPreserved: true,
  exposedFramePlanesMatch: true, remeshedFramesClearOfReservedSweep: true, swept,
  retainedInnerLiner: { atRestContactNodes: [...originalRimContacts].sort(),
    continuousSweepContactNodes: [...movingRimContacts].sort(),
    additionalSweepContactNodes: [...movingRimContacts].filter(id => !originalRimContacts.has(id)).sort() },
  scope: 'Projected swept ice, closed lower basin tray, concealed cabinet frames and retained native inner liner, measured from the exact source geometry.' }, null, 2));
