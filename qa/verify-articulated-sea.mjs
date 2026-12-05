import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as THREE from '../dist/vendor/three.module.min.js';
import { connectArticulatedSea } from '../dist/articulated-sea.js';

const root = new URL('../dist/', import.meta.url);
const files = (await readdir(root)).filter(file => /^ant021-model\.\d+\.bin$/.test(file)).sort();
const model = Buffer.concat(await Promise.all(files.map(file => readFile(new URL(file, root)))));
assert.equal(model.readUInt32LE(0), 0x46546c67);
const jsonLength = model.readUInt32LE(12);
const gltf = JSON.parse(model.subarray(20, 20 + jsonLength));
const bytes = 28 + jsonLength;
const source = new THREE.Group();
const sourceNode = gltf.nodes.find(node => node.name === 'Act1_Level_Water_Surface');
const basinNode = gltf.nodes.find(node => node.name === 'Act1_Water_Basin');
assert.ok(sourceNode && basinNode && !sourceNode.translation && !sourceNode.rotation && !sourceNode.scale);

function accessor(index) {
  const spec = gltf.accessors[index], view = gltf.bufferViews[spec.bufferView];
  assert.equal(view.buffer, 0);
  assert.ok(!view.byteStride);
  const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[spec.componentType];
  const size = { SCALAR: 1, VEC3: 3 }[spec.type];
  const data = new Type(model.buffer, model.byteOffset + bytes + (view.byteOffset ?? 0) + (spec.byteOffset ?? 0), spec.count * size);
  return new THREE.BufferAttribute(data.slice(), size);
}
function construct(node) {
  const primitive = gltf.meshes[node.mesh].primitives[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', accessor(primitive.attributes.POSITION));
  geometry.setAttribute('normal', accessor(primitive.attributes.NORMAL));
  geometry.setIndex(accessor(primitive.indices));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide }));
  mesh.name = node.name;
  if (node.translation) mesh.position.fromArray(node.translation);
  if (node.rotation) mesh.quaternion.fromArray(node.rotation);
  source.add(mesh);
  return mesh;
}

const water = construct(sourceNode);
const basin = construct(basinNode);
const staticBasin = basin.geometry.getAttribute('position').array.slice();
for (const node of gltf.nodes.filter(node => /^Act1_Brash_Ice_\d{2}$/.test(node.name))) construct(node);
const original = water.geometry.getAttribute('position').array.slice();
const ocean = connectArticulatedSea(THREE, source);
assert.equal(ocean.status().positions, 4025);
assert.equal(ocean.status().triangles, 7680);
assert.equal(ocean.status().brashFloaters, 12);
const measure = () => ocean.mesh.geometry.getAttribute('position').array.slice();
const opts = { time: 8.25, level: .43, surge: .08, tint: '#62cbea' };
ocean.update(opts);
const before = measure();
const normalsBefore = ocean.mesh.geometry.getAttribute('normal').array.slice();
const beforeProof = ocean.proof();
ocean.update({ ...opts, time: 9.12 });
const later = measure();
const response = before.reduce((sum, value, index) => sum + (Math.abs(later[index] - value) > .00005 ? 1 : 0), 0);
assert.ok(response > 2800, response);
const normalsAfter = ocean.mesh.geometry.getAttribute('normal').array;
let normalsChanged = 0;
for(let i = 0; i < normalsAfter.length; i += 3) {
  if(Math.hypot(normalsBefore[i]-normalsAfter[i],normalsBefore[i+1]-normalsAfter[i+1],normalsBefore[i+2]-normalsAfter[i+2])>.001) normalsChanged++;
}
assert.ok(normalsChanged > 3000, normalsChanged);
assert.equal(beforeProof.maxHorizontalM, 0);
assert.equal(beforeProof.perimeterDriftM, 0);
assert.equal(beforeProof.perimeterVertices, 368);
assert.ok(beforeProof.floats.some(float => Math.abs(float.liftM) > .004));

