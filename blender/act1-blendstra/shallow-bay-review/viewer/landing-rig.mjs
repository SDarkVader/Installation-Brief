import { createReviewSound } from '../review-sound.js';
import { createRoomLightingDesk } from '../room-lighting-desk.js';
import { cellSoundAddresses, createCellSoundMap } from '../cell-sound-map.mjs';

const SHELF_CUE = .96;
const CELL_DROP_ONSET_M = .004;
const LANDING_LIGHTS = {
  ALL: 'All landing lights', ARCH: 'Main fills', HEMISPHERE: 'Sky fill', GROUND: 'Ground tint', KEY: 'Warm key',
  'OTHER-1': 'Cold rim fill', 'OTHER-2': 'Entry LED spill', 'RECESS-BOUNCE': 'Entry LED marker',
};

export const BOAT_SOUND_PRESETS = Object.freeze({
  'Quiet Landing': { air:[.21,.18,.86], approach:'brash-ice', land:'landing-rope', cells:['brash-ice','landing-rope'],
    description:'Sheltered air, a little brash ice, then landing rope.' },
  'Exposed Bay': { air:[.96,.88,.09], approach:'timber-rigging', land:'landing-rope', cells:['brash-ice','timber-rigging'],
    description:'Open wind and bay air with working rigging and rope.' },
  'Ice Pressure': { air:[.73,.50,.13], approach:'ice-fracture', land:'brash-ice', cells:['ice-fracture','brash-ice'],
    description:'A fracture as the boat closes in, then loose ice at the edge.' },
  'Working Crew': { air:[.34,.24,.92], approach:'timber-rigging', land:'boots-on-snow', cells:['landing-rope','boots-on-snow','timber-rigging'],
    description:'Boat timbers on approach and boots on the landing.' },
  'Penguin Shore': { air:[.35,.62,.12], approach:'penguin-colony', land:'field-pencil', cells:['penguin-colony','field-pencil'],
    description:'A colony on the shore and field notes at the stop.' },
});

const phaseAir = {
  Orientation:[.84,.74,.91], Exploration:[1,1,.92], Reflection:[.69,.59,.74],
};
const bayF = cellSoundAddresses('F');

const worldPosition = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

function nearestFloe(boat, floes) {
  if (!worldPosition(boat)) return null;
  let nearest = null;
  let closest = Infinity;
  for (const position of Object.values(floes ?? {})) {
    if (!worldPosition(position)) continue;
    const distance = (boat[0] - position[0]) ** 2 + (boat[2] - position[2]) ** 2;
    if (distance < closest) {
      closest = distance;
      nearest = position;
    }
  }
  return nearest;
}

function scopeLightPicker(container) {
  container.querySelector('.panel-head h2').textContent = 'Landing lighting';
  const picker = container.querySelector('#room-light-target');
  for (const option of [...picker.options]) {
    if (Object.hasOwn(LANDING_LIGHTS, option.value)) option.textContent = LANDING_LIGHTS[option.value];
    else option.remove();
  }
  for (const group of picker.querySelectorAll('optgroup')) {
    if (!group.children.length) group.remove();
    else if (group.label === 'Other fixtures') group.label = 'Rim and entry spill';
    else if (group.label === 'Concealed wall lights') group.label = 'Entry LED';
  }
}

