import { icePlanPosition } from './ice-performance.js';
import { ACT1_WATER_CAP, ACT1_WATER_RELEASES } from './act1-water-entry.js';

/** Deterministic vertical translation on the existing relief's independent cells. */

const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = value => {
  const progress = clamp01(value);
  return progress * progress * (3 - 2 * progress);
};

export function verticalCellId(bay, row, column) {
  return `${bay}-${String(row).padStart(2, '0')}-${String(column).padStart(2, '0')}`;
}

function normalizedPosition(cell, bounds) {
  const point = (value, min, max) => max > min ? (value - min) / (max - min) : .5;
  return [point(cell.column, bounds.minCol, bounds.maxCol), point(cell.row, bounds.minRow, bounds.maxRow)];
}

function positionBounds(cells) {
  return cells.reduce((bounds, { row, column }) => ({
    minRow: Math.min(bounds.minRow, row), maxRow: Math.max(bounds.maxRow, row),
    minCol: Math.min(bounds.minCol, column), maxCol: Math.max(bounds.maxCol, column),
  }), { minRow: Infinity, maxRow: -Infinity, minCol: Infinity, maxCol: -Infinity });
}

function pulse(age, { rise, hold, fall }) {
  if (age <= 0 || age >= rise + hold + fall) return 0;
  return age < rise ? smooth(age / rise) : 1 - smooth((age - rise - hold) / fall);
}

function cellPhase(cell, bounds, cue) {
  const [across, inland] = normalizedPosition(cell, bounds);
  switch (cue.pattern) {
    case 'shore': {
      const branch = .48 + .19 * Math.sin(across * 7) + .11 * Math.sin(across * 16);
      return { delay: across * .55 + inland * .2, weight: .18 + .82 * Math.exp(-((inland - branch) ** 2) / .075) };
    }
    case 'fracture': {
      const edge = .26 + across * .43 + Math.sin(across * 12) * .09;
      return { delay: across * .72 + inland * .21, weight: inland < edge ? .94 : .19 };
    }
    case 'opening': {
      const middle = Math.abs(across - .5) * 2;
      return { delay: middle * .53 + inland * .25, weight: 1 - .64 * smooth(middle) };
    }
    default:
      return { delay: 0, weight: 1 };
  }
}

function prepareCue(input) {
  const { start, height, rise = .9, hold = 1.8, fall = 2.15, stagger = 1.2,
    pattern = 'direct', priority = 0, epoch, repeat } = input;
  if (![start, height, rise, hold, fall, stagger, priority].every(Number.isFinite) ||
      rise <= 0 || fall <= 0 || hold < 0 || stagger < 0 ||
      (repeat !== undefined && (!Number.isFinite(repeat) || repeat <= rise + hold + fall + stagger))) {
    throw new RangeError(`Invalid vertical-cell cue ${input.id ?? ''}`);
  }
  return { start, height, rise, hold, fall, stagger, pattern, priority, epoch, repeat };
}

/**
 * `cells` contains the real existing pieces, with {id, bay, row, column, node} and
 * positive travel limits {up, down} in scene metres. Optional `groups` names add
 * explicit scenery clusters without merging or attaching the pieces to a carriage.
 * `applyOffset(cell, metres)` must apply an absolute vertical delta to the native rest pose.
 */
