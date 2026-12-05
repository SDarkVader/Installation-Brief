const videoExtension = /\.(?:mp4|m4v|webm|mov|ogv|ogg|mkv|avi|mpeg|mpg)$/i;
const videoAccept = 'video/*,.mp4,.m4v,.webm,.mov,.ogv,.mkv';
const decodeErrors = {
  1: 'Video loading was interrupted.',
  2: 'The browser could not read this file.',
  3: 'This video could not be decoded.',
  4: 'This browser does not support the file’s video codec.',
};

function mediaFile(file) {
  return Boolean(file?.name && file.size > 0 &&
    (file.type?.startsWith('video/') || videoExtension.test(file.name)));
}

function localSource(file, loop) {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.loop = loop;
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  let released = false;
  return {
    fileName: file.name,
    video,
    get duration() { return Number.isFinite(video.duration) ? video.duration : null; },
    get width() { return video.videoWidth; },
    get height() { return video.videoHeight; },
    open() {
      video.src = url;
      video.load();
    },
    release() {
      if (released) return;
      released = true;
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    },
  };
}

function waitForFrame(source, timeoutMs) {
  const video = source.video;
  let cancel;
  const done = new Promise(resolve => {
    const loaded = () => {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && source.width && source.height) {
        finish({ok: true});
      }
    };
    const failed = () => {
      finish({ok: false, reason: 'decode', details: decodeErrors[video.error?.code] ??
        'The browser could not open this video.'});
    };
    const timer = setTimeout(() => finish({
      ok: false, reason: 'timeout', details: 'Timed out waiting for a playable video frame.',
    }), timeoutMs);
    function finish(result) {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', loaded);
      video.removeEventListener('canplay', loaded);
      video.removeEventListener('error', failed);
      resolve(result);
    }
    cancel = () => finish({ok: false, reason: 'superseded'});
    video.addEventListener('loadeddata', loaded);
    video.addEventListener('canplay', loaded);
    video.addEventListener('error', failed);
  });
  return {done, cancel};
}

/**
 * Own local File-object preview sources. The app owns the original sources and
 * chooses which slot to display. The onChange event fires after a playable
 * frame and before the superseded media is released.
 */
