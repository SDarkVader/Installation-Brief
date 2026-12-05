import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? '.');
const read = async name => readFile(resolve(dir, name), 'utf8');
const readLines = async name => (await read(name)).trim().split('\n').filter(Boolean).map(JSON.parse);
const [run, states, native, composites] = await Promise.all([
  read('receipt.json').then(JSON.parse), readLines('show-state.ndjson'),
  readLines('native-frames.ndjson'), readLines('scene-composites.ndjson'),
]);
const start = run.startEpochMs;
const elapsed = time => (time - start) / 1000;
const inTake = states.filter(row => row.browserEpochMs >= start && elapsed(row.browserEpochMs) <= 184.4);
const frames = native.filter(row => row.epochMs >= start && elapsed(row.epochMs) <= 184.4);
const gaps = frames.slice(1).map((row, i) => row.epochMs - frames[i].epochMs).sort((a,b) => a-b);
const handoff = inTake.find(row => row.show?.seconds >= 180 && row.show.phase === 'Exploration');
const opening = inTake.find(row => row.show?.seconds < 1);
const recordCount = row => row ? Object.values(row.records ?? {}).filter(Boolean).length : 0;
const drift = inTake.map(row => Math.abs(row.frontFilm?.transport?.drift))
  .filter(Number.isFinite).sort((a,b) => a-b);

const releases = [['E-04-00',130],['E-08-06',134],['E-07-08',138]].map(([id, second]) => {
  const endpoint = inTake.find(row => row.show.seconds >= second && row.show.seconds < second + 2 &&
    row.releaseVertices?.some(piece => piece?.[0] === id && piece[2] < -.01) &&
    row.calving?.lights?.some(light => light.id === id && light.intensity > 0) &&
    row.calving?.waterPulse > .05);
  return { id, scheduledSecond:second, measuredSecond:endpoint?.show.seconds ?? null,
    caption:endpoint?.caption ?? null,
    otherBaysStill:endpoint ? endpoint.ice.movedIds.every(piece => piece.startsWith('E-')) : null };
});
const seam = inTake.filter(row => row.vessel?.available && Math.abs(row.show.seconds-66)<.5 &&
  row.vessel.rearVisible && row.vessel.frontFraction>0).sort((a,b) =>
  Math.abs(a.show.seconds-66)-Math.abs(b.show.seconds-66))[0];
const ownedOneTimes = inTake.length > 0 && inTake.every(row => row.show?.running && row.show.rate === 1 &&
  row.show.startCount === 1 && row.show.seekCount === 0);
const genuineSource = run.source?.['media/ANT-021_Approved_Panorama_Slower_Approach.mp4']?.sha256 ===
  'b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be';

const audit = {
  gitCommit:run.gitCommit, verifiedRenderer:run.renderer, sameTickCompositeRows:composites.length,
  approvedFilmBytesConfirmed:genuineSource,
  clock:{unfilteredSamples:inTake.length,oneTimesSingleStartWithoutSeeks:ownedOneTimes,
    firstShowSeconds:inTake[0]?.show.seconds ?? null,
    lastShowSeconds:inTake.at(-1)?.show.seconds ?? null,
    maxWallClockErrorSeconds:inTake.length ? Math.max(...inTake.map(row=>Math.abs(elapsed(row.browserEpochMs)-row.show.seconds))) : null,
    handoffSecond:handoff?.show.seconds ?? null, openingRecords:recordCount(opening), handoffRecords:recordCount(handoff)},
  nativeFrames:{count:frames.length,maxGapMs:gaps.at(-1)??null,medianFps:gaps.length ? 1000/gaps[Math.floor(gaps.length/2)] : null},
  front:{samples:drift.length,p95CircularDriftSeconds:drift[Math.floor(.95*(drift.length-1))]??null},
  releases,
  vessel:{seamSampleSecond:seam?.show.seconds??null,rearFraction:seam?.vessel.rearFraction??null,
    nativeRearObserved:inTake.some(row=>row.vessel?.available&&row.vessel.rearVisible&&row.vessel.stage==='berthed'),
    normalFrontOverlay:false,scope:'The native rear approach and separate shared-path registration witness are illustrative. The approved film scene remains independent.'},
  note:'This is an offline audit of one instrumented native browser capture. Fabrication and installed safety are outside its scope.',
};
await writeFile(resolve(dir,'independent-audit.json'), JSON.stringify(audit,null,2)+'\n');
console.log(JSON.stringify(audit,null,2));
