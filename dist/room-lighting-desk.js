const HEX = /^#[0-9a-f]{6}$/i;
const BAYS = 'ABCDEFGH';
const EMPTY = Object.freeze({on:null,level:null,colour:null});
const INDIVIDUAL_ICE = 'ICE-NODE';
const ICE_ADDRESS = /^[A-H]-0\d-0\d$/;
const ICE_COLOUR = '#b9e5f3';
const ICE_RATING = .16;

const roomGroups = [
  ['ALL','Entire room','Room'],
  ['ARCH','All architectural fill','Architectural fill'],
  ['LX','All scenic fixtures','Scenic fixtures'],
  ['PRA','All room practicals','Practical lights'],
  ['TASK','All station and island lights','Station and island lights'],
  ['EAST-TASK','East station','Station and island lights'],
  ['WEST-TASK','West station','Station and island lights'],
  ['ISLAND-STRIP','Island toe-kick strip','Station and island lights'],
  ['WALL','All concealed wall lights','Concealed wall lights'],
  ['WEST','West fissure · all 13 segments','Concealed wall lights'],
  ['E01','East recess E01','Concealed wall lights'],
  ['E02','East rear recess E02','Concealed wall lights'],
  ['W01','West return recess W01','Concealed wall lights'],
  ['STRIP','All opal and waterline strips','Strips and diffusers'],
  ['WATER','All waterline lighting','Strips and diffusers'],
  ['ICE','All eight ice bays','Ice bay lighting'],
  ['OTHER','Other fixture sources','Other fixtures'],
];

const recessLabels = {E01:'East recess',E02:'East rear recess',W01:'West return'};
const waterLabels = {West:'West fissure',...recessLabels};
const labelFrom = object => object?.userData?.name || object?.name || '';
const cssColour = colour => '#' + colour.getHexString();
const choice = (id,label,category,...groups) => ({id,label,category,groups});

function classifyLight(light) {
  const self = labelFrom(light);
  const parent = labelFrom(light.parent);
  const name = `${self} ${parent}`;
  const west = name.match(/West[\s_.-]+concealed[\s_.-]+(\d{2})\b/i);
  if (west) return choice(`WEST-${west[1]}`,`West fissure ${west[1]}`,'West fissure segments','WALL','WEST');
  const recess = name.match(/AGY_WallLight_(E01|E02|W01)_(\d+)/i);
  if (recess) return choice(`${recess[1]}-${recess[2]}`,`${recessLabels[recess[1]]} ${recess[2]}`,'Recess emitters','WALL',recess[1]);
  if (/AGY_BayE_Pocket/i.test(name)) return choice('E-POCKET','Bay E pocket fill','Concealed wall lights','WALL');
  const scenic = name.match(/\bLX0[1-8]\b/i)?.[0];
  if (scenic) return choice(scenic,self || parent,'Scenic fixtures','LX');
  const practical = name.match(/\bPRA-[A-Z-]+/i)?.[0];
  if (practical) return choice(practical,self || parent,'Practical lights','PRA');
  const station = name.match(/AGY_StationLight_(East|West)_(Cove|Lamp)/i);
  if (station) {
    const [,side,type] = station;
    return choice(`${side}-${type}`.toUpperCase(),`${side} ${type === 'Cove' ? 'cove' : 'reading lamp'}`,
      'Station and island lights','TASK',`${side.toUpperCase()}-TASK`);
  }
  const toe = name.match(/AGY_Island_Toe_Glow_Light_(\d+)/i);
  if (toe) return choice(`ISLAND-TOE-${toe[1]}`,`Toe-kick emitter ${Number(toe[1])+1}`,
    'Toe-kick emitters','TASK','STRIP','ISLAND-STRIP');
  return null;
}

