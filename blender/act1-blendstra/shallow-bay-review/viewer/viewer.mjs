import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { shallowBay, shallowBayStates } from './shallow-bay-model.mjs';
import { mountLandingRig } from './landing-rig.mjs';
import { mountViewSplitter } from '../view-splitter.mjs';

const element = id => document.getElementById(id);
const canvas = element('bay-view');
const stage = canvas.parentElement;
const review = document.querySelector('.review');
const desk = document.querySelector('.desk');
const controls = element('controls');
const boatDistance = element('boat-distance');
const boatSpeed = element('boat-speed');
const condition = element('bay-condition');
const buttons = [...document.querySelectorAll('[data-drive]')];
const localAsset = path => new URL(path, import.meta.url).href;

mountViewSplitter(review,stage,desk);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#193342');
const camera = new THREE.PerspectiveCamera(43, 1, .025, 30);
const framingCamera = new THREE.PerspectiveCamera(43, 1, .025, 30);
const framingAim = new THREE.Vector3();
const sky = new THREE.HemisphereLight('#def4ff', '#55778a', 1.05);
const sun = new THREE.DirectionalLight('#fff2e1', .72);
sun.position.set(3.8, 3.5, -4.5);
const rim = new THREE.DirectionalLight('#9acaff', .32);
rim.position.set(5.9, 2, -7.7);
scene.add(sky, sun, rim);

const entryMaterial = new THREE.MeshStandardMaterial({color:'#584334', emissive:'#ffc17e', emissiveIntensity:.10});
const entryMarker = new THREE.Mesh(new THREE.SphereGeometry(.017, 16, 10), entryMaterial);
entryMarker.name = 'Landing entry LED';
entryMarker.userData.entryLED = true;
entryMarker.scale.set(1, .61, 1);
const entrySpill = new THREE.PointLight('#ffc17e', .005, .23, 2);
scene.add(entryMarker, entrySpill);

let progress = 0;
let drive = 'hold';
let speed = Number(boatSpeed.value);
let renderer, mixer, actions, route, rig, baseline, landingRig;
let stateName = condition.value;
let pose;
let orbit;
let cameraCustomized = false;
let fittingCamera = false;
let entryLevel = 0;
let lastFrameTime = null;
let scheduled = null;
let invalidated = true;

const vector = new THREE.Vector3();
const orientation = new THREE.Quaternion();
const transform = (values, matrix) => new THREE.Vector3().fromArray(values).applyMatrix4(matrix);
const position = object => object.getWorldPosition(vector).toArray();
const nameKey = name => THREE.PropertyBinding.sanitizeNodeName(name);
const named = (root, name) => {
  const node = root.getObjectByName(name) ?? root.getObjectByName(nameKey(name));
  if (!node) throw new Error(`The authored GLB is missing ${name}`);
  return node;
};
const millimetres = distance => `${Math.round(distance * 1000)} mm`;
const remaining = () => Math.max(0, route.length * (1 - progress));

function trackRoute(boat, clips) {
  const tracks = clips.map(clip => clip.tracks.find(track => track.name === boat.name + '.position'));
  if (tracks.some(track => !track)) throw new Error('Both conditions need the same authored boat path');
  const [main, ...alternates] = tracks.map(track => track.createInterpolant());
  const storage = boat.parent.matrixWorld;
  const distanceSamples = [];
  let last;
  let length = 0;
  for (const time of tracks[0].times) {
    const point = transform(main.evaluate(time), storage);
    if (alternates.some(track => point.distanceTo(transform(track.evaluate(time),storage)) > .00001)) {
      throw new Error('The bay conditions must preserve the same boat path');
    }
    if (last) length += last.distanceTo(point);
    distanceSamples.push({time, distance:length, point});
    last = point;
  }
  if (!(length > 0)) throw new Error('The authored boat path has no travel');
  return {length,start:distanceSamples[0].point,end:distanceSamples.at(-1).point,
    sample(fraction) {
      if (fraction <= 0) return distanceSamples[0].time;
      if (fraction >= 1) return distanceSamples.at(-1).time;
      const travelled = fraction * length;
      const index = distanceSamples.findIndex(entry => entry.distance >= travelled);
      const [from,to] = distanceSamples.slice(index - 1,index + 1);
      const span = to.distance - from.distance;
      return span > 0 ? THREE.MathUtils.lerp(from.time,to.time,(travelled - from.distance)/span) : to.time;
    },
  };
}

