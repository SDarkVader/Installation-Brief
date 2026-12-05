// The picture anchors refer to the approved 24 fps panorama. The movement is
// an illustrative interpretation of visible light, shapes and pacing.
export const ICE_PERFORMANCE_LIMITS = Object.freeze({ up: .035, down: .050 });
export const ICE_SHOW_LENGTH = 1200;

const TAU = 2 * Math.PI;
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const ease = value => {
  const t = clamp(value);
  return t ** 3 * (10 + t * (-15 + 6 * t));
};

function pulse(time, start, rise, hold, fall) {
  const age = time - start;
  return ease(age / rise) * (1 - ease((age - rise - hold) / fall));
}

function band(distance, width) {
  return Math.exp(-((distance / width) ** 2));
}

function shore(across) {
  return .54 + .15 * Math.sin(TAU * across - .65) + .06 * Math.sin(TAU * 2 * across + .83);
}

// Every address samples the same continuous coastal plan, so motion crosses
// bay boundaries without interruption.
function coastInView(time, x, z) {
  const arrival = 2.3 * (1 - z) + .8 * x;
  const contour = band(z - shore(x), .38);
  return (.47 + .32 * contour) * pulse(time, .4 + arrival, 4.6, 1.1, 4.1)
    - (.22 + .14 * contour) * pulse(time, 11.6 + .9 * x, 3.5, .4, 4.3);
}

function watersEdge(time, x, z) {
  const edge = .6 - .31 * x + .085 * Math.sin(TAU * x + .7);
  const crest = band(z - edge, .22);
  const sweep = 4.1 * x + 1.8 * z;
  return -(.40 + .51 * crest) * pulse(time, .35 + sweep, 2.9, 1.6, 4.4)
    + (.31 + .20 * crest) * pulse(time, 13.8 - 1.9 * x + .9 * z, 3.5, .5, 4.7);
}

function betweenFloes(time, x, z) {
  const channel = band(z - shore(x) + .085 * Math.sin(TAU * x * 1.5), .21);
  const timing = 1.5 * Math.abs(x - .42) + 1.3 * z;
  return (.52 - .41 * channel) * pulse(time, 1.8 + timing, 3.3, 2.4, 5.1)
    - (.19 + .76 * channel) * pulse(time, .4 + 2.9 * x, 3.7, 2.1, 5.8)
    + (.32 + .13 * channel) * pulse(time, 12.7 + timing, 3.0, .45, 3.3)
    - (.25 + .07 * (1 - channel)) * pulse(time, 20.9 + .65 * x, 1.6, .35, 2.4);
}

function lightThroughIce(time, x, z) {
  const seam = .26 + .49 * x + .13 * Math.sin(TAU * x * 1.25);
  const light = band(z - seam, .19);
  const advance = 4.2 * (1 - z) + .55 * Math.sin(TAU * x) + .65;
  return (.40 + .58 * light) * pulse(time, advance, 2.5, 1.1, 3.6)
    - (.36 + .40 * (1 - light)) * pulse(time, 9.7 + 2.1 * z, 3.1, 1, 4.2);
}

function blueAtShore(time, x, z) {
  const lowShelf = ease((z - shore(x) + .34) / .66);
  const swell = 1.25 * x + 2.2 * (1 - z);
  return (.29 + .25 * lowShelf) * pulse(time, .25 + swell, 4.5, 1.3, 4.2)
    - (.35 + .62 * lowShelf) * pulse(time, 10.1 + 3 * (1 - x) + .6 * z, 3.7, 1.8, 4.9);
}

function brightFace(time, x, z) {
  const contour = band(z - .48 - .14 * Math.sin(TAU * x + 1.1), .35);
  const crossing = (1 - Math.abs(2 * x - 1)) * 3.7;
  return (.39 + .61 * contour) * pulse(time, .25 + crossing + .8 * z, 2.9, 2.0, 4.2)
    - (.34 + .51 * contour) * pulse(time, 9.7 + (3.7 - crossing) + .8 * (1 - z), 3.6, .7, 4.6);
}

function whiteOverBlue(time, x, z) {
  const edge = .27 + .33 * x + .15 * Math.sin(TAU * x + .55);
  const whiteFace = band(z - edge, .32);
  const bend = 2.8 * Math.abs(z - edge) + 1.3 * (1 - x);
  return (.43 + .43 * whiteFace) * pulse(time, .4 + bend, 3.2, 1.3, 3.7)
    - (.49 + .50 * (1 - whiteFace)) * pulse(time, 8.5 + 2.9 * z + .7 * x, 2.9, 2.1, 4.8);
}

function quieterCoast(time, x, z) {
  const relief = .5 + .5 * Math.sin(TAU * (.67 * x + .26 * z) - .55);
  const lag = 2.4 * (1 - x) + 1.5 * (1 - z);
  return (.38 + .21 * relief) * pulse(time, .4 + lag, 5.2, 1.3, 5.3)
    - (.24 + .16 * relief) * pulse(time, 13.3 + 1.6 * z, 3.1, .4, 5.0);
}

const SCORE = [coastInView, watersEdge, betweenFloes, lightThroughIce,
  blueAtShore, brightFace, whiteOverBlue, quieterCoast];

const PHASES = ['Orientation', 'Exploration', 'Interconnection', 'Reflection'];

