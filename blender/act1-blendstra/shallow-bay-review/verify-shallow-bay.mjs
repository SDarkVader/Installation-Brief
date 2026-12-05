import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {shallowBay,shallowBayStates,sampleShallowBay} from './shallow-bay-model.mjs';

const local = name => new URL(name, import.meta.url);
async function readGlb(path) {
  const bytes = await readFile(path);
  assert.equal(bytes.readUInt32LE(0),0x46546c67);
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const jsonLength = bytes.readUInt32LE(12);
  return {doc:JSON.parse(bytes.subarray(20,20+jsonLength)),bin:bytes.subarray(28+jsonLength),
    hash:createHash('sha256').update(bytes).digest('hex')};
}

function channelData(file,index) {
  const a=file.doc.accessors[index], view=file.doc.bufferViews[a.bufferView];
  const bytes={5126:4,5123:2,5125:4,5121:1}[a.componentType];
  const channels={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
  assert.ok(bytes&&channels&&!view.byteStride);
  const start=(view.byteOffset??0)+(a.byteOffset??0);
  return file.bin.subarray(start,start+a.count*bytes*channels);
}

function comparePrimitives(source,srcNode,delivery,dstNode) {
  const native=source.doc.meshes[srcNode.mesh].primitives;
  const review=delivery.doc.meshes[dstNode.mesh].primitives;
  assert.equal(native.length,review.length);
  for (const [i,a] of native.entries()) {
    const b=review[i];
    assert.deepEqual(Object.keys(a.attributes),Object.keys(b.attributes));
    for(const key of Object.keys(a.attributes)) assert.deepEqual(channelData(source,a.attributes[key]),channelData(delivery,b.attributes[key]));
    assert.deepEqual(channelData(source,a.indices),channelData(delivery,b.indices));
  }
}

const bundledOnly=process.argv[2]==='--bundled-only';
const [review,receipt]=await Promise.all([
  readGlb(local('shallow-bay.glb')),readFile(local('receipt.json'),'utf8').then(JSON.parse),
]);
assert.equal(review.hash,receipt.asset.sha256);
if(bundledOnly){
  const fullReceipt=JSON.parse(await readFile(local('geometry-validation.json'),'utf8'));
  assert.equal(review.hash,fullReceipt.sha256,'The bundled GLB must match the archival geometry check');
}
const byName = file => new Map(file.doc.nodes.map(node=>[node.name,node]));
const delivered=byName(review);
const addresses=review.doc.nodes.map(node=>node.name).filter(name=>/^[A-H]-\d\d-\d\d$/.test(name??''));
assert.equal(addresses.length,800);
const addressSet=new Set(addresses);
assert.equal(addressSet.size,800);
for(const bay of 'ABCDEFGH') for(let row=0;row<10;row++) for(let column=0;column<10;column++){
  const address=`${bay}-0${row}-0${column}`;
  assert.ok(addressSet.has(address)&&review.doc.meshes[delivered.get(address).mesh]?.primitives.length,`Missing ice mesh ${address}`);
}
const waterSurface=delivered.get('Act1_Level_Water_Surface');
assert.ok(review.doc.meshes[waterSurface?.mesh]?.primitives.length,'Missing modeled water surface');
if(!bundledOnly){
  const [focus,native]=await Promise.all([
    readGlb(local('../act1-focus.glb')),readGlb(process.argv[2]??'/tmp/ant021-editable-act1/ant021-source.glb'),
  ]);
  assert.equal(focus.hash,receipt.focusSourceSha256);
  assert.equal(native.hash,receipt.nativeSourceSha256);
  const originalFocus=byName(focus),originalNative=byName(native);
  for(const address of addresses){
    comparePrimitives(focus,originalFocus.get(address),review,delivered.get(address));
    if(!shallowBay.cells.includes(address)) assert.deepEqual(originalFocus.get(address).translation,delivered.get(address).translation);
  }
  for(const name of receipt.nativeVesselParts)comparePrimitives(native,originalNative.get(name),review,delivered.get(name));
  comparePrimitives(focus,originalFocus.get('Act1_Level_Water_Surface'),review,waterSurface);
}
const vessel=delivered.get(shallowBay.bow);
assert.deepEqual(vessel.scale,[shallowBay.vesselScale,shallowBay.vesselScale,shallowBay.vesselScale]);
const near=Math.SQRT1_2;
assert.deepEqual(vessel.rotation,[0,near,0,near]);
assert.equal(vessel.children.length,8);
assert.deepEqual(new Set(vessel.children.map(index=>review.doc.nodes[index].name)),new Set(receipt.nativeVesselParts));
const meshBounds=node=>{
  const prim=review.doc.meshes[node.mesh].primitives[0];
  const a=review.doc.accessors[prim.attributes.POSITION];
  return [a.min,a.max];
};
const [hullMin,hullMax]=meshBounds(delivered.get('Rear Hull'));
for(const part of receipt.nativeVesselParts){
  const [lo,hi]=meshBounds(delivered.get(part));
  assert(lo[0]>=hullMin[0]&&hi[0]<=hullMax[0]&&lo[2]>=hullMin[2]&&hi[2]<=hullMax[2]&&lo[1]>=hullMin[1]);
}

const intervals=shallowBay.fps*shallowBay.seconds;
const approx=(actual, expected)=>assert.ok(Math.abs(actual-expected)<.000001,`${actual} ${expected}`);
function translations(clip, name, property='translation'){
  const track=clip.channels.find(({target})=>target.path===property&&review.doc.nodes[target.node].name===name);
  assert.ok(track,`Missing ${name} ${property} in ${clip.name}`);
  const sampler=clip.samplers[track.sampler];
  assert.equal(sampler.interpolation??'LINEAR','LINEAR');
  const stamps=channelData(review,sampler.input);
  const keys=channelData(review,sampler.output);
  assert.equal(stamps.length,(intervals+1)*4);
  assert.equal(keys.length,(intervals+1)*12);
  for(let frame=0;frame<=intervals;frame++) approx(stamps.readFloatLE(frame*4),frame/shallowBay.fps);
  return Array.from({length:keys.length/12},(_,i)=>[0,4,8].map(axis=>keys.readFloatLE(i*12+axis)));
}
const clocks=[0,126,210,294,420], checked={};
const hullLo=[hullMin[2],hullMin[1],-hullMax[0]].map(value=>value*shallowBay.vesselScale);
const hullHi=[hullMax[2],hullMax[1],-hullMin[0]].map(value=>value*shallowBay.vesselScale);
const [shelfLo,shelfHi]=meshBounds(delivered.get('Shallow Bay Landing · low ice step'));
const [boardLo,boardHi]=meshBounds(delivered.get(shallowBay.gangway));
approx(hullHi[2]-hullLo[2],shallowBay.length);
approx(hullHi[0]-hullLo[0],shallowBay.beam);
approx(shelfHi[2],shallowBay.landing.frontZ);
approx(shelfHi[1],shallowBay.landing.top);
const landing={};
for(const clip of review.doc.animations){
  assert(Object.hasOwn(shallowBayStates,clip.name));
  assert.deepEqual(clip.channels.filter(({target})=>addressSet.has(review.doc.nodes[target.node].name))
    .map(({target})=>[review.doc.nodes[target.node].name,target.path]),shallowBay.cells.map(name=>[name,'translation']));
  const hull=translations(clip,shallowBay.bow);
  const cells=Object.fromEntries(shallowBay.cells.map(id=>[id,translations(clip,id)]));
  const brash=translations(clip,'Act1_Brash_Ice_08');
  const wake=translations(clip,shallowBay.wake[0],'scale');
  const ripple=translations(clip,shallowBay.ripple,'scale');
  const board=translations(clip,shallowBay.gangway,'scale');
  const boardPosition=translations(clip,shallowBay.gangway);
  assert(hull[0][2]+hullLo[2]>shallowBay.entryBoundary[2]);
  assert(hull.at(-1)[2]+hullHi[2]<shallowBay.entryBoundary[2]);
  assert(hull.every((pos,i)=>i===0||(pos[2]<hull[i-1][2]&&pos[0]===hull[i-1][0]&&pos[1]===hull[i-1][1])));
  for(const frame of clocks){
    const computed=sampleShallowBay(frame/420,clip.name,receipt.layout);
    assert.deepEqual(computed,sampleShallowBay(frame/420,clip.name,receipt.layout));
    hull[frame].forEach((value,axis)=>approx(value,computed.boat[axis]));
    for(const id of shallowBay.cells){
      approx(cells[id][frame][1],computed.cells[id]);
      approx(cells[id][frame][0],cells[id][0][0]);
      approx(cells[id][frame][2],cells[id][0][2]);
    }
    approx(brash[frame][0],computed.floes.Act1_Brash_Ice_08[0]);
    approx(wake[frame][0],computed.wake[0].scale[0]);
    approx(ripple[frame][2],computed.ripple.scale[2]);
    approx(board[frame][2],computed.gangway.scale[2]);
    boardPosition[frame].forEach((value,axis)=>approx(value,computed.gangway.position[axis]));
  }
  const [stopX,stopY,stopZ]=hull.at(-1),[boardX,boardY,boardZ]=boardPosition.at(-1);
  const gateWidthMargin=Math.min(stopX+hullLo[0]-shallowBay.gate[0],shallowBay.gate[1]-stopX-hullHi[0]);
  const bedClearance=stopY+hullLo[1]-shallowBay.bed;
  const sternPastSill=shallowBay.entryBoundary[2]-stopZ-hullHi[2];
  assert.ok(gateWidthMargin>.039&&bedClearance>.033&&sternPastSill>.02);
  approx(bedClearance,receipt.minHullToModeledBedM);
  approx(board[0][2],.001);
  board.at(-1).forEach(scale=>approx(scale,1));
  approx(stopZ+hullLo[2]-boardZ-boardHi[2],receipt.landingBoard.gapToHullM);
  approx(boardY+boardLo[1]-shelfHi[1],receipt.landingBoard.bottomOverShelfM);
  assert.ok(boardZ+boardLo[2]<shelfHi[2]&&boardZ+boardHi[2]>shelfLo[2]&&
    boardX+boardLo[0]>shelfLo[0]&&boardX+boardHi[0]<shelfHi[0],'Extended board must reach the shelf');
  landing[clip.name]={gateWidthMarginM:gateWidthMargin,bedClearanceM:bedClearance,sternPastSillM:sternPastSill};
  checked[clip.name]={frame294CellOffsetsM:Object.fromEntries(shallowBay.cells.map(id=>[id,cells[id][294][1]])),
    frame294BrashX:brash[294][0],frame294WakeWidthScale:wake[294][0],finalBoardScale:board[420][2]};
}
assert.equal(Object.keys(checked).length,2);
assert(checked['Sheltered Passage'].frame294CellOffsetsM[shallowBay.cell]-checked['Strong Wake'].frame294CellOffsetsM[shallowBay.cell]>.01);
const result={sha256:review.hash,exactCoastMeshes:addresses.length,exactNativeVesselMeshes:receipt.nativeVesselParts.length,
  exactStaticSeaMesh:true,unchangedActuatorAddresses:797,inwardFullHullCrossingVerified:true,
  allNativePartsWithinSweptHullPlanEnvelope:true,framesChecked:clocks,states:checked};
if(bundledOnly){
  console.log(JSON.stringify({mode:'bundled-only',sha256:review.hash,coastAddresses:addresses.length,
    unanimatedActuatorAddresses:addresses.length-shallowBay.cells.length,vesselMeshParts:vessel.children.length,
    inwardFullHullCrossingVerified:true,frameCountPerState:intervals+1,framesChecked:clocks,landing,states:checked}));
}else{
  await writeFile(local('geometry-validation.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
}
