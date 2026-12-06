import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { createFrontVideoPreview, createMediaImporter, drawContainedVideo } from './media-import.js';
import { connectAgyVerticalCells } from './vertical-cells.js';
import { connectArticulatedSea } from './articulated-sea.js';
import { createWallWater, AGY_WATER_MOUNTS } from './wall-water.js';
import { ICE_SCENES, icePerformanceAt } from './ice-performance.js';
import { createRoomLightingDesk } from './room-lighting-desk.js';
import { createAutomationConsole } from './automation-console.js';
import { createWestLightBalance } from './west-light-balance.js';
import { createBoatLandingController, LANDING_SHOW, sampleBoatLanding } from './boat-landing.js';
import { LANDING_LAYOUT } from './boat-landing-layout.js';
import { fitLandingPocket } from './boat-landing-pocket.js';
import { createBoatLandingVessel } from './boat-landing-vessel.js';
import { ACT1_CALVING_CUES, ACT1_CALVING_START, act1CalvingAt } from './act1-calving.js';
import { ACT1_WATER_CAP, act1WaterEntryAt } from './act1-water-entry.js';
import { createLedControls } from './led-controls.js';
import { createReviewSound } from './review-sound.js';
import { CELL_SOUND_CLIPS, CELL_SOUND_STORAGE_KEY, createCellSoundMap } from './cell-sound-map.mjs';
import { step } from './walk-logic.mjs';
import { TRUST_SHOW_BEATS, TRUST_SHOW_RECORDS, TRUST_SHOW_ZONES } from './trust-show-records.js';

const BAY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const BAY_TITLES = ['Ice Core','Sea-Ice Table','Expedition Journal','Survey Crate','Ship Lantern','Observation Bench','Wildlife Lens','Reflection Cairn'];

const CUE_FIRST = 3841;
const CUE_LAST = 4561;
const SHOW_LENGTH = 1200;
const SHOW_PHASES = ['Orientation','Exploration','Interconnection','Reflection'];
const SHOW_STARTS = [0,180,540,960];
const ROAM = [[120,180],[480,540],[900,960]];
// Scenic coastal cues on the 30 fps show clock. The first is the original Act 1 slot.
const SHOW_COAST_CUE_STARTS = [ACT1_CALVING_START,188,268,492,548,717,912,968,1085];
const COAST_VISITOR_CUE = Object.freeze({ rise: 1.2, hold: 1.0, fall: 2.9, stagger: .55, priority: -1 });
const COAST_EVENT_LENGTH = COAST_VISITOR_CUE.rise + COAST_VISITOR_CUE.hold + COAST_VISITOR_CUE.fall + COAST_VISITOR_CUE.stagger;
const COAST_BAY_TRAVEL = [.026,-.023,.021,-.028,-.036,.031,-.025,.018];
const coastBays = Object.fromEntries(BAY_LETTERS.map(bay => [bay,{lift:0,pulse:0,colour:'#5ac8fa'}]));
const coastDesk = new Map();
let lastCoastMotion = { elapsed: null, visitorActive: false };
let waterEntry = null;
let previousSoundShowTime = null;
const landing = createBoatLandingController();
const landingLimits = Object.fromEntries(Object.values(LANDING_LAYOUT).flatMap(route=>Object.entries(route.drops)));
let landingPose = null;
let landingPanelOpened = false;
let landingAvailable = false;
let landingPocket = null;

const MOODS = {
  glacial: { label: 'Glacial Blue', wallHex: 0x42b8ff, skyHex: 0x9cd4ff, groundHex: 0x0b1624, bgHex: 0x050a11, hemi: 1.05, wallMul: 1.0 },
  storm: { label: 'Storm Cyan', wallHex: 0x1ee3cf, skyHex: 0x72ebdf, groundHex: 0x07191d, bgHex: 0x040b0e, hemi: 0.9, wallMul: 1.2 },
  dusk: { label: 'Dusk Amber', wallHex: 0xff9a3c, skyHex: 0xffcb8c, groundHex: 0x1c120b, bgHex: 0x0b0806, hemi: 0.88, wallMul: 1.1 },
  neutral: { label: 'Neutral', wallHex: 0xeaf2ff, skyHex: 0xffffff, groundHex: 0x181c22, bgHex: 0x0a0d12, hemi: 1.15, wallMul: 0.9 },
};

const CAMERA_PRESETS = {
  visitor: { label: 'Visitor Room', pos: [4.0, 1.59, -5.26], target: [4.32, 1.32, -7.02], fov: 58, ortho: false },
  west_fissure: { label: 'West fissure', pos: [2.15, 1.54, -2.53], target: [0.68, 1.48, -3.30], fov: 46, ortho: false },
  east_e01: { label: 'East Carved Wall (E01)', pos: [5.20, 1.62, -5.29], target: [7.38, 1.55, -5.67], fov: 56, ortho: false },
  east_oak_station: { label: 'East Oak Station', pos: [5.35, 1.52, -3.15], target: [7.28, 1.25, -3.65], fov: 54, ortho: false },
  west_oak_station: { label: 'West Oak Station', pos: [2.65, 1.52, -4.25], target: [0.75, 1.25, -4.745], fov: 54, ortho: false },
  central_island: { label: 'Central Oak Island', pos: [2.75, 1.85, -2.35], target: [4.00, 0.65, -3.85], fov: 52, ortho: false },
  articulation: { label: 'Ice Field · Oblique', pos: [4.32, 1.61, -4.67], target: [4.38, 1.07, -7.04], fov: 62, ortho: false },
  water_wall: { label: 'Perspex Water Wall', pos: [2.40, 1.48, -4.25], target: [.72, 1.18, -3.73], fov: 53, ortho: false },
  ortho_section: { label: 'Ortho Side Section', pos: [3.40, 1.02, -6.97], target: [4.54, 1.02, -6.97], orthoHalfH: 0.42, ortho: true },
};

const BAY_E_CLIP_PLANE = new THREE.Plane(new THREE.Vector3(1, 0, 0), -4.382);

// DOM references
const canvas = document.getElementById('viewport');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingProgress = document.getElementById('loading-progress');

const captionPhasePill = document.getElementById('caption-phase-pill');
const captionTc = document.getElementById('caption-tc');
const captionText = document.getElementById('caption-text');

const activeCamLabel = document.getElementById('active-cam-label');
const lightStateLabel = document.getElementById('light-state-label');
const btnFissureLights = document.getElementById('btn-fissure-lights');
const sliderLightIntensity = document.getElementById('slider-light-intensity');
const valLightIntensity = document.getElementById('val-light-intensity');

const cueTimeLabel = document.getElementById('cue-time-label');
const btnCuePlay = document.getElementById('btn-cue-play');
const btnCuePause = document.getElementById('btn-cue-pause');
const btnCueReset = document.getElementById('btn-cue-reset');
const sliderCueFrame = document.getElementById('slider-cue-frame');

const byId = id => document.getElementById(id);
const landingBay = byId('landing-bay');
const landingFocus = byId('landing-focus');
const landingStatus = byId('landing-status');
const landingButtons = Object.fromEntries(['approach','hold','reverse','reset'].map(name=>[name,byId('landing-'+name)]));
for (const [index,bay] of BAY_LETTERS.entries()) landingBay.add(new Option(`Bay ${index+1} · ${bay}`,bay));
landingBay.value = LANDING_SHOW.bay;
const cellBay = byId('cell-bay');
const cellPicker = byId('cell-select');
const cellSoundPicker = byId('cell-sound');
const cellSoundPreview = byId('cell-sound-preview');
const cellSoundBay = byId('cell-sound-bay');
const cellSoundStatus = byId('cell-sound-status');
for (const {id,label} of CELL_SOUND_CLIPS) cellSoundPicker.add(new Option(label,id));
const iceOnlyButton = byId('btn-ice-only');
const isolateButton = byId('btn-isolate-cell');
const heightSlider = byId('slider-cell-height');
const nodeColour = byId('cell-colour');
const cueTempo = byId('slider-cue-tempo');
const waterFields = Object.fromEntries(['level','surge','tint','finish','follow'].map(name => [name, byId('water-' + name)]));

const bayInspector = document.getElementById('bay-inspector');
const bayZoneControls = document.getElementById('bay-zone-controls');
const archivePicker = byId('bay-record');
const archiveCaption = byId('bay-record-caption');
const archiveSource = byId('bay-record-source');
const btnZoneEvent = document.getElementById('btn-zone-event');
const btnZoneReset = document.getElementById('btn-zone-reset');
const mediaInput = document.getElementById('input-media-file');
const mediaSelector = document.getElementById('select-media-slot');
const mediaStatus = document.getElementById('media-source-status');
const mediaPlay = document.getElementById('media-play');
const mediaPause = document.getElementById('media-pause');
const mediaReset = document.getElementById('media-reset');
const mediaSeek = document.getElementById('media-seek');
const mediaPosition = document.getElementById('media-position');
const evidenceDrawer = document.getElementById('evidence-drawer');
const evidenceCountBadge = document.getElementById('evidence-count-badge');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxTitle = document.getElementById('lightbox-title');

// Three.js core
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
const planCamera = new THREE.OrthographicCamera(-1.65,1.65,.8,-.8,.01,20);
planCamera.up.set(0,0,-1);
const reviewSound = createReviewSound(byId('review-sound'));
let roomRoot, ice, articulatedSea, wallWater, leds, captionRail, westBalance, landingVessel, roomLighting, automation;
let cellSounds;
scene.background = new THREE.Color(MOODS.glacial.bgHex);

const perspCamera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.03, 120);
perspCamera.position.set(...CAMERA_PRESETS.visitor.pos);

const orthoHalfH = 0.42;
const aspect = window.innerWidth / window.innerHeight;
const orthoCamera = new THREE.OrthographicCamera(
  -orthoHalfH * aspect,
  orthoHalfH * aspect,
  orthoHalfH,
  -orthoHalfH,
  0.01,
  30
);

let activeCamera = perspCamera;
const controls = new OrbitControls(activeCamera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(...CAMERA_PRESETS.visitor.target);
controls.update();

// Base architectural fill lights
const hemiLight = new THREE.HemisphereLight(MOODS.glacial.skyHex, MOODS.glacial.groundHex, MOODS.glacial.hemi);
scene.add(hemiLight);

const ambientLight = new THREE.AmbientLight(0xcfe8ff, 0.48);
scene.add(ambientLight);

const keyDirLight = new THREE.DirectionalLight(0xeef7ff, 0.55);
keyDirLight.position.set(4.5, 6.0, -1.0);
scene.add(keyDirLight);

// State containers
const state = {
  loaded: false,
  activePreset: 'visitor',
  fissureLightsOn: true,
  mood: 'glacial',
  lightIntensityPct: 100,
  cuePlaying: false,
  cueFrame: 3841,
  tempo: .60,
  iceOnly: false,
  isolated: null,
  eyeHeight: 1.59,
  showTime: 0,
  showRunning: false,
  showRate: 1,
  followShow: false,
  showPhase: 0,
  scenePreview: null,
  waterLevel: .43,
  selectedBay: null,
  arrivalWalk: { active: false, t: 0, duration: 5.0 },
  camTween: { active: false, t: 0, duration: 0.75, startPos: new THREE.Vector3(), endPos: new THREE.Vector3(), startTarget: new THREE.Vector3(), endTarget: new THREE.Vector3(), startFov: 58, endFov: 58 },
};

// Scene handles populated after GLB load
const sceneHandles = {
  backdropGlowMat: null,
  wallLights: [],
  roomKhrLights: [],
  recessMaterials: [],
  bayNodes: {},
  stationLights: [],
  rearBackdropMat: null,
  frontPicture: null,
};

// 8-Zone Soft-Feathered Rear Panorama Compositor State
const ZONE_PHASE_STYLE = {
  Orientation: { tint: null, alpha: 0.0, label: 'Seamless base coastal orientation' },
  Exploration: { tint: 'rgba(42, 184, 255, 0.28)', alpha: 0.72, label: 'Field plate crossfade + cool glacial tint' },
  Interconnection: { tint: 'rgba(34, 227, 207, 0.34)', alpha: 0.85, label: 'Cross-bay oceanic & ice coupling' },
  Reflection: { tint: 'rgba(255, 178, 96, 0.28)', alpha: 0.78, label: 'Warm 2850 K archival reflection pass' },
};

const panoramaState = {
  config: null,
  baseImage: null,
  zoneImages: {},
  recordImages: {},
  automaticRecords: {},
  zones: Object.fromEntries(
    BAY_LETTERS.map((id, index) => [
      id,
      {
        id,
        index,
        phase: 'Orientation',
        localEvent: false,
        eventStartedAt: null,
        eventColor: id === 'E' ? '#22e3cf' : '#5ac8fa',
      },
    ])
  ),
  compCanvas: null,
  compCtx: null,
  scratchCanvas: null,
  scratchCtx: null,
  compTexture: null,
  baseCanvas: null,
  baseCtx: null,
  clipCanvas: null,
  clipCtx: null,
  needsRedraw: false,
  lastDrawMs: 0,
};

const frontVideoPreview = createFrontVideoPreview(THREE);
const approvedFrontVideo = document.createElement('video');
approvedFrontVideo.preload = 'auto';
approvedFrontVideo.muted = true;
approvedFrontVideo.defaultMuted = true;
approvedFrontVideo.playsInline = true;
approvedFrontVideo.loop = true;
const approvedFront = {
  fileName: 'ANT-021_Approved_Panorama_Slower_Approach.mp4',
  video: approvedFrontVideo,
  get duration() { return Number.isFinite(approvedFrontVideo.duration) ? approvedFrontVideo.duration : null; },
};
let approvedFrontFailed = false;
let approvedFrontPlayRequest = null;
let approvedFrontPlaybackBlocked = false;
let approvedFrontManual = false;
let frontLaunch = null;
let frontPhaseLock = null;
let frontPresented = null;
let frontUploaded = null;
let frontDrawn = null;
let frontPresentationHandle = null;
let observedFrontMesh = null;
const surfaceProbe = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0),0,4);
let showAnchor = { time: 0, at: 0 };
const clipBindings = new Map();
let currentPerformance = icePerformanceAt(0);
let syncedScene;
const filmLength = 782 / 24;
const scenePickers = [byId('ice-scene'), byId('archive-scene')];
for (const scene of ICE_SCENES) {
  for (const picker of scenePickers) picker.add(new Option(`${scene.index + 1} · ${scene.title}`, scene.id));
}

