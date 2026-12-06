import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import {connectAgyVerticalCells} from '../dist/vertical-cells.js';

const dist=new URL('../dist/',import.meta.url);
const chunks=(await readdir(dist)).filter(name=>/^ant021-model\.\d+\.bin$/.test(name)).sort();
const raw=Buffer.concat(await Promise.all(chunks.map(name=>readFile(new URL(name,dist)))));
const gltfHash=createHash('sha256').update(raw).digest('hex');
assert.equal(gltfHash,'d28013ecb8fa9631662f0a9256b7ed1bccd38d9acfca1c3b91c858c2041361d1');
const jsonSize=raw.readUInt32LE(12), bin=28+jsonSize;
const doc=JSON.parse(raw.subarray(20,20+jsonSize));
const components={SCALAR:1,VEC3:3};
const base={x:3.10,width:2.56,scale:.56,y:.865,bed:.774};
const round=(value,precision=6)=>+value.toFixed(precision);
const roundUp=(value,precision=6)=>Math.ceil(value*10**precision)/10**precision;
const array=(i)=>{
  const a=doc.accessors[i], v=doc.bufferViews[a.bufferView];
  assert.ok(!v.byteStride && v.buffer===0);
  const T={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
  return new T(raw.buffer,raw.byteOffset+bin+(a.byteOffset??0)+(v.byteOffset??0),a.count*components[a.type]).slice();
};
const original=(name)=>doc.nodes.find(node=>node.name===name);
function makeMesh(node){
  const primitive=doc.meshes[node.mesh].primitives[0];
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(array(primitive.attributes.POSITION),3));
  geo.setAttribute('normal',new THREE.BufferAttribute(array(primitive.attributes.NORMAL),3));
  geo.setIndex(new THREE.BufferAttribute(array(primitive.indices),1));
  const mesh=new THREE.Mesh(geo,new THREE.MeshPhysicalMaterial());
  mesh.name=node.name;
  mesh.position.fromArray(node.translation??[0,0,0]);
  mesh.quaternion.fromArray(node.rotation??[0,0,0,1]);
  return mesh;
}
function triangleList(geometry){
  const position=geometry.getAttribute('position'), indices=geometry.index;
  const points=Array.from({length:position.count},(_,i)=>[position.getX(i),position.getY(i),position.getZ(i)]);
  return Array.from({length:(indices?.count??position.count)/3},(_,i)=>
    [0,1,2].map(j=>points[indices?.getX(3*i+j)??(3*i+j)]));
}
function clipAxis(polygon,axis,limit,sign){
  const out=[];
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length], da=sign*(a[axis]-limit),db=sign*(b[axis]-limit);
    if(da>=0)out.push(a);
    if((da>=0)!==(db>=0))out.push(a.map((value,j)=>value+(b[j]-value)*da/(da-db)));
  }
  return out;
}
function clip(triangle,planes){
  let polygon=triangle;
  for(const plane of planes){
    polygon=clipAxis(polygon,...plane);
    if(!polygon.length)break;
  }
  return polygon;
}
function span(points){
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
  for(const point of points) for(let j=0;j<3;j++){
    lo[j]=Math.min(lo[j],point[j]);
    hi[j]=Math.max(hi[j],point[j]);
  }
  return {lo,hi};
}
function clippedTop(cell,rect){
  if(cell.hi[0]<rect.x0||cell.lo[0]>rect.x1||cell.hi[2]<rect.z0||cell.lo[2]>rect.z1)return -Infinity;
  let top=-Infinity;
  for(const tri of cell.triangles){
    const polygon=clip(tri,[[0,rect.x0,1],[0,rect.x1,-1],[2,rect.z0,1],[2,rect.z1,-1]]);
    for(const point of polygon)top=Math.max(top,point[1]);
  }
  return top;
}

