import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { readFile, stat } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { normalizeAutomationRun } from '../dist/automation-console.js';
import { normalizeLedCues } from '../dist/led-controls.js';
import { icePerformanceAt, ICE_SHOW_LENGTH } from '../dist/ice-performance.js';

const FPS = 30;
const ARTNET_PORT = 6454;
const WALL_ADDRESS = 10;
const WATER_ADDRESS = 11;
const json = async path => JSON.parse(await readFile(path, 'utf8'));

// R0.8 v02 WALL-ISO-1 patch. RGBW begins at each listed 1-based slot.
const fixtures = [
  ...Array.from({ length: 13 }, (_, i) => ({ id: 'WEST-' + String(i + 1).padStart(2, '0'), recess: 'West', start: i * 4 + 1 })),
  ...['E01', 'E02', 'W01'].map((id, i) => ({ id, recess: id, start: 61 + i * 4 })),
];
// Support-pack wall-phase-looks, translated to this player's zero-based frames.
const phases = [
  { start: 0, fade: 0, looks: { West: [8,18,38,45], E01: [5,12,26,36], E02: [4,10,23,33], W01: [6,14,22,42] } },
  { start: 5400, fade: 120, looks: { West: [10,20,34,58], E01: [13,23,36,55], E02: [10,24,42,52], W01: [14,21,33,54] } },
  { start: 16200, fade: 150, looks: { West: [4,25,48,48], E01: [4,24,42,48], E02: [3,26,46,44], W01: [8,23,36,50] } },
  { start: 28800, fade: 180, looks: { West: [13,14,31,32], E01: [12,16,26,32], E02: [11,16,27,31], W01: [15,16,24,37] } },
];
const waterBands = [.15, .5, .85];
const roomMood = {
  glacial: { colour: null, level: 1 },
  storm: { colour: '#1ee3cf', level: 1.2 },
  dusk: { colour: '#ff9a3c', level: 1.1 },
  neutral: { colour: '#eaf2ff', level: .9 },
};
const ledDefault = { on: true, level: 1, colour: null, white: 0 };
const clamp = (value, max = 1) => Math.max(0, Math.min(max, value));
const byte = value => Math.round(clamp(value, 255));
const lerp = (a, b, fraction) => a + (b - a) * fraction;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
const colour = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null;

function readRun(file) {
  const run = normalizeAutomationRun(file, ICE_SHOW_LENGTH * FPS);
  function validateSnapshot(snapshot) {
    if (!Object.values(snapshot).every(object)) throw Error('Invalid automation track state.');
    if (snapshot.lights?.fixtures !== undefined &&
        (!object(snapshot.lights.fixtures) || !Object.values(snapshot.lights.fixtures).every(object))) {
      throw Error('Invalid room lighting overrides.');
    }
    if (!snapshot.leds) return snapshot;
    const leds = normalizeLedCues(snapshot.leds);
    if (!leds) throw Error('Invalid LED cue state.');
    return { ...snapshot, leds };
  }
  return {
    ...run,
    baseline: validateSnapshot(run.baseline),
    cues: run.cues.map(({ frame, state }) => ({ frame, state: validateSnapshot(state) })),
  };
}

// The fixtures are constant-voltage outputs. Hex tints retain the commissioned
// RGB peak, while the separately commissioned neutral-white channel stays usable.
function tint(rgbw, hex, white = 0) {
  const peak = Math.max(...rgbw.slice(0, 3));
  const rgb = hex ? [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) * peak / 255) : rgbw.slice(0, 3);
  return [...rgb, lerp(rgbw[3], Math.max(rgbw[3], peak, 64), clamp(white))];
}

function override(fixtures, ids) {
  let on;
  let level;
  let hex;
  for (const id of ids) {
    if (!Object.hasOwn(fixtures, id)) continue;
    const entry = fixtures[id];
    if (entry.on === false || (entry.on === true && on !== false)) on = entry.on;
    level = number(entry.level, level);
    hex = colour(entry.colour) ?? hex;
  }
  return { on, level, hex };
}

