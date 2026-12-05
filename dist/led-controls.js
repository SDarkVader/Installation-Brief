const PHASE_NAMES = ['Orientation', 'Exploration', 'Interconnection', 'Reflection'];
const WEST_SEGMENTS = Array.from({ length: 13 }, (_, index) => `WEST-${String(index + 1).padStart(2, '0')}`);
export const WALL_LED_GROUPS = ['West', 'E01', 'E02', 'W01'];
const POCKET = 'BayE';
const SCENIC = Array.from({ length: 8 }, (_, index) => `LX0${index + 1}`);
const ICE = [...'ABCDEFGH'].map(letter => `ICE-${letter}`);
const EXISTING_TARGETS = [...WALL_LED_GROUPS, ...WEST_SEGMENTS, POCKET, ...SCENIC];
const TARGETS = [...EXISTING_TARGETS, ...ICE];
const TARGET_SET = new Set(TARGETS);
const WEST_SET = new Set(WEST_SEGMENTS);
const SCENIC_SET = new Set(SCENIC);
const ICE_SET = new Set(ICE);
const TITLE = {
  West: 'West fissure · all 13 segments', E01: 'E01 · East recessed light', E02: 'E02 · East rear recessed light',
  W01: 'W01 · West return recessed light', BayE: 'Bay E · Pocket fill', LX01: 'LX01 · Threshold', LX02: 'LX02 · West upper wash',
  LX03: 'LX03 · West crevice', LX04: 'LX04 · Rear archive', LX05: 'LX05 · East shelf low wash',
  LX06: 'LX06 · East shelf upper wash', LX07: 'LX07 · Rear ice return', LX08: 'LX08 · Island face wash',
};
const PALETTES = [null, ['#a6dbe9', '#bcdfed', '#b5dbe9', '#e7d3bb'],
  ['#83dde5', '#91ddec', '#87d7e4', '#b8dceb'], ['#a3b7ec', '#b5c7ee', '#a6bbee', '#dcccbf']];
const INITIAL_COLOURS = { West: '#8ddff3', E01: '#9dd8ec', E02: '#a7d9ee', W01: '#b6e2eb' };
const BASE = { on: true, level: 1, colour: null, white: 0, aim: null };
const TARGET_FIELDS = Object.keys(BASE);
const HEX = /^#[0-9a-f]{6}$/i;
const numberIn = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const copy = item => JSON.parse(JSON.stringify(item));

function freshState() {
  return {
    version: 1, master: 1, fade: 0.45,
    phases: PALETTES.map(palette => ({ targets: Object.fromEntries(TARGETS.map(id => [id, {
      ...BASE,
      level: ICE_SET.has(id) ? 0 : BASE.level,
      colour: palette && WALL_LED_GROUPS.includes(id) ? palette[WALL_LED_GROUPS.indexOf(id)] : null,
    }])) })),
  };
}

function validateTarget(id, item) {
  if (!isRecord(item) || Object.keys(item).length !== TARGET_FIELDS.length || !TARGET_FIELDS.every(key => Object.hasOwn(item, key)) ||
      typeof item.on !== 'boolean' || !numberIn(item.level, 0, 1.5) || !numberIn(item.white, 0, 1) ||
      !(item.colour === null || typeof item.colour === 'string' && HEX.test(item.colour))) return null;
  if (item.aim !== null && (!SCENIC_SET.has(id) || !Array.isArray(item.aim) || item.aim.length !== 3 ||
      !Array.from(item.aim).every((value, index) => numberIn(value, index === 1 ? 0 : -12, index === 1 ? 6 : 12)))) return null;
  return { on: item.on, level: item.level, colour: item.colour, white: item.white, aim: item.aim ? [...item.aim] : null };
}

