export const ACT1_WATER_ENTRY_START = 98;
export const ACT1_WATER_ENTRY_END = 118;
export const ACT1_WATER_CAP = Object.freeze({ datum: .860, bottom: .880, top: .890, inset: .74 });

// World X/Z limits of the level patch through the Bay E cap footprints.
export const ACT1_WATER_CALM_BOUNDS = Object.freeze({
  xMin: 4.33, xMax: 4.73, zMin: -7.07, zMax: -6.88, feather: .065,
});

const travel = -.048;
const rise = 1;
const hold = 1.3;
const fall = 1.5;

const ease = value => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

function progressAtHeight(height) {
  const fraction = (height - ACT1_WATER_CAP.datum) / -travel;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 36; i++) {
    const middle = (low + high) / 2;
    if (ease(middle) < fraction) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

const contactDelay = rise * progressAtHeight(ACT1_WATER_CAP.bottom);
const coveredDelay = rise * progressAtHeight(ACT1_WATER_CAP.top);

export const ACT1_WATER_RELEASES = Object.freeze([
  { id: 'E-08-02', second: 100, position: [4.400, ACT1_WATER_CAP.datum, -6.944], colour: '#c1eaff', sound: 'ice-fracture' },
  { id: 'E-08-04', second: 104, position: [4.519, ACT1_WATER_CAP.datum, -6.972], colour: '#43daeb', sound: 'brash-ice' },
  { id: 'E-08-07', second: 108, position: [4.660, ACT1_WATER_CAP.datum, -6.958], colour: '#8bb9ff', sound: 'ice-fracture' },
].map(release => Object.freeze({ ...release, position: Object.freeze(release.position),
  height: travel, rise, hold, fall, contactSecond: release.second + contactDelay,
  coveredSecond: release.second + coveredDelay, returnSecond: release.second + rise + hold + fall })));

const cues = Object.freeze(ACT1_WATER_RELEASES.map(({ id, second, height, rise, hold, fall }) =>
  Object.freeze({ id: `water-entry-${id}`, target: id, start: second, height, rise, hold, fall, stagger: 0, priority: 0 })));

export const ACT1_WATER_IMPACTS = Object.freeze(ACT1_WATER_RELEASES.map(({ id, contactSecond, position, sound }) =>
  Object.freeze({ id, second: contactSecond, position, sound })));

/** Positions, the timed caption and contact effects share absolute show seconds. */
export function act1WaterEntryAt(seconds) {
  if (!Number.isFinite(seconds) || seconds < ACT1_WATER_ENTRY_START || seconds >= ACT1_WATER_ENTRY_END) return null;
  const active = ACT1_WATER_RELEASES.find(release => seconds >= release.second && seconds < release.returnSecond);
  const number = ACT1_WATER_RELEASES.filter(release => seconds >= release.second).length;
  const lights = [];
  let waterPulse = 0;
  if (active) {
    const age = seconds - active.second;
    const gain = ease(age / active.rise) * (1 - ease((age - active.rise - active.hold) / active.fall));
    lights.push({ id: active.id, colour: active.colour, intensity: Math.round(.8 * gain * 40) / 40 });
  }
  for (const impact of ACT1_WATER_IMPACTS) {
    const age = seconds - impact.second;
    waterPulse = Math.max(waterPulse, ease(age / .22) * (1 - ease((age - .55) / 1.3)));
  }
  const calm = ease((seconds - ACT1_WATER_ENTRY_START) / 1) * (1 - ease((seconds - 113) / 4));
  const caption = number === 0 ? 'ILLUSTRATIVE · BAY E · INTACT COAST'
    : number === ACT1_WATER_RELEASES.length && !active ? 'ILLUSTRATIVE · BAY E · ICE AT REST'
      : `ILLUSTRATIVE · BAY E · ICE RELEASE ${number} OF ${ACT1_WATER_RELEASES.length}`;
  return { number, cues, lights, waterPulse, calm, caption, activeId: active?.id ?? null,
    impacts: ACT1_WATER_IMPACTS.filter(impact => seconds >= impact.second) };
}