function selectedScene() {
  return ICE_SCENES.find(scene => scene.id === scenePickers[0].value) ?? ICE_SCENES[0];
}

function footSceneAt(time) {
  return ICE_SCENES.findLast(scene => time >= scene.footageStart) ?? ICE_SCENES[0];
}

function selectPerformanceScene(id) {
  for (const picker of scenePickers) picker.value = id;
  updateClipBindingLabel();
}

function updateClipBindingLabel() {
  const id = mediaSelector.value;
  const source = mediaImporter.get(id);
  const binding = clipBindings.get(id)?.get(selectedScene().id);
  byId('bind-clip-scene').disabled = !source?.video.duration;
  byId('clip-scene-binding').textContent = binding?.source === source && source
    ? `${binding.scene.title} · ${binding.time.toFixed(1)} s` : '';
}

function playScenePreview() {
  const scene = selectedScene();
  const slot = mediaSelector.value;
  const local = mediaImporter.get(slot);
  const binding = clipBindings.get(slot)?.get(scene.id);
  const localAnchor = local && binding?.source === local && binding.scene === scene;
  const source = localAnchor ? local : approvedFront;
  useLocalCue();
  leaveIceInspection();
  state.scenePreview = { scene, source, slot, anchor: localAnchor ? binding.time : scene.footageSecond, driven: Boolean(localAnchor) };
  state.cueFrame = CUE_FIRST;
  state.cuePlaying = !localAnchor;
  selectCameraPreset('articulation');
  if (!localAnchor && mediaSource('front') === approvedFront) {
    takeManualFrontControl();
    approvedFrontVideo.currentTime = scene.footageSecond;
    void playApprovedFront();
  } else if (localAnchor) {
    local.video.currentTime = binding.time;
    void mediaImporter.play(slot);
  }
  applyArticulationState();
}

function syncSceneFromClip(id, source, time) {
  if (!source || id !== 'front' && id !== 'master') return;
  const binding = clipAnchorAt(id,source,time);
  const scene = source === approvedFront ? footSceneAt(time) : binding?.source === source ? binding.scene : null;
  if (!scene) return;
  if (state.showRunning) return;
  useLocalCue();
  selectPerformanceScene(scene.id);
  state.cuePlaying = false;
  state.scenePreview = {scene,source,slot:id,anchor:source === approvedFront ? scene.footageStart : binding.time,driven:true};
  applyArticulationState();
}

function clipAnchors(slot, source) {
  return [...(clipBindings.get(slot)?.values() ?? [])].filter(marker=>marker.source === source)
    .sort((a,b)=>a.time-b.time);
}

function clipAnchorAt(id,source,time) {
  const markers = clipAnchors(id,source);
  return markers.findLast(marker=>marker.time <= time + .01) ?? markers[0];
}

function localCueEnd() {
  if (state.activePreset === 'ortho_section' && !state.scenePreview) return CUE_LAST;
  return CUE_FIRST + (state.scenePreview?.scene ?? selectedScene()).motionDuration * 30;
}

function scoreTime() {
  if (state.followShow) {
    const scene = ICE_SCENES.findLast(item => item.start <= state.showTime) ?? ICE_SCENES[0];
    const delay = (scene.footageSecond - scene.start % filmLength + filmLength) % filmLength;
    const elapsed = Math.max(0, state.showTime - scene.start - delay);
    return scene.start + Math.min(elapsed, scene.end - scene.start - .001);
  }
  const preview = state.scenePreview;
  if (!preview) return selectedScene().start + cueSeconds();
  if (!preview.driven) return preview.scene.start + cueSeconds();
  const actual = preview.source.video.currentTime;
  if (preview.source === approvedFront) {
    const scene = footSceneAt(actual);
    const frame = (actual - scene.footageStart) / (scene.footageEnd - scene.footageStart);
    return scene.start + THREE.MathUtils.clamp(frame, 0, 1) * scene.motionDuration;
  }
  const markers = clipAnchors(preview.slot,preview.source);
  const index = Math.max(0,markers.findLastIndex(marker=>marker.time <= actual + .01));
  const marker = markers[index];
  if (!marker) return preview.scene.start;
  const end = markers[index+1]?.time ?? preview.source.video.duration;
  const playable = Math.min(marker.scene.motionDuration,end-marker.time);
  const progress = (actual - marker.time) / Math.max(1 / 30,playable);
  return marker.scene.start + THREE.MathUtils.clamp(progress,0,1) * marker.scene.motionDuration;
}
const showJournal = { startEpochMs: null, startCount: 0, seekCount: 0, filmSeekCount: 0 };

function mediaSource(id) {
  return mediaImporter.get(id) ?? (id === 'front' && !approvedFrontFailed ? approvedFront : null);
}

function updateFrontPicture() {
  const source = mediaSource('front');
  const mesh = sceneHandles.frontPicture;
  frontVideoPreview.apply(mesh,
    source?.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? source : null);
  const texture = mesh?.material?.map;
  if (source !== approvedFront || !texture?.isVideoTexture) return;
  texture.onUpdate = () => { frontUploaded = frontPresented; };
  if (observedFrontMesh !== mesh) {
    observedFrontMesh = mesh;
    const original = mesh.onAfterRender;
    mesh.onAfterRender = function (...args) {
      original?.apply(this,args);
      if (this.material?.map?.image !== approvedFrontVideo || !frontUploaded) return;
      const now = performance.now();
      frontDrawn = {...frontUploaded,drawTime:now,showTime:showClockAt(now)};
    };
  }
}

function readMediaControls() {
  const id = mediaSelector.value;
  const source = mediaSource(id);
  const video = source?.video;
  const duration = source?.duration;
  const canPlay = video?.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
  mediaPlay.disabled = !canPlay || !video.paused;
  mediaPause.disabled = !canPlay || video.paused;
  mediaReset.disabled = !mediaImporter.get(id) && mediaImporter.getStatus(id)?.state !== 'loading';
  mediaSeek.disabled = !duration;
  mediaSeek.max = duration ?? 1;
  if (!mediaSeek.matches(':active')) mediaSeek.value = video?.currentTime ?? 0;
  mediaPosition.value = video
    ? video.currentTime.toFixed(1) + ' / ' + (duration?.toFixed(1) ?? '—') + ' s'
    : '—';
}

function showMediaStatus(note) {
  if (!note || note.state === 'original') {
    mediaStatus.textContent = mediaSelector.value !== 'front' ? 'Original source'
      : approvedFrontFailed ? 'Original still · film unavailable' : 'Approved panorama film';
    return;
  }
  const {state:result, details, fileName, savedName} = note;
  const kept = result === 'error' && savedName && savedName !== fileName
    ? ' · still showing ' + savedName
    : '';
  mediaStatus.textContent = (result === 'ready' ? 'Local preview · unverified source/date' : details)
    + (fileName ? ' · ' + fileName : '') + kept;
}

const mediaImporter = createMediaImporter({
  slots: ['front', 'master', ...BAY_LETTERS],
  onChange({id, source}) {
    if (id === 'front') {
      frontUploaded = frontDrawn = null;
      updateFrontPicture();
      if (source) { frontLaunch = null; approvedFrontVideo.pause(); }
      else {
        approvedFrontManual = false;
        approvedFrontPlaybackBlocked = false;
        if (state.followShow) syncApprovedFront(true);
        else void playApprovedFront();
      }
    } else panoramaState.needsRedraw = true;
    if (clipBindings.has(id) && !clipAnchors(id,source).length) clipBindings.delete(id);
    if (id === mediaSelector.value) updateClipBindingLabel();
    if (!source) return;
    const invalidate = () => { if (id !== 'front') panoramaState.needsRedraw = true; };
    for (const event of ['seeked', 'pause', 'loadeddata']) {
      source.video.addEventListener(event, invalidate);
    }
    for (const event of ['timeupdate', 'durationchange', 'play', 'pause', 'ended']) {
      source.video.addEventListener(event, () => {
        if (mediaSelector.value === id) {
          readMediaControls();
          if (event === 'durationchange') updateClipBindingLabel();
        }
      });
    }
    void mediaImporter.play(id);
  },
  onStatus(note) {
    if (mediaSelector.value !== note.id) return;
    showMediaStatus(note);
    readMediaControls();
  },
});
let unbindMediaSlot = () => {};
function bindMediaSlot(id) {
  unbindMediaSlot();
  mediaSelector.value = id;
  unbindMediaSlot = mediaImporter.bindSlot(id, {
    input: mediaInput,
    dropZone: document.getElementById('media-file-drop'),
    reset: mediaReset,
  });
  showMediaStatus(mediaImporter.getStatus(id));
  readMediaControls();
  updateClipBindingLabel();
}

function playApprovedFront() {
  if (mediaSource('front') !== approvedFront || approvedFrontFailed) return;
  if (approvedFrontPlayRequest) return approvedFrontPlayRequest;
  approvedFrontPlayRequest = approvedFrontVideo.play().catch(error => {
    if (error.name === 'AbortError') return;
    approvedFrontPlaybackBlocked = true;
    if (mediaSelector.value === 'front' && mediaSource('front') === approvedFront && !approvedFrontFailed) {
      mediaStatus.textContent = 'Approved panorama film · tap Play';
    }
  }).finally(() => { approvedFrontPlayRequest = null; });
  return approvedFrontPlayRequest;
}

function showClockAt(now) {
  if (state.showRunning && frontLaunch) {
    if (now < frontLaunch.deadline) return showAnchor.time;
    // The exhibit remains operable if a browser cannot present the approved film.
    // The proof will report this launch as unverified rather than infer video timing.
    frontLaunch = null;
    showAnchor = {time:showAnchor.time,at:now};
    showJournal.startEpochMs = performance.timeOrigin + now;
  }
  return state.showRunning
    ? Math.min(SHOW_LENGTH, showAnchor.time + Math.max(0, now - showAnchor.at) * state.showRate / 1000)
    : state.showTime;
}

function wrappedError(actual, expected, duration) {
  return ((actual - expected + duration * 1.5) % duration) - duration / 2;
}

function correctFrontPhase(now, metadata) {
  if (!frontPhaseLock || !state.showRunning || !state.followShow || approvedFrontManual ||
      mediaSource('front') !== approvedFront || approvedFrontVideo.paused || approvedFrontVideo.seeking ||
      !approvedFront.duration || now - metadata.expectedDisplayTime > 50) return;
  const error = wrappedError(metadata.mediaTime, showClockAt(metadata.expectedDisplayTime) % approvedFront.duration,
    approvedFront.duration);
  if (Math.abs(error) > 1 / 12) return;
  frontPhaseLock.error += (error - frontPhaseLock.error) * .04;
  if (now - frontPhaseLock.at < 350) return;
  frontPhaseLock.at = now;
  const bounded = Math.max(-.004, Math.min(.004, -frontPhaseLock.error / 3));
  const trim = Math.abs(frontPhaseLock.error) < .004 ? 0 : Math.round(bounded * 2000) / 2000;
  const rate = state.showRate * (1 + trim);
  if (approvedFrontVideo.playbackRate !== rate) approvedFrontVideo.playbackRate = rate;
}

function onFrontPresentation(now, metadata) {
  frontPresented = {mediaTime:metadata.mediaTime,presentedFrames:metadata.presentedFrames,
    expectedDisplayTime:metadata.expectedDisplayTime,presentationTime:metadata.presentationTime,presentedAt:now};
  if (frontLaunch && state.showRunning && approvedFront.duration && !approvedFrontVideo.seeking) {
    const {target,rate,time} = frontLaunch;
    const delta = wrappedError(metadata.mediaTime,target,approvedFront.duration);
    if (Math.abs(delta) < 1 / 12) {
      // Three's asynchronous video upload can otherwise leave the pre-launch
      // texture on the first show draw, even after the decoder presents zero.
      const texture = sceneHandles.frontPicture?.material?.map;
      if (texture?.image === approvedFrontVideo) {
        frontDrawn = null;
        texture.needsUpdate = true;
        renderer.initTexture(texture);
      }
      const at = metadata.expectedDisplayTime - delta * 1000 / rate;
      showAnchor = {time,at};
      showJournal.startEpochMs = performance.timeOrigin + at;
      frontLaunch = null;
      frontPhaseLock = {error:0,at:now};
    }
  } else correctFrontPhase(now, metadata);
  window.dispatchEvent(new CustomEvent('ant021:video-frame',{detail:{...frontPresented,
    showAtPresentation:showClockAt(metadata.expectedDisplayTime),launchPending:Boolean(frontLaunch)}}));
  frontPresentationHandle = approvedFrontVideo.requestVideoFrameCallback(onFrontPresentation);
}

function seekApprovedFront(time) {
  showJournal.filmSeekCount += 1;
  approvedFrontVideo.currentTime = time;
}

function approvedFrontTiming() {
  const duration = approvedFront.duration;
  if (!state.followShow || approvedFrontManual || mediaSource('front') !== approvedFront || !duration) return null;
  const expected = state.showTime % duration;
  return { expected, drift:wrappedError(approvedFrontVideo.currentTime,expected,duration) };
}

