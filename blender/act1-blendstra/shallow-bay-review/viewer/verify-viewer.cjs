const assert = require('node:assert/strict');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { resolve } = require('node:path');
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4176/');
const evidence = resolve(process.argv[3] || resolve(__dirname, 'evidence'));
const distance = (first, second) => Math.hypot(...first.map((value, i) => value - second[i]));
const millimetres = metres => Math.round(metres * 10000) / 10;
function assertBoatRoute(pose, plan) {
  const expected = plan.start.map((value,i) => value + (plan.stop[i] - value) * pose.progress);
  assert.ok(distance(pose.boat,expected) < 1e-5);
  assert.ok(pose.heading > .9999,'Native vessel bow must face into the display');
  assert.ok(Math.abs(pose.depth - (plan.entryBoundary[2]-pose.boat[2])) < 1e-5);
  for (const time of Object.values(pose.clipTimes)) assert.ok(Math.abs(time - pose.progress * plan.seconds) < .0001);
}

function positional({landingRig,...pose}) { return pose; }

async function sideRail(page) {
  const proof = await page.evaluate(() => {
    const rect = selector => {
      const element = document.querySelector(selector);
      const {left,right,top,bottom,width,height} = element.getBoundingClientRect();
      const hit = element.contains(document.elementFromPoint((left+right)/2,(top+bottom)/2));
      return {left,right,top,bottom,width,height,hit};
    };
    const selectors = ['#bay-condition','#boat-distance','[data-drive="approach"]','[data-drive="hold"]','[data-drive="reverse"]','#landing-rig summary'];
    return {viewport:[innerWidth,innerHeight],document:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
      pageOffset:[scrollX,scrollY],stage:rect('.stage'),rail:rect('.desk'),
      splitter:rect('.view-splitter'),
      controls:Object.fromEntries(selectors.map(selector=>[selector,rect(selector)])),
      framing:window.shallowBayReview.snapshot().framing};
  });
  assert.deepEqual(proof.document,proof.viewport,'document must never require scrolling');
  assert.deepEqual(proof.pageOffset,[0,0]);
  assert.ok(proof.stage.width > 135 && proof.stage.right <= proof.splitter.left && proof.splitter.right <= proof.rail.left);
  assert.ok(proof.splitter.hit && proof.splitter.width >= 20);
  assert.ok(proof.framing.routeExtent <= .9,'Both hull endpoints and the landing must fit the canvas');
  for (const [key,control] of Object.entries(proof.controls)) {
    assert.ok(control.hit && control.left >= proof.rail.left && control.right <= proof.rail.right &&
      control.top >= proof.rail.top && control.bottom <= proof.rail.bottom, `${key} must be fully visible and hit-testable`);
    if (proof.viewport[0] < 800) assert.ok(control.height >= 44, `${key} needs a 44 px touch target`);
  }
  return proof;
}

async function resizeRail(page, touch = false) {
  const before = await sideRail(page);
  const baselineBoat = await page.evaluate(() => window.shallowBayReview.snapshot().boat);
  const splitter = page.getByRole('separator',{name:'Resize view and controls'});
  const handle = await splitter.boundingBox();
  const x = handle.x+handle.width/2;
  const y = handle.y+handle.height/2;
  if (touch) {
    const input = await page.context().newCDPSession(page);
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:0}]});
    for (const delta of [6,12,22]) {
      await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-delta,y,id:0}]});
    }
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await input.detach();
  } else {
    await splitter.focus();
    await splitter.press('ArrowLeft');
    await page.waitForFunction(width => document.querySelector('.desk').getBoundingClientRect().width >= width+10,before.rail.width);
    await splitter.press('ArrowRight');
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-52,y,{steps:4});
    await page.mouse.up();
  }
  await page.waitForFunction(width => document.querySelector('.desk').getBoundingClientRect().width >= width+15,before.rail.width);
  await page.waitForFunction(() => {
    const stage = document.querySelector('.stage');
    return Math.abs(window.shallowBayReview.snapshot().framing.aspect-stage.clientWidth/stage.clientHeight)<.003;
  });
  const after = await sideRail(page);
  assert.ok(after.rail.width>before.rail.width && after.stage.width<before.stage.width);
  assert.deepEqual(await page.evaluate(() => window.shallowBayReview.snapshot().boat),baselineBoat);
  const ariaWidth = Number(await splitter.getAttribute('aria-valuenow'));
  assert.ok(Math.abs(ariaWidth-after.rail.width)<1);
  return {method:touch?'native touch drag':'keyboard and mouse drag',beforeRail:before.rail.width,afterRail:after.rail.width,
    beforeScene:before.stage.width,afterScene:after.stage.width,ariaWidth,framing:after.framing};
}

