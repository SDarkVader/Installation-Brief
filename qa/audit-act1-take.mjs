import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const fps = 24;
const frameCount = 782;
const period = frameCount / fps;
const limits = { p95Ms:1000 / fps, maxMs:2000 / fps };
const approvedSHA = 'b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be';
const mod = (value, size) => ((value % size) + size) % size;
const difference = (actual, expected) => mod(actual - expected + period / 2, period) - period / 2;

function distribution(values) {
  const ordered = values.filter(Number.isFinite).sort((a,b)=>a-b);
  function rank(p) { return ordered[Math.max(0,Math.ceil(p*ordered.length)-1)] ?? null; }
  return {count:ordered.length,p50:rank(.5),p95:rank(.95),max:ordered.at(-1) ?? null};
}

export function auditPresentation(run, native, composites, media, visitLink) {
  const start = run.startEpochMs;
  const clockOrigin = run.clockOriginSeconds ?? 0;
  const expectedAt = epoch => clockOrigin+(epoch-start)/1000;
  const end = start + run.duration*1000;
  const inTake = epoch => epoch >= start && epoch <= end;
  const nativeRows = native.filter(row=>inTake(row.epochMs));
  const nativeGaps = distribution(nativeRows.slice(1).map((row,i)=>row.epochMs-nativeRows[i].epochMs));
  const video = media.filter(row=>row.source === 'approved-front' && inTake(row.expectedDisplayEpochMs));
  const ptsError = distribution(video.map(row=>1000*Math.abs(difference(row.mediaTime,expectedAt(row.expectedDisplayEpochMs)))));
  const presentationGaps = distribution(video.slice(1).map((row,i)=>row.expectedDisplayEpochMs-video[i].expectedDisplayEpochMs));
  const firstDisplayAgeMs = video.length?video[0].expectedDisplayEpochMs-start:null;
  const lastDisplayTailMs = video.length?end-video.at(-1).expectedDisplayEpochMs:null;
  let wraps = 0, samePts = 0, unreportedFrames = 0, jumpsBeyondCounter = 0, offGrid = 0, descendingCounters = 0;
  for (const [index,row] of video.entries()) {
    const sourceFrame = Math.round(row.mediaTime*fps);
    if (Math.abs(sourceFrame-row.mediaTime*fps) > .02 || sourceFrame < 0 || sourceFrame >= frameCount) offGrid++;
    if (!index) continue;
    const previous = video[index-1];
    const advance = row.presentedFrames-previous.presentedFrames;
    const previousFrame = Math.round(previous.mediaTime*fps);
    const step = mod(sourceFrame-previousFrame,frameCount);
    if (advance <= 0) descendingCounters++;
    if (advance > 1) unreportedFrames += advance-1;
    if (sourceFrame < previousFrame && step < fps) wraps++;
    if (step === 0) samePts++;
    if (step > Math.max(1,advance)) jumpsBeyondCounter += step-Math.max(1,advance);
  }
  const appFrameCounters = new Set(composites.filter(row=>inTake(row.epochMs))
    .map(row=>row.frontPresented?.presentedFrames).filter(Number.isFinite));
  const mappedDraws = composites.filter(row=>inTake(row.epochMs)&&row.frontTexture?.drawnAt&&row.frontTexture?.uploaded?.pts);
  const meshDraws = mappedDraws.filter(row=>row.frontTexture.uploaded.pts.expectedDisplayEpochMs>=start-.5);
  const staleLaunchDraws = mappedDraws.filter(row=>row.frontTexture.uploaded.pts.expectedDisplayEpochMs<start-.5);
  const uploadedCounters = new Set(meshDraws.map(row=>row.frontTexture.uploaded.pts.presentedFrames));
  const uploadedPtsError = distribution(meshDraws.map(row=>1000*Math.abs(difference(row.frontTexture.uploaded.pts.mediaTime,
    expectedAt(row.frontTexture.drawnAt)))));
  let nearestDraw = 0;
  const frameLinks = [];
  for (const row of nativeRows) {
    if (!meshDraws.length || meshDraws[0].frontTexture.drawnAt>row.epochMs) continue;
    while (nearestDraw+1<meshDraws.length&&meshDraws[nearestDraw+1].frontTexture.drawnAt<=row.epochMs) nearestDraw++;
    const draw = meshDraws[nearestDraw];
    const link = {nativeEpochMs:row.epochMs,drawEpochMs:draw.frontTexture.drawnAt,compositeSequence:draw.sequence,
      localCueFrame:draw.cueFrame,drawScoreFrame:Math.floor(draw.showSeconds*30),
      captureScoreFrame:Math.floor(expectedAt(row.epochMs)*30),
      sourceFrame:Math.round(draw.frontTexture.uploaded.pts.mediaTime*fps),
      presentedFrames:draw.frontTexture.uploaded.pts.presentedFrames,mediaTime:draw.frontTexture.uploaded.pts.mediaTime};
    frameLinks.push(link);
    visitLink?.(link);
  }
  const nativeDrawAge = distribution(frameLinks.map(row=>row.nativeEpochMs-row.drawEpochMs));
  const launchGraceMs = 0;
  const laterSeeks = (run.frontSeekNotes ?? []).filter(row=>row.epochMs>start+launchGraceMs&&row.epochMs<=end);
  const launchSeeks = (run.frontSeekNotes ?? []).filter(row=>row.epochMs>=start-1000&&row.epochMs<=start+launchGraceMs);
  const seekJournalExists = Array.isArray(run.frontSeekNotes);
  const nativeCadencePass = nativeGaps.count>20&&nativeGaps.p95<=limits.p95Ms&&nativeGaps.max<=limits.maxMs;
  const ptsPhasePass = ptsError.count>=run.duration*fps*.9&&ptsError.p95<=limits.p95Ms&&ptsError.max<=limits.maxMs&&
    firstDisplayAgeMs<=limits.maxMs&&lastDisplayTailMs<=limits.maxMs&&
    wraps>=Math.floor((clockOrigin+run.duration)/period)-Math.floor(clockOrigin/period)&&offGrid===0&&descendingCounters===0;
  const chainPass = appFrameCounters.size>=video.length*.75&&uploadedCounters.size>=video.length*.75&&
    frameLinks.length>=nativeRows.length*.9&&nativeDrawAge.p95<=limits.p95Ms&&uploadedPtsError.max<=limits.maxMs&&
    staleLaunchDraws.every(row=>row.frontTexture.drawnAt-start<=limits.maxMs);
  const noPostLaunchSeeks = seekJournalExists&&launchSeeks.length<=1&&laterSeeks.length===0;
  const noJournalDrops=run.droppedMediaNotes===0&&run.droppedFrameNotes===0;
  return {pass:ptsPhasePass&&chainPass&&noPostLaunchSeeks&&noJournalDrops,
    limitsMs:limits,nativeCadencePass,ptsPhasePass,chainPass,noPostLaunchSeeks,noJournalDrops,
    native:{count:nativeRows.length,gapMs:nativeGaps,drawAgeMs:nativeDrawAge,linkedFrames:frameLinks.length},
    approved:{fps,frameCount,durationSeconds:period,firstPTS:video[0]?.mediaTime??null,lastPTS:video.at(-1)?.mediaTime??null,
      ptsErrorMs:ptsError,presentationGapMs:presentationGaps,firstDisplayAgeMs,lastDisplayTailMs,
      uploadedPtsErrorMs:uploadedPtsError,staleLaunchDrawCount:staleLaunchDraws.length,
      lastStaleLaunchDrawMs:staleLaunchDraws.length?staleLaunchDraws.at(-1).frontTexture.drawnAt-start:null,
      appFrameCounters:appFrameCounters.size,
      uploadedCounters:uploadedCounters.size,wraps,samePts,offGrid,unreportedFrames,jumpsBeyondCounter,descendingCounters,
      launchGraceMs,launchSeeks,laterSeeks,scope:'Native browser callbacks, video texture upload hook, front mesh draws, and timestamp-linked output.'}};
}