function changeDrive(next, message) {
  drive = next;
  lastFrameTime = null;
  buttons.forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.drive === next));
  });
  element('drive-status').textContent = message ??
    { approach:'Approaching', hold:'Holding position', reverse:'Backing away' }[next];
  updateLandingRig();
  requestFrame();
}

function updateLandingRig() {
  if (!pose || !landingRig) return;
  landingRig.update({camera,progress,drive,entry:pose.entry,boat:pose.boat,shoreline:pose.shoreline,brash:pose.brash,landing:rig.landing});
}

function measurePose() {
  const boat = position(rig.boat);
  const shoreline = Object.fromEntries(rig.shoreline.map(([name, node]) => [name, position(node)]));
  const brash = Object.fromEntries(rig.brash.map(([name, node]) => [name, position(node)]));
  const wave = node => ({position:position(node), scale:node.scale.toArray()});
  const [cellLo, cellHi] = rig.cell;
  const bow = rig.localBow.clone().applyQuaternion(rig.boat.getWorldQuaternion(orientation));
  bow.y = 0;
  bow.normalize();
  const heading = bow.dot(rig.inward);
  const center = new THREE.Vector3().fromArray(boat);
  const depth = center.clone().sub(rig.boundary).dot(rig.inward);
  const hullReach = (Math.abs(heading) * rig.length +
    Math.abs(rig.inward.x * bow.z - rig.inward.z * bow.x) * rig.beam) / 2;
  const bowDepth = depth + hullReach;
  const sternDepth = depth - hullReach;
  const entry = sternDepth > 0 ? 'inside' : bowDepth < 0 ? 'outside' : 'crossing';
  const cellDistances = [cellLo[0], cellHi[0]].flatMap(x => [cellLo[2],cellHi[2]].map(z => x*bow.x + z*bow.z));
  const cellNear = Math.min(...cellDistances);
  const cellFar = Math.max(...cellDistances);
  const bowCenter = center.dot(bow);
  const radius = rig.length / 2;
  const gap = Math.max(0, cellNear - (bowCenter + radius), (bowCenter - radius) - cellFar);
  return {boat,bow:bow.toArray(),heading,depth,bowDepth,sternDepth,entry,
    ice:shoreline[shallowBay.cell],shoreline,brash,wake:rig.wake.map(wave),ripple:wave(rig.ripple),gangway:wave(rig.gangway),gap};
}