export function createMediaImporter({
  slots,
  onChange = () => {},
  onStatus = () => {},
  timeoutMs = 18000,
}) {
  const states = new Map();
  const bindings = new Set();
  for (const descriptor of slots) {
    const id = typeof descriptor === 'string' ? descriptor : descriptor.id;
    if (typeof id !== 'string' || !id || states.has(id)) {
      throw new TypeError('Media inputs require unique slot IDs.');
    }
    states.set(id, {source: null, pending: null, loop: descriptor.loop ?? true, status: null});
  }
  let closed = false;

  function status(id, state, details, fileName = '') {
    const previous = states.get(id)?.source;
    const update = {id, state, details, fileName, savedName: previous?.fileName ?? ''};
    states.get(id).status = update;
    onStatus(update);
    return update;
  }

  function cancelPending(slot) {
    const current = slot.pending;
    slot.pending = null;
    if (!current) return;
    current.cancel();
    current.source.release();
  }

  function change(id, source, reason) {
    const slot = states.get(id);
    const previous = slot.source;
    slot.source = source;
    try {
      onChange({id, source, previous, reason});
    } finally {
      previous?.release();
    }
  }

  async function loadFile(id, file) {
    const slot = states.get(id);
    if (!slot || closed) return {ok: false, reason: 'unavailable'};
    if (!mediaFile(file)) {
      status(id, 'error', 'Choose a non-empty local video file.', file?.name);
      return {ok: false, reason: 'invalid-file'};
    }
    let source;
    try {
      source = localSource(file, slot.loop);
    } catch {
      status(id, 'error', 'The browser could not open this local file.', file.name);
      return {ok: false, reason: 'invalid-file'};
    }
    cancelPending(slot);
    const {done, cancel} = waitForFrame(source, timeoutMs);
    const pending = {source, cancel};
    slot.pending = pending;
    status(id, 'loading', 'Opening video…', file.name);
    source.open();
    const result = await done;
    if (closed || slot.pending !== pending) return {ok: false, reason: 'superseded'};
    slot.pending = null;
    if (result.ok) {
      source.video.addEventListener('error', () => {
        if (closed || slot.source !== source) return;
        status(id, 'error', decodeErrors[source.video.error?.code] ??
          'Playback stopped. Select the file again to retry.', source.fileName);
      });
      change(id, source, 'loaded');
      status(id, 'ready', 'Local preview', source.fileName);
      return {ok: true, source};
    }
    source.release();
    status(id, 'error', result.details, file.name);
    return result;
  }

  function clear(id) {
    const slot = states.get(id);
    if (!slot || closed) return false;
    cancelPending(slot);
    if (slot.source) change(id, null, 'cleared');
    status(id, 'original', 'Original restored');
    return true;
  }

  function get(id) {
    return states.get(id)?.source ?? null;
  }

  function getStatus(id) {
    return states.get(id)?.status ?? null;
  }

  async function play(id) {
    const source = get(id);
    if (!source || closed) return false;
    try {
      await source.video.play();
      return source === get(id);
    } catch {
      if (source === get(id)) status(id, 'error', 'Tap Play to try again.', source.fileName);
      return false;
    }
  }

  function pause(id) {
    get(id)?.video.pause();
  }

  function seek(id, seconds) {
    const source = get(id);
    if (!source || !Number.isFinite(seconds)) return false;
    const video = source.video;
    try {
      video.currentTime = Math.max(0, Math.min(seconds, source.duration ?? Infinity));
      return true;
    } catch {
      return false;
    }
  }

  function setRate(id, rate) {
    const source = get(id);
    if (!source || !Number.isFinite(rate) || rate <= 0) return false;
    try {
      source.video.playbackRate = rate;
      return true;
    } catch {
      return false;
    }
  }

  function bindSlot(id, {input, dropZone, reset, output} = {}) {
    if (!states.has(id) || closed) throw new Error('Cannot bind an unavailable media slot.');
    const cleanups = [];
    let bound = true;
    function listen(node, type, fn) {
      node.addEventListener(type, fn);
      cleanups.push(() => node.removeEventListener(type, fn));
    }
    async function open(file) {
      if (!file) return;
      await apply(() => loadFile(id, file));
    }
    async function apply(operation) {
      const task = operation();
      report();
      await task;
      report();
    }
    function report() {
      if (!output || !bound) return;
      const note = getStatus(id);
      if (!note) { output.textContent = 'Original source'; return; }
      const source = note.fileName ? ` · ${note.fileName}` : '';
      output.textContent = note.details + source;
    }
    if (input) {
      input.accept = videoAccept;
      input.multiple = false;
      listen(input, 'change', () => {
        const file = input.files?.[0];
        input.value = '';
        void open(file);
      });
    }
    if (dropZone) {
      function drag(event) {
        if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'copy';
      }
      listen(dropZone, 'dragover', drag);
      listen(dropZone, 'drop', event => {
        if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        const dropped = event.dataTransfer.files;
        if (dropped.length === 1) void open(dropped[0]);
        else {
          status(id, 'error', 'Drop one video on this input.');
          report();
        }
      });
    }
    if (reset) listen(reset, 'click', () => { clear(id); report(); });
    if (output && !output.hasAttribute('role')) output.setAttribute('role', 'status');
    function unbind() {
      bound = false;
      cleanups.splice(0).forEach(cleanup => cleanup());
      bindings.delete(unbind);
    }
    bindings.add(unbind);
    report();
    return unbind;
  }

  return {
    loadFile, clear, get, getStatus, play, pause, seek, setRate, bindSlot,
    dispose() {
      if (closed) return;
      closed = true;
      for (const unbind of bindings) unbind();
      for (const slot of states.values()) {
        cancelPending(slot);
        slot.source?.release();
        slot.source = null;
      }
    },
  };
}

// Preserve full media bounds when adapting a user clip to the scenic canvas.
export function drawContainedVideo(context, video, x, y, width, height) {
  const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
  const fitWidth = video.videoWidth * scale;
  const fitHeight = video.videoHeight * scale;
  const left = x + (width - fitWidth) / 2;
  const top = y + (height - fitHeight) / 2;
  context.drawImage(video, left, top, fitWidth, fitHeight);
  return {left, top, width: fitWidth, height: fitHeight};
}

/** Temporarily attach a whole-frame video to the existing front UVs. */
export function createFrontVideoPreview(THREE) {
  let active = null;

  function restore() {
    if (!active) return;
    const {mesh, original, material, texture} = active;
    mesh.material = original;
    material.dispose();
    texture.dispose();
    active = null;
  }

  return {
    apply(mesh, source) {
      if (active && active.mesh === mesh && active.source === source) return;
      restore();
      if (!mesh?.isMesh || !source) return;
      const original = mesh.material;
      const texture = new THREE.VideoTexture(source.video);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      const prior = Array.isArray(original) ? original[0] : original;
      const material = new THREE.MeshBasicMaterial({
        map: texture, side: prior?.side ?? THREE.FrontSide,
        toneMapped: false, fog: prior?.fog ?? false,
      });
      material.name = 'Front panorama · local preview';
      mesh.material = material;
      active = {mesh, original, material, texture, source};
    },
    restore,
  };
}
