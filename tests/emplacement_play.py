"""Replay the same combat checkpoint and a declared nested-ammo fixture in a browser."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from combat_magazine_play import read_storage

BASE = Path(__file__).parent / 'fixtures/magazine-legacy-v2.json.gz'

def checkpoint(url, variant):
    storage = read_storage(BASE, url)
    if not variant:
        return storage
    item = next(v for v in storage['origins'][0]['localStorage'] if v['name'] == 'echo_alchemist_run_state')
    save = json.loads(item['value'])
    def ammo(damage, **attrs):
        return {**save['ammoQueue'][1], 'damage':damage, 'multicast':0, **attrs}
    queue = [ammo(11,isMatryoshka=True,pyro=2,cryo=3,multicast=2),
             ammo(6,isMatryoshka=True,bounce=1),ammo(4,pierce=2),ammo(7,lightning=2)]
    save.update(ammoQueue=queue, _lastFiredAmmoSnapshot=queue, flatDamageBonus=3,
                runeGrid=['rune_pyro_1','rune_venom_1','rune_cryo_2','rune_echo_1',
                          {'id':'rune_pierce_1','level':2},'rune_overcharge_1','rune_bounce_1','rune_laser_1','rune_pyro_2'])
    item['value']=json.dumps(save,ensure_ascii=False)
    return storage

def exercise(browser, url, out, mobile, variant=False):
    name = ('nested' if variant else 'touch') if mobile else 'desktop'
    context=browser.new_context(viewport={'width':390 if mobile else 1366,'height':844 if mobile else 900},
        is_mobile=mobile,has_touch=mobile,storage_state=checkpoint(url,variant),device_scale_factor=1)
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(12000)
    def hit(id):
        target=page.locator(f'[data-hotspot="{id}"]')
        target.tap() if mobile else target.click()
    def snapshot(label, closeup=False):
        page.screenshot(path=out/f'{label}.png')
        if closeup:
            b=page.locator('#gameCanvas').bounding_box()
            top=b['height']*.78
            page.screenshot(path=out/f'{label}-detail.png',clip={'x':b['x'],'y':b['y']+top,'width':b['width'],'height':b['height']-top})
    def model():
        return page.evaluate("""async()=>{const {readEmplacement}=await import('./src/combat/emplacement_load.js');
        const a=readEmplacement(game);const shot=s=>s&&({name:s.name,base:s.base,power:s.power,count:s.count,
        attrs:s.entries.map(e=>[e.key,e.value]),inner:s.payloads.map(r=>r.damage)});
        return {current:shot(a.current),next:shot(a.next),state:a.state,remaining:a.remaining,burstsLeft:a.burstsLeft,
            slots:a.sockets.slots.map(s=>s&&[s.id,s.level,s.active]),words:a.sockets.words};}""")
    def aim():
        b=page.locator('#gameCanvas').bounding_box()
        x,y=b['x']+b['width']*.5,b['y']+b['height']*.65
        tx,ty=b['x']+b['width']*.5,b['y']+b['height']*.17
        if mobile:
            cdp=context.new_cdp_session(page)
            for t,points in [('touchStart',[{'x':x,'y':y}]),('touchMove',[{'x':tx,'y':ty}]),('touchEnd',[])]:
                cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':points})
            cdp.detach()
        else:
            page.mouse.move(x,y);page.mouse.down();page.mouse.move(tx,ty,steps=4);page.mouse.up()
    if variant:
        # Compare the game's real shapes with all chamber numerals/captions suppressed for one frame.
        def no_engraving(route):
            result=route.fetch()
            body=result.text().replace('import { rect, img, label }','import { rect, img }')
            body=body.replace('const B = RAMPS.brass','const label = (...args) => window.hideEngraving ? 0 : realLabel(...args);\nconst B = RAMPS.brass')
            body="import { label as realLabel } from './hud_kit.js';\n"+body
            body=body.replace('function shotGauge(g, x, y, w, shot, idle) {','function shotGauge(g, x, y, w, shot, idle) { if(window.hideEngraving) return;')
            route.fulfill(response=result,body=body)
        page.route('**/src/pixel/emplacement.js',no_engraving)
    page.goto(url,wait_until='domcontentloaded')
    page.locator('#meta-continue-btn').click()
    page.wait_for_function('game.phase==="combat" && !game._roundStartBannerActive')
    page.locator('[data-hotspot="chamber"]').wait_for()
    page.wait_for_timeout(1600)
    entry=model()
    snapshot('nested-loaded' if variant else 'after-'+name,True)
    record={'entry':entry,'viewport':page.viewport_size}
    geometry=page.locator('[data-hotspot]').evaluate_all("""items=>items.filter(i=>['chamber','chamberGlass','runes','cycleAmmo'].includes(i.dataset.hotspot)).map(i=>{
    const r=i.getBoundingClientRect();return {id:i.dataset.hotspot,w:r.width,h:r.height,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===i};})""")
    record['controls']=geometry
    assert len(geometry) == 4, geometry
    assert all(x['hit'] and (not mobile or min(x['w'],x['h'])>=44) for x in geometry),geometry
    if variant:
        page.evaluate('window.hideEngraving=true')
        page.wait_for_timeout(100)
        snapshot('shape-only',True)
        page.evaluate('window.hideEngraving=false')
        assert entry['current']['inner']==[6,4] and entry['next']['base']==7,entry
        assert entry['current']['base']==11 and entry['current']['power']==14 and entry['current']['count']==3
        assert all(entry['slots']) and entry['words'],entry
    else:
        assert [entry[k]['count'] for k in ('current','next')]==[4,2],entry
        assert all(s is None for s in entry['slots'])
    hit('chamber')
    page.locator('#emplacement-inspection').wait_for()
    record['inspection']=page.locator('#emplacement-inspection').inner_text()
    if variant: snapshot('nested-inspection')
    assert page.evaluate('game.isPaused && !game.isDragging')
    page.keyboard.press('Escape')
    page.wait_for_function("!game.isPaused && !document.getElementById('emplacement-inspection')")
    hit('runes')
    page.locator('#rune-cell-4').wait_for()
    assert page.locator('#rune-cell-4').get_attribute('data-state')==('filled' if variant else 'idle')
    if variant:
        page.locator('#rune-cell-4').tap()
        removed=model()
        assert removed['slots'][4] is None and set(removed['words']) < set(entry['words']), (removed,entry)
        page.locator('#phase-rune-launcher .rune-launcher-close-btn').tap()
        page.wait_for_function('!game.isPaused')
        page.wait_for_function("!document.querySelector('[data-hotspot=runes]').ariaLabel.includes('2行2列')")
        hit('runes')
        page.locator('#rune-cell-4').tap()
        rune_name=page.evaluate("async()=>(await import('./src/rune_config.js')).RUNE_DB.find(r=>r.id==='rune_pierce_1').name")
        page.locator('#rune-picker-list button').filter(has_text=rune_name).last.tap()
        page.wait_for_function("document.querySelector('#rune-cell-4').dataset.state==='filled'")
        assert model()['slots']==entry['slots'] and model()['words']==entry['words']
        edited=[4]
        for i,slot in enumerate(entry['slots']):
            if i==4:
                continue
            cell=page.locator(f'#rune-cell-{i}')
            cell.tap()
            page.wait_for_function('i=>!game.runeGrid[i]',arg=i)
            cell.tap()
            name_for_slot=page.evaluate("async id=>(await import('./src/rune_config.js')).RUNE_DB.find(r=>r.id===id).name",slot[0])
            page.locator('#rune-picker-list button').filter(has_text=name_for_slot).last.tap()
            page.wait_for_function("i=>document.querySelector('#rune-cell-'+i).dataset.state==='filled'",arg=i)
            assert model()['slots'][i]==slot
            edited.append(i)
        record['allNineTouchEdited']=sorted(edited)
        snapshot('rune-settings')
        assert not page.evaluate('game.isDragging || game.isChargingShot || game.projectiles.length')
        record['runeEdit']={'removed':removed['slots'][4],'restored':model()['slots'][4],'words':model()['words']}
    if mobile:
        page.locator('[onclick*="ui_switchRuneTab"][onclick*="codex"]').first.click()
        page.locator('[onclick*="ui_switchRuneTab"][onclick*="launcher"]').first.click()
        page.locator('#phase-rune-launcher .rune-launcher-close-btn').click()
        page.wait_for_function('!game.isPaused')
        assert not page.evaluate('game.isDragging || game.isChargingShot || game.projectiles.length || game.burstQueue.length')
        record['overlayCloseDidNotFire']=True
    if not variant:
        prev=page.evaluate('game.ammoQueue.map(x=>x._marbleIndex)')
        if mobile: hit('cycleAmmo')
        else:
            page.locator('[data-hotspot="cycleAmmo"]').focus()
            page.keyboard.press('Enter')
        rotated=page.evaluate('game.ammoQueue.map(x=>x._marbleIndex)')
        assert rotated==prev[1:]+prev[:1] and not page.evaluate('game.isDragging||game.isChargingShot')
        record['afterCycle']=model()
        snapshot('cycle-'+name)
    if mobile and not variant:
        page.set_viewport_size({'width':844,'height':390})
        page.wait_for_timeout(350)
        assert model()['current']==record['afterCycle']['current']
        hit('chamber')
        assert page.locator('#emplacement-inspection').is_visible()
        page.keyboard.press('Escape')
        snapshot('landscape-touch')
        page.set_viewport_size({'width':390,'height':844})
        page.wait_for_timeout(350)
    # Capture the real scheduler output synchronously at fire, including its actual payload and delay.
    page.evaluate("""()=>{window.firings=[];const original=game.combat_fireNextShot;
      game.combat_fireNextShot=function(...args){const result=original(...args);const q=game.burstQueue;
        firings.push(q.map(s=>({damage:s.recipe.damage,delay:s.delay,inner:s.recipe.nestedPayload?.damage,
        inner2:s.recipe.nestedPayload?.nestedPayload?.damage})));return result;};}""")
    page.evaluate('''()=>{window.impacts=[]; for(const enemy of game.enemies) {
       const take=enemy.takeDamage;enemy.takeDamage=function(...args) {
         const hp=this.hp;const r=take.apply(this,args);impacts.push({hpBefore:hp,hpAfter:this.hp,
           hpDamage:r?.hpDamage,requested:args[0]});return r;};
    }}''')
    before=model()
    aim()
    page.wait_for_function('firings.length===1')
    record['scheduler']=page.evaluate('firings[0]')
    assert len(record['scheduler'])==before['current']['count']
    assert all(s['damage']==before['current']['power'] for s in record['scheduler'])
    assert [s['delay'] for s in record['scheduler']]==list(range(0,len(record['scheduler'])*20,20))
    if variant:
        assert record['scheduler'][0]['inner']==6 and record['scheduler'][0]['inner2']==4
        record['inBurst']=model()
        assert record['inBurst']['state']=='出膛' and record['inBurst']['next']['base']==7,record['inBurst']
        snapshot('nested-firing')
        page.wait_for_function('!game.burstQueue.length && !game.projectiles.length && !game.isChargingShot',timeout=55000)
        record['last']=model()
        assert record['last']['current']['base']==7 and record['last']['next'] is None
        assert page.locator('[data-hotspot=cycleAmmo]').get_attribute('aria-disabled')=='true'
        snapshot('single-last',True)
        aim()
        page.wait_for_function('firings.length===2 && !game.ammoQueue.length && !game.burstQueue.length')
        record['empty']=model()
        assert not record['empty']['current'] and not record['empty']['next']
        snapshot('empty')
    page.wait_for_function('impacts.length>0',timeout=25000)
    record['firstImpact']=page.evaluate('impacts[0]')
    record['pageErrors']=errors
    assert not errors,errors
    context.close()
    return name,record

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('url')
    parser.add_argument('out',type=Path)
    args=parser.parse_args()
    args.out.mkdir(exist_ok=True,parents=True)
    record={}
    with sync_playwright() as p:
        b=launch_gpu_chrome(p.chromium)
        for mobile,variant in [(False,False),(True,False),(True,True)]:
            name,recording=exercise(b,args.url,args.out,mobile,variant)
            record[name]=recording
            (args.out/'browser-results.json').write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf8')
        b.close()
    print('Desktop, touch and nested checkpoint passed')

if __name__=='__main__':
    main()
