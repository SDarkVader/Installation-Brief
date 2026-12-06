import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const output = process.argv[2]
  ? resolve(process.argv[2])
  : await mkdtemp(join(tmpdir(), 'ant021-regression-'));
await mkdir(output, { recursive: true });

const receipt = filename => join(output, filename);
const checks = [
  ['room-cohesion', 'qa/verify-room-cohesion.mjs'],
  ['room-dimensions', 'qa/verify-room-dimensions.mjs'],
  ['ice-scene-math', 'qa/verify-eight-ice-scenes.mjs'],
  ['actuator-show-clock', 'qa/verify-actuator-field.mjs'],
  ['cell-sound-map', '--test', 'qa/verify-cell-sound-map.mjs'],
  ['act1-water-entry', 'qa/verify-act1-water-entry.mjs'],
  ['act1-film-clock', 'qa/verify-act1-film-clock.mjs'],
  ['ice-mesh-isolation', 'qa/verify-complete-room-ice.mjs', '', receipt('ice-mesh.json')],
  ['rear-sea-geometry', 'qa/verify-articulated-sea.mjs', receipt('rear-sea.json')],
  ['vessel-registration', 'qa/verify-act1-vessel.mjs', receipt('vessel.json')],
  ['boat-landing-geometry', 'blender/act1-blendstra/shallow-bay-review/verify-shallow-bay.mjs', '--bundled-only'],
  ['full-room-landing-geometry', 'qa/build-boat-landing-layout.mjs', '--check'],
  ['full-room-landing-controller', 'qa/verify-boat-landing-controller.mjs'],
  ['full-room-landing-boarding', 'qa/verify-boat-landing-geometry.mjs', '--check'],
  ['full-room-landing-pocket', 'qa/verify-boat-landing-pocket.mjs'],
  ['individual-ice-leds', 'qa/verify-ice-node-lighting.mjs'],
  ['saved-automation', '--test', 'qa/verify-automation-runs.mjs'],
  ['lighting-patch-dry-run', 'qa/lighting-loop.mjs', '--self-test'],
];

const results = [];
for (const [id, ...args] of checks) {
  const started = performance.now();
  const result = spawnSync(process.execPath, args, { cwd: repo, encoding: 'utf8', timeout: 120_000 });
  const passed = result.status === 0 && !result.error;
  const elapsedSeconds = Number(((performance.now() - started) / 1000).toFixed(2));
  const log = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join('\n');
  const logName = `${id}.log`;
  await writeFile(receipt(logName), log);
  results.push({ id, passed, elapsedSeconds, log: logName });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} (${elapsedSeconds}s)`);
  if (!passed) console.error(log);
}

const passed = results.every(result => result.passed);
await writeFile(receipt('summary.json'), JSON.stringify({ node: process.version, passed, results }, null, 2) + '\n');
console.log(`Receipts: ${output}`);
if (!passed) process.exitCode = 1;