function sample() {
  // The authored clips are two solutions sampled at the same boat position.
  // No elapsed time is fed to the mixer. Only the position command changes a pose.
  const time = route.sample(progress);
  for (const [name, action] of actions) {
    action.time = time;
    action.setEffectiveWeight(Number(name === stateName));
  }
  mixer.update(0);
  rig.root.updateMatrixWorld(true);
  pose = measurePose();
  const drop = Math.max(0, ...Object.entries(pose.shoreline).map(([name,current]) => baseline.shoreline[name][1] - current[1]));

  const climate = shallowBayStates[stateName];
  const pressure = Math.max(1 - THREE.MathUtils.smoothstep(pose.gap, 0, climate.ahead),
    THREE.MathUtils.smoothstep(drop, 0, .05));
  const arriving = THREE.MathUtils.smoothstep(progress, .08, 1);
  const stateResponse = climate.ripple / shallowBayStates['Strong Wake'].ripple;
  entryLevel = Math.max(arriving, pressure * .70 * stateResponse);
  entryMaterial.emissiveIntensity = .10 + 1.2 * entryLevel;
  entrySpill.intensity = .005 + .038 * entryLevel;

  boatDistance.value = remaining().toFixed(3);
  const distance = `${remaining().toFixed(2)} m to route end`;
  element('distance-readout').textContent = `${remaining().toFixed(2)} m`;
  boatDistance.setAttribute('aria-valuetext', distance);
  element('stage-distance').textContent = pose.gangway.scale[0] > .95 && pose.entry === 'inside'
    ? 'Landed · board lowered' : {outside:'Outside display',crossing:'Crossing threshold',inside:'Inside display'}[pose.entry];
  element('ice-response').textContent = drop < .0005 ? 'Raised' : `${millimetres(drop)} down`;
  const drift = Math.max(0, ...Object.entries(pose.brash).map(([name, coordinates]) =>
    Math.hypot(...coordinates.map((value, i) => value - baseline.brash[name][i]))));
  element('brash-response').textContent = drift < .0005 ? 'At rest' : `${millimetres(drift)} drift`;
  element('entry-response').textContent = `${Math.round(entryLevel * 100)}% cue`;
  updateLandingRig();
  invalidated = true;
}

function frame(now) {
  scheduled = null;
  if (drive !== 'hold') {
    const elapsed = lastFrameTime === null ? 0 : Math.min(.075, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    const direction = drive === 'approach' ? 1 : -1;
    if (elapsed) {
      progress = THREE.MathUtils.clamp(progress + direction * elapsed * speed / route.length, 0, 1);
      sample();
    }
    if (progress === (direction > 0 ? 1 : 0)) {
      changeDrive('hold', progress === 1 ? 'Landed inside the display' : 'At start of approach');
    }
  }
  if (invalidated) {
    landingRig.render(() => renderer.render(scene, camera));
    invalidated = false;
  }
  if (drive !== 'hold') requestFrame();
}

function requestFrame() {
  if (rig && scheduled === null) scheduled = requestAnimationFrame(frame);
}

function routeFrameExtent(view = camera) {
  return Math.max(...rig.framePoints.map(point => {
    const projected = point.clone().project(view);
    return Math.max(Math.abs(projected.x), Math.abs(projected.y));
  }));
}

function resize() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height || !renderer || !orbit || !rig?.framePoints) return;
  const aspect = width / height;
  const narrow = 1 - THREE.MathUtils.smoothstep(aspect, .56, .93);
  framingCamera.aspect = aspect;
  framingCamera.position.copy(rig.wideEye).lerp(rig.narrowEye,narrow);
  framingAim.copy(rig.wideAim).lerp(rig.narrowAim,narrow);
  framingCamera.lookAt(framingAim);
  framingCamera.fov = rig.cameraFov;
  framingCamera.updateMatrixWorld();
  framingCamera.updateProjectionMatrix();
  const scale = Math.max(1, routeFrameExtent(framingCamera) / .87);
  const halfFov = THREE.MathUtils.degToRad(rig.cameraFov / 2);

  camera.aspect = aspect;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfFov) * scale));
  camera.updateProjectionMatrix();
  if (!cameraCustomized) {
    fittingCamera = true;
    camera.position.copy(framingCamera.position);
    orbit.target.copy(framingAim);
    orbit.cursor.copy(framingAim);
    orbit.update();
    camera.updateMatrixWorld();
    fittingCamera = false;
  }
  renderer.setSize(width, height, false);
  updateLandingRig();
  invalidated = true;
  requestFrame();
}