function syncApprovedFront(force = false) {
  const timing = approvedFrontTiming();
  if (!timing) { frontLaunch = frontPhaseLock = null; return; }
  const video = approvedFrontVideo;
  if ((force || !frontPhaseLock) && video.playbackRate !== state.showRate) video.playbackRate = state.showRate;
  if (!state.showRunning) {
    frontLaunch = frontPhaseLock = null;
    if (!video.paused) video.pause();
    if (force && Math.abs(video.currentTime - timing.expected) > 1 / 48) seekApprovedFront(timing.expected);
    return;
  }
  if (force) {
    frontPhaseLock = null;
    if (video.requestVideoFrameCallback) {
      frontLaunch = {target:timing.expected,rate:state.showRate,time:state.showTime,deadline:performance.now()+2000};
      showJournal.startEpochMs = null;
    }
    if (Math.abs(video.currentTime - timing.expected) > 1 / 48) seekApprovedFront(timing.expected);
  }
  if (state.showRunning && video.paused && !video.seeking && !approvedFrontPlaybackBlocked) void playApprovedFront();
}

function takeManualFrontControl() {
  frontLaunch = frontPhaseLock = null;
  approvedFrontManual = true;
  approvedFrontPlaybackBlocked = false;
  approvedFrontVideo.playbackRate = 1;
}

approvedFrontVideo.addEventListener('loadeddata', () => {
  updateFrontPicture();
  syncApprovedFront(!state.showRunning);
  if (mediaSelector.value === 'front') readMediaControls();
});
approvedFrontVideo.addEventListener('error', () => {
  approvedFrontFailed = true;
  updateFrontPicture();
  if (mediaSelector.value !== 'front') return;
  showMediaStatus(mediaImporter.getStatus('front'));
  readMediaControls();
});
for (const event of ['timeupdate', 'durationchange', 'play', 'pause', 'ended']) {
  approvedFrontVideo.addEventListener(event, () => {
    if (mediaSelector.value === 'front' && mediaSource('front') === approvedFront) readMediaControls();
  });
}

mediaSelector.addEventListener('change', () => bindMediaSlot(mediaSelector.value));
for (const picker of scenePickers) picker.addEventListener('change', () => {
  selectPerformanceScene(picker.value);
  if (ice) applyArticulationState();
});
for (const id of ['play-ice-scene','play-archive-scene']) byId(id).addEventListener('click',playScenePreview);
byId('bind-clip-scene').addEventListener('click', () => {
  const id = mediaSelector.value;
  const source = mediaImporter.get(id);
  if (!source) return;
  const scene = selectedScene();
  const markers = clipBindings.get(id) ?? new Map();
  for (const [key,marker] of markers) {
    if (Math.abs(marker.time-source.video.currentTime) < 1/30) markers.delete(key);
  }
  markers.set(scene.id,{source,scene,time:source.video.currentTime});
  clipBindings.set(id,markers);
  updateClipBindingLabel();
});
mediaPlay.addEventListener('click', () => {
  const id = mediaSelector.value;
  if (mediaSource(id) === approvedFront) {
    takeManualFrontControl();
    void playApprovedFront();
  } else void mediaImporter.play(id);
});
mediaPause.addEventListener('click', () => {
  const source = mediaSource(mediaSelector.value);
  if (source === approvedFront) takeManualFrontControl();
  source?.video.pause();
});
mediaSeek.addEventListener('input', () => {
  const id = mediaSelector.value;
  const time = Number(mediaSeek.value);
  syncSceneFromClip(id, mediaSource(id), time);
  if (mediaSource(id) === approvedFront) {
    takeManualFrontControl();
    seekApprovedFront(time);
  } else mediaImporter.seek(id, time);
  if (id !== 'front') panoramaState.needsRedraw = true;
});
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  frontVideoPreview.restore();
  mediaImporter.dispose();
  if (frontPresentationHandle !== null) approvedFrontVideo.cancelVideoFrameCallback?.(frontPresentationHandle);
  approvedFrontVideo.pause();
  approvedFrontVideo.removeAttribute('src');
  approvedFrontVideo.load();
});
bindMediaSlot('master');
if (approvedFrontVideo.requestVideoFrameCallback) {
  frontPresentationHandle = approvedFrontVideo.requestVideoFrameCallback(onFrontPresentation);
}
approvedFrontVideo.src = new URL('./media/' + approvedFront.fileName, import.meta.url).href;
void playApprovedFront();

// Arrival Walk smooth spline
const arrivalPosCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(1.85, 1.58, -8.15),
  new THREE.Vector3(2.18, 1.58, -7.25),
  new THREE.Vector3(2.45, 1.58, -5.85),
  new THREE.Vector3(3.85, 1.58, -5.35),
]);
const arrivalTargetCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(2.22, 1.54, -7.10),
  new THREE.Vector3(2.75, 1.50, -6.15),
  new THREE.Vector3(3.85, 1.40, -6.78),
  new THREE.Vector3(4.38, 1.34, -7.00),
]);

// Cancel animated camera moves if user manually interacts
controls.addEventListener('start', () => {
  state.arrivalWalk.active = false;
  state.camTween.active = false;
});

function smoothstep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function setStatus(kind, msg) {
  statusDot.className = `status-dot ${kind}`;
  statusText.textContent = msg;
}

function cueSeconds() {
  return (state.cueFrame - CUE_FIRST) / 30;
}

function activeRecord(bay) {
  const picked = panoramaState.zones[bay].recordChoice;
  const id = picked === undefined ? panoramaState.automaticRecords[bay] : picked;
  return TRUST_SHOW_RECORDS[id] ?? null;
}

function updateArchiveInspector(bay) {
  const zone = panoramaState.zones[bay];
  const record = activeRecord(bay);
  const automatic = panoramaState.automaticRecords[bay];
  archivePicker.replaceChildren(
    new Option(automatic ? 'Follow show · ' + TRUST_SHOW_RECORDS[automatic].title : 'Follow show', 'automatic'),
    new Option('Scenic coast', 'scenic'),
    ...TRUST_SHOW_ZONES[bay].map(id => new Option(TRUST_SHOW_RECORDS[id].title,id))
  );
  archivePicker.value = zone.recordChoice === undefined ? 'automatic' : zone.recordChoice ?? 'scenic';
  archiveCaption.textContent = record ? `${record.date} · ${record.credit}` : '';
  archiveCaption.hidden = !record;
  archiveSource.hidden = !record?.sourceUrl;
  if (record?.sourceUrl) archiveSource.href = record.sourceUrl;
  else archiveSource.removeAttribute('href');
}

function updateTrustBeat(phase, seconds) {
  const beat = TRUST_SHOW_BEATS[phase];
  const records = {};
  for (const id of beat.recordIds) {
    const {bay} = TRUST_SHOW_RECORDS[id];
    if (!records[bay] || seconds >= beat.start + 10) records[bay] = id;
  }
  const old = panoramaState.automaticRecords;
  if (beat === panoramaState.beat && BAY_LETTERS.every(bay => records[bay] === old[bay])) return;
  panoramaState.beat = beat;
  panoramaState.automaticRecords = records;
  byId('show-story').textContent = beat.caption;
  if (state.selectedBay) updateArchiveInspector(state.selectedBay);
  panoramaState.needsRedraw = true;
}

function updateShowTransport(forceFront = false, playMappedSounds = false) {
  const seconds = state.showTime;
  const phase = SHOW_STARTS.findLastIndex(start => seconds >= start);
  const stamp = String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(Math.floor(seconds % 60)).padStart(2,'0');
  byId('show-readout').textContent = stamp + ' · ' + SHOW_PHASES[phase] + (ROAM.some(([start,end]) => seconds >= start && seconds < end) ? ' · Roaming' : '');
  byId('show-time').value = String(Math.floor(seconds));
  byId('show-run').textContent = state.showRunning ? 'Pause show' : 'Play show';
  byId('show-run').setAttribute('aria-pressed',String(state.showRunning));
  updateTrustBeat(phase,seconds);
  if (state.showPhase !== phase) {
    state.showPhase = phase;
    leds?.setShowPhase(phase);
    reviewSound.setMood(SHOW_PHASES[phase]);
  }
  if (state.followShow) {
    const coastStart = SHOW_COAST_CUE_STARTS.findLast(start => start <= seconds);
    state.cueFrame = coastStart === undefined ? CUE_FIRST : Math.min(CUE_LAST,CUE_FIRST + (seconds - coastStart) * 30);
    tickLanding(0);
    applyArticulationState(playMappedSounds);
    syncApprovedFront(forceFront);
  }
}

function useLocalCue() {
  if (!state.followShow) return;
  state.showTime = showClockAt(performance.now());
  state.followShow = state.showRunning = false;
  if (!approvedFrontManual) {
    approvedFrontVideo.playbackRate = 1;
    void playApprovedFront();
  }
  updateShowTransport();
}

function updateWater(dt) {
  if (!wallWater) return;
  const cue = cueSeconds();
  const follow = waterFields.follow.checked;
  const {wall} = currentPerformance.scene;
  const level = follow ? wall.level + .24 * currentPerformance.energy : Number(waterFields.level.value) / 100;
  const surge = follow ? wall.surge : Number(waterFields.surge.value) / 100;
  state.waterLevel = THREE.MathUtils.lerp(state.waterLevel, Math.min(1,level), 1 - Math.exp(-5 * dt));
  wallWater.setWater({level:state.waterLevel,surge,tint:follow ? wall.colour : waterFields.tint.value,
    finish:waterFields.finish.value,emphasis:follow ? wall.finish : 'all',time:follow ? currentPerformance.seconds : cue});
  byId('water-level-value').textContent = Math.round(state.waterLevel * 100) + '%';
}

function readAutomationState() {
  return {
    lights:{fixtures:roomLighting.getOverrides(),mood:state.mood,level:state.lightIntensityPct,fissures:state.fissureLightsOn},
    leds:leds.getState().cue,
    sound:reviewSound.getMix(),
    wall:Object.fromEntries(Object.entries(waterFields).map(([key,input])=>[key,key==='follow'?input.checked:input.value])),
  };
}

function applyAutomationState(value) {
  const {lights,wall} = value;
  if (lights) {
    roomLighting.setOverrides(lights.fixtures);
    if (Object.hasOwn(MOODS,lights.mood)) state.mood = lights.mood;
    if (Number.isFinite(lights.level)) state.lightIntensityPct = THREE.MathUtils.clamp(lights.level,0,200);
    if (typeof lights.fissures === 'boolean') state.fissureLightsOn = lights.fissures;
    sliderLightIntensity.value = String(state.lightIntensityPct);
  }
  if (wall) {
    for (const [key,input] of Object.entries(waterFields)) {
      if (key === 'follow') {
        if (typeof wall[key] === 'boolean') input.checked = wall[key];
      } else if (typeof wall[key] === 'string') input.value = wall[key];
      if (key === 'finish' && !input.value) input.value = 'all';
    }
  }
  if (value.leds) leds.importCues(value.leds,false);
  if (value.sound) reviewSound.setMix(value.sound);
  applyLightingState();
}

function startAutomationClock(frame) {
  landing.reset();
  leaveIceInspection();
  state.scenePreview = null;
  state.cuePlaying = false;
  state.followShow = state.showRunning = true;
  state.showTime = frame / 30;
  const now = performance.now();
  showAnchor = {time:state.showTime,at:now};
  showJournal.startCount += 1;
  showJournal.startEpochMs = performance.timeOrigin + now;
  approvedFrontManual = false;
  approvedFrontPlaybackBlocked = false;
  updateShowTransport(true);
}

function mountCaptionRail(root) {
  const original = root.getObjectByName('Act1_Caption_0_Intact');
  if (!original) return;
  const bounds = new THREE.Box3().setFromObject(original);
  if (bounds.isEmpty()) return;
  const face = document.createElement('canvas');
  face.width = 1536;
  face.height = 128;
  const context = face.getContext('2d');
  const texture = new THREE.CanvasTexture(face);
  texture.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.28, .19), new THREE.MeshBasicMaterial({
    map:texture, transparent:true, depthWrite:false, toneMapped:false
  }));
  const center = bounds.getCenter(new THREE.Vector3());
  center.z = bounds.max.z + .008;
  plane.position.copy(root.worldToLocal(center));
  plane.name = 'Vertical ice caption · above rear picture';
  plane.renderOrder = 2;
  root.add(plane);
  captionRail = {face,context,texture,text:null};
}

function updateCaptionRail(text) {
  if (!captionRail || captionRail.text === text) return;
  const {context,face,texture} = captionRail;
  context.clearRect(0,0,face.width,face.height);
  context.fillStyle = '#f1f7fc';
  context.font = '600 45px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text,face.width/2,face.height/2,face.width-48);
  texture.needsUpdate = true;
  captionRail.text = text;
}

const landingPhases = {
  ready:'Intact ice · ready', 'lowering-ice':'Ice opening', approach:'Entering the ice',
  'extend-board':'Board lowering', hold:'Berthed', 'retract-board':'Board lifting',
  reverse:'Backing away', 'restore-ice':'Ice returning', rest:'Intact ice · ready',
  blocked:'Show controls the ice', paused:'Holding position',
};

function tickLanding(dt) {
  if (!landingVessel) return;
  const showSeconds = state.followShow ? state.showTime : null;
  const playingClip = state.scenePreview?.driven && !state.scenePreview.source.video.paused;
  const occupied = state.showRunning || playingClip || state.cuePlaying
    || state.isolated || state.iceOnly || Boolean(showSeconds !== null && act1WaterEntryAt(showSeconds));
  landingPose = landing.update(dt,{showSeconds,locked:Boolean(occupied)});
  const manual = state.loaded && landingAvailable && landingPose.available && !landingPose.showOwned;
  landingBay.disabled = !manual || !['ready','rest'].includes(landingPose.phase);
  landingFocus.disabled = !state.loaded || !landingAvailable;
  landingButtons.approach.disabled = !manual || landingPose.moving || landingPose.board >= 1;
  landingButtons.hold.disabled = !manual || !landingPose.moving;
  landingButtons.reverse.disabled = !manual || ['ready','rest'].includes(landingPose.phase);
  landingButtons.reset.disabled = !manual;
  const message = landingPhases[landingPose.phase] ?? (occupied ? 'Show controls the ice' : 'Intact ice · ready');
  if (landingStatus.textContent !== message) landingStatus.textContent = message;
}

