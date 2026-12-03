"""Play one ordinary empty-save run to defeat or opening R12 and record actual acquirements."""
import argparse
import json
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
from potion_and_persistence_replay import intercept, save_screen
from rune_socket_replay import OUT, URL

READ = """() => ({
    round: game.round, phase: game.phase, end: game.gameOver,
    mode: game.selectionMode, wallet: game.runFragments, shield:game.playerShield,
    inventory:game.runeInventory, equipped:game.runeGrid, ownedRelics:game.ownedRelics,
    skills:(game.unlockedSkills||[]).map(x=>[x.id,x.name]), activeSkills:(game.activeSkills||[]).map(x=>[x.id,x.name]),
    potionUnlocked:game.potionAlchemyUnlocked,
    pendingLoot:(game.runeLootItems||[]).map(x=>({id:x.runeId,level:x.level})),
    offers: (game.runShopInventory||[]).map(x=>({name:x.name,id:x.itemId,type:x.type,price:x.cost??x.price,rune:x.runeId})),
    pending:(game.pendingRoundStartRewards||[]).map(x=>x.type),
    pack:game.workshopState?.active && game.workshopState.status,
    ammo:game.ammoQueue.length, shots:game.shotIdCounter,
    speed:game.baseTimeScale, wave:game.isEnemyTurn||game.enemyWaveActive||game._roundStartBannerActive,
    flying:game.projectiles.length||game.burstQueue.length||game.isChargingShot,
    aim:game.enemies.filter(e=>e.active&&e.hp>0&&e.pos.y>0).sort((a,b)=>
        b.pos.y-a.pos.y||Math.abs(a.pos.x-game.width/2)-Math.abs(b.pos.x-game.width/2))
        .slice(0,1).map(e=>[e.pos.x/game.width,e.pos.y/game.height])[0]||[.5,.2]
})"""

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=OUT.parents[4])
    args=parser.parse_args()
    root=args.root.resolve()
    trace={'git':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
           'setup':'Independent empty context, desktop mouse, ordinary run, no injected inventory, money, recipes, RNG or enemies',
           'events':[], 'errors':[]}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=['--autoplay-policy=no-user-gesture-required'])
        ctx=browser.new_context(viewport={'width':1366,'height':900},service_workers='block')
        intercept(ctx,root)
        page=ctx.new_page()
        page.set_default_timeout(7000)
        page.on('pageerror',lambda e:trace['errors'].append(str(e)))
        def record(action, **extra):
            value={'action':action,**extra,**page.evaluate(READ)}
            trace['events'].append(value)
            return value
        def item(selector):
            return page.locator(selector).first
        def see(selector):
            return item(selector).is_visible()
        def click(selector, action=None):
            button=item(selector)
            label=button.get_attribute('aria-label') or button.inner_text().strip() or selector
            button.click()
            record(action or selector, label=label)
        def canvas_point(x,y):
            b=page.locator('#gameCanvas').bounding_box()
            return b['x']+x*b['width'], b['y']+y*b['height']
        def choose_relic():
            choices=page.locator('#relic-container .relic-card:visible')
            names=choices.all_inner_texts()
            trace['relicOffers']=trace.get('relicOffers',[])+[{'round':page.evaluate('game.round'),'options':names}]
            if choices.count():
                for candidate in ('贤者药匣','走私者的行囊'):
                    match=choices.filter(has_text=candidate)
                    if match.count():
                        match.first.click()
                        record('relic-obtained',label=candidate)
                        return
            if page.evaluate('game.round') == 1 and see('#relic-skip-to-shop-btn'):
                click('#relic-skip-to-shop-btn','relic-exchanged-for-fragments')
            else:
                click('#relic-container .relic-card:visible','relic-obtained')
        visited=set()
        advanced=False
        initial_rounds=set()
        last_mark=None
        try:
            page.goto(URL,wait_until='domcontentloaded')
            page.wait_for_function("window.game?.phase==='meta'")
            if see('#tutorial-skip-btn'):
                click('#tutorial-skip-btn','tutorial-skipped')
            click('button[onclick*="meta_startRun"]:visible','regular-run-start')
            for _ in range(650):
                state=page.evaluate(READ)
                phase,rd=state['phase'],state['round']
                mark=(rd,phase,state['mode'],state['pack'])
                if mark!=last_mark:
                    record('phase-observed')
                    last_mark=mark
                if state['end'] or phase=='gameover':
                    trace['stop']='gameover'
                    record('gameover')
                    save_screen(ctx,page,'natural-gameover')
                    break
                if see('#run-shop-close-btn'):
                    record('shop-stock',visible=page.locator('#run-shop-overlay .run-shop-item').evaluate_all(
                        "nodes=>nodes.map(n=>({id:n.dataset.itemId,label:n.ariaLabel,disabled:n.disabled,text:n.innerText}))"))
                    save_screen(ctx,page,f'natural-shop-r{rd}')
                    eligible=[
                        ('商人应急包','aid-claimed'),
                        ('符文','rune-bought'),
                        ('待加工弹珠包','marble-pack-bought'),
                    ]
                    for title,action in eligible:
                        selector=f'#run-shop-overlay .run-shop-item[aria-label*="{title}"]:not(:disabled)'
                        if see(selector):
                            before=record('before-purchase',purchase=action)
                            click(selector,action)
                            after=trace['events'][-1]
                            after['change']={'wallet':after['wallet']-before['wallet'],
                                             'inventory':len(after['inventory'])-len(before['inventory']),
                                             'stockBefore':before['offers']}
                            if action=='rune-bought' or action=='marble-pack-bought':
                                save_screen(ctx,page,f'natural-{action}-r{rd}')
                    if see('#run-shop-close-btn'):
                        click('#run-shop-close-btn','shop-left')
                    visited.add(rd)
                    continue
                if see('#run-shop-offer-open:not(:disabled)'):
                    click('#run-shop-offer-open','shop-opened')
                    continue
                if see('#relic-container .relic-card:visible'):
                    choose_relic()
                    continue
                if phase=='selection':
                    for sel,label in (('#skip-grind-btn','pure-essence-traded-for-rune'),
                                      ('#skip-chaos-btn','chaos-essence-upgraded-ammo')):
                        if see(sel):
                            click(sel,label)
                            break
                    else:
                        if see('#confirm-selection-btn:not(:disabled)'):
                            click('#confirm-selection-btn','selection-confirmed')
                        else:
                            page.wait_for_timeout(180)
                    continue
                if phase=='gathering':
                    action=None
                    if see('[data-workshop-action=grind]'):
                        click('[data-workshop-action=grind]','grind-chosen')
                        action=True
                    elif state['pack'] in ('aiming','ready','choice'):
                        page.mouse.click(*canvas_point(.48,.31))
                        if see('[data-workshop-action=launch]:not(:disabled)'):
                            click('[data-workshop-action=launch]','grind-launched')
                            action=True
                    elif see('[data-workshop-action=emplace]'):
                        click('[data-workshop-action=emplace]','grind-product-confirmed')
                        action=True
                    if not action:
                        page.wait_for_timeout(160)
                    continue
                if see('#replace-ammo-skip-btn'):
                    click('#replace-ammo-skip-btn','grind-new-ammo-selected')
                    continue
                if phase=='combat' and not state['wave'] and not state['flying'] and state['ammo']:
                    if rd not in initial_rounds:
                        record('combat-ready')
                        initial_rounds.add(rd)
                    if rd>=12:
                        trace['stop']='ready-r12'
                        save_screen(ctx,page,'natural-round12')
                        break
                    if rd>=2 and not advanced:
                        for _ in range(2):
                            click('[data-hotspot=speed]','speed-switched')
                        advanced=True
                    if rd not in visited and see('[data-hotspot=shop]:not([aria-disabled=true])'):
                        locator=item('[data-hotspot=shop]')
                        if (locator.get_attribute('aria-label') or '').find('可')>=0:
                            click('[data-hotspot=shop]','shop-icon-clicked')
                            visited.add(rd)
                            continue
                    x,y=state['aim']
                    start=canvas_point(.5,.67)
                    end=canvas_point(x,y)
                    page.mouse.move(*start)
                    page.mouse.down()
                    page.mouse.move(*end,steps=5)
                    page.mouse.up()
                    page.wait_for_function("n=>game.ammoQueue.length<n||game.isChargingShot",arg=state['ammo'])
                    record('aimed-and-fired',target=[x,y])
                    continue
                page.wait_for_timeout(160)
            else:
                trace['stop']='loop-budget'
            assert trace['stop'] in ('gameover','ready-r12'),trace['events'][-1]
            assert not trace['errors']
        finally:
            (OUT/'natural-build-window.json').write_text(json.dumps(trace,ensure_ascii=False,indent=2),encoding='utf8')
            ctx.close()
            browser.close()
    print(json.dumps({'stop':trace['stop'],'events':len(trace['events'])},ensure_ascii=True))

if __name__=='__main__':
    main()
