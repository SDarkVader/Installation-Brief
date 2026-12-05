const assert = require('node:assert/strict');
const { readFile, mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE);
const [origin, out] = process.argv.slice(2);
const counts = [];
(async () => {
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const tab = name => page.locator('[data-review-tab='+JSON.stringify(name)+']').tap();
    const run = page.locator('#automation-console');
    const button = name => run.getByRole('button', {name, exact:true}).tap();
    const state = () => page.evaluate(() => {
      const s = window.ant021Review.snapshot();
      return {automation:s.automation, running:s.show.running, fixtures:s.roomLighting.overrides,
        sound:document.querySelector('#review-sound-master').value, wall:document.querySelector('#water-level').value };
    });
    const mark = (stage, details) => { counts.push({stage,details}); console.log(JSON.stringify(counts.at(-1))); };
    async function adjust(selector, value) {
      const control = page.locator(selector);
      await control.evaluate((element, value) => { element.value = String(value); element.dispatchEvent(new Event('input',{bubbles:true})); }, value);
      assert.equal(await control.inputValue(), String(value));
    }
    async function ready() {
      await page.goto(origin, {waitUntil:'domcontentloaded'});
      await page.waitForFunction(() => window.ant021Review?.snapshot().loaded, null, {timeout: 16000});
    }
    await ready();
    await tab('automation');
    await run.getByRole('textbox',{name:'Run name'}).fill('Hardware mobile QA');
    await button('New run');
    await button('Record');
    assert.equal((await state()).automation.recording, true);
    assert.equal((await state()).running, true);
    await tab('light');
    const target = page.locator('#room-light-target');
    const sourceFixtures = await page.evaluate(() => Object.keys(window.ant021Review.snapshot().roomLighting.fixtures));
    const fixture = await target.locator('option').evaluateAll((options, fixtureIds) =>
      options.find(option => !option.disabled && fixtureIds.includes(option.value)).value, sourceFixtures);
    await target.selectOption(fixture);
    await page.locator('#room-light-power').selectOption('off');
    const off = await page.evaluate(fixture => window.ant021Review.snapshot().roomLighting.fixtures[fixture],fixture);
    assert.ok(off.length && off.every(value => !value.on && value.intensity === 0));
    await page.locator('#room-light-power').selectOption('on');
    await adjust('#room-light-level', 38);
    await adjust('#room-light-colour', '#468dd5');
    const manual = (await state()).fixtures[fixture];
    assert.deepEqual({on:manual.on,level:manual.level,colour:manual.colour},{on:true,level:.38,colour:'#468dd5'});
    await tab('sound');
    await adjust('#review-sound-master', 29);
    await tab('water');
    const follow = page.locator('#water-follow');
    if (await follow.count() && await follow.isChecked()) await follow.tap();
    await adjust('#water-level', 74);
    await tab('automation');
    await button('End recording');
    const recorded = (await state()).automation.run;
    assert.ok(recorded.cues.length >= 3);
    assert.ok(recorded.cues.some(cue => cue.state.lights.fixtures[fixture]?.colour === '#468dd5'));
    assert.ok(recorded.cues.some(cue => cue.state.sound && JSON.stringify(cue.state.sound) !== JSON.stringify(recorded.baseline.sound)));
    assert.ok(recorded.cues.some(cue => cue.state.wall.level === '74'));
    mark('recorded', {cues:recorded.cues.length, frames:[recorded.startFrame,recorded.endFrame], fixture, manual, off});
    await button('Save run');
    const file = path.join(out,'hardware-mobile-qa-automation.json');
    const [exported] = await Promise.all([page.waitForEvent('download'), button('Export run')]);
    await exported.saveAs(file);
    const bytes = await readFile(file);
    const row = JSON.parse(bytes);
    mark('saved and exported', {saved:(await state()).automation.savedRuns, bytes:bytes.length, version:row.version, deltaCues:row.cues.filter(c=>c.changes).length});
    await ready();
    await tab('automation');
    await run.getByRole('combobox',{name:'Saved runs'}).selectOption('Hardware mobile QA');
    await button('Load');
    assert.equal((await state()).automation.run.cues.length,recorded.cues.length);
    await button('Replay');
    await page.waitForFunction(({fixture})=>{
      const s=window.ant021Review.snapshot();
      return s.automation.replaying && s.roomLighting.overrides[fixture]?.colour === '#468dd5' && s.roomLighting.overrides[fixture]?.level === .38;
    }, {fixture}, {timeout:12000});
    await page.waitForFunction(()=>document.querySelector('#review-sound-master').value === '29' &&
      document.querySelector('#water-level').value === '74', null, {timeout:12000});
    await page.waitForFunction(()=>!window.ant021Review.snapshot().automation.replaying, null, {timeout:12000});
    assert.notEqual((await state()).sound,'29');
    assert.notEqual((await state()).wall,'74');
    mark('replayed and restored', {fixture, sound:(await state()).sound, wall:(await state()).wall});
    await run.locator('input[type=file]').setInputFiles(file);
    await page.waitForFunction(()=>window.ant021Review.snapshot().automation.savedRuns.length === 2, null,{timeout:10000});
    assert.equal((await state()).automation.run.cues.length, recorded.cues.length);
    mark('imported', {saved:(await state()).automation.savedRuns});
    await page.screenshot({ path:path.join(out,'mobile-automation.png') });
    assert.deepEqual(errors,[]);
    await writeFile(path.join(out,'mobile-automation-receipt.json'),JSON.stringify(counts,null,2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
