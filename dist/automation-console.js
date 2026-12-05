const FPS = 30;
const VERSION = 1;
const MAX_FRAME = 24 * 60 * 60 * FPS - 1;
const MAX_CUES = 1200;
const MAX_RUN_BYTES = 2_000_000;
const MAX_LIBRARY_BYTES = 4_000_000;
const MAX_SNAPSHOT_BYTES = 16_000;
const STORAGE_KEY = 'ant021.automation-runs.v1';
const TRACKS = {lights:'Room lights',leds:'LED effects',sound:'Sound',wall:'Perspex water'};
const trackKeys = Object.keys(TRACKS);
const serializations = new WeakMap();
const trackSerializations = new WeakMap();
const patchCache = new WeakMap();
const own = (object,key) => Object.hasOwn(object,key);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validKey = key => typeof key === 'string' && key.length <= 80 && !['__proto__','constructor','prototype'].includes(key);
const nameOf = value => typeof value === 'string' ? value.trim().slice(0, 80) : '';
const frameOf = (value, max = MAX_FRAME) => Math.max(0, Math.min(max, Math.floor(value + 1e-6)));
const timecode = frame => [
  Math.floor(frame / (FPS * 3600)), Math.floor(frame / (FPS * 60)) % 60,
  Math.floor(frame / FPS) % 60, frame % FPS,
].map(value => String(value).padStart(2, '0')).join(':');

function normalizeValue(value, depth = 0) {
  if (value === null || typeof value === 'boolean' || Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.length <= 200) return value;
  if (!value || typeof value !== 'object' || depth >= 8) throw Error('Invalid setting in run.');
  if (Array.isArray(value) && value.length <= 256) return value.map(item => normalizeValue(item, depth + 1));
  const keys = Object.keys(value).sort();
  if (keys.length > 256 || Array.isArray(value) || keys.some(key => !validKey(key))) {
    throw Error('Invalid setting in run.');
  }
  return Object.fromEntries(keys.map(key => [key, normalizeValue(value[key], depth + 1)]));
}

function snapshotOf(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    !Object.keys(value).length || Object.keys(value).some(key => !Object.hasOwn(TRACKS, key))) {
    throw Error('Invalid lighting and sound snapshot.');
  }
  const snapshot = normalizeValue(value);
  const serialized = JSON.stringify(snapshot);
  if (serialized.length > MAX_SNAPSHOT_BYTES) throw Error('Lighting and sound snapshot is too large.');
  serializations.set(snapshot, serialized);
  trackSerializations.set(snapshot, Object.fromEntries(Object.entries(snapshot).map(([key, track]) => [key, JSON.stringify(track)])));
  return snapshot;
}

function changedTracks(before, after) {
  const a = trackSerializations.get(before);
  const b = trackSerializations.get(after);
  return trackKeys.filter(key => a[key] !== b[key]);
}

function diff(before, after, path, changes) {
  if (Object.is(before, after)) return;
  if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    after.forEach((value,index) => diff(before[index],value,[...path,index],changes));
  } else if (record(before) && record(after)) {
    for (const key of Object.keys(before)) if (!own(after,key)) changes.push([[...path,key]]);
    for (const key of Object.keys(after)) diff(before[key],after[key],[...path,key],changes);
  } else {
    changes.push([path,after]);
  }
}

function cuePayload(before, state) {
  let entries = patchCache.get(before);
  if (!entries) {
    entries = new WeakMap();
    patchCache.set(before,entries);
  }
  const cached = entries.get(state);
  if (cached) return cached;
  const changes = [];
  for (const track of changedTracks(before,state)) diff(before[track],state[track],[track],changes);
  const patchBytes = JSON.stringify(changes).length;
  const fullBytes = serializations.get(state).length;
  const payload = patchBytes < fullBytes ? {data:{changes},bytes:patchBytes + 40} : {data:{state},bytes:fullBytes + 40};
  entries.set(state,payload);
  return payload;
}

