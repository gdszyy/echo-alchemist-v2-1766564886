"""Play Echo Alchemist through its published controls; browser state is read-only."""
import argparse
import base64
import json
import time
from pathlib import Path

from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


READ_STATE = """() => {
    const g = window.game;
    const active = document.querySelector('.ui-overlay.active-phase');
    return {phase:g.phase, round:g.round, overlay:active?.id,
        shield:g.playerShield, ammo:g.ammoQueue?.length, marbles:g.marbleQueue?.length,
        falling:g.dropBalls?.length, energy:g.energyOrbs?.length,
        shots:g.projectiles?.length, burst:g.burstQueue?.length,
        workshop:g.workshopState?.status || null, launchX:g.workshopState?.launchX ?? null,
        pendingPacks:g.pendingWorkshopPacks?.length || 0,
        charging:!!g.isChargingShot, enemyTurn:!!g.isEnemyTurn,
        enemies:g.enemies?.filter(e => e.active).length,
        wheel:!!g.fortuneWheel?.active, spinning:!!g.isWheelSpinning,
        paused:!!g.isPaused, drawerOpen:!!g.ui?.isOpen,
        drawerExposed:!document.querySelector('#info-drawer')?.classList.contains('translate-y-full'),
        width:g.width,height:g.height};
}"""
# Standalone observation buffers keep every gameplay field read-only.
OBSERVE_HIT = """() => {
    const canvas = document.querySelector('#gameCanvas');
    const previous = document.createElement('canvas');
    previous.width = canvas.width;
    previous.height = canvas.height;
    const back = previous.getContext('2d');
    const samples = [];
    const shots = [];
    const start = performance.now();
    let frame = 0, target, previousTimers, last, done;
    const promise = new Promise(resolve => { done = resolve; });
    function observe(when) {
        const pegs = game.pegs || [];
        const balls = game.dropBalls || [];
        frame++;
        if (!target && previousTimers && balls.length) {
            const index = pegs.findIndex((p, i) => previousTimers[i] === 0 &&
                p.lit && p.litTimer >= 1 && p.litTimer <= 8);
            if (index >= 0) {
                target = {index, peg:pegs[index]};
                samples.push({...last, litTimer:0});
                shot('before', previous);
            }
        }
        if (target) {
            const p = target.peg;
            const nearest = balls.reduce((d, b) => Math.min(d, Math.hypot(
                b.pos.x - p.pos.x, b.pos.y - p.pos.y)), Infinity);
            samples.push({frame, ms:Math.round(when-start), litTimer:p.litTimer, lit:!!p.lit,
                          drops:balls.length, nearestBall:Number.isFinite(nearest) ? +nearest.toFixed(2) : null});
            if (shots.length === 1) shot('lit', canvas);
            if (shots.length === 2 && p.litTimer > 0 && p.litTimer <= 3) shot('decay', canvas);
            if (p.litTimer === 0 && !p.lit) {
                shot('ended', canvas);
                done({index:target.index, type:p.type, xy:[p.pos.x,p.pos.y],
                      canvas:[canvas.width,canvas.height], samples, shots});
                return;
            }
        } else {
            last = {frame, ms:Math.round(when-start), drops:balls.length};
            previousTimers = pegs.map(p => p.litTimer);
            back.drawImage(canvas,0,0);
        }
        if (when - start < 30000) requestAnimationFrame(observe);
        else done({error:'No complete natural contact within 30 s', samples});
    }
    function shot(label, source) {
        const x = Math.round(target.peg.pos.x * canvas.width / game.width);
        const y = Math.round(target.peg.pos.y * canvas.height / game.height);
        const region = document.createElement('canvas');
        region.width = region.height = 64;
        region.getContext('2d').drawImage(source,x-32,y-32,64,64,0,0,64,64);
        shots.push({label,frame:label === 'before' ? frame-1 : frame,
                    crop:[x-32,y-32,64,64],png:region.toDataURL('image/png').split(',')[1]});
    }
    requestAnimationFrame(observe);
    return {promise};
}"""

DIMS = {'desktop': (1366, 900), 'mobile': (390, 844)}