export function createVerticalCells({ cells, applyOffset, up = 0, down = 0 }) {
  if (!Array.isArray(cells) || !cells.length || typeof applyOffset !== 'function') {
    throw new TypeError('Existing cells and a vertical scene adapter are required.');
  }
  const byId = new Map();
  const byBay = new Map();
  const byGroup = new Map();
  const seenPositions = new Set();
  const nodes = new Set();
  const catalogue = cells.map(input => {
    const { bay, row, column, node, groups = [] } = input;
    const id = input.id ?? verticalCellId(bay, row, column);
    const cell = { ...input, id, up: input.up ?? up, down: input.down ?? down, offset: 0 };
    const position = verticalCellId(bay, row, column);
    if (typeof id !== 'string' || !id || typeof bay !== 'string' || !bay ||
        !Number.isInteger(row) || row < 0 || !Number.isInteger(column) || column < 0 ||
        ![cell.up, cell.down].every(limit => Number.isFinite(limit) && limit >= 0) ||
        (!cell.up && !cell.down) || byId.has(id) || seenPositions.has(position) || (node && nodes.has(node))) {
      throw new Error(`Invalid, immobile or duplicated relief piece ${id}`);
    }
    byId.set(id, cell);
    seenPositions.add(position);
    if (node) nodes.add(node);
    if (!byBay.has(bay)) byBay.set(bay, []);
    byBay.get(bay).push(cell);
    for (const group of groups) {
      if (!byGroup.has(group)) byGroup.set(group, []);
      byGroup.get(group).push(cell);
    }
    return cell;
  });
  const bayBounds = new Map([...byBay].map(([bay, members]) => [bay, positionBounds(members)]));
  const candidates = new Map();

  function resolve(target) {
    if (typeof target === 'string') {
      if (byId.has(target)) return [byId.get(target)];
      return byBay.get(target) ?? byGroup.get(target) ?? [];
    }
    if (Array.isArray(target)) return [...new Set(target.flatMap(resolve))];
    return [];
  }

  function update(clock, cues = [], field) {
    const now = clock?.elapsed ?? clock?.time ?? clock?.seconds ?? clock;
    if (!Number.isFinite(now)) throw new TypeError('Vertical cells require a finite show-clock time.');
    candidates.clear();
    const orderedCues = cues.map(input => ({ input, cue: prepareCue(input) }));
    orderedCues.sort((a,b) => a.cue.priority - b.cue.priority);
    for (const { input, cue } of orderedCues) {
      if (input.epoch !== undefined && input.epoch !== clock?.epoch) continue;
      const age = now - cue.start;
      if (age <= 0) continue;
      const moment = cue.repeat ? age % cue.repeat : age;
      if (moment >= cue.rise + cue.hold + cue.fall + cue.stagger) continue;
      const touched = resolve(input.target);
      for (const cell of touched) {
        const { delay, weight } = cellPhase(cell, bayBounds.get(cell.bay), cue);
        const gain = pulse(moment - delay * cue.stagger, cue) * weight;
        if (gain === 0) continue;
        const offset = Math.max(-cell.down, Math.min(cell.up, cue.height * gain));
        const previous = candidates.get(cell);
        // Priority only applies to overlapping pieces. The eased override fades in
        // instead of suppressing unrelated cells or snapping the old cue away.
        if (!previous) candidates.set(cell, { offset, priority: cue.priority });
        else if (cue.priority > previous.priority) {
          candidates.set(cell, { offset: previous.offset * (1 - gain) + offset * gain, priority: cue.priority });
        } else if (cue.priority === previous.priority && Math.abs(offset) > Math.abs(previous.offset)) {
          candidates.set(cell, { offset, priority: cue.priority });
        }
      }
    }
    for (const cell of catalogue) {
      const cue = candidates.get(cell);
      const timedOffset = cue?.priority >= 0 ? cue.offset : field?.(cell);
      const offset = Math.max(-cell.down, Math.min(cell.up, timedOffset ?? cue?.offset ?? 0));
      if (offset !== cell.offset) {
        applyOffset(cell, offset);
        cell.offset = offset;
      }
    }
  }

  function status() {
    return { cellCount: catalogue.length, bays: Object.fromEntries([...byBay].map(([key, values]) => [key, values.length])),
      movedCount: catalogue.filter(cell => cell.offset !== 0).length,
      offsets: catalogue.map(({ id, offset }) => [id, offset]),
      axis: 'vertical', rotation: false };
  }

  return { update, status, addresses: target => resolve(target).map(cell => cell.id) };
}

const EPSILON = 1e-7;
const COLUMNS_PER_BAY = 10;
const ROWS = 10;
const BAYS = 'ABCDEFGH';
const COLUMN_COUNT = BAYS.length * COLUMNS_PER_BAY;
const COAST_NAME = 'Act1_Stationary_Ice_Cliff';
export const AGY_ICE_TRAVEL = Object.freeze({up:.065,down:.050,waterline:.860});

/** Plane half-space clipping for both the plan and the source triangles. */
function clipAt(polygon,{nx,nz,limit}) {
  const result=[];
  for(let i=0;i<polygon.length;i++) {
    const a=polygon[i], b=polygon[(i+1)%polygon.length];
    const da=nx*a[0]+nz*a[2]-limit, db=nx*b[0]+nz*b[2]-limit;
    const keepA=da<=0, keepB=db<=0;
    if(keepA)result.push(a);
    if(keepA!==keepB){
      const t=da/(da-db);
      result.push(a.map((value,j)=>value+t*(b[j]-value)));
    }
  }
  return result;
}

