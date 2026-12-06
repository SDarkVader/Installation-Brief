import assert from 'node:assert/strict';
import { LANDING_LAYOUT } from '../dist/boat-landing-layout.js';
import { LANDING_SHOW, createBoatLandingController, sampleBoatLanding } from '../dist/boat-landing.js';

const bays = [...'ABCDEFGH'];
const fps = 30;
const duration = LANDING_SHOW.end - LANDING_SHOW.start;
assert.deepEqual(Object.keys(LANDING_LAYOUT).sort(), bays);

const sampled = bays.map(bay => {
  const route = LANDING_LAYOUT[bay];
  const expected = Object.entries(route.drops);
  assert.equal(expected.length, 100);
  for (const [id, drop] of expected) {
    assert.match(id, new RegExp(`^${bay}-0[0-9]-0[0-9]$`));
    assert.ok(Number.isFinite(drop) && drop > 0);
  }
  assert.ok(route.startZ > route.berthZ);

  const start = sampleBoatLanding(LANDING_LAYOUT, bay, 0);
  const rest = sampleBoatLanding(LANDING_LAYOUT, bay, duration);
  assert.deepEqual(start.position, [route.x, route.y, route.startZ]);
  assert.deepEqual(rest.position, start.position);
  assert.deepEqual(rest.offsets, start.offsets);
  assert.equal(start.board, 0);
  assert.equal(rest.board, 0);
  assert.ok([...start.offsets.values()].every(offset => Object.is(offset, 0)));

  const staggered = sampleBoatLanding(LANDING_LAYOUT, bay, 1.60);
  assert.ok(new Set(staggered.offsets.values()).size > 1);
  const reached = new Set();
  // During lowering only the independently certified open-water lead-in is usable.
  // The full path requires the low pose through boarding and withdrawal.
  let prior;
  for (let frame = 0; frame <= duration * fps; frame++) {
    const second = frame / fps;
    const sample = sampleBoatLanding(LANDING_LAYOUT, bay, second);
    assert.equal(sample.offsets.size, 100);
    assert.equal(sample.position[0], route.x);
    assert.equal(sample.position[1], route.y);
    assert.ok(sample.position[2] <= route.startZ && sample.position[2] >= route.berthZ);
    assert.ok(sample.board >= 0 && sample.board <= 1);
    if (prior && sample.position[2] !== prior.position[2]) {
      assert.equal(sample.board, 0);
      assert.ok(second >= .90 && second <= 25);
      assert.equal(sample.brashClear,1);
      if (second < 3.25) assert.ok(route.startZ-sample.position[2] <= (route.freeApproachM??0)+1e-9);
    }
    if (sample.board > 0) {
      assert.equal(sample.position[2], route.berthZ);
      assert.equal(sample.progress, 1);
    }
    for (const [id, drop] of expected) {
      const offset = sample.offsets.get(id);
      assert.ok(offset <= 0 && offset >= -drop);
      if (second >= 3.25 && second <= 25) assert.equal(offset, -drop);
      if (offset === -drop) reached.add(id);
    }
    prior = sample;
  }
  assert.equal(reached.size, 100);
  const boardOpen = sampleBoatLanding(LANDING_LAYOUT, bay, 10);
  assert.equal(boardOpen.board, (route.approachLimit ?? 1) === 1 ? 1 : 0);
  return { bay, addressed: reached.size, start: start.position, terminal: boardOpen.position, boarded: boardOpen.board === 1 };
});

const controller = createBoatLandingController();
assert.equal(controller.update(0).active, false);
assert.equal(controller.select('K'), false);
assert.equal(controller.select('F'), true);
const prepared = controller.update(0);
assert.equal(prepared.active, true);
assert.equal(prepared.phase, 'ready');
assert.equal(controller.approach(), true);
assert.deepEqual(controller.update(.10), prepared);

const advancing = controller.update(5.25);
assert.deepEqual(advancing, sampleBoatLanding(LANDING_LAYOUT, 'F', 5.25));
assert.equal(controller.hold(), true);
const held = controller.update(4);
assert.equal(held.moving, false);
assert.equal(held.phase, 'paused');
assert.deepEqual(held.offsets, advancing.offsets);
assert.deepEqual(held.position, advancing.position);

assert.equal(controller.reverse(), true);
const reversal = controller.update(.1);
assert.deepEqual(reversal.position, held.position);
const retreat = controller.update(1);
assert.deepEqual(retreat.position, sampleBoatLanding(LANDING_LAYOUT, 'F', 4.25).position);
assert.equal(retreat.phase, 'reverse');
assert.equal(controller.approach(), true);
assert.deepEqual(controller.update(0).position, retreat.position);
const berthed = controller.update(10);
assert.equal(berthed.board, 1);
assert.equal(berthed.moving, false);
assert.equal(controller.reverse(), true);
assert.equal(controller.update(0).board, 1);
const retracting = controller.update(1);
assert.equal(retracting.phase, 'retract-board');
assert.deepEqual(retracting.position, berthed.position);
assert.ok(retracting.board > 0 && retracting.board < 1);
assert.deepEqual(controller.update(30), prepared);

assert.equal(controller.select('B'), true);
assert.equal(controller.approach(), true);
controller.update(0);
assert.equal(controller.update(6).bay, 'B');
const showLanding = controller.update(20, { showSeconds: 75, locked: true });
const expectedShow = sampleBoatLanding(LANDING_LAYOUT, 'F', 9);
assert.deepEqual(showLanding, { ...expectedShow, showOwned: true, available: false });
assert.equal(controller.approach(), false);
assert.equal(controller.update(0, { showSeconds: 88 }).phase, 'reverse');
assert.equal(controller.update(0, { showSeconds: 95, locked: true }).active, false);
const broughtBack = controller.update(0);
assert.equal(broughtBack.bay, 'B');
assert.equal(broughtBack.phase, 'ready');
assert.ok([...broughtBack.offsets.values()].every(offset => Object.is(offset, 0)));

controller.approach();
controller.update(0);
controller.update(7);
controller.reset();
assert.deepEqual(controller.update(0), broughtBack);
controller.select('F');
assert.deepEqual(controller.update(0), prepared);

const capped = { ...LANDING_LAYOUT, F: { ...LANDING_LAYOUT.F, approachLimit: .60 } };
const restricted = sampleBoatLanding(capped, 'F', 12);
assert.equal(restricted.progress, .60);
assert.equal(restricted.board, 0);
assert.equal(restricted.phase, 'blocked');
assert.equal(sampleBoatLanding(capped, 'constructor', 12).active, false);

console.log(JSON.stringify({ show: LANDING_SHOW, fps, sampled, manualPauseReverseAndReset: true,
  noTravelWithBoardOut: true, showOwnsDispatch: true, restrictedLaneWithholdsBoard: true }, null, 2));
