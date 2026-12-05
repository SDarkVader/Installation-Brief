/* Requires Chromium, Playwright and FFmpeg. Run against the candidate's local server. */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const origin = process.argv[2] || 'http://127.0.0.1:4174';
const slots = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'master'];
const colours = ['d12d42', 'da7021', 'dac934', '63ad5e', '26a49e', '3c64bb', '784faf', 'be4f9f', 'cecece'];
const approvedFilm = 'ANT-021_Approved_Panorama_Slower_Approach.mp4';
const approvedHash = 'b8dafefa0c2bc03ba037a6960060ae6ff0429d0ee99603f1308ea2f7f6aef7be';

function makeClip(slot, index) {
  const buffer = execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', `color=c=0x${colours[index]}:s=160x90:r=8`,
    '-t', '10', '-an', '-c:v', 'libvpx', '-threads', '1', '-f', 'webm', 'pipe:1',
  ]);
  return { name: `mobile-${slot}.webm`, mimeType: 'video/webm', buffer };
}

async function setControl(page, selector, value) {
  await page.locator(selector).evaluate((input, value) => {
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: process.env.ANT021_GPU ? ['--no-sandbox', '--use-angle=d3d11'] :
      ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(slowRendering => {
      if (slowRendering) {
        const requestFrame = requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => setTimeout(() => requestFrame(callback), 8000);
        window.cancelAnimationFrame = clearTimeout;
      }
      window.startedAudioBuffers = [];
      const startSource = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const result = startSource.apply(this, args);
        window.startedAudioBuffers.push({ seconds: this.buffer.duration, loop: this.loop, context: this.context.state });
        return result;
      };
      window.rearVideoDraws = {};
      const filenames = new Map();
      const makeURL = URL.createObjectURL;
      URL.createObjectURL = function (file) {
        const url = makeURL.call(this, file);
        if (file instanceof File) filenames.set(url, file.name);
        return url;
      };
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
        const result = drawImage.call(this, source, ...args);
        const name = source instanceof HTMLVideoElement && filenames.get(source.currentSrc);
        if (name) window.rearVideoDraws[name] = { width: this.canvas.width, height: this.canvas.height };
        return result;
      };
    }, !process.env.ANT021_GPU);
    const wait = (predicate, arg) => page.waitForFunction(predicate, arg, { polling: 200, timeout: 45000 });
    const snapshot = () => page.evaluate(() => window.ant021Review.snapshot());
    const tab = name => page.locator(`[data-review-tab="${name}"]`).tap();
    const tap = selector => page.locator(selector).tap({ timeout: 45000 });
    const tapAutomation = name => page.locator('#automation-console').getByRole('button', { name, exact: true }).tap();
    const slotSelect = page.locator('#select-media-slot');
    const local = await page.request.get(`${origin.replace(/\/$/, '')}/media/${approvedFilm}`);
    assert.equal(local.status(), 200);
    assert.equal(createHash('sha256').update(await local.body()).digest('hex'), approvedHash);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await wait(() => window.ant021Review?.snapshot().loaded || document.querySelector('#status-dot.error'));
    assert.equal((await snapshot()).loaded, true, await page.locator('#loading-progress').innerText());
    assert.equal(await page.evaluate(() => innerWidth), 390);

    await tab('media');
    const stableTimes = {};
    for (const [index, slot] of slots.entries()) {
      const clip = makeClip(slot, index);
      await slotSelect.selectOption(slot);
      await page.locator('#input-media-file').setInputFiles(clip);
      await wait(({ slot, name }) => {
        const clip = window.ant021Review.snapshot().media[slot];
        return clip?.name === name && clip.ready >= 2;
      }, { slot, name: clip.name });
      if (await page.locator('#media-pause').isEnabled()) await tap('#media-pause');
      const position = 1 + index / 4;
      await setControl(page, '#media-seek', position);
      await wait(({ slot, position }) => {
        const clip = window.ant021Review.snapshot().media[slot];
        return clip.paused && Math.abs(clip.time - position) < .12;
      }, { slot, position });
      stableTimes[slot] = (await snapshot()).media[slot].time;
    }

    await page.locator('#archive-scene').selectOption('light-through-ice');
    await tap('#bind-clip-scene');
    assert.match(await page.locator('#clip-scene-binding').innerText(), /Light through the ice · 3\.0 s/);
    await setControl(page, '#media-seek', 3.75);
    await wait(() => {
      const state = window.ant021Review.snapshot();
      return state.performance.id === 'light-through-ice' && state.performance.elapsed > .5 && state.media.master.paused;
    });
    const afterRearSeek = await snapshot();
    assert.deepEqual(afterRearSeek.performance.bindings.master, [{ scene: 'light-through-ice', time: stableTimes.master }]);
    for (const slot of slots.slice(0, -1)) assert.equal(afterRearSeek.media[slot].time, stableTimes[slot]);
    assert.equal(afterRearSeek.frontFilm.name, approvedFilm);
    await tap('#play-archive-scene');
    await wait(() => {
      const state = window.ant021Review.snapshot();
      return state.performance.id === 'light-through-ice' && !state.media.master.paused && state.media.master.time > 3.25;
    });
    await tap('#media-pause');
    const afterRearPreview = await snapshot();
    assert.equal(afterRearPreview.media.master.paused, true);
    for (const slot of slots.slice(0, -1)) assert.equal(afterRearPreview.media[slot].time, stableTimes[slot]);

    await slotSelect.selectOption('D');
    await tap('#media-play');
    await wait(position => window.ant021Review.snapshot().media.D.time > position + .25, stableTimes.D);
    await tap('#media-pause');
    const afterBayPlayback = await snapshot();
    assert.equal(afterBayPlayback.media.D.paused, true);
    assert.equal(afterBayPlayback.media.master.time, afterRearPreview.media.master.time);
    for (const slot of slots.filter(slot => slot !== 'D' && slot !== 'master')) {
      assert.equal(afterBayPlayback.media[slot].time, stableTimes[slot]);
    }

    await slotSelect.selectOption('front');
    await wait(() => window.ant021Review.snapshot().frontFilm.applied);
    if (await page.locator('#media-pause').isEnabled()) await tap('#media-pause');
    await setControl(page, '#media-seek', 24);
    await wait(() => Math.abs(window.ant021Review.snapshot().frontFilm.time - 24) < .12);
    const afterFrontSeek = await snapshot();
    assert.deepEqual(afterFrontSeek.media, afterBayPlayback.media);
    assert.equal(afterFrontSeek.frontFilm.name, approvedFilm);
    await wait(filenames => filenames.every(name => window.rearVideoDraws[name]), slots.map(slot => afterFrontSeek.media[slot].name));
    const rearDraws = await page.evaluate(() => window.rearVideoDraws);
    const masterDraw = rearDraws[afterFrontSeek.media.master.name];
    for (const slot of slots.slice(0, -1)) {
      const draw = rearDraws[afterFrontSeek.media[slot].name];
      assert.ok(draw.width < masterDraw.width && draw.height === masterDraw.height);
    }
    await slotSelect.selectOption('E');
    await tap('#media-reset');
    const afterBayRestore = await snapshot();
    assert.equal(afterBayRestore.media.E, null);
    for (const slot of slots.filter(slot => slot !== 'E')) assert.deepEqual(afterBayRestore.media[slot], afterFrontSeek.media[slot]);
    await slotSelect.selectOption('master');
    await tap('#media-reset');
    const afterRearRestore = await snapshot();
    assert.equal(afterRearRestore.media.master, null);
    assert.equal(afterRearRestore.frontFilm.name, approvedFilm);
    for (const slot of slots.slice(0, -1)) assert.deepEqual(afterRearRestore.media[slot], afterBayRestore.media[slot]);

    await tab('sound');
    await tap('[data-sound-toggle]');
    await wait(() => document.querySelector('[data-sound-state]').textContent === 'Headphones on');
    const audio = await page.evaluate(() => window.startedAudioBuffers);
    assert.equal(audio.length, 3);
    assert.ok(audio.every(voice => voice.loop && voice.seconds > 0 && voice.context === 'running'));
    await tab('media');
    await tap('.bay-btn[data-bay="E"]');
    await tap('#btn-zone-event');
    await wait(() => window.startedAudioBuffers.some(voice => !voice.loop && voice.seconds > 0 && voice.context === 'running'));
    const localAudio = await page.evaluate(() => window.startedAudioBuffers.find(voice => !voice.loop));

    await tab('ice');
    await setControl(page, '#show-time', 0);
    await tab('automation');
    await tapAutomation('New run');
    await page.getByRole('textbox', { name: 'Run name' }).fill('Mobile room transport QA');
    await tab('light');
    await page.locator('#room-light-target').selectOption('WEST-01');
    const baseline = (await snapshot()).roomLighting.fixtures;
    await page.locator('#room-light-power').selectOption('on');
    await setControl(page, '#room-light-level', 37);
    await setControl(page, '#room-light-colour', '#35adc8');
    const alteredLight = (await snapshot()).roomLighting;
    assert.notDeepEqual(alteredLight.fixtures['WEST-01'], baseline['WEST-01']);
    assert.deepEqual(alteredLight.fixtures['WEST-02'], baseline['WEST-02']);
    assert.deepEqual(alteredLight.overrides['WEST-01'], { on: true, level: .37, colour: '#35adc8' });
    await tab('sound');
    await setControl(page, '#review-sound-master', 41);
    await tab('automation');
    await tap('#automation-console summary');
    await page.getByRole('spinbutton', { name: 'Cue frame' }).fill('60');
    await tapAutomation('Add current settings');
    await page.getByRole('spinbutton', { name: 'Cue frame' }).fill('900');
    await tapAutomation('Set run end');
    await tapAutomation('Save run');
    const authored = (await snapshot()).automation;
    assert.equal(authored.fps, 30);
    assert.equal(authored.run.cues[0].frame, 60);
    assert.equal(authored.run.cues[0].state.sound.master, 41);
    assert.deepEqual(authored.run.cues[0].state.lights.fixtures['WEST-01'], alteredLight.overrides['WEST-01']);
    assert.deepEqual(authored.savedRuns, ['Mobile room transport QA']);

    await tab('light');
    await page.getByRole('button', { name: 'Return to cue', exact: true }).tap();
    await tab('sound');
    await setControl(page, '#review-sound-master', 100);
    await tab('automation');
    await tapAutomation('Replay');
    await tab('ice');
    await setControl(page, '#show-time', 3);
    await wait(() => {
      const state = window.ant021Review.snapshot();
      return state.automation.replaying && state.roomLighting.overrides['WEST-01']?.level === .37;
    });
    assert.equal(await page.locator('#review-sound-master').inputValue(), '41');
    await tab('automation');
    await tapAutomation('Stop replay');
    const final = await snapshot();
    assert.equal(final.automation.replaying, false);
    assert.equal(final.roomLighting.overrides['WEST-01'], undefined);
    assert.equal(await page.locator('#review-sound-master').inputValue(), '100');
    assert.deepEqual(errors, []);

    console.log(JSON.stringify({ viewport: '390 × 664', approvedFilm, approvedHash,
      media: afterFrontSeek.media, rearBinding: afterRearSeek.performance.bindings.master, rearDraws,
      independentRearPreview: true, independentRestores: ['E', 'master'],
      frontSeek: afterFrontSeek.frontFilm.time, light: alteredLight.overrides['WEST-01'],
      sound: { ambience: audio, bayELocalEvent: localAudio }, automation: { cueFrame: authored.run.cues[0].frame, endFrame: authored.run.endFrame,
        replayedLightsAndSound: true, restoredManualControls: true } }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