function footprintEdges(polygon) {
  const edges=[];
  let area=0, sumX=0, sumZ=0;
  const ox=polygon[0][0], oz=polygon[0][2];
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i], b=polygon[(i+1)%polygon.length];
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    if(length<EPSILON)continue;
    const nx=dz/length, nz=-dx/length;
    edges.push({nx,nz,limit:nx*a[0]+nz*a[2]});
    const cross=(a[0]-ox)*(b[2]-oz)-(b[0]-ox)*(a[2]-oz);
    area+=cross;
    sumX+=(a[0]+b[0]-2*ox)*cross;
    sumZ+=(a[2]+b[2]-2*oz)*cross;
  }
  return {edges,area:area/2,center:[ox+sumX/(3*area),oz+sumZ/(3*area)]};
}

function jitter(index,salt){
  let value=(index+1)^salt;
  value=Math.imul(value^(value>>>16),2146121005);
  value=Math.imul(value^(value>>>15),2221713035);
  return ((value^(value>>>16))>>>0)/4294967296;
}

function fractureLayout(min,max,pitchX,pitchZ){
  const cells=Array.from({length:COLUMN_COUNT*ROWS},(_,index)=>{
    const row=Math.floor(index/COLUMN_COUNT), col=index%COLUMN_COUNT;
    const bay=BAYS[Math.floor(col/COLUMNS_PER_BAY)], column=col%COLUMNS_PER_BAY;
    const u=col+.5+.94*(jitter(index,0x2c84bd65)-.5);
    const v=row+.5+.94*(jitter(index,0x7e522241)-.5);
    // Coherent compression puts many small pieces in shear bands and leaves
    // larger intact plates between them. The warp tapers to the fitted bounds.
    const edgeX=Math.min(1,u/3,(COLUMN_COUNT-u)/3);
    const edgeZ=Math.sin(Math.PI*v/ROWS);
    const stretchX=(1.68*Math.sin(.42*u+.72*v)+.70*Math.sin(.68*u-.44*v))*edgeX;
    const stretchZ=(1.44*Math.sin(.64*v-.24*u)+.46*Math.sin(1.03*v+.32*u))*edgeZ;
    const x=Math.max(min.x+EPSILON,Math.min(max.x-EPSILON,min.x+(u+stretchX)*pitchX));
    const z=Math.max(min.z+EPSILON,Math.min(max.z-EPSILON,min.z+(v+stretchZ)*pitchZ));
    return {id:verticalCellId(bay,row,column),bay,row,column,col,x,z,vertices:[],normals:[],colors:[],uv:[],seam:[],
      crown:-Infinity,sourceArea:0,groups:[row<4?`${bay}:back`:row<7?`${bay}:middle`:`${bay}:front`]};
  });
  const outline=[[min.x,0,min.z],[max.x,0,min.z],[max.x,0,max.z],[min.x,0,max.z]];
  for(const cell of cells){
    let polygon=outline;
    const clipToSite=other=>{
      const nx=other.x-cell.x, nz=other.z-cell.z;
      const limit=nx*(cell.x+other.x)/2+nz*(cell.z+other.z)/2;
      polygon=clipAt(polygon,{nx,nz,limit});
    };
    for(let row=Math.max(0,cell.row-5);row<=Math.min(ROWS-1,cell.row+5);row++){
      for(let col=Math.max(0,cell.col-5);col<=Math.min(COLUMN_COUNT-1,cell.col+5);col++){
        const other=cells[row*COLUMN_COUNT+col];
        if(other!==cell)clipToSite(other);
      }
    }
    // A bisector further away than every current vertex cannot cut the cell.
    const radius2=Math.max(...polygon.map(([x,,z])=>(x-cell.x)**2+(z-cell.z)**2));
    for(const other of cells){
      if(Math.abs(other.row-cell.row)<=5 && Math.abs(other.col-cell.col)<=5)continue;
      if((other.x-cell.x)**2+(other.z-cell.z)**2 <= 4*radius2)clipToSite(other);
    }
    const {edges,area,center}=footprintEdges(polygon);
    if(area<=0 || edges.length<3)throw Error(`Invalid ice fracture footprint ${cell.id}`);
    cell.edges=edges;
    cell.planArea=area;
    cell.planCenter=center;
    cell.footprint=polygon.map(([x,,z])=>[x,z]);
    cell.bounds={x0:Math.min(...polygon.map(p=>p[0])),x1:Math.max(...polygon.map(p=>p[0])),
      z0:Math.min(...polygon.map(p=>p[2])),z1:Math.max(...polygon.map(p=>p[2]))};
  }
  return cells;
}

