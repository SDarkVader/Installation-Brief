import { LANDING_LAYOUT } from './boat-landing-layout.js';

const nativeName = 'Relief vessel aperture';
const nativeLength = .340;
const nativeBeam = .110;
const scale = .56;
const halfLength = nativeLength * scale / 2;
const halfBeam = nativeBeam * scale / 2;
const clamp = value => Math.max(0,Math.min(1,value));
const smooth = value => {
  const x=clamp(value);
  return x*x*(3-2*x);
};

function namedMesh(root, name) {
  const alias = name.replace(/ /g,'_');
  let found;
  root?.traverse(object => {
    if (found) return;
    const id = object.userData.name ?? object.name;
    if (id === name || id === alias) found = object;
  });
  return found;
}

function boardingBoard(THREE, root) {
  const hinge = new THREE.Group();
  hinge.name = 'Landing board · captive bow hinge';
  hinge.visible = false;
  const bed = new THREE.Group();
  bed.position.y = .0043; // The authored hinge and toe are underside contacts.
  const pins = [];
  const mounts = new THREE.Group();
  mounts.name = 'Landing board · fixed bow hinge shoes';
  mounts.visible=false;
  hinge.add(bed);
  root.add(hinge,mounts);

  const wood = new THREE.MeshStandardMaterial({color:'#4f3a29',roughness:.76});
  const oak = new THREE.MeshStandardMaterial({color:'#9b7952',roughness:.71});
  const oakDark = new THREE.MeshStandardMaterial({color:'#826445',roughness:.79});
  const burnished = new THREE.MeshStandardMaterial({color:'#34393b',roughness:.46,metalness:.55});
  const block = (material, x,y,z, w,h,d, name) => {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    piece.name = name;
    piece.position.set(x,y,z);
    bed.add(piece);
    return piece;
  };
  block(wood,0,-.0024,-.5,1,.0038,1,'Timber deck support');
  for (let index=0; index<6; index++) {
    block(index%2 ? oakDark : oak,0,.0003,-(index+.5)/6,.87,.002,1/6-.026,'Sealed oak deck tread');
  }
  for (const side of [-1,1]) {
    block(burnished,side*.47,-.0004,-.50,.061,.0027,.96,'Dock board edge runner');
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(.0026,.0026,.012,12),burnished);
    pivot.name = 'Captured gangway hinge pin';
    pivot.rotateZ(Math.PI/2);
    hinge.add(pivot);
    const mount = new THREE.Mesh(new THREE.BoxGeometry(.0065,.012,.022),burnished);
    mount.name = 'Bow hinge shoe';
    mount.position.set(0,-.005,.009);
    mounts.add(mount);
    pins.push({pivot,mount,side});
  }
  return {hinge,bed,pins,mounts};
}

function fittedSeat(THREE, root) {
  const seat = LANDING_LAYOUT.E?.seat;
  if (seat?.source !== 'fitted-insert') return null;
  const outline = new THREE.Shape();
  outline.moveTo(-.45,-.38);
  outline.lineTo(-.40,-.49);
  outline.lineTo(.36,-.50);
  outline.lineTo(.48,-.29);
  outline.lineTo(.49,.31);
  outline.lineTo(.36,.49);
  outline.lineTo(-.33,.46);
  outline.lineTo(-.48,.24);
  outline.closePath();
  const ice = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline,{depth:1,bevelEnabled:false}),
    new THREE.MeshStandardMaterial({color:'#70919c',roughness:.68}),
  );
  ice.name = 'Landing E · fitted ice seat';
  ice.scale.set(seat.width,seat.depth,seat.thickness);
  ice.rotateX(Math.PI/2);
  ice.position.copy(root.worldToLocal(new THREE.Vector3(seat.x,seat.y,seat.z)));
  ice.visible = false;
  root.add(ice);
  return ice;
}

/**
 * Stamp local light and foam into the existing sea shading attribute. Vertex
 * positions, normals and the global brash float transforms are not written.
 */
