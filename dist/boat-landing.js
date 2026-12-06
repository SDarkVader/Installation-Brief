import { LANDING_LAYOUT } from './boat-landing-layout.js';

export const LANDING_SHOW = Object.freeze({ bay: 'F', start: 66, end: 95 });

const TIME = Object.freeze({
  brashClear: .90,
  lowerEnd: 3.25,
  berth: 8,
  boardOut: 10,
  depart: 17,
  boardIn: 19,
  hullClear: 25,
  rest: LANDING_SHOW.end - LANDING_SHOW.start,
});

const clamp01 = value => Math.max(0, Math.min(1, value));

function easeAt(seconds, start, end) {
  const t = clamp01((seconds - start) / (end - start));
  return clamp01(t ** 3 * (10 + t * (-15 + 6 * t)));
}

function phaseAt(seconds, reachable) {
  if (seconds <= 0) return 'ready';
  if (seconds < TIME.lowerEnd) return 'lowering-ice';
  if (seconds < TIME.berth) return 'approach';
  if (!reachable && seconds < TIME.boardIn) return 'blocked';
  if (seconds < TIME.boardOut) return 'extend-board';
  if (seconds < TIME.depart) return 'hold';
  if (seconds < TIME.boardIn) return 'retract-board';
  if (seconds < TIME.hullClear) return 'reverse';
  if (seconds < TIME.rest) return 'restore-ice';
  return 'rest';
}

function unavailable(bay) {
  return { active: false, bay, position: null, offsets: new Map(), board: 0, brashClear: 0, progress: 0,
    seconds: 0, phase: 'unavailable', moving: false, showOwned: false, available: false };
}

function dropAt(seconds, id, metres) {
  const row = Number(id.slice(2, 4));
  const column = Number(id.slice(5, 7));
  // Lower the front first and feather timing towards the outer shoulders.
  const order = (9 - row) / 9 * .88 + Math.abs(column - 4.5) / 4.5 * .12;
  const onset = order * 1.60;
  const recover = TIME.hullClear + (1 - order) * 1.65;
  const lower = easeAt(seconds, onset, onset + 1.60);
  const restore = 1 - easeAt(seconds, recover, recover + 2.25);
  return lower && restore ? -metres * lower * restore : 0;
}

/** Evaluate one bay at seconds relative to its landing cue. World units are metres. */
export function sampleBoatLanding(layout, bay, timeSeconds) {
  if (!Object.hasOwn(layout, bay)) return unavailable(bay);
  if (!Number.isFinite(timeSeconds)) throw new TypeError('The landing clock requires finite seconds.');
  const route = layout[bay];
  const limit = clamp01(route.approachLimit ?? 1);
  const reachable = limit === 1;
  const free = clamp01((route.freeApproachM ?? 0) / (route.startZ - route.berthZ));
  const outward = free*easeAt(timeSeconds,TIME.brashClear,TIME.lowerEnd) +
    (1-free)*easeAt(timeSeconds,TIME.lowerEnd,TIME.berth);
  const inward = 1 - easeAt(timeSeconds, TIME.boardIn, TIME.hullClear);
  const progress = outward * inward * limit;
  const board = reachable ? easeAt(timeSeconds, TIME.berth, TIME.boardOut) *
    (1 - easeAt(timeSeconds, TIME.depart, TIME.boardIn)) : 0;
  const brashClear = easeAt(timeSeconds, 0, TIME.brashClear) * (1 - easeAt(timeSeconds, TIME.hullClear, TIME.rest));
  const phase = phaseAt(timeSeconds, reachable);
  return { active: true, bay, position: [route.x, route.y, route.startZ + (route.berthZ - route.startZ) * progress],
    offsets: new Map(Object.entries(route.drops).map(([id, metres]) => [id, dropAt(timeSeconds, id, metres)])),
    board, brashClear, progress, seconds:timeSeconds, phase, moving: !['ready', 'hold', 'rest', 'blocked'].includes(phase),
    showOwned: false, available: true };
}

/** Manual transport uses the same approach and boarding path in either direction. */
export function createBoatLandingController(layout = LANDING_LAYOUT) {
  let selected = null;
  let manualTime = 0;
  let direction = 0;
  let firstSample = false;
  let protectedTime = false;

  function reset() {
    manualTime = 0;
    direction = 0;
    firstSample = false;
  }

  function select(bay) {
    if (bay !== null && !Object.hasOwn(layout, bay)) return false;
    if (selected !== bay) {
      selected = bay;
      reset();
    }
    return true;
  }

  function steer(next) {
    if (protectedTime || !selected) return false;
    if (next === direction) return true;
    direction = next;
    firstSample = true;
    return true;
  }

  function update(dt, { showSeconds = null, locked = false } = {}) {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('The landing update requires a nonnegative time interval.');
    const showOwned = Number.isFinite(showSeconds) && showSeconds >= LANDING_SHOW.start && showSeconds < LANDING_SHOW.end;
    if ((showOwned || locked) && !protectedTime) reset();
    protectedTime = showOwned || locked;
    if (showOwned) return { ...sampleBoatLanding(layout, LANDING_SHOW.bay, showSeconds - LANDING_SHOW.start),
      showOwned: true, available: false };
    if (locked || !selected) return unavailable(selected);

    const terminalTime = (layout[selected].approachLimit ?? 1) < 1 ? TIME.berth : TIME.boardOut;
    if (!firstSample) manualTime = Math.max(0, Math.min(terminalTime, manualTime + direction * dt));
    firstSample = false;
    if ((manualTime === 0 && direction < 0) || (manualTime === terminalTime && direction > 0)) direction = 0;

    const sample = sampleBoatLanding(layout, selected, manualTime);
    if (direction < 0) {
      const phase = manualTime > TIME.berth ? 'retract-board' : manualTime > TIME.lowerEnd ? 'reverse' : 'restore-ice';
      return { ...sample, phase, moving: true };
    }
    if (direction === 0 && manualTime > 0 && manualTime < terminalTime) return { ...sample, phase: 'paused', moving: false };
    return sample;
  }

  return { select, approach: () => steer(1), hold: () => steer(0), reverse: () => steer(-1), reset, update };
}
