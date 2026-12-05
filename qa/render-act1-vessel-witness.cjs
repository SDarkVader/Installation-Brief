/* Optional browser proof of the one illustrative score and original mesh.
 * Run with PLAYWRIGHT_MODULE=/path/to/playwright-core and the local root URL.
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async()=>{
  const origin=process.argv[2];
  assert(origin,'Supply the local Act 1 origin');
  const browser=await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
  });
  const out=path.join(__dirname,'act1-vessel-witness');
  await fs.mkdir(out,{recursive:true});
  try {
    const page=await browser.newPage({viewport:{width:1130,height:620}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/vessel-witness',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:
      '<style>body{font:18px system-ui;background:#142330;color:#e9f1f4;margin:24px}h1{font-size:30px;margin:0 0 22px}h2{font-size:19px}main{display:grid;grid-template-columns:1fr 1.4fr;gap:24px}canvas,video{display:block;width:100%;border-radius:5px}small{color:#bcd0d9}dt{display:inline-block;font-size:15px;color:#afd7e6}dd{display:inline-block;margin:0 0 0 8px}</style>'+
      '<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js","/utils/BufferGeometryUtils.js":"/vendor/BufferGeometryUtils.js"}}</script>'+
      '<h1>Act 1 vessel registration witness</h1><main><section><h2>Approved scenic film</h2><video id="approved" muted playsinline loop src="/media/ANT-021_Approved_Panorama_Slower_Approach.mp4"></video><p><small>Original picture, running independently.</small></p></section><section><h2>Illustrative vessel · same native geometry in both apertures</h2><canvas id="proof"></canvas><p><small>Approach chart on the left. Rear basin on the right.</small></p><p id="show"></p></section></main>',
    }));
    await page.goto(new URL('/vessel-witness',origin).href);
    await page.evaluate(async()=>{
      const THREE=await import('/vendor/three.module.min.js');
      const {GLTFLoader}=await import('/vendor/GLTFLoader.js');
      const {createAct1Vessel,createAct1VesselWitness}=await import('/act1-vessel.js');
      const responses=await Promise.all(['00','01'].map(id=>fetch('/ant021-model.'+id+'.bin')));
      if (responses.some(response=>!response.ok)) throw Error('Missing exact AGY model part');
      const chunks=await Promise.all(responses.map(response=>response.arrayBuffer()));
      const joined=await new Blob(chunks).arrayBuffer();
      const gltf=await new GLTFLoader().parseAsync(joined,location.origin+'/');
      gltf.scene.updateMatrixWorld(true);
      const numeric=createAct1Vessel(THREE,{root:gltf.scene});
      if(!numeric.status().available) throw Error(numeric.status().reason);

      const renderer=new THREE.WebGLRenderer({canvas:document.getElementById('proof'),antialias:true});
      renderer.localClippingEnabled=true;
      renderer.setPixelRatio(1);
      renderer.setSize(600,215,false);
      renderer.setClearColor('#132939');
      const scene=new THREE.Scene();
      const camera=new THREE.OrthographicCamera(-1.24,2.17,.46,-.36,.01,15);
      camera.position.set(.35,.33,2.7);
      camera.lookAt(.35,.055,0);
      scene.add(new THREE.HemisphereLight('#ddf3fc','#2d3b3b',3.2));
      const key=new THREE.DirectionalLight('#fff0c5',3.6);
      key.position.set(-.8,1.1,1.6);
      scene.add(key);
      for(const [size,x,tint] of [[1.5,-.95,'#337087'],[2.12,1.26,'#488ba2']]) {
        const basin=new THREE.Mesh(
          new THREE.BoxGeometry(size,.025,.35),
          new THREE.MeshStandardMaterial({color:tint,metalness:.14,roughness:.60}));
        basin.position.set(x,-.075,0);
        scene.add(basin);
      }
      const witness=createAct1VesselWitness(THREE,{root:gltf.scene,witnessScene:scene});
      const film=document.getElementById('approved');
      await new Promise((resolve,reject)=>{
        film.addEventListener('error',reject,{once:true});
        if (film.readyState>=1) resolve();
        else film.addEventListener('loadedmetadata',resolve,{once:true});
      });
      await new Promise((resolve,reject)=>{
        film.addEventListener('seeked',()=>{
          if (Math.abs(film.currentTime-21)>.10) reject(Error('Film seek needs byte-range support'));
          else resolve();
        },{once:true});
        film.currentTime=21;
      });
      await film.play();
      const gl=renderer.getContext();
      const extension=gl.getExtension('WEBGL_debug_renderer_info');
      window.vesselProof={
        renderer:extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        nativeNames:gltf.scene.children.flatMap(object=>object.getObjectByName('Relief_vessel_aperture')?.name??[]),
        sample(t){
          const pose=witness.update(t);
          numeric.update(t);
          renderer.render(scene,camera);
          document.getElementById('show').textContent='Show '+t.toFixed(2)+' s · frame '+pose.frame+' · '+
            Math.round(pose.frontFraction*100)+'% approach / '+Math.round(pose.rearFraction*100)+'% relief';
          return {pose,native:numeric.status(),video:{time:film.currentTime,paused:film.paused,width:film.videoWidth,height:film.videoHeight}};
        },
      };
    });
    const result=[];
    for(const t of [65,66,67,83]){
      const info=await page.evaluate(t=>vesselProof.sample(t),t);
      assert.equal(info.video.paused,false);
      assert.ok(info.video.time>=21);
      assert.equal(info.pose.distance,info.native.distance);
      const file='show-'+t.toFixed(0)+'.jpg';
      await page.screenshot({path:path.join(out,file),type:'jpeg',quality:91});
      result.push({...info,file});
    }
    assert.deepEqual(errors,[]);
    assert.ok(result.at(-1).video.time>result[0].video.time);
    const receipt={renderer:await page.evaluate(()=>vesselProof.renderer),samples:result,errors,
      scope:'Exact GLTFLoader source geometry in an independent split witness. The approved movie continues on its own original surface. Normal room has no front overlay.'};
    await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
    console.log('Actual GLB/browser visual vessel witness recorded: 65 / 66 / 67 / 83 s.');
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
