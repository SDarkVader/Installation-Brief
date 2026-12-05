"""Run against the local full-room server to capture native positional sound evidence."""

from pathlib import Path
from base64 import b64decode
import json
import os
import subprocess
import sys
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright


NATIVE_AUDIO = '''
window.cellSoundNative = [];
// Leave enough time for UI input between the full software-WebGL draws.
const schedule = requestAnimationFrame.bind(window);
window.paintCellSoundWitness = () => new Promise(resolve => schedule(() => schedule(resolve)));
window.requestAnimationFrame = callback => setTimeout(() => {
  if (!window.freezeCellSoundWitness) schedule(callback);
}, 1200);
window.cancelAnimationFrame = clearTimeout;
const outgoing=new WeakMap(), connect=AudioNode.prototype.connect;
AudioNode.prototype.connect=function(destination,...rest){
  outgoing.set(this,destination);
  return connect.call(this,destination,...rest);
};
const start=AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start=function(...args){
  const gain=outgoing.get(this), spatial=outgoing.get(gain);
  if(spatial instanceof PannerNode) window.cellSoundNative.push({
    model:spatial.panningModel,loop:this.loop,duration:this.buffer.duration,gain:gain.gain.value,
    position:[spatial.positionX.value,spatial.positionY.value,spatial.positionZ.value]
  });
  return start.apply(this,args);
};
'''
TEST_WIDTH = 1120
TEST_HEIGHT = 850