async function expandRig(page, touch = false) {
  const summary = page.locator('#landing-rig summary');
  if (touch) await summary.tap(); else await summary.click();
  await page.getByRole('region',{name:'Landing sound'}).waitFor({state:'visible'});
  await page.getByRole('region',{name:'Landing lighting'}).waitFor({state:'visible'});
  const before = await sideRail(page);
  const scroll = await page.locator('.rig-scroll').evaluate(element => {
    element.scrollTop=140;
    const result = {height:element.clientHeight,contentHeight:element.scrollHeight,offset:element.scrollTop};
    element.scrollTop=0;
    return result;
  });
  assert.ok(scroll.contentHeight>scroll.height&&scroll.offset>0,'only the right rig region needs to scroll');
  assert.deepEqual((await sideRail(page)).stage,before.stage);
  return {sideRail:before,internalScroll:scroll};
}

async function attach(page) {
  const errors = [];
  const postResponseCancellations = [];
  const successfulAssets = new Set();
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin.origin) {
      errors.push(`Unexpected network request ${url.origin}`);
    }
  });
  page.on('requestfailed', request => {
    const note = {url:request.url(), error:request.failure()?.errorText};
    if (successfulAssets.has(note.url) && note.error === 'net::ERR_ABORTED' && new URL(note.url).pathname.endsWith('/shallow-bay.glb')) {
      postResponseCancellations.push(note);
    } else errors.push(`${note.url} ${note.error}`);
  });
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    else if (response.ok()) successfulAssets.add(response.url());
  });
  await page.goto(origin.href);
  await page.waitForFunction(() => window.shallowBayReview?.snapshot().loaded, null, {timeout:20000});
  await page.locator('#controls').waitFor({state:'visible'});
  const snapshot = () => page.evaluate(() => window.shallowBayReview.snapshot({fixed:true}));
  const moveSlider = async (selector,value) => page.locator(selector).evaluate((input, value) => {
    input.value = String(value);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }, value);
  const choose = name => page.locator('#bay-condition').selectOption(name);
  const sliderMax = Number(await page.locator('#boat-distance').getAttribute('max'));
  const places = progress => moveSlider('#boat-distance', Math.round(sliderMax*(1-progress)*1000)/1000);
  const control = name => page.getByRole('button',{name,exact:true});
  const screenshot = (file, options = {}) => page.screenshot({path:resolve(evidence,file),animations:'disabled',...options});
  const sweep = () => page.locator('#boat-distance').evaluate(input => Array.from({length:101},(_,index)=>{
    input.value=String(Math.round(Number(input.max)*(1-index/100)*1000)/1000);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    const {progress,boat,shoreline,entry,depth,heading,bowDepth,sternDepth,gangway,brash,wake,ripple,entryLED}=window.shallowBayReview.snapshot();
    return {progress,boat,shoreline,entry,depth,heading,bowDepth,sternDepth,gangway,brash,wake,ripple,entryLED};
  }));
  return {errors,postResponseCancellations,snapshot,moveSlider,choose,places,control,screenshot,sweep};
}

