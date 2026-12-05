/* Read the saved, unfiltered capture receipts without moving the browser clock. */
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const folder = path.resolve(process.argv[2] || '.');
const read = name => fs.readFileSync(path.join(folder,name),'utf8');
const readRows = name => read(name).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const raw = JSON.parse(read('receipt.json'));
const recorded = readRows('show-state.ndjson');
const frames = readRows('native-frames.ndjson');
const composited = readRows('scene-composites.ndjson');
const mapping = readRows('frame-map.ndjson');
const begin = raw.startEpochMs;
const end = begin + raw.duration * 1000;
const samples = recorded.filter(row => row.browserEpochMs >= begin && row.browserEpochMs <= end + 500);
assert.ok(samples.length && frames.length && composited.length && mapping.length);
const percentile = (array,q) => [...array].sort((a,b)=>a-b)[Math.max(0,Math.ceil(array.length*q)-1)] ?? null;
const rateErrors=samples.map(row => Math.abs(row.show.seconds-(row.browserEpochMs-begin)/1000));
const presentationFrames=frames.filter(frame=>frame.epochMs>=begin && frame.epochMs<=end);
const intervals=presentationFrames.slice(1).map((frame,index)=>frame.epochMs-presentationFrames[index].epochMs);
const phase=samples.filter(row=>Number.isFinite(row.frontFilm?.transport?.drift)).map(row=>Math.abs(row.frontFilm.transport.drift));
const calving=[['E-04-00',130],['E-08-06',134],['E-07-08',138]].map(([part,target])=>{
  const rows=samples.filter(row=>row.show.seconds>=target&&row.show.seconds<target+4);
  const vertex=rows.find(row=>row.releaseVertices?.some(data=>data?.[0]===part&&data[2]<-.0005));
  const joint=rows.find(row=>row.releaseVertices?.some(data=>data?.[0]===part&&data[2]<-.01)&&
    row.calving?.lights?.some(light=>light.id===part&&light.intensity>0)&&row.calving?.waterPulse>.04);
  return {part,target,vertexOnset:vertex?.show.seconds??null,linkedAt:joint?.show.seconds??null,
    vertexProbe:joint?.releaseVertices.find(row=>row?.[0]===part)??null,caption:joint?.caption??null,
    led:joint?.calving.lights.find(light=>light.id===part)??null,water:joint?.calving.waterPulse??null,
    hrtfPanners:joint?.audio.panners.filter(voice=>voice.mode==='HRTF').length??0};
});
const cleanupErrors=raw.errors.filter(error=>error.includes("Failed to construct 'URL': Invalid URL")&&error.includes('addEventListener.once'));
const unexplainedErrors=raw.errors.filter(error=>!cleanupErrors.includes(error));
const chapter=samples.find(row=>row.show.phase==='Exploration');
const visitorSamples=samples.filter(row=>row.show.seconds>=120&&row.show.seconds<128);
const visitor=visitorSamples.find(row=>Math.abs(row.coast?.E?.lift||0)>.002);
const frontWrites=samples.map(row=>row.frontWrites);
const dry=samples.filter(row=>row.calving?.lights?.length);
const c0=raw.coverage.vessel.seam;
const c1=raw.coverage.vessel.berth;
const movie=path.join(folder,raw.movie.file);
const verifiedMovie=createHash('sha256').update(fs.readFileSync(movie)).digest('hex');
assert.equal(verifiedMovie,raw.movie.sha256);
const result={
  sourceCommit:raw.gitCommit,renderer:raw.renderer,rawCapturePass:raw.capturePass,
  startUtc:new Date(begin).toISOString(),firstShowSeconds:samples[0].show.seconds,lastShowSeconds:samples.at(-1).show.seconds,
  sampledElapsedSeconds:(samples.at(-1).browserEpochMs-begin)/1000,
  uninterruptedAtOneTimes:samples.every((row,index)=>row.show.running&&row.show.rate===1&&
    row.transport.startCount===1&&row.transport.seekCount===0&&row.transport.observedStartCount===1&&row.transport.observedSeekCount===0&&
    (!index||row.show.seconds>=samples[index-1].show.seconds)),samples:samples.length,
  maxShowClockErrorSeconds:Math.max(...rateErrors),handoffAt:chapter?.show.seconds??null,
  firstAndLastNativeEpoch:[presentationFrames[0]?.epochMs,presentationFrames.at(-1)?.epochMs],
  nativeFrames:presentationFrames.length,matchedSceneDraws:composited.filter(row=>row.epochMs>=begin&&row.epochMs<=end).length,
  medianNativeIntervalMs:percentile(intervals,.5),p95NativeIntervalMs:percentile(intervals,.95),
  maxNativeGapMs:Math.max(...intervals),maxDeliveryHoldMs:Math.max(...mapping.map(row=>row.ageMs)),
  frontFilm:{samples:phase.length,p95AbsoluteDriftSeconds:percentile(phase,.95),maxAbsoluteDriftSeconds:Math.max(...phase),
    programmaticMediaWrites:[frontWrites[0],frontWrites.at(-1)],nativeFrontFullyMapped:samples.every(row=>row.frontFilm.applied&&row.frontFilm.mappedWithoutFlip)},
  archives:{opening:samples[0].records,handoff:chapter?.records??null},
  visitorBayE:visitor?{measuredAt:visitor.show.seconds,lift:visitor.coast.E.lift,pulse:visitor.coast.E.pulse,
    othersHeld:visitorSamples.filter(row=>Math.abs(row.coast?.E?.lift||0)>.002).every(row=>
      Object.entries(row.coast).every(([bay,result])=>bay==='E'||Math.abs(result.lift)<.00001))}:null,
  calving,otherNodesHeldDuringCalving:dry.length>0&&dry.every(row=>
    row.ice.movedIds.every(id=>['E-04-00','E-08-06','E-07-08'].includes(id))),
  vessel:{seamSeconds:c0?.second??null,seamFractions:c0?[c0.frontFraction,c0.rearFraction]:null,
    berthSeconds:c1?.second??null,berth:c1?.rearPosition??null,visiblyOverlayedOnNormalFront:raw.coverage.vessel.normalFrontOverlay},
  movie:raw.movie,unexplainedErrors,failedRequests:raw.failures,
  captureObserverCleanupErrors:cleanupErrors,
  limitation:'The normal front shot contains the untouched approved film. The synchronized illustrative vessel is visible in the rear. A separate witness is required to inspect the illustrative front silhouette. Calving here is three restrained vertical releases.',
};
result.verifiedPlaybackEvidence=result.uninterruptedAtOneTimes&&result.firstShowSeconds<.6&&result.lastShowSeconds>=raw.duration-.5&&
  result.handoffAt!==null&&result.maxShowClockErrorSeconds<.5&&result.maxDeliveryHoldMs<1000&&
  result.frontFilm.nativeFrontFullyMapped&&result.frontFilm.p95AbsoluteDriftSeconds<.25&&
  result.frontFilm.maxAbsoluteDriftSeconds<.7&&result.movie.audioChannels===2&&result.movie.meanVolumeDb>-70&&
  result.movie.channelDifferenceDb>-85&&result.visitorBayE?.othersHeld&&calving.every(row=>row.linkedAt!==null)&&
  result.otherNodesHeldDuringCalving&&!unexplainedErrors.length&&!raw.failures.length;
fs.writeFileSync(path.join(folder,'audited-receipt.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
if(!result.verifiedPlaybackEvidence)process.exitCode=1;
