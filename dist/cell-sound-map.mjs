import { REVIEW_SOUND_CLIPS } from './review-sound.js';

const BAYS = 'ABCDEFGH';
const ADDRESS = /^[A-H]-0\d-0\d$/;
const DEPARTURE_METRES = .0009;
const REST_METRES = .00025;
const KNOWN_CLIPS = new Set(REVIEW_SOUND_CLIPS);
const validAddress = id => typeof id === 'string' && id.length === 7 && ADDRESS.test(id);
const validPosition = position => Array.isArray(position) && position.length === 3 && Array.from(position).every(Number.isFinite);

export const CELL_SOUND_STORAGE_KEY = 'ant021.cell-sound-map.v1';
export const CELL_SOUND_CLIPS = Object.freeze([...REVIEW_SOUND_CLIPS].sort().map(id =>
  Object.freeze({ id, label: id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ') })));

export function cellSoundAddresses(bay) {
  if (typeof bay !== 'string' || bay.length !== 1 || !BAYS.includes(bay)) return [];
  return Array.from({ length: 100 }, (_, index) => `${bay}-0${Math.floor(index / 10)}-0${index % 10}`);
}

export function createCellSoundMap({ getPosition, play, storage } = {}) {
  let store = storage;
  if (store === undefined) {
    try { store = globalThis.localStorage; } catch { /* Editing still works in memory. */ }
  }

  function read() {
    if (!store) return null;
    try {
      const saved = JSON.parse(store.getItem(CELL_SOUND_STORAGE_KEY) ?? 'null');
      if (saved?.version !== 1 || !saved.assignments || typeof saved.assignments !== 'object' || Array.isArray(saved.assignments)) return new Map();
      return new Map(Object.entries(saved.assignments).filter(([id, clip]) => validAddress(id) && KNOWN_CLIPS.has(clip)));
    } catch { return null; }
  }

  const restHeight = new Map();
  if (getPosition) for (const bay of BAYS) for (const id of cellSoundAddresses(bay)) {
    const position = getPosition(id);
    if (validPosition(position)) restHeight.set(id, position[1]);
  }
  const departed = new Map();
  let assignments = read() ?? new Map();

  function samplePiece(id, emit) {
    const clip = assignments.get(id);
    if (!clip || !restHeight.has(id)) return;
    const position = getPosition(id);
    if (!validPosition(position)) return;
    const offset = position[1] - restHeight.get(id);
    if (Math.abs(offset) <= REST_METRES) departed.delete(id);
    const direction = Math.sign(offset);
    if (Math.abs(offset) < DEPARTURE_METRES || departed.get(id) === direction) return;
    departed.set(id, direction);
    if (emit) void play?.(clip, position, { preview: false, id });
  }

  function replace(next) {
    const previous = assignments;
    assignments = next;
    for (const id of departed.keys()) if (!next.has(id)) departed.delete(id);
    for (const [id, clip] of next) if (clip !== previous.get(id)) samplePiece(id, false);
  }

  function setMany(addresses, clipOrResolver) {
    if (!Array.isArray(addresses) || !addresses.length) return false;
    const updates = Array.from(new Set(addresses), id => [id,
      typeof clipOrResolver === 'function' ? clipOrResolver(id) : clipOrResolver]);
    if (updates.some(([id, clip]) => !validAddress(id) || (clip !== '' && !KNOWN_CLIPS.has(clip)))) return false;
    const next = read() ?? new Map(assignments);
    for (const [id, clip] of updates) if (clip) next.set(id, clip); else next.delete(id);
    replace(next);
    try { store?.setItem(CELL_SOUND_STORAGE_KEY, JSON.stringify({ version: 1, assignments: Object.fromEntries(next) })); }
    catch { store = null; }
    return true;
  }

  return {
    get(id) { return assignments.get(id) ?? ''; },
    set(id, clip) { return setMany([id], clip); },
    setMany,
    reload() { const next = read(); if (next) replace(next); },
    sample({ emit = false, id } = {}) {
      if (id) samplePiece(id, emit);
      else for (const id of assignments.keys()) samplePiece(id, emit);
    },
    preview(id) {
      const clip = assignments.get(id);
      const position = clip && getPosition?.(id);
      return validPosition(position) && play ? play(clip, position, { preview: true, id }) : 'unavailable';
    },
  };
}
