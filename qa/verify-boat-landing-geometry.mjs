import assert from 'node:assert/strict';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import {LANDING_LAYOUT} from '../dist/boat-landing-layout.js';
import {sampleBoatLanding} from '../dist/boat-landing.js';
import {createBoatLandingVessel} from '../dist/boat-landing-vessel.js';

const dist=new URL('../dist/',import.meta.url);
const model=Buffer.concat(await Promise.all((await readdir(dist)).filter(name=>/^ant021-model\.\d+\.bin$/.test(name)).sort()
  .map(name=>readFile(new URL(name,dist)))));
const size=model.readUInt32LE(12), bin=28+size;
const contents=JSON.parse(model.subarray(20,20+size));
const lookup=name=>contents.nodes.find(node=>node.name===name);
const layout=JSON.parse(await readFile(new URL('boat-landing-layout-exact.json',import.meta.url),'utf8'));
function object(origin){
  let node;
  if(origin.mesh===undefined)node=new THREE.Group();
  else{
    const source=contents.meshes[origin.mesh].primitives[0];
    const a=contents.accessors[source.attributes.POSITION], v=contents.bufferViews[a.bufferView];
    const raw=new Float32Array(model.buffer,model.byteOffset+bin+(a.byteOffset??0)+(v.byteOffset??0),a.count*3);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(raw.slice(),3));
    node=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial());
  }
  node.name=origin.name;
  node.position.fromArray(origin.translation??[0,0,0]);
  node.quaternion.fromArray(origin.rotation??[0,0,0,1]);
  for(const child of origin.children??[])node.add(object(contents.nodes[child]));
  return node;
}
const scene=new THREE.Group();
scene.add(object(lookup('Relief vessel aperture')));
for(const floe of contents.nodes.filter(node=>/^Act1_Brash_Ice_\d\d$/.test(node.name)))scene.add(object(floe));
scene.updateMatrixWorld(true);
const rig=createBoatLandingVessel(THREE,{root:scene});
const EPS=1e-5;
const near=(a,b,eps=EPS)=>Math.abs(a-b)<=eps;
const bays={};
function continuousBoardSwing(hingePoint){
  const hinge=scene.getObjectByName('Landing board · captive bow hinge');
  const worldToHinge=hinge.matrixWorld.clone().invert();
  let yMin=Infinity,yMax=-Infinity,zMin=0,zMax=-Infinity;
  hinge.traverse(mesh=>{
    if(!mesh.isMesh||mesh.name==='Captured gangway hinge pin')return;
    const pos=mesh.geometry.getAttribute('position');
    for(let i=0;i<pos.count;i++){
      const point=new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).applyMatrix4(worldToHinge);
      yMin=Math.min(yMin,point.y);yMax=Math.max(yMax,point.y);
      zMin=Math.min(zMin,point.z);zMax=Math.max(zMax,point.z);
    }
  });
  assert.ok(yMin>=-1e-7 && zMax<1e-7);
  // Below horizontal, the whole stock remains landward of the hinge. Above
  // horizontal its rearward quarter of the stroke is bounded by the exact stock
  // thickness and the 99° parked rake. That possible reach is all above the bow.
  const overhang=Math.abs(Math.cos(.55*Math.PI));
  const hullwardZ=hingePoint[2]+yMax-zMin*overhang;
  const lowestY=hingePoint[1]-yMax*overhang;
  const native=scene.getObjectByName('Relief vessel aperture');
  let vesselY=-Infinity;
  native.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const box=new THREE.Box3().setFromObject(mesh);
    if(box.min.z<=hullwardZ)vesselY=Math.max(vesselY,box.max.y);
  });
  assert.ok(Number.isFinite(vesselY));
  assert.ok(lowestY>vesselY,`Rotating deck reaches vessel geometry ${lowestY} vs ${vesselY}`);
  return {conservativeClearanceM:lowestY-vesselY,maxHullwardZ:hullwardZ,lowestStockAtHullM:lowestY,highestVesselInReachM:vesselY};
}

