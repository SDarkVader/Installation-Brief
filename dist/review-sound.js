const beds = [
  {clip: 'coastal-wind', position: [1.25, 1.7, -4.4], level: .21}, // WAV-019
  {clip: 'open-bay', position: [6.35, 1.45, -7.0], level: .27}, // WAV-073
  {clip: 'sheltered-camp', position: [2.9, 1.18, -6.7], level: .44}, // WAV-013
];
const mixes = {
  Orientation: [.45, .16, 1.0],
  Exploration: [.63, .87, .28],
  Interconnection: [.98, 1.0, .10],
  Reflection: [.30, .13, .36],
};
const bayEffects = {
  A: 'ice-fracture', B: 'brash-ice', C: 'boots-on-snow', D: 'field-pencil',
  E: 'timber-rigging', F: 'landing-rope', G: 'penguin-colony', H: 'coastal-wind',
};
export const REVIEW_SOUND_CLIPS = Object.freeze([...new Set([...beds.map(bed => bed.clip), ...Object.values(bayEffects)])]);
const eventTrim = {'ice-fracture': .52, 'brash-ice': 1.5, 'landing-rope': 3.7, 'penguin-colony': 1.65};
const calving = [[3938, 'ice-fracture'], [4060, 'brash-ice'], [4182, 'ice-fracture']];
const bayX = bay => 3.10 + ('ABCDEFGH'.indexOf(bay) + .5) * .32;
const wetPositions = [[4.46, .53, -6.83], [4.53, .49, -6.75], [4.58, .44, -6.71]];
const detailOrigin = [4.53, .64, -6.84];
const sourceNames = ['Coastal wind', 'Open bay', 'Sheltered camp', 'Local events'];
const detailIndex = sourceNames.length - 1;
const slider = (name, label, min, max, step, value, unit = '%') => `
  <div class="field-group"><div class="row-between"><label class="field-label" for="review-sound-${name}">${label}</label><output class="mono small-val" for="review-sound-${name}">${value}${unit}</output></div>
    <input id="review-sound-${name}" data-unit="${unit}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
  </div>`;

