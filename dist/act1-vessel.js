/**
 * One illustrative vessel registered to the existing rear picture and basin.
 * The approved front picture and video have no references in this module.
 */
const length = .340;
const beam = .110;
const basinEntryX = 3.118;
const berth = Object.freeze([4.86, .865, -6.86]);
const shoreDatum = .860;
const seamX = 4.47;
const picture = Object.freeze({left:3.11,right:5.65,bottom:1.245,top:1.735,z:-7.216,waterV:.724});
const extensionStart = 60;
const extensionEnd = 64.8;
const rearKeys = [{second:38,distance:-.77,speed:.002}, {second:54,distance:-.72,speed:.008},
  {second:60,distance:-.61,speed:.034}, {second:64,distance:-.29,speed:.112},
  {second:66,distance:0,speed:.22}, {second:67.2,distance:.21,speed:.066},
  {second:70,distance:.34,speed:.008}, {second:83,distance:berth[0]-seamX,speed:0}];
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
  rear: Object.freeze({entryX:seamX, basinEntryX, berth, berthSecond:83, orientation:'+X', bay:'E'}),
  rearPicture: picture,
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

function interpolateRoute(second, keys=ACT1_VESSEL_SCORE.keys) {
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

/** Archived optical chart, retained for its original separate comparison witness. */
function sampleArchivedVessel(showSeconds) {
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

/** Picture, near-edge projection and relief use one signed coordinate, in metres. */
export function sampleAct1Vessel(showSeconds) {
  const second = Number.isFinite(showSeconds) ? Math.max(0,showSeconds) : 0;
  const {distance,speed} = interpolateRoute(second,rearKeys);
  const pictureFraction = clamp(.5-distance/length);
  const reliefFraction = 1-pictureFraction;
  const alpha = smooth(second-37)*(1-smooth((second-185)/5));
  const scale = .36+.64*smooth((second-42)/22.7);
  const exitWeight = smooth((second-extensionStart)/.65);
  const intoRelief = smooth((second-extensionStart-.55)/(extensionEnd-extensionStart-.55));
  const advanceDepth = smooth((second-extensionStart)/2.45);
  const waterline = picture.top-(picture.top-picture.bottom)*picture.waterV;
  const x = seamX+distance;
  return {
    second,frame:1+Math.round(second*30),distance,speed,alpha,pictureFraction,reliefFraction,
    stage: alpha<=.002 ? 'inactive' : second>=83 ? 'berthed' : reliefFraction===1 ? 'rear entry'
      : reliefFraction>0 ? 'transfer' : second>=extensionStart ? 'picture extension' : 'rear picture approach',
    rearPosition:[x,berth[1],berth[2]],
    picture:{u:(x-picture.left)/(picture.right-picture.left),v:picture.waterV,scale,weight:1-exitWeight},
    extension:{position:[x,waterline+(berth[1]-waterline)*intoRelief,picture.z+(berth[2]-picture.z)*advanceDepth],
      weight:exitWeight,depthScale:.025+.975*intoRelief},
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
    update() {}, drawRearPicture() {}, dispose() {},
    status() { return {available:false, rearVisible:false, rearPictureVisible:false, normalFrontOverlay:false, reason}; },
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

/** Bake the textured rear-picture silhouette directly from the measured hull meshes once. */
function pictureSilhouette(THREE, native) {
  if (typeof document === 'undefined') return null;
  const origin=native.getWorldPosition(new THREE.Vector3());
  const points=[];
  native.traverse(mesh=>{
    const local=mesh.geometry?.attributes.position;
    if (!mesh.isMesh || !local) return;
    const index=mesh.geometry.index;
    const mapped=Array.from({length:local.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(local,i)
      .applyMatrix4(mesh.matrixWorld).sub(origin));
    const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    const normal=new THREE.Vector3(), along=new THREE.Vector3(), across=new THREE.Vector3();
    const face=offset=>mapped[index?index.getX(offset):offset];
    for(let i=0;i+2<(index?.count??local.count);i+=3){
      const a=face(i),b=face(i+1),c=face(i+2);
      normal.crossVectors(along.subVectors(b,a),across.subVectors(c,a)).normalize();
      if(normal.z<-.001&&material.side!==THREE.DoubleSide) continue;
      const strength=.68+.32*Math.max(0,normal.y*.78+normal.z*.6);
      const color=(material.color?.clone()??new THREE.Color('#657684')).multiplyScalar(strength);
      if(material.emissive) color.lerp(material.emissive,Math.min(.4,(material.emissiveIntensity??1)*.13));
      points.push({vertices:[a,b,c],depth:(a.z+b.z+c.z)/3,color:'#'+color.getHexString()});
    }
  });
  if(!points.length) return null;
  const bounds=new THREE.Box3().setFromPoints(points.flatMap(face=>face.vertices));
  const density=1400;
  const canvas=document.createElement('canvas');
  canvas.dataset.act1Vessel='rear-native-hull';
  canvas.width=Math.ceil((bounds.max.x-bounds.min.x)*density)+4;
  canvas.height=Math.ceil((bounds.max.y-bounds.min.y)*density)+4;
  const ctx=canvas.getContext('2d');
  if(!ctx) return null;
  for(const {vertices,color} of points.sort((a,b)=>a.depth-b.depth)){
    ctx.beginPath();
    vertices.forEach((v,index)=>{
      const x=(v.x-bounds.min.x)*density+2,y=(bounds.max.y-v.y)*density+2;
      if(index===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    });
    ctx.closePath();
    ctx.strokeStyle=ctx.fillStyle=color;
    ctx.lineWidth=.7;
    ctx.stroke();
    ctx.fill();
  }
  return {canvas,density,minX:bounds.min.x-2/density,maxY:bounds.max.y+2/density,parts:ACT1_VESSEL_SCORE.parts};
}

/** Analytic clearance lane. Uses the fitted waterline beam and a whole-floe radius. */
export function act1BrashClearance(pose, floe) {
  const roomAtBeam=berth[2]+beam/2+floe.radius+.008;
  const separation=Math.abs(pose.rearPosition[0]-floe.restX);
  const hullExtent=length/2+floe.radius;
  const pressure=1-smooth((separation-hullExtent)/.105);
  const engaged=smooth((pose.second-63.22)/.72)*(1-smooth((pose.second-190)/3));
  return floe.restZ+Math.max(0,roomAtBeam-floe.restZ)*pressure*engaged;
}

function basinFloes(THREE, root) {
  const result=[];
  root.traverse(node=>{
    if(!node.isMesh||!/^Act1_Brash_Ice_\d\d$/.test(node.userData.name??node.name))return;
    const centre=node.getWorldPosition(new THREE.Vector3());
    if(!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    const sphere=node.geometry.boundingSphere;
    const scale=node.getWorldScale(new THREE.Vector3());
    result.push({node,restX:centre.x,restZ:centre.z,z:centre.z,
      radius:(sphere.radius+sphere.center.length())*Math.max(scale.x,scale.y,scale.z)});
  });
  return result;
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
  const sprite=pictureSilhouette(THREE,native);
  const projection=native.clone(true);
  projection.name='Act 1 • rear picture waterline extension';
  projection.visible=false;
  projection.userData.reviewSource='Act 1 illustrative rear-only projection';
  native.parent.add(projection);
  const cut = new THREE.Plane(new THREE.Vector3(1,0,0),-seamX);
  const reverseCut = new THREE.Plane(new THREE.Vector3(-1,0,0),seamX);
  let parts, projectedParts;
  try {
    parts = installClipping(native,cut);
    projectedParts = installClipping(projection,reverseCut);
  } catch (error) {
    parts?.dispose();
    projection.removeFromParent();
    return unavailable(error.message);
  }
  const centre = new THREE.Vector3();
  const floes=basinFloes(THREE,root);
  const fullScale=projection.scale.clone();
  let disposed = false;
  let visible = initial.visible;
  let pictureVisible = false;
  let pose = sampleAct1Vessel(0);

  function moveFloes(enabled){
    for(const floe of floes){
      const z=enabled?act1BrashClearance(pose,floe):floe.restZ;
      if(Math.abs(z-floe.z)<.00002)continue;
      const node=floe.node;
      node.getWorldPosition(centre);
      centre.z=z;
      node.position.copy(node.parent.worldToLocal(centre));
      floe.z=z;
    }
  }

  function update(showSeconds, {enabled=true} = {}) {
    if (disposed) return;
    pose = sampleAct1Vessel(showSeconds);
    const showing=enabled && pose.alpha > .002;
    visible = Boolean(showing && pose.reliefFraction > .0001);
    pictureVisible=Boolean(showing&&sprite&&pose.picture.weight>.002);
    native.visible = visible;
    if (visible) {
      centre.fromArray(pose.rearPosition);
      native.position.copy(native.parent.worldToLocal(centre));
      parts.weight(pose.alpha);
    }
    projection.visible=Boolean(showing&&pose.pictureFraction>.0001&&pose.extension.weight>.002);
    if(projection.visible){
      projection.position.copy(projection.parent.worldToLocal(centre.fromArray(pose.extension.position)));
      projection.scale.set(fullScale.x*pose.picture.scale,fullScale.y*pose.picture.scale,
        fullScale.z*pose.picture.scale*pose.extension.depthScale);
      projectedParts.weight(pose.alpha*pose.extension.weight);
    }
    moveFloes(enabled);
    return pose;
  }

  function drawRearPicture(ctx,width,height){
    if(!pictureVisible||!ctx)return false;
    const {u,v,scale,weight}=pose.picture;
    const horizontal=width/(picture.right-picture.left)*scale;
    const vertical=height/(picture.top-picture.bottom)*scale;
    ctx.save();
    ctx.globalAlpha*=pose.alpha*weight;
    ctx.drawImage(sprite.canvas,width*u+sprite.minX*horizontal,height*v-sprite.maxY*vertical,
      sprite.canvas.width/sprite.density*horizontal,sprite.canvas.height/sprite.density*vertical);
    ctx.restore();
    return true;
  }

  function status() {
    return {
      ...pose, available:true, rearVisible:visible, rearPictureVisible:pictureVisible,
      rearExtensionVisible:projection.visible, normalFrontOverlay:false,
      // Original recorder field aliases. Both fractions now belong to the rear display.
      frontFraction:pose.pictureFraction,rearFraction:pose.reliefFraction,
      brashDisplaced:floes.filter(floe=>floe.z-floe.restZ>.0002).length,
      classification:ACT1_VESSEL_SCORE.classification,
      approvedFilmRelation:ACT1_VESSEL_SCORE.approvedFilmRelation,
      exactPartCount:ACT1_VESSEL_SCORE.parts,
    };
  }

  return {
    update, drawRearPicture, status,
    async prepareShaders(renderer, camera, scene) {
      // Each layer can first appear in the middle of a timed cue. Compile both
      // clipping and blend variants before the room exposes its show controls.
      for (const [group, materials] of [[native,parts],[projection,projectedParts]]) {
        try {
          for (const weight of [1,.5]) {
            materials.weight(weight);
            await renderer.compileAsync(group,camera,scene);
          }
        } finally {
          materials.weight(1);
        }
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      native.position.copy(initial.position);
      native.visible = initial.visible;
      visible = initial.visible;
      pictureVisible=false;
      moveFloes(false);
      projection.removeFromParent();
      parts.dispose();
      projectedParts.dispose();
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
      const pose = sampleArchivedVessel(showSeconds);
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