export function mountLandingRig(container, { sky, sun, rim, entrySpill, entryMaterial, onLightingChange } = {}) {
  const doc = container.ownerDocument;
  const soundPanel = doc.createElement('section');
  soundPanel.className = 'landing-rig__sound';
  soundPanel.setAttribute('aria-label', 'Landing sound');
  const lightingPanel = doc.createElement('section');
  lightingPanel.className = 'landing-rig__lighting';
  lightingPanel.setAttribute('aria-label', 'Landing lighting');
  container.replaceChildren(soundPanel, lightingPanel);

  const sound = createReviewSound(soundPanel);
  const soundToggle = soundPanel.querySelector('[data-sound-toggle]');
  const soundEnabled = () => soundToggle.getAttribute('aria-pressed') === 'true';
  const cellMap=createCellSoundMap();
  const presets=doc.createElement('div');
  presets.className='landing-rig__presets';
  const presetLabel=doc.createElement('label');
  presetLabel.textContent='Landing sound preset';
  presetLabel.htmlFor='boat-sound-preset';
  const presetSelect=doc.createElement('select');
  presetSelect.id='boat-sound-preset';
  for(const name of Object.keys(BOAT_SOUND_PRESETS))presetSelect.add(new Option(name,name));
  const presetDescription=doc.createElement('p');
  presetDescription.className='landing-rig__preset-note';
  const applyButton=doc.createElement('button');
  applyButton.id='boat-sound-apply-bay';
  applyButton.type='button';
  applyButton.className='btn';
  applyButton.textContent='Apply across Bay F';
  const appliedNote=doc.createElement('output');
  appliedNote.className='landing-rig__preset-note';
  appliedNote.setAttribute('role','status');
  presets.append(presetLabel,presetSelect,presetDescription,applyButton,appliedNote);
  soundPanel.insertBefore(presets,soundPanel.children[2]);
  let camera;
  soundToggle.addEventListener('click', () => sound.update(camera));

  // Give the desk only the landing lamps. The authored GLB stays outside its fixture search.
  const lighting = createRoomLightingDesk({
    container: lightingPanel, hemiLight: sky, keyDirLight: sun, recessMaterials: [entryMaterial],
    scene: { traverse(visit) { visit(rim); visit(entrySpill); } },
    onChange: onLightingChange, storageKey: 'ant021.boat-landing.lighting.v1',
  });
  scopeLightPicker(lightingPanel);

  let previous = { progress: 0, entry: 'outside', drops:{} };
  let mood = 'Orientation';
  let preset=presetSelect.value;
  let appliedPreset=null;
  let ambientMix;
  const restHeight=new Map();
  const cueHistory = [];
  const reached = new Set();
  const recentlyPlayed=new Map();
  const cueCounts = { 'brash-ice': 0, 'landing-rope': 0 };

  function updatePreset() {
    const chosen=BOAT_SOUND_PRESETS[preset];
    presetDescription.textContent=chosen.description;
    ambientMix=chosen.air.map((level,i)=>level*phaseAir[mood][i]);
    sound.setSceneMix(ambientMix);
  }
  updatePreset();
  presetSelect.addEventListener('change',()=>{
    preset=presetSelect.value;
    if(sound.getMix().mode)sound.setMix({...sound.getMix(),mode:''});
    appliedNote.textContent='';
    updatePreset();
  });
  applyButton.addEventListener('click',()=>{
    const clips=BOAT_SOUND_PRESETS[preset].cells;
    cellMap.reload();
    const written=cellMap.setMany(bayF,id=>{
      const [,row,column]=id.split('-');
      return clips[(Number(row)+Number(column))%clips.length];
    });
    if(!written){appliedNote.textContent='Bay F sound assignments were not updated.';return;}
    appliedPreset=preset;
    appliedNote.textContent=`${preset} applied to all ${bayF.length} Bay F nodes.`;
  });
  doc.defaultView?.addEventListener('storage',()=>cellMap.reload());

  function spot(event, clip, position, progress) {
    if (reached.has(event) || !clip || !worldPosition(position)) return;
    reached.add(event);
    const time=performance.now();
    const nearby=recentlyPlayed.get(clip);
    const duplicate=event.startsWith('cell:')&&nearby&&time-nearby.time<240&&
      Math.hypot(nearby.position[0]-position[0],nearby.position[2]-position[2])<.16;
    const startRequested=Boolean(soundEnabled()&&!duplicate);
    if(startRequested){
      if(event.startsWith('cell:'))void sound.playCell(clip,position);
      else sound.impact(clip,position);
    }
    if(startRequested)recentlyPlayed.set(clip,{time,position});
    cueCounts[clip]=(cueCounts[clip]??0)+1;
    cueHistory.push({ event, clip, position:[...position], progress, startRequested });
    if (cueHistory.length > 16) cueHistory.shift();
  }

  return {
    update({ camera: currentCamera, progress, drive, entry, boat, brash, landing, shoreline }) {
      camera = currentCamera ?? camera;
      sound.update(camera);
      if (!Number.isFinite(progress) || progress < 0 || progress > 1) return;
      if (progress === 0) { reached.clear(); recentlyPlayed.clear(); }
      const nextMood = progress >= SHELF_CUE ? 'Reflection' : entry === 'outside' ? 'Orientation' : 'Exploration';
      if (mood !== nextMood) {
        mood = nextMood;
        updatePreset();
      }
      const advancing=drive==='approach'&&progress>previous.progress;
      const drops={};
      for(const [id,position] of Object.entries(shoreline??{})){
        if(!worldPosition(position)||!id.startsWith('F-'))continue;
        if(progress===0||!restHeight.has(id))restHeight.set(id,position[1]);
        drops[id]=restHeight.get(id)-position[1];
      }
      if (advancing) {
        const profile=BOAT_SOUND_PRESETS[preset];
        if (previous.entry === 'outside' && (entry === 'crossing' || entry === 'inside')) {
          spot('approach',profile.approach,nearestFloe(boat,brash)??boat,progress);
        }
        if (previous.progress < SHELF_CUE && progress >= SHELF_CUE)spot('landing',profile.land,landing??boat,progress);
      }
      if(advancing){
        for(const [id,drop] of Object.entries(drops)){
          if((previous.drops[id]??0)>CELL_DROP_ONSET_M||drop<=CELL_DROP_ONSET_M)continue;
          const [x,y,z]=shoreline[id];
          spot('cell:'+id,cellMap.get(id),[x,Math.max(.86,y),z],progress);
        }
      }
      previous = { progress, entry, drops };
    },
    render: lighting.render,
    status() {
      const { fixtures, overrides } = lighting.status();
      return {
        sound: {enabled:soundEnabled(),mood,preset,ambientMix:[...ambientMix],appliedPreset,assignedBayNodes:bayF.filter(id=>cellMap.get(id)).length,
          counts:{...cueCounts},cues:structuredClone(cueHistory)},
        lighting: { fixtures, overrides },
      };
    },
  };
}