function toVertex(position, normal, index) {
  return [position.getX(index), position.getY(index), position.getZ(index),
    normal.getX(index), normal.getY(index), normal.getZ(index)];
}

function writeTriangle(target, a, b, c, skim = false) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const ex = c[0] - a[0], ey = c[1] - a[1], ez = c[2] - a[2];
  const area = Math.hypot(dy * ez - dz * ey, dz * ex - dx * ez, dx * ey - dy * ex) * .5;
  if (area < EPSILON ** 2) return 0;
  const tint = Array.isArray(skim) ? skim : skim ? [.58,.72,.79] : [1,1,1];
  for (const vertex of [a,b,c]) {
    const [x,y,z,nx,ny,nz] = vertex;
    const length = Math.hypot(nx,ny,nz) || 1;
    target.vertices.push(x,y,z);
    target.normals.push(nx/length,ny/length,nz/length);
    // This source uses generated Blender coordinates. Convert to a metric
    // projection that retains vertical grain on the face and depth on the shelf.
    target.uv.push((x - 3.11) * .61, (y - .84) * .86 - (z + 7.18) * .53);
    target.colors.push(...tint);
    // The surface stays intact at rest. A narrow grade on the actual cut planes
    // reveals the irregular seams without moving or removing original vertices.
    let seam=.010;
    if(!skim)for(const {nx,nz,limit} of target.edges){
      seam=Math.min(seam,Math.max(0,limit-nx*x-nz*z));
    }
    target.seam.push(seam);
  }
  return area;
}

function addSide(target,a,b,depth) {
  if(a[4]+b[4]<.3)return;
  const edge=target.edges.find(({nx,nz,limit})=>
    Math.abs(nx*a[0]+nz*a[2]-limit)<EPSILON && Math.abs(nx*b[0]+nz*b[2]-limit)<EPSILON);
  if(!edge)return;
  const normal=[edge.nx,0,edge.nz];
  const aTop=[...a.slice(0,3),...normal], bTop=[...b.slice(0,3),...normal];
  const aBottom=[a[0],a[1]-depth,a[2],...normal], bBottom=[b[0],b[1]-depth,b[2],...normal];
  writeTriangle(target,aTop,bTop,bBottom,true);
  writeTriangle(target,aTop,bBottom,aBottom,true);
}

function addSubmergedIce(cell,waterline,thickness){
  const seed=cell.row*COLUMN_COUNT+cell.col;
  const detail=salt=>jitter(seed,salt);
  const [x,z]=cell.planCenter;
  const y=waterline-.014-.009*detail(0x1a492e53);
  const rim=cell.footprint.slice().reverse().map(([px,pz],i)=>{
    const inset=.79+.13*detail(0xc02c8443+i*29);
    return [x+(px-x)*inset,y-.004*detail(0xc904f131+i*47),z+(pz-z)*inset,0,1,0];
  });
  const center=[x,y,z,0,1,0];
  const body=[.44,.64,.73].map(value=>value*(.88+.12*detail(0x2e6599b3)));
  const side=body.map(value=>value*.77);
  for(let i=0;i<rim.length;i++){
    const a=rim[i], b=rim[(i+1)%rim.length];
    writeTriangle(cell,center,a,b,body);
    const nx=(a[0]+b[0])/2-x, nz=(a[2]+b[2])/2-z;
    const aTop=[a[0],a[1],a[2],nx,0,nz], bTop=[b[0],b[1],b[2],nx,0,nz];
    const aBase=[x+(a[0]-x)*.79,a[1]-thickness,z+(a[2]-z)*.79,nx,0,nz];
    const bBase=[x+(b[0]-x)*.79,b[1]-thickness,z+(b[2]-z)*.79,nx,0,nz];
    writeTriangle(cell,aTop,bTop,bBase,side);
    writeTriangle(cell,aTop,bBase,aBase,side);
  }
  cell.crown=y;
}

