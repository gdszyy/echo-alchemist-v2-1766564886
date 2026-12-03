"""Exercise legacy and new checkpoints at different physical viewport sizes."""
import argparse
import json
import subprocess
from functools import partial
from pathlib import Path
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from combat_magazine_play import read_storage

PORTRAIT = {'width': 390, 'height': 844}
LANDSCAPE = {'width': 844, 'height': 390}
OBSERVE = """() => {
    const r = game.canvas.getBoundingClientRect();
    const active = game.enemies.filter(e => e.active && e.pos.y > 0);
    return {css:[r.width,r.height], world:[game.width,game.height],
        outside:active.filter(e => e.pos.x + e.width/2 > game.width + 1 || e.pos.x - e.width/2 < -1).length,
        rightEdge:Math.max(...active.map(e => e.pos.x + e.width/2)),
        round:game.round, ammo:game.ammoQueue.length, defense:game.defeatLineY};
}"""
PEGS = '()=>game.pegs.map(p=>[p.type,p.level,p.pos.x,p.pos.y])'

def run(url, output):
    output.mkdir(parents=True, exist_ok=True)
    record = {'errors': []}
    legacy = Path(__file__).parent / 'fixtures/magazine-legacy-v2.json.gz'
    with sync_playwright() as p:
        b = launch_gpu_chrome(p.chromium)
        for build in ('before', 'after'):
            ctx = b.new_context(viewport=PORTRAIT, has_touch=True, is_mobile=True,
                                ignore_https_errors=True, storage_state=read_storage(legacy, url))
            page = ctx.new_page()
            page.set_default_timeout(18000)
            page.on('pageerror', lambda e: record['errors'].append(str(e)))
            if build == 'before':
                # Serve the two baseline modules that own viewport and input state.
                for module in ('src/core.js', 'src/game_system.js'):
                    source = subprocess.check_output(['git', 'show', '32fff1b:' + module])
                    def serve(route, *, body):
                        return route.fulfill(body=body, content_type='text/javascript')
                    page.route('**/' + module + '*', partial(serve, body=source))
            page.goto(url, wait_until='domcontentloaded', timeout=90000)
            page.locator('#meta-continue-btn').tap()
            page.wait_for_function('()=>game.phase==="combat"')
            page.wait_for_timeout(2300)
            old = record['oldSave-' + build] = page.evaluate(OBSERVE)
            page.screenshot(path=output / ('viewport-' + build + '.png'))
            if build == 'before':
                assert old['outside'] > 0, old
            else:
                assert old['outside'] == 0 and old['world'][0] == 480, old
            ctx.close()
        ctx = b.new_context(viewport=PORTRAIT, has_touch=True, is_mobile=True,
                            ignore_https_errors=True, storage_state=read_storage(legacy, url))
        page = ctx.new_page()
        page.set_default_timeout(18000)
        page.on('pageerror', lambda e: record['errors'].append(str(e)))
        page.goto(url, wait_until='domcontentloaded', timeout=90000)
        page.locator('[onclick*="meta_startRun"]').first.tap()
        card = page.locator('#relic-container .relic-card').first
        card.tap()
        if card.is_visible():
            card.tap()
        page.wait_for_function('()=>game.phase==="gathering"')
        page.wait_for_timeout(1800)
        original = record['newRun'] = page.evaluate(OBSERVE)
        pegs = page.evaluate(PEGS)
        assert pegs
        page.set_viewport_size(LANDSCAPE)
        page.wait_for_function('()=>game.canvas.getBoundingClientRect().width < 260')
        assert page.evaluate(PEGS) == pegs, 'Rotation rerolled the board'
        rotated = record['rotatedGathering'] = page.evaluate(OBSERVE)
        assert rotated['world'] == original['world'] and rotated['outside'] == 0
        assert rotated['css'][0] < original['css'][0]
        page.reload(wait_until='domcontentloaded')
        page.locator('#meta-continue-btn').tap()
        page.wait_for_function('()=>game.phase==="gathering"')
        assert page.evaluate(PEGS) == pegs, 'A new-format checkpoint changed the board'
        record['newSaveViewport'] = page.evaluate('()=>JSON.parse(localStorage.getItem("echo_alchemist_run_state")).worldViewport')
        assert record['newSaveViewport']['width'] == original['world'][0]
        page.wait_for_function('''()=>game.workshopState?.active
            && ['choice','ready'].includes(game.workshopState.status)''')
        grind = page.locator('#workshop-hud [data-workshop-action="grind"]')
        if grind.is_visible():
            grind.tap()
        # Record the public drop event's starting positions without adding a physics tick.
        observed = page.evaluate_handle("""() => {
            let resolve;
            const result = new Promise(r => resolve = r);
            function watch(){
                if (game.dropBalls.length) resolve(game.dropBalls.map(b=>b.pos.x));
                else requestAnimationFrame(watch);
            }
            requestAnimationFrame(watch);
            return {result};
        }""")
        rect = page.locator('#gameCanvas').bounding_box()
        landing_x = .66 * original['world'][0]
        landing = page.evaluate("""fx => {
            const canvas = document.querySelector('#gameCanvas');
            const r = canvas.getBoundingClientRect();
            for (const fy of [.28,.27,.26,.25,.29,.24]) {
                const x = r.x + r.width * fx, y = r.y + r.height * fy;
                if ([y-4,y,y+4].every(sampleY => document.elementFromPoint(x,sampleY) === canvas))
                    return [x,y];
            }
            return null;
        }""", .66)
        assert landing, [rect, page.evaluate("""() => ({
            phase:game.phase,status:game.workshopState?.status,
            hud:document.querySelector('#workshop-hud')?.getBoundingClientRect().toJSON()
        })""")]
        page.touchscreen.tap(*landing)
        page.wait_for_function('''(x)=>game.workshopState?.status==="ready"
            && Math.abs(game.workshopState.launchX-x)<2''',arg=landing_x)
        launch = page.locator('#workshop-hud [data-workshop-action="launch"]')
        page.wait_for_function("""() => {
            const button=document.querySelector('#workshop-hud [data-workshop-action="launch"]');
            if(!button) return false;
            const r=button.getBoundingClientRect();
            return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) === button;
        }""")
        launch_box = launch.bounding_box()
        page.touchscreen.tap(launch_box['x'] + launch_box['width'] / 2,
                             launch_box['y'] + launch_box['height'] / 2)
        page.wait_for_function(
            '()=>["launched","settled"].includes(game.workshopState?.status)')
        page.wait_for_function('()=>game.dropBalls.length>0')
        xs = record['threeDropX'] = observed.evaluate('w=>w.result')
        assert len(xs) == 3 and abs(sum(xs) / 3 - .66 * original['world'][0]) < 4, xs
        page.wait_for_function('()=>game.workshopState?.status==="settled"',timeout=70000)
        assert page.evaluate('()=>game.phase') == 'gathering'
        results = page.locator('#workshop-hud .workshop-results .workshop-result')
        results.first.wait_for(state='visible')
        assert results.count() == 3
        page.locator('#workshop-hud [data-workshop-action="emplace"]').tap()
        page.wait_for_function('()=>game.phase==="combat"',timeout=70000)
        record['combatBeforeSecondRotation'] = page.evaluate(OBSERVE)
        page.set_viewport_size(PORTRAIT)
        page.wait_for_function('()=>game.canvas.getBoundingClientRect().width > 380')
        record['combatAfterSecondRotation'] = page.evaluate(OBSERVE)
        assert record['combatBeforeSecondRotation']['world'] == record['combatAfterSecondRotation']['world']
        assert record['combatAfterSecondRotation']['outside'] == 0
        record['preservedPegs'] = len(pegs)
        assert not record['errors'], record['errors']
        record['passed'] = True
        ctx.close()
        b.close()
    (output / 'viewport.json').write_text(json.dumps(record,indent=2),encoding='utf8')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    run(args.url,args.output)
