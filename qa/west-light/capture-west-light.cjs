const { chromium }=require('playwright'),fs=require('fs'),http=require('http'),path=require('path');
const home=path.resolve(__dirname,'../../dist');
const model=Buffer.concat(['00','01'].map(i=>fs.readFileSync(path.join(home,'ant021-model.'+i+'.bin'))));
const html=String.raw`<!doctype html><meta charset="utf-8"><style>body{margin:0}</style>
<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>
<script type="module">
import * as THREE from 'three';
import {GLTFLoader} from '/vendor/GLTFLoader.js';
import {createWestLightBalance} from '/west-light-balance.js';
const scene=new THREE.Scene(),exact=new THREE.Group();
const camera=new THREE.PerspectiveCamera(46,1.5,.03,60);
camera.position.set(2.15,1.54,-2.53);
camera.lookAt(.68,1.48,-3.30);
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setSize(768,512);
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.05;
renderer.outputColorSpace=THREE.SRGBColorSpace;
scene.background=new THREE.Color(0x050a11);
scene.add(new THREE.HemisphereLight(0x9cd4ff,0x0b1624,1.05),new THREE.AmbientLight(0xcfe8ff,.48),exact);
document.body.appendChild(renderer.domElement);
const data=await (await fetch('/exact.glb')).arrayBuffer();
const model=await new GLTFLoader().parseAsync(data,'/');
model.scene.updateMatrixWorld(true);
const incoming=[];
model.scene.traverse(node=>{if(/^West[\s_.•-]+enclosed|^Fissure reveal.*West concealed/.test(node.userData.name??node.name))incoming.push(node);});
incoming.forEach(node=>exact.attach(node));
const lights=[];
for(const node of incoming){
 if(!/^Fissure reveal.*West concealed/.test(node.userData.name??node.name))continue;
 const source=new THREE.PointLight(0x42b8ff,1.45,2.1,1.6);
 source.position.set(.03,0,0);
 source.userData.baseIntensity=1.45;
 node.add(source);lights.push(source);
}
function render(){renderer.render(scene,camera);}
const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
render();
window.westProof={
 renderer:gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
 old(){lights.forEach(l=>l.intensity=1.45);render();},
 tune(){const optics=createWestLightBalance(THREE,exact,lights);this.optics=optics;optics.apply({colour:0x42b8ff,level:1});render();return optics.status();},
 off(){this.optics.apply({level:0});render();return this.optics.status();},
};
</script>`;
const server=http.createServer((req,res)=>{
 if(req.url==='/')return res.writeHead(200,{'Content-Type':'text/html'}).end(html);
 if(req.url==='/exact.glb')return res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':model.length}).end(model);
 const p=path.resolve(home,'.'+req.url);
 if(!p.startsWith(home+'/')||!fs.existsSync(p))return res.writeHead(req.url==='/favicon.ico'?204:404).end();
 return res.writeHead(200,{'Content-Type':'application/javascript'}).end(fs.readFileSync(p));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:768,height:512}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))});
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForFunction(()=>window.westProof,null,{timeout:45000,polling:250});
 async function take(name){await page.screenshot({path:path.join(__dirname,'ant021-west-tune-'+name+'.jpg'),type:'jpeg',quality:94});}
 await page.evaluate(()=>westProof.old());await take('before');
 const tuned=await page.evaluate(()=>westProof.tune());await take('after');
 const off=await page.evaluate(()=>westProof.off());await take('off');
 const renderer=await page.evaluate(()=>westProof.renderer);
 console.log(JSON.stringify({tuned,off:{sources:off.sources.length,rimDrive:off.rimDrive},renderer,errors}));
 if(tuned.sources.length!==13||tuned.vertices===0||off.rimDrive!==0||errors.length)process.exitCode=1;
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