function mountCamera() {
  orbit = new OrbitControls(camera, canvas);
  orbit.minDistance = .30;
  orbit.maxDistance = 2.6;
  orbit.minAzimuthAngle = -1.45;
  orbit.maxAzimuthAngle = 1.45;
  orbit.minPolarAngle = .32;
  orbit.maxPolarAngle = 1.50;
  orbit.maxTargetRadius = .57;
  orbit.rotateSpeed = .76;
  orbit.zoomSpeed = .78;
  orbit.listenToKeyEvents(canvas);
  orbit.addEventListener('change', () => {
    if (fittingCamera) return;
    cameraCustomized = true;
    camera.updateMatrixWorld();
    updateLandingRig();
    invalidated = true;
    requestFrame();
  });
  const resetView = () => {
    cameraCustomized = false;
    resize();
  };
  element('reset-bay-view').addEventListener('click',resetView);
  canvas.addEventListener('keydown',event => {
    if (event.key !== 'Home') return;
    event.preventDefault();
    resetView();
  });
  element('bay-view-tools').hidden = false;
}

function updateSpeed() {
  speed = Number(boatSpeed.value);
  const readout = `${speed.toFixed(2)} m/s`;
  element('speed-readout').textContent = readout;
  boatSpeed.setAttribute('aria-valuetext', readout);
}

buttons.forEach(button => button.addEventListener('click', () => changeDrive(button.dataset.drive)));
boatDistance.addEventListener('input', () => {
  changeDrive('hold');
  const value = Number(boatDistance.value);
  progress = value >= Number(boatDistance.max) ? 0 : THREE.MathUtils.clamp(1 - value / route.length, 0, 1);
  sample();
});
boatSpeed.addEventListener('input', updateSpeed);
condition.addEventListener('change', () => {
  stateName = condition.value;
  sample();
  requestFrame();
});

window.shallowBayReview = Object.freeze({
  snapshot({ fixed = false } = {}) {
    if (!rig || !pose) return {loaded:false};
    return {
      loaded:true, progress, remaining:remaining(), speed, condition:stateName, drive, fieldSize:rig.fixed.length + rig.shoreline.length,
      framing:{aspect:camera.aspect,verticalFov:camera.fov,routeExtent:routeFrameExtent(),
        position:camera.position.toArray(),target:orbit.target.toArray(),distance:camera.position.distanceTo(orbit.target),customized:cameraCustomized},
      route:{length:route.length,start:route.start.toArray(),end:route.end.toArray(),boundary:rig.boundary.toArray(),inward:rig.inward.toArray()},
      clipTimes:Object.fromEntries(actions.map(([name, action]) => [name, action.time])),
      entryLED:{fixtures:scene.getObjectsByProperty('isMesh',true).filter(node=>node.userData.entryLED).length,
        position:entryMarker.position.toArray(), cue:entryLevel,
        emission:entryMaterial.emissiveIntensity, pointIntensity:entrySpill.intensity, range:entrySpill.distance,
        exposure:renderer.toneMappingExposure, mutedRoomFixtures:rig.mutedRoomFixtures},
      ...structuredClone(pose),
      landingRig:landingRig.status(),
      ...(fixed ? {fixed:Object.fromEntries(rig.fixed.map(node => [node.name, node.matrixWorld.toArray()]))} : {}),
    };
  },
});

