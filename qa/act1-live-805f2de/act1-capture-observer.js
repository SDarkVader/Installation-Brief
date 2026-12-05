/* Capture-only observer injected into a local browser. No playback state is advanced here. */
(() => {
  if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return;
  let renderer; let latest; let audio; let audioContext; let sequence = 0;
  let startEpochMs = null; let startCount = 0; let timelineInputs = 0;
  const actions = [], frameNotes = [], panelNames = ['front', 'rear', 'visitor'];
  const mediaWrites = new Map(), audioPanners = new Set();
  const timestamp = () => performance.timeOrigin + performance.now();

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
    if (destination instanceof AudioDestinationNode && this instanceof DynamicsCompressorNode) tap(this);
    return result;
  };
  const createPanner = AudioContext.prototype.createPanner;
  AudioContext.prototype.createPanner = function (...args) {
    const panner = createPanner.apply(this, args);
    audioPanners.add(panner);
    return panner;
  };
  const seek = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  if (seek?.set) Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    ...seek, set(value) { mediaWrites.set(this, (mediaWrites.get(this) ?? 0) + 1); seek.set.call(this, value); }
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
      audio: {context:audioContext?.state ?? null, currentTime:audioContext?.currentTime ?? null,
        listener:triple(listener,'position'), direction:triple(listener,'forward'),
        panners:[...audioPanners].filter(panner => panner.context === audioContext).map(panner => ({
          mode:panner.panningModel, position:triple(panner,'position'),
        })),
      },
    };
  }
  window.__ant021CaptureObserver = { status, drainFrames: () => frameNotes.splice(0), audioStream: () => audio?.stream ?? null };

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
            frontSeconds:sample.frontFilm?.time ?? null, views,
            cameras:{front:front.position.toArray(),rear:rear.position.toArray(),visitor:visitor.position.toArray()}};
          if (frameNotes.length < 1500) frameNotes.push({sequence,epochMs:latest.epochMs,showSeconds:latest.showSeconds,
            cueFrame:latest.cueFrame,frontSeconds:latest.frontSeconds,visitor:latest.cameras.visitor});
        };
      }
      return nativeBefore?.call(this, host, ...args);
    };
  }, { once:true });
})();
