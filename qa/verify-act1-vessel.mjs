import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { ACT1_VESSEL_SCORE as score, sampleAct1Vessel as sample,
  createAct1Vessel, createAct1VesselWitness, act1BrashClearance } from '../dist/act1-vessel.js';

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
const backdrop = exactNode(indexOf('Act1_Rear_Continuous_Backdrop'));
const floats=gltf.nodes.map((node,index)=>[node,index]).filter(([node])=>/^Act1_Brash_Ice_\d\d$/.test(node.name))
  .map(([,index])=>exactNode(index));
source.add(vessel,front,water,cliff,backdrop,...floats);
source.updateMatrixWorld(true);
const initialPosition = vessel.position.clone();
const initialMaterials = vessel.children.map(mesh=>mesh.material);
const hull = vessel.children.find(mesh=>mesh.userData.name==='Rear Hull');
const hullBounds = new THREE.Box3().setFromObject(hull);
const waterBounds = new THREE.Box3().setFromObject(water);
const cliffBounds = new THREE.Box3().setFromObject(cliff);
const backdropBounds = new THREE.Box3().setFromObject(backdrop);
const approx = (a,b,tol=1e-6) => assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
approx(hullBounds.max.x-hullBounds.min.x,score.dimensions.length);
approx(hullBounds.max.z-hullBounds.min.z,score.dimensions.beam);
approx(waterBounds.min.x,score.rear.basinEntryX);
approx(waterBounds.min.y,score.dimensions.shoreDatum);
const shoreSeparationM = hullBounds.min.z - cliffBounds.max.z;
assert.ok(shoreSeparationM > .009);
for (const [actual,expected] of [[backdropBounds.min.x,score.rearPicture.left],[backdropBounds.max.x,score.rearPicture.right],
  [backdropBounds.min.y,score.rearPicture.bottom],[backdropBounds.max.y,score.rearPicture.top],
  [backdropBounds.min.z,score.rearPicture.z]]) approx(actual,expected);
const calvingLandmarkSpan = [(score.rearPicture.right-score.rearPicture.left)*.5+score.rearPicture.left,
  (score.rearPicture.right-score.rearPicture.left)*.625+score.rearPicture.left];
assert.ok(score.rear.entryX>calvingLandmarkSpan[0] && score.rear.entryX<calvingLandmarkSpan[1]);
const floatSpecs=floats.map(node=>{
  node.geometry.computeBoundingSphere();
  const {center,radius}=node.geometry.boundingSphere;
  return {name:node.name,restX:node.position.x,restZ:node.position.z,radius:radius+center.length()};
});

const control = createAct1Vessel(THREE,{root:source});
assert.ok(control.status().available);
const second = score.clock.seamSecond;
const seam = sample(second);
assert.equal(seam.frame,1981);
assert.equal(seam.pictureFraction,.5);
assert.equal(seam.reliefFraction,.5);
approx(seam.speed,.22);
assert.deepEqual(seam.extension.position,seam.rearPosition);
assert.equal(seam.extension.depthScale,1);
assert.equal(seam.picture.scale,1);
assert.deepEqual(sample(83).rearPosition,score.rear.berth);
assert.equal(sample(83).speed,0);

const witnessScene = new THREE.Scene();
const witness = createAct1VesselWitness(THREE,{root:source,witnessScene});
const samples = [];
let previous = -Infinity;
let measuredOffsets = 0;
let closestFloeClearance=Infinity;
const displaced=new Set();
for (let frame=1141;frame<=5701;frame++) {
  const t=(frame-1)/30;
  const pose=control.update(t);
  assert.ok(pose.distance + 1e-12 >= previous);
  assert.equal(pose.pictureFraction+pose.reliefFraction,1);
  assert.equal(control.status().normalFrontOverlay,false);
  assert.equal(vessel.visible,pose.reliefFraction>.0001 && pose.alpha>.002);
  previous=pose.distance;
  if (vessel.visible) {
    const world=vessel.getWorldPosition(new THREE.Vector3());
    assert.ok(world.distanceTo(new THREE.Vector3(...pose.rearPosition))<1e-6);
    approx(world.y,score.dimensions.waterline);
    measuredOffsets++;
  }
  for (const [i,floe] of floatSpecs.entries()) {
    const floatZ=act1BrashClearance(pose,floe);
    approx(floats[i].position.z,floatZ,.000021);
    if(floatZ-floe.restZ>.0002)displaced.add(floe.name);
    if(pose.alpha>.002&&pose.extension.position[1]<score.dimensions.waterline+.036&&
      Math.abs(pose.rearPosition[0]-floe.restX)<score.dimensions.length/2+floe.radius) {
      closestFloeClearance=Math.min(closestFloeClearance,floatZ-floe.radius-(score.rear.berth[2]+score.dimensions.beam/2));
    }
  }
  if([1741,1921,1981,2041,2491,5401,5701].includes(frame)) {
    const mock = witness.update(t);
    assert.equal(mock.second,pose.second);
    for(const [i,fraction] of [mock.frontFraction,mock.rearFraction].entries()) {
      const meshGroup=witnessScene.children[i];
      assert.equal(meshGroup.visible,mock.alpha>.002 && fraction>.0001);
      for(const [j,mesh] of meshGroup.children.entries()) assert.equal(mesh.geometry,vessel.children[j].geometry);
    }
    samples.push({frame,t,stage:pose.stage,fractions:[pose.pictureFraction,pose.reliefFraction],
      rearPosition:pose.rearPosition,picture:pose.picture,extension:pose.extension,brashDisplaced:control.status().brashDisplaced,
      rearVisible:vessel.visible});
  }
}
assert.ok(closestFloeClearance>=.00799,closestFloeClearance);
assert.ok(displaced.size>=4);
assert.equal(front.material,approvedFrontMaterial);
assert.equal(front.geometry,approvedFrontGeometry);
assert.ok(vessel.children.every((mesh,i)=>mesh.material!==initialMaterials[i]));
witness.dispose();
control.dispose();
assert.equal(witnessScene.children.length,0);
assert.ok(vessel.position.equals(initialPosition));
assert.ok(vessel.children.every((mesh,i)=>mesh.material===initialMaterials[i]));
assert.equal(vessel.visible,true);
for (const [i,floe] of floatSpecs.entries()) approx(floats[i].position.z,floe.restZ);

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
  rearPictureBoundsM:[backdropBounds.min.toArray(),backdropBounds.max.toArray()],rearSeam:seam.rearPosition,
  rearSeamAtSeconds:seam.second,rearSeamSpeedMperS:seam.speed,berth:score.rear.berth,
  minimumDynamicFloeBeamGapM:closestFloeClearance,displacedOriginalBrash:[...displaced],
  originalNativeGeometryAndMaterialsRestored:true,originalFrontGeometryAndMaterialReferencesUntouched:true,
  loaderRawAndSanitizedIdentityVerified:true,missingOptionalVesselHandled:true,
  totalClockSamples:4561,verifiedRearWorldPoses:measuredOffsets,samples,
  scope:'Exact GLB positions, rear picture bounds, native handoff, static cliff clearance and conservative moving brash envelope. The separate archived witness and physical fabrication have different scopes.',
};
await writeFile(process.argv[2] || new URL('act1-vessel-exact.json',import.meta.url),JSON.stringify(receipt,null,2)+'\n');
console.log('Passed exact Act 1 rear vessel, shared handoff, GLTFLoader aliases and frozen approved input.');
