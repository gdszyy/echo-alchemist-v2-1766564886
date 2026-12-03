"""Compare a real pre-change checkpoint with the same turn played using the magazine."""
import argparse
import gzip
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

QUEUE = '() => game.ammoQueue.map(r => ({type:r.type,damage:r.damage,bounce:r.bounce||0,pierce:r.pierce||0,cryo:r.cryo||0,pyro:r.pyro||0,multicast:r.multicast||0,scatter:r.scatter||0}))'
SHOT = '() => game.projectiles.filter(p => !p.isCopy).map(p => ({damage:p.config.damage,bounce:p.config.bounce||0,pierce:p.config.pierce||0,cryo:p.config.cryo||0,pyro:p.config.pyro||0,multicast:p.config.multicast||0,scatter:p.config.scatter||0,shotId:p.shotId}))'
ENEMIES = '() => game.enemies.filter(e => e.active && e.pos.y > 0).map(e => ({x:e.pos.x,y:e.pos.y,base:e.baseType||e.type,hp:e.hp}))'

def read_storage(path, url):
    if path.suffix == '.gz':
        with gzip.open(path, 'rt', encoding='utf8') as f:
            storage = json.load(f)
    else:
        storage = json.loads(path.read_text(encoding='utf8'))
    parsed = urlsplit(url)
    storage['origins'][0]['origin'] = f'{parsed.scheme}://{parsed.netloc}'
    return storage

