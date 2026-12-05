import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.min.js';
import { ACT1_VESSEL_SCORE } from '../dist/act1-vessel.js';
import { PROFILE } from '../dist/profile.mjs';
import { SCREEN, wallRadius } from '../dist/walk-logic.mjs';
import { createWallWater } from '../dist/wall-water.js';

const dist = new URL('../dist/', import.meta.url);
const readDist = name => readFile(new URL(name, dist));
const readJson = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const round = value => Number(value.toFixed(6));
const filmName = 'media/ANT-021_Approved_Panorama_Slower_Approach.mp4';
const mm = metres => round(metres * 1000);
const tolerance = { pictureM: 0.001, arrivalReferenceM: 0.002, aspect: 0.001, filmSeconds: 0.05 };
const pictureBrief = { chordM: 6.84, sagM: 1.25, activeHeightM: 3.09, developedWidthM: 7.434 };
const projectionLimitMm = 95;
const entranceMinimumM = 1.300;
const westSectionHeightsM = [1.536, 1.540];
const shellName = 'Fitted section • oblique glacial cuts in mineral till';
const westName = 'West • enclosed folded mountain cassettes';

function close(label, actual, reference, maximumError) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - reference) <= maximumError,
    `${label}: ${actual} differs from ${reference} by more than ${maximumError}`);
}

async function packedModel() {
  const html = await readDist('index.html');
  const listed = html.toString().match(/<meta\s+name="ant021-model-parts"\s+content="([^"]+)"/);
  assert.ok(listed, 'The room index must identify its packed GLB parts');
  const names = listed[1].trim().split(/\s+/);
  assert.ok(names.every(name => /^\.\/ant021-model\.\d+\.bin$/.test(name)), 'Unexpected model part path');
  const bytes = Buffer.concat(await Promise.all(names.map(readDist)));
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, 'Expected GLB');
  assert.equal(bytes.readUInt32LE(4), 2, 'Expected GLB version 2');
  assert.equal(bytes.readUInt32LE(8), bytes.length, 'GLB length must match joined parts');
  const jsonLength = bytes.readUInt32LE(12);
  assert.equal(bytes.toString('ascii', 16, 20), 'JSON');
  assert.equal(bytes.toString('ascii', 24 + jsonLength, 28 + jsonLength), 'BIN\0');
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength));
  const bin = 28 + jsonLength;
  const matrices = new Map();
  function visit(index, parent) {
    const node = gltf.nodes[index];
    const local = node.matrix ? new THREE.Matrix4().fromArray(node.matrix) : new THREE.Matrix4().compose(
      new THREE.Vector3(...(node.translation ?? [0, 0, 0])),
      new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
      new THREE.Vector3(...(node.scale ?? [1, 1, 1])),
    );
    const world = local.premultiply(parent);
    matrices.set(index, world);
    for (const child of node.children ?? []) visit(child, world);
  }
  for (const index of gltf.scenes[gltf.scene ?? 0].nodes) visit(index, new THREE.Matrix4());

  function attribute(index) {
    const { bufferView, count, type, componentType, byteOffset = 0, sparse } = gltf.accessors[index];
    const view = gltf.bufferViews[bufferView];
    const components = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    const format = { 5121: [Uint8Array, 'readUInt8'], 5123: [Uint16Array, 'readUInt16LE'],
      5125: [Uint32Array, 'readUInt32LE'], 5126: [Float32Array, 'readFloatLE'] }[componentType];
    assert.ok(components && format && !sparse && view?.buffer === 0, `Unsupported GLB accessor ${index}`);
    const [ArrayType, read] = format;
    const componentBytes = ArrayType.BYTES_PER_ELEMENT;
    const stride = view.byteStride ?? components * componentBytes;
    const start = bin + (view.byteOffset ?? 0) + byteOffset;
    const values = new ArrayType(count * components);
    for (let i = 0; i < count; i++) for (let axis = 0; axis < components; axis++) {
      values[i * components + axis] = bytes[read](start + i * stride + axis * componentBytes);
    }
    return new THREE.BufferAttribute(values, components);
  }

  const cache = new Map();
  function mesh(name) {
    if (cache.has(name)) return cache.get(name);
    const matching = gltf.nodes.map((node, index) => [node, index]).filter(([node, index]) =>
      node.name === name && node.mesh !== undefined && matrices.has(index));
    assert.equal(matching.length, 1, `Expected one native mesh named ${name}`);
    const [[node, index]] = matching;
    const parts = gltf.meshes[node.mesh].primitives.map(primitive => {
      assert.ok(primitive.mode === undefined || primitive.mode === 4, `${name} must use triangle primitives`);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', attribute(primitive.attributes.POSITION));
      if (primitive.attributes.TEXCOORD_0 !== undefined) geometry.setAttribute('uv', attribute(primitive.attributes.TEXCOORD_0));
      if (primitive.indices !== undefined) geometry.setIndex(attribute(primitive.indices));
      geometry.applyMatrix4(matrices.get(index));
      return geometry;
    });
    cache.set(name, parts);
    return parts;
  }
  return { names, sha256: digest(bytes), mesh };
}