function focusLanding() {
  if (!state.loaded) return;
  const route = LANDING_LAYOUT[landingPose?.showOwned ? landingPose.bay : landingBay.value];
  if (!route) return;
  const framing = 2*Math.atan(.25 / Math.max(.24,canvas.clientWidth / Math.max(1,canvas.clientHeight))) * 180/Math.PI;
  CAMERA_PRESETS.landing = {label:'Boat Landing',pos:[route.x,state.eyeHeight,route.shoreZ+.81],
    target:[route.x,.99,route.shoreZ-.016], fov:THREE.MathUtils.clamp(framing,47,92),ortho:false};
  selectCameraPreset('landing');
}

function warmLandingDraws() {
  if (!landingAvailable) return;
  const bay = LANDING_SHOW.bay;
  const route = LANDING_LAYOUT[bay];
  const camera = perspCamera.clone();
  camera.position.set(route.x,state.eyeHeight,route.shoreZ+.81);
  camera.lookAt(route.x,.99,route.shoreZ-.016);
  try {
    for (const seconds of [5,10]) {
      const pose = sampleBoatLanding(LANDING_LAYOUT,bay,seconds);
      ice.update({elapsed:0,epoch:0},[],undefined,pose.offsets);
      landingVessel.update(pose);
      renderer.render(scene,camera);
    }
    renderer.getContext().finish();
  } finally {
    ice.update({elapsed:0,epoch:0},[]);
    landingVessel.update({active:false});
  }
}

function updateCoastMotion(now, force = false, playMappedSounds = false) {
  if (!ice) return;
  const elapsed = cueSeconds();
  const performanceTime = scoreTime();
  if (currentPerformance.seconds !== performanceTime) currentPerformance = icePerformanceAt(performanceTime);
  waterEntry = state.followShow && !state.isolated ? act1WaterEntryAt(state.showTime) : null;
  const calving = !state.followShow && !state.scenePreview && !state.isolated && state.activePreset === 'ortho_section' ? act1CalvingAt(ACT1_CALVING_START + elapsed) : null;
  const visiting = [];
  for (const bay of BAY_LETTERS) {
    const zone = panoramaState.zones[bay];
    const age = zone.eventStartedAt === null ? Infinity : (now - zone.eventStartedAt) / 1000;
    if (zone.localEvent && age >= COAST_EVENT_LENGTH) {
      zone.localEvent = false;
      zone.eventStartedAt = null;
      if (state.selectedBay === bay) {
        btnZoneEvent.textContent = 'Local Event: OFF';
        btnZoneEvent.classList.remove('on');
      }
    }
    if (!state.isolated && !(landingPose?.active && landingPose.bay===bay) &&
        age >= 0 && age < COAST_EVENT_LENGTH && zone.localEvent) {
      visiting.push({ ...COAST_VISITOR_CUE, id: `visitor-${bay}`, target: bay, start: elapsed - age,
        height: COAST_BAY_TRAVEL[zone.index], pattern: zone.index % 2 ? 'shore' : 'fracture' });
    }
  }
  const landingStamp = landingPose?.active ? `${landingPose.bay}:${landingPose.seconds}` : null;
  if (!force && elapsed === lastCoastMotion.elapsed &&
      performanceTime === lastCoastMotion.performanceTime && !visiting.length &&
      !lastCoastMotion.visitorActive && landingStamp===lastCoastMotion.landingStamp) return;
  const cues = state.isolated ? [] : waterEntry ? waterEntry.cues : calving ? [...ACT1_CALVING_CUES, ...visiting] : visiting;
  const field = !state.isolated && !waterEntry && !calving && currentPerformance.active ? currentPerformance.offsetAt : undefined;
  ice.update({ elapsed:waterEntry ? state.showTime : elapsed, epoch: 0 }, cues, field,
    landingPose?.active ? landingPose.offsets : undefined);
  const driven = state.scenePreview?.driven && state.scenePreview.source.video;
  const clipAdvancing = driven && !driven.paused && !driven.seeking && performanceTime >= lastCoastMotion.performanceTime &&
    performanceTime - lastCoastMotion.performanceTime < 1;
  const advancing = state.showRunning || state.cuePlaying || clipAdvancing || visiting.length > 0 || landingPose?.moving;
  cellSounds?.sample({emit:playMappedSounds && state.loaded && !state.isolated && advancing});
  const cueLights = [...(waterEntry?.lights ?? calving?.lights ?? [])];
  for (const [id,offset] of landingPose?.offsets ?? []) {
    const level = Math.min(1,-offset/landingLimits[id]);
    if (level >0) cueLights.push({id,colour:'#87dfff',intensity:Math.round(level*16)/100});
  }
  ice.setCueLights(roomLighting?.iceCueLights(cueLights) ?? cueLights);
  lastCoastMotion = { elapsed, performanceTime, visitorActive: visiting.length > 0, landingStamp };

  for (const bay of BAY_LETTERS) {
    const zone = panoramaState.zones[bay];
    const response = coastBays[bay];
    const age = zone.eventStartedAt === null ? Infinity : (now - zone.eventStartedAt) / 1000;
    const visitorPulse = state.isolated || !zone.localEvent ? 0 : smoothstep01(age / 1.2) * (1 - smoothstep01((age - 2.2) / 3.45));
    const lift = state.isolated ? 0 : ice.bayMotion(bay);
    const releasePulse = bay === 'E' ? (waterEntry?.waterPulse ?? calving?.waterPulse ?? 0) * .84 : 0;
    const pulse = Math.max(visitorPulse * .8, releasePulse, THREE.MathUtils.clamp(Math.abs(lift) / .038, 0, 1));
    if (lift !== response.lift || pulse !== response.pulse) {
      panoramaState.needsRedraw = true;
    }
    response.lift = lift;
    response.pulse = pulse;
  }
}

function updateCoastLook(now) {
  if (!ice) return;
  for (const bay of BAY_LETTERS) {
    const response = coastBays[bay];
    const light = coastDesk.get(bay);
    const colour = light?.colour ?? currentPerformance.scene.wall.colour;
    if (response.colour !== colour && response.pulse > 0) panoramaState.needsRedraw = true;
    response.colour = colour;
    const ambient = state.fissureLightsOn ? response.pulse * .16 * state.lightIntensityPct / 100 * (light?.cueScale ?? 1) : 0;
    const intensity = ambient + (light?.intensity ?? 0) * (.10 + .18 * response.pulse);
    const output = {colour,white:light?.white ?? currentPerformance.scene.wall.white,intensity};
    ice.setBayLight(bay,roomLighting?.look('ICE-'+bay,output) ?? output);
  }
  articulatedSea?.update({ time: state.followShow ? state.showTime : state.cuePlaying ? cueSeconds() : now / 1000,
    bays: coastBays, level: state.waterLevel, calvingCalm:waterEntry?.calm ?? 0,
    surge: waterFields.follow.checked ? currentPerformance.scene.wall.surge : Number(waterFields.surge.value) / 100,
    tint: waterFields.follow.checked ? currentPerformance.scene.wall.colour : waterFields.tint.value });
}

function applyArticulationState(playMappedSounds = false) {
  const elapsed = cueSeconds();
  updateCoastMotion(performance.now(), true, playMappedSounds);
  const chapter = currentPerformance.scene;
  const stamp = Math.floor(currentPerformance.seconds * 30);
  cueTimeLabel.textContent = `${elapsed.toFixed(1)} s`;
  captionTc.textContent = `f=${stamp} · 30 fps`;
  sliderCueFrame.max = String(localCueEnd());
  sliderCueFrame.value = String(Math.round(state.cueFrame));
  const hasLanding = landingPose?.active && (landingPose.showOwned || landingPose.phase!=='ready');
  captionPhasePill.textContent = state.isolated ? 'INSPECT' : waterEntry ? 'BAY E' : hasLanding ? `BAY ${landingPose.bay}` : `${chapter.index + 1} / 8`;
  captionPhasePill.className = 'phase-pill ' + (state.isolated ? 'isolated' : 'intact');
  const landingCaption = hasLanding ? `Boat landing · ${landingPhases[landingPose.phase]}` : null;
  captionText.textContent = state.isolated ? `${state.isolated} · Vertical travel` : waterEntry?.caption ?? landingCaption ?? chapter.title;
  byId('scene-archive-note').textContent = chapter.caption;
  const archiveRecord = state.selectedBay ? activeRecord(state.selectedBay) : null;
  updateCaptionRail(waterEntry?.caption ?? landingCaption ?? (!state.isolated && (archiveRecord?.caption ?? panoramaState.beat?.caption) || chapter.title));

}

function openReviewTab(name) {
  if (name !== 'ice' && (state.iceOnly || state.isolated)) leaveIceInspection();
  for (const tab of document.querySelectorAll('[data-review-tab]')) {
    const selected = tab.dataset.reviewTab === name;
    tab.setAttribute('aria-pressed', String(selected));
    tab.classList.toggle('active', selected);
  }
  for (const panel of document.querySelectorAll('[data-review-panel]')) {
    panel.hidden = panel.dataset.reviewPanel !== name;
  }
  byId('control-rail').scrollTop = 0;
  if (name==='landing' && !landingPanelOpened) {
    landingPanelOpened = true;
    landing.select(landingBay.value);
    tickLanding(0);
  }
}

function setIceOnly(value) {
  state.iceOnly = Boolean(value);
  iceOnlyButton.setAttribute('aria-pressed',String(state.iceOnly));
  iceOnlyButton.textContent = state.iceOnly ? 'Show room context' : 'Ice only';
  if (roomRoot) roomRoot.visible = !state.iceOnly;
  if (wallWater) wallWater.group.visible = !state.iceOnly;
  byId('btn-exit-ice-inspection').hidden = !state.iceOnly;
}

function leaveIceInspection() {
  if (state.isolated) isolateCell(null);
  if (state.iceOnly || state.activePreset === 'articulation_plan') selectCameraPreset('visitor');
}

function planView() {
  if (!ice) return;
  state.arrivalWalk.active = state.camTween.active = false;
  controls.enabled = false;
  renderer.clippingPlanes = [];
  const focus = state.isolated && ice.focus(state.isolated);
  const [x,y,z] = focus?.center ?? [4.38,1.15,-7.055];
  const aspect = canvas.clientWidth / Math.max(1,canvas.clientHeight);
  const footprint = focus?.footprint ?? [];
  const halfWidth = focus ? 1.5 * Math.max(.022, ...footprint.map(point => Math.abs(point[0] - x))) : 1.48;
  const halfHeight = focus ? 1.5 * Math.max(.022, ...footprint.map(point => Math.abs(point[1] - z))) : .25;
  // The legacy left overlay occupies part of the canvas. A docked panel has its own column.
  const bounds = canvas.getBoundingClientRect();
  const railBounds = byId('control-rail').getBoundingClientRect();
  const coveredLeft = railBounds.left < bounds.left + bounds.width * .1
    ? Math.max(0, Math.min(railBounds.right, bounds.right) - bounds.left) : 0;
  const rail = window.innerWidth > 760 && bounds.width ? Math.min(.44, coveredLeft / bounds.width) : 0;
  const fittedHalf = Math.max(halfHeight,halfWidth / (aspect * (1 - rail)));
  const width = fittedHalf * aspect;
  planCamera.left = -width * (1 + rail);
  planCamera.right = width * (1 - rail);
  planCamera.top = fittedHalf * 1.22;
  planCamera.bottom = -fittedHalf * .78;
  planCamera.position.set(x,y+4,z);
  planCamera.lookAt(x,y,z);
  planCamera.updateProjectionMatrix();
  activeCamera = planCamera;
}

function populateCells(bay, preferred) {
  if (!ice) return;
  const ids = ice.addresses(bay);
  cellBay.value = bay;
  cellPicker.replaceChildren(...ids.map(id => new Option(id,id)));
  if (ids.includes(preferred)) cellPicker.value = preferred;
  updateCellSoundControls();
  byId('cell-readout').textContent = `${ids.length} nodes in Bay ${bay} · ${ice.addresses(BAY_LETTERS).length} across A–H`;
}

function chooseCell(id) {
  const detail = ice?.focus(id);
  if (!detail) return;
  if (cellBay.value !== detail.bay) populateCells(detail.bay,id);
  cellPicker.value = id;
  updateCellSoundControls();
  byId('cell-readout').textContent = `Selected ${id} · row ${detail.row}, column ${detail.column}`;
}

function updateCellSoundControls(message = '') {
  const available = Boolean(cellSounds && cellPicker.value);
  const clip = cellSounds?.get(cellPicker.value) ?? '';
  cellSoundPicker.value = clip;
  cellSoundPicker.disabled = cellSoundBay.disabled = !available;
  cellSoundBay.textContent = clip ? 'Apply to bay' : 'Clear bay sound';
  cellSoundPreview.disabled = !available || !clip;
  cellSoundStatus.textContent = message;
}

function isolateCell(id) {
  if (!ice) return;
  state.isolated = id || null;
  isolateButton.textContent = id ? 'Show all nodes' : 'Isolate node';
  isolateButton.setAttribute('aria-pressed',String(Boolean(id)));
  heightSlider.value = '0';
  byId('cell-height-readout').textContent = '0 mm';
  ice.setOverride(null);
  ice.setSolo(id || null);
  if (id) {
    chooseCell(id);
    setIceOnly(true);
    selectCameraPreset('articulation_plan');
    byId('cell-readout').textContent = `${id} · Individual inspection`;
  } else if (state.activePreset === 'articulation_plan') planView();
  applyArticulationState();
}