const coast=makeMesh(original('Act1_Stationary_Ice_Cliff'));
const water=makeMesh(original('Act1_Level_Water_Surface'));
const basin=makeMesh(original('Act1_Water_Basin'));
const nativeCoast=triangleList(coast.geometry);
const waterDatum=new THREE.Box3().setFromObject(water);
const basinBounds=new THREE.Box3().setFromObject(basin);
const bedAtCenter=triangleList(basin.geometry).filter(tri=>tri.every(v=>Math.abs(v[1]-base.bed)<1e-5));
assert.ok(bedAtCenter.length>=2);
const vesselRoot=original('Relief vessel aperture');
const vessel=Object.fromEntries(vesselRoot.children.map(i=>[doc.nodes[i].name,makeMesh(doc.nodes[i])]));
assert.equal(Object.keys(vessel).length,8);
const boatVertices=Object.values(vessel).flatMap(mesh=>{
  const p=mesh.geometry.getAttribute('position');
  return Array.from({length:p.count},(_,i)=>{
    const pt=new THREE.Vector3().fromBufferAttribute(p,i).applyQuaternion(mesh.quaternion).add(mesh.position);
    // The original boat faces +X. The inward berth is a fixed 90° yaw towards −Z.
    return [pt.z*base.scale,base.y+pt.y*base.scale,-pt.x*base.scale];
  });
});
const boatBounds=span(boatVertices);
const bow=-boatBounds.lo[2],stern=boatBounds.hi[2],halfWidth=Math.max(Math.abs(boatBounds.lo[0]),boatBounds.hi[0]);
assert.ok(Math.abs(bow-.0952)<1e-6 && Math.abs(halfWidth-.0308)<1e-6);
const world=new THREE.Group();
world.add(coast);
const ice=connectAgyVerticalCells(THREE,world,{up:.065,down:.050,waterEntryCaps:true});
const cells=new Map(ice.status().cells.map(cell=>[cell.id,{...cell,triangles:[]} ]));
for(const mesh of ice.group.children){
  const list=triangleList(mesh.geometry);
  list.forEach((triangle,index)=>{
    const id=ice.hitCell({object:mesh,face:{a:index*3}});
    cells.get(id).triangles.push(triangle);
  });
}
for(const cell of cells.values())Object.assign(cell,span(cell.triangles.flat()));
assert.equal(cells.size,800);
const layouts={}, checks={};
const maxStartZ=waterDatum.max.z-stern-.012;
const receivingWell={xMin:3.108,xMax:5.652,zMin:-7.190,zMax:-6.920,bedY:.300,undersideY:.288};
const clearance=.010;
const boarding={width:.036,hingeY:.888,gap:.003,thickness:.0055,targetY:.874};
const floes=doc.nodes.filter(node=>/^Act1_Brash_Ice_\d{2}$/.test(node.name)).map(node=>{
  const mesh=makeMesh(node);
  mesh.geometry.computeBoundingSphere();
  const sphere=mesh.geometry.boundingSphere;
  return {name:node.name,x:mesh.position.x,z:mesh.position.z,radius:sphere.radius+sphere.center.length()};
});
assert.equal(floes.length,12);
function berthBrash(x, bowEnd, sternStart){
  const edgeGap=.009, left=x-halfWidth, right=x+halfWidth;
  const rest=new Map(floes.map(floe=>[floe.name,floe.x]));
  const rectangleGap=(candidate,z)=>Math.hypot(Math.max(0,left-candidate,candidate-right),
    Math.max(0,bowEnd-z,z-sternStart));
  const moves={};
  const needs=floes.filter(floe=>rectangleGap(floe.x,floe.z)<floe.radius+edgeGap);
  for(const floe of needs){
    const initial=[left-floe.radius-edgeGap-.0001,right+floe.radius+edgeGap+.0001];
    const possible=initial.flatMap((boundary,i)=>Array.from({length:21},(_,step)=>boundary+(i===0?-1:1)*step*.004))
      .sort((a,b)=>Math.abs(a-floe.x)-Math.abs(b-floe.x));
    const target=possible.find(candidate=>candidate-floe.radius>waterDatum.min.x+.008 &&
      candidate+floe.radius<waterDatum.max.x-.008 && floes.every(other=>
        other===floe || Math.hypot(candidate-rest.get(other.name),floe.z-other.z)>=floe.radius+other.radius+.004));
    assert.ok(Number.isFinite(target),`${floe.name}: no native basin room to clear the incoming hull`);
    moves[floe.name]=round(target);
    rest.set(floe.name,moves[floe.name]);
  }
  const clearance=Math.min(...floes.map(floe=>rectangleGap(rest.get(floe.name),floe.z)-floe.radius));
  assert.ok(clearance>=edgeGap-.000001);
  const bowAtStart=sternStart-stern-bow;
  const initialBrashMin=Math.min(...floes.map(floe=>{
    const end=rest.get(floe.name);
    const lo=Math.min(floe.x,end), hi=Math.max(floe.x,end);
    const xGap=Math.max(0,left-hi,lo-right);
    const zGap=Math.max(0,bowAtStart-floe.z,floe.z-sternStart);
    return Math.hypot(xGap,zGap)-floe.radius;
  }));
  assert.ok(initialBrashMin>0,`some native brash overlaps visible initial hull clearance ${initialBrashMin}`);
  return {moves,clearance,initialBrashMin};
}