def check(page, origin, output, display):
    snapshot = 'window.ant021Review.snapshot()'
    storage = 'JSON.parse(localStorage.getItem("ant021.cell-sound-map.v1")).assignments'
    shots = 'window.cellSoundNative.filter(node=>!node.loop)'
    id = 'H-09-09'
    errors = []
    assets = {}
    def page_error(error):
        errors.append(str(error))
        print(error, flush=True)

    page.on('pageerror', page_error)
    page.on('response', lambda response: assets.update({response.url.rsplit('/', 1)[1]: response.status})
            if '/media-review/sound/' in response.url else None)

    def click(selector):
        x, y = page.locator(selector).evaluate('''node=>{
          if(node.disabled) throw Error('Disabled test button: ' + node.id);
          node.scrollIntoView({block:'center',behavior:'instant'});
          const rect=node.getBoundingClientRect();
          return [rect.x+rect.width/2,rect.y+rect.height/2];
        }''')
        page.mouse.click(x, y)

    page.add_init_script(NATIVE_AUDIO)
    page.goto(origin, wait_until='domcontentloaded')
    page.wait_for_function(f'(window.ant021Review && {snapshot}.loaded) || document.querySelector("#status-dot.error")',
                           polling=200, timeout=90000)
    assert page.evaluate(f'{snapshot}.loaded'), page.locator('#loading-progress').inner_text()
    print('Loaded the full room', flush=True)
    actual = page.evaluate(f'{snapshot}.ice')
    assert actual['cellCount'] == 800 and list(actual['bays'].values()) == [100]*8

    click('[data-review-tab="ice"]')
    page.locator('#cell-bay').select_option('F')
    page.locator('#cell-sound').select_option('brash-ice')
    click('#cell-sound-preview')
    page.get_by_text('Enable headphone sound in Sound to hear the preview.').wait_for()
    assert page.evaluate('cellSoundNative.length') == 0
    click('#cell-sound-bay')
    page.get_by_text('Sound applied to 100 nodes in Bay F.').wait_for()
    bulk = page.evaluate(storage)
    assert len(bulk) == 100 and all(key.startswith('F-') and value == 'brash-ice' for key, value in bulk.items())

    page.locator('#cell-select').select_option('F-09-02')
    page.locator('#cell-sound').select_option('ice-fracture')
    revised = page.evaluate(storage)
    assert revised == {**bulk, 'F-09-02': 'ice-fracture'}
    page.locator('#cell-bay').select_option('H')
    page.locator('#cell-select').select_option(id)
    assert page.locator('#cell-sound').input_value() == ''
    page.locator('#cell-sound').select_option('landing-rope')
    assert page.evaluate(storage) == {**revised, id: 'landing-rope'}
    print('Verified 100 Bay F writes and independent addresses', flush=True)

    click('[data-review-tab="sound"]')
    click('[data-sound-toggle]')
    page.get_by_text('Headphones on', exact=True).wait_for(timeout=20000)
    assert page.evaluate('cellSoundNative.filter(node=>node.loop).length') == 3
    click('[data-review-tab="ice"]')

    def room_cell():
        return page.evaluate(f'{snapshot}.ice.cells.find(node=>node.id==={json.dumps(id)})')

    def slider(selector, value):
        page.locator(selector).evaluate('''(input,value)=>{
          input.value=String(value); input.dispatchEvent(new Event('input',{bubbles:true}));
        }''', value)

    at_rest = room_cell()
    click('#cell-sound-preview')
    page.wait_for_function(f'{shots}.length === 1', polling=100, timeout=20000)
    preview = page.evaluate(f'{shots}[0]')

    slider('#slider-cell-height', 10)
    at_onset = room_cell()
    page.wait_for_function(f'{shots}.length === 2', polling=100, timeout=20000)
    onset = page.evaluate(f'{shots}[1]')
    assert abs(at_onset['center'][1]-at_rest['center'][1]-.01) < 1e-6
    slider('#slider-cell-height', 20)
    page.wait_for_timeout(250)
    assert page.evaluate(f'{shots}.length') == 2
    slider('#slider-cell-height', 0)
    slider('#slider-cell-height', -8)
    rearms = room_cell()
    page.wait_for_function(f'{shots}.length === 3', polling=100, timeout=20000)
    second = page.evaluate(f'{shots}[2]')
    for sound, cell in [(preview, at_rest), (onset, at_onset), (second, rearms)]:
        assert sound['model'] == 'HRTF' and sound['duration'] > 0 and 0 < sound['gain'] <= .71
        assert max(abs(a-b) for a,b in zip(sound['position'],cell['center'])) < 1e-5
    print('Verified native preview, movement onset, and rearm', flush=True)

    click('#btn-isolate-cell')
    slider('#slider-cue-frame', 3930)
    click('#btn-cue-pause')
    page.wait_for_timeout(500)
    assert page.evaluate(f'{shots}.length') == 3
    click('#btn-cue-reset')
    top = page.locator('#cell-bay').evaluate('(node)=>node.getBoundingClientRect().top')
    if top < 80 or top > 460:
        page.locator('#cell-bay').evaluate('(node)=>node.scrollIntoView({block:"center"})')
    assert page.locator('#cell-sound').input_value() == 'landing-rope'
    screenshot = output / 'cell-sound-in-room.png'
    receipt_path = output / 'cell-sound-in-room.json'
    assert not errors, errors
    receipt = {
        'status': 'native audio verified', 'browser': 'Chromium native Web Audio / HRTF', 'scope': 'local full room',
        'nativeCells': actual['cellCount'], 'bulkBay': 'F', 'bulkWrites': len(bulk), 'outsideBayWrites': 0,
        'sameBayOverride': {'address': 'F-09-02', 'clip': revised['F-09-02'], 'neighborsKept': 99},
        'individualOverride': {'address': id, 'clip': 'landing-rope'},
        'nativePreview': {**preview, 'modeledPosition': at_rest['center']},
        'nativeMovementOnset': {**onset, 'modeledPosition': at_onset['center'], 'measuredOffsetM': at_onset['offset']},
        'nativeAfterReturn': {**second, 'modeledPosition': rearms['center'], 'measuredOffsetM': rearms['offset']},
        'noRepeatWhileHeldOrScrubbed': True, 'ambientLoopsWhenEnabled': 3, 'mutedOnInitialLoad': True,
        'clipResponses': assets, 'pageErrors': errors,
    }
    receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
    page.evaluate('''async () => {
      window.freezeCellSoundWitness=true;
      document.getElementById('viewport').style.visibility='hidden';
      await window.paintCellSoundWitness();
    }''')
    if display:
        page.wait_for_timeout(500)
        left, top, width, height = page.locator('#control-rail').evaluate('''node=>{
          const r=node.getBoundingClientRect();
          const chrome=window.outerHeight-window.innerHeight;
          const x=Math.max(0,Math.floor(r.left-6));
          const y=Math.max(0,Math.floor(r.top+chrome-4));
          return [x,y,Math.min(window.outerWidth-x,Math.ceil(r.width+10)),Math.min(552,window.outerHeight-y)];
        }''')
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'x11grab', '-framerate', '1',
                        '-video_size', f'{TEST_WIDTH}x{TEST_HEIGHT}', '-i', display,
                        '-vf', f'crop={width}:{height}:{left}:{top}', '-frames:v', '1', str(screenshot)],
                       check=True, timeout=18)
    else:
        capture = page.context.new_cdp_session(page)
        result = capture.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': False})
        screenshot.write_bytes(b64decode(result['data']))
    print(f'Captured {screenshot}', flush=True)
    receipt['screenshot'] = screenshot.name
    receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')

    page.locator('#cell-sound').select_option('')
    assert page.evaluate(storage) == revised
    assert page.locator('#cell-sound-preview').is_disabled()
    page.locator('#cell-sound').select_option('landing-rope')
    readback = page.context.new_page()
    probe = urljoin(origin,'/qa-cell-sound-readback')
    readback.route(probe, lambda route: route.fulfill(content_type='text/html', body='<div id="sound"></div>'))
    readback.add_init_script(NATIVE_AUDIO)
    readback.goto(probe, wait_until='domcontentloaded')
    saved = readback.evaluate('''async id=>{
      const {createCellSoundMap}=await import('/cell-sound-map.mjs');
      const {createReviewSound}=await import('/review-sound.js');
      createReviewSound(document.getElementById('sound'));
      return {clip:createCellSoundMap().get(id),sources:cellSoundNative.length,
        enabled: document.querySelector('[data-sound-toggle]').getAttribute('aria-pressed')};
    }''',id)
    assert saved == {'clip': 'landing-rope', 'sources': 0, 'enabled': 'false'}
    readback.close()
    assert not errors, errors
    receipt['status'] = 'pass'
    receipt['individualOverride'].update(freshSameOriginDocumentPersisted=True, clearVerified=True)
    receipt['mutedInFreshSameOriginDocument'] = True
    return receipt


def main():
    origin = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4174/'
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent
    output.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ANT021_QA_DISPLAY')
    args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    if display:
        args += ['--kiosk', '--window-position=0,0', f'--window-size={TEST_WIDTH},{TEST_HEIGHT}']
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path='/usr/bin/chromium', args=args, headless=not display,
            env={**os.environ, 'DISPLAY': display} if display else None)
        context = browser.new_context(no_viewport=True) if display else browser.new_context(
            viewport={'width': TEST_WIDTH, 'height': TEST_HEIGHT}, device_scale_factor=.78)
        page = context.new_page()
        receipt = check(page, origin, output, display)
        browser.close()
    path = output / 'cell-sound-in-room.json'
    path.write_text(json.dumps(receipt, indent=2) + '\n')
    print(path)


if __name__ == '__main__':
    main()