def play(args):
    width, height = DIMS[args.device]
    mobile = args.device == 'mobile'
    args.output.mkdir(parents=True, exist_ok=True)
    prefix = f'{args.build}-{args.device}'
    result = {'url': args.url, 'viewport': [width, height], 'dpr': 1,
              'inputs': [], 'captures': [], 'pageErrors': [], 'requestFailures': [],
              'httpErrors': [], 'status': 'incomplete'}
    start = time.monotonic()

    with sync_playwright() as playwright:
        browser = launch_gpu_chrome(playwright.chromium, args=['--autoplay-policy=no-user-gesture-required'])
        result['browser'] = browser.version
        context = browser.new_context(viewport={'width': width, 'height': height},
                                      device_scale_factor=1, is_mobile=mobile,
                                      has_touch=mobile, ignore_https_errors=True)
        page = context.new_page()
        page.set_default_timeout(7000)
        page.on('pageerror', lambda error: result['pageErrors'].append(str(error)))
        page.on('requestfailed', lambda req: result['requestFailures'].append([req.url, req.failure]))
        page.on('response', lambda resp: result['httpErrors'].append([resp.status, resp.url]) if resp.status >= 400 else None)
        page.on('dialog', lambda dialog: dialog.accept())
        cdp = context.new_cdp_session(page) if mobile else None

        def state():
            return page.evaluate(READ_STATE)

        def note(action):
            result['inputs'].append({'s': round(time.monotonic() - start, 2), 'action': action, **state()})

        def capture(label):
            filename = f'{prefix}-{label}.png'
            page.screenshot(path=args.output / filename, timeout=30000)
            result['captures'].append({'file': filename, 'layout': page.evaluate('''() => { const c = document.querySelector('#gameCanvas'), b = c.getBoundingClientRect(); return {art:document.documentElement.className,canvas:[c.width,c.height],cssBounds:[b.x,b.y,b.width,b.height],imageRendering:getComputedStyle(c).imageRendering,dpr:devicePixelRatio}; }'''), **state()})
            if mobile and label in ('gathering', 'combat'):
                aligned = page.evaluate('''() => {
                    const canvas = document.querySelector('#gameCanvas').getBoundingClientRect();
                    const stage = document.querySelector('#game-container').getBoundingClientRect();
                    const pause = document.querySelector('[data-hotspot="pause"]');
                    const r = pause?.getBoundingClientRect();
                    return {top:canvas.top,stageTop:stage.top,pauseHittable:!!r && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) === pause};
                }''')
                result['captures'][-1]['touchLayout'] = aligned
                assert abs(aligned['top']-aligned['stageTop']) < 1 and aligned['pauseHittable'], aligned
            if args.build == 'after' and not mobile and label in ('gathering', 'combat'):
                from pixel_scene_layers import capture_layers
                capture_layers(page, args.output, label)
            print(prefix, label, state(), flush=True)

        def choose(selector):
            item = page.locator(selector).first
            if not mobile:
                item.click()
                note(selector)
                return
            item.wait_for(state='visible')
            # Locator.tap() may scroll overflow:hidden ancestors even for a card
            # already on screen. Find a physical, hit-tested point without scrolling.
            for _ in range(24):
                point = item.evaluate("""el => {
                    const r = el.getBoundingClientRect();
                    for (const fy of [.5, .25, .75, .1, .9])
                        for (const fx of [.5, .25, .75]) {
                            const x = r.x + r.width * fx, y = r.y + r.height * fy;
                            const hit = document.elementFromPoint(x,y);
                            if (hit && (hit === el || el.contains(hit))) return [x,y];
                        }
                    return null;
                }""")
                if point:
                    page.touchscreen.tap(*point)
                    note(f'{selector} tap at {point[0]:.1f},{point[1]:.1f}')
                    return
                page.wait_for_timeout(75)
            raise AssertionError(f'No on-screen touch point for {selector}')

        def expect_phase(name):
            page.wait_for_function('(name) => window.game?.phase === name', arg=name, timeout=20000)

        def board_point(fx, fy):
            box = page.locator('#gameCanvas').bounding_box()
            return round(box['x'] + fx * box['width']), round(box['y'] + fy * box['height'])

        def tap_board(fx, fy):
            x, y = board_point(fx, fy)
            if mobile:
                page.touchscreen.tap(x, y)
            else:
                page.mouse.click(x, y)
            note(f'board tap {x},{y}')

        def fire(miss=False):
            sx, sy = board_point(0.50, 0.79 if miss else 0.58)
            ex, ey = board_point(0.06 if miss else 0.46, 0.43 if miss else 0.25)
            if mobile:
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': sx, 'y': sy}]})
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': ex, 'y': ey}]})
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            else:
                page.mouse.move(sx,sy)
                page.mouse.down()
                page.mouse.move(ex,ey,steps=6)
                page.mouse.up()
            note(f'aim {sx},{sy} to {ex},{ey} and release')

        def choose_workshop_landing(fx=0.48, fy=0.32):
            page.wait_for_function('''() => game.phase === 'gathering'
                && game.workshopState?.active
                && ['choice', 'ready'].includes(game.workshopState.status)''')
            choice = page.locator('#workshop-hud [data-workshop-action="grind"]')
            if choice.is_visible():
                choose('#workshop-hud [data-workshop-action="grind"]')
            tap_board(fx, fy)
            page.wait_for_function('''() => game.workshopState?.status === 'ready'
                && Number.isFinite(game.workshopState.launchX)''')

        def launch_workshop():
            launch = '#workshop-hud [data-workshop-action="launch"]'
            page.locator(launch).wait_for(state='visible')
            expected = page.locator(launch).get_attribute('aria-label')
            assert expected and expected.startswith('投下 '), expected
            choose(launch)
            page.wait_for_function(
                '() => ["launched", "settled"].includes(game.workshopState?.status)')

        def emplace_settled_workshop():
            page.wait_for_function('() => game.workshopState?.status === "settled"', timeout=70000)
            assert state()['phase'] == 'gathering', state()
            results = page.locator('#workshop-hud .workshop-results .workshop-result')
            results.first.wait_for(state='visible')
            assert results.count() == state()['ammo'], state()
            capture('workshop-settled')
            emplace = '#workshop-hud [data-workshop-action="emplace"]'
            page.locator(emplace).wait_for(state='visible')
            choose(emplace)
            expect_phase('combat')

        try:
            page.goto(args.url, wait_until='domcontentloaded', timeout=90000)
            page.wait_for_function('() => window.game?.phase === "meta"', timeout=60000)
            if mobile:
                touch_log = page.evaluate_handle("""() => {
                    const records = [], drawer = document.querySelector('#info-drawer');
                    function record(type, target, x, y) {
                        records.push({ms:Math.round(performance.now()),type,
                            target:target.id || target.dataset.hotspot || target.tagName,
                            x,y,phase:game.phase,round:game.round,paused:!!game.isPaused,
                            drawerOpen:!!game.ui?.isOpen,drawerClass:drawer.className});
                    }
                    for (const type of ['touchstart','touchend','click']) {
                        document.addEventListener(type, e => {
                            const p = e.changedTouches?.[0] || e;
                            record(type,e.target,p.clientX,p.clientY);
                        }, {capture:true,passive:true});
                    }
                    new MutationObserver(() => record('drawer class',drawer)).observe(
                        drawer, {attributes:true,attributeFilter:['class']});
                    return records;
                }""")
            page.wait_for_timeout(600)
            page.locator('#tutorial-skip-btn').wait_for(state='visible')
            choose('#tutorial-skip-btn')
            page.wait_for_timeout(350)
            title = page.locator('#phase-meta h1')
            result['homeTitle'] = title.evaluate('''el => { const c = getComputedStyle(el); return {text:el.innerText, backgroundImage:c.backgroundImage, backgroundColor:c.backgroundColor, color:c.color, webkitTextFillColor:c.webkitTextFillColor, backgroundClip:c.backgroundClip}; }''')
            if args.build == 'after':
                title_style = result['homeTitle']
                assert (title_style['backgroundImage'] != 'none' or
                        title_style['backgroundColor'] != title_style['webkitTextFillColor'] or
                        title_style['backgroundClip'] == 'text'), 'Homepage title has the same solid foreground and background'
            capture('home')
            choose('[onclick*="meta_startRun"]')
            page.locator('#relic-container .relic-card').first.wait_for()
            if page.locator('#tutorial-skip-btn').is_visible():
                choose('#tutorial-skip-btn')
            capture('reward')
            choose('#relic-container .relic-card')
            if mobile and page.locator('#relic-container .relic-card').first.is_visible():
                choose('#relic-container .relic-card')
            expect_phase('gathering')
            page.wait_for_timeout(2200)
            capture('gathering')
            if args.hit:
                probe = page.evaluate_handle(OBSERVE_HIT)
                page.wait_for_timeout(100)
                choose_workshop_landing()
                launch_workshop()
                hit = probe.evaluate('watch => watch.promise')
                assert 'error' not in hit, hit
                for shot in hit['shots']:
                    path = args.output / f"{prefix}-hit-{shot['label']}.png"
                    path.write_bytes(base64.b64decode(shot.pop('png')))
                    shot['file'] = path.name
                result['observedPegContact'] = hit
                probe.dispose()
            else:
                choose_workshop_landing()
                launch_workshop()
            emplace_settled_workshop()
            page.wait_for_timeout(800)
            capture('combat')
            if args.through_combat:
                result['status'] = 'captured-through-combat'
                return
            if args.inspect_before_exit:
                enemy = page.evaluate('''() => {
                    const r = document.querySelector('#gameCanvas').getBoundingClientRect();
                    for (const e of game.enemies) {
                        const x = r.x + r.width*e.pos.x/game.width, y=r.y+r.height*e.pos.y/game.height;
                        if (e.active && document.elementFromPoint(x,y)?.id === 'gameCanvas') return [x,y];
                    }
                    return null;
                }''')
                assert enemy, state()
                if mobile:
                    page.touchscreen.tap(*enemy)
                else:
                    page.mouse.click(*enemy)
                page.wait_for_timeout(420)
                assert state()['drawerOpen'], state()
                note(f'deliberate visible enemy inspection at {enemy}')
                capture('open-enemy')
                if mobile:
                    choose('#info-drawer button[onclick*="closeDrawer"]')
                else:
                    page.mouse.click(*board_point(0.50, 0.50))
                page.wait_for_function('()=>!game.ui?.isOpen')
            first_round = state()['round']
            stop = time.monotonic() + 150
            launched = False
            while time.monotonic() < stop:
                s = state()
                if s['round'] > first_round or s['phase'] == 'gameover':
                    break
                if s['phase'] == 'combat' and s['ammo'] and not (s['charging'] or s['shots'] or s['burst'] or s['enemyTurn']):
                    fire()
                    shot = state()
                    if shot['charging'] or shot['shots'] or shot['burst'] or shot['ammo'] < s['ammo']:
                        launched = True
                page.wait_for_timeout(280)
            assert launched, 'No accepted combat fire'
            assert state()['round'] > first_round or state()['phase'] == 'gameover', f'Round did not resolve: {state()}'
            capture('round-result')
            # A round-start blessing can legitimately appear before the pause control is usable.
            reward = page.locator('#relic-container .relic-card').first
            if reward.is_visible():
                choose('#relic-container .relic-card')
                if mobile and reward.is_visible():
                    choose('#relic-container .relic-card')
                reward.wait_for(state='hidden')
            choose('[data-hotspot="pause"]')
            page.locator('#pause-abandon-button').wait_for()
            if mobile:
                panel = page.locator('#pause-scroll-region')
                bounds = panel.bounding_box()
                x = bounds['x'] + bounds['width'] * 0.12
                start_y = bounds['y'] + bounds['height'] * 0.78
                distance = bounds['height'] * 0.56
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': start_y}]})
                for step in range(1, 9):
                    cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': start_y-distance*step/8}]})
                    page.wait_for_timeout(24)
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                page.wait_for_timeout(650)
                note(f"swipe pause panel; scrollTop={panel.evaluate('el => el.scrollTop')}")
            choose('#pause-abandon-button')
            if mobile:
                page.wait_for_timeout(500)
                delivered = any(event['type'] == 'click' and event['target'] == 'pause-abandon-button'
                                for event in touch_log.json_value())
                if state()['paused'] and not delivered:
                    note('first tap stopped scrolling before activation')
                    choose('#pause-abandon-button')
            expect_phase('meta')
            page.wait_for_timeout(600)
            capture('exit')
            if args.build == 'after' and args.inspect_before_exit:
                assert not state()['drawerOpen'] and not state()['drawerExposed'], 'Enemy drawer covers home after abandoning expedition'
            if mobile and state()['drawerOpen']:
                choose('#info-drawer button[onclick*="closeDrawer"]')
                page.wait_for_timeout(350)
                capture('exit-drawer-closed')
            choose('[onclick*="meta_startRun"]')
            page.locator('#relic-container .relic-card').first.wait_for()
            assert state()['round'] == 1
            capture('restart')
            if args.terminal:
                choose('#relic-container .relic-card')
                if mobile and page.locator('#relic-container .relic-card').first.is_visible():
                    choose('#relic-container .relic-card')
                expect_phase('gathering')
                choose('[data-hotspot="speed"]')
                choose('[data-hotspot="speed"]')
                stop = time.monotonic() + 400
                prior_round = 1
                while time.monotonic() < stop:
                    s = state()
                    if s['round'] != prior_round:
                        note('round advanced')
                        prior_round = s['round']
                        print('terminal trial, round', prior_round, flush=True)
                    if s['phase'] == 'gameover':
                        break
                    if page.locator('#relic-container .relic-card').first.is_visible():
                        choose('#relic-container .relic-card')
                    elif s['phase'] == 'gathering':
                        if s['workshop'] == 'settled':
                            emplace_settled_workshop()
                        elif s['workshop'] in ('choice', 'ready') and not (
                                s['falling'] or s['energy'] or s['spinning']):
                            choose_workshop_landing(0.47, 0.32)
                            launch_workshop()
                    elif s['phase'] == 'combat' and s['ammo'] and not (s['charging'] or s['shots'] or s['burst'] or s['enemyTurn'] or s['paused']):
                        fire(miss=True)
                    elif s['phase'] == 'selection':
                        confirm = page.locator('#confirm-selection-btn')
                        if confirm.is_visible() and confirm.is_enabled():
                            choose('#confirm-selection-btn')
                        else:
                            options = page.locator('#marble-selection-grid > :not(.selected)')
                            if options.count():
                                choose('#marble-selection-grid > :not(.selected)')
                    page.wait_for_timeout(300)
                assert state()['phase'] == 'gameover', f"Natural terminal not reached: {state()}"
                page.locator('[onclick*="gameover_playAgain"]').wait_for()
                result['terminalText'] = page.locator('#phase-gameover').inner_text()
                capture('terminal')
                choose('[onclick*="gameover_playAgain"]')
                page.locator('#relic-container .relic-card').first.wait_for()
                assert state()['round'] == 1
                capture('terminal-retry')
                choose('#relic-container .relic-card')
                if mobile and page.locator('#relic-container .relic-card').first.is_visible():
                    choose('#relic-container .relic-card')
                expect_phase('gathering')
                choose_workshop_landing()
                launch_workshop()
                emplace_settled_workshop()
                fresh_ammo = state()['ammo']
                assert fresh_ammo > 0
                fire()
                page.wait_for_function('(n) => game.ammoQueue.length < n', arg=fresh_ammo, timeout=8000)
                capture('terminal-retry-fired')
            result['status'] = 'passed'
        except Exception as exc:
            result['failure'] = str(exc)
            if not page.is_closed():
                result['visibleText'] = page.locator('body').inner_text()[:3000]
                page.screenshot(path=args.output / f'{prefix}-failure.png', timeout=30000)
            raise
        finally:
            if mobile and 'touch_log' in locals() and not page.is_closed():
                result['touchLog'] = touch_log.json_value()
            (args.output / f'{prefix}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
            browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('--build', required=True)
    parser.add_argument('--device', choices=DIMS, default='desktop')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--inspect-before-exit', action='store_true', help='Inspect a visible enemy before pausing and abandoning (touch)')
    parser.add_argument('--through-combat', action='store_true', help='Record a historical entry only through first combat')
    parser.add_argument('--hit', action='store_true', help='Capture real rAF frames around a natural peg contact')
    parser.add_argument('--terminal', action='store_true', help='Also play the restarted expedition to a natural outcome')
    play(parser.parse_args())
