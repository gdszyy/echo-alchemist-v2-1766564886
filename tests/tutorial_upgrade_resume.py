"""Exercise the five-round tutorial using a real replay, relic choice and saved board."""
import argparse
import json
import mimetypes
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://localhost:3002/')
parser.add_argument('--source', type=Path, help='Serve the application from this checkout through the browser route')
parser.add_argument('--overlay', type=Path, help='Use candidate production modules in this directory')
parser.add_argument('--baseline', action='store_true', help='Capture the specific historical regression')
parser.add_argument('--out', type=Path)
args=parser.parse_args()
origin = urlsplit(args.url)
base = f'{origin.scheme}://{origin.netloc}'
result={}
errors=[]

with sync_playwright() as pw:
    browser=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
    ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block',
        storage_state={'cookies':[],'origins':[{'origin':base,'localStorage':[{'name':'echo_alchemist_save',
        'value':json.dumps({'tutorialCompleted':True,'resources':{'rune_scatter':2,'rune_pierce':3}})}]}]})
    p=ctx.new_page()
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.set_default_timeout(12000)
    if args.source or args.overlay:
        def local(route):
            rel=unquote(urlsplit(route.request.url).path).lstrip('/') or 'index.html'
            if '..' in Path(rel).parts:
                return route.abort()
            f = args.overlay/rel if args.overlay and (args.overlay/rel).is_file() else (args.source/rel if args.source else None)
            if f and f.is_file():
                return route.fulfill(body=f.read_bytes(),content_type='application/javascript' if f.suffix in ('.js','.mjs') else (mimetypes.guess_type(rel)[0] or 'application/octet-stream'))
            return route.continue_()
        p.route(base+'/**',local)

    def click(selector):
        p.locator(selector).first.tap()

    def snapshot(label):
        obj=p.evaluate("""() => {
          const g=game, s=JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
          const pegs=arr=>Object.fromEntries(['wind','flying_sword'].map(k=>[k,(arr||[]).filter(p=>p.type===k).map(p=>p.level).sort()]));
          return {phase:g.phase,round:g.round, liveTutorial:g._isTutorialRun===true,
            guide:g._tutorialActive===true,title:document.querySelector('#tutorial-title')?.textContent||null,
            workshop:g.workshopState?.status,visible:document.querySelector('#tutorial-card')?.innerText||null,
            livePegs:pegs(g.pegs),boardPositions:g.pegs.length,pending:g.saveData.temporaryUpgrades||{},
            shot:g.shotIdCounter,completed:g.saveData.tutorialCompleted,ammo:g.ammoQueue.length,
            saved:s&&{resume:s.resumePoint,round:s.round,isTutorialRun:s.isTutorialRun??null,
              grant:s.temporaryGrant,pegs:pegs(s.pegs),bossRound:s._nextBossRound,lastBoss:s._lastBossSpawnRound,
              history:s.bossHistory}, ordinaryEnemyEvidence:g.enemies.length};
        }""")
        result[label]=obj
        return obj

    def checkpoint():
        p.wait_for_function("""game.phase==='gathering' && game.workshopState?.active &&
            JSON.parse(localStorage.getItem('echo_alchemist_run_state'))?.resumePoint==='gathering_idle'""")

    def replay(start_label='start'):
        click('button.meta-tutorial')
        p.locator('#tutorial-next-btn').wait_for()
        click('#tutorial-next-btn')
        click('button[onclick*="meta_startRun"]')
        relic='#relic-container .relic-card'
        p.locator(relic).first.wait_for()
        initial=snapshot(start_label)
        click(relic)
        if p.locator(relic).first.is_visible():
            click(relic)
        checkpoint()
        return initial

    def reload():
        p.goto(args.url,wait_until='domcontentloaded')
        p.wait_for_function("window.game?.phase==='meta'")
        p.wait_for_timeout(200)

    def shoot():
        canvas=p.locator('#gameCanvas').bounding_box()
        x=canvas['x']+canvas['width']*.5
        y1=canvas['y']+canvas['height']*.60
        y2=canvas['y']+canvas['height']*.25
        touch=ctx.new_cdp_session(p)
        for kind, points in [('touchStart',[{'x':x,'y':y1}]),('touchMove',[{'x':x,'y':y2}]),('touchEnd',[])]:
            touch.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':points})
        touch.detach()

    try:
        reload()
        assert p.evaluate("game.meta_buyUpgrade('init_wind_peg') && game.meta_buyUpgrade('init_sword_peg')")
        replay()
        before=snapshot('beforeReload')
        assert before['liveTutorial'] and before['guide'] and before['saved']['grant']['levels']=={'init_wind_peg':1,'init_sword_peg':1}
        if not args.baseline:
            assert before['livePegs']=={'wind':[1,3,3,3],'flying_sword':[1,3,3,3]}, before
        reload()
        home=snapshot('homeAfterReload')
        if args.baseline and home['guide']:
            click('#tutorial-skip-btn')
        click('#meta-continue-btn')
        checkpoint()
        after=snapshot('resumed')
        if args.baseline:
            assert not after['liveTutorial'] and before['livePegs']=={'wind':[3,3,3],'flying_sword':[3,3,3]}
        else:
            assert not home['guide'] and after['liveTutorial'] and after['guide']
            assert after['title']==before['title'] and after['livePegs']==before['livePegs']
            assert after['saved']['isTutorialRun'] is True and after['pending']=={}
            if args.out: p.screenshot(path=args.out.with_name('tutorial-resumed-board.png'))
            # The restored lesson must still advance on the real launch/shot events.
            grind=p.locator('[data-workshop-action="grind"]')
            if grind.is_visible(): grind.tap()
            click('[data-workshop-action="launch"]')
            p.wait_for_function("game.workshopState?.status==='settled'",timeout=90000)
            click('[data-workshop-action="emplace"]')
            p.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
            assert snapshot('beforeFirstShot')['title']=='瞄准并开火'
            shoot()
            p.wait_for_function("game.shotIdCounter>0 && game.saveData.tutorialCompleted && !game._tutorialActive")
            fired=snapshot('firstShot')
            assert fired['liveTutorial'] and fired['visible'] is None
            reload()
            click('#meta-continue-btn')
            p.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
            restored=snapshot('afterFirstShotReload')
            assert restored['liveTutorial'] and not restored['guide'] and restored['completed']
            # Place this authentic post-lesson checkpoint at round five and keep its
            # board, grant, inventory and ammunition. Finish that round using native inputs.
            checkpoint_json=p.evaluate("JSON.parse(localStorage.getItem('echo_alchemist_run_state'))")
            round_five={**checkpoint_json,'round':5}
            p.evaluate("s=>localStorage.setItem('echo_alchemist_run_state',JSON.stringify(s))",round_five)
            reload()
            click('#meta-continue-btn')
            p.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive && game.round===5")
            for i in range(len(round_five['ammoQueue'])):
                p.wait_for_function("""game.phase==='combat' && !game.isEnemyTurn &&
                    !game.projectiles.some(e=>e.active) && !game.isVisualEffectActive && !game.isPaused &&
                    !game.burstQueue.length && !game.pendingShots.length && !game.pendingFireVelocity""",timeout=45000)
                old_shots=p.evaluate('game.shotIdCounter')
                shoot()
                p.wait_for_function("n=>game.shotIdCounter>n || game.gameOver",arg=old_shots,timeout=10000)
                if p.evaluate('game.gameOver'): break
            p.wait_for_function("game.phase==='gameover' && game._isTutorialRunCleared",timeout=60000)
            final_text=p.locator('#phase-gameover').inner_text()
            assert '爽游通关' in final_text and '通关回合' in final_text and '5' in final_text
            if args.out: p.screenshot(path=args.out.with_name('tutorial-fifth-victory.png'))
            result['roundFive']={'placedRound':5,'input':'native touch volleys',
                'final':snapshot('victory'),'text':final_text,'win':p.evaluate('game._isTutorialRunCleared')}
            # A v2 run with only round/gear/peg hints is ambiguous. The round-two first
            # boss schedule, unlike loadout or account tutorial completion, is exclusive.
            legacy=dict(checkpoint_json)
            legacy.pop('isTutorialRun')
            for key,fields,expected in [('ambiguous',{'_nextBossRound':None,'_lastBossSpawnRound':None,'_bossSpawnCount':0},False),
                                       ('exclusive',{'round':2,'_lastBossSpawnRound':2,'_bossSpawnCount':1},True)]:
                p.evaluate("s=>localStorage.setItem('echo_alchemist_run_state',JSON.stringify(s))",{**legacy,**fields})
                reload()
                click('#meta-continue-btn')
                p.wait_for_function("game.phase==='combat'")
                assert snapshot('legacy_'+key)['liveTutorial']==expected
            reload()
            replay('unpaidStart')
            assert snapshot('unpaidTutorial')['livePegs']=={'wind':[3,3,3],'flying_sword':[3,3,3]}
            click('#tutorial-skip-btn')
            p.evaluate('game.ui_abandonRunToMeta()')
            click('button[onclick*="meta_startRun"]')
            relic='#relic-container .relic-card'
            click(relic)
            if p.locator(relic).first.is_visible(): click(relic)
            checkpoint()
            normal=snapshot('ordinaryAfterTutorial')
            assert not normal['liveTutorial'] and normal['livePegs']=={'wind':[],'flying_sword':[]}
        assert not errors, errors
    finally:
        result['pageErrors']=errors
        if args.out: args.out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        browser.close()
print('PASS', 'historical regression reproduced' if args.baseline else 'tutorial grant and board restored')
