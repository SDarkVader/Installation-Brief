import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { shallowBay, shallowBayStates } from './shallow-bay-model.mjs';

const element = id => document.getElementById(id);
const canvas = element('bay-view');
const stage = canvas.parentElement;
const controls = element('controls');
const boatDistance = element('boat-distance');
const boatSpeed = element('boat-speed');
const condition = element('bay-condition');
const buttons = [...document.querySelectorAll('[data-drive]')];
const localAsset = path => new URL(path, import.meta.url).href;

const routeLength = Math.round((shallowBay.stopX - shallowBay.startX) * 1000) / 1000;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#193342');
const camera = new THREE.PerspectiveCamera(43, 1, .025, 30);
camera.position.set(4.46, 1.42, -5.86);
camera.lookAt(4.58, 1.005, -6.92);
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
entryMarker.position.set(4.975, .923, -6.756);
entryMarker.scale.set(1, .61, 1);
const entrySpill = new THREE.PointLight('#ffc17e', .005, .23, 2);
entrySpill.position.copy(entryMarker.position);
entrySpill.position.y += .019;
scene.add(entryMarker, entrySpill);

let progress = 0;
let drive = 'hold';
let speed = Number(boatSpeed.value);
let renderer, mixer, actions, rig, baseline;
let stateName = condition.value;
let pose;
let entryLevel = 0;
let lastFrameTime = null;
let scheduled = null;
let invalidated = true;

const vector = new THREE.Vector3();
const position = object => object.getWorldPosition(vector).toArray();
const nameKey = name => THREE.PropertyBinding.sanitizeNodeName(name);
const named = (root, name) => {
  const node = root.getObjectByName(name) ?? root.getObjectByName(nameKey(name));
  if (!node) throw new Error(`The authored GLB is missing ${name}`);
  return node;
};
const millimetres = distance => `${Math.round(distance * 1000)} mm`;
const remaining = () => Math.max(0, routeLength * (1 - progress));

function changeDrive(next, message) {
  drive = next;
  lastFrameTime = null;
  buttons.forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.drive === next));
  });
  element('drive-status').textContent = message ??
    { approach:'Approaching', hold:'Holding position', reverse:'Backing away' }[next];
  requestFrame();
}

function measurePose() {
  const boat = position(rig.boat);
  const ice = position(rig.ice);
  const brash = Object.fromEntries(rig.brash.map(([name, node]) => [name, position(node)]));
  const wave = node => ({position:position(node), scale:node.scale.toArray()});
  const [cellLo, cellHi] = rig.cell;
  const radius = shallowBay.length / 2;
  const gap = Math.max(0, cellLo[0] - (boat[0] + radius), (boat[0] - radius) - cellHi[0]);
  return { boat, ice, brash, wake:rig.wake.map(wave), ripple:wave(rig.ripple), gap };
}

function sample() {
  // The authored clips are two solutions sampled at the same boat position.
  // No elapsed time is fed to the mixer. Only the position command changes a pose.
  for (const [name, action] of actions) {
    action.time = progress * action.getClip().duration;
    action.setEffectiveWeight(Number(name === stateName));
  }
  mixer.update(0);
  rig.root.updateMatrixWorld(true);
  pose = measurePose();

  const climate = shallowBayStates[stateName];
  const responding = pose.boat[0] > rig.cell[1][0] ? climate.tail : climate.ahead;
  const pressure = 1 - THREE.MathUtils.smoothstep(pose.gap, 0, responding);
  const arriving = THREE.MathUtils.smoothstep(progress, .08, 1);
  const stateResponse = climate.travel / shallowBayStates['Strong Wake'].travel;
  entryLevel = Math.max(arriving, pressure * .70 * stateResponse);
  entryMaterial.emissiveIntensity = .10 + 1.2 * entryLevel;
  entrySpill.intensity = .005 + .038 * entryLevel;

  boatDistance.value = remaining().toFixed(3);
  const distance = `${remaining().toFixed(2)} m to route end`;
  element('distance-readout').textContent = distance;
  boatDistance.setAttribute('aria-valuetext', distance);
  element('stage-distance').textContent = pose.gap < .0005 ? 'Alongside' : `${pose.gap.toFixed(3)} m`;
  const drop = baseline.ice[1] - pose.ice[1];
  element('ice-response').textContent = Math.abs(drop) < .0005 ? 'At rest' : `${millimetres(Math.abs(drop))} ${drop > 0 ? 'down' : 'up'}`;
  const drift = Math.max(0, ...Object.entries(pose.brash).map(([name, coordinates]) =>
    Math.hypot(...coordinates.map((value, i) => value - baseline.brash[name][i]))));
  element('brash-response').textContent = drift < .0005 ? 'At rest' : `${millimetres(drift)} drift`;
  element('entry-response').textContent = `${Math.round(entryLevel * 100)}% cue`;
  invalidated = true;
}