for(const [index,bay] of [...'ABCDEFGH'].entries()){
  const x=round(base.x+(index+.5)*base.width/8);
  const zone=[...cells.values()].filter(cell=>cell.bay===bay);
  const others=[...cells.values()].filter(cell=>cell.bay!==bay);
  assert.equal(zone.length,100);
  const nativeSpans=nativeCoast.flatMap(triangle=>clip(triangle,[[0,x-halfWidth,1],[0,x+halfWidth,-1],
    [1,boatBounds.lo[1],1],[1,boatBounds.hi[1],-1]]));
  assert.ok(nativeSpans.length);
  const shoreZ=round(span(nativeSpans).hi[2]);
  const frontOfRestIce=padding=>{
    let front=-Infinity;
    for(const cell of cells.values()){
      if(cell.hi[0]<x-halfWidth-padding || cell.lo[0]>x+halfWidth+padding || cell.hi[1]<boatBounds.lo[1]-padding ||
        cell.lo[1]>boatBounds.hi[1]+padding)continue;
      for(const triangle of cell.triangles){
        const sections=clip(triangle,[[0,x-halfWidth-padding,1],[0,x+halfWidth+padding,-1],
          [1,boatBounds.lo[1]-padding,1],[1,boatBounds.hi[1]+padding,-1]]);
        for(const point of sections)front=Math.max(front,point[2]);
      }
    }
    return front;
  };
  const actualRestObstructionZ=frontOfRestIce(0);
  const expandedObstructionZ=frontOfRestIce(clearance);
  const startZ=roundUp(Math.max(Math.min(maxStartZ,shoreZ+bow+.030), expandedObstructionZ+bow+.0201));
  assert.ok(startZ<=maxStartZ+1e-6,`${bay}: no fully visible berth start in the original basin (${startZ} > ${maxStartZ})`);
  const berthZ=round(shoreZ-(bay==='E'?.001:.006));
  const bowAtBerth=berthZ-bow;
  const hullRect={x0:x-halfWidth-clearance,x1:x+halfWidth+clearance,z0:bowAtBerth-clearance,z1:startZ+stern+clearance};
  assert.ok(hullRect.x0>waterDatum.min.x && hullRect.x1<waterDatum.max.x);
  assert.ok(hullRect.z0>waterDatum.min.z && hullRect.z1<waterDatum.max.z);
  assert.ok(shoreZ-bowAtBerth>=.0952);
  const drops={};
  const hullCapTop=boatBounds.lo[1]-clearance;
  let neighboursInLane=0;
  const hullLimits=new Map();
  for(const cell of [...zone,...others]){
    const maxY=clippedTop(cell,hullRect);
    hullLimits.set(cell.id,maxY);
    if(cell.bay===bay)drops[cell.id]=roundUp(Math.max(.05,maxY-hullCapTop));
    else if(maxY>hullCapTop)neighboursInLane++;
  }
  assert.equal(neighboursInLane,0,`${bay}: ${neighboursInLane} untouched cells obstruct the inward path`);

  // Find an actual support on the boat centreline in the first 45–76 mm beyond the bow.
  // Clipping to a 1 mm centreline strip uses positions from the rendered runtime mesh.
  const hingeZ=bowAtBerth-boarding.gap;
  const options=[];
  for(const cell of zone){
    if(!cell.fromOriginal || cell.hi[2]>=bowAtBerth-clearance || cell.lo[0]>x || cell.hi[0]<x)continue;
    for(let length=.011;length<=.112001;length+=.001){
      const end=hingeZ-length;
      const atHead=clippedTop(cell,{x0:x-.0005,x1:x+.0005,z0:end-.001,z1:end+.001});
      if(atHead<boarding.targetY+.05)continue;
      options.push({cell, length:round(length), end, atHead, rank:Math.abs(length-.060)+(cell.hi[1]-atHead)*.75});
    }
  }
  options.sort((a,b)=>a.rank-b.rank);
  const selected=options[0]??(bay==='E' ? {cell:null,end:-7.174,length:round(hingeZ+7.174)} : null);
  assert.ok(selected,`${bay}: no actual support seat below boarding range`);
  const support=selected.cell ? {id:selected.cell.id,source:'native-cell',x,z:round(selected.end),y:boarding.targetY} :
    {id:'E-fitted-head',source:'fitted-insert',x,z:round(selected.end),y:boarding.targetY,width:.040,depth:.006,thickness:.009};
  if(!selected.cell)support.y=.885;
  const board={length:selected.length,width:boarding.width,y:boarding.hingeY,
    rise:round(support.y-boarding.hingeY),gap:boarding.gap,seatId:support.id};
  if(!selected.cell){
    assert.ok(board.length>.007 && support.z-support.depth/2>waterDatum.min.z && support.z+support.depth/2<bowAtBerth-clearance);
  }
  const boardRect={x0:x-board.width/2-.003,x1:x+board.width/2+.003,z0:selected.end-.001,z1:hingeZ+.001};
  const boardLi=new Map();
  for(const cell of [...zone,...others]){
    const maxY=clippedTop(cell,boardRect);
    boardLi.set(cell.id,maxY);
    if(cell.id===support.id)continue;
    if(cell.bay===bay)drops[cell.id]=roundUp(Math.max(drops[cell.id],maxY-(boarding.targetY-boarding.thickness-.006)));
    else assert.ok(maxY<=boarding.targetY-boarding.thickness-.006,`${bay}: board over unrelated ${cell.id}`);
  }
  if(selected.cell){
    drops[support.id]=roundUp(selected.atHead-boarding.targetY);
    assert.ok(drops[support.id]>=.05 && !Number.isFinite(hullLimits.get(support.id)));
  }else{
    const square={x0:x-support.width/2-.002,x1:x+support.width/2+.002,z0:support.z-support.depth/2-.002,z1:support.z+support.depth/2+.002};
    for(const cell of zone)drops[cell.id]=roundUp(Math.max(drops[cell.id],clippedTop(cell,square)-(support.y-support.thickness-.004)));
  }
  const safeFreeApproach=distance=>{
    const rect={x0:hullRect.x0,x1:hullRect.x1,z0:startZ-distance-bow-clearance,z1:hullRect.z1};
    for(const cell of cells.values()){
      if(cell.hi[0]<rect.x0||cell.lo[0]>rect.x1||cell.hi[2]<rect.z0||cell.lo[2]>rect.z1)continue;
      const drop=drops[cell.id]??0;
      for(const triangle of cell.triangles){
        const polygon=clip(triangle,[[0,rect.x0,1],[0,rect.x1,-1],[2,rect.z0,1],[2,rect.z1,-1]]);
        if(!polygon.length)continue;
        const {lo,hi}=span(polygon);
        // This rules out any intersection at arbitrary offsets between rest and
        // lowered positions, independent of their phase or 30fps sampling.
        if(hi[1]>=boatBounds.lo[1]-clearance && lo[1]-drop<=boatBounds.hi[1]+clearance)return false;
      }
    }
    return true;
  };
  let freeApproachM=0;
  for(let i=12;i>0;i--){
    if(safeFreeApproach(i*.001)){freeApproachM=round(i*.001);break;}
  }
  const brash=berthBrash(x,bowAtBerth,startZ+stern);
  const moving=zone.filter(cell=>drops[cell.id]>.050001).map(cell=>cell.id);
  const wellCells=zone.filter(cell=>cell.lo[1]-drops[cell.id]<base.bed);
  const slabCrossingCells=wellCells.filter(cell=>cell.hi[1]>=base.bed);
  const wellMin=wellCells.map(cell=>Math.min(cell.lo[0]-receivingWell.xMin,receivingWell.xMax-cell.hi[0],
    cell.lo[2]-receivingWell.zMin,receivingWell.zMax-cell.hi[2],cell.lo[1]-drops[cell.id]-receivingWell.bedY));
  const receivingClearance=Math.min(...wellMin);
  assert.ok(receivingClearance>0,`${bay}: receiving volume bounds do not fit every lowered piece`);
  // The received ice sits in a hidden rear well below the native water basin.
  const belowBedClearance=round(Math.min(...zone.map(cell=>cell.lo[1]-drops[cell.id])));
  const boardClear=Math.min(...zone.filter(cell=>cell.id!==support.id).map(cell=>
    boarding.targetY-boarding.thickness-(boardLi.get(cell.id)-drops[cell.id])));
  const hullClear=Math.min(...zone.map(cell=>boatBounds.lo[1]-(hullLimits.get(cell.id)-drops[cell.id])));
  assert.ok(hullClear>=clearance-1e-6 && boardClear>=.006-1e-6);
  assert.ok(Object.keys(drops).length===100 && Object.values(drops).every(value=>value>=.05 && value<=.49));
  // The keyed still rest is zero. All 100 translations complete before the first
  // hull movement and hold through the reverse. The x/z swept hull rectangle
  // contains each interpolated 30 fps pose and each in-between pose at fixed yaw.
  layouts[bay]={x,startZ,berthZ,shoreZ,y:base.y,freeApproachM,
    safeInitialHullDuringLowering:safeFreeApproach(0),drops,board,seat:support,brash:brash.moves,
    pocket:{halfWidth:round(halfWidth+clearance),backZ:round(hullRect.z0),frontZ:round(shoreZ+.018),bedY:base.bed,
      floorMesh:'Act1_Water_Basin',renderClipBelowY:base.bed+.0005,receivingWell,wellCells:wellCells.map(cell=>cell.id)}};
  checks[bay]={x,startZ,berthZ,shoreZ,approachM:round(startZ-berthZ),freeApproachM,
    initialBowGapM:round(startZ-bow-shoreZ),initialBowActualRestIceGapM:round(startZ-bow-actualRestObstructionZ),
    initialBowFullClearanceAabbGapM:round(startZ-bow-expandedObstructionZ),
    actualRestObstructionZ:round(actualRestObstructionZ),expandedObstructionZ:round(expandedObstructionZ),
    safeInitialHullAgainstAnyCellLowering:safeFreeApproach(0),bowAtBerth:round(bowAtBerth),
    bowBehindShoreM:round(shoreZ-bowAtBerth), minHullToCellGeometryM:round(hullClear),
    minBoardToUnassignedIceM:round(boardClear), minHullToClearedBrashM:round(brash.clearance),
    minInitialHullToSweptBrashM:round(brash.initialBrashMin),
    displacedOriginalBrash:brash.moves, boardTarget:support, boardDimensions:board,
    spanDropsM:[Math.min(...Object.values(drops)),Math.max(...Object.values(drops))],
    corridorOrBoardLoweringCount:moving.length, untouchedCells:others.length, affectedBelowBedCount:wellCells.length,
    slabCrossingCount:slabCrossingCells.length,minimumReceivingWellFaceGapM:round(receivingClearance),
    lowestCellYInReceivingWell:belowBedClearance};
}
const proof={modelSha256:gltfHash,sourceIceTriangleCount:nativeCoast.length,stationaryPosePreserved:true,
  measuredNativeDatumM:round(waterDatum.min.y), nativeBedY:base.bed, waterBoundsM:[waterDatum.min.toArray().map(v=>round(v)),waterDatum.max.toArray().map(v=>round(v))],
  vessel:{scale:base.scale,sourcePartCount:8,heading:[0,0,-1],boundsM:boatBounds,
    lengthM:round(bow+stern),beamM:round(halfWidth*2),underKeelToNativeBedM:round(boatBounds.lo[1]-base.bed)},
  proofMethod:'Exact native GLB positions and indices, exact browser fishnet ice triangles with reviewed Bay E caps. Clip each triangle to the full continuous fixed-yaw vessel swept rectangle before measuring Y. The optional first short advance tests every possible transitional ice offset after the native floes have moved. Each initial floe transit clears the stationary hull by a whole-sphere envelope. The rest of the hull travel requires fully lowered positions, held until return completes. Check support contact from interpolated runtime triangles in an independent 2 mm footprint.',
  limits:'This is an exact conservative hull/ice and board/ice layout check. Native brash targets preserve a whole-floe horizontal gap when offsets have fully been applied before the hull is visible. The receiving volume is dimensioned for each exact cell footprint via an enclosing box. Final native rim and framing interactions, runtime application, mechanical support and venue are separate. Keel check assumes no additional heave or roll.',
  bays:checks};
