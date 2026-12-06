/*
 * Normal desktop and Chromium touch paths against the complete-room server.
 * Run with Node, Playwright, Chromium and FFmpeg.
 * ANT021_LANDING_ONLY=desktop, phone or capture isolates one browser test.
 * ANT021_LANDING_NO_VIDEO=1 disables the desktop screen recording.
 */
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {chromium, devices} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4209/');
const out = path.resolve(process.argv[3] || path.join(__dirname,'full-room-landing-browser'));
const BAY_IDS = [...'ABCDEFGH'];
const APPROVED = 'ANT-021_Approved_Panorama_Slower_Approach.mp4';
const approvedSha = 'b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be';
const runtimeFiles = new Set(['app.js','index.html','boat-landing.js','boat-landing-layout.js','boat-landing-vessel.js',
  'boat-landing-pocket.js','vertical-cells.js','articulated-sea.js','room-lighting-desk.js']);
const attemptLimit = Number(process.env.ANT021_LANDING_TIMEOUT_MS || 180000);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const wait = (page, callback, data=null, timeout=65000) => page.waitForFunction(callback,data,{polling:100,timeout});
const sample = page => page.evaluate(() => {
  const {loaded,landing,iceOnly,roomVisible,preset,scenePosition,ice,coast,front,frontFilm,show}=window.ant021Review.snapshot();
  return {loaded, landing, iceOnly, roomVisible, preset, scenePosition, ice:{count:ice?.cellCount, bays:ice?.bays, movedCount:ice?.movedCount,
    solo:ice?.solo}, bayIds:Object.keys(coast || {}), front, frontFilm:{applied:frontFilm?.applied,name:frontFilm?.name, time:frontFilm?.time},
    show:{seconds:show?.seconds,running:show?.running}, browserTime:performance.timeOrigin+performance.now()};
});
const exactIce = page => page.evaluate(() => window.ant021Review.iceProof());
const box = (page, selector) => page.locator(selector).boundingBox();
const click = (page,selector,touch=false) => page.locator(selector)[touch?'tap':'click']({timeout:45000});
const assertNear = (a,b,tolerance=1e-5) => assert.ok(Math.abs(a-b)<=tolerance,`${a} differs from ${b}`);
const distance = (a,b) => Math.hypot(...a.map((component,index)=>component-b[index]));
const controls = {bay:'#landing-bay', approach:'#landing-approach', hold:'#landing-hold',
  reverse:'#landing-reverse', reset:'#landing-reset', focus:'#landing-focus', tab:'[data-review-tab="landing"]'};

function assertField(pose) {
  assert.equal(pose.ice.count,800);
  assert.deepEqual(pose.ice.bays,Object.fromEntries(BAY_IDS.map(id=>[id,100])));
  assert.deepEqual(pose.bayIds,BAY_IDS);
  assert.equal(pose.roomVisible,true);
  assert.equal(pose.iceOnly,false);
  assert.equal(pose.ice.solo,null);
  assert.equal(pose.frontFilm.applied,true);
  assert.equal(pose.frontFilm.name,APPROVED);
}
function verifyIce(base,moved,bay) {
  assert.equal(base.length,800);
  assert.equal(moved.length,800);
  const ids=new Set();
  const selected=[];
  let held=0;
  for(const [index,[name,dx,minY,maxY,dz]] of moved.entries()){
    const [prior,dx0,lo0,hi0,dz0]=base[index];
    assert.equal(prior,name);
    assert(!ids.has(name));
    ids.add(name);
    assertNear(dx,dx0); assertNear(dz,dz0);
    if(name.startsWith(bay+'-')){
      assert(minY<lo0-.001 && maxY<hi0-.001,`${name} did not lower`);
      assertNear(maxY-minY,hi0-lo0,1e-4);
      selected.push(lo0-minY);
    }else{
      assertNear(minY,lo0); assertNear(maxY,hi0);
      held++;
    }
  }
  assert.equal(selected.length,100);
  assert.equal(held,700);
  return {lowered:selected.length, held, minDropM:Math.min(...selected), maxDropM:Math.max(...selected)};
}
function verifyRest(base,actual) {
  assert.equal(actual.length,base.length);
  actual.forEach((row,i)=>{
    assert.equal(row[0],base[i][0]);
    for(let axis=1;axis<row.length;axis++)assertNear(row[axis],base[i][axis]);
  });
}

