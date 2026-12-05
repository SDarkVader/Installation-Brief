// Antigravity R0.8 v02 captive hinge, colour, ripple and timing study.
// Retained as a standalone component for a different articulation design.
const FRAG_SPECS = [
  {
    id: 'E_Frag_01',
    label: 'E-F01',
    rel: 3901,
    crest: 3945,
    settle: 3972,
    crestDeg: 78.0,
    settleDeg: 75.0,
    restRgb: [0.72, 0.88, 1.0],
    shearRgb: [1.0, 0.62, 0.14],
    waterRgb: [0.12, 0.88, 1.0],
  },
  {
    id: 'E_Frag_02',
    label: 'E-F02',
    rel: 4021,
    crest: 4068,
    settle: 4096,
    crestDeg: 89.0,
    settleDeg: 86.0,
    restRgb: [0.72, 0.88, 1.0],
    shearRgb: [0.15, 0.92, 1.0],
    waterRgb: [0.08, 0.62, 0.98],
  },
  {
    id: 'E_Frag_03',
    label: 'E-F03',
    rel: 4141,
    crest: 4190,
    settle: 4216,
    crestDeg: 94.0,
    settleDeg: 91.0,
    restRgb: [0.72, 0.88, 1.0],
    shearRgb: [0.58, 0.38, 1.0],
    waterRgb: [0.10, 0.95, 0.78],
  },
  {
    id: 'E_Frag_04',
    label: 'E-F04',
    rel: 4201,
    crest: 4238,
    settle: 4260,
    crestDeg: 42.0,
    settleDeg: 39.0,
    restRgb: [0.72, 0.88, 1.0],
    shearRgb: [1.0, 0.74, 0.22],
    waterRgb: [0.20, 0.85, 0.96],
  },
];

const RIPPLE_HITS = [
  { name: 'Act1_E_Water_Ripple_1', frameHit: 3938 },
  { name: 'Act1_E_Water_Ripple_2', frameHit: 4060 },
  { name: 'Act1_E_Water_Ripple_3', frameHit: 4182 },
];

const CAPTIONS = [
  { obj: 'Act1_Caption_0_Intact', min: 1, max: 3900, phase: 'INTACT', cls: 'intact', text: 'ILLUSTRATIVE · BAY E — INTACT ICE CLIFF & LEVEL SHELF' },
  { obj: 'Act1_Caption_1_Rel1', min: 3901, max: 4020, phase: 'CALVING 1', cls: 'calving', text: 'ILLUSTRATIVE · 02:10 — E-F01 SHEARS & CALVES INTO WATER' },
  { obj: 'Act1_Caption_2_Rel2', min: 4021, max: 4140, phase: 'CALVING 2', cls: 'calving', text: 'ILLUSTRATIVE · 02:14 — E-F02 RELEASES · NEIGHBOURS HOLD' },
  { obj: 'Act1_Caption_3_Rel3', min: 4141, max: 99999, phase: 'SURGE', cls: 'surge', text: 'ILLUSTRATIVE · 02:18 — E-F03 ENTERS WATER · LOCAL SURGE' },
];


function smoothstep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}


function evalFragmentCue(spec, frame) {
  let deg = 0;
  let rgb = spec.restRgb;
  let emStrength = 0.9;

  if (frame <= spec.rel) {
    deg = 0;
    const preT = Math.max(0, (frame - (spec.rel - 4)) / 4);
    rgb = spec.restRgb;
    emStrength = 0.9 + preT * 0.2;
  } else if (frame <= spec.crest) {
    const t = smoothstep01((frame - spec.rel) / (spec.crest - spec.rel));
    deg = t * spec.crestDeg;
    if (frame <= spec.rel + 8) {
      const sT = (frame - spec.rel) / 8;
      rgb = lerpRgb(spec.restRgb, spec.shearRgb, sT);
      emStrength = 1.1 + sT * 2.0;
    } else {
      const wT = (frame - (spec.rel + 8)) / Math.max(1, spec.crest - (spec.rel + 8));
      rgb = lerpRgb(spec.shearRgb, spec.waterRgb, wT);
      emStrength = 3.1 - wT * 0.6;
    }
  } else if (frame <= spec.settle) {
    const t = smoothstep01((frame - spec.crest) / (spec.settle - spec.crest));
    deg = spec.crestDeg + (spec.settleDeg - spec.crestDeg) * t;
    rgb = spec.waterRgb;
    emStrength = 2.5 - t * 0.6;
  } else {
    deg = spec.settleDeg;
    rgb = spec.waterRgb;
    const coolT = Math.min(1, (frame - spec.settle) / 30);
    emStrength = 1.9 - coolT * 0.4;
  }

  return { deg, rgb, emStrength };
}

function evalRippleScale(frameHit, frame) {
  if (frame < frameHit - 1) return 0.01;
  if (frame <= frameHit + 10) {
    const t = smoothstep01((frame - (frameHit - 1)) / 11);
    return 0.01 + (0.55 - 0.01) * t;
  }
  if (frame <= frameHit + 42) {
    const t = smoothstep01((frame - (frameHit + 10)) / 32);
    return 0.55 + (1.35 - 0.55) * t;
  }
  if (frame <= frameHit + 58) {
    const t = smoothstep01((frame - (frameHit + 42)) / 16);
    return 1.35 + (0.01 - 1.35) * t;
  }
  return 0.01;
}


export { FRAG_SPECS, RIPPLE_HITS, CAPTIONS, evalFragmentCue, evalRippleScale };
