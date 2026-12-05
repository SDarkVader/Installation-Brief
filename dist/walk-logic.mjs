import {PROFILE} from './profile.mjs';
const chord=6.84,rise=1.25,apex=.92,curveR=chord**2/(8*rise)+rise/2,half=Math.asin(chord/(2*curveR));
export const SCREEN={chord,rise,apex,curveR,half,zCenter:apex+curveR};
export const ROOM={w:8,depth:8,ceiling:3.12,center:[4,4],radius:3.94,island:[4,3.85,1.05],screen:[4,.89,curveR,half,1.38],entry:[1.94,6.81],rects:[[2.30,6.65,3.40,.78],[.55,4.26,.62,.97],[6.82,3.07,.50,1.17]]};
export const VISITORS=[[5.4,3.85],[4.7,5.06],[3.3,5.06],[2.6,3.85],[3.3,2.64],[4.7,2.64],[4.5,6.09],[5.96,5.92],[5.13,5.86],[1.39,4.84],[6.48,3.49],[2.3,2.05],[5.43,2.04],[2.65,5.81],[6.43,4.64]];
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function wallRadius(a){const f=(((a+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*PROFILE.samples,k=Math.floor(f),r=PROFILE.profileRadii;return r[k]+(r[(k+1)%r.length]-r[k])*(f-k);}
export const onArc=(a,r=ROOM.radius)=>{const v=wallRadius(a)+(r-ROOM.radius);return [ROOM.center[0]+Math.sin(a)*v,ROOM.center[1]-Math.cos(a)*v];};
export function insideWall(x,z,inset=.12){const r=Math.hypot(x-4,z-4),a=Math.atan2(x-4,4-z);return r<=wallRadius(a)-inset;}
export function wallClear(x,z,inset=0){
 if(!insideWall(x,z,0))return -1;let out=Infinity;
 for(let i=0;i<PROFILE.floorPolygon.length;i++){
  const a=PROFILE.floorPolygon[i],b=PROFILE.floorPolygon[(i+1)%PROFILE.floorPolygon.length],dx=b[0]-a[0],dz=b[1]-a[1],q=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);
  out=Math.min(out,Math.hypot(x-a[0]-q*dx,z-a[1]-q*dz));
 }
 return out-inset;
}

export const onScreen=(a,r=SCREEN.curveR)=>[4+Math.sin(a)*r,SCREEN.zCenter-Math.cos(a)*r];
export const CIRCUIT={inner:1.38,centerline:2.07,outer:2.76};
export function rectDistance(x,z,[a,b,w,d]){return Math.hypot(x-clamp(x,a,a+w),z-clamp(z,b,b+d));}
export function allowed(x,z,withCrowd=false,body=.25){
 // Clearance is measured to the faceted profile, not guessed from radial angle.
 const angle=Math.atan2(x-4,4-z),radial=Math.hypot(x-4,z-4);
 if(radial>wallRadius(angle)-body-.12)return false;
 if(radial+body+.22>PROFILE.minRadiusM&&wallClear(x,z,.11)<body)return false;
 const [a,b,r]=ROOM.island;if(Math.hypot(x-a,z-b)<r+body)return false;
 if(ROOM.rects.some(r=>rectDistance(x,z,r)<body))return false;
 const [,,screenR,half]=ROOM.screen,theta=Math.atan2(x-4,SCREEN.zCenter-z),near=onScreen(clamp(theta,-half,half),screenR);
 if(Math.hypot(x-near[0],z-near[1])<body+.06)return false;
 if(withCrowd&&VISITORS.some(([a,b])=>Math.hypot(x-a,z-b)<body+.24))return false;
 return true;
}
export function step(pos,dx,dz,crowd=false){
 const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.07));let [x,z]=pos;
 for(let i=0;i<n;i++){if(allowed(x+dx/n,z,crowd))x+=dx/n;if(allowed(x,z+dz/n,crowd))z+=dz/n;}
 return [x,z];
}
export const heading=(yaw)=>((Math.round(-yaw*180/Math.PI)%360)+360)%360;
export const toScreen=(x,z)=>Math.atan2(x-4,z-SCREEN.apex);