function intactProof(ice) {
  assert.equal(ice.length,800);
  for(const [id,...move] of ice)assert(move.every(value=>Math.abs(value)<1e-5),`${id} was displaced at ready`);
}

async function settledCamera(page) {
  return page.evaluate(async()=>{
    let last, rest=0;
    for(let i=0;i<90;i++){
      await new Promise(requestAnimationFrame);
      const now=window.ant021Review.snapshot().scenePosition;
      const change=last&&Math.hypot(...now.map((value,axis)=>value-last[axis]));
      if(change!==undefined&&change<.0008)rest++;
      else rest=0;
      if(rest>=3)return now;
      last=now;
    }
    throw Error('Camera did not settle before the divider test.');
  });
}

function assertBoardSequence(sequence,berth) {
  assert(sequence.some(row=>row.landing.progress>.05&&row.landing.progress<.95));
  for(const {landing} of sequence){
    if(landing.progress<1-1e-6){
      assertNear(landing.board,0);
      assert.equal(landing.vessel?.board?.visible,false);
    }
  }
  assertNear(berth.landing.progress,1);
  assertNear(berth.landing.board,1);
  assert.equal(berth.landing.vessel.meshCount,8);
  assert.deepEqual(berth.landing.vessel.heading,[0,0,-1]);
  assert.equal(berth.landing.vessel.board.visible,true);
  assert(berth.landing.vessel.board.amount>.999);
  assertNear(berth.landing.vessel.board.toeGapM,0,.0005);
  assert(distance(sequence[0].landing.position,berth.landing.position)>.1);
  assertCrossing(sequence[0],berth);
}

function assertCrossing(start,berth) {
  const front=berth.landing.pocket?.opening.front;
  assert(Number.isFinite(front));
  assert(start.landing.position[2]>front);
  assert(berth.landing.position[2]<front);
}

async function layout(page) {
  const result=await page.evaluate(()=>{
    const rectangle=el=>{const {x,y,width,height}=el.getBoundingClientRect();return {x,y,width,height};};
    const stage=rectangle(document.getElementById('viewport'));
    const rail=rectangle(document.getElementById('control-rail'));
    const divider=rectangle(document.querySelector('#app > .view-splitter'));
    return {stage,rail,divider,screen:[innerWidth,innerHeight],
      document:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],scroll:[scrollX,scrollY]};
  });
  assert(result.stage.width>=100&&result.rail.width>=125);
  assert(result.stage.x+result.stage.width<=result.divider.x+2);
  assert(result.divider.x+result.divider.width<=result.rail.x+2);
  assert(result.document[0]<=result.screen[0]+1);
  assert.deepEqual(result.scroll,[0,0]);
  return result;
}

function dragPoints(rect,dx,dy) {
  return {x:rect.x+rect.width*.51,y:rect.y+rect.height*.48,dx,dy};
}
async function mouseDrag(page,{x,y,dx,dy}) {
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:5});
  await page.mouse.up();
}
async function nativeTouchDrag(session,{x,y,dx,dy}) {
  const point=(xx,yy)=>[{x:xx,y:yy,id:1,radiusX:3,radiusY:3}];
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:point(x,y)});
  for(let i=1;i<=5;i++)await session.send('Input.dispatchTouchEvent',{
    type:'touchMove',touchPoints:point(x+dx*i/5,y+dy*i/5),
  });
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}