function addWaterEntryCap(cell) {
  const { bottom, top, inset } = ACT1_WATER_CAP;
  const [x, z] = cell.planCenter;
  const rim = cell.footprint.slice().reverse().map(([px, pz], index) => {
    const rimHeight = top - .001 - .003 * (index % 3) / 2;
    return [x + (px - x) * inset, rimHeight, z + (pz - z) * inset];
  });
  const upper = [x, top, z, 0, 1, 0];
  const lower = [x, bottom, z, 0, -1, 0];
  const iceTop = [.91, .96, 1];
  const iceSide = [.67, .80, .89];
  for (const [index, a] of rim.entries()) {
    const b = rim[(index + 1) % rim.length];
    const aBase = [a[0], bottom, a[2]];
    const bBase = [b[0], bottom, b[2]];
    const slope = [-(b[2] - a[2]), 0, b[0] - a[0]];
    writeTriangle(cell, upper, [...a, 0, 1, 0], [...b, 0, 1, 0], iceTop);
    writeTriangle(cell, lower, [...bBase, 0, -1, 0], [...aBase, 0, -1, 0], iceSide);
    writeTriangle(cell, [...a, ...slope], [...bBase, ...slope], [...b, ...slope], iceSide);
    writeTriangle(cell, [...a, ...slope], [...aBase, ...slope], [...bBase, ...slope], iceSide);
  }
  cell.crown = top;
  cell.waterEntryCap = true;
}

function reconstructCells(geometry, shift) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const pitchX = (max.x - min.x) / COLUMN_COUNT;
  const pitchZ = (max.z - min.z) / ROWS;
  if (pitchX <= 0 || pitchZ <= 0) throw Error('The original AGY ice mesh has no horizontal extent.');
  const cells=fractureLayout(min,max,pitchX,pitchZ);
  const bins=Array.from({length:cells.length},()=>[]);
  const range=(value,floor,pitch,count)=>Math.min(count-1,Math.max(0,Math.floor((value-floor)/pitch)));
  const binRange=(x0,x1,z0,z1)=>[range(x0,min.x,pitchX,COLUMN_COUNT),range(x1,min.x,pitchX,COLUMN_COUNT),
    range(z0,min.z,pitchZ,ROWS),range(z1,min.z,pitchZ,ROWS)];
  for(const cell of cells){
    const {x0,x1,z0,z1}=cell.bounds;
    const [left,right,back,front]=binRange(x0,x1,z0,z1);
    for(let row=back;row<=front;row++)for(let col=left;col<=right;col++)bins[row*COLUMN_COUNT+col].push(cell);
  }
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), index = geometry.getIndex();
  if (!position || !normal) throw Error('The original AGY ice mesh lacks vertex positions or normals.');
  const count = index?.count ?? position.count;
  const source = i => toVertex(position,normal,index?.getX(i) ?? i);
  const candidates=new Set();
  for (let triangle=0; triangle<count; triangle+=3) {
    const corners = [source(triangle),source(triangle+1),source(triangle+2)];
    const xs=corners.map(vertex=>vertex[0]), zs=corners.map(vertex=>vertex[2]);
    const [left,right,back,front]=binRange(Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs));
    candidates.clear();
    for(let row=back;row<=front;row++)for(let col=left;col<=right;col++){
      for(const cell of bins[row*COLUMN_COUNT+col])candidates.add(cell);
    }
    for(const cell of candidates){
      let clip=corners;
      for(const edge of cell.edges){
        clip=clipAt(clip,edge);
        if(clip.length<3)break;
      }
      if (clip.length < 3) continue;
      let addedArea=0;
      for (let i=1;i<clip.length-1;i++) addedArea+=writeTriangle(cell,clip[0],clip[i],clip[i+1]);
      if (!addedArea) continue;
      cell.sourceArea+=addedArea;
      cell.crown=Math.max(cell.crown,...clip.map(vertex=>vertex[1]));
      for (let i=0;i<clip.length;i++) addSide(cell,clip[i],clip[(i+1)%clip.length],shift);
    }
  }
  return {cells, sourceTriangleCount:count/3,
    bounds:{x0:min.x,x1:max.x,y0:min.y,y1:max.y,z0:min.z,z1:max.z}, pitchX, pitchZ};
}

