export const shallowBay = Object.freeze({
  seconds:14, fps:30, startX:4.24, stopX:4.94, y:.865, z:-6.859, length:.340, beam:.110,
  water:.860, bed:.778, cell:'F-09-02', cellRaised:.045,
  bow:'Shallow Bay Vessel', wake:['Shallow Bay Wake 1','Shallow Bay Wake 2','Shallow Bay Wake 3'],
  ripple:'Shallow Bay Shore Ripple',
});

export const shallowBayStates = Object.freeze({
  'Sheltered Passage': Object.freeze({ahead:.12, travel:.037, tail:.11, drift:.010, bob:.0018, spread:.48, ripple:.48}),
  'Strong Wake': Object.freeze({ahead:.25, travel:.055, tail:.20, drift:.030, bob:.0045, spread:1, ripple:.88}),
});

const clamp = value => Math.min(1, Math.max(0, value));
const ease = value => { const x=clamp(value); return x*x*(3-2*x); };
const distanceBetween = (a0,a1,b0,b1) => Math.max(0,b0-a1,a0-b1);

/** Same progress plus same environmental state always yields the same pose. */
export function sampleShallowBay(progress, stateName, layout) {
  const plan = shallowBay;
  const state = shallowBayStates[stateName];
  if (!state) throw new RangeError(`Unknown shallow bay state ${stateName}`);
  const p=clamp(progress);
  const x=plan.startX+(plan.stopX-plan.startX)*p;
  const lengthRadius=plan.length/2;
  const [cellLo,cellHi]=layout.cell;
  const gap=distanceBetween(x-lengthRadius,x+lengthRadius,cellLo[0],cellHi[0]);
  const cellRange = x>cellHi[0] ? state.tail : state.ahead;
  const cellPressure = 1-ease(gap/cellRange);
  const sail = ease(p/.10)*(1-ease((p-.87)/.13));
  const reach = (cellLo[0]+cellHi[0])/2;
  const floes = Object.fromEntries(layout.floes.map(floe=>{
    const [fx,fy,fz]=floe.position;
    const floatGap=distanceBetween(x-lengthRadius,x+lengthRadius,fx-floe.radius,fx+floe.radius);
    const noContact=1-ease(floatGap/.077);
    const clearance=Math.max(0,plan.z+plan.beam/2+floe.radius+.008-fz)*noContact;
    const local=1-ease(floatGap/(state.ahead*.72));
    const shore=1-ease(Math.abs(fz-plan.z)/.185);
    const drift=state.drift*local*shore*sail;
    const bob=state.bob*local*shore*sail*Math.sin((fx-x)*23);
    return [floe.name,[fx,fy+bob,fz+clearance+drift]];
  }));
  const wake=plan.wake.map((_,i)=>{
    const open=.10+state.spread*sail;
    return {position:[x-.199-.052*i,plan.water+.0015+i*.0002,plan.z],
      scale:[.30+state.spread*sail*(1-i*.15),1,open*(1+i*.16)]};
  });
  const rippleGrow = .16+state.ripple*cellPressure;
  return {boat:[x,plan.y,plan.z],cellY:plan.cellRaised-state.travel*cellPressure,cellPressure,
    floes,wake,ripple:{position:[reach,plan.water+.0023,-6.901+state.ripple*cellPressure*.014],
      scale:[rippleGrow,1,rippleGrow]}};
}
