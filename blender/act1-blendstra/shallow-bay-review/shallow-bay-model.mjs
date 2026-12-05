const start=[4.74,.865,-6.51], stop=[4.74,.865,-6.815];
const length=.1904, beam=.0616;
export const shallowBay=Object.freeze({
  seconds:14,fps:30,start,stop,length,beam,nativeLength:.340,nativeBeam:.110,vesselScale:.56,
  inward:[0,0,-1],localBow:[1,0,0],entryBoundary:[4.74,.86,-6.694],
  gate:[4.669,4.811],entryLED:[4.831,.894,-6.692], water:.860,bed:.797,
  camera:{eye:[4.40,1.24,-6.10],aim:[4.74,.916,-6.79],verticalFov:48},
  landing:{frontZ:-6.915,left:4.664,right:4.809,backZ:-6.959,top:.871},
  cell:'F-09-02',cells:['F-09-00','F-09-01','F-09-02'],
  bow:'Shallow Bay Vessel',wake:['Shallow Bay Wake 1','Shallow Bay Wake 2','Shallow Bay Wake 3'],
  ripple:'Shallow Bay Shore Ripple',gangway:'Shallow Bay Landing Board',
});
export const shallowBayStates=Object.freeze({
  'Sheltered Passage':Object.freeze({ahead:.150,crowns:[.878,.874,.872],drift:.010,bob:.0017,spread:.49,ripple:.49}),
  'Strong Wake':Object.freeze({ahead:.262,crowns:[.872,.869,.867],drift:.022,bob:.0040,spread:1,ripple:.88}),
});
const highTops=[.916,.906,.913];
const clamp=value=>Math.min(1,Math.max(0,value));
const ease=value=>{const p=clamp(value);return p*p*(3-2*p);};
const interpolate=(a,b,p)=>a+(b-a)*p;
const gapBetween=(a0,a1,b0,b1)=>Math.max(0,b0-a1,a0-b1);

export function sampleShallowBay(progress,stateName,layout) {
  const p=clamp(progress), plan=shallowBay, state=shallowBayStates[stateName];
  if(!state)throw new RangeError(`Unknown shallow bay state ${stateName}`);
  const boat=plan.start.map((value,i)=>interpolate(value,plan.stop[i],p));
  const [x,y,z]=boat;
  const bowZ=z-plan.length/2, sternZ=z+plan.length/2;
  const routeClearance=layout.cell[1][2];
  const cells=Object.fromEntries(plan.cells.map((id,i)=>{
    const [,upper]=layout.cells[id];
    const leadingGap=Math.max(0,bowZ-upper[2]);
    const reach=state.ahead-i*.029;
    const pressure=ease((reach-leadingGap)/(reach-.029));
    return [id,interpolate(highTops[i],state.crowns[i],pressure)-upper[1]];
  }));
  const selectedPressure=ease((state.ahead-.058-(bowZ-routeClearance))/(state.ahead-.087));
  const sail=ease(p/.14)*(1-ease((p-.83)/.17));
  const floes=Object.fromEntries(layout.floes.map(floe=>{
    const [fx,fy,fz]=floe.position;
    const gap=gapBetween(bowZ,sternZ,fz-floe.radius,fz+floe.radius);
    const pressure=1-ease(gap/.061);
    const lateral=fx-x, side=Math.sign(lateral)||1;
    const clearance=Math.max(0,plan.beam/2+floe.radius+.009-Math.abs(lateral))*pressure;
    const local=(1-ease(gap/(state.ahead*.50)))*(1-ease(Math.abs(lateral)/.155));
    return [floe.name,[fx+side*(clearance+state.drift*local*sail),fy+state.bob*local*sail*Math.sin((fz-z)*27),fz]];
  }));
  const wake=plan.wake.map((_,i)=>({position:[x,plan.water+.0015+i*.0002,sternZ+.013+.041*i],
    scale:[(.075+state.spread*sail)*(1+i*.15),1,.17+state.spread*sail*(1-i*.17)]}));
  const grow=.13+state.ripple*selectedPressure;
  const board=ease((p-.92)/.08);
  return {boat,cells,cellY:cells[plan.cell],cellPressure:selectedPressure,floes,wake,
    ripple:{position:[x,plan.water+.0023,-6.902+state.ripple*selectedPressure*.015],scale:[grow,1,grow]},
    gangway:{position:[x,.8713,bowZ-.002],scale:[.001+.999*board,.001+.999*board,.001+.999*board]}};
}