async function main() {
  const dir = resolve(process.argv[2] ?? '.');
  const read = name=>readFile(resolve(dir,name),'utf8');
  const readLines = async name=>(await read(name)).trim().split('\n').filter(Boolean).map(JSON.parse);
  const [run,states,native,composites,media] = await Promise.all([
    read('receipt.json').then(JSON.parse),readLines('show-state.ndjson'),readLines('native-frames.ndjson'),
    readLines('scene-composites.ndjson'),readLines('video-presented.ndjson'),
  ]);
  const start = run.startEpochMs;
  const elapsed = time=>(time-start)/1000;
  const inTake = states.filter(row=>row.browserEpochMs>=start&&elapsed(row.browserEpochMs)<=run.duration+.4);
  const presentationLinks = [];
  const presentation = auditPresentation(run,native,composites,media,row=>presentationLinks.push(row));
  const handoff = inTake.find(row=>row.show?.seconds>=180&&row.show.phase==='Exploration');
  const opening = inTake.find(row=>row.show?.seconds<1);
  const recordCount = row=>row?Object.values(row.records??{}).filter(Boolean).length:0;
  const releases = run.releaseScore.map(({id,second,colour,contactSecond,coveredSecond,position,sound})=>{
    const endpoint = inTake.find(row=>row.show.seconds>=second&&row.show.seconds<second+2&&
      row.releaseVertices?.some(piece=>piece?.[0]===id&&piece[2]<-.01)&&
      row.calving?.lights?.some(light=>light.id===id&&light.colour===colour&&light.intensity>0)&&row.calving?.waterPulse>.05);
    const activeIds = endpoint?.ice?.movedIds ?? [];
    const actual = composites.filter(row=>row.waterContact?.activeId===id&&Number.isFinite(row.waterContact.meshContact?.surfaceY));
    const contact=actual.find(row=>row.showSeconds>=second&&row.waterContact.meshContact.bottomY<=row.waterContact.meshContact.surfaceY);
    const covered=actual.find(row=>row.showSeconds>=second&&row.waterContact.meshContact.topY<=row.waterContact.meshContact.surfaceY);
    const source = run.audioStarts?.find(row=>!row.loop&&row.mode==='HRTF'&&row.outputEpochMs&&
      Math.abs(elapsed(row.outputEpochMs)-contactSecond)<.3&&row.position.every((value,i)=>Math.abs(value-position[i])<.003));
    return {id,scheduledSecond:second,measuredSecond:endpoint?.show.seconds??null,colour,
      caption:endpoint?.caption??null,waterPulse:endpoint?.calving?.waterPulse??null,
      contact:{scheduled:contactSecond,actual:contact?.showSeconds??null,
        measuredPlanes:contact?.waterContact.meshContact??null,
        localImpact:Boolean(contact&&actual.some(row=>row.showSeconds>=contact.showSeconds&&row.showSeconds<=contact.showSeconds+.1&&
          row.waterContact.impacts.some(impact=>impact.id===id)))},
      coverage:{scheduled:coveredSecond,actual:covered?.showSeconds??null,measuredPlanes:covered?.waterContact.meshContact??null,
        capConfirmed:covered?.waterContact?.cap?.waterEntryCap??false},
      probedDisplacement:endpoint?.releaseVertices?.find(piece=>piece?.[0]===id)?.[2]??null,
      unscoredNodesHeld:endpoint ? activeIds.every(piece=>run.releaseScore.some(release=>release.id===piece)) : null,
      spatialAudio:source?{sound,position:source.position,mode:source.mode,actualShowSecond:elapsed(source.outputEpochMs)}:null};
  });
  const seam = inTake.filter(row=>row.vessel?.available&&Math.abs(row.show.seconds-66)<.5&&row.vessel.rearVisible&&row.vessel.frontFraction>0)
    .sort((a,b)=>Math.abs(a.show.seconds-66)-Math.abs(b.show.seconds-66))[0];
  const rearPicture = inTake.find(row=>row.vessel?.rearPictureVisible&&row.show.seconds>=38);
  const extension = inTake.find(row=>row.vessel?.rearExtensionVisible&&row.show.seconds>=60);
  const berth = inTake.find(row=>row.vessel?.available&&row.vessel.rearVisible&&row.vessel.stage==='berthed');
  const displacedBrash = Math.max(0,...inTake.map(row=>row.vessel?.brashDisplaced ?? 0));
  const nativeFrontOverlay = inTake.some(row=>row.vessel?.normalFrontOverlay);
  const ownedOneTimes = inTake.length>0&&inTake.every((row,i)=>row.show?.running&&row.show.rate===1&&
    row.show.startCount===1&&row.show.seekCount===0&&row.transport?.observedStartCount===1&&row.transport?.observedSeekCount===0&&
    (!i||row.show.seconds>=inTake[i-1].show.seconds));
  const rates = inTake.map(row=>row.frontFilm?.rate).filter(Number.isFinite);
  const frontRate = {min:rates.length?Math.min(...rates):null,max:rates.length?Math.max(...rates):null,
    changes:rates.slice(1).filter((rate,i)=>rate!==rates[i]).length,
    withinTrim:rates.length===inTake.length&&rates.every(rate=>Math.abs(rate-1)<=.004001)};
  const maxClockError = inTake.length?Math.max(...inTake.map(row=>Math.abs(elapsed(row.browserEpochMs)-row.show.seconds))):null;
  const genuineSource = run.source?.['media/ANT-021_Approved_Panorama_Slower_Approach.mp4']?.sha256===approvedSHA;
  const movie = await readFile(resolve(dir,run.movie.file));
  const movieHash=createHash('sha256').update(movie).digest('hex');
  const validMovie = movieHash===run.movie.sha256&&movie.length===run.movie.bytes&&run.movie.audioChannels===2&&
    Math.abs(run.movie.containerSeconds-run.duration)<.1;
  const pass = presentation.pass&&run.capturePass&&genuineSource&&validMovie&&ownedOneTimes&&frontRate.withinTrim&&maxClockError<.05&&
    inTake.at(-1)?.show.seconds>=run.duration-.33&&recordCount(opening)===8&&recordCount(handoff)===8&&
    releases.every(row=>row.measuredSecond!==null&&row.unscoredNodesHeld&&row.spatialAudio&&row.coverage.capConfirmed&&
      row.contact.localImpact&&Math.abs(row.contact.actual-row.contact.scheduled)<=.1&&Math.abs(row.coverage.actual-row.coverage.scheduled)<=.1)&&
    Boolean(rearPicture&&extension&&seam&&berth)&&displacedBrash>0&&!nativeFrontOverlay;
  const audit = {pass,gitCommit:run.gitCommit,verifiedRenderer:run.renderer,approvedFilmBytesConfirmed:genuineSource,
    present:presentation,frontRate,clock:{unfilteredSamples:inTake.length,oneTimesSingleStartWithoutSeeks:ownedOneTimes,
      firstShowSeconds:inTake[0]?.show.seconds??null,lastShowSeconds:inTake.at(-1)?.show.seconds??null,maxWallClockErrorSeconds:maxClockError,
      handoffSecond:handoff?.show.seconds??null,openingRecords:recordCount(opening),handoffRecords:recordCount(handoff)},
    releases,movie:{verified:validMovie,sha256:movieHash},vessel:{rearPictureSecond:rearPicture?.show.seconds??null,
      extensionSecond:extension?.show.seconds??null,seamSampleSecond:seam?.show.seconds??null,
      reliefFraction:seam?.vessel.reliefFraction??null,rearPictureFraction:seam?.vessel.pictureFraction??null,
      displacedBrash,
      nativeRearBerthSecond:berth?.show.seconds??null,normalFrontOverlay:nativeFrontOverlay,
      scope:'One illustrative vessel crosses the rear picture, extension and relief in the room. The approved front film is independent.'},
    scope:'Native browser evidence and digital actuation. Installed equipment and physical travel are outside this receipt.'};
  await Promise.all([writeFile(resolve(dir,'independent-audit.json'),JSON.stringify(audit,null,2)+'\n'),
    writeFile(resolve(dir,'native-presentation-links.ndjson'),presentationLinks.map(row=>JSON.stringify(row)).join('\n')+'\n')]);
  console.log(JSON.stringify(audit,null,2));
  if (!pass) process.exitCode=1;
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error=>{console.error(error);process.exitCode=1;});
}