function resolveChanges(previous, changes) {
  if (!Array.isArray(changes) || changes.length > 1200) throw Error('Invalid cue changes.');
  const next = JSON.parse(serializations.get(previous));
  const validPathKey = (object,key) => Array.isArray(object) ?
    Number.isInteger(key) && key >= 0 && key < object.length : record(object) && validKey(key);
  for (const item of changes) {
    if (!Array.isArray(item) || ![1,2].includes(item.length)) throw Error('Invalid cue change.');
    const [path,value] = item;
    if (!Array.isArray(path) || path.length < 1 || path.length > 8 || !own(TRACKS,path[0])) throw Error('Invalid cue setting.');
    let target = next;
    for (const key of path.slice(0,-1)) {
      if (!validPathKey(target,key) || !own(target,key)) throw Error('Invalid cue setting.');
      target = target[key];
    }
    const key = path.at(-1);
    if (!validPathKey(target,key)) throw Error('Invalid cue setting.');
    if (item.length === 2) target[key] = value;
    else if (record(target) && own(target,key)) delete target[key];
    else throw Error('Invalid cue removal.');
  }
  return snapshotOf(next);
}

function encodeRun(run) {
  let previous = run.baseline;
  const cues = run.cues.map(({frame,state}) => {
    const {data} = cuePayload(previous,state);
    previous = state;
    return {frame,...data};
  });
  return {...run,cues};
}

function cueBytes(before, cue) {
  return cue ? cuePayload(before,cue.state).bytes : 0;
}

function validRunHeader(raw,lastFrame) {
  return raw?.version === VERSION && raw.fps === FPS && Boolean(nameOf(raw.name)) &&
    Number.isInteger(raw.startFrame) && Number.isInteger(raw.endFrame) && raw.startFrame >= 0 &&
    raw.startFrame <= raw.endFrame && raw.endFrame <= lastFrame && Array.isArray(raw.cues) &&
    raw.cues.length <= MAX_CUES;
}

function normalizedRun(raw, lastFrame = MAX_FRAME) {
  if (!validRunHeader(raw,lastFrame)) throw Error('Invalid 30 fps automation run.');
  let previous = raw.startFrame - 1;
  const baseline = snapshotOf(raw.baseline);
  const baselineKeys = Object.keys(baseline).join();
  let previousSnapshot = baseline;
  const cues = raw.cues.map(cue => {
    if (!Number.isInteger(cue?.frame) || cue.frame <= previous || cue.frame > raw.endFrame) {
      throw Error('Run cues must use distinct, increasing frames within its start and end.');
    }
    previous = cue.frame;
    const state = own(cue,'changes') ? resolveChanges(previousSnapshot,cue.changes) : snapshotOf(cue.state);
    if (Object.keys(state).join() !== baselineKeys) throw Error('Run cues must use the same tracks.');
    previousSnapshot = state;
    return {frame:cue.frame,state};
  });
  return {version:VERSION,fps:FPS,name:nameOf(raw.name),startFrame:raw.startFrame,endFrame:raw.endFrame,baseline,cues};
}

export {normalizedRun as normalizeAutomationRun};

function upperCue(cues, frame) {
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (cues[mid].frame <= frame) low = mid + 1;
    else high = mid;
  }
  return low;
}

function readLibrary(lastFrame) {
  try {
    const value = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!value || value.length > MAX_LIBRARY_BYTES) return new Map();
    const runs = JSON.parse(value);
    if (!Array.isArray(runs)) return new Map();
    const library = new Map();
    for (const run of runs) if (validRunHeader(run,lastFrame)) library.set(nameOf(run.name),run);
    return library;
  } catch { return new Map(); }
}

function displayChange(before, after) {
  return changedTracks(before,after).map(key => TRACKS[key]).join(' · ') || 'Current settings';
}

function getClock(clock) {
  const value = clock();
  const lastFrame = Number.isFinite(value?.lastFrame) ? frameOf(value.lastFrame) : MAX_FRAME;
  const frame = Number.isFinite(value?.frame) ? frameOf(value.frame, lastFrame) : 0;
  return {frame,lastFrame,running:Boolean(value?.running)};
}

