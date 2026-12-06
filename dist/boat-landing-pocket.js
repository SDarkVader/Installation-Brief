const BASIN_NAME = 'Act1_Water_Basin';
const FRONT_Z = -6.920;
const FLOOR_Y = .300;
const COLLAR = .002;
const WALL_THICKNESS = .001;
const EPSILON = .000002;

function corners({ left, right, back, front }, y) {
  return [[left, y, front], [right, y, front], [right, y, back], [left, y, back]];
}

function outsideBox(box, reserved) {
  const inner = { low: box.low.map((value, axis) => Math.max(value, reserved.low[axis])),
    high: box.high.map((value, axis) => Math.min(value, reserved.high[axis])) };
  if (inner.low.some((value, axis) => value >= inner.high[axis])) return null;
  const remaining = { low: [...box.low], high: [...box.high] };
  const pieces = [];
  for (const axis of [2, 0, 1]) {
    if (remaining.low[axis] < inner.low[axis]) {
      const high = [...remaining.high];
      high[axis] = inner.low[axis];
      pieces.push({ low: [...remaining.low], high });
      remaining.low[axis] = inner.low[axis];
    }
    if (remaining.high[axis] > inner.high[axis]) {
      const low = [...remaining.low];
      low[axis] = inner.high[axis];
      pieces.push({ low, high: [...remaining.high] });
      remaining.high[axis] = inner.high[axis];
    }
  }
  return pieces;
}

