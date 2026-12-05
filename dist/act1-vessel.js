/**
 * A measured rear vessel and its explicitly illustrative registration chart.
 * The approved front picture and video have no references in this module.
 */
const length = .340;
const beam = .110;
const basinEntryX = 3.118;
const berth = Object.freeze([4.86, .865, -6.86]);
const shoreDatum = .860;
const frontChord = 6.84;
const frontSag = 1.25;
const frontHeight = 3.09;
const frontBottom = .015;
const radius = frontChord ** 2 / (8 * frontSag) + frontSag / 2;
const halfAngle = Math.asin(frontChord / (2 * radius));
const arcLength = 2 * radius * halfAngle;

export const ACT1_VESSEL_SCORE = Object.freeze({
  id: 'act1-illustrative-vessel',
  caption: 'ILLUSTRATIVE / Vessel passage',
  classification: 'Illustrative vessel and registration, advancing screen-right in both views.',
  approvedFilmRelation: 'Independent scenic film. The baked boat is not the vessel in this cue.',
  nativeVessel: 'Relief vessel aperture',
  nativeHull: 'Rear Hull',
  parts: 8,
  clock: Object.freeze({fps:30, originFrame:1, seamSecond:66, seamFrame:1981}),
  dimensions: Object.freeze({length, beam, shoreDatum, waterline:berth[1]}),
  rear: Object.freeze({entryX:basinEntryX, berth, berthSecond:83, orientation:'+X'}),
  frontChart: Object.freeze({
    chord:frontChord, sag:frontSag, height:frontHeight, bottom:frontBottom,
    radius, halfAngle, arcLengthM:arcLength, designArcM:7.434, normalRoomOverlay:false,
    uvIncreasesTowards:'viewer right, world −X',
    filmSHA256:'b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be',
  }),
  // Signed distance is unwrapped chart distance before the seam and fitted
  // rear distance after it. The original clock and in/out speed are retained.
  keys: Object.freeze([
    Object.freeze({second:38, distance:-7, speed:.12}),
    Object.freeze({second:64, distance:-.44, speed:.22}),
    Object.freeze({second:66, distance:0, speed:.22}),
    Object.freeze({second:68, distance:.44, speed:.22}),
    Object.freeze({second:83, distance:berth[0]-basinEntryX, speed:0}),
  ]),
  cameras: Object.freeze({
    rearVisitor: Object.freeze({
      position:Object.freeze([4,1.59,-5.26]),
      target:Object.freeze([4.32,1.32,-7.02]),
      verticalFov:58,
    }),
    rearOblique: Object.freeze({
      position:Object.freeze([4.30,1.58,-5.97]),
      target:Object.freeze([4.38,1.02,-7.07]),
      verticalFov:62,
    }),
  }),
});

const clamp = value => Math.max(0, Math.min(1, value));
function smooth(value) {
  const bounded = clamp(value);
  return bounded * bounded * (3 - 2 * bounded);
}

function interpolateRoute(second) {
  const {keys} = ACT1_VESSEL_SCORE;
  const right = keys.findIndex(key => key.second > second);
  if (right <= 0) {
    const endpoint = right === 0 ? keys[0] : keys.at(-1);
    return {distance:endpoint.distance, speed:0};
  }
  const a = keys[right-1], b = keys[right];
  const duration = b.second - a.second;
  const t = (second - a.second) / duration;
  const t2 = t * t, t3 = t2 * t;
  const rise = a.speed * duration, fall = b.speed * duration;
  return {
    distance: (2*t3-3*t2+1)*a.distance + (t3-2*t2+t)*rise +
      (-2*t3+3*t2)*b.distance + (t3-t2)*fall,
    speed: ((6*t2-6*t)*a.distance + (3*t2-4*t+1)*rise +
      (-6*t2+6*t)*b.distance + (3*t2-2*t)*fall) / duration,
  };
}

/** Both apertures consume one unrounded position on the authoritative clock. */
export function sampleAct1Vessel(showSeconds) {
  const second = Number.isFinite(showSeconds) ? Math.max(0,showSeconds) : 0;
  const {distance,speed} = interpolateRoute(second);
  const frontFraction = clamp(.5 - distance / length);
  const rearFraction = 1 - frontFraction;
  const alpha = smooth(second - 37) * (1 - smooth((second - 185) / 5));
  const chartU = 1 + distance / arcLength;
  const chartAngle = halfAngle + distance / radius;
  return {
    second, frame:1+Math.round(second*30), distance, speed, alpha, frontFraction, rearFraction,
    stage: alpha <= .002 ? 'inactive' : second >= ACT1_VESSEL_SCORE.rear.berthSecond ? 'berthed'
      : frontFraction === 1 ? 'illustrative approach' : rearFraction === 1 ? 'rear entry' : 'transfer',
    rearPosition:[basinEntryX+distance,berth[1],berth[2]],
    chart: {
      u:chartU, v:1-(berth[1]-frontBottom)/frontHeight,
      point:[4-radius*Math.sin(chartAngle),berth[1],-.92-radius*(1-Math.cos(chartAngle))],
      drawInNormalRoom:false,
    },
  };
}

