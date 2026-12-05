import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { ACT1_VESSEL_SCORE as score, sampleAct1Vessel as sample,
  createAct1Vessel, createAct1VesselWitness } from '../dist/act1-vessel.js';

const folder = new URL('../dist/',import.meta.url);
const files = (await readdir(folder)).filter(file=>/^ant021-model\.\d+\.bin$/.test(file)).sort();
const model = Buffer.concat(await Promise.all(files.map(file=>readFile(new URL(file,folder)))));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const film = await readFile(new URL('media/ANT-021_Approved_Panorama_Slower_Approach.mp4',folder));
assert.equal(hash(film),score.frontChart.filmSHA256);
assert.equal(hash(model),'d28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1');
assert.equal(model.readUInt32LE(0),0x46546c67);
const length = model.readUInt32LE(12);
const gltf = JSON.parse(model.subarray(20,20+length));
const binary = 28+length;

function readPositions(primitive) {
  const accessor = gltf.accessors[primitive.attributes.POSITION];
  const view = gltf.bufferViews[accessor.bufferView];
  assert.equal(accessor.componentType,5126);
  assert.equal(accessor.type,'VEC3');
  const bytes = binary + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? 12;
  return Array.from({length:accessor.count*3},(_,i)=>model.readFloatLE(bytes + (i/3|0)*stride + (i%3)*4));
}

function exactNode(index,{alias = 'loader'} = {}) {
  const raw = gltf.nodes[index];
  const primitives = raw.mesh === undefined ? [] : gltf.meshes[raw.mesh].primitives;
  const node = primitives.length ? new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial()) : new THREE.Group();
  if (primitives.length) {
    node.geometry.setAttribute('position',new THREE.Float32BufferAttribute(primitives.flatMap(readPositions),3));
  }
  node.name = alias === 'raw' ? raw.name : raw.name.replace(/\s/g,'_');
  if (alias === 'loader') node.userData.name = raw.name;
  if (raw.matrix) new THREE.Matrix4().fromArray(raw.matrix).decompose(node.position,node.quaternion,node.scale);
  else {
    if (raw.translation) node.position.fromArray(raw.translation);
    if (raw.rotation) node.quaternion.fromArray(raw.rotation);
    if (raw.scale) node.scale.fromArray(raw.scale);
  }
  for (const child of raw.children ?? []) node.add(exactNode(child,{alias}));
  return node;
}

const indexOf = name => gltf.nodes.findIndex(node=>node.name===name);
const rawVessel = indexOf(score.nativeVessel);
assert.ok(rawVessel >= 0);
assert.equal(gltf.nodes[rawVessel].children.length,score.parts);
const source = new THREE.Group();
const vessel = exactNode(rawVessel);
const front = exactNode(indexOf('Panorama_Picture'));
const approvedFrontGeometry = front.geometry;
const approvedFrontMaterial = front.material;
const water = exactNode(indexOf('Act1_Level_Water_Surface'));
const cliff = exactNode(indexOf('Act1_Stationary_Ice_Cliff'));
source.add(vessel,front,water,cliff);
source.updateMatrixWorld(true);
const initialPosition = vessel.position.clone();
const initialMaterials = vessel.children.map(mesh=>mesh.material);
const hull = vessel.children.find(mesh=>mesh.userData.name==='Rear Hull');
const hullBounds = new THREE.Box3().setFromObject(hull);
const waterBounds = new THREE.Box3().setFromObject(water);
const cliffBounds = new THREE.Box3().setFromObject(cliff);
const approx = (a,b,tol=1e-6) => assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
approx(hullBounds.max.x-hullBounds.min.x,score.dimensions.length);
approx(hullBounds.max.z-hullBounds.min.z,score.dimensions.beam);
approx(waterBounds.min.x,score.rear.entryX);
approx(waterBounds.min.y,score.dimensions.shoreDatum);
const shoreSeparationM = hullBounds.min.z - cliffBounds.max.z;
assert.ok(shoreSeparationM > .009);
const frontBounds = new THREE.Box3().setFromObject(front);
approx(sample(66).chart.point[0],frontBounds.min.x);
approx(sample(66).chart.point[2],frontBounds.min.z);

