const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

async function main() {
  const origin=process.argv[2] || 'http://127.0.0.1:4174';
  const folder=path.join(__dirname,'act1-vessel-in-room');
  await fs.mkdir(folder,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM || '/usr/bin/chromium',
    args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:790},deviceScaleFactor:.66});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.drawnVessel=[];
      window.holdVesselWitness=false;
      const nextFrame=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=callback=>nextFrame(function waitForShot(time){
        if(window.holdVesselWitness)nextFrame(waitForShot);
        else callback(time);
      });
      const draw=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
        if(image?.dataset?.act1Vessel==='rear-native-hull')window.drawnVessel.push({args,
          sourceSize:[image.width,image.height],targetSize:[this.canvas.width,this.canvas.height],alpha:this.globalAlpha});
        return draw.call(this,image,...args);
      };
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.ant021Review?.snapshot()?.loaded,{},{timeout:45000});
    await page.waitForFunction(()=>window.ant021Review?.snapshot()?.frontFilm?.applied);
    const sample=[];
    for(const second of [0,48,58,62,65,66,67,83]){
      await page.evaluate(second=>{
        window.drawnVessel.length=0;
        const range=document.getElementById('show-time');
        range.value=second;
        range.dispatchEvent(new Event('input',{bubbles:true}));
      },second);
      await page.waitForFunction(second=>window.ant021Review.snapshot().vessel.second===second,second);
      if(second===48||second===58)await page.waitForFunction(()=>window.drawnVessel.length>0);
      const details=await page.evaluate(()=>({vessel:window.ant021Review.snapshot().vessel,
        front:window.ant021Review.snapshot().front,frontFilm:window.ant021Review.snapshot().frontFilm,
        silhouette:window.drawnVessel.at(-1)??null}));
      await page.evaluate(()=>{window.holdVesselWitness=true;});
      await page.screenshot({path:path.join(folder,`show-${String(second).padStart(2,'0')}.jpg`),type:'jpeg',quality:90,timeout:45000});
      await page.evaluate(()=>{window.holdVesselWitness=false;});
      sample.push(details);
    }
    const [before,early,late,extension,preamble,seam,after,berth]=sample;
    assert(!before.vessel.rearPictureVisible&&!before.vessel.rearVisible);
    assert(early.vessel.rearPictureVisible&&early.silhouette&&!early.vessel.rearVisible);
    assert(late.silhouette.args[0]>early.silhouette.args[0]&&late.silhouette.args[2]>early.silhouette.args[2]);
    assert(extension.vessel.rearExtensionVisible&&!extension.vessel.rearVisible);
    assert(preamble.vessel.brashDisplaced>=2);
    assert(seam.vessel.rearVisible&&seam.vessel.rearExtensionVisible);
    assert.equal(seam.vessel.pictureFraction,.5);
    assert.equal(seam.vessel.reliefFraction,.5);
    assert(after.vessel.rearVisible&&!after.vessel.rearExtensionVisible);
    assert.equal(berth.vessel.stage,'berthed');
    assert.equal(berth.vessel.speed,0);
    assert(berth.vessel.brashDisplaced>=2);
    assert.equal(new Set(sample.map(item=>item.front)).size,1);
    assert(sample.every(item=>!item.vessel.normalFrontOverlay&&item.frontFilm.applied&&item.frontFilm.mappedWithoutFlip));
    assert.deepEqual(errors,[]);
    const renderer=await page.evaluate(()=>{
      const gl=document.getElementById('viewport').getContext('webgl2');
      const extension=gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
    });
    const receipt={browser:browser.version(),renderer,view:'Standing Visitor Room, 1280×790 CSS pixels',
      scope:'Actual integrated viewport at clock positions. The continuous playback recorder is a separate test.',sample};
    await fs.writeFile(path.join(folder,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
    console.log(JSON.stringify({renderer,stages:sample.map(({vessel})=>[vessel.second,vessel.stage]),
      fixedFrontTexture:before.front,brashAtBerth:berth.vessel.brashDisplaced}));
  } finally {await browser.close();}
}

main().catch(error=>{console.error(error);process.exitCode=1;});