for(const [bay,route] of Object.entries(LANDING_LAYOUT)){
  const evidence=layout.bays[bay];
  assert.ok(evidence.initialBowFullClearanceAabbGapM>=.020 && evidence.minInitialHullToSweptBrashM>0);
  assert.ok(evidence.minHullToCellGeometryM>=.010 && evidence.minHullToClearedBrashM>=.009);
  assert.ok(evidence.minimumReceivingWellFaceGapM>=.004 && evidence.bowBehindShoreM>=.0952);
  let early=0,peakDepth=0,deckAtBerth=null;
  for(let tick=0;tick<=29*120;tick++){
    // Four times the native 30fps sampling checks all frame boundaries and three
    // off-frame positions. The exact conservative envelope receipt covers the
    // remaining continuous positions as well.
    const sec=tick/120;
    const pose=sampleBoatLanding(LANDING_LAYOUT,bay,sec);
    assert.equal(pose.offsets.size,100);
    assert.ok([...pose.offsets].every(([id,offset])=>id.startsWith(bay+'-') && offset<=0 && offset>=-route.drops[id]-EPS));
    assert.ok(near(pose.position[0],route.x) && near(pose.position[1],route.y));
    assert.ok(pose.position[2]>=route.berthZ-EPS && pose.position[2]<=route.startZ+EPS);
    const advance=route.startZ-pose.position[2];
    if(sec<3.25){
      assert.ok(advance<=route.freeApproachM+EPS);
      early=Math.max(early,advance);
    }
    if(advance>EPS)assert.equal(pose.brashClear,1);
    if(advance>route.freeApproachM+EPS || sec>=3.25&&sec<=25){
      assert.ok([...pose.offsets].every(([id,offset])=>near(offset,-route.drops[id])));
    }
    if(pose.board>EPS)assert.ok(near(pose.position[2],route.berthZ));
    if(sec===0||sec===29)assert.ok([...pose.offsets.values()].every(value=>value===0));
    peakDepth=Math.max(peakDepth,...[...pose.offsets.values()].map(Math.abs));
    if([0,.9,3.25,8,10,17,19,25,29].includes(sec)){
      rig.update(pose);
      const result=rig.status();
      assert.equal(result.visible,true,`${bay} hull unexpectedly invisible at ${sec}`);
      assert.ok(result.brash.resolved);
      if(sec===0||sec===29){
        assert.ok(result.certifiedRest && result.brash.moved.length===0 && !result.board.visible);
      }
      if(sec===10){
        assert.ok(result.board.visible && result.board.amount===1 && result.board.toeGapM<EPS);
        assert.equal(result.seat?.id,route.seat.id);
        const underDeck=scene.getObjectByName('Timber deck support');
        const lower=underDeck.geometry.getAttribute('position');
        scene.updateMatrixWorld(true);
        const distal=[];
        for(let i=0;i<lower.count;i++){
          const pt=new THREE.Vector3().fromBufferAttribute(lower,i).applyMatrix4(underDeck.matrixWorld);
          if(pt.z <= result.board.toe[2]+.007)distal.push(pt.y);
        }
        assert.ok(distal.length>0);
        const bottom=Math.min(...distal);
        assert.ok(bottom>=route.seat.y-.001,`${bay} timber penetrates support ${(route.seat.y-bottom)*1000} mm`);
        deckAtBerth={toeM:result.board.toe,supportM:result.seat.position,lowerEdgeGapM:bottom-route.seat.y,
          swing:continuousBoardSwing(result.board.hinge)};
      }
    }
  }
  bays[bay]={qualifiedRestHull:true,earlyMoveM:+early.toFixed(6),maxIceDropM:peakDepth,
    clockSamples:29*120+1,deckAtBerth,otherBayCellsAddressed:0};
}
const receipt={scope:'Production landing sampler plus actual rendered vessel, brash mounts and ramp objects. Headless digital geometry and timing, no venue or hardware approval.',
  broadBetweenSampleEnvelope:'boat-landing-layout-exact.json',showByBay:bays};
const receiptPath=new URL('boat-landing-timing-and-geometry.json',import.meta.url);
const receiptText=JSON.stringify(receipt,null,2)+'\n';
if(process.argv.includes('--check')) assert.equal(await readFile(receiptPath,'utf8'),receiptText);
else await writeFile(receiptPath,receiptText);
console.log(JSON.stringify(bays));