const isolated = { ...opts, bays: { E: { lift: -.045, pulse: 1, color: '#eab187' } } };
ocean.update(isolated);
const pulsing = measure();
const partitionedResponse = Object.fromEntries([...`ABCDEFGH`].map(bay => [bay, 0]));
const { xMin, xMax } = ocean.status().bounds;
for (let p = 0; p < pulsing.length; p += 3) {
  const u = (pulsing[p] - xMin) / (xMax - xMin);
  const bay = 'ABCDEFGH'[Math.min(7, Math.floor(u * 8))];
  partitionedResponse[bay] = Math.max(partitionedResponse[bay], Math.abs(pulsing[p+1] - before[p+1]));
}
assert.ok(partitionedResponse.E > .010);
for (const bay of 'ABCGH') assert.equal(partitionedResponse[bay], 0);
assert.ok(partitionedResponse.D < partitionedResponse.E * .75);
assert.ok(partitionedResponse.F < partitionedResponse.E * .75);

let minY = Infinity, maxY = -Infinity;
let maxPerimeter = 0, foamPeak = 0;
const t = performance.now();
for (let i = 0; i < 151; i++) {
  const bays = [...'ABCDEFGH'].map((_, j) => ({ lift: .065 * Math.sin(i + j), pulse: 1, colour: '#bad2e3' }));
  ocean.update({ time: i / 30, bays, level: i % 2, surge: 1 });
  const status = ocean.status();
  minY = Math.min(minY, status.lowM);
  maxY = Math.max(maxY, status.highM);
  foamPeak = Math.max(foamPeak, status.maxFoam);
  maxPerimeter = Math.max(maxPerimeter, ocean.proof().perimeterDriftM);
}
const cpuWithMeasurementMs = (performance.now() - t) / 151;
const t2 = performance.now();
for (let i = 0; i < 151; i++) ocean.update({ time: i / 30, surge: .6 });
const cpuUpdateMs = (performance.now() - t2) / 151;
assert.ok(minY >= -.0340001 && maxY <= .0360001 && minY < -.025 && maxY > .025);
assert.equal(maxPerimeter, 0);
assert.deepEqual(basin.geometry.getAttribute('position').array, staticBasin);
assert.ok(measure().every((value, i) => i % 3 === 1 || value === original[i]));
source.visible = false;
assert.equal(ocean.status().visible, false);
source.visible = true;
assert.equal(ocean.status().visible, true);
const bounds = new THREE.Box3().setFromObject(basin);
const waterBounds = ocean.status().bounds;
const actual = {
  sourceSha256: createHash('sha256').update(model).digest('hex'),
  waterGeometry: { vertices: water.geometry.getAttribute('position').count, triangles: water.geometry.index.count / 3,
    widthM: ocean.status().widthM, depthM: ocean.status().depthM, datumM: ocean.status().originalDatumM,
    waterPlan: waterBounds, basinLipTopM: bounds.max.y,
    fittedInsetsM: [waterBounds.xMin - bounds.min.x, bounds.max.x - waterBounds.xMax,
      waterBounds.zMin - bounds.min.z, bounds.max.z - waterBounds.zMax] },
  positionsChangedByTime: response, normalsChangedByTime: normalsChanged, exactHorizontalDriftM: 0, pinnedPerimeterVertices: beforeProof.perimeterVertices,
  stressTravelM: [minY, maxY], maxPerimeterDriftM: maxPerimeter, foamPeak,
  isolatedEPulseDifferencePerBayM: partitionedResponse, floatingOriginalMeshes: beforeProof.floats,
  cpuUpdateMs, cpuWithMeasurementMs,
  limitation: 'Digital mesh and material input checks on exact Antigravity source. Browser frame time and physical clearance are separate checks.',
};
const receipt = process.argv[2] || fileURLToPath(new URL('articulated-sea-exact.json', import.meta.url));
await writeFile(receipt, JSON.stringify(actual,null,2) + '\n');
console.log(JSON.stringify(actual));