async function run() {
  await mkdir(evidence,{recursive:true});
  const {plan}=JSON.parse(await readFile(resolve(__dirname,'../receipt.json'),'utf8'));
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM || '/usr/bin/chromium',
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
  });
  try {
    const desktop = await browser.newPage({viewport:{width:1220,height:790}});
    const view = await attach(desktop);
    const desktopRail = await sideRail(desktop);
    const initial = await view.snapshot();
    assert.equal(initial.fieldSize,800);
    assert.equal(Object.keys(initial.fixed).length,797);
    assertBoatRoute(initial,plan);
    assert.equal(initial.entry,'outside');
    assert.ok(initial.bowDepth < 0,'The entire vessel must start outside the threshold');
    assert.ok(initial.gangway.scale[0] < .02);
    await view.screenshot('boat-landing-entry-far.png');

    const shelteredSweep = await view.sweep();
    await view.choose('Strong Wake');
    const strongSweep = await view.sweep();
    const cleared = strongSweep.map((sample,i) => ({i, delta:Math.max(...plan.cells.map(id =>
      shelteredSweep[i].shoreline[id][1] - sample.shoreline[id][1]))})).sort((a,b)=>b.delta-a.delta)[0];
    const comparisonProgress = strongSweep[cleared.i].progress;
    const sequence = [shelteredSweep,strongSweep].map(sweep=>plan.cells.map(id=>{
      const step=sweep.find(row=>sweep[0].shoreline[id][1]-row.shoreline[id][1]>.004);
      assert.ok(step,`${id} did not lower 4 mm`);
      const drop=millimetres(sweep[0].shoreline[id][1]-sweep.at(-1).shoreline[id][1]);
      assert.ok(drop>=20,`${id} did not lower into the landing`);
      return {id,onset:step.progress,dropMm:drop};
    }));
    for (const state of sequence) assert.ok(state[0].onset<state[1].onset&&state[1].onset<state[2].onset,
      'The three authored cells must lower one after the next');
    for (const [i,sample] of strongSweep.entries()) {
      assert.deepEqual(shelteredSweep[i].boat,sample.boat);
      assert.ok(sample.heading>.9999);
      if (i) assert.ok(sample.depth>=strongSweep[i-1].depth);
    }
    assert(strongSweep.some(sample=>sample.entry==='crossing'));
    assert(strongSweep.some(sample=>sample.entry==='inside'&&sample.gangway.scale[0]<.8), 'The boat must be inside before the board is down');
    await view.places(.53);
    assert.equal((await view.snapshot()).entry,'crossing');
    await view.screenshot('boat-landing-crossing.png');

    await view.choose('Sheltered Passage');
    await view.places(comparisonProgress);
    const sheltered = await view.snapshot();
    await view.choose('Strong Wake');
    const strong = await view.snapshot();
    assertBoatRoute(sheltered,plan);
    assertBoatRoute(strong,plan);
    assert.deepEqual(sheltered.boat,strong.boat);
    assert.deepEqual(sheltered.fixed,initial.fixed);
    assert.deepEqual(strong.fixed,initial.fixed);
    const iceDifference = Math.max(...plan.cells.map(id=>sheltered.shoreline[id][1]-strong.shoreline[id][1]));
    assert.ok(iceDifference > .005,'The other state should lower the same shoreline earlier');
    await view.choose('Sheltered Passage');
    assert.deepEqual(positional(await view.snapshot()),positional(sheltered));
    await view.choose('Strong Wake');
    assert.deepEqual(positional(await view.snapshot()),positional(strong));

    await view.places(.72);
    const strongWake = await view.snapshot();
    await view.screenshot('boat-landing-strong-wake.png');
    await view.choose('Sheltered Passage');
    const shelteredWake = await view.snapshot();
    assert.deepEqual(shelteredWake.boat,strongWake.boat);
    assert.deepEqual(shelteredWake.fixed,initial.fixed);
    assert.deepEqual(strongWake.fixed,initial.fixed);
    const brashDifference = Math.max(...Object.keys(strongWake.brash).map(name=>distance(strongWake.brash[name],shelteredWake.brash[name])));
    assert.ok(brashDifference > .002);
    assert.ok(strongWake.wake[0].scale[0] > shelteredWake.wake[0].scale[0]);
    assert.ok(strongWake.ripple.scale[2] > shelteredWake.ripple.scale[2]);

    await view.places(1);
    const arrival = await view.snapshot();
    await view.screenshot('boat-landing-entry-arrival.png');
    assertBoatRoute(arrival,plan);
    assert.equal(arrival.entry,'inside');
    assert.ok(arrival.sternDepth > .02,'The whole native vessel must end inside');
    assert.ok(arrival.gangway.scale[0]>.98,'The landing board must be fully down at arrival');
    assert.equal(arrival.entryLED.fixtures,1);
    assert.equal(initial.entryLED.fixtures,1);
    assert.equal(arrival.entryLED.mutedRoomFixtures,14);
    assert.equal(arrival.entryLED.exposure,initial.entryLED.exposure);
    assert.equal(arrival.entryLED.range,.23);
    assert.ok(arrival.entryLED.emission > initial.entryLED.emission * 4);
    await desktop.waitForTimeout(320);
    assert.deepEqual(positional(await view.snapshot()),positional(arrival));
    await view.places(0);
    assert.deepEqual(positional(await view.snapshot()),positional(initial));

    await view.moveSlider('#boat-speed',.10);
    await view.control('Approach').click();
    await desktop.waitForFunction(() => window.shallowBayReview.snapshot().progress > .04);
    await view.control('Hold').click();
    const held = await view.snapshot();
    assert.equal(held.drive,'hold');
    assert.equal(held.speed,.10);
    assertBoatRoute(held,plan);
    await desktop.waitForTimeout(320);
    assert.deepEqual(positional(await view.snapshot()),positional(held));
    await view.moveSlider('#boat-speed',.23);
    await view.control('Back away').click();
    await desktop.waitForFunction(() => window.shallowBayReview.snapshot().progress === 0);
    const reversed = await view.snapshot();
    assert.equal(reversed.speed,.23);
    assert.deepEqual(reversed.boat,initial.boat);
    assert.deepEqual(reversed.fixed,initial.fixed);
    assert.deepEqual(view.errors,[]);
    const desktopResize = await resizeRail(desktop);
    await view.screenshot('boat-landing-desktop-resized.png');
    const desktopRig = await expandRig(desktop);
    console.log('Desktop condition, transport, fixed geometry and LED checks passed.');
    await desktop.close();

    const phone = await browser.newPage({...devices['iPhone 13'],deviceScaleFactor:1});
    const touch = await attach(phone);
    const phoneRail = await sideRail(phone);
    assert.deepEqual(await phone.evaluate(() => [innerWidth,document.documentElement.scrollWidth,matchMedia('(pointer: coarse)').matches]),[390,390,true]);
    await touch.choose('Strong Wake');
    await touch.control('Approach').tap();
    await phone.waitForFunction(() => window.shallowBayReview.snapshot().progress > .07);
    await touch.control('Hold').tap();
    const phoneHold = await touch.snapshot();
    assertBoatRoute(phoneHold,plan);
    assert.equal(phoneHold.drive,'hold');
    await phone.waitForTimeout(240);
    assert.deepEqual(positional(await touch.snapshot()),positional(phoneHold));
    await touch.control('Back away').tap();
    await phone.waitForFunction(() => window.shallowBayReview.snapshot().progress === 0);
    assert.deepEqual((await touch.snapshot()).fixed,initial.fixed);
    await touch.places(.72);
    await phone.evaluate(() => window.scrollTo(0,0));
    await touch.screenshot('boat-landing-phone.png',{fullPage:true});
    const phoneResize = await resizeRail(phone,true);
    await touch.screenshot('boat-landing-phone-resized.png');
    const phoneRig = await expandRig(phone,true);
    await phone.evaluate(() => window.scrollTo(0,0));
    await touch.screenshot('boat-landing-phone-rig.png',{fullPage:true});
    assert.deepEqual(touch.errors,[]);
    await phone.close();

    const smaller = await browser.newPage({...devices['iPhone 13'],viewport:{width:360,height:640},deviceScaleFactor:1});
    const small = await attach(smaller);
    const smallRail = await sideRail(smaller);
    await small.control('Approach').tap();
    await smaller.waitForFunction(() => window.shallowBayReview.snapshot().progress > .045);
    await small.control('Hold').tap();
    let positionBefore = (await small.snapshot()).progress;
    const slider = await smaller.locator('#boat-distance').boundingBox();
    await smaller.touchscreen.tap(slider.x+slider.width*.22,slider.y+slider.height/2);
    assert.ok((await small.snapshot()).progress > positionBefore+.2,'distance must respond to a native touch');
    const smallRig = await expandRig(smaller,true);
    await small.screenshot('boat-landing-phone-360-rig.png');
    assert.deepEqual(small.errors,[]);
    await smaller.close();

    const landscape = await browser.newPage({...devices['iPhone 13 landscape'],deviceScaleFactor:1});
    const landscapeView = await attach(landscape);
    const landscapeRail = await sideRail(landscape);
    const landscapeRig = await expandRig(landscape,true);
    await landscapeView.control('Approach').tap();
    await landscape.waitForFunction(() => window.shallowBayReview.snapshot().progress > .045);
    await landscapeView.control('Hold').tap();
    await landscapeView.screenshot('boat-landing-phone-landscape-rig.png');
    assert.deepEqual(landscapeView.errors,[]);
    await landscape.setViewportSize({width:844,height:390});
    await landscape.waitForFunction(() => innerWidth===844&&innerHeight===390);
    const landscape844 = await sideRail(landscape);
    await landscape.close();

    const path = resolve(__dirname,'../shallow-bay.glb');
    const glb = await readFile(path);
    const viewer = await readFile(resolve(__dirname,'viewer.mjs'));
    const css = await readFile(resolve(__dirname,'viewer.css'));
    const html = await readFile(resolve(__dirname,'index.html'));
    const site = resolve(__dirname,'../../../../dist');
    const sharedSplitter = await readFile(resolve(site,'view-splitter.mjs'));
    const consoleCSS = await readFile(resolve(site,'vtx-console.css'));
    const receipt = {
      pass:true, asset:{file:'shallow-bay.glb',bytes:glb.length,sha256:createHash('sha256').update(glb).digest('hex')},
      viewerSHA256:createHash('sha256').update(viewer).digest('hex'),
      viewerCSSSHA256:createHash('sha256').update(css).digest('hex'),
      viewerHTMLSHA256:createHash('sha256').update(html).digest('hex'),
      sharedSplitterSHA256:createHash('sha256').update(sharedSplitter).digest('hex'),
      consoleCSSSHA256:createHash('sha256').update(consoleCSS).digest('hex'),
      resizing:{desktop:desktopResize,portrait:phoneResize},
      sideRails:{desktop:{closed:desktopRail,open:desktopRig},phone390:{closed:phoneRail,open:phoneRig},
        phone360:{closed:smallRail,open:smallRig,nativeDistanceTap:true},landscape:{closed:landscapeRail,open:landscapeRig,wide:landscape844}},
      fixture:{addressed:plan.cells,fixedMatricesProven:797,sequence},
      inward:{start:initial.boat,end:arrival.boat,boundary:plan.entryBoundary,actualHeading:arrival.bow,
        clearSternAtArrivalMm:millimetres(arrival.sternDepth),boardStartScale:initial.gangway.scale[0],boardArrivalScale:arrival.gangway.scale[0]},
      scenario:{sameBoatPosition:true,repeatedPoseExactly:true,earlyProgress:strong.progress,earlyIceDifferenceMm:millimetres(iceDifference),
        wakeProgress:strongWake.progress,brashDifferenceMm:millimetres(brashDifference),
        wakeWidthScale:[shelteredWake.wake[0].scale[0],strongWake.wake[0].scale[0]],
        rippleZScale:[shelteredWake.ripple.scale[2],strongWake.ripple.scale[2]]},
      entryLED:{meshCount:1,pointRangeM:arrival.entryLED.range,exposure:arrival.entryLED.exposure,
        embeddedFixturesMuted:arrival.entryLED.mutedRoomFixtures,
        farEmission:initial.entryLED.emission,arrivalEmission:arrival.entryLED.emission,
        sameProgressScenarioEmissions:[sheltered.entryLED.emission,strong.entryLED.emission]},
      transport:{holdStable:true,approach:true,reverseToExactStart:true,speedValues:[held.speed,reversed.speed]},
      phone:{viewport:[390,664],coarsePointer:true,noHorizontalOverflow:true,touchApproachHoldReverse:true,landingRigAccess:true},
      desktop:{viewport:[1220,790]},unplannedNetwork:[],pageErrors:[],
      postResponseCancellations:[...view.postResponseCancellations,...touch.postResponseCancellations,
        ...small.postResponseCancellations,...landscapeView.postResponseCancellations],
    };
    await writeFile(resolve(evidence,'browser-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
    console.log(JSON.stringify(receipt,null,2));
  } finally {
    await browser.close();
  }
}

run().catch(error => {console.error(error);process.exitCode=1;});