function boxes(bytes, start = 0, end = bytes.length) {
  const result = [];
  for (let position = start; position < end;) {
    assert.ok(position + 8 <= end, 'Truncated MP4 box');
    const size = bytes.readUInt32BE(position);
    const header = size === 1 ? 16 : 8;
    const length = size === 0 ? end - position : size === 1 ? Number(bytes.readBigUInt64BE(position + 8)) : size;
    assert.ok(length >= header && position + length <= end, 'Invalid MP4 box length');
    result.push({ type: bytes.toString('ascii', position + 4, position + 8), start: position + header, end: position + length });
    position += length;
  }
  return result;
}

function measureFilm(bytes) {
  const childBoxes = box => boxes(bytes, box.start, box.end);
  function box(list, type) {
    const result = list.find(child => child.type === type);
    assert.ok(result, `MP4 has no ${type} box`);
    return result;
  }
  const media = childBoxes(box(boxes(bytes), 'moov')).filter(track => track.type === 'trak').map(track => {
    const trackBoxes = childBoxes(track);
    const info = childBoxes(box(trackBoxes, 'mdia'));
    const handler = box(info, 'hdlr');
    return { type: bytes.toString('ascii', handler.start + 8, handler.start + 12), info, trackBoxes };
  });
  assert.equal(media.filter(track => track.type === 'soun').length, 0, 'Approved panorama is silent');
  const videos = media.filter(track => track.type === 'vide');
  assert.equal(videos.length, 1, 'Approved panorama must have a single video track');
  const [{ info, trackBoxes }] = videos;
  const stbl = childBoxes(box(childBoxes(box(info, 'minf')), 'stbl'));
  const stsd = box(stbl, 'stsd');
  const entries = boxes(bytes, stsd.start + 8, stsd.end);
  assert.equal(entries.length, 1, 'Approved panorama must have one visual sample entry');
  const [entry] = entries;
  const width = bytes.readUInt16BE(entry.start + 24), height = bytes.readUInt16BE(entry.start + 26);
  const tkhd = box(trackBoxes, 'tkhd');
  const displayWidth = bytes.readUInt32BE(tkhd.end - 8) / 65536;
  const displayHeight = bytes.readUInt32BE(tkhd.end - 4) / 65536;
  const mdhd = box(info, 'mdhd');
  const longDuration = bytes[mdhd.start] === 1;
  const timescale = bytes.readUInt32BE(mdhd.start + (longDuration ? 20 : 12));
  const duration = longDuration ? Number(bytes.readBigUInt64BE(mdhd.start + 24)) : bytes.readUInt32BE(mdhd.start + 16);
  const sha256 = digest(bytes);
  assert.equal(sha256, ACT1_VESSEL_SCORE.frontChart.filmSHA256, 'Approved panorama bytes changed');
  assert.deepEqual([width, height], [1492, 620], 'Approved panorama coded raster changed');
  assert.deepEqual([displayWidth, displayHeight], [width, height], 'Approved panorama display raster differs from its coded raster');
  close('Approved panorama duration (seconds)', duration / timescale, 32.6, tolerance.filmSeconds);
  return { path: filmName, sha256, width, height, aspect: round(displayWidth / displayHeight), seconds: round(duration / timescale), audioTracks: 0 };
}