export const ICE_SCENES = Object.freeze([
  {
    id: 'coast-in-view', title: 'The coast in view', start: 0, end: 120,
    footageStart: 0, footageSecond: 0, footageEnd: 2, motionDuration: 21, motionPeak: 7,
    caption: 'Pale floes, a dark ship and a blue ice face come into view.',
    movement: 'A broad crest travels from the coastal edge through the shelf, then eases down.',
    wall: { finish: 'clouded', level: .34, surge: .14, colour: '#b9d2e3', intensity: .64, white: .72 },
  },
  {
    id: 'waters-edge', title: 'At the water’s edge', start: 120, end: 180,
    footageStart: 2, footageSecond: 3, footageEnd: 5, motionDuration: 24, motionPeak: 10,
    caption: 'The low boat sits among broken floes at the water’s edge.',
    movement: 'A slanting band sinks across the field and returns in a gentler counter-sweep.',
    wall: { finish: 'clear', level: .41, surge: .24, colour: '#8fbfd4', intensity: .76, white: .42 },
  },
  {
    id: 'between-floes', title: 'Between the floes', start: 180, end: 480,
    footageStart: 5, footageSecond: 7, footageEnd: 9, motionDuration: 26, motionPeak: 9,
    caption: 'Dark water opens between the pale floes in the foreground.',
    movement: 'A winding low channel passes between higher shoulders. The whole field follows the return.',
    wall: { finish: 'clear', level: .46, surge: .32, colour: '#6eafd3', intensity: .83, white: .28 },
  },
  {
    id: 'light-through-ice', title: 'Light through the ice', start: 480, end: 540,
    footageStart: 9, footageSecond: 11, footageEnd: 13, motionDuration: 21, motionPeak: 6,
    caption: 'Bright seams begin to stand out against the blue face.',
    movement: 'A narrow contour lifts in a quick inland pass, followed by a broader sinking band.',
    wall: { finish: 'blue', level: .39, surge: .21, colour: '#42adf1', intensity: 1.08, white: .34 },
  },
  {
    id: 'blue-at-the-shore', title: 'Blue at the shore', start: 540, end: 900,
    footageStart: 13, footageSecond: 15, footageEnd: 17, motionDuration: 25, motionPeak: 15,
    caption: 'A quiet belt of blue water lies below the brighter shore.',
    movement: 'A slow swell advances, then sinks deepest on the lower shelf while every piece returns.',
    wall: { finish: 'blue', level: .57, surge: .29, colour: '#317caf', intensity: .72, white: .18 },
  },
  {
    id: 'bright-face', title: 'The bright face', start: 900, end: 960,
    footageStart: 17, footageSecond: 19, footageEnd: 22, motionDuration: 24, motionPeak: 9,
    caption: 'A blue-white highlight broadens across the ice face.',
    movement: 'Crests converge across the coast and recede toward opposite ends.',
    wall: { finish: 'blue', level: .53, surge: .35, colour: '#49b6ef', intensity: 1.15, white: .46 },
  },
  {
    id: 'white-over-blue', title: 'White over blue', start: 960, end: 1080,
    footageStart: 22, footageSecond: 24, footageEnd: 27, motionDuration: 23, motionPeak: 13,
    caption: 'A white shoulder catches the light against the remaining blue.',
    movement: 'The shoulder rises first, then the surrounding contours deepen in a staggered descent.',
    wall: { finish: 'clouded', level: .47, surge: .30, colour: '#c0e5f6', intensity: .98, white: .83 },
  },
  {
    id: 'quieter-coast', title: 'A quieter coast', start: 1080, end: ICE_SHOW_LENGTH,
    footageStart: 27, footageSecond: 30, footageEnd: 782 / 24, motionDuration: 24, motionPeak: 10,
    caption: 'The blue fades and the grey ridges and pale waterline remain.',
    movement: 'A low rolling lift and a shallow descent leave the full coast at its rest contour.',
    wall: { finish: 'clouded', level: .30, surge: .11, colour: '#a3b4c0', intensity: .56, white: .62 },
  },
].map((scene, index) => {
  const phaseIndex = Math.floor(index / 2);
  return Object.freeze({ ...scene, index, phase: PHASES[phaseIndex], phaseIndex, wall: Object.freeze(scene.wall) });
}));

export function iceSceneAt(seconds) {
  if (!Number.isFinite(seconds)) throw new TypeError('A finite show time is required.');
  return ICE_SCENES.findLast(scene => seconds >= scene.start) ?? ICE_SCENES[0];
}

/** Convert a native polygon centroid to continuous coordinates across the coast. */
export function icePlanPosition([x, z], { x0, x1, z0, z1 }) {
  return [(x - x0) / (x1 - x0), (z - z0) / (z1 - z0)];
}

/** A deterministic field for one absolute show-clock sample. Offsets are metres. */
export function icePerformanceAt(seconds) {
  const scene = iceSceneAt(seconds);
  const elapsed = clamp(seconds, 0, ICE_SHOW_LENGTH) - scene.start;
  const active = elapsed > 0 && elapsed < scene.motionDuration;
  const energy = active ? pulse(elapsed, 0, scene.motionPeak, 0, scene.motionDuration - scene.motionPeak) : 0;
  const score = SCORE[scene.index];
  function offsetAt(across, depth) {
    if (!active) return 0;
    const offset = clamp(score(elapsed, clamp(across), clamp(depth)), -1, 1);
    return offset === 0 ? 0 : offset * (offset < 0 ? ICE_PERFORMANCE_LIMITS.down : ICE_PERFORMANCE_LIMITS.up);
  }
  return { scene, seconds: clamp(seconds, 0, ICE_SHOW_LENGTH), elapsed, active, energy, offsetAt };
}
