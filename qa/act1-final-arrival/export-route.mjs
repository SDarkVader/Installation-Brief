import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from '../../dist/vendor/three.module.min.js';
import { createWallWater } from '../../dist/wall-water.js';

const [out] = process.argv.slice(2);
assert.ok(out, 'Pass a scratch output path as the first argument');
const read = path => readFileSync(new URL(`../../dist/${path}`, import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const app = read('app.js');
const script = app.toString();
const duration = Number(script.match(/arrivalWalk: \{ active: false, t: 0, duration: (\d+(?:\.\d+)?) /)?.[1]);
assert.ok(duration > 0 && script.includes('arrivalPosCurve.getPointAt(k, perspCamera.position)'));
function curve(id) {
  const block = script.match(new RegExp(`const ${id} = new THREE.CatmullRomCurve3\\(\\[([^\\]]+)\\]\\);`))?.[1];
  assert.ok(block, `Expected ${id} in the candidate app`);
  const points = Array.from(block.matchAll(/Vector3\(([^)]+)\)/g), match => new THREE.Vector3(...match[1].split(',').map(Number)));
  assert.ok(points.length >= 3);
  return new THREE.CatmullRomCurve3(points);
}
const route = curve('arrivalPosCurve'), target = curve('arrivalTargetCurve');
const sampleCount = 601;
const samples = Array.from({ length: sampleCount }, (_, index) => {
  const t = index / (sampleCount - 1), progress = t * t * (3 - 2 * t);
  return { seconds: t * duration, progress, position: route.getPointAt(progress).toArray(),
    target: target.getPointAt(progress).toArray(), tangent: route.getTangentAt(progress).toArray() };
});
const partNames = read('index.html').toString().match(/<meta\s+name="ant021-model-parts"\s+content="([^"]+)"/)[1].split(/\s+/);
const model = Buffer.concat(partNames.map(read));
const jsonLength = model.readUInt32LE(12), gltf = JSON.parse(model.toString('utf8', 20, 20 + jsonLength)), bin = 28 + jsonLength;
const values = [], parts = [];
function attribute(index, componentCount) {
  const accessor = gltf.accessors[index], view = gltf.bufferViews[accessor.bufferView];
  const format = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] }[accessor.componentType];
  assert.ok(format && !accessor.sparse && view.buffer === 0);
  const [unitBytes, readValue] = format;
  const stride = view.byteStride ?? unitBytes * componentCount;
  const offset = bin + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  return (at, component = 0) => model[readValue](offset + stride * at + component * unitBytes);
}
function addTriangles(name, count, getVertex, getIndex) {
  const first = values.length / 9;
  for (let i = 0; i < count; i += 3) {
    const a = getVertex(getIndex(i)), b = getVertex(getIndex(i + 1)), c = getVertex(getIndex(i + 2));
    if (Math.max(a.x, b.x, c.x) < .4 || Math.min(a.x, b.x, c.x) > 6.2 ||
        Math.max(a.z, b.z, c.z) < -8.8 || Math.min(a.z, b.z, c.z) > -4.35 ||
        Math.min(a.y, b.y, c.y) > 2.1 || Math.max(a.y, b.y, c.y) < -.3) continue;
    for (const v of [a, b, c]) values.push(v.x, -v.z, v.y);
  }
  const triangles = values.length / 9 - first;
  if (triangles) parts.push({ name, first, triangles });
}
function walk(index, parent, hidden) {
  const node = gltf.nodes[index];
  const matrix = node.matrix ? new THREE.Matrix4().fromArray(node.matrix) : new THREE.Matrix4().compose(
    new THREE.Vector3(...(node.translation ?? [0, 0, 0])),
    new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(node.scale ?? [1, 1, 1])));
  matrix.premultiply(parent);
  const name = node.name ?? `node ${index}`;
  // Match browser-hidden legacy cue meshes and exclude nonphysical datum markers.
  const excluded = hidden || /^E_Frag_0[1-4](?:_|$)|^Act1_E_Water_Ripple_|^Act1_Caption_|^Extent_Datum$|^Island • survey datum$/.test(name);
  if (node.mesh !== undefined && !excluded) for (const prim of gltf.meshes[node.mesh].primitives) {
    assert.ok(prim.mode === undefined || prim.mode === 4);
    const count = gltf.accessors[prim.indices ?? prim.attributes.POSITION].count;
    const point = attribute(prim.attributes.POSITION, 3);
    addTriangles(name, count, i => new THREE.Vector3(point(i), point(i, 1), point(i, 2)).applyMatrix4(matrix),
      prim.indices === undefined ? i => i : attribute(prim.indices, 1));
  }
  for (const child of node.children ?? []) walk(child, matrix, excluded);
}
for (const index of gltf.scenes[gltf.scene ?? 0].nodes) walk(index, new THREE.Matrix4(), false);
const water = createWallWater(THREE, new THREE.Scene());
for (const pane of water.group.children) for (const mesh of pane.children) {
  const geometry = mesh.geometry;
  addTriangles(mesh.name, geometry.index.count, i => new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('position'), i),
    i => geometry.index.getX(i));
}
const binary = new Float32Array(values);
writeFileSync(resolve(`${out}.bin`), Buffer.from(binary.buffer));
writeFileSync(resolve(`${out}.json`), JSON.stringify({ modelSha256: sha(model), appSha256: sha(app),
  guidedRouteSha256: sha(JSON.stringify(samples)),
  modelTrianglePose: 'Bundled native GLB, with browser-added Perspex test geometry', sourceAxis: 'plan x, minus WebGL z, height',
  durationSeconds: duration, routeLengthM: route.getLength(), samples, parts }));
