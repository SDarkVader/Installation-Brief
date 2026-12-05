/** The rear sea moves on the Antigravity model's own fitted water mesh. */

import { ACT1_WATER_CALM_BOUNDS, ACT1_WATER_CAP } from './act1-water-entry.js';

const SURFACE = 'Act1_Level_Water_Surface';
const LETTERS = 'ABCDEFGH';
const TAU = Math.PI * 2;
const TRAVEL = Object.freeze({ lower: -.034, upper: .036 });
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const smooth = (left, right, value) => {
  const t = clamp((value - left) / (right - left), 0, 1);
  return t * t * (3 - 2 * t);
};
const hex = (value, fallback) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : fallback;

function readBays(THREE, bays, tint) {
  return [...LETTERS].map((bay, index) => {
    const choice = (Array.isArray(bays) ? bays[index] : bays?.[bay]) ?? {};
    return {
      id: bay,
      lift: clamp(finite(choice.lift, 0), -.065, .065),
      pulse: clamp(finite(choice.pulse, 0), 0, 1),
      colour: new THREE.Color(hex(choice.color ?? choice.colour, tint)),
    };
  });
}

function waveAt(u, v, control, field) {
  const { time, level, surge, bays, calvingCalm, calmArea } = control;
  // Fade the actual depth against the surveyed vessel edge. The entire rim
  // retains the original datum and cannot overlap the fixed bronze lip.
  const edge = smooth(0, .038, u) * smooth(0, .038, 1 - u) *
    smooth(0, .16, v) * smooth(0, .18, 1 - v);
  const long = TAU * (2.22 * v + 1.16 * u + time * .41);
  const cross = TAU * (1.04 * v - 2.42 * u + time * .29);
  const chop = TAU * (4.70 * v - 4.8 * u + time * .63);
  const swell = (.010 + .013 * surge) * Math.sin(long) +
    (.0036 + .0040 * surge) * Math.sin(cross) + .0022 * Math.sin(chop);
  const shore = .52 + .48 * Math.sin(Math.PI * v);
  let localWave = 0;
  let active = 0;
  let r = control.tint.r, g = control.tint.g, b = control.tint.b;
  for (let index = 0; index < LETTERS.length; index++) {
    const bay = bays[index];
    if (bay.pulse === 0 && bay.lift === 0) continue;
    const centre = (index + .5) / LETTERS.length;
    const weight = 1 - smooth(.024, .105, Math.abs(u - centre));
    if (weight === 0) continue;
    const pulse = bay.pulse * weight;
    const train = TAU * (3.1 * v + 1.8 * Math.abs(u - centre) + time * .74) + index * .71;
    // A rising ice piece draws the local sea down. A descending piece
    // displaces it, while the travelling pulse disperses into the open water.
    localWave += shore * (-.13 * bay.lift * weight + (.019 * pulse) * Math.sin(train));
    if (pulse > active) {
      active = pulse;
      r = control.tint.r + (bay.colour.r - control.tint.r) * pulse * .58;
      g = control.tint.g + (bay.colour.g - control.tint.g) * pulse * .58;
      b = control.tint.b + (bay.colour.b - control.tint.b) * pulse * .58;
    }
  }
  const crest = smooth(.53, .98, .76 * Math.sin(long + .19) + .24 * Math.sin(chop - .4));
  const breakUp = .5 + .5 * Math.sin(TAU * (7.4 * u - 3.2 * v + time * .18));
  const foam = edge * crest * (.05 + .30 * surge + .34 * active) * (.56 + .44 * breakUp);
  let wave = clamp(edge * (.031 * (level - .5) + swell + localWave), TRAVEL.lower, TRAVEL.upper);
  if (calvingCalm > 0) {
    const { left, right, back, front, acrossFeather, depthFeather } = calmArea;
    const mask = smooth(left - acrossFeather, left, u) * (1 - smooth(right, right + acrossFeather, u)) *
      smooth(back - depthFeather, back, v) * (1 - smooth(front, front + depthFeather, v));
    wave *= 1 - calvingCalm * mask;
  }
  field[0] = wave;
  field[1] = r;
  field[2] = g;
  field[3] = b;
  field[4] = foam;
  field[5] = active * edge;
  return field;
}

