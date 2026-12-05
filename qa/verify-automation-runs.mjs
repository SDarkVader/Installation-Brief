import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createAutomationConsole, normalizeAutomationRun } from '../dist/automation-console.js';
import { ICE_SHOW_LENGTH } from '../dist/ice-performance.js';

const showLastFrame = ICE_SHOW_LENGTH * 30;
const demo = JSON.parse(await readFile(new URL('../dist/media-review/room-console-demo.json', import.meta.url), 'utf8'));
const decode = run => normalizeAutomationRun(run, showLastFrame);
const fixture = (...path) => ['lights', 'fixtures', ...path];

test('opens the shipped room rehearsal as complete snapshots on the show clock', () => {
  const run = decode(demo);
  assert.deepEqual(run, demo);
  assert.deepEqual([run.startFrame, run.endFrame, run.fps], [0, 540, 30]);
  assert.deepEqual(run.cues.map(({ frame, state }) => [
    frame, state.lights.fixtures.WATER.colour, state.sound.air, state.wall.level,
  ]), [
    [120, '#80b4d6', 53, '43'],
    [270, '#4891d3', 62, '61'],
    [420, '#80b6d3', 52, '36'],
  ]);
});

test('reconstructs compact changes across tracks and replacement snapshots at absolute frames', () => {
  const encoded = {
    ...demo,
    startFrame: 300,
    endFrame: 390,
    cues: [
      { frame: 300, changes: [
        [fixture('WATER', 'colour'), '#ca39ba'],
        [['sound', 'sources', 0, 'position', 2], -5],
        [['wall', 'follow'], true],
      ] },
      { frame: 315, changes: [[fixture('WEST')], [['sound', 'master'], 34]] },
      { frame: 360, state: demo.cues[1].state },
      { frame: 390, changes: [[['wall', 'level'], '68']] },
    ],
  };
  const original = structuredClone(encoded);
  const { baseline, cues: [first, second, third, last] } = decode(encoded);
  assert.deepEqual([first.frame, second.frame, third.frame, last.frame], [300, 315, 360, 390]);
  assert.equal(baseline.lights.fixtures.WATER.colour, '#a4c6d8');
  assert.equal(first.state.lights.fixtures.WATER.colour, '#ca39ba');
  assert.deepEqual(first.state.sound.sources[0].position, [1.25, 1.7, -5]);
  assert.equal(first.state.wall.follow, true);
  assert.equal(first.state.lights.fixtures.WEST.level, .68);
  assert.equal(Object.hasOwn(second.state.lights.fixtures, 'WEST'), false);
  assert.equal(second.state.lights.fixtures.WATER.colour, '#ca39ba');
  assert.equal(second.state.sound.master, 34);
  assert.deepEqual(third.state, demo.cues[1].state);
  assert.deepEqual(last.state, { ...third.state, wall: { ...third.state.wall, level: '68' } });
  assert.deepEqual(encoded, original);
});

test('rejects invalid transport headers and accepts the exact show-end boundary', () => {
  const cue = { frame: showLastFrame, changes: [] };
  const finalRun = { ...demo, startFrame: showLastFrame, endFrame: showLastFrame, cues: [cue] };
  assert.equal(decode(finalRun).cues[0].frame, showLastFrame);
  for (const header of [
    { version: 2 }, { fps: 24 }, { name: '  ' }, { startFrame: -1 },
    { startFrame: 300.5 }, { endFrame: 299 }, { endFrame: showLastFrame + 1 },
  ]) {
    assert.throws(() => decode({ ...finalRun, startFrame: 300, ...header }), /Invalid 30 fps automation run/);
  }
});

test('rejects pre-roll, out-of-run, fractional, duplicate and descending cue frames', () => {
  const run = { ...demo, startFrame: 300, endFrame: 360 };
  for (const frames of [[299], [361], [315.5], [315, 315], [350, 310]]) {
    assert.throws(
      () => decode({ ...run, cues: frames.map(frame => ({ frame, changes: [] })) }),
      /distinct, increasing frames within its start and end/,
      `cue frames ${frames.join(', ')}`,
    );
  }
});

test('rejects invalid paths and changes to the baseline track set', () => {
  const patch = (...changes) => decode({ ...demo, cues: [{ frame: 120, changes }] });
  assert.throws(() => patch([['lights', 'missing', 'level'], 50]), /Invalid cue setting/);
  assert.throws(() => patch([['sound', 'sources', 4], {}]), /Invalid cue setting/);
  assert.throws(() => patch([['sound', 'sources', 0]]), /Invalid cue removal/);
  assert.throws(() => patch([['lights', '__proto__', 'level'], 50]), /Invalid cue setting/);
  assert.throws(() => patch([['leds'], { master: 1 }]), /use the same tracks/);
});