function walkRoom(action) {
  if (state.activePreset === 'articulation_plan' || activeCamera !== perspCamera || state.iceOnly) return;
  state.arrivalWalk.active = state.camTween.active = false;
  const offset = new THREE.Vector3().subVectors(controls.target,perspCamera.position);
  if (action === 'turnLeft' || action === 'turnRight') {
    offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP,action === 'turnLeft' ? .17 : -.17);
    controls.target.copy(perspCamera.position).add(offset);
  } else {
    const forward = new THREE.Vector3(offset.x,0,offset.z).normalize();
    const side = new THREE.Vector3().crossVectors(forward,THREE.Object3D.DEFAULT_UP);
    const travel = action === 'left' ? side.multiplyScalar(-.20) : action === 'right' ? side.multiplyScalar(.20)
      : forward.multiplyScalar(action === 'forward' ? .20 : -.20);
    const [x,z] = step([perspCamera.position.x,-perspCamera.position.z],travel.x,-travel.z);
    perspCamera.position.set(x,state.eyeHeight,-z);
    controls.target.copy(perspCamera.position).add(offset);
  }
  controls.update();
}

function attachRoomLighting() {
  function groupOf(light) {
    const source = `${light.userData.name ?? light.name} ${light.parent?.userData.name ?? light.parent?.name ?? ''}`;
    const west = source.match(/Fissure reveal.{0,50}?West concealed (\d{2})/i);
    if (west) return 'WEST-' + west[1];
    const recess = source.match(/AGY_WallLight_(E01|E02|W01)/i);
    if (recess) return recess[1].toUpperCase();
    if (/AGY_BayE_Pocket/i.test(source)) return 'E-POCKET';
    return source.match(/(?:^|[^a-z0-9])(LX0[1-8])(?=$|[^0-9])/i)?.[1].toUpperCase() ?? null;
  }
  const fixtures = {};
  for (const light of [...sceneHandles.wallLights,...sceneHandles.roomKhrLights]) {
    const key = groupOf(light);
    if (key) (fixtures[key] ??= []).push(light);
  }
  for (const bay of BAY_LETTERS) {
    fixtures['ICE-' + bay] = [{ colour: panoramaState.zones[bay].eventColor,
      apply(output) { coastDesk.set(bay, output); } }];
  }
  return createLedControls({THREE,scene,container:byId('led-controls'),wallWater,fixtures});
}

function applyLightingState() {
  const moodSpec = MOODS[state.mood] || MOODS.glacial;
  const pct = state.lightIntensityPct / 100;

  scene.background.setHex(moodSpec.bgHex);
  hemiLight.color.setHex(moodSpec.skyHex);
  hemiLight.groundColor.setHex(moodSpec.groundHex);
  hemiLight.intensity = moodSpec.hemi * (0.65 + 0.35 * pct);

  for (const wl of sceneHandles.wallLights) {
    wl.visible = state.fissureLightsOn && pct > 0;
    wl.color.setHex(moodSpec.wallHex);
    wl.intensity = state.fissureLightsOn ? wl.userData.baseIntensity * moodSpec.wallMul * pct : 0;
  }

  for (const mat of sceneHandles.recessMaterials) {
    if (mat && mat.emissive) {
      mat.emissive.setHex(moodSpec.wallHex);
      mat.emissiveIntensity = state.fissureLightsOn ? 0.24 * moodSpec.wallMul * pct : 0.0;
    }
  }

  for (const kl of sceneHandles.roomKhrLights) {
    kl.intensity = kl.userData.baseIntensity * (0.75 + 0.35 * pct);
  }

  for (const sl of sceneHandles.stationLights) {
    sl.intensity = sl.userData.baseIntensity * (0.8 + 0.3 * pct);
  }

  btnFissureLights.textContent = `Fissure Lights: ${state.fissureLightsOn ? 'ON' : 'OFF'}`;
  btnFissureLights.classList.toggle('on', state.fissureLightsOn);
  btnFissureLights.setAttribute('aria-pressed', String(state.fissureLightsOn));
  lightStateLabel.textContent = `${state.fissureLightsOn ? 'ON' : 'OFF'} · ${state.lightIntensityPct}%`;
  valLightIntensity.textContent = `${state.lightIntensityPct}%`;
  const follow = waterFields.follow.checked && (state.followShow || state.scenePreview || state.cuePlaying);
  const wall = follow ? currentPerformance.scene.wall : null;
  const wallBase = {colour:wall?.colour ?? '#' + moodSpec.wallHex.toString(16).padStart(6,'0'),
    intensity:state.fissureLightsOn ? pct * (wall?.intensity ?? 1) : 0,white:wall?.white ?? .42};
  westBalance?.apply({colour:wallBase.colour,level:wallBase.intensity * moodSpec.wallMul});
  if (leds) leds.reapply({wallBase});
  else wallWater?.setLighting(wallBase);
}

function setActiveCamera(useOrtho) {
  controls.enabled = true;
  if (useOrtho) {
    activeCamera = orthoCamera;
    renderer.clippingPlanes = [BAY_E_CLIP_PLANE];
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const asp = w / Math.max(1, h);
    orthoCamera.left = -orthoHalfH * asp;
    orthoCamera.right = orthoHalfH * asp;
    orthoCamera.top = orthoHalfH;
    orthoCamera.bottom = -orthoHalfH;
    orthoCamera.zoom = 1;
    orthoCamera.updateProjectionMatrix();
  } else {
    activeCamera = perspCamera;
    renderer.clippingPlanes = [];
    perspCamera.zoom = 1;
    perspCamera.updateProjectionMatrix();
  }
  controls.object = activeCamera;
  controls.update();
}

function selectCameraPreset(presetKey) {
  state.activePreset = presetKey;
  ice?.setPlanSeams?.(presetKey === 'articulation_plan');
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === presetKey);
  });

  if (presetKey === 'articulation_plan') {
    setIceOnly(true);
    activeCamLabel.textContent = state.isolated ? state.isolated + ' · Top Down' : 'Ice Field · Top Down';
    planView();
    return;
  }
  if (presetKey !== 'articulation') {
    if (state.isolated) isolateCell(null);
    setIceOnly(false);
  }
  if (presetKey === 'arrival') {
    state.camTween.active = false;
    setActiveCamera(false);
    perspCamera.fov = 56;
    perspCamera.updateProjectionMatrix();
    state.arrivalWalk.active = true;
    state.arrivalWalk.t = 0;
    activeCamLabel.textContent = 'Arrival Walk';
    return;
  }

  const preset = CAMERA_PRESETS[presetKey];
  if (!preset) return;
  state.arrivalWalk.active = false;
  activeCamLabel.textContent = preset.label;

  if (preset.ortho) {
    state.camTween.active = false;
    setActiveCamera(true);
    orthoCamera.position.set(...preset.pos);
    controls.target.set(...preset.target);
    orthoCamera.lookAt(controls.target);
    controls.update();
    return;
  }

  setActiveCamera(false);
  state.camTween.active = true;
  state.camTween.t = 0;
  state.camTween.startPos.copy(perspCamera.position);
  state.camTween.endPos.set(...preset.pos);
  if (presetKey === 'visitor') state.camTween.endPos.y = state.eyeHeight;
  if (presetKey === 'articulation' && state.isolated) {
    const target = new THREE.Vector3(...ice.focus(state.isolated).center);
    state.camTween.endPos.copy(target).add(new THREE.Vector3(.11,.12,.14));
  }
  state.camTween.startTarget.copy(controls.target);
  state.camTween.endTarget.set(...preset.target);
  if (presetKey === 'articulation' && state.isolated) state.camTween.endTarget.fromArray(ice.focus(state.isolated).center);
  state.camTween.startFov = perspCamera.fov;
  state.camTween.endFov = preset.fov;
}

function selectBay(letter) {
  state.selectedBay = letter;
  applyArticulationState();
  document.querySelectorAll('.bay-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bay === letter);
  });

  if (!letter) {
    bayZoneControls.classList.add('hidden');
    bayInspector.textContent = 'Select a bay to browse its records.';
    return;
  }

  const zState = panoramaState.zones[letter];
  bayInspector.textContent = `${letter} · ${BAY_TITLES[zState.index]}`;

  bayZoneControls.classList.remove('hidden');
  document.querySelectorAll('.phase-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.phase === zState.phase);
  });
  btnZoneEvent.textContent = `Local Event: ${zState.localEvent ? 'ON' : 'OFF'}`;
  btnZoneEvent.classList.toggle('on', zState.localEvent);
  updateArchiveInspector(letter);
  if (mediaSelector.value !== letter) bindMediaSlot(letter);
}

// Load GLB
async function loadPackagedModel(loader) {
  const parts = document.querySelector('meta[name="ant021-model-parts"]')?.content.split(' ').filter(Boolean);
  if (!parts?.length) return null;
  let received = 0;
  const buffers = await Promise.all(parts.map(async part => {
    const response = await fetch(part);
    if (!response.ok) throw Error('Scene part unavailable (' + response.status + ')');
    const bytes = await response.arrayBuffer();
    loadingProgress.textContent = 'Scene data · ' + (++received) + '/' + parts.length;
    return bytes;
  }));
  const bytes = new Uint8Array(buffers.reduce((total,part) => total + part.byteLength,0));
  let offset = 0;
  for (const part of buffers) {
    bytes.set(new Uint8Array(part),offset);
    offset += part.byteLength;
  }
  const header = new DataView(bytes.buffer);
  if (header.getUint32(0,true) !== 0x46546c67 || header.getUint32(8,true) !== bytes.byteLength) {
    throw Error('Scene transfer failed its length and GLB identity checks.');
  }
  return loader.parseAsync(bytes.buffer,new URL('./',location.href).href);
}