function basinWake(THREE, sea) {
  const mesh = sea?.mesh;
  const positions = mesh?.geometry.getAttribute('position');
  const color = mesh?.geometry.getAttribute('aSeaState');
  if (!positions || !color || color.itemSize!==4) return {
    update:()=>({available:false,vertices:0,strength:0}),
  };
  mesh.updateWorldMatrix(true,false);
  const work = new THREE.Vector3();
  const xz = new Float64Array(positions.count*2);
  for (let i=0;i<positions.count;i++) {
    work.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld);
    xz[i*2]=work.x;
    xz[i*2+1]=work.z;
  }
  let version = -1;
  let touched = [];
  const depth = .157;

  return {
    update(pose, position, intensity) {
      let dirty = false;
      // Even if the water clock is paused, each wake is added at most once.
      // When the sea recomputes itself it increments the buffer version.
      if (version === color.version) {
        for (const [index,base] of touched) color.setW(index,base);
        dirty = touched.length>0;
      }
      touched=[];
      let peak=0;
      if (position && intensity > .003) {
        const [x,,z] = position;
        const stern = z + halfLength;
        const phase = (pose.progress ?? 0)*21;
        for (let i=0;i<positions.count;i++) {
          const trail = xz[i*2+1]-stern;
          if (trail <= 0 || trail >= depth) continue;
          const across = Math.abs(xz[i*2]-x);
          if (across > .097) continue;
          const reach = trail/depth;
          const wing = halfBeam*.73+trail*.46;
          const fine = (across-wing)/.0105;
          const feather = Math.exp(-fine*fine)*smooth(trail/.008)*smooth((1-reach)/.56);
          const foam = intensity*feather*(.56+.31*Math.sin(trail*121-phase)**2);
          if (foam < .014) continue;
          const old = color.getW(i);
          color.setW(i,clamp(old + foam*(1-old)));
          touched.push([i,old]);
          peak=Math.max(peak,foam);
        }
      }
      if (dirty||touched.length) color.needsUpdate=true;
      version=color.version;
      return {available:true,vertices:touched.length,strength:intensity,peak,
        target:mesh.name,boundsStayOnNativeSea:true};
    },
  };
}

function brashClearance(THREE, root) {
  const names=new Set(Object.values(LANDING_LAYOUT).flatMap(bay=>Object.keys(bay.brash ?? {})));
  const floats=new Map();
  const point=new THREE.Vector3();
  for (const name of names) {
    const node=namedMesh(root,name);
    if (!node?.parent) continue;
    const x=node.getWorldPosition(point).x;
    const basis=node.parent.matrixWorld.elements;
    if (Math.abs(basis[0])<.01 || Math.abs(basis[1])+Math.abs(basis[2])>1e-6) continue;
    floats.set(name,{node,restLocalX:node.position.x,restWorldX:x,xScale:basis[0]});
  }
  return {
    update(route, amount) {
      const targets=route?.brash ?? {};
      const displaced=[];
      for (const [name,record] of floats) {
        const offset=Number.isFinite(targets[name]) ? (targets[name]-record.restWorldX)*amount : 0;
        record.node.position.x=record.restLocalX+offset/record.xScale;
        if (Math.abs(offset)>1e-5) displaced.push({name,offsetM:offset});
      }
      const wanted=Object.keys(targets);
      const resolved=wanted.every(name=>floats.has(name) && Number.isFinite(targets[name]));
      return {amount,mapped:wanted.length,moved:displaced,resolved,
        ready:resolved && (!wanted.length || amount>=.9999)};
    },
  };
}

function strengthFor(pose, deployment) {
  if (Number.isFinite(pose.wake)) return clamp(pose.wake)*(1-deployment);
  if (Number.isFinite(pose.speed)) return clamp(Math.abs(pose.speed)/.075)*(1-deployment);
  if (pose.phase && !['approach','reverse'].includes(pose.phase)) return 0;
  const progress = Number.isFinite(pose.progress) ? pose.progress : 0;
  return smooth(progress/.12)*(1-smooth((progress-.75)/.24))*(1-deployment);
}

/**
 * Route one already-authored eight-part vessel. The motion controller owns the
 * world path and its timing. Call after the sea update to combine their color.
 */