function classifyGlow(node) {
  const name = labelFrom(node);
  if (/^Continuous ceiling\b/i.test(name)) return choice('CEILING-GLOW','Ceiling bounce glow','Architectural fill','ARCH');
  if (name === 'AGY_Island_Toe_Glow') return choice('ISLAND-TOE-OPAL','Island toe-kick diffuser','Strips and diffusers','TASK','STRIP','ISLAND-STRIP');
  if (name === 'AGY_Island_Lens_Bezels') return choice('ISLAND-LENSES','Island lens bezels','Strips and diffusers','TASK','STRIP');
  if (name === 'Act1_Archive_Opal_Reveal') return choice('ARCHIVE-OPAL','Archive opal reveal','Strips and diffusers','STRIP');
  if (/^Cornice.*tucked warm source/i.test(name)) return choice('CORNICE-OPAL','Cornice strip','Strips and diffusers','STRIP');
  const fixture = name.match(/^(east|west)\b.*(frosted lamp lens|shielded task-light slit)/i);
  if (fixture) {
    const side = fixture[1].toUpperCase();
    const type = fixture[2].startsWith('frosted') ? 'lens' : 'slit';
    const label = `${side[0]}${side.slice(1).toLowerCase()} ${type === 'lens' ? 'lamp diffuser' : 'task-light slit'}`;
    return choice(`${side}-${type.toUpperCase()}`,label,'Strips and diffusers','TASK','STRIP',`${side}-TASK`);
  }
  const vessel = {'Rear Navigation lantern':'Vessel navigation lantern','Rear Port window':'Vessel port window',
    'Rear Starboard window':'Vessel starboard window'}[name];
  if (vessel) return choice(`VESSEL-${vessel.split(' ')[1].toUpperCase()}`,vessel,'Other fixtures','OTHER');
  return null;
}

function colourBinding(target,key,readIntensity,writeIntensity,{readOn,writeOn,rated=1}={}) {
  const colour = target[key];
  const previousColour = colour.clone();
  const read = () => ({colour:cssColour(colour), intensity:readIntensity(), on:readOn?.() ?? true});
  function apply(next) {
    const previousIntensity = readIntensity();
    const previousOn = readOn?.();
    const changeColour = next.tint !== null;
    if (changeColour) {
      previousColour.copy(colour);
      colour.set(next.tint);
    }
    if (writeIntensity) writeIntensity(next.intensity);
    writeOn?.(next.on);
    return () => {
      if (changeColour) colour.copy(previousColour);
      if (writeIntensity) writeIntensity(previousIntensity);
      writeOn?.(previousOn);
    };
  }
  return {rated,read,apply};
}

function lightBinding(light,west) {
  const rated = light.intensity || (west ? Math.min(.17,.095*(light.userData.baseIntensity ?? 1.45)) : light.userData.baseIntensity) || 1;
  return colourBinding(light,'color',() => light.intensity,value => { light.intensity=value; },
    {readOn:() => light.visible,writeOn:value => { light.visible=value; },rated});
}

function glowBinding(material) {
  return colourBinding(material,'emissive',() => material.emissiveIntensity,value => { material.emissiveIntensity=value; },
    {rated:material.emissiveIntensity || .24});
}

function waterBinding(uniforms) {
  return colourBinding(uniforms[0].fixtureTint,'value',() => uniforms[0].fixtureLevel.value,value => {
    for (const layer of uniforms) layer.fixtureLevel.value=value;
  });
}

function normalizedPatch(patch) {
  return {
    on:typeof patch?.on === 'boolean' ? patch.on : null,
    level:Number.isFinite(patch?.level) ? Math.min(2,Math.max(0,patch.level)) : null,
    colour:typeof patch?.colour === 'string' && HEX.test(patch.colour) ? patch.colour.toLowerCase() : null,
  };
}