export function normalizeLedCues(value) {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.phases) || value.phases.length !== 4 ||
      !Array.from(value.phases).every(isRecord)) return null;
  const result = freshState();
  if (value.phases.some(phase => Object.hasOwn(phase, 'targets'))) {
    if (!numberIn(value.master, 0, 1.5) || !numberIn(value.fade, 0.1, 8)) return null;
    result.master = value.master;
    result.fade = value.fade;
    for (const [index, phase] of value.phases.entries()) {
      if (Object.hasOwn(phase, 'fixtures') || !isRecord(phase.targets) ||
          !EXISTING_TARGETS.every(id => Object.hasOwn(phase.targets, id))) return null;
      for (const [id, target] of Object.entries(phase.targets)) {
        if (!TARGET_SET.has(id)) return null;
        const clean = validateTarget(id, target);
        if (!clean) return null;
        result.phases[index].targets[id] = clean;
      }
    }
    return result;
  }
  // Older tune-desk files carry the eight fixed LX states without wall groups.
  if (value.transitionSeconds !== undefined && !numberIn(value.transitionSeconds, 0.1, 8)) return null;
  result.fade = value.transitionSeconds ?? result.fade;
  const optics = {};
  if (value.optics !== undefined) {
    if (!isRecord(value.optics)) return null;
    for (const [id, edit] of Object.entries(value.optics)) {
      if (!SCENIC_SET.has(id) || !isRecord(edit)) return null;
      if (edit.aim === undefined) continue;
      if (!Array.isArray(edit.aim) || edit.aim.length !== 3 || !Array.from(edit.aim).every((coordinate, axis) =>
        numberIn(coordinate, 0, axis === 1 ? 3.12 : 8))) return null;
      optics[id] = [edit.aim[0], edit.aim[1], -edit.aim[2]];
    }
  }
  for (const [index, phase] of value.phases.entries()) {
    if (!Array.isArray(phase?.fixtures) || phase.fixtures.length !== SCENIC.length) return null;
    const ids = new Set(phase.fixtures.map(fixture => fixture?.id));
    if (ids.size !== SCENIC.length || !SCENIC.every(id => ids.has(id))) return null;
    for (const item of phase.fixtures) {
      if (typeof item.on !== 'boolean' || typeof item.color !== 'string' || !HEX.test(item.color) || !numberIn(item.power, 0, 25)) return null;
      result.phases[index].targets[item.id] = { ...BASE, on: item.on, colour: item.color, level: item.power / 25 * 1.5,
        aim: optics[item.id] ? [...optics[item.id]] : null };
    }
  }
  return result;
}

function sourceId(node) {
  const explicit = node?.userData?.wallLedId ?? node?.userData?.fixtureId;
  if (TARGET_SET.has(explicit)) return explicit;
  if (!node?.name) return node?.isLight ? sourceId(node.parent) : null;
  const west = node.name.match(/(?:west[\s._-]+concealed|west[\s._-]+fissure|\bwest)[\s._-]+(0[1-9]|1[0-3])(?=$|\D)/i);
  const scenic = node.name.match(/(?:^|[^a-zA-Z0-9])(LX0[1-8])(?=$|[^0-9])/i);
  const pod = node.name.match(/(?:^|[^a-zA-Z0-9])(E01|E02|W01)(?=$|[^0-9])/i);
  if (west) return `WEST-${west[1]}`;
  if (scenic) return scenic[1].toUpperCase();
  if (/AGY[_-]BayE[_-]Pocket/i.test(node.name)) return POCKET;
  if (pod && (node.isLight || /(?:wall[_-]?light|led|emitter|emissive|diffuser|luminaire|glow)/i.test(node.name))) return pod[1].toUpperCase();
  if (node.isLight) return sourceId(node.parent);
  return null;
}

