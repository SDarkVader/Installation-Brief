import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { ICE_SCENES, ICE_SHOW_LENGTH, iceSceneAt } from '../dist/ice-performance.js';
import { TRUST_SHOW_BEATS, TRUST_SHOW_RECORDS, TRUST_SHOW_ZONES } from '../dist/trust-show-records.js';

const bays = [...'ABCDEFGH'];
const showPhases = ['Orientation', 'Exploration', 'Interconnection', 'Reflection'];
const phaseStarts = [0, 180, 540, 960];
const roamWindows = [[120, 180], [480, 540], [900, 960]];
const runtime = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
function runtimeSetting(name) {
  const declaration = runtime.match(new RegExp(`^const ${name} = ([^;]+);`, 'm'));
  assert.ok(declaration, `Missing runtime setting ${name}`);
  return JSON.parse(declaration[1].replaceAll("'", '"'));
}
assert.equal(ICE_SHOW_LENGTH, 1200);
assert.equal(runtimeSetting('SHOW_LENGTH'), ICE_SHOW_LENGTH);
assert.deepEqual(runtimeSetting('SHOW_PHASES'), showPhases);
assert.deepEqual(runtimeSetting('SHOW_STARTS'), phaseStarts);
assert.deepEqual(runtimeSetting('ROAM'), roamWindows);
assert.deepEqual(TRUST_SHOW_BEATS.map(beat => beat.start), phaseStarts);
assert.deepEqual(TRUST_SHOW_BEATS.map(beat => beat.phase), showPhases);
assert.deepEqual(Object.keys(TRUST_SHOW_ZONES).sort(), bays);
assert.equal(ICE_SCENES.length, 8);
assert.equal(new Set(ICE_SCENES.map(scene => scene.id)).size, 8);
for (const [index, scene] of ICE_SCENES.entries()) {
  assert.equal(scene.start, ICE_SCENES[index - 1]?.end ?? 0);
  assert.ok(scene.start < scene.end && scene.start + scene.motionDuration < scene.end, scene.id);
  assert.equal(iceSceneAt(scene.start), scene);
  assert.equal(scene.phase, showPhases[Math.floor(index / 2)]);
  assert.equal(scene.phase, TRUST_SHOW_BEATS.findLast(beat => beat.start <= scene.start).phase);
  assert.ok(['clear', 'clouded', 'blue'].includes(scene.wall.finish), scene.id);
  for (const key of ['level', 'surge', 'white']) {
    assert.ok(Number.isFinite(scene.wall[key]) && scene.wall[key] >= 0 && scene.wall[key] <= 1, `${scene.id} ${key}`);
  }
  assert.match(scene.wall.colour, /^#[0-9a-f]{6}$/i);
}
assert.equal(ICE_SCENES.at(-1).end, ICE_SHOW_LENGTH);

const validRecordIds = new Set();
for (const [bay, ids] of Object.entries(TRUST_SHOW_ZONES)) {
  assert.ok(ids.length, bay);
  for (const id of ids) {
    const record = TRUST_SHOW_RECORDS[id];
    assert.ok(record, id);
    assert.equal(record.id, id);
    assert.equal(record.bay, bay);
    assert.ok(!validRecordIds.has(id), `Duplicate assignment ${id}`);
    validRecordIds.add(id);
    for (const field of ['title', 'date', 'credit', 'caption', 'sourceUrl']) assert.ok(record[field]?.trim(), `${id} ${field}`);
    assert.equal(new URL(record.sourceUrl).protocol, 'https:', id);
    if (record.image) {
      assert.match(record.image.src, /^\.\/assets\/trust\/[\w.-]+$/);
      assert.ok(record.image.alt.trim(), id);
      const asset = await stat(new URL('../dist/' + record.image.src, import.meta.url));
      assert.ok(asset.isFile() && asset.size > 0, id);
    }
  }
}
assert.deepEqual([...validRecordIds].sort(), Object.keys(TRUST_SHOW_RECORDS).sort());
for (const beat of TRUST_SHOW_BEATS) {
  assert.ok(beat.caption.trim(), beat.phase);
  assert.equal(new Set(beat.recordIds).size, beat.recordIds.length, beat.phase);
  for (const id of beat.recordIds) assert.ok(validRecordIds.has(id), id);
  const presentBays = [...new Set(beat.recordIds.map(id => TRUST_SHOW_RECORDS[id].bay))].sort();
  assert.deepEqual(presentBays, bays, beat.phase);
}

const extent = TRUST_SHOW_RECORDS['annual-sea-ice-extent'];
assert.equal(extent.values.unit, 'million km²');
for (const value of [extent.values.reference, extent.values.observed]) {
  assert.ok(Number.isFinite(value) && value > 0 && extent.caption.includes(value.toFixed(2)));
}
assert.ok(extent.values.observed < extent.values.reference);

console.log(JSON.stringify({ scenes: ICE_SCENES.length, phases: showPhases, phaseStarts, roamWindows, bays,
  archiveRecords: validRecordIds.size, allBaysPresentInEveryPhase: true }, null, 2));
