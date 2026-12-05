const assert = require('node:assert/strict');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { resolve } = require('node:path');
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4176/');
const evidence = resolve(process.argv[3] || resolve(__dirname, 'evidence'));
const distance = (first, second) => Math.hypot(...first.map((value, i) => value - second[i]));
const millimetres = metres => Math.round(metres * 10000) / 10;
const assertBoatRoute = pose => {
  assert.ok(Math.abs(pose.boat[0] - (4.24 + pose.progress * .70)) < 1e-5);
  assert.ok(Math.abs(pose.boat[1] - .865) < 1e-5);
  assert.ok(Math.abs(pose.boat[2] + 6.859) < 1e-5);
  for (const time of Object.values(pose.clipTimes)) assert.ok(Math.abs(time - pose.progress * 14) < 1e-6);
};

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
  const places = progress => moveSlider('#boat-distance', Math.round(.7 * (1-progress) * 1000) / 1000);
  const control = name => page.getByRole('button',{name,exact:true});
  const screenshot = (file, options = {}) => page.screenshot({path:resolve(evidence,file),animations:'disabled',...options});
  return {errors,postResponseCancellations,snapshot,moveSlider,choose,places,control,screenshot};
}

async function run() {
  await mkdir(evidence,{recursive:true});
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM || '/usr/bin/chromium',
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
  });
  try {
    const desktop = await browser.newPage({viewport:{width:1220,height:790}});
    const view = await attach(desktop);
    const initial = await view.snapshot();
    assert.equal(initial.fieldSize,800);
    assert.equal(Object.keys(initial.fixed).length,799);
    assertBoatRoute(initial);
    await view.screenshot('boat-landing-entry-far.png');

    await view.places(.3);
    const sheltered = await view.snapshot();
    await view.choose('Strong Wake');
    const strong = await view.snapshot();
    assertBoatRoute(sheltered);
    assertBoatRoute(strong);
    assert.deepEqual(sheltered.boat,strong.boat);
    assert.deepEqual(sheltered.fixed,initial.fixed);
    assert.deepEqual(strong.fixed,initial.fixed);
    const iceDifference = sheltered.ice[1] - strong.ice[1];
    assert.ok(iceDifference > .005,'The other state should lower the same ice fragment earlier');
    assert.ok(strong.entryLED.emission > sheltered.entryLED.emission);
    await view.choose('Sheltered Passage');
    assert.deepEqual(await view.snapshot(),sheltered);
    await view.choose('Strong Wake');
    assert.deepEqual(await view.snapshot(),strong);

    await view.places(.72);
    const strongWake = await view.snapshot();
    await view.screenshot('boat-landing-strong-wake.png');
    await view.choose('Sheltered Passage');
    const shelteredWake = await view.snapshot();
    assert.deepEqual(shelteredWake.boat,strongWake.boat);
    assert.deepEqual(shelteredWake.fixed,initial.fixed);
    assert.deepEqual(strongWake.fixed,initial.fixed);
    const brashDifference = distance(strongWake.brash.Act1_Brash_Ice_08,shelteredWake.brash.Act1_Brash_Ice_08);
    assert.ok(brashDifference > .002);
    assert.ok(strongWake.wake[0].scale[2] > shelteredWake.wake[0].scale[2]);
    assert.ok(strongWake.ripple.scale[2] > shelteredWake.ripple.scale[2]);

    await view.places(1);
    const arrival = await view.snapshot();
    await view.screenshot('boat-landing-entry-arrival.png');
    assertBoatRoute(arrival);
    assert.equal(arrival.entryLED.fixtures,1);
    assert.equal(initial.entryLED.fixtures,1);
    assert.equal(arrival.entryLED.mutedRoomFixtures,14);
    assert.equal(arrival.entryLED.exposure,initial.entryLED.exposure);
    assert.equal(arrival.entryLED.range,.23);
    assert.ok(arrival.entryLED.emission > initial.entryLED.emission * 4);
    await desktop.waitForTimeout(320);
    assert.deepEqual(await view.snapshot(),arrival);
    await view.places(0);
    assert.deepEqual(await view.snapshot(),initial);

    await view.moveSlider('#boat-speed',.10);
    await view.control('Approach').click();
    await desktop.waitForFunction(() => window.shallowBayReview.snapshot().progress > .04);
    await view.control('Hold').click();
    const held = await view.snapshot();
    assert.equal(held.drive,'hold');
    assert.equal(held.speed,.10);
    assertBoatRoute(held);
    await desktop.waitForTimeout(320);
    assert.deepEqual(await view.snapshot(),held);
    await view.moveSlider('#boat-speed',.23);
    await view.control('Back away').click();
    await desktop.waitForFunction(() => window.shallowBayReview.snapshot().progress === 0);
    const reversed = await view.snapshot();
    assert.equal(reversed.speed,.23);
    assert.deepEqual(reversed.boat,initial.boat);
    assert.deepEqual(reversed.fixed,initial.fixed);
    assert.deepEqual(view.errors,[]);
    console.log('Desktop condition, transport, fixed geometry and LED checks passed.');
    await desktop.close();

    const phone = await browser.newPage({...devices['iPhone 13'],deviceScaleFactor:1});
    const touch = await attach(phone);
    assert.deepEqual(await phone.evaluate(() => [innerWidth,document.documentElement.scrollWidth,matchMedia('(pointer: coarse)').matches]),[390,390,true]);
    await touch.choose('Strong Wake');
    await touch.control('Approach').tap();
    await phone.waitForFunction(() => window.shallowBayReview.snapshot().progress > .07);
    await touch.control('Hold').tap();
    const phoneHold = await touch.snapshot();
    assertBoatRoute(phoneHold);
    assert.equal(phoneHold.drive,'hold');
    await phone.waitForTimeout(240);
    assert.deepEqual(await touch.snapshot(),phoneHold);
    await touch.control('Back away').tap();
    await phone.waitForFunction(() => window.shallowBayReview.snapshot().progress === 0);
    assert.deepEqual((await touch.snapshot()).fixed,initial.fixed);
    await touch.places(.72);
    await phone.evaluate(() => window.scrollTo(0,0));
    await touch.screenshot('boat-landing-phone.png',{fullPage:true});
    assert.deepEqual(touch.errors,[]);

    const path = resolve(__dirname,'../shallow-bay.glb');
    const glb = await readFile(path);
    const viewer = await readFile(resolve(__dirname,'viewer.mjs'));
    const receipt = {
      pass:true, asset:{file:'shallow-bay.glb',bytes:glb.length,sha256:createHash('sha256').update(glb).digest('hex')},
      viewerSHA256:createHash('sha256').update(viewer).digest('hex'),
      fixture:{selected:'F-09-02',fixedMatricesProven:799},
      scenario:{sameBoatPosition:true,repeatedPoseExactly:true,earlyProgress:.3,earlyIceDifferenceMm:millimetres(iceDifference),
        wakeProgress:.72,brash08DifferenceMm:millimetres(brashDifference),
        wakeZScale:[shelteredWake.wake[0].scale[2],strongWake.wake[0].scale[2]],
        rippleZScale:[shelteredWake.ripple.scale[2],strongWake.ripple.scale[2]]},
      entryLED:{meshCount:1,pointRangeM:arrival.entryLED.range,exposure:arrival.entryLED.exposure,
        embeddedFixturesMuted:arrival.entryLED.mutedRoomFixtures,
        farEmission:initial.entryLED.emission,arrivalEmission:arrival.entryLED.emission,
        sameProgressScenarioEmissions:[sheltered.entryLED.emission,strong.entryLED.emission]},
      transport:{holdStable:true,approach:true,reverseToExactStart:true,speedValues:[held.speed,reversed.speed]},
      phone:{viewport:[390,664],coarsePointer:true,noHorizontalOverflow:true,touchApproachHoldReverse:true},
      desktop:{viewport:[1220,790]},unplannedNetwork:[],pageErrors:[],
      postResponseCancellations:[...view.postResponseCancellations,...touch.postResponseCancellations],
    };
    await writeFile(resolve(evidence,'browser-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
    console.log(JSON.stringify(receipt,null,2));
  } finally {
    await browser.close();
  }
}

run().catch(error => {console.error(error);process.exitCode=1;});
