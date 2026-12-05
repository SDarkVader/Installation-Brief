import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const source = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
const start = source.indexOf('\nfunction showClockAt(now) {');
const end = source.indexOf('\nfunction takeManualFrontControl()', start);
assert.ok(start > 0 && end > start, 'Missing production film transport');

const duration = 782 / 24;
const commands = [];
const frames = [];
let now = 1000;
let mediaTime = 4.5;
const video = {
  playbackRate: 1, paused: false, seeking: false,
  get currentTime() { return mediaTime; },
  set currentTime(value) { commands.push({ kind:'seek',value }); mediaTime = value; },
  pause() { this.paused = true; commands.push({kind:'pause'}); },
  requestVideoFrameCallback() { return frames.length + 1; },
};
const texture = { image:video, needsUpdate:false };
const approved = { duration };
const context = createContext({
  state:{followShow:true,showRunning:true,showRate:1,showTime:0},
  approvedFront:approved, approvedFrontVideo:video, approvedFrontManual:false, approvedFrontPlaybackBlocked:false,
  SHOW_LENGTH:1200, showAnchor:{time:0,at:now}, showJournal:{startEpochMs:null,filmSeekCount:0},
  frontLaunch:null, frontPhaseLock:null, frontPresented:null, frontPresentationHandle:null, frontDrawn:{mediaTime:4.5},
  performance:{timeOrigin:5000,now:()=>now}, mediaSource:()=>approved,
  renderer:{initTexture(map) { assert.equal(map,texture); commands.push({kind:'upload',epoch:context.showJournal.startEpochMs}); }},
  sceneHandles:{frontPicture:{material:{map:texture}}},
  window:{dispatchEvent(event) { frames.push(event.detail); }},
  CustomEvent:class { constructor(_name,{detail}) { this.detail = detail; } },
  playApprovedFront() { video.paused = false; commands.push({kind:'play'}); },
});
runInContext(source.slice(start,end),context);
const { syncApprovedFront, showClockAt, onFrontPresentation, approvedFrontTiming } = context;
syncApprovedFront(true);
assert.deepEqual(commands,[{kind:'seek',value:0}]);
assert.equal(showClockAt(1008),0,'Clock advanced before the launch frame');
assert.equal(context.showJournal.startEpochMs,null);
now = 1019;
onFrontPresentation(now,{mediaTime:0,presentedFrames:10,expectedDisplayTime:1020,presentationTime:1018});
assert.deepEqual(commands,[{kind:'seek',value:0},{kind:'upload',epoch:null}]);
assert.ok(Math.abs(context.showJournal.startEpochMs-6020) < 1e-8);
assert.equal(context.frontDrawn,null);
assert.ok(texture.needsUpdate);
assert.ok(Math.abs(frames[0].showAtPresentation) < 1e-10);

let wraps = 0;
let previousNativeFrame = 0;
for (let native = 1; native <= 184 * 24; native++) {
  now = 1020 + native * 1000 / 24;
  const wrappedFrame = native % 782;
  if (wrappedFrame < previousNativeFrame) wraps++;
  previousNativeFrame = wrappedFrame;
  mediaTime = wrappedFrame / 24;
  context.state.showTime = showClockAt(now);
  syncApprovedFront();
  assert.ok(Math.abs(approvedFrontTiming().drift) < 1e-10, native);
}
assert.equal(wraps,5);
assert.equal(previousNativeFrame,506);
assert.ok(Math.abs(context.state.showTime-184) < 1e-10);
assert.equal(context.showJournal.filmSeekCount,1);
assert.equal(commands.filter(action=>action.kind==='seek').length,1,'A running show performed a corrective seek');
assert.equal(video.playbackRate,1);

// Mirror the observed later-loop offset without changing the 30 fps clock.
for (let native = 184 * 24 + 1; native <= 185 * 24; native++) {
  const expectedDisplayTime = 1020 + native * 1000 / 24 + 28;
  now = expectedDisplayTime - 2;
  onFrontPresentation(now,{mediaTime:native % 782 / 24,presentedFrames:native + 10,
    expectedDisplayTime,presentationTime:now});
  context.state.showTime = showClockAt(expectedDisplayTime);
  syncApprovedFront();
}
assert.equal(video.playbackRate,1.004,'Presentation error was not corrected within the transport bounds');
assert.equal(context.state.showRate,1);
const correctionBeforeStall = {...context.frontPhaseLock};
onFrontPresentation(now + 500,{mediaTime:0,presentedFrames:6000,expectedDisplayTime:now,presentationTime:now});
assert.deepEqual({...context.frontPhaseLock},correctionBeforeStall,'A delayed callback modified the correction');
assert.equal(context.showJournal.filmSeekCount,1);

context.state.showRunning = false;
context.state.showTime = 12;
syncApprovedFront(true);
assert.ok(video.paused);
assert.equal(mediaTime,12);
assert.equal(context.showJournal.filmSeekCount,2,'Explicit show seek was not recorded');

console.log(JSON.stringify({scope:'Production browser clock via controlled browser/video inputs',showHz:30,videoHz:24,
  framesPerLoop:782,simulatedSeconds:184,nativeSteps:184*24,wraps,finalNativeFrame:previousNativeFrame,
  launchSeek:1,runningSeeks:0,explicitPauseAndSeek:true,uploadBeforeEpoch:true,
  presentationCorrection:{maxRatio:.004,keepsShowRate:true,ignoresLateCallbacks:true}},null,2));