function iceCellMaterial(source, seamStrength, bayLight) {
  const material=source.clone();
  material.name='AGY existing glacier finish, metric projection';
  material.vertexColors=true;
  for (const channel of ['map','normalMap','roughnessMap','metalnessMap']) {
    const texture=material[channel];
    if (!texture || texture.channel===0) continue;
    const metric=texture.clone();
    metric.channel=0;
    material[channel]=metric;
  }
  material.onBeforeCompile=shader=>{
    shader.uniforms.iceSeamStrength=seamStrength;
    shader.uniforms.iceBayLight=bayLight;
    shader.vertexShader='attribute vec3 aCellGlow; attribute float aCellLightMask; attribute float aFractureDistance; varying vec3 vCellGlow; varying float vCellLightMask; varying float vFractureDistance;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvCellGlow=aCellGlow; vCellLightMask=aCellLightMask; vFractureDistance=aFractureDistance;');
    shader.fragmentShader='varying vec3 vCellGlow; varying float vCellLightMask; varying float vFractureDistance; uniform float iceSeamStrength; uniform vec3 iceBayLight;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        float seamWidth=clamp(fwidth(vFractureDistance),0.00023,0.0011);
        float seam=1.0-smoothstep(seamWidth*0.2,0.00055+seamWidth,vFractureDistance);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.38,0.62,0.74),seam*iceSeamStrength);`)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance += vCellGlow + iceBayLight * (1.0 - vCellLightMask) * (0.78 + 0.22 * abs(normal.y));');
  };
  material.customProgramCacheKey=()=> 'AGY-fracture-ice-v3';
  return material;
}

/** Replace only the stationary cliff's render mesh with pieces cut from its source triangles. */
export function connectAgyVerticalCells(THREE, root, {
  up=AGY_ICE_TRAVEL.up,down=AGY_ICE_TRAVEL.down,waterline=AGY_ICE_TRAVEL.waterline,waterEntryCaps=false,
  landingLimits={},
}={}) {
  const coast=root.getObjectByName(COAST_NAME);
  if (!coast?.isMesh || !coast.parent) throw Error(`Exact AGY source mesh ${COAST_NAME} is unavailable.`);
  if (coast.userData.verticalCellSurface) throw Error('The AGY cliff is already connected.');
  if (![up,down,waterline].every(Number.isFinite) || up<=0 || down<=0) throw Error('Invalid visual travel.');
  if (Array.isArray(coast.material)) throw Error('AGY ice material differs from the reviewed source.');
  const prepared=reconstructCells(coast.geometry,up+down);
  const group=new THREE.Group();
  group.name='AGY · independently translating ice surface';
  group.position.copy(coast.position);
  group.quaternion.copy(coast.quaternion);
  group.scale.copy(coast.scale);
  const byId=new Map();
  const bayMeshes=new Map();
  const cells=prepared.cells;
  const capIds = new Set(waterEntryCaps ? ACT1_WATER_RELEASES.map(release => release.id) : []);
  if (waterEntryCaps && (Math.abs(ACT1_WATER_CAP.datum - waterline) > EPSILON ||
      cells.filter(cell => capIds.has(cell.id) && cell.sourceArea === 0).length !== capIds.size)) {
    throw Error('Bay E water-entry caps require the reviewed native waterline and native-free footprints.');
  }
  const seamStrength={value:.34};
  for (const cell of cells) {
    cell.fromOriginal=cell.sourceArea>0;
    if (capIds.has(cell.id)) addWaterEntryCap(cell);
    else if (!cell.fromOriginal) addSubmergedIce(cell,waterline,up+down);
  }
  for (const bay of BAYS) {
    const members=cells.filter(cell=>cell.bay===bay);
    const positions=[], normals=[], uv=[], colors=[], seams=[], byVertex=[];
    for (const cell of members) {
      cell.first=positions.length/3;
      cell.size=cell.vertices.length/3;
      positions.push(...cell.vertices);
      normals.push(...cell.normals);
      uv.push(...cell.uv);
      colors.push(...cell.colors);
      seams.push(...cell.seam);
      for(let i=0;i<cell.size;i++) byVertex.push(cell.id);
      byId.set(cell.id,cell);
      delete cell.vertices;delete cell.normals;delete cell.uv;delete cell.colors;delete cell.seam;
    }
    const geometry=new THREE.BufferGeometry();
    const attr=new THREE.Float32BufferAttribute(positions,3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position',attr);
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    const glow=new THREE.Float32BufferAttribute(new Float32Array(positions.length),3);
    glow.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aCellGlow',glow);
    const lightMask=new THREE.Float32BufferAttribute(new Float32Array(positions.length/3),1);
    lightMask.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aCellLightMask',lightMask);
    geometry.setAttribute('aFractureDistance',new THREE.Float32BufferAttribute(seams,1));
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius+=up+Math.max(down,...members.map(cell=>landingLimits[cell.id]??0));
    const bayLight={value:new THREE.Color(0)};
    const mesh=new THREE.Mesh(geometry,iceCellMaterial(coast.material,seamStrength,bayLight));
    mesh.name=`AGY ice · Bay ${bay}`;
    mesh.userData.verticalIceBay=bay;
    mesh.castShadow=coast.castShadow;
    mesh.receiveShadow=coast.receiveShadow;
    group.add(mesh);
    const data={mesh,geometry,attr,glow,lightMask,rest:attr.array.slice(),byVertex,bayLight,members};
    bayMeshes.set(bay,data);
    for(const cell of members)cell.buffer=data;
  }
  coast.parent.add(group);
  coast.parent.updateMatrixWorld(true);
  coast.visible=false;
  coast.userData.verticalCellSurface=group.name;
  // Delta as one world vertical metre in this local coordinate system. Translation
  // by this vector leaves the source's world X/Z and orientation unchanged.
  const inverse=group.matrixWorld.clone().invert();
  const vertical=new THREE.Vector3(0,1,0).applyMatrix4(inverse)
    .sub(new THREE.Vector3().applyMatrix4(inverse));
  const dirty=new Set();
  const activeOffsets=new Map();
  const baseOffsets=new Map();
  let landingOffsets=new Map();
  let held=null;
  let solo=null;
  function applyOffset(cell,offset){
    const {attr,rest}=cell.buffer;
    const stop=cell.first+cell.size;
    for(let i=cell.first;i<stop;i++){
      const p=i*3;
      attr.setXYZ(i,rest[p]+vertical.x*offset,rest[p+1]+vertical.y*offset,rest[p+2]+vertical.z*offset);
    }
    dirty.add(attr);
    activeOffsets.set(cell.id,offset);
  }
  for (const cell of cells) {
    cell.fieldPosition=icePlanPosition(cell.planCenter,prepared.bounds);
  }
  const controller=createVerticalCells({cells,up,down,applyOffset(cell,offset){
    baseOffsets.set(cell.id,offset);
    if (!landingOffsets.has(cell.id)) applyOffset(cell,offset);
  }});
  function commit(){
    for(const attr of dirty) attr.needsUpdate=true;
    dirty.clear();
  }
  function update(clock,cues,field,requestedLanding){
    if (!held) {
      controller.update(clock,cues,field && (cell => field(...cell.fieldPosition)));
      const next=new Map();
      for (const [id,value] of requestedLanding ?? []) {
        const limit=landingLimits[id];
        if (byId.has(id) && Number.isFinite(value) && Number.isFinite(limit) && limit>0) {
          next.set(id,Math.max(-limit,Math.min(0,value)));
        }
      }
      for (const id of landingOffsets.keys()) {
        if (!next.has(id)) {
          const restored=baseOffsets.get(id)??0;
          if (activeOffsets.get(id)!==restored) applyOffset(byId.get(id),restored);
        }
      }
      for (const [id,value] of next) {
        if ((activeOffsets.get(id)??0)!==value) applyOffset(byId.get(id),value);
      }
      landingOffsets=next;
    }
    commit();
  }
  const lightColor=new THREE.Color();
  const cueLighting=new Map();
  function setGlow(cell,color,intensity,maskBay=false){
    const {glow,lightMask}=cell.buffer;
    if (color !== null && color !== undefined) lightColor.set(color).multiplyScalar(intensity);
    else lightColor.setRGB(0,0,0);
    const end=cell.first+cell.size;
    for(let i=cell.first;i<end;i++) {
      glow.setXYZ(i,lightColor.r,lightColor.g,lightColor.b);
      lightMask.setX(i,maskBay ? 1 : 0);
    }
    dirty.add(glow);
    dirty.add(lightMask);
  }
  function setCueLights(choices){
    const next=new Map(choices.filter(state=>byId.has(state.id)).map(state=>[state.id,state]));
    for(const id of cueLighting.keys()){
      if(next.has(id))continue;
      cueLighting.delete(id);
      if(held?.cell.id!==id)setGlow(byId.get(id),null,0);
    }
    for(const [id,light] of next){
      const prior=cueLighting.get(id);
      if(prior && prior.colour===light.colour && prior.intensity===light.intensity && prior.maskBay===light.maskBay)continue;
      cueLighting.set(id,light);
      if(held?.cell.id!==id)setGlow(byId.get(id),light.colour,light.intensity,light.maskBay);
    }
    commit();
  }
  function setOverride(id, requested){
    const selected=id ? byId.get(id) : null;
    if (id && (!selected || !requested)) return false;
    const {height=0,color=null,colour=color,intensity=.55}=requested??{};
    if(!Number.isFinite(height) || !Number.isFinite(intensity))return false;
    const originalOffset=held?.cell===selected ? held.originalOffset : activeOffsets.get(id)??0;
    if (held && held.cell!==selected){
      applyOffset(held.cell,held.originalOffset);
      const programmed=cueLighting.get(held.cell.id);
      setGlow(held.cell,programmed?.colour??null,programmed?.intensity??0,programmed?.maskBay);
      held=null;
    }
    if (selected){
      applyOffset(selected,Math.max(-down,Math.min(up,height)));
      setGlow(selected,colour,Math.max(0,Math.min(2,intensity)),Boolean(colour));
      held={cell:selected,originalOffset};
    }
    commit();
    return true;
  }
  function hitCell(hit){
    const bay=hit?.object?.userData?.verticalIceBay;
    return hit?.face && bay ? bayMeshes.get(bay).byVertex[hit.face.a] : undefined;
  }
  function focus(id){
    const cell=byId.get(id);
    if (!cell) return null;
    const [x,z]=cell.planCenter;
    const position=new THREE.Vector3(x,cell.crown,z).applyMatrix4(group.matrixWorld);
    position.y+=activeOffsets.get(id)??0;
    return { id,bay:cell.bay,row:cell.row,column:cell.column,center:position.toArray(),fromOriginal:cell.fromOriginal,
      waterEntryCap:Boolean(cell.waterEntryCap),
      planAreaM2:cell.planArea,footprint:cell.footprint };
  }
  function setSolo(id){
    const selected=id ? byId.get(id) : null;
    if (id && !selected) return false;
    solo=selected?.id??null;
    for(const [bay,{mesh,geometry,attr}] of bayMeshes){
      mesh.visible=!selected || bay===selected.bay;
      geometry.setDrawRange(selected && bay===selected.bay ? selected.first : 0,
        selected && bay===selected.bay ? selected.size : attr.count);
    }
    return true;
  }
  function status(){
    return {...controller.status(),sourceMesh:coast.name,sourceTriangleCount:prepared.sourceTriangleCount,
      clippedSourceArea:cells.reduce((area,cell)=>area+cell.sourceArea,0),
      cueLights:[...cueLighting.values()],
      originalSurfaceCells:cells.filter(cell=>cell.fromOriginal).length,
      submergedInfillCells:cells.filter(cell=>!cell.fromOriginal&&!cell.waterEntryCap).length,
      waterEntryCapIds:[...capIds],
      travelM:{up,down},waterlineM:waterline,bounds:prepared.bounds,solo,override:held?.cell.id??null,
      movedCount:cells.filter(cell=>Math.abs(activeOffsets.get(cell.id)??0)>EPSILON).length,
      cells:cells.map(cell=>({...focus(cell.id),offset:activeOffsets.get(cell.id)??0})),
      layout:'Irregular planar ice fracture tessellation',pitchM:{nominalColumn:prepared.pitchX,nominalRow:prepared.pitchZ,
        column:prepared.pitchX,row:prepared.pitchZ}};
  }
  function proof(id){
    group.updateWorldMatrix(true,false);
    const m=group.matrixWorld.elements;
    const selected=id ? [byId.get(id)].filter(Boolean) : cells;
    return selected.map(cell=>{
      const {attr,rest}=cell.buffer;
      let maxX=0,maxZ=0,minY=Infinity,maxY=-Infinity;
      for (let index=cell.first;index<cell.first+cell.size;index++) {
        const p=index*3;
        const dx=attr.array[p]-rest[p], dy=attr.array[p+1]-rest[p+1], dz=attr.array[p+2]-rest[p+2];
        const x=m[0]*dx+m[4]*dy+m[8]*dz, y=m[1]*dx+m[5]*dy+m[9]*dz, z=m[2]*dx+m[6]*dy+m[10]*dz;
        maxX=Math.max(maxX,Math.abs(x)); maxZ=Math.max(maxZ,Math.abs(z));
        minY=Math.min(minY,y); maxY=Math.max(maxY,y);
      }
      return [cell.id,maxX,minY,maxY,maxZ];
    });
  }
  function setPlanSeams(enabled){seamStrength.value=enabled ? .83 : .34;}
  function bayMotion(bay){
    const members=bayMeshes.get(bay)?.members ?? [];
    if(!members.length) return 0;
    return members.reduce((total,cell)=>total+(activeOffsets.get(cell.id)??0),0)/members.length;
  }
  function setBayLight(bay,{colour,white=0,intensity}){
    const light=bayMeshes.get(bay)?.bayLight.value;
    if(!light) return;
    light.set(colour).lerp(diffusedWhite,white).multiplyScalar(intensity);
  }
  const diffusedWhite=new THREE.Color('#fff4e5');
  return {group,update,status,addresses:controller.addresses,hitCell,focus,setSolo,setOverride,setCueLights,proof,setPlanSeams,bayMotion,setBayLight};
}
