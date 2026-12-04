"""Check a confirmed single-slot regrind through reload, real shots and the next round."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

from combat_magazine_play import read_storage
from gpu_chrome import launch_gpu_chrome


def run(url, out, configure_context=None):
    out.mkdir(parents=True, exist_ok=True)
    checkpoint = read_storage(Path(__file__).parent / 'fixtures/magazine-legacy-v2.json.gz', url)
    saved = next(item for item in checkpoint['origins'][0]['localStorage'] if item['name'] == 'echo_alchemist_run_state')
    state = json.loads(saved['value'])
    base = state['ammoQueue']
    for i, recipe in enumerate(base):
        recipe['damage'] = [31, 47, 62][i]
        recipe['_workshopOrigin'] = {'id': f'browser-slot-{i+1}', 'type': state['marbleQueue'][i]['type'], 'runeSlots': []}
        recipe['_marbleType'] = recipe['_workshopOrigin']['type']
    state.update(round=4, _roundFirstShotId=None, _lastFiredAmmoSnapshot=base, ownedRelics=[], _carryOverAmmo=None,
                 workshopRun={'id': 'persistent-ammo-test', 'lastActualRound': 1, 'baseMagazine': base, 'overlay': None})
    for enemy in state['enemies']:
        enemy['hp'] = enemy['maxHp'] = 100000
    saved['value'] = json.dumps(state)
    slots = '() => game.ammoQueue.map(r=>[r._workshopOrigin?.id,r.damage])'
    records = {'actions': [], 'pageErrors': [], 'ammoErrors': []}
    with sync_playwright() as pw:
        browser = launch_gpu_chrome(pw.chromium, headless=True)
        context = browser.new_context(storage_state=checkpoint, service_workers='block', viewport={'width': 1280, 'height': 800})
        if configure_context:
            configure_context(context)
        page = context.new_page()
        page.set_default_timeout(14000)
        def capture_console(message):
            if message.type == 'error' and '[Ammo]' in message.text:
                records['ammoErrors'].append(message.text)

        page.on('pageerror', lambda error: records['pageErrors'].append(str(error)))
        page.on('console', capture_console)
        try:
            page.goto(url, wait_until='domcontentloaded')

            def resume():
                page.locator('#meta-continue-btn').click()
                page.wait_for_function('() => game.phase==="combat" && game.ammoQueue.length>0')

            def action(name, value=None):
                selector = f'[data-workshop-action="{name}"]'
                if value is not None:
                    selector += f'[data-value="{value}"]'
                page.locator(selector + ':visible').first.click()
                records['actions'].append(selector)

            resume()
            records['R4before'] = page.evaluate(slots)
            assert len(records['R4before'])==3
            assert page.evaluate('() => game.workshop_openRegrind()'), page.evaluate('() => game.workshop_getRegrindAvailability()')
            action('regrind-slot',1)
            action('launch')
            page.wait_for_function('game.workshopState.status==="launched" || game.workshopState.status==="settled"')
            skip=page.locator('[data-workshop-action="regrind-skip"]:visible')
            if skip.count():
                skip.first.click()
            page.wait_for_function('game.workshopState.status==="settled"',timeout=65000)
            records['R4offered']=page.evaluate('() => game.workshopState.recipes[0].damage')
            action('regrind-finish','new')
            page.wait_for_function('game.phase==="combat"')
            records['R4confirmed'] = page.evaluate(slots)
            assert records['R4confirmed'][1][1]==records['R4offered'] and records['R4confirmed'][1][1]!=47
            assert records['R4confirmed'][::2]==records['R4before'][::2]
            page.reload(wait_until='domcontentloaded')
            resume()
            records['R4reloaded'] = page.evaluate(slots)
            assert records['R4reloaded']==records['R4confirmed']
            def shoot():
                page.wait_for_function('() => !game.isReloading && !game.projectiles.length && !game.burstQueue.length && !game.pendingShots.length && !game.isVisualEffectActive && !game._roundStartBannerActive && !game.isEnemyTurn && !game.isPaused', timeout=65000)
                box=page.locator('#gameCanvas').bounding_box()
                sx,sy=box['x']+.49*box['width'],box['y']+.67*box['height']
                tx,ty=box['x']+.13*box['width'],box['y']+.34*box['height']
                n=page.evaluate('game.shotIdCounter')
                page.mouse.move(sx, sy)
                page.mouse.down()
                page.mouse.move(tx, ty, steps=7)
                page.mouse.up()
                page.wait_for_function('n=>game.shotIdCounter>n',arg=n,timeout=8000)
                records['actions'].append('mouse fire')
            for _ in range(3):
                shoot()
            records['R4shots']=page.evaluate('() => game._ammoHistory.filter(h=>h.round===4&&h.op==="fire").map(h=>h.slots[0])')
            assert [s['damage'] for s in records['R4shots']]==[r[1] for r in records['R4confirmed']]
            assert [s['slot'] for s in records['R4shots']] == [1, 2, 3]
            assert [s['origin'] for s in records['R4shots']] == [r[0] for r in records['R4confirmed']]
            page.wait_for_function('() => game.round===5 && game._combatAmmoRound===5 && game.ammoQueue.length===3',timeout=80000)
            records['R5opening']=page.evaluate(slots)
            assert records['R5opening']==records['R4confirmed']
            assert not records['ammoErrors']
            page.screenshot(path=out / 'R5-refilled.png')
            # An unreadable opening is injected into the real resume route. Prevent
            # its normal, valid selection escape to exercise the terminal dialog.
            page.evaluate('''() => {
              game.ammoQueue=[];game.workshopRun.baseMagazine=[];game._lastFiredAmmoSnapshot=[];
              game.workshopRun.shotRound=null;game._roundFirstShotId=null;game.marbleQueue=[];
              game.pendingWorkshopPacks=[];game.marblesPool=[];game.sys_initSelectionPhase=()=>{};
              game.sys_resumeCombatCheckpoint();
            }''')
            dlg=page.locator('#ammo-error-dialog')
            dlg.wait_for()
            text=dlg.locator('textarea').input_value()
            diagnostic=json.loads(text)
            assert diagnostic['reason']=='no-usable-recipe-or-playable-selection' and diagnostic['round']==5
            assert len(records['ammoErrors'])==1 and len(diagnostic['history'])<=32
            assert records['ammoErrors'][0].endswith(text)
            (out / 'injected-report.json').write_text(text, encoding='utf-8')
            page.evaluate('Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async value=>{window.copiedAmmoText=value;}}})')
            dlg.get_by_role('button',name='复制记录').click()
            page.wait_for_function('() => window.copiedAmmoText===document.querySelector("#ammo-error-dialog textarea").value')
            page.evaluate('Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:()=>Promise.reject(new Error("fixture denied"))}})')
            dlg.get_by_role('button',name='复制记录').click()
            page.wait_for_function('() => {const t=document.querySelector("#ammo-error-dialog textarea");return t.selectionStart===0&&t.selectionEnd===t.value.length&&document.activeElement===t;}')
            records['fault']={'reason':diagnostic['reason'],'source':diagnostic['source'],'round':diagnostic['round'],'records':len(diagnostic['history']),'copiedExactText':True,'manualSelect':True}
            page.screenshot(path=out / 'copy-fallback.png')
            dlg.get_by_role('button',name='关闭').click()
            records['ammoErrors'] = ['injected-report.json']
            assert not records['pageErrors'], records['pageErrors']
        finally:
            records['lastState']=page.evaluate('() => ({phase:window.game?.phase,round:window.game?.round,buttons:[...document.querySelectorAll("[data-workshop-action]")].filter(x=>x.offsetWidth).map(x=>x.dataset.workshopAction), ammo:window.game?.ammoQueue?.length, history:window.game?._ammoHistory?.slice(-3)})')
            (out / 'browser.json').write_text(json.dumps(records,indent=2,ensure_ascii=False),encoding='utf8')
            context.close()
            browser.close()
    print(json.dumps(records['fault']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://localhost:3002/')
    parser.add_argument('--evidence', type=Path, required=True)
    args = parser.parse_args()
    run(args.url, args.evidence)
