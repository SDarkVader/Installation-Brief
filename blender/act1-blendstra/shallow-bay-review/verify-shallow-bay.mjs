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

const [review,focus,native,receipt]=await Promise.all([
  readGlb(local('shallow-bay.glb')),readGlb(local('../act1-focus.glb')),
  readGlb(process.argv[2]??'/tmp/ant021-editable-act1/ant021-source.glb'),readFile(local('receipt.json'),'utf8').then(JSON.parse),
]);
assert.equal(review.hash,receipt.asset.sha256);
assert.equal(focus.hash,receipt.focusSourceSha256);
assert.equal(native.hash,receipt.nativeSourceSha256);
const byName = file => new Map(file.doc.nodes.map(node=>[node.name,node]));
const delivered=byName(review), originalFocus=byName(focus), originalNative=byName(native);
const addresses=[...delivered.keys()].filter(name=>/^[A-H]-\d\d-\d\d$/.test(name??''));
assert.equal(addresses.length,800);
for(const address of addresses){
  comparePrimitives(focus,originalFocus.get(address),review,delivered.get(address));
  if(address!==shallowBay.cell) assert.deepEqual(originalFocus.get(address).translation,delivered.get(address).translation);
}
for(const name of receipt.nativeVesselParts)comparePrimitives(native,originalNative.get(name),review,delivered.get(name));
comparePrimitives(focus,originalFocus.get('Act1_Level_Water_Surface'),review,delivered.get('Act1_Level_Water_Surface'));

function translations(clip, name, property='translation'){
  const track=clip.channels.find(({target})=>target.path===property&&review.doc.nodes[target.node].name===name);
  const sampler=clip.samplers[track.sampler];
  const keys=channelData(review,sampler.output);
  return Array.from({length:keys.length/12},(_,i)=>[0,4,8].map(axis=>keys.readFloatLE(i*12+axis)));
}
const clocks=[0,126,294,420], checked={};
const approx=(actual, expected)=>assert.ok(Math.abs(actual-expected)<.000001,`${actual} ${expected}`);
for(const clip of review.doc.animations){
  assert(Object.hasOwn(shallowBayStates,clip.name));
  assert.deepEqual(clip.channels.filter(({target})=>addresses.includes(review.doc.nodes[target.node].name))
    .map(({target})=>review.doc.nodes[target.node].name),[shallowBay.cell]);
  const hull=translations(clip,shallowBay.bow);
  const cell=translations(clip,shallowBay.cell);
  const brash=translations(clip,'Act1_Brash_Ice_08');
  const wake=translations(clip,shallowBay.wake[0],'scale');
  const ripple=translations(clip,shallowBay.ripple,'scale');
  assert.equal(hull.length,421);
  for(const frame of clocks){
    const computed=sampleShallowBay(frame/420,clip.name,receipt.layout);
    assert.deepEqual(computed,sampleShallowBay(frame/420,clip.name,receipt.layout));
    hull[frame].forEach((value,axis)=>approx(value,computed.boat[axis]));
    approx(cell[frame][1],computed.cellY);
    approx(brash[frame][2],computed.floes.Act1_Brash_Ice_08[2]);
    approx(wake[frame][2],computed.wake[0].scale[2]);
    approx(ripple[frame][2],computed.ripple.scale[2]);
  }
  checked[clip.name]={frame126CellOffsetM:cell[126][1],frame294BrashZ:brash[294][2],frame294WakeZScale:wake[294][2]};
}
assert.equal(Object.keys(checked).length,2);
assert(checked['Sheltered Passage'].frame126CellOffsetM-checked['Strong Wake'].frame126CellOffsetM>.03);
const result={sha256:review.hash,exactCoastMeshes:addresses.length,exactNativeVesselMeshes:receipt.nativeVesselParts.length,
  exactStaticSeaMesh:true,unchangedActuatorAddresses:799,framesChecked:clocks,states:checked};
await writeFile(local('geometry-validation.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