function planCabinetFrame(THREE, mesh, reserved) {
  const original = mesh?.geometry;
  const position = original?.getAttribute('position');
  const normal = original?.getAttribute('normal');
  const uv = original?.getAttribute('uv');
  const index = original?.getIndex();
  if (!position || !normal || !uv || !index || position.count !== 144 || index.count !== 216) {
    throw new Error('The reviewed six-member cabinet frame is missing.');
  }
  const origin = mesh.getWorldPosition(new THREE.Vector3()).toArray();
  const rotation = mesh.getWorldQuaternion(new THREE.Quaternion());
  const scale = mesh.getWorldScale(new THREE.Vector3());
  if (Math.hypot(rotation.x, rotation.y, rotation.z) > EPSILON || scale.distanceTo(new THREE.Vector3(1, 1, 1)) > EPSILON) {
    throw new Error(`${mesh.name} has a different world alignment.`);
  }
  const localCavity = { low: reserved.low.map((value, axis) => value - origin[axis]),
    high: reserved.high.map((value, axis) => value - origin[axis]) };
  const positions = [];
  const normals = [];
  const uvs = [];
  let originalMembers = 0;
  let cutMembers = 0;
  let loweredMembers = 0;
  for (let first = 0; first < index.count; first += 36) {
    const vertices = Array.from({ length: 36 }, (_, i) => index.getX(first + i));
    if (new Set(vertices).size !== 24) throw new Error(`${mesh.name} no longer has six independent box members.`);
    const coordinate = (axis, vertex) => position.getComponent(vertex, axis);
    const bands = [0, 1, 2].map(axis => [...new Set(vertices.map(vertex => coordinate(axis, vertex)))].sort((a, b) => a - b));
    if (bands.some(band => band.length !== 2)) throw new Error(`${mesh.name} member is no longer rectangular.`);
    const box = { low: bands.map(band => band[0]), high: bands.map(band => band[1]) };
    const pieces = outsideBox(box, localCavity);
    if (pieces === null) originalMembers++;
    else if (pieces.length) cutMembers++;
    else {
      // The old concealed upper cross-member fits directly below the new tray.
      const shift = localCavity.low[1] - .002 - box.high[1];
      const low = [box.low[0], box.low[1] + shift, box.low[2]];
      const high = [box.high[0], box.high[1] + shift, box.high[2]];
      if (low[1] + origin[1] <= 0) throw new Error(`${mesh.name} cross-member cannot clear the room floor.`);
      pieces.push({ low, high });
      loweredMembers++;
    }
    for (const piece of pieces ?? [box]) {
      for (const vertex of vertices) {
        for (let axis = 0; axis < 3; axis++) {
          positions.push(coordinate(axis, vertex) === box.low[axis] ? piece.low[axis] : piece.high[axis]);
        }
        normals.push(normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex));
        uvs.push(uv.getX(vertex), uv.getY(vertex));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = `${mesh.name} · under-tray framing`;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { mesh, geometry, proof: Object.freeze({ name: mesh.name, originalMembers, cutMembers, loweredMembers }) };
}

/** Replace the native flat basin bed beneath the ice with a closed recessed tray. */
export function fitLandingPocket(THREE, { root, layout }) {
  const basin = root.getObjectByName(BASIN_NAME);
  if (!basin?.isMesh || Array.isArray(basin.material)) throw new Error('The reviewed landing basin mesh is missing.');
  if (basin.userData.landingPocket) return basin.userData.landingPocket;
  const original = basin.geometry;
  const points = original.getAttribute('position');
  const normals = original.getAttribute('normal');
  const indices = original.getIndex();
  const routes = Object.values(layout);
  const bedY = routes[0]?.pocket.bedY;
  if (!points || !normals || !indices || routes.length !== 8 || !Number.isFinite(bedY) ||
      routes.some(({ pocket }) => pocket.floorMesh !== BASIN_NAME || Math.abs(pocket.bedY - bedY) > EPSILON)) {
    throw new Error('The landing layout and native basin bed differ.');
  }

  original.computeBoundingBox();
  const { min, max } = original.boundingBox;
  const floorThickness = bedY - min.y;
  const perimeter = { left: min.x, right: max.x, back: min.z, front: max.z };
  const cavity = { left: min.x + COLLAR, right: max.x - COLLAR, back: min.z + COLLAR, front: FRONT_Z };
  const trayOutside = { left: cavity.left - WALL_THICKNESS, right: cavity.right + WALL_THICKNESS,
    back: cavity.back - WALL_THICKNESS, front: cavity.front + WALL_THICKNESS };
  if (floorThickness <= EPSILON || FLOOR_Y <= floorThickness || FLOOR_Y >= bedY ||
      cavity.front <= cavity.back || trayOutside.front >= perimeter.front) {
    throw new Error('The recessed tray does not fit inside the reviewed basin.');
  }

  const positions = [];
  const normalValues = [];
  const cross = new THREE.Vector3();
  const edge = new THREE.Vector3();
  function quad(points, normal) {
    const [a, b, c] = points;
    cross.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    edge.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    cross.cross(edge);
    const facing = cross.x * normal[0] + cross.y * normal[1] + cross.z * normal[2];
    const order = facing > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) {
      positions.push(...points[i]);
      normalValues.push(...normal);
    }
  }

  let topTriangles = 0;
  let bottomTriangles = 0;
  let rimBottom = null;
  for (let i = 0; i < indices.count; i += 3) {
    const triangle = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
    const onPlane = y => triangle.every(index => Math.abs(points.getY(index) - y) <= EPSILON);
    const fullSpan = Math.max(...triangle.map(index => points.getX(index))) -
      Math.min(...triangle.map(index => points.getX(index))) > (max.x - min.x) - EPSILON &&
      Math.max(...triangle.map(index => points.getZ(index))) -
      Math.min(...triangle.map(index => points.getZ(index))) > (max.z - min.z) - EPSILON;
    if (fullSpan && onPlane(bedY)) {
      topTriangles++;
    } else if (fullSpan && onPlane(min.y)) {
      bottomTriangles++;
    } else {
      const elevations = triangle.map(index => points.getY(index));
      if (!onPlane(bedY) && !onPlane(min.y) && Math.max(...elevations) <= bedY + EPSILON) {
        // The stock slab underside floats one source precision unit below its
        // sides. The replacement joins the actual surviving side edges.
        rimBottom ??= Math.min(...elevations);
      }
      for (const index of triangle) {
        positions.push(points.getX(index), points.getY(index), points.getZ(index));
        normalValues.push(normals.getX(index), normals.getY(index), normals.getZ(index));
      }
    }
  }
  if (topTriangles !== 2 || bottomTriangles !== 2 || rimBottom === null || Math.abs(rimBottom - min.y) > EPSILON) {
    throw new Error('The reviewed basin base no longer matches its four flat triangles and side rims.');
  }

  const upperEdge = corners(cavity, bedY);
  const lowerEdge = corners(trayOutside, rimBottom);
  const floorTop = corners(cavity, FLOOR_Y);
  const floorBottom = corners(trayOutside, FLOOR_Y - floorThickness);
  const nativeTop = corners(perimeter, bedY);
  const nativeBottom = corners(perimeter, rimBottom);
  const innerNormals = [[0, 0, -1], [-1, 0, 0], [0, 0, 1], [1, 0, 0]];
  for (const [i, inward] of innerNormals.entries()) {
    const j = (i + 1) % 4;
    quad([nativeTop[i], nativeTop[j], upperEdge[j], upperEdge[i]], [0, 1, 0]);
    quad([nativeBottom[i], nativeBottom[j], lowerEdge[j], lowerEdge[i]], [0, -1, 0]);
    quad([upperEdge[i], upperEdge[j], floorTop[j], floorTop[i]], inward);
    quad([lowerEdge[i], lowerEdge[j], floorBottom[j], floorBottom[i]], inward.map(value => -value));
  }
  quad(floorTop, [0, 1, 0]);
  quad(floorBottom, [0, -1, 0]);

  const geometry = new THREE.BufferGeometry();
  geometry.name = 'Closed rear ice plunge well in fitted basin';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normalValues, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const reserved = { low: [trayOutside.left, FLOOR_Y - floorThickness - .004, trayOutside.back],
    high: [trayOutside.right, bedY, trayOutside.front + .002] };
  root.updateMatrixWorld(true);
  const supports = Object.keys(layout).map(bay => planCabinetFrame(THREE, root.getObjectByName(`Act1_${bay}_Frame`), reserved));
  basin.geometry = geometry;
  for (const support of supports) support.mesh.geometry = support.geometry;
  const status = Object.freeze({ fitted: true, sourceMesh: basin.name, floorY: FLOOR_Y,
    outerBottomY: FLOOR_Y - floorThickness, nativeBedY: bedY, preservedNativeTriangles: indices.count / 3 - 4,
    replacedBedTriangles: 4, trayTriangles: 36, opening: Object.freeze(cavity),
    reservedFrameSpace: Object.freeze({ low: Object.freeze(reserved.low), high: Object.freeze(reserved.high) }),
    cabinetFrames: Object.freeze(supports.map(support => support.proof)) });
  basin.userData.landingPocket = status;
  return status;
}