function wallLook(snapshot, fixture, look, from, fade, targets, gains) {
  const { id, recess } = fixture;
  const { lights = {}, leds } = snapshot;
  const fixtures = lights.fixtures ?? {};
  const west = recess === 'West';
  // Render-only east emitter IDs share one physical RGBW branch per recess.
  const manual = override(fixtures, west ? ['WALL', 'WEST', id] : ['WALL', recess]);
  const master = override(fixtures, ['ALL']);
  const group = targets[recess] ?? ledDefault;
  const segment = west ? targets[id] ?? ledDefault : ledDefault;
  const mood = Object.hasOwn(roomMood, lights.mood) ? roomMood[lights.mood] : roomMood.glacial;
  const base = from.looks[recess].map((value, index) => lerp(value, look.looks[recess][index], fade));
  const rgbw = tint(base, manual.hex ?? master.hex ?? segment.colour ?? group.colour ?? mood.colour, Math.max(segment.white, group.white));

  const target = group.on && segment.on ? clamp(group.level * segment.level * (leds?.master ?? 1), 1.5) : 0;
  const fraction = leds ? -Math.expm1(-3 / (FPS * leds.fade)) : 1;
  const gain = lerp(gains.get(id) ?? target, target, fraction);
  gains.set(id, gain);

  const level = clamp(manual.level ?? number(lights.level, 100) / 100 * mood.level, 2);
  const enabled = master.on !== false && manual.on !== false &&
    (lights.fissures !== false || master.on === true || manual.on === true);
  return rgbw.map(value => byte(value * (enabled ? level * clamp(master.level ?? 1, 2) * gain : 0)));
}

function waterLook(snapshot, frame) {
  const { wall, lights } = snapshot;
  if (!wall) return Buffer.alloc(12);
  const fixtures = lights?.fixtures ?? {};
  const manual = override(fixtures, ['STRIP', 'WATER', 'WATER-WEST']);
  const master = override(fixtures, ['ALL']);
  if (master.on === false || manual.on === false) return Buffer.alloc(12);
  const seconds = frame / FPS;
  const performance = icePerformanceAt(seconds);
  const authored = performance.scene.wall;
  const follow = wall.follow === true;
  const level = follow ? authored.level + .24 * performance.energy : Number(wall.level) / 100;
  const surge = clamp(follow ? authored.surge : number(Number(wall.surge), 0) / 100);
  const mark = clamp(number(level, .43) + surge * .22 * Math.sin(seconds * 1.54));
  const rgbw = tint([16, 40, 78, 20], manual.hex ?? master.hex ?? (follow ? authored.colour : colour(wall.tint)), follow ? authored.white : 0);
  return Buffer.from(waterBands.flatMap(center => {
    const fill = clamp(1 - Math.abs(mark - center) / .40);
    const brightness = clamp(fill * (1 + surge * .2));
    return rgbw.map(value => byte(value * brightness * clamp(manual.level ?? 1, 2) * clamp(master.level ?? 1, 2)));
  }));
}

function framePlayer(run) {
  let cueIndex = 0;
  let snapshot = run.baseline;
  const gains = new Map();
  return frame => {
    while (run.cues[cueIndex]?.frame <= frame) snapshot = run.cues[cueIndex++].state;
    const phase = phases.findLastIndex(look => frame >= look.start);
    const look = phases[phase];
    const from = phases[Math.max(0, phase - 1)];
    const fade = look.fade ? clamp((frame - look.start) / look.fade) : 1;
    const targets = snapshot.leds?.phases[phase].targets ?? {};
    const wallDmx = Buffer.alloc(72);
    if (snapshot.lights || snapshot.leds) {
      for (const fixture of fixtures) {
        wallDmx.set(wallLook(snapshot, fixture, look, from, fade, targets, gains), fixture.start - 1);
      }
    }
    return [wallDmx, waterLook(snapshot, frame)];
  };
}