// Only the element operations used by the editor are needed for this Node test.
class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.value = '';
  }

  get firstElementChild() { return this.children[0]; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  addEventListener(type, handler) { this.listeners.set(type, handler); }

  select(value) {
    this.value = String(value);
    this.listeners.get('change')();
  }
}

function editor(startFrame, initialState, running = false) {
  const container = Object.assign(new Element('section'), { ownerDocument: { createElement: tag => new Element(tag) } });
  const clock = { frame: startFrame, lastFrame: showLastFrame, running };
  let live = structuredClone(initialState);
  const starts = [];
  const console = createAutomationConsole({
    container,
    clock: () => clock,
    readState: () => live,
    applyState(state) { live = state; },
    startClock(frame) {
      starts.push(frame);
      Object.assign(clock, { frame, running: true });
    },
  });
  const walk = node => [node, ...node.children.flatMap(walk)];
  const find = predicate => {
    const element = walk(container).find(predicate);
    assert.ok(element, 'editor control exists');
    return element;
  };
  return {
    console, starts,
    get live() { return live; },
    seek(frame) { clock.frame = frame; console.update(); },
    field(type) { return find(element => element.tagName === 'input' && element.type === type); },
    get cueList() { return find(element => element.attributes.get('aria-label') === 'Run cues'); },
    get library() { return find(element => element.tagName === 'select' && !element.size); },
    click(label) {
      const button = find(element => element.tagName === 'button' && element.textContent === label);
      assert.equal(button.disabled, false, `editor action is available: ${label}`);
      button.onclick();
    },
  };
}

test('records, edits and saves compact cues, then reloads and replays the same settings', t => {
  const stored = new Map();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });

  const runName = 'Automation regression rehearsal';
  const desk = editor(300, demo.baseline);
  desk.field('text').value = runName;
  desk.click('Record');
  assert.deepEqual(desk.starts, [300]);
  desk.seek(315);
  desk.live.lights.fixtures.WATER.colour = '#ca39ba';
  desk.console.recordChange();
  desk.live.sound.master = 34;
  desk.console.recordChange();
  desk.seek(330);
  delete desk.live.lights.fixtures.WEST;
  desk.console.recordChange();
  desk.seek(345);
  desk.click('End recording');
  assert.deepEqual(desk.console.status().run.cues.map(cue => cue.frame), [315, 330]);

  desk.cueList.select(315);
  desk.field('number').value = '330';
  desk.click('Move selected cue');
  assert.deepEqual(desk.console.status().run.cues.map(cue => cue.frame), [315, 330]);
  desk.field('number').value = '320';
  desk.click('Move selected cue');
  desk.field('number').value = '350';
  desk.click('Add current settings');
  assert.deepEqual(desk.console.status().run.cues.map(cue => cue.frame), [320, 330, 350]);
  desk.click('Remove selected cue');
  desk.field('number').value = '360';
  desk.click('Set run end');
  desk.click('Save run');

  assert.equal(stored.size, 1);
  const [saved] = JSON.parse(stored.values().next().value);
  assert.deepEqual(saved.cues.map(cue => cue.frame), [320, 330]);
  assert.ok(saved.cues.every(cue => Array.isArray(cue.changes)));
  assert.deepEqual(saved.cues[1].changes, [[fixture('WEST')]]);
  assert.deepEqual(decode(saved), desk.console.status().run);

  const prior = structuredClone(demo.baseline);
  prior.sound.master = 19;
  const reopened = editor(299, prior, true);
  assert.deepEqual(reopened.console.status().savedRuns, [runName]);
  reopened.library.select(runName);
  reopened.click('Load');
  assert.deepEqual(reopened.console.status().run, decode(saved));

  reopened.click('Replay');
  assert.deepEqual(reopened.starts, []);
  assert.deepEqual(reopened.live, prior);
  reopened.seek(319);
  assert.deepEqual(reopened.live, demo.baseline);
  reopened.seek(320);
  assert.equal(reopened.live.lights.fixtures.WATER.colour, '#ca39ba');
  assert.equal(reopened.live.sound.master, 34);
  reopened.seek(360);
  assert.equal(Object.hasOwn(reopened.live.lights.fixtures, 'WEST'), false);
  reopened.seek(361);
  assert.equal(reopened.console.status().replaying, false);
  assert.deepEqual(reopened.live, prior);
});