const module=`// Generated by qa/build-boat-landing-layout.mjs from the exact fitted room GLB. All coordinates are metres.\nexport const LANDING_LAYOUT = Object.freeze(${JSON.stringify(layouts,null,2)});\n`;
const outputs=[[new URL('boat-landing-layout.js',dist),module],
  [new URL('boat-landing-layout-exact.json',import.meta.url),JSON.stringify(proof,null,2)+'\n']];
for(const [file,contents] of outputs){
  if(process.argv.includes('--check'))assert.equal(await readFile(file,'utf8'),contents,`${file.pathname} differs from the exact generated layout`);
  else await writeFile(file,contents);
}
console.log(JSON.stringify(checks,null,2));

if(process.argv.includes('--structure')){
  const parents=new Map(doc.nodes.flatMap((node,index)=>(node.children??[]).map(child=>[child,index])));
  const witnesses=[];
  for(const [index,node] of doc.nodes.entries()){
    if(!/^Act1_(?:[A-H]_(?:Frame|Covered_Cartridge|Cover_Hardware|Service_Cover|Register)|Rear_Spine|Public_Overguard|Overguard_Anchor_Cleats)$/.test(node.name??''))continue;
    const mesh=makeMesh(node);
    const transforms=[mesh.position.toArray()];
    let parent=parents.get(index);
    while(parent!==undefined){
      const p=doc.nodes[parent];
      assert.ok(!p.matrix&&!p.rotation&&!p.scale);
      transforms.push(p.translation??[0,0,0]);
      parent=parents.get(parent);
    }
    const translation=transforms.reduce((sum,row)=>sum.map((value,i)=>value+row[i]),[0,0,0]);
    const fixedTriangles=triangleList(mesh.geometry).map(triangle=>triangle.map(point=>point.map((value,i)=>value+translation[i])));
    for(const fixed of fixedTriangles){
      const {lo,hi}=span(fixed);
      const [a,b,c]=fixed;
      const det=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
      if(Math.abs(det)<1e-11)continue;
      const sign=Math.sign(det);
      const height=(x,z)=>{
        const u=((x-a[0])*(c[2]-a[2])-(z-a[2])*(c[0]-a[0]))/det;
        const v=((b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0]))/det;
        return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
      };
      for(const cell of cells.values()){
        const drop=layouts[cell.bay].drops[cell.id];
        if(cell.hi[0]<lo[0] || cell.lo[0]>hi[0] || cell.hi[2]<lo[2] || cell.lo[2]>hi[2] ||
          cell.hi[1]<=lo[1] || cell.lo[1]-drop>=hi[1] ||
          witnesses.some(w=>w.cell===cell.id&&w.nativeFixture===node.name))continue;
        for(const moving of cell.triangles){
          let polygon=moving;
          for(const [j,edge] of fixed.entries()){
            const next=fixed[(j+1)%3];
            const xSlope=next[0]-edge[0], zSlope=next[2]-edge[2];
            const side=point=>sign*(xSlope*(point[2]-edge[2])-zSlope*(point[0]-edge[0]));
            const keep=[];
            for(const [i,point] of polygon.entries()){
              const other=polygon[(i+1)%polygon.length],aSide=side(point),bSide=side(other);
              if(aSide>=0)keep.push(point);
              if((aSide>=0)!==(bSide>=0))keep.push(point.map((value,k)=>value+(other[k]-value)*aSide/(aSide-bSide)));
            }
            polygon=keep;
            if(!polygon.length)break;
          }
          if(!polygon.length)continue;
          const gaps=polygon.map(([x,y,z])=>y-height(x,z));
          const minimum=Math.min(...gaps), maximum=Math.max(...gaps);
          if(maximum<=.0001 || minimum>=drop-.0001)continue;
          const selectedDrop=(Math.max(0,minimum)+Math.min(drop,maximum))/2;
          const edgeA=polygon[gaps.indexOf(minimum)], edgeB=polygon[gaps.indexOf(maximum)];
          const weight=maximum-minimum>1e-12?(selectedDrop-minimum)/(maximum-minimum):0;
          const point=edgeA.map((value,i)=>value+(edgeB[i]-value)*weight);
          const fixtureY=height(point[0],point[2]);
          assert.ok(Math.abs(point[1]-selectedDrop-fixtureY)<1e-7);
          witnesses.push({bay:cell.bay,cell:cell.id,nativeFixture:node.name,
            appliedDropRangeM:[round(Math.max(0,minimum)),round(Math.min(drop,maximum))],
            exactCrossingDropM:round(selectedDrop),pointAtCrossingM:[round(point[0]),round(fixtureY),round(point[2])]});
          break;
        }
      }
    }
  }
  const report={modelSha256:gltfHash,scope:'Existing native fixtures behind the booth, evaluated independently of the new digital well. A witness means coincident plan projection and matching Y at some point in the continuous landing descent. Existing support must be redesigned or excluded from an engineering build if it occupies the receiving volume.',
    collisions:witnesses.length,byBay:Object.fromEntries([...'ABCDEFGH'].map(bay=>[bay,witnesses.filter(w=>w.bay===bay).length])),witnesses};
  const destination=new URL('boat-landing-native-structure-overlap.json',import.meta.url);
  const serialized=JSON.stringify(report,null,2)+'\n';
  if(process.argv.includes('--check'))assert.equal(await readFile(destination,'utf8'),serialized);
  else await writeFile(destination,serialized);
  console.log(JSON.stringify({structuralOverlaps:report.collisions,byBay:report.byBay}));
}
