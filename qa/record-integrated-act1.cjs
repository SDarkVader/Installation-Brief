/* One live, real-time Chromium run. Requires Node 22+, Chromium and FFmpeg. */
const assert = require('node:assert/strict');
const {spawn, spawnSync, execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {once} = require('node:events');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {Readable} = require('node:stream');
const {pipeline} = require('node:stream/promises');
const {pathToFileURL} = require('node:url');

const root = path.resolve(__dirname,'..');
const site = path.resolve(process.env.ACT1_SOURCE || path.join(root,'dist'));
const pilot = process.env.ACT1_PILOT === '1';
const duration = Number(process.env.ACT1_SECONDS || (pilot ? 15 : 184));
const clockOriginSeconds = Number(process.env.ACT1_PILOT_START || 0);
const deliveryFps = Number(process.env.ACT1_FPS || 30);
const nativeByteLimit = 4 * 1024 * 1024 * 1024;
const nativeFrameLimit = 30000;
const nativePendingLimit = 96;
const jpegQuality = Number(process.env.ACT1_JPEG_QUALITY || 70);
const renderDpr = Number(process.env.ACT1_DPR || .45);
assert.ok(pilot ? duration >= 8 && duration <= 60 : duration >= 182 && duration <= 190);
assert.ok(pilot ? Number.isInteger(clockOriginSeconds)&&clockOriginSeconds>=0&&clockOriginSeconds<=1100 : clockOriginSeconds===0);
assert.ok(Number.isInteger(deliveryFps) && deliveryFps >= 8 && deliveryFps <= 30);
assert.ok(Number.isInteger(jpegQuality) && jpegQuality >= 55 && jpegQuality <= 85);
assert.ok(Number.isFinite(renderDpr) && renderDpr >= .3 && renderDpr <= 1);
const viewport = {width:1280,height:820};
const out = path.resolve(process.env.ACT1_OUT || path.join(root,'qa',`act1-${pilot?'pilot':'live'}-${new Date().toISOString().replace(/[:.]/g,'-')}`));
const chromePath = process.env.CHROMIUM || (process.platform === 'win32' ?
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/chromium');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const ffprobe = process.env.FFPROBE || 'ffprobe';
const digest = data => createHash('sha256').update(data).digest('hex');
const now = () => performance.timeOrigin + performance.now();
const delay = ms => new Promise(resolve => setTimeout(resolve,Math.max(0,ms)));
const sleepUntil = epoch => delay(epoch - now());
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css',
  '.json':'application/json','.glb':'model/gltf-binary','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg',
  '.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.md':'text/plain; charset=utf-8'};

const standardSchedule = [
  [0.5,'[data-review-tab="view"]','Open visitor views'], [2,'#cam-arrival','Guided arrival'],
  [20,'#cam-island','Stop at central island'], [45,'#cam-west','See West wall lighting'], [96,'#cam-visitor','Return to standing view'],
  [119,'[data-review-tab="media"]','Open films and archive'], [120.3,'.bay-btn[data-bay="E"]','Select Bay E'],
  [121.2,'#btn-zone-event','Visitor triggers Bay E local event'], [154,'[data-review-tab="view"]','Open visitor views'],
  [155,'#cam-east','See East wall lighting'], [171,'#cam-visitor','Return for phase handoff'],
];

async function poll(read,limit,label) {
  const end = now() + limit;
  while (now() < end) {
    const value = await read();
    if (value) return value;
    await delay(100);
  }
  throw Error(`Timeout while waiting for ${label}`);
}

async function serve(req,res) {
  if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405).end(); return;}
  const pathname = decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  if (pathname === '/favicon.ico') {res.writeHead(204).end(); return;}
  const file=path.resolve(site,pathname==='/'?'index.html':pathname.slice(1));
  if (!file.startsWith(site + path.sep)) {res.writeHead(404).end(); return;}
  const info=await fsp.stat(file);
  if (!info.isFile()) {res.writeHead(404).end(); return;}
  const range=/^bytes=(\d+)-(\d+)?$/.exec(req.headers.range || '');
  const start=range?Number(range[1]):0;
  const end=range?.[2]?Math.min(info.size-1,Number(range[2])):info.size-1;
  if (range && (start>=info.size || start>end)) {res.writeHead(416,{'Content-Range':`bytes */${info.size}`}).end();return;}
  const headers={'Accept-Ranges':'bytes','Cache-Control':'no-store','Content-Length':range?end-start+1:info.size,
    'Content-Type':mime[path.extname(file)] || 'application/octet-stream'};
  if (range) headers['Content-Range']=`bytes ${start}-${end}/${info.size}`;
  res.writeHead(range?206:200,headers);
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(file,range?{start,end}:{}).pipe(res);
}