async function loadSceneGlb() {
  const loader = new GLTFLoader();
  try {
    const gltf = (await loadPackagedModel(loader)) ?? await loader.loadAsync('./ant021_r08_agy_review.glb', (evt) => {
      if (evt.total > 0) {
        const pct = Math.round((evt.loaded / evt.total) * 100);
        loadingProgress.textContent = `Fetching ant021_r08_agy_review.glb · ${pct}%`;
      }
    });

    const root = gltf.scene;
    roomRoot = root;
    scene.add(root);
    scene.updateMatrixWorld(true);

    root.traverse((obj) => {
      const sourceName = obj.userData.name ?? obj.name;
      if (!sourceName || obj.userData.reviewSource) return;

      // The previous hinge experiment is preserved in archive/ and in the
      // source asset. Its mechanisms do not appear in the vertical ice field.
      if (/^E_Frag_0[1-4](?:_|$)|^Act1_E_Water_Ripple_|^Act1_Caption_/.test(obj.name)) obj.visible = false;

      if (obj.name === 'Panorama_Picture' && obj.isMesh) {
        sceneHandles.frontPicture = obj;
        updateFrontPicture();
      }

      // Rear continuous coastal backdrop has its own compositor.
      if (obj.name === 'Act1_Rear_Continuous_Backdrop' && obj.isMesh && obj.material) {
        obj.material = obj.material.clone();
        sceneHandles.rearBackdropMat = obj.material;
      }

      // Backdrop response glow (removed in v2 GLB, kept hidden at rest for backward compatibility)
      if (obj.name === 'Act1_E_Backdrop_Response' && obj.isMesh && obj.material) {
        obj.material = obj.material.clone();
        obj.material.transparent = true;
        obj.material.depthWrite = false;
        obj.material.opacity = 0.0;
        obj.visible = false;
        sceneHandles.backdropGlowObj = obj;
        sceneHandles.backdropGlowMat = obj.material;
      }

      // Bay anchors
      if (/^Act1_Bay_[A-H]$/.test(obj.name)) {
        const letter = obj.name.slice(-1);
        sceneHandles.bayNodes[letter] = obj;
      }

      // Recess / West cassette materials for subtle grazing wash response
      if (obj.isMesh && obj.material && (/AGY_CarvedWall_/.test(obj.name) || /West • enclosed/.test(obj.name))) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!sceneHandles.recessMaterials.includes(m)) sceneHandles.recessMaterials.push(m);
        });
      }

      // KHR lights exported from Blender (separate fissure/wall lights & warm 2850K station lights from room LX/PRA lights)
      if (obj.isLight) {
        const fullName = `${sourceName} ${obj.parent?.userData.name ?? obj.parent?.name ?? ''}`;
        if (/Fissure reveal|AGY_WallLight|AGY_BayE_Pocket/i.test(fullName)) {
          obj.userData.baseIntensity = Math.max(1.2, Math.min(4.0, obj.intensity * 0.02));
          obj.intensity = obj.userData.baseIntensity;
          sceneHandles.wallLights.push(obj);
        } else if (/AGY_StationLight|AGY_Island_Toe_Glow/i.test(fullName)) {
          obj.userData.baseIntensity = Math.max(1.4, Math.min(3.5, obj.intensity * 0.08));
          obj.intensity = obj.userData.baseIntensity;
          obj.color.setHex(0xffb66b);
          sceneHandles.stationLights.push(obj);
        } else {
          obj.userData.baseIntensity = obj.intensity * 0.14;
          obj.intensity = obj.userData.baseIntensity;
          sceneHandles.roomKhrLights.push(obj);
        }
      }

      // Attach real Three.js PointLights onto concealed Blender Area-light nodes (skip if node already has a KHR light)
      if (/^Fissure reveal.*West concealed/.test(sourceName) && !obj.isLight && !obj.children.some(child => child.isLight)) {
        const pt = new THREE.PointLight(MOODS.glacial.wallHex, 1.45, 2.1, 1.6);
        pt.position.set(0.03, 0, 0);
        pt.userData.baseIntensity = 1.45;
        pt.userData.reviewSource = true;
        obj.add(pt);
        sceneHandles.wallLights.push(pt);
      } else if (sourceName.startsWith('AGY_WallLight_') && !obj.isLight && !obj.children.some(child => child.isLight)) {
        const pt = new THREE.PointLight(MOODS.glacial.wallHex, 2.2, 2.4, 1.6);
        pt.userData.baseIntensity = 2.2;
        pt.userData.reviewSource = true;
        obj.add(pt);
        sceneHandles.wallLights.push(pt);
      } else if (sourceName === 'AGY_BayE_Pocket_Fill' && !obj.isLight && !obj.children.some(child => child.isLight)) {
        const pt = new THREE.PointLight(MOODS.glacial.wallHex, 1.6, 1.5, 1.6);
        pt.userData.baseIntensity = 1.6;
        pt.userData.reviewSource = true;
        obj.add(pt);
        sceneHandles.wallLights.push(pt);
      } else if (/^(AGY_StationLight_|AGY_Island_Toe_Glow_Light_)/.test(obj.name) && !obj.isLight) {
        const isToe = obj.name.includes('Toe_Glow');
        const pt = new THREE.PointLight(0xffb66b, isToe ? 0.9 : 2.2, isToe ? 1.8 : 2.6, 1.6);
        pt.userData.baseIntensity = isToe ? 0.9 : 2.2;
        pt.userData.reviewSource = true;
        obj.add(pt);
        sceneHandles.stationLights.push(pt);
      }
    });

    // Synthesize concealed recess grazing lights only if GLB lacked AGY_WallLight_* nodes
    const hasNamedWallLights = sceneHandles.wallLights.length >= 20;
    if (!hasNamedWallLights) {
      const recessFillPositions = [
        // E01 carved recess (Three.js Y-up: x, z, -y)
        [7.28, 1.15, -5.58], [7.28, 1.55, -5.58], [7.28, 2.00, -5.58],
        // E02 carved recess
        [5.96, 1.20, -6.78], [5.96, 1.60, -6.78], [5.96, 2.05, -6.78],
        // W01 carved recess
        [1.08, 1.10, -5.95], [1.08, 1.55, -5.95], [1.08, 2.00, -5.95],
        // Bay E pocket fill
        [4.54, 1.18, -7.03],
      ];
      for (const [lx, ly, lz] of recessFillPositions) {
        const pt = new THREE.PointLight(MOODS.glacial.wallHex, 2.0, 2.2, 1.6);
        pt.position.set(lx, ly, lz);
        pt.userData.baseIntensity = 2.0;
        scene.add(pt);
        sceneHandles.wallLights.push(pt);
      }
    }

    // Synthesize warm 2850 K oak-station cove, reading-lamp, and Island toe-kick fill lights
    if (sceneHandles.stationLights.length === 0) {
      const warmStationSpecs = [
        { pos: [7.28, 2.25, -3.65], intensity: 2.4, dist: 2.6 }, // East Oak Station cove
        { pos: [7.15, 1.04, -4.08], intensity: 1.5, dist: 1.6 }, // East reading lamp pool
        { pos: [0.78, 2.25, -4.745], intensity: 2.4, dist: 2.6 }, // West Oak Station cove
        { pos: [0.82, 1.04, -5.10], intensity: 1.5, dist: 1.6 }, // West reading lamp pool
        { pos: [4.00, 2.35, -3.85], intensity: 2.2, dist: 3.4 }, // Central Oak Island overhead
        { pos: [4.00, 0.16, -3.85], intensity: 1.3, dist: 2.4 }, // Central Oak Island plinth toe-kick glow
      ];
      for (const spec of warmStationSpecs) {
        const pt = new THREE.PointLight(0xffb66b, spec.intensity, spec.dist, 1.6);
        pt.position.set(...spec.pos);
        pt.userData.baseIntensity = spec.intensity;
        scene.add(pt);
        sceneHandles.stationLights.push(pt);
      }
    }

    mountCaptionRail(root);
    landingPocket = fitLandingPocket(THREE,{root,layout:LANDING_LAYOUT});
    ice = connectAgyVerticalCells(THREE,root,{up:.065,down:.050,waterEntryCaps:true,landingLimits});
    scene.updateMatrixWorld(true);
    scene.attach(ice.group);
    cellSounds = createCellSoundMap({getPosition:id=>ice.focus(id)?.center,play:reviewSound.playCell});
    articulatedSea = connectArticulatedSea(THREE,root);
    wallWater = createWallWater(THREE,scene,{mounts:AGY_WATER_MOUNTS,wallRoot:root});
    westBalance = createWestLightBalance(THREE,root,sceneHandles.wallLights);
    landingVessel = createBoatLandingVessel(THREE,{root,sea:articulatedSea});
    landingAvailable = landingVessel.status().available;
    applyLightingState();
    leds = attachRoomLighting();
    applyLightingState();
    roomLighting = createRoomLightingDesk({container:byId('room-lighting-desk'),scene,roomRoot,
      hemiLight,ambientLight,keyDirLight,wallWater,recessMaterials:sceneHandles.recessMaterials,iceAddresses:ice.addresses(BAY_LETTERS),
      onChange:()=>{ updateCoastMotion(performance.now(),true); automation?.recordChange(); }});
    automation = createAutomationConsole({container:byId('automation-console'),
      readState:readAutomationState,applyState:applyAutomationState,
      clock:()=>({frame:showClockAt(performance.now())*30,running:state.showRunning,lastFrame:SHOW_LENGTH*30}),
      startClock:startAutomationClock});
    populateCells('E');
    updateWater(1);
    updateTrustBeat(0,0);
    await initPanoramaCompositor();
    warmLandingDraws();
    state.loaded = true;
    tickLanding(0);
    applyArticulationState();
    loadingOverlay.classList.add('hidden');
    setStatus('ready', 'Room ready · ' + ice.addresses(BAY_LETTERS).length + ' ice nodes');
  } catch (err) {
    console.error('Failed to load GLB:', err);
    loadingProgress.textContent = `Error: ${err.message}`;
    setStatus('error', 'GLB load failed');
  }
}

// 8-Zone Soft-Feathered CanvasTexture Rear Panoramic Display Compositor
function loadImageSafe(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function initPanoramaCompositor() {
  const compW = 2048;
  const compH = 512;
  const zoneW = compW / 8;
  const scratchW = Math.round(zoneW * 1.45);

  panoramaState.compCanvas = document.createElement('canvas');
  panoramaState.compCanvas.width = compW;
  panoramaState.compCanvas.height = compH;
  panoramaState.compCtx = panoramaState.compCanvas.getContext('2d');

  panoramaState.scratchCanvas = document.createElement('canvas');
  panoramaState.scratchCanvas.width = scratchW;
  panoramaState.scratchCanvas.height = compH;
  panoramaState.scratchCtx = panoramaState.scratchCanvas.getContext('2d');

  panoramaState.baseCanvas = document.createElement('canvas');
  panoramaState.baseCanvas.width = compW;
  panoramaState.baseCanvas.height = compH;
  panoramaState.baseCtx = panoramaState.baseCanvas.getContext('2d', {alpha: false});
  panoramaState.clipCanvas = document.createElement('canvas');
  panoramaState.clipCanvas.width = scratchW;
  panoramaState.clipCanvas.height = compH;
  panoramaState.clipCtx = panoramaState.clipCanvas.getContext('2d');

  const tex = new THREE.CanvasTexture(panoramaState.compCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  panoramaState.compTexture = tex;

  // Load config + base coast + A..H zone plates without blocking if assets are still unpacking
  try {
    const res = await fetch('./panorama_zones.json', { cache: 'no-store' });
    if (res.ok) {
      panoramaState.config = await res.json();
      for (const zc of panoramaState.config.zones || []) {
        if (panoramaState.zones[zc.id]) {
          panoramaState.zones[zc.id].eventColor = zc.eventColor || panoramaState.zones[zc.id].eventColor;
        }
      }
    }
  } catch {
    // ignore
  }

  const baseUrl = panoramaState.config?.basePanoramaUrl || './assets/coast.webp';
  const baseImg = await loadImageSafe(baseUrl);
  if (baseImg) {
    panoramaState.baseImage = baseImg;
    if (sceneHandles.rearBackdropMat) {
      sceneHandles.rearBackdropMat.map = tex;
      if (sceneHandles.rearBackdropMat.emissive) {
        sceneHandles.rearBackdropMat.emissive.setHex(0xffffff);
        sceneHandles.rearBackdropMat.emissiveMap = tex;
        sceneHandles.rearBackdropMat.emissiveIntensity = 0.25;
      }
      sceneHandles.rearBackdropMat.needsUpdate = true;
    }
  }

  // Load A..H individual zone reference plates asynchronously
  const zoneConfigs = panoramaState.config?.zones || BAY_LETTERS.map((id) => ({ id, assetUrl: `./assets/${id}.png` }));
  await Promise.all([
    ...zoneConfigs.map(async (zc) => {
      const zImg = await loadImageSafe(zc.assetUrl);
      if (zImg) panoramaState.zoneImages[zc.id] = zImg;
    }),
    ...Object.values(TRUST_SHOW_RECORDS).filter(record => record.image).map(async record => {
      const img = await loadImageSafe(record.image.src);
      if (img) panoramaState.recordImages[record.id] = img;
    }),
  ]);

  panoramaState.needsRedraw = true;
  renderPanoramaComposite(performance.now());
}

function drawLocalClip(ctx, video, zoneW, scratchW, compH) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, scratchW, compH);
  const {left, top, width, height} = drawContainedVideo(
    ctx, video, (scratchW - zoneW) / 2, 0, zoneW, compH);
  ctx.globalCompositeOperation = 'destination-in';
  for (const endpoints of [[left, 0, left + width, 0], [0, top, 0, top + height]]) {
    const feather = ctx.createLinearGradient(...endpoints);
    feather.addColorStop(0, 'transparent');
    feather.addColorStop(.12, 'white');
    feather.addColorStop(.88, 'white');
    feather.addColorStop(1, 'transparent');
    ctx.fillStyle = feather;
    ctx.fillRect(0, 0, scratchW, compH);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawArchivePlate(ctx, image, zoneW, scratchW, compH) {
  const scale = Math.min(zoneW * .88 / image.naturalWidth, compH * .45 / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const left = (scratchW - width) / 2;
  const top = compH * .92 - height;
  ctx.clearRect(0,0,scratchW,compH);
  ctx.drawImage(image,left,top,width,height);
  ctx.globalCompositeOperation = 'destination-in';
  for (const limits of [[left,0,left+width,0],[0,top,0,top+height]]) {
    const feather = ctx.createLinearGradient(...limits);
    feather.addColorStop(0,'transparent');
    feather.addColorStop(.075,'white');
    feather.addColorStop(.925,'white');
    feather.addColorStop(1,'transparent');
    ctx.fillStyle = feather;
    ctx.fillRect(0,0,scratchW,compH);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function renderPanoramaComposite(now) {
  const {compCtx:ctx, scratchCtx:sCtx, clipCtx, baseCtx, baseCanvas, compTexture:tex} = panoramaState;
  if (!ctx || !sCtx || !clipCtx || !baseCtx || !tex || !panoramaState.baseImage) return;

  const {width:compW, height:compH} = panoramaState.compCanvas;
  const scratchW = panoramaState.scratchCanvas.width;
  const zoneW = compW / 8;
  const master = mediaImporter.get('master')?.video;
  if (master?.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    baseCtx.fillStyle = '#101f29';
    baseCtx.fillRect(0, 0, compW, compH);
    drawContainedVideo(baseCtx, master, 0, 0, compW, compH);
  } else if (!master) {
    baseCtx.drawImage(panoramaState.baseImage, 0, 0, compW, compH);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(baseCanvas, 0, 0);

  for (const letter of BAY_LETTERS) {
    const z = panoramaState.zones[letter];
    const phaseSpec = ZONE_PHASE_STYLE[z.phase] || ZONE_PHASE_STYLE.Orientation;
    const local = mediaImporter.get(letter);
    const isVideoReady = local?.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
    const response = coastBays[letter];
    const recordImage = panoramaState.recordImages[activeRecord(letter)?.id];
    const active = z.phase !== 'Orientation' || response.pulse > .002 || isVideoReady || recordImage;
    if (!active) continue;

    const centerX = (z.index + 0.5) * zoneW;
    const drawX = centerX - scratchW * 0.5;

    sCtx.globalCompositeOperation = 'source-over';
    sCtx.clearRect(0, 0, scratchW, compH);
    sCtx.drawImage(baseCanvas, -drawX, 0);

    if (isVideoReady) {
      drawLocalClip(clipCtx, local.video, zoneW, scratchW, compH);
      sCtx.drawImage(panoramaState.clipCanvas, 0, 0);
    } else if (!local && z.phase !== 'Orientation' && panoramaState.zoneImages[letter]) {
      sCtx.globalAlpha = phaseSpec.alpha * 0.68;
      sCtx.drawImage(panoramaState.zoneImages[letter], 0, 0, scratchW, compH);
      sCtx.globalAlpha = 1.0;
    }

    // Subtle atmospheric phase tint
    if (phaseSpec.tint) {
      sCtx.fillStyle = phaseSpec.tint;
      sCtx.fillRect(0, 0, scratchW, compH);
    }

    if (!isVideoReady && recordImage) {
      drawArchivePlate(clipCtx,recordImage,zoneW,scratchW,compH);
      sCtx.drawImage(panoramaState.clipCanvas,0,0);
    }

    // Registered shoreline wash follows measured simulated relief travel in that bay.
    if (response.pulse > .002) {
      const colour = Number.parseInt(response.colour.slice(1),16);
      const rgb = [colour >> 16, colour >> 8 & 255, colour & 255];
      const grad = sCtx.createRadialGradient(
        scratchW * 0.5,
        compH * (.84 - response.lift * .7),
        scratchW * 0.04,
        scratchW * 0.5,
        compH * 0.72,
        scratchW * 0.46
      );
      grad.addColorStop(0, `rgba(${rgb.join(',')},${.41 * response.pulse})`);
      grad.addColorStop(0.5, `rgba(${rgb.join(',')},${.19 * response.pulse})`);
      grad.addColorStop(1, `rgba(${rgb.join(',')},0)`);
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, scratchW, compH);
    }

    // Apply soft Gaussian-like horizontal edge feather mask so edges vanish seamlessly
    sCtx.globalCompositeOperation = 'destination-in';
    const mask = sCtx.createLinearGradient(0, 0, scratchW, 0);
    mask.addColorStop(0.0, 'rgba(0,0,0,0)');
    mask.addColorStop(0.24, 'rgba(0,0,0,0.85)');
    mask.addColorStop(0.5, 'rgba(0,0,0,1)');
    mask.addColorStop(0.76, 'rgba(0,0,0,0.85)');
    mask.addColorStop(1.0, 'rgba(0,0,0,0)');
    sCtx.fillStyle = mask;
    sCtx.fillRect(0, 0, scratchW, compH);

    // Composite feathered zone back onto main panorama
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(panoramaState.scratchCanvas, drawX, 0);
  }

  tex.needsUpdate = true;
  panoramaState.needsRedraw = false;
  panoramaState.lastDrawMs = now;
}

// Proofs & Evidence Drawer
async function loadEvidenceManifest() {
  const kpiGrid = document.getElementById('kpi-grid');
  const rendersGallery = document.getElementById('renders-gallery');
  const videosGallery = document.getElementById('videos-gallery');
  const docsList = document.getElementById('evidence-files-list');
  const rendersCount = document.getElementById('renders-count');
  const videosCount = document.getElementById('videos-count');
  const docsCount = document.getElementById('docs-count');
  const manifestTs = document.getElementById('manifest-timestamp');
  const preview = document.getElementById('evidence-preview');

  try {
    const res = await fetch('./manifest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const manifest = await res.json();
    const totalCount = manifest.evidence.length + manifest.renders.length + manifest.videos.length;
    evidenceCountBadge.textContent = String(totalCount);
    manifestTs.textContent = `Updated ${new Date(manifest.generatedAt).toLocaleTimeString()}`;

    // Parse core evidence JSONs for KPIs
    const jsonMap = {};
    await Promise.all(
      manifest.evidence
        .filter((f) => f.ext === '.json')
        .map(async (f) => {
          try {
            const r = await fetch(f.url, { cache: 'no-store' });
            jsonMap[f.name] = await r.json();
          } catch {
            // ignore partial file read
          }
        })
    );

    const ec = jsonMap['entrance_clearance.json'] || {};
    const we = jsonMap['wall_envelope_and_sightlines.json'] || {};
    const av = jsonMap['articulation_verification.json'] || {};
    const si = jsonMap['source_identity.json'] || {};
    const iso = jsonMap['isolation_test_receipt.json'] || null;

    const walkableTurn = ec.tightest_walkable_arrival_turn_m ?? ec.tightest_arrival_turn_m;
    const throatClear = we.west_throat_vcut_clearance_mm ?? we.west_min_shell_clearance_mm;
    const sightlines = we.direct_unshielded_emitter_sightlines;

    const kpis = [
      { label: 'Doorway Clear', val: ec.doorway_clear_m != null ? `${ec.doorway_clear_m.toFixed(3)} m` : '—', pass: ec.doorway_clear_m >= 1.3 },
      { label: 'Walkable Turn', val: walkableTurn != null ? `${walkableTurn.toFixed(3)} m` : '—', pass: walkableTurn >= 1.3 },
      { label: 'Direct Sightlines', val: sightlines != null ? String(sightlines) : '—', pass: sightlines === 0 },
      { label: 'West Throat Gap', val: throatClear != null ? `${throatClear.toFixed(1)} mm` : '—', pass: throatClear > 18 },
      { label: 'Frag Collisions', val: av.inter_fragment_collisions != null ? `${av.inter_fragment_collisions} (${av.min_inter_fragment_x_gap_mm} mm)` : '—', pass: av.inter_fragment_collisions === 0 },
      { label: 'Panorama Intact', val: si.panorama_picture_verified_unchanged ? 'VERIFIED' : '—', pass: Boolean(si.panorama_picture_verified_unchanged) },
    ];
    if (iso && iso.isolation_neighbour_max_delta_mm != null) {
      kpis.push({ label: 'Isolation Δ', val: `${Number(iso.isolation_neighbour_max_delta_mm).toFixed(4)} mm`, pass: iso.isolation_neighbour_max_delta_mm === 0 });
    }

    kpiGrid.innerHTML = kpis
      .map(
        (k) => `
      <div class="kpi-card">
        <span class="kpi-label">${k.label}</span>
        <span class="kpi-val ${k.pass ? 'pass' : 'warn'}">${k.val}</span>
      </div>`
      )
      .join('');

    // Renders
    rendersCount.textContent = String(manifest.renders.length);
    if (manifest.renders.length === 0) {
      rendersGallery.innerHTML = '<div class="empty-note" style="grid-column:span 2">No Cycles stills in /renders yet — click Refresh once rendering completes.</div>';
    } else {
      rendersGallery.innerHTML = manifest.renders
        .map(
          (r) => `
        <div class="media-card" data-url="${r.url}" data-name="${r.name}">
          <img src="${r.url}" alt="${r.name}" loading="lazy" />
          <div class="media-caption">${r.name}</div>
        </div>`
        )
        .join('');
      rendersGallery.querySelectorAll('.media-card').forEach((card) => {
        card.addEventListener('click', () => {
          lightboxTitle.textContent = card.dataset.name;
          lightboxImg.src = card.dataset.url;
          lightbox.classList.remove('hidden');
        });
      });
    }

    // Videos
    videosCount.textContent = String(manifest.videos.length);
    if (manifest.videos.length === 0) {
      videosGallery.innerHTML = '<div class="empty-note">No proof MP4s in /videos yet — click Refresh once rendering completes.</div>';
    } else {
      videosGallery.innerHTML = manifest.videos
        .map(
          (v) => `
        <div class="video-card">
          <div class="media-caption" style="padding:0 0 6px 0">${v.name} (${(v.size / (1024 * 1024)).toFixed(2)} MB)</div>
          <video controls playsinline preload="metadata" src="${v.url}"></video>
        </div>`
        )
        .join('');
    }

    // Evidence docs & JSONs
    docsCount.textContent = String(manifest.evidence.length);
    docsList.innerHTML = manifest.evidence
      .map((d) => `<button class="btn doc-btn" data-url="${d.url}" data-name="${d.name}" type="button">${d.name}</button>`)
      .join('');
    docsList.querySelectorAll('.doc-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        docsList.querySelectorAll('.doc-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const resp = await fetch(btn.dataset.url, { cache: 'no-store' });
        const text = await resp.text();
        preview.textContent = text;
        preview.classList.remove('hidden');
      });
    });
  } catch (err) {
    kpiGrid.innerHTML = `<div class="empty-note">Failed to load /api/manifest: ${err.message}</div>`;
  }
}

// Wire UI events
document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectCameraPreset(btn.dataset.preset));
});

