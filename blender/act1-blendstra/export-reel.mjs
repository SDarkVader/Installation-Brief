import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { ICE_SCENES, icePerformanceAt, icePlanPosition } from '../../dist/ice-performance.js';

if (!process.argv[2]) throw Error('Usage: node export-reel.mjs INPUT_DIR');
const data = resolve(process.argv[2]);
const md=JSON.parse(await readFile(resolve(data,'act1-ice.json'),'utf8'));
const rate=6;
const nativeCentres=md.cells.map(c=>[c.origin[0],-c.origin[1]]);
const bounds={x0:Infinity,x1:-Infinity,z0:Infinity,z1:-Infinity};
const b=await readFile(resolve(data,'ant021-source.glb'));
const len=b.readUInt32LE(12), g=JSON.parse(b.subarray(20,20+len));
const node=g.nodes.find(n=>n.name==='Act1_Stationary_Ice_Cliff');
if (node.rotation||node.scale||node.translation||node.matrix||g.nodes.some(n=>n.children?.includes(g.nodes.indexOf(node)))) throw Error('Check cliff world transform.');
const a=g.accessors[g.meshes[node.mesh].primitives[0].attributes.POSITION];
const v=g.bufferViews[a.bufferView]; const off=28+len+(v.byteOffset??0)+(a.byteOffset??0);
for(let i=0;i<a.count;i++){const x=b.readFloatLE(off+i*12),z=b.readFloatLE(off+i*12+8);bounds.x0=Math.min(bounds.x0,x);bounds.x1=Math.max(bounds.x1,x);bounds.z0=Math.min(bounds.z0,z);bounds.z1=Math.max(bounds.z1,z);}
const plan=nativeCentres.map(p=>icePlanPosition(p,bounds));
const values=[]; const clocks=[]; const cues=[]; let cursor=0;
for (const scene of ICE_SCENES) {
 const sceneStart=cursor;
 const peak=new Set();
 for(let frame=0;frame<=scene.motionDuration*rate;frame++){
   const t=frame/rate;
   const p=icePerformanceAt(scene.start+t);
   clocks.push(cursor+t);
   plan.forEach(([u,v],i)=>{ const n=p.offsetAt(u,v); values.push(n); if(n!==0)peak.add(i);});
 }
 if(peak.size!==800)throw Error(`${scene.title} only moved ${peak.size}`);
 cursor+=scene.motionDuration+.5;
 cues.push({id:scene.id,title:scene.title,sourceShowSecond:scene.start,footageMarker:scene.footageSecond,reelStart:sceneStart,reelEnd:cursor-.5,moved:peak.size});
}
await Promise.all([
 writeFile(resolve(data,'articulation-reel.f32'),Buffer.from(Float32Array.from(values).buffer)),
 writeFile(resolve(data,'articulation-reel.json'),JSON.stringify({rate,clocks,cues})),
]);
console.log(cues)