async function openCDP(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve,reject) => {
    socket.addEventListener('open',resolve,{once:true});
    socket.addEventListener('error',reject,{once:true});
  });
  let id=0;
  const pending=new Map(), handlers=new Map();
  socket.addEventListener('message',event => {
    const msg=JSON.parse(event.data);
    if (msg.id) {
      const job=pending.get(msg.id);
      if (!job) return;
      pending.delete(msg.id);
      clearTimeout(job.timeout);
      if (msg.error) job.reject(Error(`${job.method}: ${msg.error.message}`));
      else job.resolve(msg.result);
    } else handlers.get(msg.method)?.(msg.params);
  });
  socket.addEventListener('close',() => {
    for (const job of pending.values()) {clearTimeout(job.timeout);job.reject(Error(`Closed CDP: ${job.method}`));}
    pending.clear();
  });
  return {
    close:()=>socket.close(), on:(event,handler)=>handlers.set(event,handler),
    send(method,params={}) {
      return new Promise((resolve,reject)=>{
        if (socket.readyState !== WebSocket.OPEN) {reject(Error(`CDP unavailable: ${method}`));return;}
        const request=++id;
        const timeout=setTimeout(()=>{pending.delete(request);reject(Error(`CDP timed out: ${method}`));},45000);
        pending.set(request,{resolve,reject,timeout,method});
        socket.send(JSON.stringify({id:request,method,params}));
      });
    },
  };
}

function pageActions(cdp) {
  async function evaluate(fn,...params) {
    const {result,exceptionDetails}=await cdp.send('Runtime.evaluate',{
      expression:`(${fn})(${params.map(value=>JSON.stringify(value)).join(',')})`,returnByValue:true,awaitPromise:true,
    });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  async function click(selector,maxDelay=10000) {
    const point=await poll(()=>evaluate(selector=>{
      const control=document.querySelector(selector);
      if (!control || control.disabled) return null;
      control.scrollIntoView({block:'center',inline:'nearest'});
      const box=control.getBoundingClientRect(),x=box.x+box.width/2,y=box.y+box.height/2;
      return control.contains(document.elementFromPoint(x,y))?{x,y}:null;
    },selector),maxDelay,selector);
    await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
    await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
  }
  return {evaluate,click};
}

function compactSample(releaseIds) {
  const app=window.ant021Review.snapshot(), view=window.__ant021CaptureObserver.status();
  const {ice,led,sea}=app;
  const contact=app.waterEntry ?? app.calving ?? app.releases ?? null;
  return {
    browserEpochMs:performance.timeOrigin+performance.now(),frame:view.lastFrame,transport:view.transport,
    frameNotes:window.__ant021CaptureObserver.drainFrames(),
    mediaFrames:window.__ant021CaptureObserver.drainMediaFrames(),
    show:app.show,cueFrame:app.cueFrame,preset:app.preset,pose:app.scenePosition,records:app.records,coast:app.coast,sea,
    water:app.water,frontFilm:app.frontFilm,media:app.media,frontWrites:view.frontProgrammaticWrites,audio:view.audio,
    ice:ice&&{movedCount:ice.movedCount,cellCount:ice.cellCount,solo:ice.solo,axis:ice.axis,rotation:ice.rotation,
      cueLights:contact?ice.cueLights:[],waterEntryCapIds:ice.waterEntryCapIds,
      movedIds:contact?ice.cells.filter(cell=>Math.abs(cell.offset)>.0001).map(cell=>cell.id):[],
      waterEntryCaps:contact?ice.cells.filter(cell=>releaseIds.includes(cell.id)):[]},
    led:led&&{effective:led.effective,showPhase:led.showPhase,fixtureBindings:led.fixtureBindings},
    vessel:app.vessel??app.ship??null,calving:contact,westLight:app.westLight??null,
    releaseVertices:contact?releaseIds.map(id=>window.ant021Review.iceProof(id)?.[0]):[],
    caption:document.querySelector('#caption-text').textContent.trim(), story:document.querySelector('#show-story')?.textContent.trim(),
  };
}

async function beginAudio(page) {
  return page.evaluate(async ()=>{
    const stream=window.__ant021CaptureObserver.audioStream();
    if (!stream?.getAudioTracks().length) throw Error('Missing actual review Web Audio stream');
    const recorder=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:128000});
    const chunks=[];
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    await new Promise(resolve=>{recorder.onstart=resolve;recorder.start(1000);});
    const started=performance.timeOrigin+performance.now();
    window.__ant021RecordedAudio={recorder,chunks,started};
    return started;
  });
}