/** Manual overrides are scoped to the render, leaving cue and LED rebasing on their own output. */
export function createRoomLightingDesk({container,scene,roomRoot,hemiLight,ambientLight,keyDirLight,wallWater,recessMaterials=[],
  iceAddresses:addresses=[],onChange=()=>{},storageKey='ant021.room-lighting.v1'}={}) {
  const targets = new Map();
  const fixtures = [];
  const ice = new Map();
  const iceNodes = new Set(addresses.filter(id => typeof id === 'string' && id.length === 7 && ICE_ADDRESS.test(id)));
  const addressBays = new Map([...BAYS].map(bay => [bay,[]]));
  for (const address of iceNodes) addressBays.get(address[0]).push(address);
  const overrides = new Map();
  const clones = [];
  const taken = new Set([hemiLight,ambientLight,keyDirLight]);
  const shellMaterials = new Set(recessMaterials.filter(material=>material?.emissive));
  const add = (entry,bindings=[]) => {
    targets.set(entry.id,{...entry,bindings});
    if (bindings.length) fixtures.push(targets.get(entry.id));
  };
  for (const [id,label,category] of roomGroups) add(choice(id,label,category));
  const architecture = [
    ['HEMISPHERE','Hemisphere fill',hemiLight],['AMBIENT','Ambient fill',ambientLight],['KEY','Directional key',keyDirLight],
  ];
  for (const [id,label,light] of architecture) {
    if (light) add(choice(id,label,'Architectural fill','ARCH'),[lightBinding(light)]);
  }
  if (hemiLight?.groundColor) add(choice('GROUND','Hemisphere ground tint','Architectural fill','ARCH'),[
    colourBinding(hemiLight,'groundColor',() => 1,null),
  ]);
  let otherLights=0;
  (scene ?? roomRoot)?.traverse(node=>{
    if (!node.isLight || taken.has(node)) return;
    const candidate = classifyLight(node);
    const entry = candidate ?? choice(`OTHER-${++otherLights}`,labelFrom(node) || `Unlabelled fixture ${otherLights}`,'Other fixtures','OTHER');
    const existing = targets.get(entry.id);
    const binding = lightBinding(node,entry.groups.includes('WEST'));
    if (existing) existing.bindings.push(binding);
    else add(entry,[binding]);
  });
  roomRoot?.traverse(node=>{
    if (!node.isMesh) return;
    const entry=classifyGlow(node);
    const source=Array.isArray(node.material) ? node.material : [node.material];
    if (entry) {
      const bindings=[];
      const materials=source.map(material=>{
        if (!material?.emissive) return material;
        const clone=material.clone();
        bindings.push(glowBinding(clone));
        return clone;
      });
      if (bindings.length) {
        const original=node.material;
        node.material=Array.isArray(original) ? materials : materials[0];
        clones.push(()=>{
          node.material=original;
          materials.forEach((material,index)=>{ if (material !== source[index]) material.dispose(); });
        });
        add(entry,bindings);
      }
    }
    if (/AGY_CarvedWall_|West [•_.-] enclosed/i.test(labelFrom(node))) {
      for (const material of source) if (material?.emissive) shellMaterials.add(material);
    }
  });
  if (shellMaterials.size) add(choice('RECESS-BOUNCE','Recess and fissure surface glow','Concealed wall lights','WALL'),
    [...shellMaterials].map(glowBinding));

  const waterPanels = new Map();
  wallWater?.group?.traverse(node=>{
    if (node.userData?.role !== 'wall-water-perspex') return;
    const {mount}=node.userData;
    const uniforms=node.material.uniforms;
    if (!uniforms?.fixtureTint || !uniforms.fixtureLevel) return;
    if (!waterPanels.has(mount)) waterPanels.set(mount,[]);
    waterPanels.get(mount).push(uniforms);
  });
  for (const [mount,uniforms] of waterPanels) add(choice(`WATER-${mount.toUpperCase()}`,`${waterLabels[mount] ?? mount} waterline`,
    'Strips and diffusers','STRIP','WATER'),[waterBinding(uniforms)]);
  for (const bay of BAYS) {
    const entry=choice(`ICE-${bay}`,`Ice bay ${bay}`,'Ice bay lighting','ICE');
    add(entry);
    ice.set(entry.id,entry);
  }
  for (const entry of targets.values()) {
    entry.count=entry.id === 'ALL' ? fixtures.length+ice.size : entry.bindings.length || Number(ice.has(entry.id));
    if (!entry.count) entry.count=[...fixtures,...ice.values()].filter(fixture=>fixture.groups.includes(entry.id)).length;
  }

  try {
    const stored=JSON.parse(storageKey && globalThis.localStorage?.getItem(storageKey) || 'null');
    if (stored?.version === 1 && stored.overrides && typeof stored.overrides === 'object') {
      for (const [id,value] of Object.entries(stored.overrides)) set(id,value,false);
    }
  } catch { /* The live desk can run without browser storage. */ }

  function resolved(entry) {
    const master=overrides.get('ALL') ?? EMPTY;
    let on=master.on;
    let level=null;
    let tint=master.colour;
    let active=overrides.has('ALL');
    for (const id of [...entry.groups,entry.id]) {
      const value=overrides.get(id);
      if (!value) continue;
      active=true;
      if (value.on === false || (value.on === true && on !== false)) on=value.on;
      level=value.level ?? level;
      tint=value.colour ?? tint;
    }
    return active ? {on,level,tint,master:master.level ?? 1} : null;
  }

  function output(base,settings,rated) {
    if (!settings) return {...base,tint:null};
    const on=settings.on ?? (settings.level === null ? base.on : true);
    const intensity=settings.level === null ? (settings.on && !base.intensity ? rated : base.intensity) : rated*settings.level;
    return {...base,on,tint:settings.tint,colour:settings.tint ?? base.colour,intensity:on ? intensity*settings.master : 0};
  }

  function render(draw) {
    if (!overrides.size) return draw();
    const restore=[];
    try {
      for (const entry of fixtures) {
        const settings=resolved(entry);
        if (!settings) continue;
        for (const binding of entry.bindings) restore.push(binding.apply(output(binding.read(),settings,binding.rated)));
      }
      return draw();
    } finally {
      for (const undo of restore.reverse()) undo();
    }
  }

  function look(id,base) {
    const entry=ice.get(id);
    if (!entry) return base;
    const settings=resolved(entry);
    if (!settings) return base;
    const {colour,intensity}=output({...base,on:true},settings,ICE_RATING);
    return {...base,colour,intensity};
  }

  function iceCueLights(lights,bayLooks) {
    if (!overrides.size) return lights;
    const byBay = new Map();
    function lightingForBay(bay) {
      if (!byBay.has(bay)) {
        const entry=ice.get('ICE-'+bay);
        byBay.set(bay,entry && resolved(entry));
      }
      return byBay.get(bay);
    }
    const inherited = lights.flatMap(light=>{
      const settings=lightingForBay(String(light.id).charAt(0));
      if (!settings) return [light];
      const intensity=light.intensity*(settings.level ?? 1)*settings.master;
      return settings.on === false || intensity <= 0 ? [] : [{...light,colour:settings.tint ?? light.colour,intensity}];
    });
    const local = [...overrides].filter(([id]) => iceNodes.has(id));
    if (!local.length) return inherited;
    const results = new Map(inherited.map(light => [light.id,light]));
    for (const [id,patch] of local) {
      const bay = id[0];
      const settings = lightingForBay(bay);
      const cue = results.get(id);
      const wash = bayLooks?.[bay];
      const master = settings?.master ?? 1;
      const base = (cue?.intensity ?? 0) + (wash?.intensity ?? 0);
      const level = patch.level === null ? base || ICE_RATING*(settings?.level ?? 1)*master : ICE_RATING*patch.level*master;
      results.set(id,{
        ...cue,id,colour:patch.colour ?? cue?.colour ?? wash?.colour ?? settings?.tint ?? ICE_COLOUR,
        intensity:patch.on === false || settings?.on === false ? 0 : level,
        // Replace the bay emission only on this piece. A zero-level entry masks it as well.
        maskBay:true,
      });
    }
    return [...results.values()];
  }

  function iceAddresses(target='ICE') {
    if (target === 'ICE' || target === 'ALL') return [...iceNodes];
    if (iceNodes.has(target)) return [target];
    return [...(addressBays.get(typeof target === 'string' && target.startsWith('ICE-') ? target.slice(4) : target) ?? [])];
  }

  function changed() {
    if (storageKey) {
      try {
        globalThis.localStorage?.setItem(storageKey,JSON.stringify({version:1,overrides:Object.fromEntries(overrides)}));
      } catch { /* Storage is optional. */ }
    }
    onChange();
  }

  function set(id,patch,update=true) {
    if (!targets.get(id)?.count && !iceNodes.has(id)) return false;
    const value=normalizedPatch({...overrides.get(id),...patch});
    if (Object.values(value).every(item=>item === null)) overrides.delete(id);
    else overrides.set(id,value);
    if (update) changed();
    return true;
  }

  function reset(id, update=true) {
    if (id === undefined) overrides.clear();
    else overrides.delete(id);
    if (update) changed();
  }

  function status() {
    return {
      overrides:Object.fromEntries([...overrides].map(([id,value])=>[id,{...value}])),
      fixtures:Object.fromEntries(fixtures.map(entry=>{
        const settings=resolved(entry);
        const readings=entry.bindings.map(binding=>{
          const {on,colour,intensity}=output(binding.read(),settings,binding.rated);
          return {on,colour,intensity};
        });
        return [entry.id,readings];
      })),
      iceBays:[...ice.keys()],
      iceNodeCount:iceNodes.size,
      iceNodeOverrides:Object.fromEntries([...overrides].filter(([id])=>iceNodes.has(id)).map(([id,value])=>[id,{...value}])),
      selectedIceAddress:panel?.selectedIceAddress() ?? null,
    };
  }

  const panel=container && mountDesk(container,[...targets.values()].filter(entry=>entry.count),iceAddresses(),{set,reset,
    read:id=>overrides.get(id) ?? EMPTY,
    tint:entry=>entry.bindings[0]?.read().colour ?? (iceNodes.has(entry.id) ? resolved(ice.get('ICE-'+entry.id[0]))?.tint ?? ICE_COLOUR : '#ffffff'),
    edited:()=>overrides.size,
  });
  return {render,look,iceCueLights,iceAddresses,set,reset,status,
    selectTarget:id=>panel?.selectTarget(id) ?? false,
    getOverrides:()=>Object.fromEntries(overrides),
    setOverrides(value){
      reset(undefined,false);
      for (const [id,patch] of Object.entries(value ?? {})) set(id,patch,false);
      panel?.refreshDesk();
    },
    dispose(){
    panel?.remove();
    for (const cleanup of clones) cleanup();
  }};
}