function vertexArray(parts) {
  return parts.flatMap(geometry => {
    const positions = geometry.getAttribute('position');
    return Array.from({ length: positions.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(positions, i));
  });
}

function measurePicture(model, film) {
  const parts = model.mesh('Panorama_Picture');
  const vertices = vertexArray(parts);
  const baseline = Math.min(...vertices.map(point => point.y));
  const activeHeight = Math.max(...vertices.map(point => point.y)) - baseline;
  const edge = vertices.filter(point => Math.abs(point.y - baseline) < 1e-6).sort((a, b) => a.x - b.x);
  assert.ok(edge.length > 2, 'Panorama must have a curved bottom edge');
  const left = edge[0], right = edge.at(-1);
  const chord = Math.hypot(right.x - left.x, right.z - left.z);
  const sag = Math.max(...edge.map(point => Math.abs((right.x - left.x) * (point.z - left.z) -
    (right.z - left.z) * (point.x - left.x)) / chord));
  const developed = edge.slice(1).reduce((length, point, index) => length + point.distanceTo(edge[index]), 0);
  const arcRadius = chord ** 2 / (8 * sag) + sag / 2;
  const idealArc = 2 * arcRadius * Math.asin(chord / (2 * arcRadius));
  const chart = ACT1_VESSEL_SCORE.frontChart;
  for (const [label, actual, expected] of [
    ['Picture chord from the brief', chord, pictureBrief.chordM], ['Picture sag from the brief', sag, pictureBrief.sagM],
    ['Picture height from the brief', activeHeight, pictureBrief.activeHeightM],
    ['Developed width from the brief', developed, pictureBrief.developedWidthM],
    ['Vessel chart chord', chord, chart.chord], ['Vessel chart sag', sag, chart.sag], ['Vessel chart height', activeHeight, chart.height],
    ['Vessel chart developed width', developed, chart.designArcM], ['Fitted circular arc', idealArc, chart.arcLengthM],
    ['Walking screen chord', chord, SCREEN.chord], ['Walking screen sag', sag, SCREEN.rise],
  ]) close(`${label} (m)`, actual, expected, tolerance.pictureM);
  close('Developed picture aspect versus approved film', developed / activeHeight, film.aspect, tolerance.aspect);
  const uv = parts.flatMap(part => {
    const coordinates = part.getAttribute('uv');
    assert.ok(coordinates, 'Panorama must carry film UVs');
    return Array.from({ length: coordinates.count }, (_, i) => new THREE.Vector2().fromBufferAttribute(coordinates, i));
  });
  const uvRange = ['x', 'y'].map(axis => [Math.min(...uv.map(point => point[axis])), Math.max(...uv.map(point => point[axis]))]);
  for (const [start, end] of uvRange) {
    close('Picture UV start', start, 0, 1e-6);
    close('Picture UV end', end, 1, 1e-6);
  }
  return { mesh: 'Panorama_Picture', chordM: round(chord), sagM: round(sag), activeHeightM: round(activeHeight),
    developedWidthM: round(developed), circularArcM: round(idealArc), developedAspect: round(developed / activeHeight), uvRange };
}

const cross2 = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function footprint(vertices) {
  const points = vertices.map(point => new THREE.Vector2(point.x, point.z)).sort((a, b) => a.x - b.x || a.y - b.y);
  function half(pointsInOrder) {
    const hull = [];
    for (const point of pointsInOrder) {
      while (hull.length > 1 && cross2(hull.at(-2), hull.at(-1), point) <= 1e-10) hull.pop();
      hull.push(point);
    }
    return hull.slice(0, -1);
  }
  const hull = [...half(points), ...half(points.reverse())];
  assert.ok(hull.length >= 3, 'Expected a non-degenerate plan footprint');
  return hull;
}

function footprintClearance(a, b) {
  const edges = polygon => polygon.map((v, i) => [v, polygon[(i + 1) % polygon.length]]);
  const separates = (polygon, other) => edges(polygon).some(([p, q]) => other.every(r => cross2(p, q, r) < 0));
  if (!separates(a, b) && !separates(b, a)) return 0;
  function vertexToEdge(vertices, polygon) {
    let best = Infinity;
    for (const [p, q] of edges(polygon)) {
      const edge = q.clone().sub(p);
      for (const vertex of vertices) {
        const t = THREE.MathUtils.clamp(vertex.clone().sub(p).dot(edge) / edge.lengthSq(), 0, 1);
        best = Math.min(best, vertex.distanceTo(p.clone().addScaledVector(edge, t)));
      }
    }
    return best;
  }
  return Math.min(vertexToEdge(a, b), vertexToEdge(b, a));
}

function measureEntrance(model) {
  const footprints = new Map();
  function clearance(a, b) {
    for (const name of [a, b]) if (!footprints.has(name)) footprints.set(name, footprint(vertexArray(model.mesh(name))));
    return footprintClearance(footprints.get(a), footprints.get(b));
  }
  const toe = 'Act1_Rear_Toe', rearWall = 'West rear • enclosed folded mountain cassettes';
  const doorway = clearance('Threshold jamb -1', 'Threshold jamb 1');
  const route = {
    toeToOppositeJambM: clearance(toe, 'Threshold jamb -1'),
    toeToWestRearM: clearance(toe, rearWall),
    guardToWestRearM: clearance('Act1_Public_Overguard', rearWall),
    toeToIslandWorktopM: clearance(toe, 'Island • routed circular oak archive worktop Ø2.10'),
    toeToEastRecessM: clearance(toe, 'AGY_CarvedWall_E01'),
  };
  const tightest = Math.min(...Object.values(route));
  close('Digital doorway (m)', doorway, entranceMinimumM, tolerance.arrivalReferenceM);
  assert.ok(tightest >= entranceMinimumM, 'Digital arrival turn is below the doorway study minimum');
  return { method: 'Closest distance between convex plan footprints of the listed native GLB obstacles',
    doorwayM: round(doorway), tightestArrivalTurnM: round(tightest),
    pairs: Object.fromEntries(Object.entries(route).map(([label, value]) => [label, round(value)])) };
}

const [originX, planOriginZ] = PROFILE.center;
const originZ = -planOriginZ;
const bearing = point => Math.atan2(point.x - originX, point.z - originZ);
const radius = point => Math.hypot(point.x - originX, point.z - originZ);
const roomward = point => wallRadius(bearing(point)) - radius(point);

function forEachTriangle(parts, visit) {
  for (const geometry of parts) {
    const positions = geometry.getAttribute('position'), indices = geometry.getIndex();
    const triangle = Array.from({ length: 3 }, () => new THREE.Vector3());
    for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
      for (let j = 0; j < 3; j++) triangle[j].fromBufferAttribute(positions, indices?.getX(i + j) ?? i + j);
      visit(...triangle);
    }
  }
}