export function createAutomationConsole({container, readState, applyState, clock, startClock}) {
  if (!container) return {update() {}, recordChange() {}, status() {return null;}};
  const doc = container.ownerDocument;
  const element = (tag, props) => Object.assign(doc.createElement(tag), props);
  const button = (textContent, onclick) => element('button', {className:'btn',type:'button',textContent,onclick});
  const panel = element('div', {className:'automation-console'});
  const transport = element('div', {className:'panel-head'});
  const liveFrame = element('span', {className:'chip mono'});
  transport.append(element('h2', {textContent:'Show automation'}), liveFrame);
  const message = element('p', {className:'automation-message',role:'status'});
  const nameInput = element('input', {type:'text',maxLength:80,placeholder:'Run name',autocomplete:'off'});
  const runLabel = element('label', {className:'automation-field'});
  runLabel.append(element('span', {className:'field-label',textContent:'Run name'}), nameInput);
  const rec = button('Record', toggleRecording);
  const replay = button('Replay', startPlayback);
  const stop = button('Stop replay', () => finishPlayback('Replay stopped.'));
  const save = button('Save run', saveRun);
  const actions = element('div', {className:'automation-actions'});
  actions.append(button('New run', newRun),rec,replay,stop,save);
  const nameRow = element('div', {className:'automation-grid'});
  nameRow.append(runLabel);

  const editor = element('details', {className:'automation-editor'});
  const cueLabel = element('label', {className:'automation-field'});
  const cueFrame = element('input', {type:'number',min:0,step:1});
  cueLabel.append(element('span', {className:'field-label',textContent:'Cue frame'}), cueFrame);
  const cueTime = element('output', {className:'mono automation-cue-time'});
  const takeFrame = button('Use show frame', () => setEditorFrame(getClock(clock).frame));
  const addCue = button('Add current settings', addCurrentCue);
  const moveCue = button('Move selected cue', moveSelectedCue);
  const removeCue = button('Remove selected cue', removeSelectedCue);
  const setEnd = button('Set run end', setRunEnd);
  const cueActions = element('div', {className:'automation-actions'});
  cueActions.append(takeFrame,addCue,moveCue,removeCue,setEnd);
  const frameRow = element('div', {className:'automation-grid'});
  frameRow.append(cueLabel,cueTime);
  const cueList = element('select', {size:5,className:'mono automation-cues'});
  cueList.setAttribute('aria-label','Run cues');
  const cueSummary = element('summary', {textContent:'Cue programming'});
  editor.append(cueSummary,frameRow,cueActions,cueList);

  const runPicker = element('select');
  const libraryLabel = element('label', {className:'automation-field'});
  libraryLabel.append(element('span', {className:'field-label',textContent:'Saved runs'}),runPicker);
  nameRow.append(libraryLabel);
  const load = button('Load', loadRun);
  const exportButton = button('Export run', exportRun);
  const importFile = element('input', {hidden:true,type:'file',accept:'.json,application/json'});
  const importButton = button('Import run', () => importFile.click());
  const files = element('div', {className:'automation-actions'});
  files.append(load,exportButton,importButton,importFile);
  panel.append(transport,nameRow,actions,editor,files,message);
  container.append(panel);

  const library = readLibrary(getClock(clock).lastFrame);
  let run = null;
  let savedName = null;
  let selectedCue = null;
  let recording = false;
  let playback = null;
  let applying = false;
  let totalCueSize = 0;

  function announce(text) {
    if (message.textContent !== text) message.textContent = text;
  }

  function drawLibrary(selected = '') {
    const empty = element('option', {value:'',textContent:library.size ? 'Select a run' : 'No saved runs'});
    runPicker.replaceChildren(empty,...[...library.keys()].map(name => element('option',{value:name,textContent:name})));
    runPicker.value = library.has(selected) ? selected : '';
    load.disabled = !runPicker.value || recording || Boolean(playback);
  }

  function refreshControls() {
    rec.textContent = recording ? 'End recording' : 'Record';
    rec.setAttribute('aria-pressed', String(recording));
    rec.disabled = Boolean(playback);
    actions.firstElementChild.disabled = recording || Boolean(playback);
    replay.disabled = !run?.cues.length || recording || Boolean(playback);
    stop.disabled = !playback;
    save.disabled = !run || recording || Boolean(playback);
    exportButton.disabled = save.disabled;
    importButton.disabled = recording || Boolean(playback);
    runPicker.disabled = recording || Boolean(playback);
    load.disabled = !runPicker.value || runPicker.disabled;
    takeFrame.disabled = !run || recording || Boolean(playback);
    const editDisabled = !run || recording || Boolean(playback);
    cueFrame.disabled = editDisabled;
    addCue.disabled = editDisabled;
    moveCue.disabled = editDisabled || selectedCue === null;
    removeCue.disabled = moveCue.disabled;
    setEnd.disabled = editDisabled;
  }

  function drawCues() {
    const scroll = cueList.scrollTop;
    let previous = run?.baseline;
    const options = (run?.cues ?? []).map(cue => {
      const description = displayChange(previous,cue.state);
      previous = cue.state;
      return element('option',{value:String(cue.frame),textContent:`${timecode(cue.frame)}  ${description}`});
    });
    cueList.replaceChildren(...options);
    cueList.value = selectedCue === null ? '' : String(selectedCue);
    cueList.scrollTop = scroll;
    cueList.hidden = options.length === 0;
    cueSummary.textContent = run ?
      `${run.cues.length} ${run.cues.length === 1 ? 'cue' : 'cues'}  ·  ${timecode(run.startFrame)}–${timecode(run.endFrame)}` : 'Cue programming';
    refreshControls();
  }

  function setEditorFrame(frame) {
    const {lastFrame} = getClock(clock);
    cueFrame.max = lastFrame;
    cueFrame.value = frameOf(frame,lastFrame);
    updateEditorTime();
  }

  function updateEditorTime() {
    const frame = Number(cueFrame.value);
    cueTime.value = cueFrame.value && Number.isFinite(frame) ? timecode(frameOf(frame,getClock(clock).lastFrame)) : '';
  }

  function editorFrame() {
    const frame = Number(cueFrame.value);
    const {lastFrame} = getClock(clock);
    if (!cueFrame.value || !Number.isInteger(frame) || frame < run.startFrame || frame > lastFrame) {
      throw Error(`Enter a whole frame from ${run.startFrame} to ${lastFrame}.`);
    }
    return frame;
  }

  function installRun(next, stored = null) {
    run = next;
    savedName = stored;
    nameInput.value = next.name;
    totalCueSize = estimateCues();
    selectedCue = null;
    setEditorFrame(next.startFrame);
    drawLibrary(stored);
    drawCues();
  }

  function newRun() {
    const {frame,running,lastFrame} = getClock(clock);
    const startFrame = frame === lastFrame && !running ? 0 : frame;
    try {
      const name = run ? '' : nameOf(nameInput.value);
      installRun({version:VERSION,fps:FPS,name,startFrame,endFrame:startFrame,baseline:snapshotOf(readState()),cues:[]});
      announce(`Run starts at ${timecode(startFrame)}. Record live or add cues by frame.`);
    } catch (error) { announce(error.message); }
  }

  function toggleRecording() {
    if (recording) {
      endRecording(getClock(clock).frame);
      return;
    }
    if (!run) newRun();
    if (!run) return;
    const {running,frame,lastFrame} = getClock(clock);
    recording = true;
    if (!running || frame < run.startFrame) {
      const start = !running && frame === lastFrame ? run.startFrame : Math.max(run.startFrame,frame);
      try { startClock(start); }
      catch (error) {
        recording = false;
        refreshControls();
        announce(error.message);
        return;
      }
    }
    drawCues();
    announce('Recording live lighting and sound adjustments.');
  }

  function endRecording(frame) {
    recording = false;
    run.endFrame = Math.max(run.endFrame,frame);
    drawCues();
    announce(`Recording ended at ${timecode(frame)}.`);
  }

  function putCue(frame,state,{capture = false} = {}) {
    if (Object.keys(state).join() !== Object.keys(run.baseline).join()) throw Error('Use the same lighting and sound tracks for every cue.');
    const index = upperCue(run.cues,frame);
    const existing = run.cues[index - 1];
    const collision = existing?.frame === frame;
    const previous = run.cues[index - 1 - Number(collision)]?.state ?? run.baseline;
    const next = run.cues[index];
    const sizeWithoutCue = totalCueSize - (collision ? cueBytes(previous,existing) + cueBytes(existing.state,next) : cueBytes(previous,next));
    const before = serializations.get(previous);
    const after = serializations.get(state);
    if (capture && before === after) {
      if (collision) {
        totalCueSize = sizeWithoutCue + cueBytes(previous,next);
        run.cues.splice(index - 1,1);
        if (selectedCue === frame) selectedCue = null;
      }
      return collision;
    }
    if (collision && serializations.get(existing.state) === after) return false;
    const cue = {frame,state};
    const nextSize = sizeWithoutCue + cueBytes(previous,cue) + cueBytes(state,next);
    if ((!collision && run.cues.length >= MAX_CUES) ||
      nextSize + serializations.get(run.baseline).length + 512 > MAX_RUN_BYTES) throw Error('Run has reached its cue limit.');
    totalCueSize = nextSize;
    run.cues.splice(index - Number(collision),Number(collision),cue);
    run.endFrame = Math.max(run.endFrame,frame);
    return true;
  }

  function estimateCues() {
    let bytes = 0;
    let previous = run.baseline;
    for (const cue of run.cues) {
      bytes += cueBytes(previous,cue);
      previous = cue.state;
    }
    return bytes;
  }

  function recordChange() {
    if (applying) return;
    if (playback) {
      try {
        if (playback.state) applyPlaybackState(playback.state,true);
        else playback.restore = snapshotOf(readState());
      } catch (error) { finishPlayback(error.message); }
      return;
    }
    if (!recording) return;
    const frame = getClock(clock).frame;
    if (frame < run.startFrame) return;
    try {
      putCue(frame,snapshotOf(readState()),{capture:true});
    } catch (error) {
      endRecording(frame);
      announce(error.message);
    }
  }

  function addCurrentCue() {
    try {
      const frame = editorFrame();
      putCue(frame,snapshotOf(readState()));
      selectedCue = frame;
      drawCues();
      announce(`Settings saved at ${timecode(frame)}.`);
    } catch (error) { announce(error.message); }
  }

  function moveSelectedCue() {
    try {
      const frame = editorFrame();
      const original = run.cues.find(cue => cue.frame === selectedCue);
      if (!original || original.frame === frame) return;
      if (run.cues.some(cue => cue.frame === frame)) throw Error('That frame already has a cue.');
      original.frame = frame;
      run.cues.sort((a,b) => a.frame - b.frame);
      const nextSize = estimateCues();
      if (nextSize + serializations.get(run.baseline).length + 512 > MAX_RUN_BYTES) {
        original.frame = selectedCue;
        run.cues.sort((a,b) => a.frame - b.frame);
        throw Error('Moving that cue would exceed the run limit.');
      }
      totalCueSize = nextSize;
      run.endFrame = Math.max(run.endFrame,frame);
      selectedCue = frame;
      drawCues();
      announce(`Cue moved to ${timecode(frame)}.`);
    } catch (error) { announce(error.message); }
  }

  function removeSelectedCue() {
    const index = run.cues.findIndex(cue => cue.frame === selectedCue);
    if (index < 0) return;
    const [removed] = run.cues.splice(index,1);
    totalCueSize = estimateCues();
    selectedCue = null;
    drawCues();
    announce(`Cue removed from ${timecode(removed.frame)}.`);
  }

  function setRunEnd() {
    try {
      const frame = editorFrame();
      if (frame < (run.cues.at(-1)?.frame ?? run.startFrame)) throw Error('Set the end at or after the final cue.');
      run.endFrame = frame;
      drawCues();
      announce(`Run ends at ${timecode(frame)}.`);
    } catch (error) { announce(error.message); }
  }

  function storeRun(next, replaces = null) {
    if (replaces && replaces !== next.name) library.delete(replaces);
    library.set(next.name,encodeRun(next));
    try {
      const json = JSON.stringify([...library.values()]);
      if (json.length > MAX_LIBRARY_BYTES || !globalThis.localStorage) return false;
      globalThis.localStorage.setItem(STORAGE_KEY,json);
      return true;
    } catch { return false; }
  }

  function availableName(name) {
    if (!library.has(name)) return name;
    let suffix = 2;
    while (library.has(`${name.slice(0,74)} (${suffix})`)) suffix++;
    return `${name.slice(0,74)} (${suffix})`;
  }

  function namedRun() {
    const name = nameOf(nameInput.value);
    if (!name) {
      nameInput.focus();
      throw Error('Enter a run name.');
    }
    return normalizedRun({...run,name},getClock(clock).lastFrame);
  }

  function saveRun() {
    try {
      const next = namedRun();
      if (next.name !== savedName) next.name = availableName(next.name);
      const written = storeRun(next,savedName);
      installRun(next,next.name);
      announce(written ? `Saved “${next.name}” in this browser.` : `“${next.name}” is available for this session. Export a JSON copy to keep it.`);
    } catch (error) { announce(error.message); }
  }

  function loadRun() {
    const saved = library.get(runPicker.value);
    if (!saved) return;
    try {
      const next = normalizedRun(saved,getClock(clock).lastFrame);
      installRun(next,next.name);
      announce(`Loaded “${next.name}”.`);
    } catch (error) { announce(error.message); }
  }

  function exportRun() {
    try {
      const next = namedRun();
      const blob = new Blob([JSON.stringify(encodeRun(next))],{type:'application/json'});
      if (blob.size > MAX_RUN_BYTES) throw Error('Automation JSON is too large.');
      const url = URL.createObjectURL(blob);
      const fileName = next.name.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase() || 'act1';
      element('a',{href:url,download:`${fileName}-automation.json`}).click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
      announce(`Exported “${next.name}”.`);
    } catch (error) { announce(error.message); }
  }

  async function importRun() {
    const [file] = importFile.files;
    importFile.value = '';
    if (!file || recording || playback) return;
    try {
      if (file.size > MAX_RUN_BYTES) throw Error('Automation JSON is too large.');
      const parsed = JSON.parse(await file.text());
      const next = normalizedRun(parsed,getClock(clock).lastFrame);
      if (recording || playback) throw Error('Stop recording or replay before importing.');
      next.name = availableName(next.name);
      const written = storeRun(next);
      installRun(next,next.name);
      announce(written ? `Imported and saved “${next.name}”.` : `Imported “${next.name}” for this session. Browser storage is unavailable.`);
    } catch (error) { announce(error instanceof SyntaxError ? 'Choose a valid automation JSON file.' : error.message); }
  }

  function apply(snapshot) {
    applying = true;
    try { applyState(JSON.parse(serializations.get(snapshot))); }
    finally { applying = false; }
  }

  function startPlayback() {
    const {frame,running} = getClock(clock);
    try {
      playback = {restore:snapshotOf(readState()),state:null,atShowEnd:false};
      if (!running || frame > run.endFrame) startClock(run.startFrame);
      refreshControls();
      announce(`Replay armed for ${timecode(run.startFrame)}.`);
      update();
    } catch (error) { finishPlayback(error.message); }
  }

  function finishPlayback(text) {
    if (!playback) return;
    const {restore,state} = playback;
    playback = null;
    try {
      if (state) apply(restore);
      announce(text);
    } catch (error) { announce(error.message); }
    refreshControls();
  }

  function applyPlaybackState(snapshot,force = false) {
    if (!force && snapshot === playback.state) return;
    playback.state = snapshot;
    try {
      apply(snapshot ?? playback.restore);
    } catch (error) { finishPlayback(error.message); }
  }

  function update() {
    const {frame,lastFrame,running} = getClock(clock);
    const label = `${timecode(frame)}  ·  30 fps`;
    if (liveFrame.textContent !== label) liveFrame.textContent = label;
    if (recording && !running && frame === lastFrame) endRecording(frame);
    if (!playback) return;
    const atShowEnd = frame === lastFrame && !running;
    if (frame > run.endFrame || (atShowEnd && playback.atShowEnd)) {
      finishPlayback(`Replay completed at ${timecode(run.endFrame)}.`);
      return;
    }
    playback.atShowEnd = atShowEnd;
    if (frame < run.startFrame) {
      applyPlaybackState(null);
      announce(`Replay armed for ${timecode(run.startFrame)}.`);
      return;
    }
    const active = run.cues[upperCue(run.cues,frame) - 1]?.state ?? run.baseline;
    if (playback.state !== active) {
      applyPlaybackState(active);
      if (playback) announce(`Replaying ${run.name || 'current run'}.`);
    }
  }

  cueFrame.addEventListener('input',updateEditorTime);
  cueList.addEventListener('change',() => {
    selectedCue = cueList.value ? Number(cueList.value) : null;
    if (selectedCue !== null) setEditorFrame(selectedCue);
    refreshControls();
  });
  runPicker.addEventListener('change',refreshControls);
  importFile.addEventListener('change',importRun);
  drawLibrary();
  setEditorFrame(getClock(clock).frame);
  drawCues();
  update();

  return {update,recordChange,status() {
    const {frame,running} = getClock(clock);
    return {
      fps:FPS,frame,running,recording,replaying:Boolean(playback),savedRuns:[...library.keys()],
      run:run && {...run,name:nameOf(nameInput.value),baseline:JSON.parse(serializations.get(run.baseline)),
        cues:run.cues.map(cue => ({frame:cue.frame,state:JSON.parse(serializations.get(cue.state))}))},
    };
  }};
}