async function finishAudio(page) {
  return page.evaluate(async ()=>{
    const {recorder,chunks,started}=window.__ant021RecordedAudio;
    await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop();});
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;
      reader.readAsDataURL(new Blob(chunks,{type:recorder.mimeType}));
    });
    return {started,data,ended:performance.timeOrigin+performance.now()};
  });
}

function frameMap(frames,startEpoch) {
  let chosen=-1;
  return Array.from({length:duration*deliveryFps},(_,index)=>{
    const seconds=index/deliveryFps;
    const target=startEpoch+seconds*1000;
    while (chosen+1<frames.length&&frames[chosen+1].epochMs<=target) chosen++;
    assert.ok(chosen>=0,'No native frame before movie start');
    return {seconds,nativeIndex:chosen,epochMs:frames[chosen].epochMs,ageMs:target-frames[chosen].epochMs};
  });
}

async function encode(frames, mapping, scratch, audio, start) {
  const audioFile=path.join(scratch,'mix.webm');
  const output=path.join(out,'ANT-021_Act1_Live.mp4');
  const file=Buffer.from(audio.data,'base64');
  assert.ok(file.length>4096,'Captured mix contains no meaningful packets');
  await fsp.writeFile(audioFile,file);
  const delta=(audio.started-start)/1000;
  assert.ok(delta<=.35 && delta>=-12,`Audio origin outside pre-roll: ${delta}`);
  const sync=delta<=0?`atrim=start=${(-delta).toFixed(6)},asetpts=PTS-STARTPTS,apad`:`adelay=${Math.round(delta*1000)}:all=1,apad`;
  const stderr=fs.openSync(path.join(out,'ffmpeg.log'),'w');
  const process=spawn(ffmpeg,['-hide_banner','-loglevel','warning','-threads','1','-f','image2pipe','-vcodec','mjpeg',
    '-framerate',String(deliveryFps),'-i','pipe:0','-i',audioFile,'-t',String(duration),'-af',sync,'-c:v','libx264',
    '-threads','2','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart',output],
    {stdio:['pipe','ignore',stderr]});
  fs.closeSync(stderr);
  const complete=once(process,'exit');
  await pipeline(Readable.from((async function*(){let prior=-1,bytes;for(const row of mapping){
    if(row.nativeIndex!==prior){prior=row.nativeIndex;bytes=await fsp.readFile(frames[prior].file);} yield bytes;
  }})()),process.stdin);
  const [code]=await complete;
  assert.equal(code,0,'FFmpeg encode failed');
  execFileSync(ffmpeg,['-v','error','-xerror','-threads','1','-i',output,'-f','null','-']);
  const probe=JSON.parse(execFileSync(ffprobe,['-v','error','-show_streams','-show_format','-of','json',output],{encoding:'utf8'}));
  const levels=spawnSync(ffmpeg,['-hide_banner','-i',output,'-vn','-af','volumedetect','-f','null','-'],{encoding:'utf8'});
  const difference=spawnSync(ffmpeg,['-hide_banner','-i',output,'-vn','-af','pan=mono|c0=c0-c1,volumedetect','-f','null','-'],{encoding:'utf8'});
  assert.equal(levels.status,0,'Sound measurement failed');
  assert.equal(difference.status,0,'Stereo difference measurement failed');
  const meanVolumeDb=Number(/mean_volume: (-?[\d.]+) dB/.exec(levels.stderr)?.[1]);
  const channelDifferenceDb=Number(/mean_volume: (-?[\d.]+) dB/.exec(difference.stderr)?.[1]);
  const stats = await fsp.stat(output);
  const audioTrack=probe.streams.find(stream=>stream.codec_type==='audio');
  return {file:path.basename(output),sha256:digest(await fsp.readFile(output)),bytes:stats.size,containerSeconds:Number(probe.format.duration),
    width:probe.streams[0].width,height:probe.streams[0].height,audioChannels:audioTrack?.channels,audioEpochOffsetSeconds:delta,
    meanVolumeDb:Number.isFinite(meanVolumeDb)?meanVolumeDb:null,
    channelDifferenceDb:Number.isFinite(channelDifferenceDb)?channelDifferenceDb:null};
}