function barycentricSamples(a, b, c, divisions, sample, visit) {
  for (let i = 0; i <= divisions; i++) for (let j = 0; j <= divisions - i; j++) {
    sample.copy(a).multiplyScalar(1 - (i + j) / divisions).addScaledVector(b, i / divisions).addScaledVector(c, j / divisions);
    visit(sample);
  }
}

function assertProjection(label, projectionM) {
  assert.ok(Number.isFinite(projectionM) && projectionM * 1000 <= projectionLimitMm,
    `${label}: ${mm(projectionM)} mm exceeds ${projectionLimitMm} mm or has no samples`);
}

function measureWest(model) {
  const sample = new THREE.Vector3(), cut = new THREE.Vector3();
  let maximum = -Infinity;
  const sections = westSectionHeightsM.map(heightM => ({ heightM, intersections: 0, maximum: -Infinity }));
  forEachTriangle(model.mesh(westName), (a, b, c) => {
    barycentricSamples(a, b, c, 4, sample, point => { maximum = Math.max(maximum, roomward(point)); });
    for (const section of sections) for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      const { heightM } = section;
      if ((from.y < heightM) === (to.y < heightM)) continue;
      cut.copy(from).lerp(to, (heightM - from.y) / (to.y - from.y));
      section.intersections++;
      section.maximum = Math.max(section.maximum, roomward(cut));
    }
  });
  assertProjection('Native West cassette against inherited profile', maximum);
  for (const { heightM, maximum } of sections) assertProjection(`Native West section at ${heightM} m`, maximum);
  return { mesh: westName, datum: 'Inherited wall profile', triangleSamplingDivisions: 4, maximumProjectionMm: mm(maximum),
    sections: sections.map(({ heightM, intersections, maximum }) => ({ heightM, edgeIntersections: intersections, maximumProjectionMm: mm(maximum) })) };
}

function shellRayProbe(parts) {
  // Index the native triangles by elevation and bearing to avoid a full mesh scan for every sample.
  const bins = new Map();
  const yBin = height => Math.floor(height / 0.025);
  const bearingBin = angle => Math.floor((angle + Math.PI) / 0.020);
  const columns = bearingBin(Math.PI) + 1;
  forEachTriangle(parts, (a, b, c) => {
    const triangle = [a.clone(), b.clone(), c.clone()];
    const angles = triangle.map(bearing);
    let low = Math.min(...angles), high = Math.max(...angles);
    if (high - low > Math.PI) [low, high] = [-Math.PI, Math.PI];
    for (let y = yBin(Math.min(a.y, b.y, c.y)); y <= yBin(Math.max(a.y, b.y, c.y)); y++) {
      for (let column = bearingBin(low); column <= bearingBin(high); column++) {
        const key = y * columns + column;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(triangle);
      }
    }
  });
  const cast = new THREE.Ray(), hit = new THREE.Vector3();
  return (point, angle, pointRadius) => {
    cast.origin.set(originX, point.y, originZ);
    cast.direction.set((point.x - originX) / pointRadius, 0, (point.z - originZ) / pointRadius);
    let nearest = Infinity;
    for (const [a, b, c] of bins.get(yBin(point.y) * columns + bearingBin(angle)) ?? []) {
      if (cast.intersectTriangle(a, b, c, true, hit)) nearest = Math.min(nearest, hit.distanceTo(cast.origin));
    }
    return nearest;
  };
}