async function observeCapture(session) {
  const frames=[];
  const acknowledgements=new Set();
  const handler=event=>{
    if(Number.isFinite(event.metadata.timestamp)&&frames.length<4500)
      frames.push({epochMs:event.metadata.timestamp*1000,bytes:Buffer.from(event.data,'base64')});
    const ack=session.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
    acknowledgements.add(ack);
    void ack.finally(()=>acknowledgements.delete(ack));
  };
  session.on('Page.screencastFrame',handler);
  await session.send('Page.startScreencast',{format:'jpeg',quality:76,everyNthFrame:1,maxWidth:1200,maxHeight:760});
  return {frames,async finish(){
    await session.send('Page.stopScreencast');
    await Promise.all(acknowledgements);
    session.off('Page.screencastFrame',handler);
  }};
}

async function beginFrameJournal(page) {
  await page.evaluate(()=>{
    const journal={active:true,frames:[]};
    window.__fullLandingProof=journal;
    function frame() {
      if(!journal.active)return;
      const {landing,scenePosition}=window.ant021Review.snapshot();
      journal.frames.push({browserTime:performance.timeOrigin+performance.now(),landing,scenePosition});
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

async function endFrameJournal(page) {
  return page.evaluate(()=>{
    window.__fullLandingProof.active=false;
    return window.__fullLandingProof.frames;
  });
}

async function saveCapture(frames, footageStem) {
  const chosen=frames.filter((frame,i)=>!i||frame.epochMs>frames[i-1].epochMs+2);
  assert(chosen.length>=5,`Only ${chosen.length} native browser frames were available for the landing capture`);
  const frameTimes=chosen.map(({epochMs})=>epochMs-chosen[0].epochMs);
  const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'ant021-full-landing-'));
  try {
    await Promise.all(chosen.map(({bytes},i)=>fs.writeFile(path.join(scratch,`${i}.jpg`),bytes)));
    const fileList=chosen.map((_,i)=>`file '${i}.jpg'\nduration ${((frameTimes[i+1]-frameTimes[i])||80)/1000}\n`).join('')+
      `file '${chosen.length-1}.jpg'\n`;
    await fs.writeFile(path.join(scratch,'capture.ffconcat'),'ffconcat version 1.0\n'+fileList);
    const file=path.join(out,`${footageStem}.mp4`);
    const result=spawnSync(process.env.FFMPEG || 'ffmpeg',['-v','error','-y','-f','concat','-safe','0',
      '-i','capture.ffconcat','-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-fps_mode','vfr',
      '-c:v','libx264','-threads','2','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',file],
      {cwd:scratch,encoding:'utf8'});
    assert.equal(result.status,0,result.stderr||'FFmpeg was unavailable');
    return {file:path.basename(file),sha256:sha(await fs.readFile(file)),nativeFrames:chosen.length,
      nativeFrameTimesMs:frameTimes,maxGapMs:Math.max(...frameTimes.slice(1).map((t,i)=>t-frameTimes[i])),
      startStill:`${footageStem}-start.jpg`,endStill:`${footageStem}-berthed.jpg`,
      timebase:'Actual browser screencast timestamps; no interpolation or reconstructed pose'};
  } finally {await fs.rm(scratch,{recursive:true,force:true});}
}

async function still(session,name) {
  const {data}=await session.send('Page.captureScreenshot',{format:'jpeg',quality:85,fromSurface:true,optimizeForSpeed:true});
  await fs.writeFile(path.join(out,name+'.jpg'),Buffer.from(data,'base64'));
}

async function afterPaint(page) {
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}

async function open(browser,phone,issues) {
  const dpr=Number(process.env.ANT021_LANDING_DPR || (phone ? .44 : .30));
  const page=await browser.newPage(phone?{...devices['Pixel 7'],viewport:{width:390,height:664},deviceScaleFactor:dpr}
    :{viewport:{width:1120,height:740},deviceScaleFactor:dpr});
  const hashes={};
  const bodies=[];
  page.on('pageerror',error=>issues.push(error.message));
  page.on('request',request=>{const target=new URL(request.url());if(target.protocol.startsWith('http')&&target.origin!==origin.origin)
    issues.push(`Unexpected external request ${target.origin}`);});
  page.on('response',response=>{
    const pathname=new URL(response.url()).pathname;
    if(response.status()>=400&&pathname!='/favicon.ico')issues.push(`${response.status()} ${pathname}`);
    const name=pathname==='/'?'index.html':pathname.split('/').at(-1);
    if(response.ok()&&runtimeFiles.has(name))bodies.push(response.body().then(bytes=>{hashes[name]=sha(bytes);}));
  });
  await page.goto(origin.href,{waitUntil:'domcontentloaded'});
  await wait(page,()=>window.ant021Review?.snapshot().loaded&&window.ant021Review.snapshot().landing ||
    document.querySelector('#status-dot.error'), null, attemptLimit);
  assert.equal(await page.evaluate(()=>window.ant021Review?.snapshot().loaded),true,
    await page.locator('#loading-progress').textContent());
  await wait(page,()=>window.ant021Review.snapshot().frontFilm.applied);
  const session=await page.context().newCDPSession(page);
  if(phone)await session.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await Promise.all(bodies);
  assert.equal(Object.keys(hashes).length,runtimeFiles.size);
  return {page,session,hashes,dpr};
}

async function checkAddressedLight(page) {
  await click(page,'[data-review-tab="light"]');
  await page.locator('#room-light-target').selectOption('ICE-NODE');
  const lightAddress=page.locator('#room-light-address');
  await lightAddress.fill('F-09-02');
  const before=await page.evaluate(()=>window.ant021Review.snapshot().roomLighting);
  await page.locator('#room-light-colour').evaluate(input=>{
    input.value='#dc7140';
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await wait(page,()=>window.ant021Review.snapshot().roomLighting.iceNodeOverrides['F-09-02']?.colour==='#dc7140');
  const after=await page.evaluate(()=>{const {roomLighting,ice}=window.ant021Review.snapshot();
    return {roomLighting,cueLights:ice.cueLights};});
  assert.equal(after.roomLighting.iceNodeCount,800);
  assert.equal(after.roomLighting.selectedIceAddress,'F-09-02');
  assert.deepEqual(Object.keys(after.roomLighting.iceNodeOverrides),['F-09-02']);
  assert.deepEqual(after.roomLighting.fixtures,before.fixtures);
  assert(after.cueLights.some(light=>light.id==='F-09-02'&&light.colour==='#dc7140'));
  assert(!after.cueLights.some(light=>light.id==='F-09-01'&&light.colour==='#dc7140'));
  return {addresses:after.roomLighting.iceNodeCount,updated:after.roomLighting.iceNodeOverrides,
    actualCue:after.cueLights.find(light=>light.id==='F-09-02'),neighbourStayedSeparate:true};
}

async function verifyPhone(browser,report,errors) {
  const {page:touch,session:touchSession,hashes:touchHashes,dpr:touchDpr}=await open(browser,true,errors);
  console.log('Complete phone room loaded');
  const mobileApproach=await sample(touch);
  assertField(mobileApproach);
  const mobileLayout=await layout(touch);
  await click(touch,controls.tab,true);
  await touch.locator(controls.bay).selectOption('B');
  await click(touch,controls.reset,true);
  await click(touch,controls.focus,true);
  const touchBase=await sample(touch);
  const touchIce=await exactIce(touch);
  assert.equal(touchBase.landing.bay,'B');
  intactProof(touchIce);
  await click(touch,controls.approach,true);
  await wait(touch,()=>window.ant021Review.snapshot().landing.progress>.1,null,attemptLimit);
  const touchBeforeDrag=await sample(touch);
  await nativeTouchDrag(touchSession,dragPoints(await box(touch,'#viewport'),21,13));
  const touchMoved=await sample(touch);
  assert(distance(touchBeforeDrag.scenePosition,touchMoved.scenePosition)>.005);
  await wait(touch,()=>{const {progress,board}=window.ant021Review.snapshot().landing;return progress>=1-1e-6&&board>=1-1e-6;},null,attemptLimit);
  const touchBerth=await sample(touch);
  assertField(touchBerth);
  assertCrossing(touchBase,touchBerth);
  assert.equal(touchBerth.front,touchBase.front);
  const touchField=verifyIce(touchIce,await exactIce(touch),'B');
  await touch.setViewportSize({width:664,height:390});
  const mobileLandscape=await layout(touch);
  assert.equal(mobileLandscape.screen[0],664);
  await click(touch,controls.reverse,true);
  await wait(touch,()=>window.ant021Review.snapshot().landing.progress<.77);
  const touchReturned=await sample(touch);
  assertNear(touchReturned.landing.board,0);
  await click(touch,controls.reset,true);
  await wait(touch,()=>window.ant021Review.snapshot().landing.progress===0);
  const touchReset=await sample(touch);
  verifyRest(touchIce,await exactIce(touch));
  assertField(touchReset);

  report.phone={runtimeSha256:touchHashes,dpr:touchDpr,layout:mobileLayout,landscape:mobileLandscape,field:touchField,touchBase,touchBeforeDrag,touchMoved,
    touchBerth,touchReturned,touchReset};
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({desktop:report.desktop?.field??null,touch:touchField,renderer:report.renderer,verified:true}));
  if(process.env.ANT021_LANDING_STILLS==='1')await still(touchSession,'bay-b-touch-room');
  await touch.close();
}

async function main() {
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
  const errors=[];
  try {
    if(process.env.ANT021_LANDING_ONLY==='phone'){
      const existing=await fs.readFile(path.join(out,'receipt.json'),'utf8').then(JSON.parse).catch(()=>({}));
      const report={scope:'Exact integrated room, visible controls and Chromium native touch dispatch with Pixel 7 emulation.',
        browser:browser.version(),...existing,errors};
      await verifyPhone(browser,report,errors);
      return;
    }
    const {page,session,hashes,dpr}=await open(browser,false,errors);
    console.log('Complete desktop room loaded');
    const approved=await page.request.get(new URL('media/'+APPROVED,origin).href);
    assert.equal(approved.status(),200);
    assert.equal(sha(await approved.body()),approvedSha);
    const room=await sample(page);
    assertField(room);
    const rect=await layout(page);
    await click(page,controls.tab);
    const options=await page.locator(controls.bay).evaluate(select=>[...select.options].map(option=>option.value));
    assert.deepEqual(options,BAY_IDS);
    await page.locator(controls.bay).selectOption('F');
    await click(page,controls.reset);
    await wait(page,()=>window.ant021Review.snapshot().landing.progress===0);
    const base=await sample(page);
    const baseIce=await exactIce(page);
    assertField(base);
    assert.equal(base.landing.bay,'F');
    intactProof(baseIce);
    await click(page,controls.focus);
    await settledCamera(page);
    const footageStem='bay-f-continuous-landing';
    const capture=process.env.ANT021_LANDING_NO_VIDEO ? null : await observeCapture(session);
    if(capture)await still(session,`${footageStem}-start`);
    await beginFrameJournal(page);
    const captureStart=await sample(page);
    await click(page,controls.approach);
    console.log('Bay F moving');
    let arrivalError;
    try{
      await wait(page,()=>{const {progress,board}=window.ant021Review.snapshot().landing;
        return progress>=1-1e-6&&board>=1-1e-6;},null,attemptLimit);
    }catch(error){arrivalError=error.message;}
    const berthed=await sample(page);
    const progression=[captureStart,...await endFrameJournal(page),berthed];
    const activeFrames=progression.filter(row=>row.landing.progress>.05&&row.landing.progress<.95).length;
    console.log('Bay F intermediate frames',activeFrames);
    if(arrivalError||(!activeFrames&&capture))await fs.writeFile(path.join(out,'attempt-partial.json'),
      JSON.stringify({hashes,dpr,progression,nativeFrames:capture?.frames.length},null,2)+'\n');
    assert(!arrivalError,arrivalError);
    assertField(berthed);
    assert.equal(berthed.front,base.front);
    const field=verifyIce(baseIce,await exactIce(page),'F');
    console.log('Bay F reached berth',JSON.stringify(field));
    const renderer=await page.evaluate(()=>{const gl=document.querySelector('#viewport').getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);});
    const report={scope:'Exact integrated room, visible controls and real browser mouse and native touch dispatch. Touch is Chromium Pixel 7 emulation.',
      renderer,browser:browser.version(),approvedFilmSha256:approvedSha,errors,desktop:{runtimeSha256:hashes,dpr,layout:rect,field,base,
        berthed,progression,activeFrames}};
    if(process.env.ANT021_LANDING_ONLY==='capture'){
      const prior=await fs.readFile(path.join(out,'receipt.json'),'utf8').then(JSON.parse).catch(()=>null);
      const exact=[...runtimeFiles].every(name=>prior?.desktop?.runtimeSha256[name]===hashes[name]);
      if(exact)report.desktop={...prior.desktop,...report.desktop};
      else if(prior?.desktop)report.desktopPriorRuntime=prior.desktop;
      if(prior?.desktopPriorRuntime)report.desktopPriorRuntime=prior.desktopPriorRuntime;
      if(prior?.phone)report.phone=prior.phone;
    }
    await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(report,null,2)+'\n');
    assertBoardSequence(progression,berthed);
    if(capture){
      await afterPaint(page);
      await still(session,`${footageStem}-berthed`);
      await capture.finish();
      report.crossingVideo=await saveCapture(capture.frames,footageStem);
      await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(report,null,2)+'\n');
      console.log('Continuous Bay F playback saved');
    }
    if(process.env.ANT021_LANDING_ONLY==='capture')return;
    const selectedLayout=await layout(page);
    await mouseDrag(page,dragPoints(await box(page,'#viewport'),41,17));
    const cameraMoved=await sample(page);
    assert(distance(berthed.scenePosition,cameraMoved.scenePosition)>.005);
    const selectedCamera=await settledCamera(page);
    await mouseDrag(page,dragPoints(selectedLayout.divider,-36,0));
    await wait(page,old=>Math.abs(document.querySelector('#control-rail').getBoundingClientRect().width-old)>10,selectedLayout.rail.width);
    const resized=await sample(page);
    assert(distance(selectedCamera,resized.scenePosition)<.02);
    const resizedLayout=await layout(page);
    await click(page,controls.reverse);
    await wait(page,()=>window.ant021Review.snapshot().landing.progress<.75);
    const backing=await sample(page);
    assert(distance(backing.scenePosition,resized.scenePosition)<.02);
    assertNear(backing.landing.board,0);
    await click(page,controls.hold);
    const held=await sample(page);
    await page.waitForTimeout(300);
    const heldLater=await sample(page);
    assertNear(held.landing.progress,heldLater.landing.progress);
    await click(page,controls.reset);
    await wait(page,()=>window.ant021Review.snapshot().landing.progress===0);
    const reset=await sample(page);
    assertField(reset);
    verifyRest(baseIce,await exactIce(page));
    const addressedLight=await checkAddressedLight(page);
    Object.assign(report.desktop,{resizedLayout,addressedLight,cameraMoved,selectedCamera,held,heldLater,backing,reset});
    assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(report,null,2)+'\n');
    console.log('Desktop controls, isolation and addressed light passed');
    await page.close();

    if(process.env.ANT021_LANDING_ONLY==='desktop')return;

    await verifyPhone(browser,report,errors);
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