const control = createAct1Vessel(THREE,{root:source});
assert.ok(control.status().available);
const second = score.clock.seamSecond;
const seam = sample(second);
assert.equal(seam.frame,1981);
assert.equal(seam.frontFraction,.5);
assert.equal(seam.rearFraction,.5);
approx(seam.speed,.22);

const witnessScene = new THREE.Scene();
const witness = createAct1VesselWitness(THREE,{root:source,witnessScene});
const samples = [];
let previous = -Infinity;
let measuredOffsets = 0;
for (let frame=1141;frame<=5701;frame++) {
  const t=(frame-1)/30;
  const pose=control.update(t);
  assert.ok(pose.distance + 1e-12 >= previous);
  assert.equal(pose.frontFraction+pose.rearFraction,1);
  assert.equal(pose.chart.drawInNormalRoom,false);
  assert.equal(vessel.visible,t>65.227 && pose.alpha>.002);
  previous=pose.distance;
  if (vessel.visible) {
    const world=vessel.getWorldPosition(new THREE.Vector3());
    assert.ok(world.distanceTo(new THREE.Vector3(...pose.rearPosition))<1e-6);
    approx(world.y,score.dimensions.waterline);
    measuredOffsets++;
  }
  if([1921,1981,2041,2491,5401,5701].includes(frame)) {
    const mock = witness.update(t);
    assert.equal(mock.distance,pose.distance);
    for(const [i,fraction] of [pose.frontFraction,pose.rearFraction].entries()) {
      const meshGroup=witnessScene.children[i];
      assert.equal(meshGroup.visible,pose.alpha>.002 && fraction>.0001);
      for(const [j,mesh] of meshGroup.children.entries()) assert.equal(mesh.geometry,vessel.children[j].geometry);
    }
    samples.push({frame, t, stage:pose.stage, fractions:[pose.frontFraction,pose.rearFraction],
      rearPosition:pose.rearPosition, chart:pose.chart, rearVisible:vessel.visible});
  }
}
assert.equal(front.material,approvedFrontMaterial);
assert.equal(front.geometry,approvedFrontGeometry);
assert.ok(vessel.children.every((mesh,i)=>mesh.material!==initialMaterials[i]));
witness.dispose();
control.dispose();
assert.equal(witnessScene.children.length,0);
assert.ok(vessel.position.equals(initialPosition));
assert.ok(vessel.children.every((mesh,i)=>mesh.material===initialMaterials[i]));
assert.equal(vessel.visible,true);

for(const alias of ['raw','underscore-only']) {
  const root=new THREE.Group();
  root.add(exactNode(rawVessel,{alias}));
  const fixture=createAct1Vessel(THREE,{root});
  assert.equal(fixture.status().available,true,alias);
  fixture.dispose();
}
const absent = createAct1Vessel(THREE,{root:new THREE.Group()});
assert.equal(absent.status().available,false);
absent.update(second);
absent.dispose();

const receipt={
  modelSha256:hash(model),approvedFilmSha256:hash(film),sourceNativeMeshCount:score.parts,
  fittedWaterDatumM:waterBounds.min.y,fittedVesselWaterlineM:score.dimensions.waterline,
  rearHullZSeparationFromStationaryIceM:shoreSeparationM,nativeHullBoundsM:[hullBounds.min.toArray(),hullBounds.max.toArray()],
  originalNativeGeometryAndMaterialsRestored:true,originalFrontGeometryAndMaterialReferencesUntouched:true,
  loaderRawAndSanitizedIdentityVerified:true,missingOptionalVesselHandled:true,
  totalClockSamples:4561,verifiedRearWorldPoses:measuredOffsets,samples,
  scope:'Exact GLB positions, split aperture geometry, cue state and static ice Z separation. Dynamic sea, brash, fabrication clearance and front film playback are separate evidence.',
};
await writeFile(process.argv[2] || new URL('act1-vessel-exact.json',import.meta.url),JSON.stringify(receipt,null,2)+'\n');
console.log('Passed exact Act 1 rear vessel, shared handoff, GLTFLoader aliases and frozen approved input.');