function artDmx(address, sequence, slots) {
  const packet = Buffer.alloc(18 + slots.length);
  packet.write('Art-Net\0');
  packet.writeUInt16LE(0x5000, 8);
  packet.writeUInt16BE(14, 10);
  packet[12] = sequence;
  packet.writeUInt16LE(address, 14);
  packet.writeUInt16BE(slots.length, 16);
  slots.copy(packet, 18);
  return packet;
}

function dryRun(run) {
  const render = framePlayer(run);
  const digest = createHash('sha256');
  const observed = new Set([run.startFrame, run.startFrame + 1, run.cues[0]?.frame, run.cues.at(-1)?.frame, run.endFrame]);
  const samples = [];
  for (let frame = run.startFrame; frame <= run.endFrame; frame++) {
    const [wall, water] = render(frame);
    digest.update(wall).update(water);
    if (observed.has(frame)) samples.push({
      frame, west01: Array.from(wall.subarray(0, 4)), west02: Array.from(wall.subarray(4, 8)),
      E01: Array.from(wall.subarray(60, 64)), water: Array.from(water),
    });
  }
  return { mode: 'dry-run', run: run.name, fps: FPS, frames: run.endFrame - run.startFrame + 1,
    portAddresses: [WALL_ADDRESS, WATER_ADDRESS], payloadSha256: digest.digest('hex'), samples };
}

async function play(run, destination, repeat) {
  const socket = createSocket('udp4');
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  const send = (address, sequence, slots) => new Promise((resolve, reject) => {
    socket.send(artDmx(address, sequence, slots), ARTNET_PORT, destination, error => error ? reject(error) : resolve());
  });
  let sequence = 1;
  const sendFrame = async ([wall, water]) => {
    const packets = [];
    if (run.baseline.lights || run.baseline.leds) packets.push(send(WALL_ADDRESS, sequence, wall));
    if (run.baseline.wall) packets.push(send(WATER_ADDRESS, sequence, water));
    await Promise.all(packets);
    sequence = sequence % 255 + 1;
  };
  let sent = 0;
  let skipped = 0;
  try {
    console.error(`Playing ${run.name} at 30 fps to ${destination}:${ARTNET_PORT}. Ctrl+C stops and sends blackout.`);
    do {
      const render = framePlayer(run);
      const start = performance.now();
      let next = run.startFrame;
      while (next <= run.endFrame && !stop.signal.aborted) {
        const deadline = start + (next - run.startFrame) * 1000 / FPS;
        await delay(Math.max(0, deadline - performance.now()), undefined, { signal: stop.signal });
        const current = Math.min(run.endFrame, run.startFrame + Math.floor((performance.now() - start) * FPS / 1000));
        if (current < next) continue;
        let slots;
        for (let frame = next; frame <= current; frame++) slots = render(frame);
        await sendFrame(slots);
        sent++;
        skipped += current - next;
        next = current + 1;
      }
      if (!stop.signal.aborted) await delay(1000 / FPS, undefined, { signal: stop.signal });
    } while (repeat && !stop.signal.aborted);
    return { sentFrames: sent, skippedFrames: skipped };
  } catch (error) {
    if (error.name !== 'AbortError') throw error;
    return { sentFrames: sent, skippedFrames: skipped };
  } finally {
    try { await sendFrame([Buffer.alloc(72), Buffer.alloc(12)]); }
    finally {
      socket.close();
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', interrupt);
    }
  }
}