document.getElementById('btn-reset-view').addEventListener('click', () => selectCameraPreset('visitor'));
byId('btn-exit-ice-inspection').addEventListener('click',leaveIceInspection);

btnFissureLights.addEventListener('click', () => {
  state.fissureLightsOn = !state.fissureLightsOn;
  applyLightingState();
});

document.querySelectorAll('.mood-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mood = btn.dataset.mood;
    document.querySelectorAll('.mood-btn').forEach((b) => b.classList.toggle('active', b === btn));
    applyLightingState();
  });
});

sliderLightIntensity.addEventListener('input', () => {
  state.lightIntensityPct = Number(sliderLightIntensity.value);
  applyLightingState();
});

document.querySelectorAll('[data-review-tab]').forEach(button => button.addEventListener('click', () => openReviewTab(button.dataset.reviewTab)));
landingBay.addEventListener('change',()=>{
  if (landing.select(landingBay.value)) {
    tickLanding(0);
    if (state.activePreset==='landing') focusLanding();
    applyArticulationState();
  }
});
landingFocus.addEventListener('click',focusLanding);
for (const [action,button] of Object.entries(landingButtons)) {
  button.addEventListener('click',()=>{
    if (button.disabled) return;
    landing[action]();
    tickLanding(0);
    applyArticulationState();
  });
}
byId('cell-open-light').addEventListener('click',()=>{
  if (!roomLighting || !cellPicker.value) return;
  openReviewTab('light');
  roomLighting.selectTarget(cellPicker.value);
});
document.querySelectorAll('[data-walk]').forEach(button => button.addEventListener('click', () => walkRoom(button.dataset.walk)));
const walkingKeys = { w:'forward',a:'left',s:'back',d:'right',q:'turnLeft',e:'turnRight',ArrowUp:'forward',ArrowDown:'back',ArrowLeft:'turnLeft',ArrowRight:'turnRight' };
window.addEventListener('keydown', event => {
  if (!walkingKeys[event.key] || event.ctrlKey || event.metaKey || event.altKey ||
      event.target.closest?.('input,select,button,textarea,[contenteditable]')) return;
  event.preventDefault();
  walkRoom(walkingKeys[event.key]);
});
byId('eye-height').addEventListener('change', () => { state.eyeHeight = Number(byId('eye-height').value); selectCameraPreset('visitor'); });
iceOnlyButton.addEventListener('click', () => state.iceOnly ? leaveIceInspection() : setIceOnly(true));
isolateButton.addEventListener('click', () => isolateCell(state.isolated ? null : cellPicker.value));
cellBay.addEventListener('change', () => {
  populateCells(cellBay.value);
  if (state.isolated) isolateCell(cellPicker.value);
});
cellPicker.addEventListener('change', () => {
  if (state.isolated) isolateCell(cellPicker.value);
  else chooseCell(cellPicker.value);
});
cellSoundPicker.addEventListener('change', () => {
  if (cellSounds?.set(cellPicker.value,cellSoundPicker.value)) updateCellSoundControls();
});
cellSoundPreview.addEventListener('click', async () => {
  const id = cellPicker.value;
  const clip = cellSoundPicker.value;
  const result = await cellSounds?.preview(id);
  if (id !== cellPicker.value || clip !== cellSoundPicker.value) return;
  const messages = {muted:'Enable headphone sound in Sound to hear the preview.', busy:'The previous preview is still playing.',
    unavailable:'This sound is unavailable.', skipped:'Sound preview stopped.'};
  updateCellSoundControls(messages[result] ?? '');
});
cellSoundBay.addEventListener('click', () => {
  const bay = cellBay.value;
  const clip = cellSoundPicker.value;
  const cells = ice?.addresses(bay);
  if (cellSounds?.setMany(cells,clip)) updateCellSoundControls(clip ? `Sound applied to ${cells.length} nodes in Bay ${bay}.` :
    `Sound cleared from ${cells.length} nodes in Bay ${bay}.`);
});
window.addEventListener('storage', event => {
  if (event.key === CELL_SOUND_STORAGE_KEY || event.key === null) {
    cellSounds?.reload();
    updateCellSoundControls();
  }
});
heightSlider.addEventListener('input', () => {
  const mm = Number(heightSlider.value);
  if (!state.isolated) isolateCell(cellPicker.value);
  if (!state.isolated) return;
  heightSlider.value = String(mm);
  ice.setOverride(state.isolated,{height:mm / 1000,color:nodeColour.value});
  cellSounds?.sample({emit:true,id:state.isolated});
  byId('cell-height-readout').textContent = mm + ' mm';
  applyArticulationState();
});
nodeColour.addEventListener('input', () => {
  if (!state.isolated) isolateCell(cellPicker.value);
  if (state.isolated) {
    ice.setOverride(state.isolated,{height:Number(heightSlider.value)/1000,color:nodeColour.value});
    applyArticulationState();
  }
});
cueTempo.addEventListener('input', () => {
  state.tempo = Number(cueTempo.value)/100;
  byId('tempo-value').textContent = Number(state.tempo.toFixed(2)) + '×';
});
btnCuePlay.addEventListener('click', () => {
  useLocalCue();
  state.scenePreview = null;
  if (state.isolated) isolateCell(null);
  if (state.cueFrame >= localCueEnd()) state.cueFrame = CUE_FIRST;
  state.cuePlaying = true;
  btnCuePlay.classList.add('active');
  btnCuePause.classList.remove('active');
});
btnCuePause.addEventListener('click', () => {
  state.cuePlaying = false;
  btnCuePlay.classList.remove('active');
  btnCuePause.classList.add('active');
});
btnCueReset.addEventListener('click', () => {
  useLocalCue();
  state.scenePreview = null;
  state.cuePlaying = false;
  state.cueFrame = CUE_FIRST;
  if (state.isolated) isolateCell(null);
  btnCuePlay.classList.remove('active');
  btnCuePause.classList.remove('active');
  applyArticulationState();
});
sliderCueFrame.addEventListener('input', () => {
  useLocalCue();
  state.scenePreview = null;
  state.cuePlaying = false;
  if (state.isolated) isolateCell(null);
  btnCuePlay.classList.remove('active');
  state.cueFrame = Number(sliderCueFrame.value);
  applyArticulationState();
});
byId('show-run').addEventListener('click', () => {
  if (state.isolated) leaveIceInspection();
  state.scenePreview = null;
  const now = performance.now();
  state.showTime = showClockAt(now);
  if (state.showTime >= SHOW_LENGTH) state.showTime = 0;
  state.followShow = true;
  state.cuePlaying = false;
  btnCuePlay.classList.remove('active');
  state.showRunning = !state.showRunning;
  if (state.showRunning) {
    landing.reset();
    showAnchor = { time: state.showTime, at: now };
    showJournal.startEpochMs = performance.timeOrigin + now;
    showJournal.startCount += 1;
  }
  approvedFrontManual = false;
  approvedFrontPlaybackBlocked = false;
  updateShowTransport(true);
});
byId('show-time').addEventListener('input',event => {
  if (state.isolated) leaveIceInspection();
  state.scenePreview = null;
  state.followShow = true;
  state.cuePlaying = false;
  btnCuePlay.classList.remove('active');
  state.showRunning = false;
  state.showTime = Number(event.target.value);
  showJournal.seekCount += 1;
  approvedFrontManual = false;
  updateShowTransport(true);
});
byId('show-rate').addEventListener('change',event => {
  const now = performance.now();
  state.showTime = showClockAt(now);
  showAnchor = { time: state.showTime, at: now };
  state.showRate = Number(event.target.value);
  if (state.followShow) updateShowTransport(true);
});
byId('btn-fullscreen').addEventListener('click',async () => {
  if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => {});
  else await document.documentElement.requestFullscreen?.().catch(() => {});
});
  for (const control of Object.values(waterFields)) {
  control.addEventListener('input', () => {
    if (control !== waterFields.follow && control !== waterFields.finish) waterFields.follow.checked = false;
    updateWater(.12);
    applyLightingState();
  });
}
byId('control-rail').addEventListener('input',recordLiveEdit);
byId('control-rail').addEventListener('change',recordLiveEdit);
byId('control-rail').addEventListener('click',recordLiveEdit);
function recordLiveEdit(event) {
  if (event.target.closest('[data-review-panel="light"], [data-review-panel="sound"], [data-review-panel="water"]')) {
    automation?.recordChange();
  }
}
const cellRay = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let cellDown;
canvas.addEventListener('pointerdown', event => {
  if (activeCamera !== planCamera || !event.isPrimary) return;
  cellDown = {id:event.pointerId,x:event.clientX,y:event.clientY};
});
canvas.addEventListener('pointercancel', () => { cellDown = null; });
canvas.addEventListener('pointerup', event => {
  const start = cellDown;
  cellDown = null;
  if (activeCamera !== planCamera || !ice || !start || event.pointerId !== start.id ||
      Math.hypot(event.clientX-start.x,event.clientY-start.y)>7) return;
  const box = canvas.getBoundingClientRect();
  pointer.set(2*(event.clientX-box.left)/box.width-1,1-2*(event.clientY-box.top)/box.height);
  cellRay.setFromCamera(pointer,planCamera);
  const hit = cellRay.intersectObject(ice.group,true).find(one => one.object.visible && ice.hitCell(one));
  if (hit) chooseCell(ice.hitCell(hit));
});

