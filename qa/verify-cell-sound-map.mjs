import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { CELL_SOUND_CLIPS, CELL_SOUND_STORAGE_KEY, cellSoundAddresses, createCellSoundMap } from '../dist/cell-sound-map.mjs';
import { verticalCellId } from '../dist/vertical-cells.js';

const memoryStore = () => {
  const items = new Map();
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
};

test('the eight banks match all 800 model addresses and all ten existing clips', async () => {
  const addresses = [...'ABCDEFGH'].flatMap(bay => cellSoundAddresses(bay));
  assert.equal(new Set(addresses).size, 800);
  assert.deepEqual(cellSoundAddresses('F'), Array.from({ length: 100 }, (_, index) =>
    verticalCellId('F', Math.floor(index / 10), index % 10)));
  assert.deepEqual(cellSoundAddresses('any'), []);
  const media = await readdir(new URL('../dist/media-review/sound/', import.meta.url));
  assert.equal(CELL_SOUND_CLIPS.length, 10);
  assert.deepEqual(CELL_SOUND_CLIPS.map(({id}) => `${id}.mp3`).sort(), media.filter(name => name.endsWith('.mp3')).sort());
});

test('single and whole-bay settings share persistence and reject unknown IDs atomically', () => {
  const storage = memoryStore();
  const room = createCellSoundMap({storage});
  assert.equal(storage.getItem(CELL_SOUND_STORAGE_KEY), null);
  const landing = createCellSoundMap({storage});
  assert.equal(room.set('A-09-09','field-pencil'), true);
  const bay = cellSoundAddresses('F');
  assert.equal(landing.setMany(bay, id => id.endsWith('0') ? 'brash-ice' : 'ice-fracture'), true);
  room.reload();
  assert.equal(room.get('A-09-09'), 'field-pencil');
  assert.equal(room.get('F-09-00'), 'brash-ice');
  assert.equal(room.get('F-09-09'), 'ice-fracture');
  assert.equal(room.get('G-00-00'), '');
  assert.equal(Object.keys(JSON.parse(storage.getItem(CELL_SOUND_STORAGE_KEY)).assignments).length, 101);
  assert.equal(room.set('F-09-09','penguin-colony'), true);
  assert.equal(createCellSoundMap({storage}).get('F-09-09'), 'penguin-colony');
  assert.equal(room.set('F-09-09',''), true);
  assert.equal(room.get('F-09-09'), '');
  const saved = storage.getItem(CELL_SOUND_STORAGE_KEY);
  assert.equal(room.setMany(['F-09-09','F-00-00\n'],'landing-rope'), false);
  assert.equal(room.set('F-00-00','external/file'), false);
  assert.equal(storage.getItem(CELL_SOUND_STORAGE_KEY), saved);
  assert.equal(room.setMany(bay,''), true);
  assert.equal(room.get('A-09-09'), 'field-pencil');
  assert.ok(bay.every(id => room.get(id) === ''));
});

test('actual displacement triggers promptly once; return rearms, seek and hold stay silent', () => {
  const first = 'E-08-04';
  const second = 'H-09-09';
  const positions = new Map([[first,[4.5,.86,-6.9]],[second,[5.4,.84,-6.5]]]);
  const fired = [];
  const room = createCellSoundMap({storage:memoryStore(),getPosition:id=>positions.get(id),play:(...call)=>fired.push(call)});
  room.set(first,'brash-ice');
  room.set(second,'open-bay');
  room.sample({emit:true});
  positions.set(first,[4.5,.8598,-6.9]);
  room.sample({emit:true});
  assert.equal(fired.length, 0);
  positions.set(first,[4.5,.858,-6.9]);
  room.sample({emit:true});
  assert.deepEqual(fired, [['brash-ice',[4.5,.858,-6.9],{preview:false,id:first}]]);
  positions.set(first,[4.5,.83,-6.9]);
  room.sample({emit:true});
  room.sample();
  room.sample({emit:true});
  assert.equal(fired.length, 1);
  positions.set(first,[4.5,.86,-6.9]);
  room.sample();
  positions.set(first,[4.5,.88,-6.9]);
  room.sample();
  room.sample({emit:true});
  assert.equal(fired.length, 1, 'seek into moved pose did not create a deferred onset');
  positions.set(first,[4.5,.86,-6.9]);
  positions.set(second,[5.4,.84,-6.5]);
  room.sample({emit:true});
  positions.set(first,[4.5,.865,-6.9]);
  positions.set(second,[5.4,.83,-6.5]);
  room.sample({emit:true,id:second});
  assert.equal(fired.at(-1)[2].id, second);
  room.sample({emit:true});
  assert.equal(fired.at(-1)[2].id, first);
  room.preview(second);
  assert.deepEqual(fired.at(-1), ['open-bay',[5.4,.83,-6.5],{preview:true,id:second}]);
});