function selfTest() {
  const baseline = { lights: { fixtures: {}, level: 100, mood: 'glacial', fissures: true },
    wall: { follow: false, finish: 'all', level: '15', surge: '0', tint: '#62cbea' }, sound: {} };
  const cue = { ...baseline, lights: { ...baseline.lights, fixtures: { 'WEST-01': { on: false } } },
    wall: { ...baseline.wall, level: '85' } };
  const file = { version: 1, fps: 30, name: 'Bench self-test', startFrame: 0, endFrame: 5520,
    baseline, cues: [{ frame: 1, state: cue }] };
  const run = readRun(file);
  const compressed = readRun({ ...file, cues: [
    { frame: 1, changes: [[['lights', 'fixtures', 'WEST-01'], { on: false }], [['wall', 'level'], '85']] },
    { frame: 2, changes: [[['lights', 'fixtures', 'WEST-01']]] },
  ] });
  assert.deepEqual(compressed.cues[0].state, run.cues[0].state);
  assert.deepEqual(compressed.cues[1].state.lights.fixtures, {});

  const scenic = Array.from({ length: 8 }, (_, index) => ({ id: 'LX0' + (index + 1), color: '#ffffff', on: true, power: 20 }));
  const leds = normalizeLedCues({ version: 1, phases: Array.from({ length: 4 }, () => ({ fixtures: scenic })) });
  leds.phases[1].targets['WEST-01'].white = 1;
  const ledRun = readRun({ ...file, startFrame: 5399, baseline: { ...baseline, leds }, cues: [] });
  const ledRender = framePlayer(ledRun);
  assert.equal(ledRender(5399)[0][3], 45);
  assert.equal(ledRender(5400)[0][3], 64);
  const render = framePlayer(run);
  const [initial, lowWater] = render(0);
  const [after, highWater] = render(1);
  const [phase] = render(5520);
  assert.deepEqual(Array.from(initial.subarray(0, 4)), [8, 18, 38, 45]);
  assert.deepEqual(Array.from(after.subarray(0, 8)), [0, 0, 0, 0, 8, 18, 38, 45]);
  assert.deepEqual(Array.from(phase.subarray(4, 8)), [10, 20, 34, 58]);
  assert.equal(after.subarray(52, 60).some(Boolean), false);
  assert.ok(lowWater[2] > lowWater[10] && highWater[10] > highWater[2]);
  const packet = artDmx(WALL_ADDRESS, 1, after);
  assert.equal(packet.subarray(0, 8).toString(), 'Art-Net\0');
  assert.equal(packet.readUInt16LE(8), 0x5000);
  assert.equal(packet.readUInt16BE(10), 14);
  assert.equal(packet[12], 1);
  assert.equal(packet.readUInt16LE(14), 10);
  assert.equal(packet.readUInt16BE(16), 72);
  assert.deepEqual(packet.subarray(18), after);
  assert.equal(artDmx(WATER_ADDRESS, 1, highWater).readUInt16LE(14), 11);
  return dryRun(run);
}

const usage = 'Usage: node qa/lighting-loop.mjs RUN.json [--artnet IPv4 [--repeat]] or node qa/lighting-loop.mjs --self-test';

async function main([path, flag, destination, repeatFlag, ...extra]) {
  if (path === '--self-test' && !flag) return selfTest();
  if (path === '--help' && !flag) return usage;
  if (!path || extra.length || (flag && flag !== '--artnet') || (repeatFlag && repeatFlag !== '--repeat')) {
    throw Error(usage);
  }
  if (flag) {
    const [first, , , last] = (destination ?? '').split('.').map(Number);
    if (!isIPv4(destination ?? '') || first === 0 || first >= 224 || last === 0 || last === 255) {
      throw Error('Enter the discrete IPv4 unicast address of the Art-Net gateway.');
    }
  }
  const file = await stat(path);
  if (!file.isFile() || file.size > 2_000_000) throw Error('Choose an exported automation JSON file under 2 MB.');
  const run = readRun(await json(path));
  if (flag && !run.baseline.lights && !run.baseline.leds && !run.baseline.wall) {
    throw Error('The run has no supported lighting tracks.');
  }
  return flag ? play(run, destination, repeatFlag === '--repeat') : dryRun(run);
}

try {
  const result = await main(process.argv.slice(2));
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
