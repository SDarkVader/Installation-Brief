/* Run against the local Act 1 server with Playwright and Chromium available. */
const assert = require('node:assert/strict');
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const origin = process.argv[2] || 'http://127.0.0.1:4174';
const bays = 'ABCDEFGH';

async function setSlider(page, selector, value) {
  await page.locator(selector).evaluate((input, value) => {
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: process.env.ANT021_GPU ? ['--no-sandbox','--use-angle=d3d11'] : ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Leave headless software WebGL time to process touch events between renders.
    if (!process.env.ANT021_GPU) await page.addInitScript(frameDelay => {
      const requestFrame = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => setTimeout(() => requestFrame(callback), frameDelay);
      window.cancelAnimationFrame = clearTimeout;
    }, Number(process.env.ANT021_SOFTWARE_FRAME_MS) || 8000);
    const tab = name => page.locator(`[data-review-tab="${name}"]`);
    const isolate = page.locator('#btn-isolate-cell');
    const snapshot = () => page.evaluate(() => window.ant021Review.snapshot());
    const waitFor = (predicate, argument) => page.waitForFunction(predicate, argument, { polling: 200, timeout: 90000 });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await waitFor(() => window.ant021Review?.snapshot().loaded || document.querySelector('#status-dot.error'));
    assert.equal((await snapshot()).loaded, true, await page.locator('#loading-progress').innerText());
    assert.equal(await page.evaluate(() => innerWidth), 390);

    await tab('ice').tap();
    await page.locator('#cell-bay').selectOption('E');
    await isolate.tap();
    await setSlider(page, '#slider-cell-height', 65);
    const solo = await snapshot();
    assert.equal(solo.isolated, 'E-00-00');
    assert.equal(solo.ice.solo, 'E-00-00');
    assert.equal(solo.roomVisible, false);
    assert.equal(solo.ice.movedCount, 1);

    await tab('media').tap();
    await page.locator('.bay-btn[data-bay="E"]').tap();
    const restored = await snapshot();
    assert.equal(restored.isolated, null, 'Films & archive must release isolated E-00-00');
    assert.equal(restored.ice.solo, null);
    assert.equal(restored.roomVisible, true);
    assert.equal(restored.cameraType, 'PerspectiveCamera');
    assert.equal(restored.ice.cellCount, 800);
    assert.deepEqual(restored.ice.bays, Object.fromEntries([...bays].map(bay => [bay, 100])));
    assert.match(await page.locator('#bay-inspector').innerText(), /^E ·/);

    await page.locator('#select-media-slot').selectOption('front');
    await waitFor(() => window.ant021Review.snapshot().frontFilm.applied);
    if (await page.locator('#media-pause').isEnabled()) await page.locator('#media-pause').tap();
    await setSlider(page, '#media-seek', 22);
    await waitFor(() => Math.abs(window.ant021Review.snapshot().frontFilm.time - 22) < .15);

    const scenes = page.locator('#archive-scene');
    const choices = await scenes.locator('option').evaluateAll(options => options.map(option => option.value));
    assert.equal(choices.length, 8);
    assert.equal(new Set(choices).size, 8);
    await scenes.selectOption(choices.at(-1));
    await page.locator('#play-archive-scene').tap();
    try {
      await waitFor(() => {
        const state = window.ant021Review.snapshot();
        return state.performance?.sceneIndex === 7 && state.ice.movedCount > 0;
      });
    } catch (error) {
      const state = await snapshot();
      throw Error(`Scene preview stopped at ${state.performance?.id}, cue frame ${state.cueFrame}, ` +
        `film ${state.frontFilm.time}s and ${state.ice.movedCount} moving pieces`, { cause: error });
    }
    const scene = await snapshot();
    assert.equal(scene.ice.solo, null);
    assert.equal(scene.roomVisible, true);
    assert.equal(scene.ice.cellCount, 800);
    assert.equal(scene.ice.axis, 'vertical');
    assert.equal(scene.ice.rotation, false);
    assert.ok(Number.isFinite(scene.performance.shotTime));
    assert.ok(scene.performance.wallFinish);
    assert.ok(scene.frontFilm.time >= scene.performance.shotTime - .1 || scene.frontFilm.time < 10);
    await tab('ice').tap();
    assert.equal(await page.locator('#ice-scene').inputValue(), choices.at(-1));
    await page.locator('#show-run').tap();
    await isolate.tap();
    assert.equal((await snapshot()).show.running, true, 'Inspecting one piece must leave the active scene clock running');
    await page.locator('#btn-exit-ice-inspection').tap();
    const returned = await snapshot();
    assert.equal(returned.ice.solo, null);
    assert.equal(returned.roomVisible, true);
    assert.equal(returned.show.running, true);

    const { ICE_SCENES } = await import('../dist/ice-performance.js');
    const sceneCoverage = [];
    for (const score of ICE_SCENES) {
      const moved = new Set();
      const duration = 782 / 24;
      const delay = (score.footageSecond - score.start % duration + duration) % duration;
      const peak = Math.round(score.start + delay + score.motionPeak);
      await setSlider(page, '#show-time', peak);
      try {
        await waitFor(finish => {
          const state = window.ant021Review.snapshot();
          return state.water.emphasis === finish && state.frontFilm.applied &&
            Math.abs(state.frontFilm.time - state.show.seconds % state.frontFilm.duration) < .15;
        }, score.wall.finish);
      } catch (error) {
        const state = await snapshot();
        throw Error(`${score.id} at ${peak}s: wall ${state.water.emphasis}, film ${state.frontFilm.time}s ` +
          `of ${state.frontFilm.duration}s, show ${state.show.seconds}s`, { cause: error });
      }
      for (const difference of [0, -2, 2]) {
        if (difference) await setSlider(page, '#show-time', peak + difference);
        const state = await snapshot();
        assert.equal(state.performance.sceneIndex, score.index);
        assert.equal(state.performance.id, score.id);
        assert.equal(state.water.emphasis, score.wall.finish);
        assert.equal(state.roomVisible, true);
        for (const cell of state.ice.cells) {
          if (Math.abs(cell.offset) > 1e-7) moved.add(cell.id);
        }
      }
      assert.equal(moved.size, 800, `Every piece must move during ${score.title}`);
      sceneCoverage.push({ id: score.id, moved: moved.size, finish: score.wall.finish });
    }

    await isolate.tap();
    await page.locator('#btn-reset-view').tap();
    const reset = await snapshot();
    assert.equal(reset.isolated, null);
    assert.equal(reset.roomVisible, true);
    assert.equal(reset.preset, 'visitor');

    assert.deepEqual(errors, []);
    if (process.env.ANT021_SCREENSHOT) await page.screenshot({path:process.env.ANT021_SCREENSHOT});
    console.log(JSON.stringify({ viewport: '390 × 664', isolated: solo.isolated, restoredBays: restored.ice.bays,
      frontFilm: restored.frontFilm.name, scenes: sceneCoverage }));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
