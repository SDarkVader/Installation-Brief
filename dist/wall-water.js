/** Three separately modelled Perspex layers and a shared moving water datum. */

const LAYERS = [
  {id:'blue', title:'Blue optical backing', start:.024,end:.972,low:.020,high:.032,depth:.0012,thickness:.0023},
  {id:'clouded',title:'Cloudy white diffusion',start:.073,end:.924,low:.033,high:.102,depth:.0041,thickness:.0023},
  {id:'clear',title:'Clear cast acrylic',start:.006,end:.993,low:.009,high:.013,depth:.0068,thickness:.0028},
];

const vertexShader=`
  varying vec2 fieldUv;
  varying vec3 faceNormal;
  varying vec3 fromCamera;
  varying vec3 scenePoint;
  void main(){
    fieldUv=uv;
    vec4 world=modelMatrix*vec4(position,1.);
    scenePoint=world.xyz;
    vec4 view=modelViewMatrix*vec4(position,1.);
    fromCamera=view.xyz;
    faceNormal=normalize(normalMatrix*normal);
    gl_Position=projectionMatrix*view;
  }
`;

const fragmentShader=`
  uniform float layer;
  uniform float levelM;
  uniform float surge;
  uniform float seconds;
  uniform float bearingPhase;
  uniform vec3 waterTint;
  uniform vec3 fixtureTint;
  uniform float fixtureLevel;
  uniform float frostWhite;
  varying vec2 fieldUv;
  varying vec3 faceNormal;
  varying vec3 fromCamera;
  varying vec3 scenePoint;
  float hash2(vec2 p){return fract(sin(dot(p,vec2(41.37,269.5)))*43758.54);}
  float noise2(vec2 p){
    vec2 i=floor(p), f=fract(p);
    vec2 s=f*f*(3.-2.*f);
    return mix(mix(hash2(i),hash2(i+vec2(1,0)),s.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),s.x),s.y);
  }
  void main(){
    vec3 viewRay=normalize(-fromCamera);
    vec3 n=normalize(faceNormal);
    float grazing=pow(1.-abs(dot(n,viewRay)),2.8);
    float broad=noise2(fieldUv*vec2(8.,5.)+vec2(.2,1.8));
    float grains=noise2(fieldUv*vec2(216.,184.));
    float vein=noise2(vec2(fieldUv.x*7.+fieldUv.y*1.8,fieldUv.y*62.+broad*4.));
    float fine=sin(330.*fieldUv.x+fieldUv.y*46.+vein*.46)*.5+.5;
    float width=min(fieldUv.x,1.-fieldUv.x);
    float height=min(fieldUv.y,1.-fieldUv.y);
    float polishedEdge=1.-smoothstep(.0005,.025,min(width,height));

    float wavePhase=seconds*1.54+fieldUv.x*4.+bearingPhase;
    float wake=surge*(.062*sin(wavePhase)+.024*sin(seconds*2.1-fieldUv.x*7.+bearingPhase*1.9));
    float skinWave=.0028*sin(fieldUv.x*13.+seconds*.7);
    float shore=scenePoint.y-(levelM+wake+skinWave);
    float submerged=1.-smoothstep(-.010,.008,shore);
    float meniscus=exp(-pow(shore/.0095,2.));
    float lowLight=.42+.34*fixtureLevel;
    vec3 showColour=mix(vec3(1.),mix(fixtureTint,vec3(1.),frostWhite),min(.41,fixtureLevel*.30));
    vec3 tone;
    float alpha;
    if(layer<.5){
      vec3 dry=vec3(.146,.236,.265)*(.87+.13*broad);
      vec3 water=mix(vec3(.020,.077,.105),waterTint*.72,.46+(vein-.5)*.13);
      water*=mix(.73,1.15,smoothstep(-.48,-.032,shore));
      float ripple=(sin(scenePoint.y*109.+broad*4.+seconds*1.8+fieldUv.x*5.)*.5+.5)*.018;
      tone=mix(dry,water+ripple,submerged);
      tone+=meniscus*vec3(.164,.249,.264)*(.8+.2*vein);
      alpha=mix(.57,.73,submerged)+meniscus*.045;
    }else if(layer<1.5){
      vec3 frost=mix(vec3(.258,.375,.400),vec3(.64,.72,.69),broad*.83+.16*frostWhite);
      tone=frost*(.8+vein*.20)+polishedEdge*vec3(.080,.117,.120);
      float cloud=pow(broad,.8)*.31+vein*.07;
      alpha=(.21+cloud+polishedEdge*.11)*(1.-submerged*.50);
    }else{
      float topGlint=exp(-pow((fieldUv.y-.94)/.047,2.))*(.25+.75*broad);
      vec3 clearDry=vec3(.53,.635,.617)*(1.+grazing*.26);
      vec3 wetFilm=mix(vec3(.022,.093,.128),waterTint*.72,.51);
      wetFilm*=mix(.69,1.12,smoothstep(-.65,-.025,shore));
      tone=mix(clearDry,wetFilm,submerged)+polishedEdge*.12;
      tone+=meniscus*vec3(.18,.29,.30)*(.77+.23*vein);
      alpha=.044+grazing*.145+polishedEdge*.20+topGlint*.037+max(0.,grains-.87)*fine*.21;
      alpha=mix(alpha,.66+grazing*.12,submerged)+meniscus*.12;
    }
    gl_FragColor=vec4(tone*showColour*lowLight,clamp(alpha,.0,.96));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value));
const mix=(a,b,t)=>a+(b-a)*t;
const number=(value,fallback)=>Number.isFinite(value)?value:fallback;
const round=value=>Math.round(value*10000)/10000;

// Polar section rays from the installed AGY GLB. Vertical samples are 0.50 to
// 1.80 m at 130 mm spacing. Ten equal bearing intervals cover each aperture.
const AGY_SECTIONS = {
  list:[
  {id:'West', angles:[-1.55,-1.437], radii:[
    [3.45518,3.43162,3.41627,3.39445,3.37242,3.35614,3.33489,3.31136,3.29777,3.29225,3.29567],
    [3.45645,3.43671,3.41525,3.39323,3.37109,3.34855,3.3292,3.31197,3.30279,3.29755,3.29638],
    [3.45797,3.43478,3.41342,3.38911,3.36315,3.34507,3.33132,3.31613,3.30437,3.29466,3.29229],
    [3.44348,3.41937,3.39804,3.3775,3.36028,3.3498,3.33445,3.3081,3.2868,3.27855,3.28672],
    [3.42712,3.40877,3.39925,3.39001,3.37158,3.34166,3.30766,3.28184,3.27275,3.27819,3.28639],
    [3.42203,3.4176,3.41357,3.39279,3.35195,3.31189,3.28744,3.27395,3.27214,3.27899,3.27812],
    [3.42474,3.41757,3.40925,3.38404,3.34406,3.30993,3.28892,3.27595,3.27649,3.2777,3.27619],
    [3.4157,3.39907,3.39707,3.38891,3.36167,3.32189,3.28563,3.27142,3.2713,3.27679,3.28135],
    [3.41409,3.39087,3.38008,3.37252,3.3627,3.33966,3.30062,3.27328,3.26829,3.27688,3.28181],
    [3.42147,3.39293,3.3715,3.34729,3.32662,3.32165,3.31822,3.30687,3.28503,3.2723,3.27208],
    [3.42535,3.39512,3.36918,3.33976,3.31489,3.30254,3.29684,3.30525,3.30475,3.28975,3.27606]
  ]},
  {id:'E01', angles:[1.833,1.911], radii:[
    [3.81486,3.8092,3.80422,3.80673,3.81058,3.81316,3.81459,3.8154,3.81575,3.81598,3.81545],
    [3.82063,3.81501,3.80861,3.80777,3.80927,3.81049,3.81217,3.81417,3.81583,3.8165,3.81422],
    [3.81336,3.80638,3.79933,3.7995,3.80217,3.80576,3.80924,3.8115,3.81165,3.80899,3.80596],
    [3.8011,3.79699,3.79672,3.80041,3.80466,3.80738,3.80822,3.80696,3.80362,3.79922,3.79248],
    [3.79582,3.7991,3.80308,3.80552,3.80586,3.80354,3.79963,3.79523,3.79062,3.78627,3.78116],
    [3.80557,3.80844,3.80941,3.80689,3.80327,3.79934,3.79612,3.79332,3.79109,3.78893,3.78349],
    [3.80994,3.80914,3.80714,3.80483,3.80263,3.8013,3.79993,3.79821,3.79542,3.79061,3.78104],
    [3.80589,3.80573,3.8053,3.80476,3.80415,3.80268,3.79995,3.7959,3.79009,3.78201,3.76902],
    [3.79991,3.79957,3.79883,3.79757,3.79598,3.79389,3.79143,3.78843,3.78389,3.77677,3.75968],
    [3.79902,3.79748,3.79598,3.79483,3.7944,3.7946,3.79497,3.79417,3.79091,3.7832,3.77926],
    [3.83072,3.82752,3.82413,3.82062,3.81714,3.81352,3.80966,3.80513,3.79909,3.79413,3.79247]
  ]},
  {id:'E02', angles:[2.432,2.484], radii:[
    [3.16523,3.16534,3.17145,3.20463,3.24183,3.26034,3.26851,3.28005,3.30118,3.32136,3.34619],
    [3.15794,3.1631,3.17124,3.19968,3.232,3.25017,3.2621,3.27569,3.29275,3.3113,3.33482],
    [3.16474,3.16751,3.17325,3.20303,3.23201,3.24999,3.26167,3.27417,3.29088,3.30619,3.32961],
    [3.16916,3.17022,3.17572,3.20424,3.23383,3.2516,3.26036,3.27237,3.28906,3.30774,3.33349],
    [3.16367,3.16907,3.18061,3.20942,3.23693,3.25471,3.2631,3.27448,3.29416,3.31216,3.32325],
    [3.16588,3.17811,3.19118,3.21572,3.23909,3.25692,3.26755,3.27901,3.29453,3.30841,3.32355],
    [3.1744,3.18533,3.1948,3.21556,3.23961,3.25761,3.26513,3.27197,3.27989,3.29926,3.32173],
    [3.17243,3.17998,3.18767,3.21154,3.23066,3.23832,3.2461,3.26315,3.28085,3.29845,3.31645],
    [3.16231,3.17267,3.18458,3.21154,3.22097,3.22872,3.24358,3.26057,3.27773,3.29498,3.31251],
    [3.16011,3.17483,3.18924,3.21328,3.2239,3.23255,3.24134,3.25627,3.27152,3.28849,3.30874],
    [3.16427,3.17793,3.18973,3.21145,3.23402,3.25132,3.26601,3.28093,3.2956,3.30706,3.31869]
  ]},
  {id:'W01', angles:[-2.145,-2.102], radii:[
    [3.56236,3.56841,3.5744,3.57935,3.58428,3.58775,3.59137,3.59337,3.59514,3.59693,3.59863],
    [3.55875,3.55939,3.56035,3.56145,3.56439,3.57941,3.58266,3.58726,3.59155,3.59622,3.60111],
    [3.55531,3.55802,3.56174,3.56538,3.56932,3.57378,3.57787,3.58211,3.58492,3.58763,3.58683],
    [3.56057,3.5651,3.56895,3.57315,3.57641,3.57892,3.58048,3.58078,3.58027,3.57749,3.57498],
    [3.57788,3.58184,3.58351,3.58398,3.5837,3.58282,3.58082,3.57794,3.57419,3.56877,3.56342],
    [3.59053,3.59301,3.5933,3.59287,3.59104,3.58565,3.58075,3.57632,3.5719,3.56813,3.56453],
    [3.59126,3.59422,3.59597,3.59657,3.59651,3.59638,3.59363,3.58922,3.58476,3.57989,3.57521],
    [3.57864,3.58259,3.58621,3.58937,3.59226,3.5943,3.59614,3.59721,3.59522,3.59111,3.58707],
    [3.55889,3.56196,3.56532,3.56879,3.57248,3.57684,3.58103,3.58488,3.58876,3.59136,3.59309],
    [3.55498,3.55674,3.55852,3.56025,3.56283,3.56587,3.56919,3.57318,3.57753,3.58205,3.5864],
    [3.57641,3.57801,3.57915,3.58017,3.58136,3.58266,3.58403,3.58667,3.58952,3.59245,3.59659]
  ]}
  ],
  lowM:.50,
  stepM:.13,
};
const DATUM_RADII=[3.58911,3.59462,3.59833,3.60016,3.60089,3.62211,3.72809,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.94,3.75942,3.66872,3.64939,3.64618,3.64277,3.64007,3.63932,3.64376,3.65803,3.68563,3.72783,3.78401,3.8496,3.88296,3.87421,3.82079,3.72667,3.64893,3.59864,3.57556,3.56951,3.55455,3.51674,3.45608,3.38896,3.35054,3.34986,3.37401,3.40675,3.43932,3.48183,3.5842,3.76297,3.8559,3.92285,3.94,3.94,3.94,3.93068,3.87858,3.82772,3.78163,3.74915,3.73613,3.73643,3.74067,3.74574,3.75175,3.75847,3.76503,3.77051,3.77455,3.7787,3.78056,3.78155,3.781,3.77959,3.77886,3.78026,3.7846,3.79157,3.8003,3.80988,3.81848,3.82582,3.83434,3.84516,3.8588,3.87511,3.89324,3.91214,3.92633,3.93413,3.9345,3.92808,3.9163,3.90353,3.88578,3.86631,3.8463,3.82741,3.81318,3.80786,3.81279,3.82637,3.84604,3.86888,3.88706,3.8993,3.9071,3.91025,3.91096,3.91243,3.91531,3.91964,3.92518,3.93202,3.94,3.94,3.94,3.93866,3.93744,3.93507,3.93267,3.93004,3.92796,3.9271,3.92791,3.93033,3.93382,3.93728,3.9396,3.94,3.93946,3.93522,3.92959,3.92165,3.91122,3.89795,3.8834,3.86858,3.85406,3.83993,3.82605,3.81227,3.79849,3.78437,3.77041,3.73707,3.68456,3.61189,3.51928,3.41783,3.3305,3.26445,3.22121,3.21046,3.26,3.37455,3.54449,3.77167,3.84747,3.90042,3.93053,3.93779,3.92221,3.88378,3.8225,3.73838,3.57006,3.50112,3.50888,3.52481,3.54122,3.55655,3.57004,3.58075];

function datumRadius(angle){
  const k=(angle+Math.PI)/Math.PI/2*DATUM_RADII.length;
  const index=Math.floor(k);
  return mix(DATUM_RADII[index],DATUM_RADII[(index+1)%DATUM_RADII.length],k-index);
}

function fittedRadius(section,t,y){
  const u=clamp(t)*10, v=clamp((y-AGY_SECTIONS.lowM)/AGY_SECTIONS.stepM,0,10);
  const x=Math.min(9,Math.floor(u)), z=Math.min(9,Math.floor(v));
  const a=mix(section.radii[z][x],section.radii[z][x+1],u-x);
  const b=mix(section.radii[z+1][x],section.radii[z+1][x+1],u-x);
  return mix(a,b,v-z);
}

export const AGY_WATER_MOUNTS=AGY_SECTIONS.list.map((section,index)=>{
  const [a,b]=section.angles, mid=(a+b)/2;
  const trace=section.radii[4].map((r,i)=>{
    const angle=mix(a,b,i/10);
    return [4+Math.sin(angle)*r,-4+Math.cos(angle)*r];
  });
  return {id:section.id,fixtureGroup:section.id,trace,inward:[-Math.sin(mid),-Math.cos(mid)],
    bottomM:.56,topM:1.69,slopeM:[.088,.103,.081,.070][index],section,wallDatumLimitM:.090,waveOffset:index*1.85};
});


function traceFor(THREE,mount){
  const points=mount.trace.map(point=>new THREE.Vector3(point[0],0,point[1]));
  const distances=[0];
  for(let i=1;i<points.length;i++)distances.push(distances[i-1]+points[i].distanceTo(points[i-1]));
  const length=distances.at(-1);
  const facing=new THREE.Vector3(mount.inward[0],0,mount.inward[1]).normalize();
  return {length,at(t){
    const distance=clamp(t)*length;
    let index=distances.findIndex(d=>d>distance)-1;
    if(index<0)index=points.length-2;
    const point=points[index].clone().lerp(points[index+1],(distance-distances[index])/(distances[index+1]-distances[index]));
    const along=points[index+1].clone().sub(points[index]).normalize();
    const inward=new THREE.Vector3(-along.z,0,along.x);
    if(inward.dot(facing)<0)inward.negate();
    return {point,inward};
  }};
}

function sectionBounds(mount,spec,t){
  const wave=Math.PI*t;
  const slope=number(mount.slopeM,.075);
  const b=mount.bottomM+spec.low + .019*Math.sin(wave*2+.35) + .013*Math.sin(wave*5+.17);
  const h=mount.topM-spec.high + slope*(t-.47) + .029*Math.sin(wave*3-.3) + .012*Math.sin(wave*7+.6);
  return [b,h];
}

function pane(THREE,mount,trace,spec,sample){
  const across=Math.max(16,Math.ceil(trace.length/.038)), vertical=12;
  const stride=across+1, offset=stride*(vertical+1);
  const vertices=[],uv=[],triangles=[];
  const sampleOffsets=[], absoluteDepth=[];
  let setBack=0;
  for(const inside of [false,true]){
    for(let y=0;y<=vertical;y++)for(let x=0;x<=across;x++){
      const r=x/across,v=y/vertical;
      const edgeTaper=(.006+.012*Math.sin(v*Math.PI*2.1+.46)**2)*(v<.22?(.22-v)*3.5:0);
      const t=mix(spec.start+edgeTaper,spec.end-edgeTaper,r);
      const [b,h]=sectionBounds(mount,spec,t);
      const elevation=mix(b,h,v);
      const offsetM=number(mount.surfaceOffsetM,0);
      const layerOffset=offsetM+spec.depth+(inside?0:spec.thickness);
      let finished, actualOffset=layerOffset;
      if(mount.section){
        const angle=mix(...mount.section.angles,t);
        const host=fittedRadius(mount.section,t,elevation);
        const datum=datumRadius(angle);
        const allowance=datum-number(mount.wallDatumLimitM,.090);
        const maxFace=offsetM+LAYERS[2].depth+LAYERS[2].thickness;
        const datumSetback=Math.max(0,allowance+maxFace-host);
        if(datumSetback>0&&!inside)setBack++;
        actualOffset=layerOffset-datumSetback;
        const rad=host-actualOffset;
        finished=new THREE.Vector3(4+Math.sin(angle)*rad,elevation,-4+Math.cos(angle)*rad);
        absoluteDepth.push(datum-rad);
      }else{
        const {point,inward}=trace.at(t);
        point.y=elevation;
        finished=sample(point,inward).addScaledVector(inward,layerOffset);
      }
      vertices.push(finished.x,finished.y,finished.z);
      uv.push(r,v);
      if(!inside)sampleOffsets.push(actualOffset);
    }
  }
  const index=(y,x)=>y*stride+x;
  const span=trace.at(.51).point.sub(trace.at(.49).point);
  const inward=trace.at(.5).inward;
  const forward=new THREE.Vector3(-span.z,0,span.x).dot(inward)>0;
  const quad=(a,b,c,d)=>forward?triangles.push(a,b,c,a,c,d):triangles.push(d,c,b,d,b,a);
  for(let y=0;y<vertical;y++)for(let x=0;x<across;x++){
    const a=index(y,x),b=index(y,x+1),c=index(y+1,x+1),d=index(y+1,x);
    quad(a,b,c,d);
    quad(d+offset,c+offset,b+offset,a+offset);
  }
  for(let y=0;y<vertical;y++)for(const x of [0,across]){
    const a=index(y,x),b=index(y+1,x);
    quad(b,a,a+offset,b+offset);
  }
  for(let x=0;x<across;x++)for(const y of [0,vertical]){
    const a=index(y,x),b=index(y,x+1);
    quad(a,b,b+offset,a+offset);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return {geometry,maximumProjectionM:Math.max(...sampleOffsets),
    maximumDatumProjectionM:absoluteDepth.length?Math.max(...absoluteDepth):null,setBack};
}

function createDepthSampler(THREE,wallRoot,statistics){
  if(!wallRoot)return point=>point.clone();
  const roots=Array.isArray(wallRoot)?wallRoot:[wallRoot];
  for(const root of roots)root.updateWorldMatrix(true,true);
  const ray=new THREE.Raycaster();
  return (point,inward)=>{
    statistics.tested++;
    ray.set(point.clone().addScaledVector(inward,.28),inward.clone().negate());
    ray.near=0.;ray.far=.56;
    const hit=ray.intersectObjects(roots,true).find(entry=>entry.object.isMesh);
    if(!hit){statistics.missed++;return point.clone();}
    return hit.point.clone();
  };
}

/**
 * Each mount is {id, fixtureGroup, trace:[[x,z],...], inward:[x,z], bottomM, topM}.
 * A trace uses surveyed scene coordinates. With wallRoot, positions are re-probed
 * against the wall meshes before the thin stack is added. Install after the wall loads.
 */
export function createWallWater(THREE,scene,{mounts=AGY_WATER_MOUNTS,wallRoot=null,lowM=.62,highM=1.54}={}){
  const group=new THREE.Group();
  group.name='Waterline · layered Perspex inserts';
  const water={level:.29,surge:.10,time:0,finish:'all',tint:new THREE.Color('#6798ac')};
  const groups=new Map(),panels=[];
  const probe={tested:0,missed:0};
  const sample=createDepthSampler(THREE,wallRoot,probe);
  for(const [i,mount] of mounts.entries()){
    if(!mount.trace||mount.trace.length<2||!mount.inward||mount.topM<=mount.bottomM)throw new Error(`Invalid Perspex mount ${mount.id}`);
    const trace=traceFor(THREE,mount);
    if(trace.length<=0)throw new Error(`Empty Perspex mounting trace ${mount.id}`);
    const fixtureGroup=mount.fixtureGroup??mount.id;
    if(!groups.has(fixtureGroup))groups.set(fixtureGroup,{colour:new THREE.Color('#e5edf0'),intensity:1,white:.42});
    const row={mount,fixtureGroup,trace,layers:[],probe:{tested:probe.tested,missed:probe.missed}};
    const panelGroup=new THREE.Group();
    panelGroup.name=`${mount.id} · laminated waterline`;group.add(panelGroup);
    for(const [layer,spec] of LAYERS.entries()){
      const formed=pane(THREE,mount,trace,spec,sample);
      const lamp=groups.get(fixtureGroup);
      const uniforms={layer:{value:layer},levelM:{value:lowM},surge:{value:water.surge},seconds:{value:water.time},
        bearingPhase:{value:number(mount.waveOffset,i*1.85)},waterTint:{value:water.tint},fixtureTint:{value:lamp.colour},
        fixtureLevel:{value:lamp.intensity},frostWhite:{value:lamp.white}};
      const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,
        transparent:true,depthWrite:false,side:THREE.FrontSide,toneMapped:true});
      material.forceSinglePass=true;
      const mesh=new THREE.Mesh(formed.geometry,material);
      mesh.name=`${mount.id} · ${spec.title}`;
      mesh.renderOrder=27+layer;
      mesh.userData={role:'wall-water-perspex',mount:mount.id,layer:spec.id,physicalThicknessM:spec.thickness};
      panelGroup.add(mesh);
      row.layers.push({mesh,spec,maximumProjectionM:formed.maximumProjectionM,
        maximumDatumProjectionM:formed.maximumDatumProjectionM,setBack:formed.setBack});
    }
    row.probe={tested:probe.tested-row.probe.tested,missed:probe.missed-row.probe.missed};
    panels.push(row);
  }
  scene.add(group);

  function setWater({level,surge,time,tint,finish}={}){
    water.level=clamp(number(level,water.level));
    water.surge=clamp(number(surge,water.surge));
    water.time=number(time,water.time);
    if(tint!=null)water.tint.set(tint);
    if(['all','clear','clouded','blue'].includes(finish))water.finish=finish;
    for(const panel of panels)for(const {mesh,spec} of panel.layers){
      mesh.visible=water.finish==='all'||water.finish===spec.id;
      const u=mesh.material.uniforms;
      u.levelM.value=mix(lowM,highM,water.level);
      u.surge.value=water.surge;
      u.seconds.value=water.time;
    }
  }

  function setLighting(settings={}){
    for(const [id,light] of groups){
      const options=settings.groups ? settings.groups[id] : settings;
      if(!options)continue;
      const colour=options.colour??options.color;
      if(colour!=null)light.colour.set(colour);
      else if(options.restore)light.colour.set('#e5edf0');
      light.intensity=clamp(number(options.intensity,options.restore?1:light.intensity),0,1.5);
      light.white=clamp(number(options.white,options.restore?.42:light.white));
    }
    for(const panel of panels){
      const light=groups.get(panel.fixtureGroup);
      for(const {mesh} of panel.layers){
        mesh.material.uniforms.fixtureLevel.value=light.intensity;
        mesh.material.uniforms.frostWhite.value=light.white;
      }
    }
  }

  function status(){
    const height=mix(lowM,highM,water.level);
    return {level:water.level,surge:water.surge,time:water.time,finish:water.finish,tint:'#'+water.tint.getHexString(),nominalWaterlineM:round(height),
      panels:panels.map(({mount,fixtureGroup,trace,layers,probe:ray})=>({id:mount.id,fixtureGroup,
        widthM:round(trace.length),heightM:[mount.bottomM,mount.topM],probedVertices:ray.tested,missedVertices:ray.missed,
        layerThicknessM:layers.map(row=>row.spec.thickness),maximumProjectionM:round(Math.max(...layers.map(row=>row.maximumProjectionM))),
        maximumDatumProjectionM:mount.section?round(Math.max(...layers.map(row=>row.maximumDatumProjectionM))):null,
        recessFittedVertices:layers.reduce((n,row)=>n+row.setBack,0),
        lighting:{...groups.get(fixtureGroup),colour:'#'+groups.get(fixtureGroup).colour.getHexString()}}))};
  }

  function dispose(){
    scene.remove(group);
    for(const panel of panels)for(const {mesh} of panel.layers){mesh.geometry.dispose();mesh.material.dispose();}
  }

  setWater();
  return {group,setWater,setLighting,status,dispose};
}