function measurePerspex(model) {
  const scene = new THREE.Scene(), native = new THREE.Group();
  const shell = model.mesh(shellName);
  const material = new THREE.MeshBasicMaterial();
  for (const geometry of shell) native.add(new THREE.Mesh(geometry, material));
  scene.add(native);
  const wall = createWallWater(THREE, scene, { wallRoot: native });
  const shellAt = shellRayProbe(shell);
  const divisions = 4, sample = new THREE.Vector3();
  const panels = {};
  for (const panel of wall.group.children) {
    const mount = panel.children[0]?.userData.mount;
    const names = panel.children.map(mesh => mesh.userData.layer).sort();
    assert.deepEqual(names, ['blue', 'clear', 'clouded'], `Missing layered Perspex at ${mount}`);
    let shellMax = -Infinity, datumMax = -Infinity, samples = 0, misses = 0;
    forEachTriangle(panel.children.map(mesh => mesh.geometry), (a, b, c) => {
      barycentricSamples(a, b, c, divisions, sample, point => {
        const angle = bearing(point), pointRadius = radius(point);
        const shellRadius = shellAt(point, angle, pointRadius);
        if (Number.isFinite(shellRadius)) shellMax = Math.max(shellMax, shellRadius - pointRadius);
        else misses++;
        datumMax = Math.max(datumMax, wallRadius(angle) - pointRadius);
        samples++;
      });
    });
    assert.equal(misses, 0, `${mount} has ${misses} samples without a fitted-shell ray hit`);
    assertProjection(`${mount} Perspex against the native shell`, shellMax);
    assertProjection(`${mount} Perspex against the inherited profile`, datumMax);
    panels[mount] = { maximumFromNativeShellMm: mm(shellMax), maximumFromInheritedDatumMm: mm(datumMax), samples, misses };
  }
  assert.deepEqual(Object.keys(panels).sort(), ['E01', 'E02', 'W01', 'West']);
  wall.dispose();
  material.dispose();
  return { shell: shellName, triangleSamplingDivisions: divisions, panels };
}

const [model, filmBytes, entranceReceipt, westReceipt, perspexReceipt] = await Promise.all([
  packedModel(), readDist(filmName), readJson('../dist/evidence/entrance_clearance.json'),
  readJson('./west-light/section-receipt.json'), readJson('./room-water/fit.json'),
]);
const film = measureFilm(filmBytes);
const picture = measurePicture(model, film);
const entrance = measureEntrance(model);
const west = measureWest(model);
const perspex = measurePerspex(model);
console.log(JSON.stringify({
  status: 'pass',
  scope: 'Digital regression of the current web package. Venue clearances, continuous surface extrema and fabrication tolerances require separate verification.',
  inputs: { modelParts: model.names, assembledGlbSha256: model.sha256, datum: 'dist/profile.mjs', waterGeometry: 'dist/wall-water.js' },
  limits: { pictureBrief, projectionMm: projectionLimitMm, nominalDoorwayM: entranceMinimumM, ...tolerance },
  recomputed: { picture, film, entrance, west, perspex },
  storedComparisons: {
    entrance: { file: 'dist/evidence/entrance_clearance.json', doorwayM: entranceReceipt.doorway_clear_m,
      tightestTurnM: entranceReceipt.tightest_walkable_arrival_turn_m,
      freshTurnDifferenceM: round(entrance.tightestArrivalTurnM - entranceReceipt.tightest_walkable_arrival_turn_m) },
    west: { file: 'qa/west-light/section-receipt.json', sameModelSha: model.sha256 === westReceipt.exactCurrentGeometry.assembledGlbSha256,
      visibleLipToThroatByHeight: westReceipt.exactCurrentGeometry.cuts.map(cut => ({ heightM: cut.heightM, depthMm: cut.lipToThroatMm })),
      historicalBackingGapMm: westReceipt.comparison.historicalAgyBlenderSection.minimumBackingGapMm },
    perspex: { file: 'qa/room-water/fit.json', sameModelSha: model.sha256 === perspexReceipt.source.sha256,
      maximumFromNativeShellMm: perspexReceipt.maximumRoomwardFromNativeShellMm,
      maximumFromInheritedDatumMm: perspexReceipt.maximumRoomwardFromReviewDatumMm },
  },
}, null, 2));