function mountDesk(container,targets,addresses,api) {
  const doc=container.ownerDocument;
  const element=(tag,props={})=>Object.assign(doc.createElement(tag),props);
  const button=(textContent,onclick)=>element('button',{type:'button',className:'btn',textContent,onclick});
  const field=(title,input)=>{
    const label=element('label',{className:'room-lighting-field'});
    label.append(element('span',{className:'field-label',textContent:title}),input);
    return label;
  };
  const panel=element('div',{className:'room-lighting-desk'});
  const head=element('div',{className:'panel-head'});
  const mode=element('span',{className:'chip mono'});
  mode.setAttribute('role','status');
  head.append(element('h2',{textContent:'Room lighting'}),mode);
  const fixture=element('select',{id:'room-light-target'});
  const options=new Map();
  const targetsById=new Map(targets.map(entry=>[entry.id,entry]));
  const knownAddresses=new Set(addresses);
  for (const entry of targets) {
    if (!options.has(entry.category)) {
      const group=element('optgroup',{label:entry.category});
      options.set(entry.category,group);
      fixture.append(group);
    }
    options.get(entry.category).append(element('option',{value:entry.id,textContent:entry.label}));
  }
  const address=element('input',{id:'room-light-address',type:'text',placeholder:'F-09-02',autocomplete:'off',spellcheck:false});
  const addressField=field('Ice address',address);
  addressField.classList.add('room-lighting-address');
  if (addresses.length) {
    options.get('Ice bay lighting').append(element('option',{value:INDIVIDUAL_ICE,textContent:'Individual ice LED'}));
    const suggestions=element('datalist',{id:'room-light-addresses'});
    suggestions.append(...addresses.map(value=>element('option',{value})));
    address.setAttribute('list',suggestions.id);
    addressField.append(suggestions);
  }
  const power=element('select',{id:'room-light-power'});
  power.append(...[['cue','Follow cue'],['on','On'],['off','Off']].map(([value,textContent])=>element('option',{value,textContent})));
  const colour=element('input',{type:'color',id:'room-light-colour',value:'#ffffff'});
  const level=element('input',{type:'range',id:'room-light-level',min:0,max:200,step:1,value:100});
  const percent=element('output',{className:'mono'});
  percent.setAttribute('for','room-light-level');
  const levelField=field('Manual level',level);
  levelField.append(percent);
  const grid=element('div',{className:'room-lighting-grid'});
  grid.append(field('Group or fixture',fixture),addressField,field('Power',power),levelField,field('Colour',colour));
  const actions=element('div',{className:'room-lighting-actions'});
  const resetSelected=button('Return to cue',()=>{ const entry=selected(); if (entry) api.reset(entry.id); draw(); });
  const resetAll=button('Return all to cues',()=>{api.reset();draw();});
  actions.append(resetSelected,resetAll);
  panel.append(head,grid,actions);
  container.append(panel);

  function selectedIceAddress() {
    const id=address.value.trim().toUpperCase();
    return fixture.value === INDIVIDUAL_ICE && knownAddresses.has(id) ? id : null;
  }

  function selected() {
    const id=selectedIceAddress();
    return id ? {id,bindings:[]} : targetsById.get(fixture.value);
  }

  function draw() {
    const entry=selected();
    const current=entry ? api.read(entry.id) : EMPTY;
    addressField.hidden=fixture.value !== INDIVIDUAL_ICE;
    address.setAttribute('aria-invalid',String(!addressField.hidden && !!address.value.trim() && !entry));
    level.value=(current.level ?? 1)*100;
    level.disabled=!entry || entry.id === 'GROUND';
    power.value=current.on === null ? 'cue' : current.on ? 'on' : 'off';
    power.disabled=!entry || entry.id === 'GROUND';
    colour.disabled=!entry;
    colour.value=current.colour ?? (entry ? api.tint(entry) : ICE_COLOUR);
    status();
  }
  function status() {
    const entry=selected();
    const current=entry ? api.read(entry.id) : EMPTY;
    percent.value=current.level === null ? 'Cue' : `${level.value}%`;
    const edited=api.edited();
    mode.textContent=edited ? `${edited} manual` : 'Following cues';
    resetSelected.disabled=current === EMPTY;
    resetAll.disabled=!edited;
  }
  function edit(patch) {
    const entry=selected();
    if (entry) api.set(entry.id,patch);
    status();
  }
  fixture.onchange=()=>{
    draw();
    if (!addressField.hidden) address.focus();
  };
  address.oninput=draw;
  address.onchange=()=>{ address.value=selectedIceAddress() ?? address.value; draw(); };
  power.onchange=()=>edit({on:power.value === 'cue' ? null : power.value === 'on'});
  level.oninput=()=>edit({level:Number(level.value)/100});
  colour.oninput=()=>edit({colour:colour.value});
  panel.selectedIceAddress=selectedIceAddress;
  panel.selectTarget=id=>{
    if (knownAddresses.has(id)) {
      fixture.value=INDIVIDUAL_ICE;
      address.value=id;
    } else if (targetsById.has(id)) fixture.value=id;
    else return false;
    draw();
    return true;
  };
  panel.refreshDesk=draw;
  draw();
  return panel;
}