export function createReviewSound(container) {
  if (!container) return {update() {}, audition() {}, setMood() {}};
  container.innerHTML = `
    <div class="panel-head"><h2>Tune Sound</h2><span data-sound-state class="chip mono" role="status">Muted</span></div>
    <div class="row-between"><span class="field-label">Headphone sound</span><button class="btn btn-toggle" data-sound-toggle aria-pressed="false" type="button">Enable sound</button></div>
    <div class="field-group"><label class="field-label" for="review-sound-mode">Ambience</label>
      <select id="review-sound-mode">
        <option value="">Follow scene</option><option>Orientation</option><option>Exploration</option><option>Interconnection</option><option>Reflection</option>
      </select>
    </div>
    ${slider('master', 'Master level', 0, 100, 1, 100)}
    ${slider('air', 'Ambient level', 0, 100, 1, 70)}
    ${slider('events', 'Local events', 0, 100, 1, 70)}
    <div class="field-group"><label class="field-label" for="review-sound-source">Positional source</label>
      <select id="review-sound-source">${sourceNames.map((name, index) => `<option value="${index}">${name}</option>`).join('')}</select>
    </div>
    ${slider('trim', 'Source level', 0, 150, 1, 100)}
    ${slider('x', 'Across room', .2, 7.8, .01, 1.25, ' m')}
    ${slider('depth', 'Depth into room', .2, 7.8, .01, 4.4, ' m')}
    ${slider('height', 'Height', .1, 3.1, .01, 1.7, ' m')}
    <div class="row-between"><button class="btn btn-toggle" data-sound-solo aria-pressed="false" type="button">Solo source</button>
      <button class="btn" data-sound-test type="button" hidden>Test local event</button></div>`;
  const toggle = container.querySelector('[data-sound-toggle]');
  const status = container.querySelector('[data-sound-state]');
  const mode = container.querySelector('#review-sound-mode');
  const airLevel = container.querySelector('#review-sound-air');
  const eventLevel = container.querySelector('#review-sound-events');
  const masterLevel = container.querySelector('#review-sound-master');
  const selectSource = container.querySelector('#review-sound-source');
  const soloButton = container.querySelector('[data-sound-solo]');
  const testButton = container.querySelector('[data-sound-test]');
  const sourceInputs = Object.fromEntries(['trim','x','depth','height'].map(name => [name,container.querySelector('#review-sound-'+name)]));
  const sourceSettings = [...beds.map(bed => bed.position), detailOrigin].map(position => ({position:[...position],trim:1}));
  const files = new Map();
  const ambient = new Set();
  const events = new Set();
  const mappedVoices = new Set();
  let context, output, air, detail, master;
  let enabled = false, take = 0, sceneMood = 'Orientation', previousFrame;
  let sceneMix = null;
  let soloSource = null;
  let listenerPosition, listenerDirection, listenerAt = -1;
  const target = (param, value, fade = .12) => param.setTargetAtTime(value, context.currentTime, fade);

  function fetchClip(clip) {
    if (!files.has(clip)) {
      files.set(clip, fetch(new URL(`./media-review/sound/${clip}.mp3`, import.meta.url)).then(response => {
        if (!response.ok) throw Error(`Sound clip unavailable (${response.status})`);
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes)).catch(error => {
        files.delete(clip);
        throw error;
      }));
    }
    return files.get(clip);
  }

  function play(buffer, position, level, bus, voices, offset = null) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = .95;
    panner.rolloffFactor = .85;
    [panner.positionX, panner.positionY, panner.positionZ].forEach((axis, index) => { axis.value = position[index]; });
    gain.gain.value = level;
    source.buffer = buffer;
    source.loop = offset !== null;
    const voice = {source, gain, panner};
    voices.add(voice);
    source.connect(gain).connect(panner).connect(bus);
    source.onended = () => { voices.delete(voice); source.disconnect(); gain.disconnect(); panner.disconnect(); };
    source.start(0, (offset ?? 0) % buffer.duration);
    return voice;
  }

  function applyMix() {
    if (!context) return;
    target(air.gain, Number(airLevel.value) / 100);
    target(master.gain, Number(masterLevel.value) / 100);
    target(detail.gain, soloSource === null || soloSource === detailIndex ? Number(eventLevel.value) / 100 * sourceSettings[detailIndex].trim : 0);
    const mix = mode.value ? mixes[mode.value] : sceneMix ?? mixes[sceneMood];
    for (const voice of ambient) {
      const i = voice.index;
      const share = soloSource === null ? mix[i] : Number(i === soloSource);
      target(voice.gain.gain, beds[i].level * sourceSettings[i].trim * share, .40);
    }
  }

  const showValue = input => { container.querySelector(`output[for="${input.id}"]`).value = input.value + input.dataset.unit; };
  const selectedIndex = () => Number(selectSource.value);
  const constrain = (value, low, high) => Math.max(low, Math.min(high, value));
  function localPosition(base) {
    const pos = sourceSettings[detailIndex].position;
    return [constrain(base[0]+pos[0]-detailOrigin[0],.2,7.8),
      constrain(base[1]+pos[1]-detailOrigin[1],.1,3.1),constrain(base[2]+pos[2]-detailOrigin[2],-7.8,-.2)];
  }

  function moveSource(index) {
    const group = index === detailIndex ? events : ambient;
    for (const voice of group) {
      if (voice.fixedPosition) continue;
      if (index !== detailIndex && voice.index !== index) continue;
      const pos = index === detailIndex ? localPosition(voice.basePosition) : sourceSettings[index].position;
      const {positionX, positionY, positionZ} = voice.panner;
      [positionX, positionY, positionZ].forEach((axis, i) => target(axis, pos[i], .09));
    }
  }

  function showSource() {
    const index = selectedIndex();
    const {position:[x,height,z],trim} = sourceSettings[index];
    const settings={trim:Math.round(trim*100),x,depth:-z,height};
    for (const [name,input] of Object.entries(sourceInputs)) {
      input.value = settings[name];
      showValue(input);
    }
    const solo = soloSource === index;
    soloButton.classList.toggle('on', solo);
    soloButton.setAttribute('aria-pressed', String(solo));
    soloButton.textContent = solo ? 'Release solo' : 'Solo source';
    testButton.hidden = index !== detailIndex;
    testButton.disabled = !enabled;
  }

  function stopAll() {
    for (const voice of [...ambient, ...events]) {
      target(voice.gain.gain, 0, .032);
      voice.source.stop(context.currentTime + .12);
    }
    ambient.clear();
    events.clear();
    mappedVoices.clear();
  }

  function syncButton(message) {
    toggle.textContent = enabled ? 'Mute sound' : 'Enable sound';
    toggle.classList.toggle('on', enabled);
    toggle.setAttribute('aria-pressed', String(enabled));
    status.textContent = message;
    testButton.disabled = !enabled;
  }

  toggle.addEventListener('click', async () => {
    const request = ++take;
    enabled = !enabled;
    if (!enabled) { stopAll(); syncButton('Muted'); return; }
    syncButton('Loading sound…');
    try {
      if (!context) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) throw Error('Web Audio unavailable');
        context = new Audio();
        air = context.createGain();
        detail = context.createGain();
        master = context.createGain();
        output = context.createDynamicsCompressor();
        output.threshold.value = -12;
        output.ratio.value = 12;
        air.connect(output);
        detail.connect(output);
        output.connect(master).connect(context.destination);
      }
      await context.resume();
      const buffers = await Promise.all(beds.map(bed => fetchClip(bed.clip)));
      if (take !== request) return;
      const mix = mode.value ? mixes[mode.value] : sceneMix ?? mixes[sceneMood];
      beds.forEach(({level}, index) => {
        const share = soloSource === null ? mix[index] : Number(index === soloSource);
        const spec = sourceSettings[index];
        const voice = play(buffers[index], spec.position, level * share * spec.trim, air, ambient, index * 3.43);
        voice.index = index;
      });
      applyMix();
      syncButton('Headphones on');
      void Promise.allSettled([...new Set(Object.values(bayEffects))].map(fetchClip));
    } catch {
      if (take !== request) return;
      enabled = false;
      if (context) stopAll();
      syncButton('Sound unavailable');
    }
  });

  for (const input of [masterLevel, airLevel, eventLevel]) input.addEventListener('input', () => {
    showValue(input);
    applyMix();
  });
  mode.addEventListener('change', applyMix);
  selectSource.addEventListener('change', showSource);
  soloButton.addEventListener('click', () => {
    const index = selectedIndex();
    soloSource = soloSource === index ? null : index;
    showSource();
    applyMix();
  });
  for (const input of Object.values(sourceInputs)) input.addEventListener('input', () => {
    showValue(input);
    const index = selectedIndex();
    const {x, depth, height, trim} = sourceInputs;
    sourceSettings[index] = {position:[Number(x.value), Number(height.value), -Number(depth.value)],trim:Number(trim.value)/100};
    moveSource(index);
    applyMix();
  });
  testButton.addEventListener('click', () => spot('landing-rope', detailOrigin));
  showSource();

  function spot(clip, position, level = .56) {
    if (!enabled || !context || !clip) return;
    const request = take;
    void fetchClip(clip).then(buffer => {
      if (request === take) {
        const voice=play(buffer, localPosition(position), level * (eventTrim[clip] ?? 1), detail, events);
        voice.basePosition=position;
      }
    }).catch(() => { if (request === take) status.textContent = 'Local clip unavailable'; });
  }

  async function playCell(clip, position, { preview = false } = {}) {
    if (!enabled || !context) return 'muted';
    if (!REVIEW_SOUND_CLIPS.includes(clip) || !Array.isArray(position) || position.length !== 3 ||
        !Array.from(position).every(Number.isFinite)) return 'unavailable';
    const voices = [...mappedVoices].filter(voice => voice.preview === preview).length;
    if (voices >= (preview ? 1 : 3)) return 'busy';
    const cue = { preview };
    mappedVoices.add(cue);
    const requestedAt = context.currentTime;
    const request = take;
    try {
      const buffer = await fetchClip(clip);
      if (request !== take || (!preview && context.currentTime - requestedAt > .3)) {
        mappedVoices.delete(cue);
        return 'skipped';
      }
      const level = Math.min(.7, .35 * (eventTrim[clip] ?? 1));
      const voice = play(buffer, position, level, detail, events);
      voice.fixedPosition = true;
      const cleanup = voice.source.onended;
      voice.source.onended = () => { cleanup(); mappedVoices.delete(cue); };
      return 'playing';
    } catch {
      mappedVoices.delete(cue);
      return 'unavailable';
    }
  }

  return {
    getMix() {
      return { master:Number(masterLevel.value), air:Number(airLevel.value), events:Number(eventLevel.value), mode:mode.value,
        solo:soloSource, sources:sourceSettings.map(({position,trim})=>({position:[...position],trim})) };
    },
    setMix(value) {
      if (!value || typeof value !== 'object') return;
      for (const [name,input] of [['master',masterLevel],['air',airLevel],['events',eventLevel]]) {
        if (Number.isFinite(value[name])) {
          input.value = String(Math.max(0,Math.min(100,value[name])));
          showValue(input);
        }
      }
      if (value.mode === '' || Object.hasOwn(mixes,value.mode)) mode.value = value.mode;
      soloSource = Number.isInteger(value.solo) && sourceSettings[value.solo] ? value.solo : null;
      for (const [index,source] of sourceSettings.entries()) {
        const next = value.sources?.[index];
        if (!Array.isArray(next?.position) || next.position.length !== 3 || !next.position.every(Number.isFinite) || !Number.isFinite(next.trim)) continue;
        const [x,y,z] = next.position;
        source.position = [Math.max(.2,Math.min(7.8,x)),Math.max(.1,Math.min(3.1,y)),Math.max(-7.8,Math.min(-.2,z))];
        source.trim = Math.max(0,Math.min(1.5,next.trim));
        moveSource(index);
      }
      showSource();
      applyMix();
    },
    setSceneMix(levels) {
      sceneMix = levels;
      applyMix();
    },
    setMood(phase) {
      if (Object.hasOwn(mixes, phase)) {
        sceneMood = phase;
        applyMix();
      }
    },
    audition(bay) { if (Object.hasOwn(bayEffects, bay)) spot(bayEffects[bay], [bayX(bay), 1.05, -6.9]); },
    impact(clip,position) { spot(clip,position,.65); },
    playCell,
    update(camera, {cueFrame, cuePlaying, isolateEf02} = {}) {
      if (enabled && cuePlaying && !isolateEf02 && cueFrame - previousFrame < 45) {
        calving.forEach(([frame, clip], i) => {
          if (previousFrame < frame && frame <= cueFrame) spot(clip, wetPositions[i], .65);
        });
      }
      previousFrame = cueFrame;
      if (!enabled || !context || !camera || context.currentTime - listenerAt < .028) return;
      listenerAt = context.currentTime;
      listenerPosition ??= camera.position.clone();
      listenerDirection ??= camera.position.clone();
      const position = camera.getWorldPosition(listenerPosition);
      const direction = camera.getWorldDirection(listenerDirection);
      const {listener} = context;
      const pose = [position.x, position.y, position.z, direction.x, direction.y, direction.z];
      if (listener.positionX) {
        [listener.positionX, listener.positionY, listener.positionZ, listener.forwardX, listener.forwardY, listener.forwardZ]
          .forEach((param, index) => target(param, pose[index], .045));
      } else {
        listener.setPosition(position.x, position.y, position.z);
        listener.setOrientation(direction.x, direction.y, direction.z, 0, 1, 0);
      }
    },
  };
}
