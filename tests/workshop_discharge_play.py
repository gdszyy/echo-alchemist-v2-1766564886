"""Replay the same freshly ground batch three times: sword, repeated ordinary shot, and wind.

Only the incoming bench fixture is controlled: three marbles with inherited material/charge,
neutral pegs, no special slots, and +2 flat launch damage. Settlement, checkpoint, reload,
chamber cycling, actual mouse release, scheduling and spawning all run unmodified.
"""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from combat_magazine_play import read_storage


def run(browser, url, out):
    fixture = Path(__file__).parent / 'fixtures/magazine-legacy-v2.json.gz'
    context = browser.new_context(storage_state=read_storage(fixture, url),
                                  viewport={'width': 390, 'height': 844})
    page = context.new_page()
    page.goto(url, wait_until='domcontentloaded')
    page.locator('#meta-continue-btn').click()
    page.wait_for_function("game.phase==='combat'")
    page.evaluate("""async () => {
        const { CONFIG } = await import('./src/config.js');
        game.ownedRelics = [];
        game._carryOverAmmo = null;
        game.flatDamageBonus = 2;
        game.activeRunewordEffects = {};
        game.workshop_startPack({id:'discharge-replay', source:'round_reward', marbleTypes:['white','white','white']},
                                {chargedRecipes:[]});
        game.pegs.forEach(p => {p.type='normal'; p.frozenTurns=0;});
        game.specialSlots = [];
        game.persistentThreshold = 999; // Keep the three starting charges deterministic during real pin collisions.
        const materials = [['flying_sword'], [], ['wind']];
        for (const [i, marble] of game.marbleQueue.entries()) {
            marble.collected = [...materials[i], {type:'damage',level:[5,3,4][i]-CONFIG.gameplay.baseDamage}];
            marble.multicast = [1,3,3][i];
        }
    }""")
    page.locator('[data-workshop-action="launch"]').click()
    page.wait_for_function("game.workshopState?.status==='launched' && game.dropBalls.length>0")
    page.wait_for_function("game.workshopState?.status==='settled'", timeout=85000)
    cards = page.locator('.workshop-result')
    recipes = page.evaluate('game.workshopState.recipes')
    assert [r['_marbleIndex'] for r in recipes] == [0, 1, 2] and sum(r['finalHits'] for r in recipes) > 0
    assert recipes[0]['type'] == 'flying_sword' and recipes[0]['multicast'] >= 1
    assert not recipes[1]['wind'] and recipes[1]['type'] == 'normal' and recipes[1]['multicast'] >= 2
    assert recipes[2]['wind'] > 0 and recipes[2]['multicast'] >= 3
    labels = [c.get_attribute('aria-label') for c in cards.all()]
    visible = cards.all_inner_texts()
    expected = [1, 1 + recipes[1]['multicast'], 1]
    actions = ['单次出剑', f'连射 {expected[1]} 发', '单发']
    for i, action in enumerate(actions):
        assert action in labels[i] and action in visible[i], (visible, labels)
        assert f"预计出膛伤害 {recipes[i]['damage'] + 2}" in labels[i]
    page.wait_for_timeout(1900)  # Let the real marble-to-ammo transfer animations finish.
    page.screenshot(path=out/'ground-results.png')
    page.locator('.workshop-results').screenshot(path=out/'ground-results-detail.png')
    checkpoint = page.evaluate("""() => {
        const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
        const ready = structuredClone(saved);
        ready.workshopState.status = 'ready';
        const missing = structuredClone(saved);
        missing.workshopState.recipes = [];
        const wrong = structuredClone(saved);
        wrong.workshopState.recipes[0].damage++;
        const inFlight = structuredClone(saved);
        inFlight.workshopState.status = 'launched';
        inFlight.ammoQueue = [];
        inFlight.workshopState.recipes = [];
        const projectile = structuredClone(saved);
        projectile.projectiles = [{active:true}];
        return {status:saved?.workshopState?.status, check:game.sys_validateRunStatePayload(saved),
            invalid:[ready, missing, wrong, inFlight, projectile].map(s=>game.sys_validateRunStatePayload(s).valid)};
    }""")
    assert checkpoint == {'status':'settled','check':{'valid':True,'reason':None},
                          'invalid':[False]*5}, checkpoint
    safe = context.storage_state()
    context.close()
    records = []
    for i, recipe in enumerate(recipes):
        replay = browser.new_context(storage_state=safe, viewport={'width': 390, 'height': 844})
        p = replay.new_page()
        errors = []
        p.on('pageerror', lambda err: errors.append(str(err)))
        p.goto(url, wait_until='domcontentloaded')
        p.locator('#meta-continue-btn').click()
        p.wait_for_function("game.workshopState?.status==='settled'")
        assert p.evaluate('game.workshopState.recipes') == recipes
        assert p.locator('.workshop-result').nth(i).get_attribute('aria-label') == labels[i]
        p.locator('[data-workshop-action="emplace"]').click()
        p.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
        assert p.evaluate('game.ammoQueue') == recipes
        for _ in range(i):
            p.locator('[data-hotspot="cycleAmmo"]').click()
        p.wait_for_function("i=>game.ammoQueue[0]._marbleIndex===i", arg=i)
        chamber = p.locator('[data-hotspot="chamber"]')
        p.wait_for_function("a=>document.querySelector('[data-hotspot=chamber]')?.ariaLabel.includes(a)", arg=actions[i])
        chamber_text = chamber.get_attribute('aria-label')
        if i == 0:
            p.wait_for_function("!document.querySelector('#toast.toast-visible')")
            p.wait_for_timeout(350)
            p.screenshot(path=out/'ground-sword-loaded.png')
        p.evaluate("""() => {
            window.actualLaunches = [];
            window.scheduled = [];
            const fire = game.combat_fireNextShot, spawn = game.spawn_spawnBullet;
            game.combat_fireNextShot = function (...args) {
                const result = fire(...args);
                scheduled.push(...game.burstQueue.map(s => ({delay:s.delay,type:s.recipe.type,
                    wind:s.recipe.wind,damage:s.recipe.damage,source:s.recipe._marbleIndex})));
                return result;
            };
            game.spawn_spawnBullet = function (...args) {
                const before = game.projectiles.length;
                const result = spawn(...args);
                actualLaunches.push({source:args[3]._marbleIndex,damage:args[3].damage,
                    projectiles:game.projectiles.slice(before).filter(r=>!r.isCopy).map(r=>({type:r.config.type,wind:r.config.wind}))});
                return result;
            };
        }""")
        box = p.locator('#gameCanvas').bounding_box()
        x = box['x'] + box['width'] * .5
        p.mouse.move(x, box['y'] + box['height'] * .58)
        p.mouse.down()
        p.mouse.move(x, box['y'] + box['height'] * .22, steps=5)
        p.mouse.up()
        p.wait_for_function("(n)=>actualLaunches.length>=n && !game.burstQueue.length", arg=expected[i], timeout=20000)
        scheduled, spawns = p.evaluate('[scheduled, actualLaunches]')
        assert [s['delay'] for s in scheduled] == [20 * k for k in range(expected[i])], scheduled
        assert all(s['source'] == i and s['damage'] == recipe['damage'] + 2 for s in scheduled)
        assert len(spawns) == expected[i] and all(s['source'] == i and len(s['projectiles']) == 1 for s in spawns)
        if i == 0:
            assert spawns[0]['projectiles'][0]['type'] == 'flying_sword'
            p.screenshot(path=out/'ground-sword-fired.png')
        if i == 2:
            assert spawns[0]['projectiles'][0]['wind'] > 0
        assert not errors, errors
        records.append(dict(recipe=recipe, visible=visible[i], accessible=labels[i], chamber=chamber_text,
                            scheduled=scheduled, spawns=spawns))
        replay.close()
    (out/'ground-discharge.json').write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')
    print('PASS: real bench physics, settled save, three reloads, queue and actual spawned sword, ordinary burst and wind.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('url')
    parser.add_argument('evidence', type=Path)
    args = parser.parse_args()
    args.evidence.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = launch_gpu_chrome(playwright.chromium)
        run(browser, args.url, args.evidence)
        browser.close()
