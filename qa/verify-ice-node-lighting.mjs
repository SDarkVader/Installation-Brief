import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoomLightingDesk } from '../dist/room-lighting-desk.js';
import { cellSoundAddresses } from '../dist/cell-sound-map.mjs';
import { connectAgyVerticalCells } from '../dist/vertical-cells.js';
import * as THREE from '../dist/vendor/three.module.min.js';

const addresses = [...'ABCDEFGH'].flatMap(cellSoundAddresses);
const selected = 'F-09-02';
const dense = (ids=addresses) => ids.map((id,index)=>({id,colour:'#9ddcff',intensity:.03+.01*(index%4)}));
const desk = () => createRoomLightingDesk({iceAddresses:addresses,storageKey:null});

test('the 800 LED addresses exactly match the sound banks', () => {
  const lighting=desk();
  assert.equal(new Set(lighting.iceAddresses()).size,800);
  assert.deepEqual(lighting.iceAddresses('ALL'),addresses);
  assert.deepEqual(lighting.iceAddresses('ICE-F'),cellSoundAddresses('F'));
  assert.deepEqual(lighting.iceAddresses('F'),cellSoundAddresses('F'));
  assert.deepEqual(lighting.iceAddresses(selected),[selected]);
  assert.deepEqual(lighting.iceAddresses('F-00-10'),[]);
  assert.equal(lighting.status().iceNodeCount,800);
  assert.deepEqual(lighting.status().iceNodeOverrides,{});
  assert.equal(lighting.set('F-00-10',{on:true}),false);
});

test('one red LED replaces its own cue plus bay wash and leaves 799 other cues intact', () => {
  const lighting=desk();
  const authored=dense();
  assert.equal(lighting.iceCueLights(authored),authored);
  assert.equal(lighting.set(selected,{on:true,colour:'#ff0000',level:1}),true);
  const output=lighting.iceCueLights(authored,{F:{colour:'#06c4fb',intensity:.08}});
  assert.equal(output.length,800);
  assert.equal(output.filter((value,index)=>value===authored[index]).length,799);
  assert.deepEqual(output.find(light=>light.id===selected),{id:selected,colour:'#ff0000',intensity:.16,maskBay:true});
  assert.deepEqual(lighting.iceCueLights([]),[{id:selected,colour:'#ff0000',intensity:.16,maskBay:true}]);
  assert.deepEqual(lighting.status().iceNodeOverrides,{[selected]:{on:true,colour:'#ff0000',level:1}});
  lighting.set(selected,{on:false});
  assert.deepEqual(lighting.iceCueLights(authored).filter(light=>light.maskBay),
    [{id:selected,colour:'#ff0000',intensity:0,maskBay:true}]);
  lighting.reset(selected);
  assert.equal(lighting.iceCueLights(authored),authored);
});

test('bay edits and node edits stay independent with dense 100-piece cues', () => {
  const lighting=desk();
  const bank=dense(cellSoundAddresses('F'));
  const baseline={colour:'#c4e4ff',intensity:.1,white:.2};
  lighting.set('ICE-B',{on:false});
  assert.deepEqual(lighting.iceCueLights(bank),bank);
  lighting.set('ICE-F',{level:.5,colour:'#00aaff'});
  const bayGlow=lighting.look('ICE-F',baseline);
  assert.deepEqual(bayGlow,{colour:'#00aaff',intensity:.08,white:.2});
  lighting.set(selected,{colour:'#ff0000'});
  const mixed=lighting.iceCueLights(bank,{F:bayGlow});
  assert.equal(mixed.length,100);
  assert.equal(mixed.filter(light=>light.colour==='#00aaff' && !light.maskBay).length,99);
  assert.deepEqual(lighting.look('ICE-F',baseline),bayGlow);
  const local=mixed.find(light=>light.id===selected);
  const source=bank.find(light=>light.id===selected);
  assert.deepEqual(local,{id:selected,colour:'#ff0000',intensity:source.intensity*.5+bayGlow.intensity,maskBay:true});
  lighting.set('ICE-F',{on:false});
  assert.equal(lighting.iceCueLights(bank)[0].intensity,0);
  lighting.reset(selected);
  assert.deepEqual(lighting.iceCueLights(bank),[]);
  assert.deepEqual(lighting.getOverrides()['ICE-F'],{on:false,level:.5,colour:'#00aaff'});
});

test('stored manual node settings round-trip with the existing desk state', () => {
  const lighting=desk();
  lighting.set('ICE-F',{level:.3});
  lighting.set(selected,{on:true,level:1.25,colour:'#c30817'});
  const copy=desk();
  copy.setOverrides(JSON.parse(JSON.stringify(lighting.getOverrides())));
  assert.deepEqual(copy.getOverrides(),lighting.getOverrides());
  assert.deepEqual(copy.iceCueLights(dense()),lighting.iceCueLights(dense()));
  assert.equal(createRoomLightingDesk({storageKey:null}).status().iceNodeCount,0);
});

test('the runtime ice mesh carries the red channel and bay mask only at the selected address', () => {
  const root=new THREE.Group();
  const coast=new THREE.Mesh(new THREE.PlaneGeometry(2.56,.4,16,4),new THREE.MeshStandardMaterial());
  coast.geometry.rotateX(-Math.PI/2).translate(4.4,.91,-7.12);
  coast.name='Act1_Stationary_Ice_Cliff';
  root.add(coast);
  const ice=connectAgyVerticalCells(THREE,root);
  const lighting=createRoomLightingDesk({iceAddresses:ice.addresses([...'ABCDEFGH']),storageKey:null});
  const active=dense(lighting.iceAddresses());
  ice.setBayLight('F',{colour:'#00aaff',intensity:.1});
  ice.setCueLights(lighting.iceCueLights(active));
  const meshes=ice.group.children.map(mesh=>{
    const glow=mesh.geometry.getAttribute('aCellGlow');
    const mask=mesh.geometry.getAttribute('aCellLightMask');
    return {mesh,glow,mask,before:glow.array.slice()};
  });
  const material=meshes.find(({mesh})=>mesh.userData.verticalIceBay==='F').mesh.material;
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/vCellLightMask\s*=\s*aCellLightMask/);
  assert.match(shader.fragmentShader,/vCellGlow\s*\+\s*iceBayLight\s*\*\s*\(1\.0\s*-\s*vCellLightMask\)/);

  lighting.set(selected,{on:true,colour:'#ff0000',level:1});
  ice.setCueLights(lighting.iceCueLights(active));
  const changed=new Set();
  const verified=new Set();
  for (const {mesh,glow,mask,before} of meshes) for (let i=0;i<mask.count;i++) {
    const id=ice.hitCell({object:mesh,face:{a:i}});
    const beforeRGB=before.subarray(i*3,i*3+3);
    const afterRGB=glow.array.subarray(i*3,i*3+3);
    if (afterRGB.some((value,channel)=>value!==beforeRGB[channel])) changed.add(id);
    verified.add(id);
    assert.equal(mask.getX(i),Number(id===selected));
    if (id===selected) assert.deepEqual([...afterRGB],[Math.fround(.16),0,0]);
  }
  assert.equal(verified.size,800);
  assert.deepEqual([...changed],[selected]);

  lighting.reset(selected);
  ice.setCueLights(lighting.iceCueLights(active));
  for (const {glow,mask,before} of meshes) {
    assert.equal(mask.array.some(Boolean),false);
    assert.deepEqual(glow.array,before);
  }
});