function waterMaterial(material) {
  const water = material.clone();
  water.name = 'Antigravity rear sea · fitted moving surface';
  water.roughness = .19;
  water.metalness = 0;
  water.onBeforeCompile = shader => {
    shader.vertexShader = [
      'attribute vec4 aSeaState;', 'attribute float aSeaPulse;',
      'varying vec4 vSeaState;', 'varying float vSeaPulse;', shader.vertexShader,
    ].join('\n').replace('#include <begin_vertex>', `#include <begin_vertex>
      vSeaState = aSeaState;
      vSeaPulse = aSeaPulse;`);
    shader.fragmentShader = [
      'varying vec4 vSeaState;', 'varying float vSeaPulse;', shader.fragmentShader,
    ].join('\n').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 waterTint = vSeaState.rgb;
      float foam = vSeaState.a;
      diffuseColor.rgb = mix(diffuseColor.rgb, waterTint * 0.38, 0.27 + 0.32 * vSeaPulse);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.63, 0.68), foam * 0.46);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += waterTint * (0.018 + vSeaPulse * 0.025) + foam * vec3(0.021, 0.029, 0.032);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + vSeaState.a * 0.48, 0.16, 0.58);`);
  };
  water.customProgramCacheKey = () => 'AGY-fitted-articulated-sea-v1';
  return water;
}

/** Mutable geometry lives on the existing room mesh. No model or film is rewritten. */
export function connectArticulatedSea(THREE, roomRoot) {
  const surface = roomRoot.getObjectByName(SURFACE);
  if (!surface?.isMesh || Array.isArray(surface.material)) throw Error('The exact rear sea mesh is unavailable.');
  if (surface.userData.articulatedSea) throw Error('The rear sea is already connected.');
  surface.geometry = surface.geometry.clone();
  const geometry = surface.geometry;
  const positions = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  if (!positions || !normal || !geometry.index) throw Error('The fitted water mesh lacks indexed positions or normals.');
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const width = max.x - min.x, depth = max.z - min.z;
  if (max.y - min.y > 1e-5 || width <= 0 || depth <= 0) throw Error('The fitted sea mesh differs from the reviewed planar datum.');
  const datum = min.y;
  const normalizedX = new Float64Array(positions.count), normalizedZ = new Float64Array(positions.count);
  const original = positions.array.slice();
  for (let i = 0; i < positions.count; i++) {
    normalizedX[i] = (positions.getX(i) - min.x) / width;
    normalizedZ[i] = (positions.getZ(i) - min.z) / depth;
  }
  const state = new THREE.Float32BufferAttribute(new Float32Array(positions.count * 4), 4);
  const pulses = new THREE.Float32BufferAttribute(new Float32Array(positions.count), 1);
  for (const attribute of [positions, normal, state, pulses]) attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aSeaState', state);
  geometry.setAttribute('aSeaPulse', pulses);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += TRAVEL.upper;
  surface.material = waterMaterial(surface.material);
  surface.userData.articulatedSea = true;
  surface.castShadow = false;
  surface.receiveShadow = true;

  roomRoot.updateWorldMatrix(true, true);
  const { xMin, xMax, zMin, zMax, feather } = ACT1_WATER_CALM_BOUNDS;
  const farCorner = surface.worldToLocal(new THREE.Vector3(xMin, ACT1_WATER_CAP.datum, zMin));
  const nearCorner = surface.worldToLocal(new THREE.Vector3(xMax, ACT1_WATER_CAP.datum, zMax));
  const calmArea = { left: (farCorner.x - min.x) / width, right: (nearCorner.x - min.x) / width,
    back: (farCorner.z - min.z) / depth, front: (nearCorner.z - min.z) / depth,
    acrossFeather: feather / width, depthFeather: feather / depth };
  const floats = [];
  roomRoot.traverse(node => {
    if (!/^Act1_Brash_Ice_\d{2}$/.test(node.name)) return;
    const world = node.getWorldPosition(new THREE.Vector3());
    const local = surface.worldToLocal(world);
    floats.push({
      node, restY: node.position.y, rx: node.rotation.x, rz: node.rotation.z,
      u: (local.x - min.x) / width, v: (local.z - min.z) / depth,
    });
  });

  let controller = null;
  let readings = null;
  let lastSignature;
  const field = new Float64Array(6);
  function update({ time = 0, bays, level = .43, surge = .08, tint = '#62cbea', calvingCalm = 0 } = {}) {
    time = finite(time, 0);
    level = clamp(finite(level, .43), 0, 1);
    surge = clamp(finite(surge, .08), 0, 1);
    calvingCalm = clamp(finite(calvingCalm, 0), 0, 1);
    tint = hex(tint, '#62cbea');
    const channels = readBays(THREE, bays, tint);
    const signature = [time, level, surge, tint, calvingCalm, ...channels.map(bay =>
      `${bay.lift}/${bay.pulse}/${bay.colour.getHexString()}`)].join('|');
    if (signature === lastSignature) return;
    lastSignature = signature;
    controller = { time, level, surge, tint: new THREE.Color(tint), bays: channels, calvingCalm, calmArea };
    let low = Infinity, high = -Infinity, maxFoam = 0, moved = 0;
    for (let i = 0; i < positions.count; i++) {
      waveAt(normalizedX[i], normalizedZ[i], controller, field);
      positions.setY(i, original[i * 3 + 1] + field[0]);
      state.setXYZW(i, field[1], field[2], field[3], field[4]);
      pulses.setX(i, field[5]);
      low = Math.min(low, field[0]);
      high = Math.max(high, field[0]);
      maxFoam = Math.max(maxFoam, field[4]);
      if (Math.abs(field[0]) > .00005) moved++;
    }
    for (const attribute of [positions, state, pulses]) attribute.needsUpdate = true;
    geometry.computeVertexNormals();
    for (const float of floats) {
      const { node, u, v } = float;
      const lift = waveAt(u, v, controller, field)[0];
      const tiltZ = (waveAt(u + .008, v, controller, field)[0] - waveAt(u - .008, v, controller, field)[0]) / (.016 * width);
      const tiltX = (waveAt(u, v + .02, controller, field)[0] - waveAt(u, v - .02, controller, field)[0]) / (.04 * depth);
      node.position.y = float.restY + lift;
      node.rotation.x = float.rx - clamp(tiltX, -.15, .15);
      node.rotation.z = float.rz + clamp(tiltZ, -.15, .15);
    }
    const baySamples = channels.map((bay, i) => {
      const lift = waveAt((i + .5) / LETTERS.length, .56, controller, field)[0];
      return { id: bay.id, iceLiftM: bay.lift, pulse: bay.pulse, colour: `#${bay.colour.getHexString()}`, seaLiftM: lift };
    });
    readings = { time, level, surge, tint, calvingCalm, lowM: low, highM: high, maxFoam, movedVertices: moved, bays: baySamples };
  }

  function status() {
    return { ...readings, sourceMesh: surface.name, positions: positions.count, triangles: geometry.index.count / 3,
      bounds: { xMin: min.x, xMax: max.x, zMin: min.z, zMax: max.z }, widthM: width, depthM: depth,
      originalDatumM: datum, travelLimitM: TRAVEL, brashFloaters: floats.length,
      perimeterPinned: true, visible: roomRoot.visible && surface.visible };
  }

  function proof() {
    const bays = Object.fromEntries([...LETTERS].map(bay => [bay, { minY: Infinity, maxY: -Infinity, moved: 0 }]));
    let maxHorizontalM = 0, perimeterDriftM = 0, perimeterVertices = 0;
    for (let i = 0; i < positions.count; i++) {
      const p = i * 3, y = positions.getY(i) - original[p + 1];
      maxHorizontalM = Math.max(maxHorizontalM, Math.abs(positions.getX(i) - original[p]), Math.abs(positions.getZ(i) - original[p + 2]));
      if (normalizedX[i] === 0 || normalizedX[i] === 1 || normalizedZ[i] === 0 || normalizedZ[i] === 1) {
        perimeterDriftM = Math.max(perimeterDriftM, Math.abs(y));
        perimeterVertices++;
      }
      const bay = bays[LETTERS[Math.min(7, Math.floor(normalizedX[i] * 8))]];
      bay.minY = Math.min(bay.minY, y);
      bay.maxY = Math.max(bay.maxY, y);
      if (Math.abs(y) > .00005) bay.moved++;
    }
    return { time: readings?.time, maxHorizontalM, perimeterDriftM, perimeterVertices, bays,
      floats: floats.map(({ node, restY }) => ({ name: node.name, liftM: node.position.y - restY })) };
  }

  update();
  return { update, status, proof, mesh: surface };
}