function makeNodeBinding(THREE, node) {
  if (typeof node === 'function') return { apply: node };
  if (typeof node?.apply === 'function') return node;
  if (node?.isLight && node.color && Number.isFinite(node.intensity)) {
    const readAim = () => node.target?.getWorldPosition(new THREE.Vector3());
    const initial = { color: node.color.clone(), intensity: node.intensity, aim: readAim() };
    const white = new THREE.Color('#fff4e5');
    const output = {};
    return {
      get colour() { return `#${initial.color.getHexString()}`; },
      get aim() { return initial.aim?.toArray(); },
      apply(state) {
        node.intensity = initial.intensity * state.intensity;
        node.color.copy(state.colour ? new THREE.Color(state.colour) : initial.color).lerp(white, state.white);
        if (initial.aim) {
          const aim = state.aim ? new THREE.Vector3().fromArray(state.aim) : initial.aim.clone();
          if (node.target.parent) node.target.parent.worldToLocal(aim);
          node.target.position.copy(aim);
        }
        output.colour = node.color.clone();
        output.intensity = node.intensity;
        output.aim = readAim();
      },
      rebase() {
        if (!output.colour?.equals(node.color)) initial.color.copy(node.color);
        if (output.intensity !== node.intensity) initial.intensity = node.intensity;
        const aim = readAim();
        if (aim && !output.aim?.equals(aim)) initial.aim = aim;
      },
    };
  }
  if (node?.isMesh && node.material) {
    const original = node.material;
    const list = (Array.isArray(original) ? original : [original]).map(material => {
      const target = material.emissive ? 'emissive' : material.isMeshBasicMaterial ? 'color' : null;
      if (!target) return { material };
      const cloned = material.clone();
      return { material: cloned, target, colour: cloned[target].clone(), level: cloned.emissiveIntensity ?? 1 };
    });
    if (!list.some(item => item.target)) return null;
    node.material = Array.isArray(original) ? list.map(item => item.material) : list[0].material;
    const white = new THREE.Color('#fff4e5');
    return {
      colour: `#${list.find(item => item.target).colour.getHexString()}`,
      apply(state) {
        for (const item of list) {
          if (!item.target) continue;
          const { material, target, colour, level } = item;
          material[target].copy(state.colour ? new THREE.Color(state.colour) : colour).lerp(white, state.white);
          if (target === 'emissive') material.emissiveIntensity = level * state.intensity;
          else material.color.multiplyScalar(state.intensity);
          item.lastColour = material[target].clone();
          item.lastLevel = material.emissiveIntensity;
        }
      },
      rebase() {
        for (const item of list) {
          if (!item.target) continue;
          if (!item.lastColour?.equals(item.material[item.target])) item.colour.copy(item.material[item.target]);
          if (item.target === 'emissive' && item.lastLevel !== item.material.emissiveIntensity) item.level = item.material.emissiveIntensity;
        }
      },
      dispose() {
        node.material = original;
        list.filter(item => item.target).forEach(item => item.material.dispose());
      },
    };
  }
  return null;
}

const parent = id => WEST_SET.has(id) ? 'West' : null;
const groupName = id => TITLE[id] ?? (ICE_SET.has(id) ? `${id} · Ice bay ${id.at(-1)}` : `West segment ${Number(id.slice(-2))}`);