async function mediaHashes() {
  const identities={};
  for(const name of ['app.js','index.html','style.css','review-sound.js','articulated-sea.js','vertical-cells.js','led-controls.js',
    'trust-show-records.js','act1-vessel.js','act1-calving.js','act1-water-entry.js','west-light-balance.js','media-import.js','ice-performance.js',
    'ant021-model.00.bin','ant021-model.01.bin','media/ANT-021_Approved_Panorama_Slower_Approach.mp4']) {
    const data=await fsp.readFile(path.join(site,name)).catch(error=>{
      if(error.code==='ENOENT'&&['act1-vessel.js','act1-calving.js','west-light-balance.js'].includes(name))return null;
      throw error;
    });
    if(!data)continue;
    identities[name]={bytes:data.length,sha256:digest(data)};
  }
  return identities;
}

function coverage(samples,start,mapping,frames,releaseScore) {
  const live=samples.filter(row=>row.browserEpochMs>=start && row.browserEpochMs<=start+duration*1000+400);
  assert.ok(live.length>3,'Too few in-run samples');
  const expectedSeeks=clockOriginSeconds?1:0;
  const clean=live.every((row,index)=>row.show.running&&row.show.rate===1&&row.show.startCount===1&&row.show.seekCount===expectedSeeks&&
    (index===0 || row.show.seconds>=live[index-1].show.seconds));
  const last=live.at(-1);
  const errors=live.map(row=>Math.abs(row.show.seconds-clockOriginSeconds-(row.browserEpochMs-start)/1000));
  const maxNativeGap=frames.slice(1).reduce((max,frame,i)=>Math.max(max,frame.epochMs-frames[i].epochMs),0);
  const circular=(value,period)=>((value+period/2)%period+period)%period-period/2;
  const phase=live.filter(row=>row.frontFilm?.duration && row.frontFilm.applied).map(row=>{
    const duration=row.frontFilm.duration;
    const expected=row.frontFilm.transport?.expected ?? row.frontFilm.expected ?? row.show.seconds % duration;
    return circular(row.frontFilm.time - expected,duration);
  });
  const abs=phase.map(Math.abs).sort((a,b)=>a-b);
  const simultaneous=live.filter(row=>row.frame?.views && ['front','rear','visitor'].every(key=>row.frame.views[key]?.width>200));
  const eSamples=live.filter(row=>row.show.seconds>=120.5 && row.show.seconds<127.8 && Math.abs(row.coast?.E?.lift||0)>.002);
  const globalLift=live.find(row=>row.show.seconds<30 && row.ice?.movedCount>100);
  const seam=live.filter(row=>row.vessel?.available&&row.vessel.frontFraction>0&&row.vessel.rearFraction>0)
    .sort((a,b)=>Math.abs(a.show.seconds-66)-Math.abs(b.show.seconds-66))[0];
  const berth=live.find(row=>row.vessel?.stage==='berthed'&&row.vessel?.rearVisible);
  const releases=releaseScore.map(({id,second:time,colour})=>{
    const current=live.filter(row=>row.show.seconds>=time&&row.show.seconds<time+4&&row.calving?.waterPulse>0).find(row=>
      row.releaseVertices.some(part=>part?.[0]===id&&part[2]<-.01)&&row.calving.lights?.some(light=>light.id===id));
    return {id,time,colour,verified:Boolean(current),measuredSecond:current?.show.seconds??null,caption:current?.caption??null,
      vertexProbe:current?.releaseVertices.find(part=>part?.[0]===id)??null,
      waterPulse:current?.calving.waterPulse??null};
  });
  return {
    sampleCount:live.length,presentationDuration:duration,realOneTimes:clean&&last.show.seconds>=clockOriginSeconds+duration-.8,
    finalPhase:last.show.phase,finalShowSeconds:last.show.seconds,maxSampleClockErrorSeconds:Math.max(...errors),
    nativeFrames:frames.length,nativeFramesPerSecond:frames.length/duration,maxNativeFrameGapMs:maxNativeGap,
    maxPresentedFrameAgeMs:Math.max(...mapping.map(row=>row.ageMs)),sameSceneSamples:simultaneous.length,
    transport:last.transport,approvedPicturePhase:{sampleCount:phase.length,p95AbsSeconds:abs[Math.floor(.95*(abs.length-1))]??null,
      maxAbsSeconds:abs.at(-1)??null,firstProgrammaticWrites:live[0].frontWrites,lastProgrammaticWrites:last.frontWrites},
    archiveBaysSeen:[...new Set(live.flatMap(row=>Object.entries(row.records||{}).filter(([,id])=>id).map(([bay])=>bay)))].sort(),
    visitorE:eSamples.length>0?{time:eSamples[0].show.seconds,lift:eSamples[0].coast.E.lift,
      otherBaysStationary:eSamples.every(row=>Object.entries(row.coast).every(([bay,next])=>bay==='E'||Math.abs(next.lift)<.00001))}:null,
    globalLift:globalLift?.show.seconds??null,shipObserved:Boolean(berth),releaseDataObserved:releases.every(item=>item.verified),
    vessel:{seam:seam?.vessel??null,berth:berth?.vessel??null,normalFrontOverlay:live.some(row=>row.vessel?.normalFrontOverlay)},
    releases,otherCellsHeldDuringCalving:live.filter(row=>row.calving?.lights?.length).every(row=>
      row.ice?.movedIds?.every(id=>releaseScore.some(release=>release.id===id))),
  };
}

