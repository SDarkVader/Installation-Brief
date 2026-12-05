export const ACT1_CALVING_START = 128;
export const ACT1_CALVING_END = 152;

export const ACT1_RELEASES = Object.freeze([
  { id: 'E-04-00', second: 130, height: -.043, rise: .84, hold: 2.2, fall: 1.6, colour: '#c1eaff' },
  { id: 'E-08-06', second: 134, height: -.050, rise: 1.08, hold: 2.0, fall: 1.6, colour: '#43daeb' },
  { id: 'E-07-08', second: 138, height: -.046, rise: .91, hold: 2.3, fall: 2.0, colour: '#8bb9ff' },
].map(Object.freeze));

export const ACT1_CALVING_CUES = ACT1_RELEASES.map(({ id, second, height, rise, hold, fall }) => ({
  id: 'release-' + id, target: id, start: second - ACT1_CALVING_START,
  height, rise, hold, fall, stagger: 0, priority: 0,
}));

const ease = value => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

export function act1CalvingAt(seconds) {
  if (seconds < ACT1_CALVING_START || seconds >= ACT1_CALVING_END) return null;
  const number = ACT1_RELEASES.filter(release => seconds >= release.second).length;
  const lights = [];
  let waterPulse = 0;
  for (const release of ACT1_RELEASES) {
    const elapsed = seconds - release.second;
    if (elapsed < 0 || elapsed >= release.rise + release.hold + release.fall) continue;
    const gain = ease(elapsed / release.rise) * (1 - ease((elapsed - release.rise - release.hold) / release.fall));
    lights.push({ id: release.id, colour: release.colour, intensity: Math.round(gain * 32) / 40 });
    waterPulse = Math.max(waterPulse, ease(elapsed / .55) * (1 - ease((elapsed - .78) / 1.7)));
  }
  const caption = number === 3 && lights.length === 0 ? 'ILLUSTRATIVE · E · ICE FRONT AT REST'
    : number ? `ILLUSTRATIVE · E · ICE RELEASE ${number} OF 3` : 'ILLUSTRATIVE · E · INTACT ICE FRONT';
  return {number,lights,waterPulse,caption};
}