export function createBoatLandingVessel(THREE,{root,sea}) {
  const native = namedMesh(root,nativeName);
  let count=0;
  native?.traverse(object=>{ if(object.isMesh) count++; });
  if (!native?.parent || !namedMesh(native,'Rear Hull')?.isMesh || count!==8) {
    return {
      update() {},
      status:()=>({available:false,active:false,reason:'The exact eight-part rear vessel is unavailable.'}),
    };
  }
  const worldY = new THREE.Vector3(0,1,0);
  const worldX = new THREE.Vector3(1,0,0);
  const bowHeading = new THREE.Quaternion().setFromAxisAngle(worldY,Math.PI/2);
  const work = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion();
  const boardRotation = new THREE.Quaternion();
  const {hinge,bed,pins,mounts} = boardingBoard(THREE,root);
  const seatInsert = fittedSeat(THREE,root);
  const wake = basinWake(THREE,sea);
  const brash = brashClearance(THREE,root);
  const idle = {available:true,active:false,vessel:nativeName,meshCount:count,uniformScale:scale,
    heading:[0,0,-1],length:nativeLength*scale,beam:nativeBeam*scale};
  let report = {...idle};
  native.visible=false;

  function update(pose) {
    const pick=LANDING_LAYOUT[pose?.bay];
    const position=pose?.position;
    if (!pose?.active || !pick || !Array.isArray(position) || position.length!==3 || !position.every(Number.isFinite)) {
      native.visible=false;
      hinge.visible=mounts.visible=false;
      if (seatInsert) seatInsert.visible=false;
      report={...idle,visible:false,board:{visible:false},wake:wake.update({},null,0),brash:brash.update(null,0)};
      return;
    }

    const resting=['ready','lowering-ice','restore-ice','rest'].includes(pose.phase);
    const clearance=clamp(Number.isFinite(pose.brashClear) ? pose.brashClear : Number(!resting));
    const floes=brash.update(pick,clearance);
    const startPose = Math.abs(position[2]-pick.startZ)<1e-6;
    const certifiedRest = startPose && pick.safeInitialHullDuringLowering===true && floes.resolved;
    const earlyHullClear = certifiedRest || pick.safeInitialHullDuringLowering !== false ||
      !resting && (pose.progress > 0 || pose.phase==='approach');
    native.visible = certifiedRest || (floes.ready && earlyHullClear && !['restore-ice','rest'].includes(pose.phase));
    native.scale.setScalar(scale);
    native.position.copy(native.parent.worldToLocal(work.fromArray(position)));
    native.quaternion.copy(native.parent.getWorldQuaternion(parentRotation).invert()).multiply(bowHeading);
    const [x,y,z] = position;
    const board=pick.board;
    const deployment=clamp(Number.isFinite(pose.board) ? pose.board : 0);
    mounts.visible=Boolean(native.visible && board);
    hinge.visible=mounts.visible && deployment > .001;
    if (seatInsert) seatInsert.visible=pose.bay==='E' && (hinge.visible ||
      ['lowering-ice','approach','paused','reverse'].includes(pose.phase));
    let deployed={visible:false,amount:deployment};
    const seat=pick.seat;
    const origin=mounts.visible ? [x,y+board.y-pick.y,z-halfLength-board.gap] : null;
    if (origin) {
      mounts.position.copy(root.worldToLocal(work.fromArray(origin)));
      mounts.quaternion.copy(root.getWorldQuaternion(parentRotation).invert());
      for (const {pivot,mount,side} of pins) pivot.position.x=mount.position.x=side*board.width*.29;
    }
    if (hinge.visible) {
      const distance=Math.hypot(board.length,board.rise);
      const heading=Math.atan2(board.rise,board.length);
      const stowedAngle=Math.PI*.55;
      const angle=stowedAngle + (heading-stowedAngle)*deployment;
      hinge.position.copy(root.worldToLocal(work.fromArray(origin)));
      boardRotation.setFromAxisAngle(worldX,angle);
      hinge.quaternion.copy(root.getWorldQuaternion(parentRotation).invert()).multiply(boardRotation);
      bed.scale.set(board.width,1,distance);
      const toe=[x,origin[1]+distance*Math.sin(angle),origin[2]-distance*Math.cos(angle)];
      deployed={visible:true,amount:deployment,hinge:origin,toe,
        width:board.width,length:distance,angleDeg:angle*180/Math.PI,seatId:board.seatId,
        toeGapM:seat ? Math.hypot(toe[0]-seat.x,toe[1]-seat.y,toe[2]-seat.z) : null};

    }
    report={...idle,active:true,visible:native.visible,bay:pose.bay,phase:pose.phase,progress:pose.progress,
      position:native.getWorldPosition(work).toArray(),
      bow:[x,y,z-halfLength],stern:[x,y,z+halfLength],board:deployed,
      seat:seat ? {id:seat.id,source:seat.source,position:[seat.x,seat.y,seat.z],
        fittedInsertVisible:pose.bay==='E' && Boolean(seatInsert?.visible)} : null,
      wake:wake.update(pose,native.visible ? position : null,native.visible ? strengthFor(pose,deployment) : 0),
      brash:floes, earlyHullClear, certifiedRest};
  }

  return {update,status:()=>structuredClone(report)};
}
