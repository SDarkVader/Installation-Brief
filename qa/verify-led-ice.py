"""Check the staged LED desk in local Chromium using simulated fixture outputs."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ICE = [f'ICE-{letter}' for letter in 'ABCDEFGH']
STORAGE = 'ant021.agy.v03.led-cues'


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/':
            return super().do_GET()
        page = b'<!doctype html><meta charset="utf-8"><title>LED bench</title><main id="desk"></main>'
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.send_header('Content-Length', str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def log_message(self, *_):
        pass


def check(page):
    def mount():
        return page.evaluate('''async ids => {
            const {createLedControls, normalizeLedCues} = await import('/led-controls.js');
            const THREE = await import('/vendor/three.module.min.js');
            const output = {};
            const fixtures = Object.fromEntries(ids.map(id => [id, {
                colour:'#a9d7ff', apply(value) { output[id] = value; }
            }]));
            const spot = new THREE.SpotLight('#e7d3bb', 3);
            const scene = new THREE.Scene();
            scene.add(spot, spot.target);
            spot.name = 'LX07';
            const wall = new THREE.PointLight('#cbdfe8', 2);
            wall.name = 'AGY_WallLight_E01_1';
            scene.add(wall);
            const waterWrites = [];
            const wallWater = {setLighting: value => waterWrites.push(value)};
            const desk = createLedControls({THREE, scene, fixtures, wallWater, container:'#desk'});
            window.led = {output, desk, spot, wall, waterWrites, normalizeLedCues};
            return desk.getState();
        }''', ICE)

    baseline = mount()
    selector = page.locator('#led-target')
    assert selector.locator('optgroup[label="Ice bay illumination"] option').evaluate_all('(opts)=>opts.map(o=>o.value)') == ICE
    assert selector.locator('option').count() == 34
    assert all(baseline['effective'][id]['intensity'] == 0 for id in ICE)
    assert all(baseline['fixtureBindings'][id] == 1 for id in ICE)

    def edit(field, value):
        page.locator(f'#led-{field}').evaluate('''(input,value)=>{
            input.value=value;
            input.dispatchEvent(new Event('input',{bubbles:true}));
        }''', str(value))

    selector.select_option('ICE-E')
    assert page.locator('.ant-led-status').inner_text().startswith('Following Orientation. Linked to this ice bay.')
    assert page.locator('#led-aim-0').count() == 0
    edit('colour', '#ff622d')
    edit('white', .25)
    edit('level', .8)
    fading = page.evaluate('led.output["ICE-E"]')
    assert 0 < fading['intensity'] < .8
    page.evaluate('led.desk.update(10)')
    assert page.evaluate('led.output["ICE-E"]') == {
        'id': 'ICE-E', 'colour': '#ff622d', 'intensity': .8, 'white': .25, 'aim': None,
    }
    assert page.evaluate('led.output["ICE-F"].intensity') == 0
    assert page.evaluate('[led.spot.intensity,led.wall.intensity,led.waterWrites.length]') == [3, 2, 0]

    page.locator('#led-mood').select_option('1')
    edit('colour', '#246efa')
    edit('level', .4)
    assert page.evaluate('led.output["ICE-E"].colour') == '#ff622d'
    page.locator('#led-preview-mood').check()
    page.evaluate('led.desk.update(10)')
    assert page.evaluate('led.output["ICE-E"].intensity') == .4
    assert page.evaluate('led.output["ICE-E"].colour') == '#246efa'
    page.locator('#led-preview-mood').uncheck()
    page.evaluate('led.desk.setShowPhase(1); led.desk.update(10)')
    assert page.evaluate('led.output["ICE-E"].colour') == '#246efa'

    selector.select_option('ICE-F')
    page.locator('#led-solo').check()
    page.evaluate('led.desk.update(10)')
    assert page.evaluate('led.output["ICE-E"].intensity') == 0
    page.locator('#led-solo').uncheck()
    page.evaluate('led.desk.setShowPhase(0); led.desk.update(10)')

    with page.expect_download() as exported:
        page.get_by_role('button', name='Export cues').click()
    cue = json.loads(Path(exported.value.path()).read_text())
    assert cue['phases'][0]['targets']['ICE-E']['colour'] == '#ff622d'
    assert cue['phases'][1]['targets']['ICE-E']['colour'] == '#246efa'
    assert all(len(phase['targets']) == 34 for phase in cue['phases'])

    page.reload()
    state = mount()
    assert state['cue'] == cue and state['effective']['ICE-E']['intensity'] == .8
    assert state['preview'] is False and state['solo'] is False

    stable = json.dumps(cue)
    for mutation in (
        "v.phases[0].targets['ICE-E'].colour = '#zz8899'",
        "v.phases[0].targets['ICE-E'].aim = [1,1,1]",
        "v.phases[0].targets['ICE-E'].white = '0.4'",
        "v.phases[0].targets['ICE-E'].level = 1.6",
        "v.phases[0].targets['ICE-Z'] = v.phases[0].targets['ICE-E']",
        "delete v.phases[0].targets.LX03",
        "v.phases[0].fixtures = []",
    ):
        assert page.evaluate(f'''(saved)=>{{
            const v=JSON.parse(saved);
            {mutation};
            return !led.desk.importCues(v) && JSON.stringify(led.desk.getState().cue)===localStorage.getItem('{STORAGE}');
        }}''', stable), mutation

    old = json.loads(stable)
    for phase in old['phases']:
        for id in ICE:
            del phase['targets'][id]
    old['phases'][0]['targets']['E01'].update(level=.37, colour='#11bb90')
    assert page.evaluate('''value=>{const result=led.normalizeLedCues(value);return result?.phases[0].targets['ICE-A'].level}''', old) == 0
    old['phases'][3]['targets']['ICE-H'] = cue['phases'][0]['targets']['ICE-E']
    page.locator('#led-import').set_input_files({'name': 'cues.json', 'mimeType': 'application/json', 'buffer': json.dumps(old).encode()})
    page.wait_for_function("document.querySelector('.ant-led-status').textContent === 'LED cues imported.'")
    page.evaluate('led.desk.update(10)')
    assert page.evaluate('led.output["ICE-E"].intensity') == 0
    assert page.evaluate('led.wall.intensity') == .74
    assert page.evaluate('led.desk.getState().cue.phases[3].targets["ICE-H"].colour') == '#ff622d'
    assert page.evaluate('''()=>{
        const fixtures=Array.from({length:8},(_,i)=>({id:`LX0${i+1}`,on:true,color:'#116677',power:15}));
        const legacy={version:1,phases:Array.from({length:4},()=>({fixtures})),optics:{LX07:{aim:[4,1.45,6.02]}}};
        const first=led.normalizeLedCues(legacy).phases[0].targets;
        return first['ICE-A'].level===0 && JSON.stringify(first.LX07.aim)==='[4,1.45,-6.02]';
    }''')

    independent = page.evaluate('''ids=>{
        for (const [index,id] of ids.entries()) led.desk.editTarget(id,{level:(index+1)/10},0);
        led.desk.update(10);
        return ids.map(id=>led.output[id].intensity);
    }''', ICE)
    assert independent == [index / 10 for index in range(1, 9)]
    edit('master', .5)
    page.evaluate('led.desk.update(10)')
    assert page.evaluate('led.output["ICE-H"].intensity') == .4

    page.evaluate('led.desk.editTarget("ICE-E",{level:1},0); led.desk.update(10); led.desk.dispose()')
    assert page.evaluate('led.output["ICE-E"].intensity') == 0


def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT / 'dist'))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=shutil.which('chromium'), args=['--no-sandbox'])
            page = browser.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            check(page)
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print('34 targets, eight independent ice outputs, fades, phase preview, round-trip cues and legacy imports passed.')


if __name__ == '__main__':
    main()