document.querySelectorAll('.bay-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectBay(btn.dataset.bay));
});

document.getElementById('btn-clear-bay').addEventListener('click', () => selectBay(null));

archivePicker.addEventListener('change', () => {
  const bay = state.selectedBay;
  if (!bay) return;
  const zone = panoramaState.zones[bay];
  zone.recordChoice = archivePicker.value === 'automatic' ? undefined
    : archivePicker.value === 'scenic' ? null : archivePicker.value;
  if (zone.recordChoice) {
    zone.localEvent = true;
    zone.eventStartedAt = performance.now();
    reviewSound.audition(bay);
  }
  selectBay(bay);
  panoramaState.needsRedraw = true;
});

document.querySelectorAll('.phase-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!state.selectedBay) return;
    panoramaState.zones[state.selectedBay].phase = btn.dataset.phase;
    selectBay(state.selectedBay);
    panoramaState.needsRedraw = true;
  });
});

btnZoneEvent.addEventListener('click', () => {
  if (!state.selectedBay) return;
  const z = panoramaState.zones[state.selectedBay];
  z.localEvent = !z.localEvent;
  z.eventStartedAt = z.localEvent ? performance.now() : null;
  if (z.localEvent) reviewSound.audition(state.selectedBay);
  selectBay(state.selectedBay);
  panoramaState.needsRedraw = true;
});

btnZoneReset.addEventListener('click', () => {
  if (!state.selectedBay) return;
  const z = panoramaState.zones[state.selectedBay];
  z.phase = 'Orientation';
  z.localEvent = false;
  z.eventStartedAt = null;
  z.recordChoice = undefined;
  mediaImporter.clear(state.selectedBay);
  selectBay(state.selectedBay);
  panoramaState.needsRedraw = true;
});

document.getElementById('btn-toggle-evidence').addEventListener('click', () => {
  const isOpen = evidenceDrawer.classList.toggle('open');
  evidenceDrawer.setAttribute('aria-hidden', String(!isOpen));
  if (isOpen) loadEvidenceManifest();
});

document.getElementById('btn-close-evidence').addEventListener('click', () => {
  evidenceDrawer.classList.remove('open');
  evidenceDrawer.setAttribute('aria-hidden', 'true');
});

document.getElementById('btn-refresh-evidence').addEventListener('click', loadEvidenceManifest);
document.getElementById('btn-close-lightbox').addEventListener('click', () => lightbox.classList.add('hidden'));
lightbox.addEventListener('click', (e) => {
  if (e.target === lightbox) lightbox.classList.add('hidden');
});

function resizeRoom() {
  const w = canvas.clientWidth;
  const h = Math.max(1,canvas.clientHeight);
  const asp = w / h;
  perspCamera.aspect = asp;
  perspCamera.updateProjectionMatrix();
  orthoCamera.left = -orthoHalfH * asp;
  orthoCamera.right = orthoHalfH * asp;
  orthoCamera.top = orthoHalfH;
  orthoCamera.bottom = -orthoHalfH;
  orthoCamera.updateProjectionMatrix();
  renderer.setSize(w,h,false);
  if (activeCamera === planCamera) planView();
}
window.addEventListener('resize',resizeRoom);
new ResizeObserver(resizeRoom).observe(canvas);
resizeRoom();

// Animation Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const elapsed = Math.max(0, (now - lastTime) / 1000);
  const dt = Math.min(0.1, elapsed);
  lastTime = now;
  const playMappedSounds = elapsed > 0 && elapsed <= 1 && !document.hidden;

  // Smooth camera preset tween
  if (state.camTween.active && activeCamera === perspCamera) {
    state.camTween.t += dt / state.camTween.duration;
    const k = smoothstep01(state.camTween.t);
    perspCamera.position.lerpVectors(state.camTween.startPos, state.camTween.endPos, k);
    controls.target.lerpVectors(state.camTween.startTarget, state.camTween.endTarget, k);
    perspCamera.fov = state.camTween.startFov + (state.camTween.endFov - state.camTween.startFov) * k;
    perspCamera.updateProjectionMatrix();
    if (state.camTween.t >= 1) state.camTween.active = false;
  }

  // Smooth Arrival Walk spline
  if (state.arrivalWalk.active && activeCamera === perspCamera) {
    state.arrivalWalk.t += elapsed / state.arrivalWalk.duration;
    const k = smoothstep01(state.arrivalWalk.t);
    arrivalPosCurve.getPointAt(k, perspCamera.position);
    arrivalTargetCurve.getPointAt(k, controls.target);
    if (state.arrivalWalk.t >= 1) {
      state.arrivalWalk.active = false;
      activeCamLabel.textContent = 'Arrival Walk (Done)';
    }
  }

  if (state.showRunning) {
    state.showTime = showClockAt(now);
    if (state.showTime >= SHOW_LENGTH) state.showRunning = false;
    updateShowTransport(false,playMappedSounds);
  } else tickLanding(document.hidden ? 0 : elapsed);

  // The local cue and rehearsal use the same 30 fps coordinate.
  if (state.cuePlaying) {
    const end = localCueEnd();
    const speed = state.scenePreview ? 1 : state.tempo;
    state.cueFrame = Math.min(end,state.cueFrame + elapsed * 30 * speed);
    if (state.cueFrame >= end) {
      state.cuePlaying = false;
      btnCuePlay.classList.remove('active');
    }
    applyArticulationState(playMappedSounds);
  }
  updateCoastMotion(now,false,playMappedSounds);
  if (currentPerformance.scene !== syncedScene) {
    syncedScene = currentPerformance.scene;
    if (state.scenePreview?.driven) selectPerformanceScene(syncedScene.id);
    applyLightingState();
    applyArticulationState();
    const soundBeds = [[.39,.17,.73],[.53,.59,.38],[.72,.89,.27],[.70,.43,.19],
      [.90,1,.18],[.72,.86,.15],[.51,.49,.31],[.25,.14,.42]];
    reviewSound.setSceneMix(soundBeds[syncedScene.index]);
  }
  automation?.update();
  updateCoastLook(now);
  if (waterEntry && state.showRunning && previousSoundShowTime !== null) {
    for (const impact of waterEntry.impacts) {
      if (impact.second > previousSoundShowTime && state.showTime - impact.second < .3) {
        reviewSound.impact(impact.sound,impact.position);
      }
    }
  }
  previousSoundShowTime = state.showRunning ? state.showTime : null;

  if (landingPose) landingVessel.update({...landingPose,active:landingPose.active&&!state.iceOnly});
  // Refresh the live eight-zone picture when a plate, local event or film changes.
  const hasLiveOverlay = mediaImporter.get('master')?.video.paused === false || BAY_LETTERS.some((id) => {
    const z = panoramaState.zones[id];
    return z.localEvent || mediaImporter.get(id)?.video.paused === false;
  });
  if ((panoramaState.needsRedraw || hasLiveOverlay) && now - panoramaState.lastDrawMs >= 33) {
    renderPanoramaComposite(now);
  }

  updateWater(dt);
  leds?.update(dt);
  westBalance?.update();
  if (activeCamera !== planCamera) controls.update();
  reviewSound.update(activeCamera,{cueFrame:state.cueFrame,cuePlaying:state.cuePlaying && state.activePreset === 'ortho_section' && !state.scenePreview});
  if (roomLighting) roomLighting.render(() => { westBalance?.update(); renderer.render(scene,activeCamera); });
  else renderer.render(scene,activeCamera);
}

window.ant021Review = Object.freeze({
  snapshot() {
    const activeEntry = waterEntry ? {number:waterEntry.number,activeId:waterEntry.activeId,waterPulse:waterEntry.waterPulse,
      caption:waterEntry.caption,impacts:waterEntry.impacts,lights:waterEntry.lights,calm:waterEntry.calm} : null;
    return {
      loaded:state.loaded, preset:state.activePreset, iceOnly:state.iceOnly, isolated:state.isolated,
      selectedCell:cellPicker.value, tempo:state.tempo, cueFrame:state.cueFrame,
      show:{seconds:state.showTime, phase:SHOW_PHASES[state.showPhase],rate:state.showRate,running:state.showRunning,
        launchPending:Boolean(frontLaunch),...showJournal},
      roomVisible:roomRoot?.visible, scenePosition:activeCamera.position.toArray(), cameraType:activeCamera.type,
      ice:ice?.status(), water:wallWater?.status(), led:leds?.getState?.(), westLight:westBalance?.status(),
      vessel:landingVessel?.status(), roomLighting:roomLighting?.status(), automation:automation?.status(),
      landing:landingPose && {active:landingPose.active,bay:landingPose.bay,position:landingPose.position,board:landingPose.board,
        progress:landingPose.progress,phase:landingPose.phase,moving:landingPose.moving,showOwned:landingPose.showOwned,
        available:landingPose.available,activePieces:[...landingPose.offsets.values()].filter(value=>value!==0).length,
        vessel:landingVessel?.status(),pocket:landingPocket},
      performance:{id:currentPerformance.scene.id,sceneIndex:currentPerformance.scene.index,active:currentPerformance.active,
        wallFinish:currentPerformance.scene.wall.finish,shotTime:currentPerformance.scene.footageSecond,elapsed:currentPerformance.elapsed,
        bindings:Object.fromEntries([...clipBindings].map(([id,entries])=>[id,[...entries.values()]
          .map(entry=>({scene:entry.scene.id,time:entry.time}))]))},
      calving:activeEntry, waterEntry:activeEntry,
      coast:structuredClone(coastBays), sea:articulatedSea?.status(),
      records:Object.fromEntries(BAY_LETTERS.map(bay => [bay,activeRecord(bay)?.id ?? null])),
      media:Object.fromEntries(['master',...BAY_LETTERS].map(id => {
        const clip = mediaImporter.get(id);
        return [id,clip ? {name:clip.fileName,ready:clip.video.readyState,time:clip.video.currentTime,paused:clip.video.paused} : null];
      })),
      front:sceneHandles.frontPicture?.material?.map?.uuid,
      frontFilm:{
        name:mediaSource('front')?.fileName ?? null, fallback:approvedFrontFailed && !mediaImporter.get('front'),
        applied:Boolean(sceneHandles.frontPicture?.material?.map?.isVideoTexture),
        ready:mediaSource('front')?.video.readyState ?? 0, time:mediaSource('front')?.video.currentTime ?? 0,
        duration:mediaSource('front')?.duration ?? null, rate:mediaSource('front')?.video.playbackRate ?? 1,
        width:mediaSource('front')?.video.videoWidth ?? 0,height:mediaSource('front')?.video.videoHeight ?? 0,
        paused:mediaSource('front')?.video.paused ?? true,
        transport:approvedFrontTiming(),
        presented:mediaSource('front') === approvedFront ? frontPresented : null,
        texturePresentedFrames:mediaSource('front') === approvedFront ? frontUploaded?.presentedFrames ?? null : null,
        drawn:mediaSource('front') === approvedFront ? frontDrawn : null,
        mappedWithoutFlip:sceneHandles.frontPicture?.material?.map?.flipY === false
      }
    };
  },
  iceProof(id) { return ice?.proof?.(id); },
  waterProof(id) {
    const cap = ice?.focus(id);
    if (!cap?.waterEntryCap || !articulatedSea?.mesh) return null;
    const [x,,z] = cap.center;
    const travel = ice.proof(id)[0]?.[2] ?? 0;
    surfaceProbe.ray.origin.set(x,2,z);
    const hit = surfaceProbe.intersectObject(articulatedSea.mesh,false)[0];
    return {x,z,surfaceY:hit?.point.y ?? null,bottomY:ACT1_WATER_CAP.bottom+travel,topY:ACT1_WATER_CAP.top+travel};
  },
});

// Boot
loadSceneGlb();
loadEvidenceManifest();
requestAnimationFrame(animate);