export function createLedControls({ THREE, scene, container, wallWater, fixtures, storageKey = 'ant021.agy.v03.led-cues' } = {}) {
  let cue = freshState();
  if (storageKey) {
    try { cue = normalizeLedCues(JSON.parse(globalThis.localStorage?.getItem(storageKey) ?? 'null')) ?? cue; } catch { /* In-memory controls still work. */ }
  }
  let selected = 'West';
  let editPhase = 0;
  let showPhase = 0;
  let preview = false;
  let solo = false;
  let water = wallWater;
  let waterBase = readWaterBase(water);
  let waterBaseDirty = false;
  const bindings = new Map();
  const attachedNodes = new WeakSet();
  const applied = new Map();
  const activeWaterGroups = new Set();
  let draw = () => {};
  let redrawStatus = () => {};
  let panel;

  function readWaterBase(instance) {
    const panels = instance?.status?.()?.panels ?? [];
    return Object.fromEntries(panels.filter(panel => panel.fixtureGroup && panel.lighting).map(panel => [panel.fixtureGroup, panel.lighting]));
  }

  function save() {
    if (storageKey) try { globalThis.localStorage?.setItem(storageKey, JSON.stringify(cue)); } catch { /* In-memory controls still work. */ }
  }

  function live(id) {
    const targets = cue.phases[preview ? editPhase : showPhase].targets;
    const raw = targets[id];
    const group = parent(id) ? targets[parent(id)] : BASE;
    const selectedBySolo = id === selected || parent(id) === selected || id === parent(selected);
    const enabled = raw.on && group.on && (!solo || selectedBySolo);
    return {
      id, colour: raw.colour ?? group.colour,
      intensity: enabled ? Math.min(1.5, raw.level * group.level * cue.master) : 0,
      cueScale: enabled ? cue.master : 0,
      white: Math.max(raw.white, group.white), aim: raw.aim,
    };
  }

  function update(dt = 1) {
    const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const fraction = -Math.expm1(-3 * elapsed / cue.fade);
    const changed = new Set();
    for (const id of TARGETS) {
      const target = live(id);
      const old = applied.get(id);
      let intensity = old ? old.intensity + (target.intensity - old.intensity) * fraction : target.intensity;
      if (Math.abs(intensity - target.intensity) < 0.00005) intensity = target.intensity;
      const next = { ...target, intensity };
      if (!old || old.intensity !== intensity || old.colour !== next.colour || old.white !== next.white || old.aim !== next.aim || old.cueScale !== next.cueScale) {
        changed.add(id);
        applied.set(id, next);
        for (const binding of bindings.get(id) ?? []) binding.apply(next);
      }
    }
    if (!water?.setLighting) return;
    const groups = {};
    for (const id of WALL_LED_GROUPS) {
      const state = applied.get(id);
      const segmentList = id === 'West' ? WEST_SEGMENTS.map(key => applied.get(key)) : [];
      const customized = state.intensity !== 1 || state.colour !== null || state.white !== 0 ||
        segmentList.some(item => item.intensity !== 1 || item.colour !== null || item.white !== 0);
      if (!customized && !activeWaterGroups.has(id) && !waterBaseDirty) continue;
      if (customized) activeWaterGroups.add(id); else activeWaterGroups.delete(id);
      const authored = waterBase[id] ?? {};
      const current = { ...state, colour: state.colour ?? authored.colour ?? null,
        intensity: Math.min(1.5, state.intensity * (authored.intensity ?? 1)),
        white: state.white + (1 - state.white) * (authored.white ?? 0), restore: !customized };
      if (segmentList.length) current.segments = Object.fromEntries(segmentList.map(segment => [segment.id, segment]));
      groups[id] = current;
    }
    if (Object.keys(groups).length && (waterBaseDirty || [...changed].some(id => WALL_LED_GROUPS.includes(id) || WEST_SET.has(id)))) {
      const representative = groups.West ?? Object.values(groups)[0];
      water.setLighting({ ...representative, groups });
    }
    waterBaseDirty = false;
  }

  function registerFixture(id, value) {
    if (id === 'E-POCKET') id = POCKET;
    if (!TARGET_SET.has(id) || !value) return 0;
    if (Array.isArray(value)) return value.reduce((count, item) => count + registerFixture(id, item), 0);
    if (typeof value === 'object' && attachedNodes.has(value)) return 0;
    const binding = makeNodeBinding(THREE, value);
    if (!binding) return 0;
    if (typeof value === 'object') attachedNodes.add(value);
    if (!bindings.has(id)) bindings.set(id, []);
    bindings.get(id).push(binding);
    binding.apply(applied.get(id) ?? live(id));
    redrawStatus();
    return 1;
  }

  function discover(root) {
    root?.traverse(node => {
      const id = sourceId(node);
      if (id && (node.isLight || node.isMesh)) registerFixture(id, node);
    });
  }

  function reapply({ wallBase } = {}) {
    if (wallBase) {
      for (const id of WALL_LED_GROUPS) {
        const state = wallBase.groups ? wallBase.groups[id] : wallBase;
        if (state) waterBase[id] = { ...waterBase[id], ...state };
      }
      waterBaseDirty = true;
    }
    for (const group of bindings.values()) for (const binding of group) binding.rebase?.();
    applied.clear();
    update();
  }

  function editTarget(id, patch, phase = editPhase) {
    if (!TARGET_SET.has(id) || !Number.isInteger(phase) || !cue.phases[phase]) return false;
    const target = cue.phases[phase].targets[id];
    const next = validateTarget(id, { ...target, ...patch });
    if (!next) return false;
    cue.phases[phase].targets[id] = next;
    save();
    update(0.016);
    return true;
  }

  function importCues(value, persist=true) {
    const next = normalizeLedCues(value);
    if (!next) return false;
    cue = next;
    if (persist) save();
    update(0.016);
    draw();
    return true;
  }

  function snapshot() {
    return {
      selected, editPhase, showPhase, preview, solo, cue: copy(cue),
      effective: Object.fromEntries(TARGETS.map(id => [id, copy(applied.get(id) ?? live(id))])),
      fixtureBindings: Object.fromEntries(TARGETS.map(id => [id, bindings.get(id)?.length ?? 0])),
      waterBound: !!water?.setLighting,
    };
  }

  if (fixtures instanceof Map) fixtures.forEach((binding, id) => registerFixture(id, binding));
  else for (const [id, binding] of Object.entries(fixtures ?? {})) registerFixture(id, binding);
  discover(scene);
  update();

  if (container) {
    const host = typeof container === 'string' ? document.querySelector(container) : container;
    if (!host) throw Error('The wall LED panel container was not found.');
    ({ panel, draw, redrawStatus } = mountPanel(host, {
      read: snapshot, move: selection => { selected = selection; update(0.016); },
      setEditPhase: value => { editPhase = value; update(0.016); },
      togglePreview: value => { preview = value; update(0.016); },
      toggleSolo: value => { solo = value; update(0.016); },
      edit: editTarget, importCues,
      master: value => { cue.master = value; save(); update(0.016); },
      fade: value => { cue.fade = value; save(); },
      reset: () => { cue.phases[editPhase].targets[selected] = freshState().phases[editPhase].targets[selected]; save(); update(0.016); },
      resetMood: () => { cue.phases[editPhase] = freshState().phases[editPhase]; save(); update(0.016); },
      bindingInfo: id => bindings.get(id)?.[0],
    }));
    draw();
  }

  return {
    update, registerFixture, discover, editTarget, importCues, getState: snapshot, reapply,
    setShowPhase(value) {
      if (Number.isInteger(value) && cue.phases[value] && value !== showPhase) { showPhase = value; update(0.016); redrawStatus(); }
    },
    attachWallWater(value) { water = value; waterBase = readWaterBase(value); waterBaseDirty = false; activeWaterGroups.clear(); applied.clear(); update(); redrawStatus(); },
    dispose() {
      for (const [id, group] of bindings) for (const binding of group) {
        binding.apply({ id, colour: null, intensity: ICE_SET.has(id) ? 0 : BASE.level, white: 0, aim: null });
        binding.dispose?.();
      }
      panel?.remove();
    },
  };
}

