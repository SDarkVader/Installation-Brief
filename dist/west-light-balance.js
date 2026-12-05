const WEST_SHELL = /^West[\s_.•-]+enclosed[\s_.-]+folded/i;
const WEST_SOURCE = /Fissure[\s_.-]+reveal.*?West[\s_.-]+concealed[\s_.-]+(0[1-9]|1[0-3])\b/i;
const WHITE_RIM = 0.17;

// Installed South-to-North West cassette cut from the Living Coast master.
// Each knot gives elevation, fraction of the West bearing and fracture half-width.
const CUTS = [
  [[.39,.708,0],[.44,.702,.007],[.49,.676,.020],[.57,.624,.032],[.68,.584,.043],
    [.82,.590,.056],[.95,.609,.057],[1.08,.54,.068],[1.24,.52,.073],[1.38,.443,.069],
    [1.54,.475,.074],[1.72,.416,.064],[1.85,.444,.061],[1.99,.362,.054],
    [2.14,.337,.046],[2.30,.286,.025],[2.58,.226,0]],
  [[1.04,.56,0],[1.12,.475,.023],[1.23,.384,.029],[1.34,.316,.024],[1.46,.27,0]],
  [[1.49,.465,0],[1.61,.552,.025],[1.73,.601,.027],[1.87,.632,.014],[1.96,.67,0]],
];

function smooth(a,b,x) {
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

function incisionLight(x,height,z) {
  const bearing=(Math.atan2(x-4,z+4)+1.56)/.415;
  let lip=0,cut=0,returned=0;
  for(const branch of CUTS){
    const hi=branch.findIndex(knot=>knot[0]>=height);
    if(hi<=0)continue;
    const [y0,c0,w0]=branch[hi-1], [y1,c1,w1]=branch[hi];
    const t=(height-y0)/(y1-y0);
    const centre=c0+(c1-c0)*t, width=w0+(w1-w0)*t;
    if(width<.003)continue;
    const d=Math.abs((bearing-centre)/(width*(bearing<centre?.83:1.15)));
    const size=smooth(.004,.041,width);
    cut=Math.max(cut,(1-smooth(.045,.98,d))**1.32*size);
    lip=Math.max(lip,Math.exp(-(((d-1.07)/.25)**2))*size);
    returned=Math.max(returned,smooth(.40,.75,d)*(1-smooth(.81,1.03,d))*size);
  }
  return [smooth(.08,.62,lip)*(1-smooth(.17,.42,cut)),returned,cut];
}

function coatShell(THREE,mesh,drive) {
  const position=mesh.geometry.getAttribute('position');
  const mask=new Float32Array(position.count*3);
  const point=new THREE.Vector3();
  let maxRim=0;
  for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
    const field=incisionLight(point.x,point.y,point.z);
    maxRim=Math.max(maxRim,field[0]);
    mask.set(field,i*3);
  }
  if(maxRim<.1)return 0;
  mesh.geometry.setAttribute('westIceField',new THREE.BufferAttribute(mask,3));
  const clone=source=>{
    const material=source.clone();
    material.onBeforeCompile=(shader,renderer)=>{
      source.onBeforeCompile(shader,renderer);
      shader.uniforms.westRimDrive=drive;
      shader.vertexShader=`attribute vec3 westIceField;\nvarying vec3 westIce;\n${shader.vertexShader}`
        .replace('#include <begin_vertex>','#include <begin_vertex>\nwestIce = westIceField;');
      shader.fragmentShader=`varying vec3 westIce;\nuniform float westRimDrive;\n${shader.fragmentShader}`
        .replace('#include <color_fragment>',`#include <color_fragment>
          diffuseColor.rgb *= mix(1.,.55,smoothstep(.28,.89,westIce.z));`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor,.70,max(westIce.x,westIce.z)*.65);`)
        .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          totalEmissiveRadiance *= vec3(.13,.17,.20) * (1.-westIce.z);
          totalEmissiveRadiance += westRimDrive * (vec3(.94,.98,1.) * westIce.x +
            vec3(.22,.39,.62) * .14 * westIce.y * (1.-westIce.z));`);
    };
    material.customProgramCacheKey=()=>`${source.customProgramCacheKey()}:west-ice-light-balance-1`;
    return material;
  };
  mesh.material=Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
  return position.count;
}

export function createWestLightBalance(THREE,root,wallLights) {
  const lights=[];
  const coolWhite=new THREE.Color('#abc4dc'), tint=new THREE.Color();
  const drive={value:0};
  let vertices=0, previousLevel=1;
  root.updateWorldMatrix(true,true);
  root.traverse(node=>{
    const name=node.userData.name ?? node.name;
    if(node.isMesh && WEST_SHELL.test(name))vertices+=coatShell(THREE,node,drive);
  });
  for(const light of wallLights){
    const self=light.userData.name ?? light.name;
    const parent=light.parent?.userData.name ?? light.parent?.name ?? '';
    const match=`${self} ${parent}`.match(WEST_SOURCE);
    if(!match||!light.isLight)continue;
    const original=light.userData.baseIntensity ?? light.intensity;
    const balance=Math.min(.17,.095*original);
    lights.push({id:`WEST-${match[1]}`,light,original,balance});
    if(light.isPointLight || light.isSpotLight){
      light.distance=.38;
      light.decay=1.8;
    }
  }
  const ratedOutput=lights.reduce((sum,{balance})=>sum+balance,0);

  function update(){
    const output=lights.reduce((sum,{light})=>sum+(light.visible ? light.intensity : 0),0);
    drive.value=WHITE_RIM*Math.max(0,Math.min(1.3,ratedOutput ? output/ratedOutput : previousLevel));
  }

  function apply({colour=0xabc4dc,level=1}={}){
    previousLevel=Number.isFinite(level) ? Math.max(0,level) : 1;
    tint.copy(coolWhite).lerp(new THREE.Color(colour),.18);
    for(const {light,balance} of lights){
      light.color.copy(tint);
      light.visible=previousLevel>0;
      light.intensity=balance*previousLevel;
    }
    update();
  }

  return {apply,update,status:()=>({vertices,rimDrive:drive.value,sources:lights.map(({id,original,balance,light})=>({
    id,original,balance,intensity:light.intensity,rangeM:light.distance
  }))})};
}
