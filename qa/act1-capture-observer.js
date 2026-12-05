/* Capture-only observer injected into a local browser. No playback state is advanced here. */
(() => {
  if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return;
  let renderer; let latest; let audio; let audioContext; let sequence = 0;
  let startEpochMs = null; let startCount = 0; let timelineInputs = 0;
  const actions = [], frameNotes = [], panelNames = ['front', 'rear', 'visitor'];
  const mediaWrites = new Map(), seekNotes = [], mediaFrames = [], audioPanners = new Set(), audioStarts = [];
  const audioLinks = new WeakMap();
  const watchedVideo = new WeakSet(), watchedTexture = new WeakSet();
  const latestMedia = new WeakMap(), textureUpload = new WeakMap();
  let droppedMediaNotes = 0, droppedFrameNotes = 0;
  const timestamp = () => performance.timeOrigin + performance.now();
  const sourceOf = video => {
    const src = video.currentSrc || video.src;
    return src.includes('Approved_Panorama') ? 'approved-front' : src.startsWith('blob:') ? 'local' : null;
  };
  const watch = video => {
    if (!(video instanceof HTMLVideoElement) || watchedVideo.has(video) || !sourceOf(video) || !video.requestVideoFrameCallback) return;
    watchedVideo.add(video);
    const read = (now, metadata) => {
      const note = {source:sourceOf(video), epochMs:performance.timeOrigin + now,
        mediaTime:metadata.mediaTime, presentedFrames:metadata.presentedFrames,
        expectedDisplayEpochMs:performance.timeOrigin + metadata.expectedDisplayTime,
        presentationEpochMs:performance.timeOrigin + metadata.presentationTime,
        processingDuration:metadata.processingDuration ?? null};
      latestMedia.set(video, note);
      if (mediaFrames.length < 1000) mediaFrames.push(note);
      else droppedMediaNotes++;
      if (note.source) video.requestVideoFrameCallback(read);
    };
    video.requestVideoFrameCallback(read);
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    watch(this);
    return play.apply(this, args);
  };

  const nativeConnect = AudioNode.prototype.connect;
  function tap(compressor) {
    if (audio) return;
    audioContext = compressor.context;
    audio = audioContext.createMediaStreamDestination();
    nativeConnect.call(compressor, audio);
  }
  const createDynamics = AudioContext.prototype.createDynamicsCompressor;
  AudioContext.prototype.createDynamicsCompressor = function (...args) {
    const compressor = createDynamics.apply(this,args);
    tap(compressor);
    return compressor;
  };
  AudioNode.prototype.connect = function (destination, ...args) {
    const result = nativeConnect.call(this, destination, ...args);
    if (destination instanceof AudioNode) audioLinks.set(this,destination);
    if (destination instanceof AudioDestinationNode && this instanceof DynamicsCompressorNode) tap(this);
    return result;
  };
  const nativeAudioStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const next = audioLinks.get(this);
    const panner = next instanceof PannerNode ? next : audioLinks.get(next);
    if (panner instanceof PannerNode && audioStarts.length < 200) {
      const {contextTime,performanceTime} = this.context.getOutputTimestamp();
      const scheduled=Math.max(Number(args[0])||0,this.context.currentTime);
      audioStarts.push({epochMs:timestamp(),outputEpochMs:performanceTime>0?performance.timeOrigin+performanceTime+(scheduled-contextTime)*1000:null,
        mode:panner.panningModel,loop:this.loop,position:['X','Y','Z'].map(axis=>panner['position'+axis].value)});
    }
    return nativeAudioStart.apply(this,args);
  };
  const createPanner = AudioContext.prototype.createPanner;
  AudioContext.prototype.createPanner = function (...args) {
    const panner = createPanner.apply(this, args);
    audioPanners.add(panner);
    return panner;
  };
  const seek = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  if (seek?.set) Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    ...seek, set(value) {
      mediaWrites.set(this, (mediaWrites.get(this) ?? 0) + 1);
      if (sourceOf(this) === 'approved-front') seekNotes.push({epochMs:timestamp(), value});
      seek.set.call(this, value);
    }
  });

  document.addEventListener('click', event => {
    const button = event.target.closest?.('button');
    if (!button || !event.isTrusted) return;
    const observed = timestamp();
    if (button.id === 'show-run' && button.getAttribute('aria-pressed') === 'false') {
      startCount++;
      startEpochMs ??= observed;
    }
    actions.push({ id: button.id || null, control: button.textContent.trim(), observed });
  }, true);
  document.addEventListener('input', event => { if (event.target.id === 'show-time') timelineInputs++; }, true);

  const labels = new Map();
  function placeLabels(boxes) {
    for (const name of panelNames) {
      const box = boxes[name];
      if (!labels.has(name)) {
        const label = document.createElement('span');
        label.style.cssText = 'position:fixed;z-index:5;pointer-events:none;background:#0b1824;color:white;padding:3px 7px;font:12px system-ui;border-radius:3px';
        label.textContent = name === 'visitor' ? 'Visitor eye' : name === 'front' ? 'Front panorama' : 'Rear relief';
        document.body.append(label);
        labels.set(name, label);
      }
      const label = labels.get(name);
      label.style.left = `${box.left + 8}px`;
      label.style.top = `${box.top + 8}px`;
    }
  }

  function makeLayout() {
    const canvas = renderer.domElement.getBoundingClientRect();
    const left = Math.ceil(document.querySelector('#control-rail').getBoundingClientRect().right + 10);
    const top = Math.ceil(document.querySelector('.topbar').getBoundingClientRect().bottom + 8);
    const right = Math.floor(canvas.right - 8);
    const bottom = Math.floor(canvas.bottom - 8);
    const split = Math.round((left + right) / 2);
    const divider = top + Math.round((bottom - top) * .40);
    const box = (x,y,r,b) => ({left:x,top:y,right:r,bottom:b,width:r-x,height:b-y});
    const rectangles = {
      front:box(left,top,split-4,divider-4), rear:box(split+4,top,right,divider-4),
      visitor:box(left,divider+4,right,bottom),
    };
    placeLabels(rectangles);
    return rectangles;
  }

  function status() {
    const sample = window.ant021Review?.snapshot();
    const counts = [...mediaWrites].filter(([video]) => (video.currentSrc || video.src).includes('Approved_Panorama'));
    const listener = audioContext?.listener;
    const triple = (node, name) => node && ['X','Y','Z'].map(axis => node[name + axis]?.value ?? null);
    return {
      ready: Boolean(latest && sample?.loaded), layout: latest?.views, lastFrame: latest,
      transport: {startEpochMs,startCount,seekCount:timelineInputs, ...sample?.show,
        observedStartEpochMs:startEpochMs,observedStartCount:startCount,observedSeekCount:timelineInputs},
      actions: actions.slice(), frontProgrammaticWrites: counts.reduce((sum,[,count]) => sum+count,0),
      frontSeekNotes:seekNotes.slice(), droppedMediaNotes, droppedFrameNotes,
      audioStarts:audioStarts.slice(),
      audio: {context:audioContext?.state ?? null, currentTime:audioContext?.currentTime ?? null,
        listener:triple(listener,'position'), direction:triple(listener,'forward'),
        panners:[...audioPanners].filter(panner => panner.context === audioContext).map(panner => ({
          mode:panner.panningModel, position:triple(panner,'position'),
        })),
      },
    };
  }
  window.__ant021CaptureObserver = { status, drainFrames: () => frameNotes.splice(0),
    drainMediaFrames: () => mediaFrames.splice(0), audioStream: () => audio?.stream ?? null };

  addEventListener('DOMContentLoaded', async () => {
    const THREE = await import(new URL('./vendor/three.module.min.js', location.href));
    const nativeBefore = THREE.Scene.prototype.onBeforeRender;
    const front = new THREE.PerspectiveCamera(57, 1, .025, 120);
    const rear = new THREE.PerspectiveCamera(48, 1, .025, 120);
    front.position.set(4, 1.58, -5.05);
    front.lookAt(4, 1.58, -1.45);
    rear.position.set(4, 1.59, -5.26);
    rear.lookAt(4.37, 1.26, -7.05);
    let modelScaleApplied = false;
    let frontMesh;
    let drewFrontAt = null;
    const viewport = new THREE.Vector4(), scissor = new THREE.Vector4();
    THREE.Scene.prototype.onBeforeRender = function (host, ...args) {
      if (!renderer && host.domElement?.id === 'viewport') {
        renderer = host;
        const draw = renderer.render;
        renderer.render = function (scene, visitor) {
          if (!modelScaleApplied) {
            modelScaleApplied = true;
            const ratio = Number(new URLSearchParams(location.search).get('captureDpr') ?? .50);
            this.setPixelRatio(Math.max(.3, Math.min(1, ratio)));
          }
          const sample = window.ant021Review?.snapshot();
          if (!sample?.loaded) return draw.call(this,scene,visitor);
          if (!frontMesh) {
            frontMesh = scene.getObjectByName('Panorama_Picture');
            if (frontMesh) {
              const after = frontMesh.onAfterRender;
              frontMesh.onAfterRender = function (...args) {
                if (args[2] === front) drewFrontAt = timestamp();
                return after?.apply(this,args);
              };
            }
          }
          const picture = frontMesh?.material?.map;
          if (picture?.isVideoTexture && !watchedTexture.has(picture)) {
            watchedTexture.add(picture);
            watch(picture.image);
            const update = picture.onUpdate;
            picture.onUpdate = function (...args) {
              textureUpload.set(picture,{epochMs:timestamp(), pts:latestMedia.get(picture.image) ?? null});
              return update?.apply(this,args);
            };
          }
          drewFrontAt = null;
          const entry = sample.waterEntry;
          const activeId = entry?.activeId;
          const displacement = activeId ? window.ant021Review.iceProof(activeId)?.[0]??null : null;
          const crossing = displacement && displacement[3] <= -.010 && displacement[3] >= -.038;
          const waterContact = activeId ? {activeId,cap:sample.ice?.cells.find(cell=>cell.id===activeId)??null,
            displacement,meshContact:crossing?window.ant021Review.waterProof(activeId):null,
            light:sample.ice?.cueLights?.find(light=>light.id===activeId)??null,
            waterPulse:entry.waterPulse,impacts:entry.impacts??[]} : null;
          const views = makeLayout();
          const canvas = this.domElement.getBoundingClientRect();
          const originalAspect = visitor.aspect;
          const originalScissorTest = this.getScissorTest();
          this.getViewport(viewport);
          this.getScissor(scissor);
          this.setScissorTest(true);
          for (const [name, camera] of [['front',front],['rear',rear],['visitor',visitor]]) {
            const box = views[name];
            const area = [box.left - canvas.left, canvas.bottom - box.bottom, box.width, box.height];
            if (camera.isPerspectiveCamera) { camera.aspect = box.width/box.height; camera.updateProjectionMatrix(); }
            this.setViewport(...area);
            this.setScissor(...area);
            draw.call(this, scene, camera);
          }
          if (visitor.isPerspectiveCamera) { visitor.aspect = originalAspect; visitor.updateProjectionMatrix(); }
          this.setViewport(viewport);
          this.setScissor(scissor);
          this.setScissorTest(originalScissorTest);
          latest = {sequence:++sequence, epochMs:timestamp(), showSeconds:sample.show.seconds, cueFrame:sample.cueFrame,
            frontSeconds:sample.frontFilm?.time ?? null, frontPresented:sample.frontFilm?.presented ?? null,
            frontAppDraw:sample.frontFilm?.drawn ?? null, frontAppTexture:sample.frontFilm?.texturePresentedFrames ?? null,
            frontTexture:picture?.isVideoTexture ? {uuid:picture.uuid,uploaded:textureUpload.get(picture) ?? null,drawnAt:drewFrontAt} : null,
            views,waterContact,
            cameras:{front:front.position.toArray(),rear:rear.position.toArray(),visitor:visitor.position.toArray()}};
          if (frameNotes.length < 1500) frameNotes.push({sequence,epochMs:latest.epochMs,showSeconds:latest.showSeconds,
            cueFrame:latest.cueFrame,frontSeconds:latest.frontSeconds,frontPresented:latest.frontPresented,
            frontAppDraw:latest.frontAppDraw,frontAppTexture:latest.frontAppTexture,
            frontTexture:latest.frontTexture,waterContact:latest.waterContact,visitor:latest.cameras.visitor});
          else droppedFrameNotes++;
        };
      }
      return nativeBefore?.call(this, host, ...args);
    };
  }, { once:true });
})();