function mountPanel(host, api) {
  const panel = document.createElement('section');
  panel.className = 'ant-led-panel';
  panel.setAttribute('aria-label', 'LED lighting controls');
  const styles = document.createElement('style');
  styles.textContent = `.ant-led-panel{display:grid;gap:.55rem;max-width:100%;color:inherit}.ant-led-panel h3{font-size:1rem;margin:0}.ant-led-panel label{display:grid;gap:.2rem;min-width:0}.ant-led-panel input[type=range],.ant-led-panel select{width:100%;min-width:0}.ant-led-panel input[type=color]{width:3.1rem;min-height:2rem}.ant-led-panel label.ant-led-check{display:flex;gap:.38rem;align-items:center}.ant-led-grid{display:grid;gap:.55rem;grid-template-columns:repeat(2,minmax(0,1fr))}.ant-led-local{display:grid;gap:.42rem}.ant-led-buttons{display:flex;flex-wrap:wrap;gap:.35rem}.ant-led-status{margin:0;font-size:.82em}.ant-led-panel output{font-weight:normal}@media(max-width:400px){.ant-led-grid{grid-template-columns:1fr}}`;
  const head = document.createElement('h3');
  head.textContent = 'LED preview';
  const grid = document.createElement('div');
  grid.className = 'ant-led-grid';
  const local = document.createElement('div');
  local.className = 'ant-led-local';
  const status = document.createElement('p');
  status.className = 'ant-led-status';
  status.setAttribute('role', 'status');
  panel.append(styles, head, grid, local, status);
  host.append(panel);

  function redrawStatus() {
    const state = api.read();
    const count = state.fixtureBindings[state.selected] + (state.selected === 'West' ?
      WEST_SEGMENTS.reduce((sum, id) => sum + state.fixtureBindings[id], 0) : 0);
    const waterLinked = (WALL_LED_GROUPS.includes(state.selected) || WEST_SET.has(state.selected)) && state.waterBound;
    status.textContent = `${state.preview ? 'Previewing ' + PHASE_NAMES[state.editPhase] : 'Following ' + PHASE_NAMES[state.showPhase]}. ` +
      (ICE_SET.has(state.selected) ? (count ? 'Linked to this ice bay.' : 'No preview ice bay is bound.') :
        count ? `${count} preview light ${count === 1 ? 'binding' : 'bindings'}.` : waterLinked ? 'Linked to the wall panels.' : 'No matching preview lamp is bound.') +
      ' Studio preview only.';
  }

  function field(label, element, className) {
    const wrapper = document.createElement('label');
    if (className) wrapper.className = className;
    wrapper.append(element.type === 'checkbox' ? element : label, element.type === 'checkbox' ? label : element);
    return wrapper;
  }

  function select(items, value, change) {
    const element = document.createElement('select');
    for (const [label, options] of items) {
      const group = document.createElement('optgroup');
      group.label = label;
      options.forEach(([title, id]) => group.append(new Option(title, id)));
      element.append(group);
    }
    element.value = value;
    element.onchange = () => change(element.value);
    return element;
  }

  function slider(title, name, value, min, max, step, render, change) {
    const input = Object.assign(document.createElement('input'), { type: 'range', value, min, max, step });
    input.dataset.ledField = name;
    input.id = `led-${name}`;
    const out = document.createElement('output');
    out.value = render(Number(input.value));
    input.oninput = () => { const current = Number(input.value); out.value = render(current); change(current); };
    const line = field(title, input);
    line.append(out);
    return line;
  }

  function checkbox(label, id, value, change) {
    const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: value });
    input.id = id;
    input.onchange = () => change(input.checked);
    return field(label, input, 'ant-led-check');
  }

  function button(label, action) {
    const element = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
    element.onclick = action;
    return element;
  }

  function draw() {
    const state = api.read();
    const id = state.selected;
    const current = state.cue.phases[state.editPhase].targets[id];
    const fixture = api.bindingInfo(id);
    const fixtureSelect = select([
      ['Wall groups', [...WALL_LED_GROUPS, POCKET].map(key => [groupName(key), key])],
      ['West fissure segments', WEST_SEGMENTS.map(key => [groupName(key), key])],
      ['Fixed scenic fixtures', SCENIC.map(key => [groupName(key), key])],
      ['Ice bay illumination', ICE.map(key => [groupName(key), key])],
    ], id, value => { api.move(value); draw(); });
    fixtureSelect.dataset.ledTarget = '';
    fixtureSelect.id = 'led-target';
    const mood = select([['Show moods', PHASE_NAMES.map((name, index) => [name, String(index)])]], String(state.editPhase),
      value => { api.setEditPhase(Number(value)); draw(); });
    mood.id = 'led-mood';
    grid.replaceChildren(field('Light group or fixture', fixtureSelect), field('Edit mood', mood),
      checkbox('Preview selected mood', 'led-preview-mood', state.preview, value => { api.togglePreview(value); redrawStatus(); }),
      checkbox('Solo selected', 'led-solo', state.solo, value => { api.toggleSolo(value); redrawStatus(); }));
    const sliderPercent = value => `${Math.round(value * 100)}%`;
    const colorDefault = fixture?.colour ?? INITIAL_COLOURS[parent(id) ?? id] ?? '#ffffff';
    const colour = Object.assign(document.createElement('input'), { type: 'color', value: current.colour ?? colorDefault });
    colour.dataset.ledField = 'colour';
    colour.id = 'led-colour';
    colour.oninput = () => api.edit(id, { colour: colour.value });
    local.replaceChildren(
      checkbox('Enabled', 'led-enabled', current.on, value => api.edit(id, { on: value })),
      field('Colour', colour),
      slider('Level', 'level', current.level, 0, 1.5, 0.01, sliderPercent, value => api.edit(id, { level: value })),
      slider('White mix', 'white', current.white, 0, 1, 0.01, sliderPercent, value => api.edit(id, { white: value })),
      slider('Master level', 'master', state.cue.master, 0, 1.5, 0.01, sliderPercent, api.master),
      slider('Fade duration', 'fade', state.cue.fade, 0.1, 8, 0.05, value => `${value.toFixed(2)} s`, api.fade));
    if (SCENIC_SET.has(id) && fixture?.aim) {
      const aim = [...(current.aim ?? fixture.aim)];
      ['X', 'height', 'Z'].forEach((axis, index) => local.append(slider(`Aim ${axis}`, `aim-${index}`, aim[index],
        index === 1 ? 0 : -12, index === 1 ? 6 : 12, 0.01, value => `${value.toFixed(2)} m`,
        value => { aim[index] = value; api.edit(id, { aim }); })));
    }
    const actions = document.createElement('div');
    actions.className = 'ant-led-buttons';
    actions.append(button('Restore this light', () => { api.reset(); draw(); }),
      button('Restore this mood', () => { api.resetMood(); draw(); }), button('Export cues', () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(api.read().cue, null, 2)], { type: 'application/json' }));
        Object.assign(document.createElement('a'), { href: url, download: 'ANT-021-wall-led-cues.json' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }));
    const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json,.json' });
    file.id = 'led-import';
    file.onchange = async () => {
      const selectedFile = file.files?.[0];
      if (!selectedFile) return;
      try {
        if (!api.importCues(JSON.parse(await selectedFile.text()))) throw Error('Unsupported cue values.');
        status.textContent = 'LED cues imported.';
      } catch { status.textContent = 'Cue file rejected. Existing settings are unchanged.'; }
      file.value = '';
    };
    actions.append(field('Import cues', file));
    local.append(actions);
    redrawStatus();
  }

  return { panel, draw, redrawStatus };
}