async function start() {
  renderer = new THREE.WebGLRenderer({canvas, antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.render(scene, camera);

  const [gltf, receipt] = await Promise.all([
    new GLTFLoader().loadAsync(localAsset('./shallow-bay.glb')),
    fetch(localAsset('./receipt.json')).then(response => {
      if (!response.ok) throw new Error('The authored bay receipt could not be read');
      return response.json();
    }),
  ]);
  scene.add(gltf.scene);
  scene.updateMatrixWorld(true);

  const {entryBoundary,inward,localBow,entryLED,camera: authoredCamera,length,beam,cells,landing} = receipt.plan;
  const shoreline = cells.map(name => [name,named(gltf.scene,name)]);
  const active = new Set(shoreline.map(([,node]) => node));
  const fixed = [];
  let mutedRoomFixtures = 0;
  gltf.scene.traverse(node => {
    // This bay has one responsive fixture. The shipped room lighting is preserved in the GLB.
    if (node.isLight) {
      node.visible = false;
      mutedRoomFixtures++;
    }
    if (!active.has(node) && /^[A-H]-\d{2}-\d{2}$/.test(node.name)) fixed.push(node);
  });
  if (shoreline.length !== 3 || fixed.length !== 797) throw new Error(`Expected three shoreline nodes and 797 fixed nodes, found ${shoreline.length} and ${fixed.length}`);
  const {cell, floes} = receipt.layout;
  const boat = named(gltf.scene, shallowBay.bow);
  rig = {root:gltf.scene, boat, shoreline, fixed, cell, mutedRoomFixtures,length,beam,cameraFov:authoredCamera.verticalFov,
    landing:[(landing.left+landing.right)/2,landing.top,landing.frontZ],
    boundary:new THREE.Vector3().fromArray(entryBoundary),inward:new THREE.Vector3().fromArray(inward).normalize(),
    localBow:new THREE.Vector3().fromArray(localBow),
    brash:floes.map(({name}) => [name, named(gltf.scene,name)]),
    wake:shallowBay.wake.map(name => named(gltf.scene,name)),
    ripple:named(gltf.scene,shallowBay.ripple),gangway:named(gltf.scene,shallowBay.gangway)};

  const clips = Object.keys(shallowBayStates).map(name => {
    const clip = THREE.AnimationClip.findByName(gltf.animations, name);
    if (!clip || Math.abs(clip.duration - shallowBay.seconds) > .001) throw new Error(`The authored clip ${name} is unavailable`);
    return clip;
  });
  route = trackRoute(boat, clips);
  if (route.end.clone().sub(route.start).dot(rig.inward) <= 0) throw new Error('The authored route does not enter the display');
  boatDistance.max = route.length.toFixed(3);
  rig.wideEye = new THREE.Vector3().fromArray(authoredCamera.eye).add(new THREE.Vector3(-.12, .19, .03));
  rig.wideAim = new THREE.Vector3().fromArray(authoredCamera.aim);
  const across = new THREE.Vector3(-rig.inward.z, 0, rig.inward.x);
  rig.narrowAim = route.start.clone().lerp(new THREE.Vector3().fromArray(rig.landing),.64);
  rig.narrowAim.y = .925;
  rig.narrowEye = rig.narrowAim.clone().addScaledVector(rig.inward,-.65).addScaledVector(across,-.14);
  rig.narrowEye.y = 1.36;
  entryMarker.position.fromArray(entryLED);
  entrySpill.position.copy(entryMarker.position);
  entrySpill.position.y += .019;

  mixer = new THREE.AnimationMixer(gltf.scene);
  actions = clips.map(clip => {
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.play();
    action.paused = true;
    action.setEffectiveWeight(Number(clip.name === stateName));
    return [clip.name, action];
  });

  mixer.update(0);
  rig.root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(boat,true);
  const travel = route.end.clone().sub(route.start);
  const hullCorners = [bounds.min.x,bounds.max.x].flatMap(x => [bounds.min.y,bounds.max.y]
    .flatMap(y => [bounds.min.z,bounds.max.z].map(z => new THREE.Vector3(x,y,z))));
  rig.framePoints = [...hullCorners,...hullCorners.map(point => point.clone().add(travel)),
    new THREE.Vector3().fromArray(rig.landing),entryMarker.position.clone()];
  baseline = measurePose();
  landingRig = mountLandingRig(element('landing-rig-controls'),{sky,sun,rim,entrySpill,entryMaterial,
    onLightingChange(){invalidated = true; requestFrame();}});
  sample();
  updateSpeed();
  element('loading').hidden = true;
  element('stage-readout').hidden = false;
  element('response').hidden = false;
  controls.disabled = false;
  element('drive-status').textContent = 'Holding position';
  mountCamera();
  new ResizeObserver(resize).observe(stage);
  resize();
}

start().catch(error => {
  const loading = element('loading');
  loading.hidden = false;
  loading.textContent = 'The authored bay could not be opened.';
  element('drive-status').textContent = error.message;
  console.error(error);
});