def run(args):
    out = args.evidence
    out.mkdir(parents=True, exist_ok=True)
    record = {'build': args.mode, 'actions': [], 'pageErrors': []}
    checkpoint = args.checkpoint
    prefix = 'magazine-' + args.mode
    with sync_playwright() as pw:
        browser = launch_gpu_chrome(pw.chromium, args=['--autoplay-policy=no-user-gesture-required'])
        mobile = args.mode == 'touch'
        context = browser.new_context(viewport={'width':390 if mobile else 1366,'height':844 if mobile else 900},
            is_mobile=mobile, has_touch=mobile,device_scale_factor=1,ignore_https_errors=True,
            storage_state=read_storage(checkpoint, args.url) if args.mode != 'before' else None)
        page = context.new_page()
        page.set_default_timeout(12000)
        page.on('pageerror', lambda err: record['pageErrors'].append(str(err)))
        page.on('dialog', lambda dialog: dialog.accept())
        def click(selector):
            control = page.locator(selector).first
            if mobile:
                control.tap()
            else:
                control.click()
            record['actions'].append(selector)
        def stage(phase):
            page.wait_for_function('p=>game.phase===p',arg=phase,timeout=65000)
        def canvas_xy(fx,fy):
            b=page.locator('#gameCanvas').bounding_box()
            return (b['x']+b['width']*fx,b['y']+b['height']*fy)
        def aim(mode='target'):
            sx,sy=canvas_xy(.5,.67)
            if mode == 'target':
                fx,fy=page.evaluate('''() => {
                    const enemies = game.enemies.filter(e=>e.active && e.pos.y>0);
                    const t = enemies.sort((a,b)=>b.pos.y-a.pos.y || Math.abs(a.pos.x-game.width/2)-Math.abs(b.pos.x-game.width/2))[0];
                    return t ? [t.pos.x/game.width,t.pos.y/game.height] : [.49,.2];
                }''')
            else:
                fx,fy=.03,.47
            ex,ey=canvas_xy(fx,fy)
            if mobile:
                cdp=context.new_cdp_session(page)
                for kind,points in [('touchStart',[{'x':sx,'y':sy}]),('touchMove',[{'x':ex,'y':ey}]),('touchEnd',[])]:
                    cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':points})
                cdp.detach()
            else:
                page.mouse.move(sx,sy)
                page.mouse.down()
                page.mouse.move(ex,ey,steps=6)
                page.mouse.up()
            record['actions'].append(['aim',round(fx,4),round(fy,4)])
        def screenshot(name):
            page.screenshot(path=out / (prefix+'-'+name+'.png'),timeout=30000)
        def wait_flight():
            page.wait_for_function('() => game.projectiles.some(p=>!p.isCopy)',timeout=10000)
            return page.evaluate(SHOT)
        def settle_workshop():
            page.wait_for_function('''() => game.phase === 'gathering'
                && game.workshopState?.active
                && ['choice', 'ready'].includes(game.workshopState.status)''')
            grind = page.locator('[data-workshop-action="grind"]')
            if grind.is_visible():
                click('[data-workshop-action="grind"]')
            page.mouse.click(*canvas_xy(.48,.32))
            page.wait_for_function('''() => game.workshopState?.status === 'ready'
                && Number.isFinite(game.workshopState.launchX)''')
            click('[data-workshop-action="launch"]')
            page.wait_for_function('()=>game.workshopState?.status==="settled"',timeout=70000)
            assert page.evaluate('()=>game.phase') == 'gathering'
            results = page.locator('#workshop-hud .workshop-results .workshop-result')
            results.first.wait_for(state='visible')
            assert results.count() == page.evaluate('()=>game.ammoQueue.length')
            click('[data-workshop-action="emplace"]')
            stage('combat')
        try:
            page.goto(args.url,wait_until='domcontentloaded',timeout=90000)
            page.wait_for_function('() => window.game?.phase === "meta"',timeout=60000)
            if args.mode=='before':
                click('#tutorial-skip-btn')
                click('[onclick*="meta_startRun"]')
                page.locator('#relic-container .relic-card').first.wait_for()
                if page.locator('#tutorial-skip-btn').is_visible():
                    click('#tutorial-skip-btn')
                click('#relic-container .relic-card')
                stage('gathering')
                page.wait_for_timeout(2400)
                settle_workshop()
                record['actions'].append('select landing, launch, review settlement, emplace')
                page.wait_for_function('()=>JSON.parse(localStorage.getItem("echo_alchemist_run_state")).resumePoint==="combat_idle"')
                checkpoint.parent.mkdir(parents=True,exist_ok=True)
                context.storage_state(path=checkpoint)
            else:
                click('#meta-continue-btn')
                stage('combat')
            page.wait_for_function('()=>!document.getElementById("toast")?.classList.contains("toast-visible")')
            page.wait_for_timeout(300)
            original=record['entryMagazine']=page.evaluate(QUEUE)
            record['entryEnemies']=page.evaluate(ENEMIES)
            assert len(original)==3, original
            assert original[0]!=original[1], 'First two real recipes coincide; capture a new baseline'
            saved=page.evaluate('()=>JSON.parse(localStorage.getItem("echo_alchemist_run_state"))')
            record['checkpoint'] = {key:saved[key] for key in ('schema','version','round','resumePoint')}
            selector='.combat-cycle-ammo' if args.mode=='bitmap' else '[data-hotspot="cycleAmmo"]'
            control_count=page.locator(selector).count()
            historical_path=args.mode=='before' and control_count==0
            if args.mode=='before':
                record['historicalCycleControlAbsent']=historical_path
            if not historical_path:
                # Make a complete revolution and verify each action moves a recipe without firing.
                for i in range(1,5):
                    click(selector)
                    assert page.evaluate(QUEUE)==original[i%3:]+original[:i%3], 'wrong chamber order'
                    assert not page.evaluate('()=>game.isDragging||game.isChargingShot||game.projectiles.length')
                record['loadedMagazine']=page.evaluate(QUEUE)
                record['controlLabel']=page.locator(selector).first.get_attribute('aria-label')
                assert record['loadedMagazine'][0]==original[1]
            else:
                record['historicalPath']='entry magazine preserved without cycle control'
                assert page.evaluate(QUEUE)==original
            screenshot('ready')
            if args.mode == 'after':
                enemy_turn = page.evaluate_handle('''() => {
                    let seen = false;
                    function check() {
                        seen ||= game.isEnemyTurn || game.enemyWaveActive;
                        if (!seen && game.round === 1) requestAnimationFrame(check);
                    }
                    requestAnimationFrame(check);
                    return {read: () => !!seen};
                }''')
            aim()
            if args.mode == 'after':
                pending = page.evaluate('()=>game.pendingFireVelocity && {...game.pendingFireVelocity}')
                assert pending, 'Second input must be exercised inside the charge window'
                page.mouse.move(*canvas_xy(.45,.62))
                page.mouse.down()
                assert not page.evaluate('()=>game.isDragging'), 'Second press stole the charging shot'
                page.mouse.up()
                record['secondAimBlockedDuringCharge'] = pending
            record['firstShot'] = wait_flight()[0]
            record['afterFirstShot']=page.evaluate(QUEUE)
            expected=original if historical_path else record['loadedMagazine']
            assert record['afterFirstShot']==expected[1:]
            for field in ('pierce','bounce','cryo','pyro','scatter'):
                assert record['firstShot'][field]==expected[0][field], (record['firstShot'],expected)
            if args.mode not in ('before','bitmap'):
                assert page.locator(selector).get_attribute('aria-disabled')=='true', 'magazine accepted shots in flight'
            page.wait_for_function('()=>!game.projectiles.length && !game.burstQueue.length && !game.isChargingShot', timeout=50000)
            record['afterImpactEnemies']=page.evaluate(ENEMIES)
            if args.mode not in ('before','touch','bitmap'):
                # Resolve the remaining real shots and exit/restart by visible controls.
                for i in range(2):
                    if not page.evaluate('()=>game.phase==="combat" && game.ammoQueue.length && !game.isEnemyTurn'):
                        break
                    ammo=page.evaluate('()=>game.ammoQueue.length')
                    aim('miss')
                    page.wait_for_function('n=>game.ammoQueue.length<n',arg=ammo,timeout=10000)
                    page.wait_for_function('()=>!game.projectiles.length && !game.burstQueue.length && !game.isChargingShot', timeout=50000)
                page.wait_for_function('()=>game.round>1',timeout=45000)
                record['nextRound']=page.evaluate('()=>game.round')
                record['observedEnemyTurn'] = enemy_turn.evaluate('watch=>watch.read()')
                assert record['observedEnemyTurn'], 'Round advanced without an observed enemy turn'
                page.wait_for_timeout(2200)
                for _ in range(4):
                    reward=page.locator('#phase-relic.active-phase #relic-container .relic-card').first
                    if not reward.is_visible():
                        break
                    click('#relic-container .relic-card')
                    page.wait_for_timeout(500)
                click('[data-hotspot="pause"]')
                click('#pause-abandon-button')
                stage('meta')
                click('[onclick*="meta_startRun"]')
                page.locator('#relic-container .relic-card').first.wait_for()
                record['restart']=page.evaluate('()=>({round:game.round,ammo:game.ammoQueue.length,shots:game.projectiles.length,relicChoices:document.querySelectorAll("#relic-container .relic-card").length})')
                assert record['restart']['round']==1 and not record['restart']['shots']
            assert not record['pageErrors'],record['pageErrors']
            record['passed']=True
        except Exception:
            record['failureState'] = page.evaluate('''() => ({url:location.href, ready:document.readyState,
                game:!!window.game, phase:window.game?.phase, overlay:document.querySelector(".active-phase")?.id,
                visibleText:document.body.innerText.slice(0,400)})''')
            raise
        finally:
            (out/(prefix+'.json')).write_text(json.dumps(record,indent=2,ensure_ascii=False),encoding='utf8')
            browser.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode',choices=['before','after','touch','bitmap'])
    parser.add_argument('url')
    parser.add_argument('checkpoint',type=Path)
    parser.add_argument('evidence',type=Path)
    run(parser.parse_args())