async function main() {
  await fsp.mkdir(path.dirname(out),{recursive:true});
  await fsp.mkdir(out);
  const scratch=await fsp.mkdtemp(path.join(os.tmpdir(),'ant021-integrated-'));
  const profile=path.join(scratch,'profile');
  const source=await mediaHashes();
  const {ACT1_WATER_RELEASES:releaseScore,ACT1_WATER_CAP:waterCap}=await import(pathToFileURL(path.join(site,'act1-water-entry.js')).href);
  const {auditPresentation}=await import('./audit-act1-take.mjs');
  let gitCommit;
  try {gitCommit=execFileSync('git',['-C',site,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();} catch {/* file hashes remain authoritative */}
  const report={pilot,duration,clockOriginSeconds,deliveryFps,viewport,renderDpr,jpegQuality,source,gitCommit:gitCommit??null,platform:process.platform,
    nativeByteLimit,nativeFrameLimit,nativePendingLimit,releaseScore,waterCap,errors:[],actions:[],failures:[]};
  const saveReport=()=>fsp.writeFile(path.join(out,'receipt.json'),JSON.stringify(report,null,2)+'\n');
  const journal=async(name,rows)=>fsp.writeFile(path.join(out,name),rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
  const frames=[],samples=[],composites=[],presentations=[],acks=new Set(),nativeWrites=new Set();
  const server=http.createServer((req,res)=>serve(req,res).catch(error=>{if(!res.headersSent)res.writeHead(error.code==='ENOENT'?404:500);res.end();}));
  let chrome,cdp,timer,sampleWork=null,recording=false,storedBytes=0;
  let captureStart=null,pendingNative=null,storedFrames=0;
  // Keep every native timestamp, while writing only JPEGs selected by the declared delivery grid.
  function storeNative(pending,nextEpochMs=Infinity) {
    if (!pending) return;
    if (captureStart!==null) {
      let firstTick=Math.max(0,Math.floor((pending.row.epochMs-captureStart)*deliveryFps/1000));
      if(captureStart+firstTick/deliveryFps*1000<pending.row.epochMs)firstTick++;
      const target=captureStart+firstTick/deliveryFps*1000;
      if (firstTick>=duration*deliveryFps || target>=nextEpochMs) return;
    }
    const data=Buffer.from(pending.encoded,'base64');
    if (storedBytes+data.length>nativeByteLimit||nativeWrites.size>=nativePendingLimit) {
      recording=false;report.errors.push('Native capture exceeded the bounded storage or write queue');return;
    }
    const file=path.join(scratch,`frame-${String(storedFrames++).padStart(6,'0')}.jpg`);
    Object.assign(pending.row,{file,bytes:data.length,sha256:digest(data)});
    const write=fsp.writeFile(file,data).catch(error=>{recording=false;report.errors.push(String(error));});
    nativeWrites.add(write);void write.finally(()=>nativeWrites.delete(write));
    storedBytes+=data.length;
  }
  try {
    const free=await fsp.statfs(scratch).catch(()=>null);
    if(free) {
      report.freeBytesBeforeCapture=free.bavail*free.bsize;
      assert.ok(report.freeBytesBeforeCapture>=nativeByteLimit+256*1024*1024,'Insufficient scratch disk for bounded native recording');
    }
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const origin=`http://127.0.0.1:${server.address().port}`;
    const flags=['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--no-first-run',
      `--window-size=${viewport.width},${viewport.height}`,'--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'];
    if(process.platform==='linux')flags.push('--no-sandbox','--disable-dev-shm-usage');
    if(process.platform==='win32')flags.push('--use-gl=angle','--use-angle=d3d11');
    if(process.env.ACT1_SWIFTSHADER==='1')flags.push('--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader');
    chrome=spawn(chromePath,[...flags,'about:blank'],{stdio:'ignore',windowsHide:true});
    let launchError;chrome.on('error',error=>{launchError=error;});
    const port=await poll(async()=>{if(launchError)throw launchError;return fsp.readFile(path.join(profile,'DevToolsActivePort'),'utf8').then(s=>Number(s.split('\n')[0]),()=>0);},15000,'DevTools port');
    const target=await fetch(`http://127.0.0.1:${port}/json/list`).then(res=>res.json()).then(rows=>rows.find(row=>row.type==='page'));
    cdp=await openCDP(target.webSocketDebuggerUrl);
    cdp.on('Runtime.exceptionThrown',({exceptionDetails:e})=>report.errors.push(e.exception?.description||e.text));
    cdp.on('Network.responseReceived',({response})=>{if(response.status>=400&&response.url.startsWith(origin))report.failures.push({path:new URL(response.url).pathname,status:response.status});});
    await Promise.all(['Page.enable','Network.enable','Runtime.enable'].map(method=>cdp.send(method)));
    await cdp.send('Emulation.setDeviceMetricsOverride',{...viewport,mobile:false,deviceScaleFactor:1});
    const observer=await fsp.readFile(path.join(__dirname,'act1-capture-observer.js'),'utf8');
    report.observerSha256=digest(observer);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:observer});
    await cdp.send('Page.navigate',{url:`${origin}/?captureDpr=${renderDpr}`});
    report.stage='loading room and observer';
    const page=pageActions(cdp);
    const ready=await poll(()=>page.evaluate(()=>{const s=window.__ant021CaptureObserver?.status();return s?.ready&&s;}),150000,'room and three native views');
    assert.equal(ready.transport.seconds,0);
    assert.equal(ready.transport.rate,1);
    assert.equal(ready.transport.running,false);
    assert.ok(Object.values(ready.layout).every(box=>box.width>200&&box.height>150&&box.right<=viewport.width&&box.bottom<=viewport.height));
    report.renderer=await page.evaluate(()=>{const gl=document.querySelector('#viewport').getContext('webgl2');const e=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER);});
    report.stage='preparing actual stereo mix';
    console.log('Three native views ready · '+report.renderer);
    await page.click('[data-review-tab="sound"]');await page.click('[data-sound-toggle]');
    await poll(async()=>{
      const diagnostic=await page.evaluate(()=>({label:document.querySelector('[data-sound-state]')?.textContent,
        stream:Boolean(window.__ant021CaptureObserver.audioStream()),context:window.__ant021CaptureObserver.status().audio.context}));
      report.audioPreflight=diagnostic;
      if(diagnostic.label==='Sound unavailable')throw Error('The room sound control reported Sound unavailable');
      return diagnostic.label==='Headphones on'&&diagnostic.stream;
    },30000,'actual stereo venue mix');
    await page.click('[data-review-tab="ice"]');
    if(clockOriginSeconds) {
      await page.evaluate(seconds=>{
        const timeline=document.querySelector('#show-time');
        timeline.value=String(seconds);
        timeline.dispatchEvent(new Event('input',{bubbles:true}));
      },clockOriginSeconds);
      await poll(()=>page.evaluate(seconds=>{
        const {show,frontFilm}=window.ant021Review.snapshot();
        return show.seconds===seconds&&show.seekCount===1&&frontFilm.transport&&Math.abs(frontFilm.transport.drift)<.0834;
      },clockOriginSeconds),8000,'explicit pilot rehearsal position');
    }
    report.stage='preparing native screencast';
    cdp.on('Page.screencastFrame',event=>{
      const ack=cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(error=>report.errors.push(String(error)));
      acks.add(ack);void ack.finally(()=>acks.delete(ack));
      if(!recording)return;
      const epochMs=event.metadata.timestamp*1000;
      if(!Number.isFinite(epochMs)||epochMs<=(frames.at(-1)?.epochMs??0))return;
      if(frames.length>=nativeFrameLimit){recording=false;report.errors.push('Native timestamp count exceeded its capture limit');return;}
      storeNative(pendingNative,epochMs);
      const row={epochMs,receivedMs:now(),encodedBytes:event.data.length};
      frames.push(row);
      pendingNative={row,encoded:event.data};
    });
    recording=true;
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:jpegQuality,maxWidth:viewport.width,maxHeight:viewport.height,everyNthFrame:1});
    await poll(()=>frames.length>=1,13000,'first composited native frame');
    await beginAudio(page);
    const sample=()=>{if(!sampleWork)sampleWork=page.evaluate(compactSample,releaseScore.map(({id})=>id)).then(row=>{
      composites.push(...row.frameNotes);delete row.frameNotes;
      presentations.push(...row.mediaFrames);delete row.mediaFrames;samples.push(row);
    }).catch(error=>report.errors.push(String(error))).finally(()=>sampleWork=null);return sampleWork;};
    await sample();timer=setInterval(()=>void sample(),300);
    await page.click('#show-run');
    const transport=await poll(()=>page.evaluate(()=>{const s=window.__ant021CaptureObserver.status().transport;
      return s.running&&!s.launchPending&&s.startEpochMs&&s;}),12000,'one trusted Play show click and browser presentation epoch');
    const start=transport.startEpochMs;
    captureStart=start;
    report.startEpochMs=start;
    report.stage='live take running';
    await saveReport();
    console.log(`Live transport started at 1× (${pilot?'pilot':`${duration}s`})`);
    const schedule=process.env.ACT1_SCHEDULE?JSON.parse(await fsp.readFile(process.env.ACT1_SCHEDULE,'utf8')):clockOriginSeconds?[]:standardSchedule;
    const operate=(async()=>{for(const [at,selector,label] of schedule.filter(([at])=>at<duration-2)){
      await sleepUntil(start+at*1000);const action={at,selector,label,sentMs:now()};report.actions.push(action);
      try {await page.click(selector,6000);action.completedMs=now();} catch(error){action.error=String(error);}
    }})();
    await sleepUntil(start+duration*1000+250);
    await operate;await sample();clearInterval(timer);
    recording=false;await cdp.send('Page.stopScreencast');
    storeNative(pendingNative);pendingNative=null;
    await Promise.all([...acks,...nativeWrites]);
    report.nativeBytesStored=storedBytes;
    report.nativeFramesStored=storedFrames;
    const audio=await finishAudio(page);
    const observed=await page.evaluate(()=>window.__ant021CaptureObserver.status());
    report.observedActions=observed.actions;
    report.frontSeekNotes=observed.frontSeekNotes;
    report.audioStarts=observed.audioStarts;
    report.droppedMediaNotes=observed.droppedMediaNotes;
    report.droppedFrameNotes=observed.droppedFrameNotes;
    await journal('native-frames.ndjson',frames.map(({file,...frame})=>frame));
    await journal('scene-composites.ndjson',composites);
    await journal('show-state.ndjson',samples);
    await journal('video-presented.ndjson',presentations);
    assert.ok(frames.length>5&&frames[0].epochMs<start&&frames.at(-1).epochMs>start+duration*1000-1500,'Native frames did not bracket the take');
    const mapping=frameMap(frames,start);
    assert.ok(mapping.every(row=>frames[row.nativeIndex].file),'A delivery-grid JPEG was not written');
    await journal('frame-map.ndjson',mapping);
    report.coverage=coverage(samples,start,mapping,frames,releaseScore);
    report.presentation=auditPresentation(report,frames,composites,presentations);
    report.audio={started:audio.started,ended:audio.ended};
    await cdp.send('Page.navigate',{url:'about:blank'});
    report.movie=await encode(frames,mapping,scratch,audio,start);
    report.stage='encoded and decoded';
    report.capturePass=report.coverage.realOneTimes&&report.coverage.sameSceneSamples>5&&report.movie.audioChannels===2&&
      report.movie.meanVolumeDb!==null&&report.movie.meanVolumeDb>-70&&report.coverage.maxPresentedFrameAgeMs<1500&&
      report.coverage.transport.startCount===1&&report.coverage.transport.seekCount===(clockOriginSeconds?1:0)&&report.failures.length===0&&report.errors.length===0;
    report.presentationPass=report.presentation.pass;
    report.installationProof={scope:'Measured integrated browser capture; missing authored verbs remain open',
      shipObserved:report.coverage.shipObserved,shipVisibleOnNormalFront:report.coverage.vessel.normalFrontOverlay,
      releasesObserved:report.coverage.releaseDataObserved};
    await saveReport();
    console.log(JSON.stringify({capturePass:report.capturePass,presentationPass:report.presentationPass,movie:report.movie,
      coverage:report.coverage,presentation:report.presentation},null,2));
    if(!report.capturePass||!report.presentationPass)process.exitCode=1;
  } catch(error) {
    report.capturePass=false;report.error=String(error.stack||error);
    await Promise.all([saveReport(),journal('native-frames-partial.ndjson',frames.map(({file,...row})=>row)),
      journal('show-state-partial.ndjson',samples),journal('scene-composites-partial.ndjson',composites),
      journal('video-presented-partial.ndjson',presentations)]);
    throw error;
  } finally {
    recording=false;if(timer)clearInterval(timer);cdp?.close();await Promise.all(nativeWrites);
    if(chrome&&chrome.exitCode===null){chrome.kill();await Promise.race([once(chrome,'exit'),delay(1400)]);}
    server.closeAllConnections();server.close();
    await fsp.rm(scratch,{recursive:true,force:true,maxRetries:4,retryDelay:100}).catch(()=>{});
  }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