function importedObject(root, nativeName) {
  let matching = null;
  const importedName = nativeName.replace(/\s/g,'_');
  root?.traverse(object => {
    if (matching) return;
    const name = object.userData.name ?? object.name;
    if (name === nativeName || name === importedName) matching = object;
  });
  return matching;
}

function findVessel(root) {
  const native = importedObject(root,ACT1_VESSEL_SCORE.nativeVessel);
  return importedObject(native,ACT1_VESSEL_SCORE.nativeHull)?.isMesh ? native : null;
}

function unavailable(reason) {
  return {
    update() {}, dispose() {},
    status() { return {available:false, rearVisible:false, normalFrontOverlay:false, reason}; },
  };
}

function installClipping(group, plane) {
  const changes = [];
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    const original = mesh.material;
    const materials = (Array.isArray(original) ? original : [original]).map(source => ({
      material:source.clone(), opacity:source.opacity, transparent:source.transparent,
      depthWrite:source.depthWrite,
    }));
    for (const {material} of materials) material.clippingPlanes = [plane];
    mesh.material = Array.isArray(original) ? materials.map(value=>value.material) : materials[0].material;
    changes.push({mesh,original,materials});
  });
  function dispose() {
    for (const {mesh,original,materials} of changes) {
      mesh.material = original;
      for (const {material} of materials) material.dispose();
    }
  }
  if (changes.length !== ACT1_VESSEL_SCORE.parts) {
    dispose();
    throw new Error('The native ANT-021 vessel no longer contains its eight reviewed meshes.');
  }
  return {
    weight(alpha) {
      for (const {materials} of changes) for (const prior of materials) {
        const {material, opacity, transparent, depthWrite} = prior;
        const faded = alpha < .998;
        material.opacity = opacity * alpha;
        if (material.transparent !== (transparent || faded)) {
          material.transparent = transparent || faded;
          material.needsUpdate = true;
        }
        material.depthWrite = !faded && depthWrite;
      }
    },
    dispose,
  };
}

/**
 * Move the original native rear assembly. Call with the common show seconds.
 * The renderer must already enable local clipping for the basin entrance cut.
 */
export function createAct1Vessel(THREE, {root}) {
  const native = findVessel(root);
  if (!native?.parent) return unavailable('The authenticated native rear vessel is missing.');
  const initial = {position:native.position.clone(), visible:native.visible};
  const origin = native.getWorldPosition(new THREE.Vector3());
  if (origin.distanceTo(new THREE.Vector3(...berth)) > .001) {
    return unavailable('The fitted rear vessel berth differs from the reviewed 4.86 m registration.');
  }
  const cut = new THREE.Plane(new THREE.Vector3(1,0,0),-basinEntryX);
  let parts;
  try {
    parts = installClipping(native,cut);
  } catch (error) {
    return unavailable(error.message);
  }
  const centre = new THREE.Vector3();
  let disposed = false;
  let visible = initial.visible;
  let pose = sampleAct1Vessel(0);

  function update(showSeconds, {enabled=true} = {}) {
    if (disposed) return;
    pose = sampleAct1Vessel(showSeconds);
    visible = Boolean(enabled && pose.alpha > .002 && pose.rearFraction > .0001);
    native.visible = visible;
    if (visible) {
      centre.fromArray(pose.rearPosition);
      native.position.copy(native.parent.worldToLocal(centre));
      parts.weight(pose.alpha);
    }
    return pose;
  }

  function status() {
    return {
      ...pose, available:true, rearVisible:visible, normalFrontOverlay:false,
      classification:ACT1_VESSEL_SCORE.classification,
      approvedFilmRelation:ACT1_VESSEL_SCORE.approvedFilmRelation,
      exactPartCount:ACT1_VESSEL_SCORE.parts,
    };
  }

  return {
    update, status,
    dispose() {
      if (disposed) return;
      disposed = true;
      native.position.copy(initial.position);
      native.visible = initial.visible;
      visible = initial.visible;
      parts.dispose();
    },
  };
}

/** Separate comparison fixture. This function is never mounted in the room. */
export function createAct1VesselWitness(THREE, {root, witnessScene}) {
  const original = findVessel(root);
  if (!original) throw new Error('The native witness vessel is missing.');
  const chart = original.clone(true);
  const relief = original.clone(true);
  chart.name = 'Witness · illustrative front registration';
  relief.name = 'Witness · illustrative rear registration';
  const chartEdge = -.20, reliefEdge = .20;
  const chartParts = installClipping(chart,new THREE.Plane(new THREE.Vector3(-1,0,0),chartEdge));
  const reliefParts = installClipping(relief,new THREE.Plane(new THREE.Vector3(1,0,0),-reliefEdge));
  witnessScene.add(chart,relief);

  return {
    update(showSeconds) {
      const pose = sampleAct1Vessel(showSeconds);
      chart.position.set(chartEdge+pose.distance,0,0);
      relief.position.set(reliefEdge+pose.distance,0,0);
      chart.visible = pose.alpha > .002 && pose.frontFraction > .0001;
      relief.visible = pose.alpha > .002 && pose.rearFraction > .0001;
      if (chart.visible) chartParts.weight(pose.alpha);
      if (relief.visible) reliefParts.weight(pose.alpha);
      return pose;
    },
    dispose() {
      witnessScene.remove(chart,relief);
      chartParts.dispose();
      reliefParts.dispose();
    },
  };
}