function frame(now) {
  scheduled = null;
  if (drive !== 'hold') {
    const elapsed = lastFrameTime === null ? 0 : Math.min(.075, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    const direction = drive === 'approach' ? 1 : -1;
    if (elapsed) {
      progress = THREE.MathUtils.clamp(progress + direction * elapsed * speed / routeLength, 0, 1);
      sample();
    }
    if (progress === (direction > 0 ? 1 : 0)) {
      changeDrive('hold', progress === 1 ? 'At route end' : 'At start of approach');
    }
  }
  if (invalidated) {
    renderer.render(scene, camera);
    invalidated = false;
  }
  if (drive !== 'hold') requestFrame();
}

function requestFrame() {
  if (rig && scheduled === null) scheduled = requestAnimationFrame(frame);
}

function resize() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height || !renderer) return;
  camera.aspect = width / height;
  const fitRoute = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(26)) / camera.aspect);
  camera.fov = Math.max(43, THREE.MathUtils.radToDeg(fitRoute));
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  invalidated = true;
  requestFrame();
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
  progress = THREE.MathUtils.clamp(1 - Number(boatDistance.value) / routeLength, 0, 1);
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
      loaded:true, progress, remaining:remaining(), speed, condition:stateName, drive, fieldSize:rig.fixed.length + 1,
      clipTimes:Object.fromEntries(actions.map(([name, action]) => [name, action.time])),
      entryLED:{fixtures:scene.getObjectsByProperty('isMesh',true).filter(node=>node.userData.entryLED).length,
        position:entryMarker.position.toArray(), cue:entryLevel,
        emission:entryMaterial.emissiveIntensity, pointIntensity:entrySpill.intensity, range:entrySpill.distance,
        exposure:renderer.toneMappingExposure, mutedRoomFixtures:rig.mutedRoomFixtures},
      ...structuredClone(pose),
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

  const ice = named(gltf.scene, shallowBay.cell);
  const fixed = [];
  let mutedRoomFixtures = 0;
  gltf.scene.traverse(node => {
    // This bay has one responsive fixture. The shipped room lighting is preserved in the GLB.
    if (node.isLight) {
      node.visible = false;
      mutedRoomFixtures++;
    }
    if (node !== ice && /^[A-H]-\d{2}-\d{2}$/.test(node.name)) fixed.push(node);
  });
  if (fixed.length !== 799) throw new Error(`Expected 799 fixed ice nodes, found ${fixed.length}`);
  const {cell, floes} = receipt.layout;
  rig = {root:gltf.scene, boat:named(gltf.scene, shallowBay.bow), ice, fixed, cell, mutedRoomFixtures,
    brash:floes.map(({name}) => [name, named(gltf.scene,name)]),
    wake:shallowBay.wake.map(name => named(gltf.scene,name)),
    ripple:named(gltf.scene,shallowBay.ripple)};

  mixer = new THREE.AnimationMixer(gltf.scene);
  actions = Object.keys(shallowBayStates).map(name => {
    const clip = THREE.AnimationClip.findByName(gltf.animations, name);
    if (!clip || Math.abs(clip.duration - shallowBay.seconds) > .001) throw new Error(`The authored clip ${name} is unavailable`);
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.play();
    action.paused = true;
    action.setEffectiveWeight(Number(name === stateName));
    return [name, action];
  });

  mixer.update(0);
  baseline = measurePose();
  sample();
  updateSpeed();
  element('loading').hidden = true;
  element('stage-readout').hidden = false;
  element('response').hidden = false;
  controls.disabled = false;
  element('drive-status').textContent = 'Holding position';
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
