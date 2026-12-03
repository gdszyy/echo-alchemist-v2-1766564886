"""Replay equal materials on a non-axis and a center axis using actual player inputs."""
import argparse
import hashlib
import json
import mimetypes
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parent
URL = 'http://localhost:3002/'
RUNES = [('rune_cryo_1', '寒冰符文'), ('rune_pierce_1', '穿刺符文'), ('rune_cryo_1', '寒冰符文')]

READ = """async () => {
    const {readEmplacement} = await import('/src/combat/emplacement_load.js');
    const {current, sockets} = readEmplacement(game);
    const readRecipe = r => r && ({
        damage: r.damage, bounce: r.bounce || 0, multicast: r.multicast || 0,
        pierce: r.pierce || 0, cryo: r.cryo || 0, critChance: r._critChance || 0
    });
    return {round: game.round, phase: game.phase, paused: game.isPaused,
        inventory: game.runeInventory, grid: game.runeGrid, slots: sockets.slots.map(s => s?.id ?? null),
        words: sockets.words, effects: game.activeRunewordEffects, ammo: game.ammoQueue.map(readRecipe),
        enemies: game.enemies.map(e => ({x:e.pos.x,y:e.pos.y,hp:e.hp,temp:e.temp,type:e.type})),
        preview: current && {count: current.count, ...readRecipe(current.fired)},
        shownWords: document.querySelector('#rune-active-runewords')?.innerText,
        roundDamage: game.roundDamage};
}"""

OBSERVE = """() => {
    window.proof = {inputs: [], shots: [], impacts: []};
    for (const name of ['click', 'pointerdown', 'pointerup']) {
        document.addEventListener(name, e => {
            const target = e.target.closest('button,[role=button],canvas');
            if (target) proof.inputs.push({name, id: target.id, hotspot: target.dataset.hotspot,
                text: (target.getAttribute('aria-label') || target.textContent || '').trim().slice(0, 85),
                trusted: e.isTrusted});
        }, true);
    }
    const fire = game.combat_fireNextShot;
    game.combat_fireNextShot = function (...args) {
        const ammoBefore = this.ammoQueue.length;
        const value = fire.apply(this, args);
        proof.shots.push({ammoBefore, ammoAfter:this.ammoQueue.length,
            burst: this.burstQueue.map(({recipe, delay}) => ({
                delay, damage: recipe.damage, bounce: recipe.bounce || 0, pierce: recipe.pierce || 0,
                cryo: recipe.cryo || 0, multicast: recipe.multicast || 0, critChance: recipe._critChance || 0
            }))});
        return value;
    };
    game.enemies.forEach((enemy, index) => {
        const take = enemy.takeDamage;
        enemy.takeDamage = function (...args) {
            const before = this.hp;
            const result = take.apply(this, args);
            proof.impacts.push({index, before, after: this.hp, requested: args[0], hpDamage: result?.hpDamage});
            return result;
        };
    });
}"""


def socket_replay(browser, root, storage, variant, mobile):
    viewport = {'width': 390, 'height': 844} if mobile else {'width': 1366, 'height': 900}
    context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile,
                                  device_scale_factor=1, storage_state=storage, service_workers='block')
    def local(route):
        url = urlsplit(route.request.url)
        if url.netloc != urlsplit(URL).netloc:
            route.abort()
            return
        path = (root / (unquote(url.path).lstrip('/') or 'index.html')).resolve()
        if path.is_relative_to(root) and path.is_file():
            mime = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
            if path.suffix == '.js':
                mime = 'text/javascript'
            route.fulfill(status=200, body=path.read_bytes(), content_type=mime)
        else:
            route.fulfill(status=404, body='')
    context.route('**/*', local)
    page = context.new_page()
    name = f"{'touch' if mobile else 'desktop'}-{variant}"
    result = {'viewport': viewport, 'variant': variant, 'actions': [], 'errors': []}
    page.on('pageerror', lambda error: result['errors'].append(str(error)))
    page.set_default_timeout(8500)
    def hit(selector, label=None):
        target = page.locator(selector).first
        label = label or target.get_attribute('aria-label') or target.inner_text().strip() or selector
        target.tap() if mobile else target.click()
        result['actions'].append({'selector': selector, 'label': label})
    def shot_image(label):
        cdp = context.new_cdp_session(page)
        import base64
        image = cdp.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': True})
        (OUT / f'{name}-{label}.png').write_bytes(base64.b64decode(image['data']))
        cdp.detach()
    def place(cell, rune):
        hit(f'#rune-cell-{cell}')
        button = page.locator('#rune-picker-list button').filter(has_text=rune[1]).first
        if mobile:
            button.tap()
        else:
            button.click()
        result['actions'].append({'cell': cell + 1, 'rune': rune[1]})
        page.wait_for_function("([i,id])=>game.runeGrid[i]?.id===id", arg=[cell, rune[0]])
    def snapshot(key):
        result[key] = page.evaluate(READ)
        return result[key]

    try:
        page.goto(URL, wait_until='domcontentloaded')
        hit('#meta-continue-btn')
        page.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
        page.evaluate(OBSERVE)
        snapshot('before')
        hit('[data-hotspot=runes]')
        if variant == 'axis':
            for cell, rune in zip((3,4,5), RUNES):
                place(cell, rune)
            snapshot('activated')
            shot_image('assembled')
            hit('#rune-cell-4')
            removed = snapshot('removed')
            assert removed['slots'][4] is None and not removed['words']
            assert removed['inventory'] == [{'id': RUNES[1][0], 'level': 1}]
            shot_image('removed')
            place(4, RUNES[1])
            assert snapshot('restored')['words'] == ['专注射击']
        else:
            for cell, rune in zip((0,1,2), RUNES):
                place(cell, rune)
            assert not snapshot('assembled')['words']
            shot_image('assembled')
        if mobile:
            hit('#phase-rune-launcher .rune-launcher-close-btn', '关闭炼金台')
        page.wait_for_function("!game.isPaused")
        hit('[data-hotspot=chamber]')
        result['chamber'] = page.locator('#emplacement-inspection').inner_text()
        shot_image('chamber')
        page.keyboard.press('Escape')
        page.wait_for_function("!game.isPaused && !document.getElementById('emplacement-inspection')")
        prior = snapshot('beforeFire')
        assert len(prior['ammo']) == 3 and not prior['inventory']
        target = sorted(prior['enemies'], key=lambda enemy: (-enemy['y'], abs(enemy['x'] - 480)))[0]
        fx, fy = page.evaluate("e=>[e.x/game.width,e.y/game.height]", target)
        canvas = page.locator('#gameCanvas').bounding_box()
        sx, sy = canvas['x'] + canvas['width'] * .5, canvas['y'] + canvas['height'] * .67
        tx, ty = canvas['x'] + canvas['width'] * fx, canvas['y'] + canvas['height'] * fy
        result['actions'].append({'gesture': 'aim and release', 'from': [sx, sy], 'to': [tx, ty],
                                  'target': target})
        if mobile:
            cdp = context.new_cdp_session(page)
            for kind, points in [('touchStart',[{'x':sx,'y':sy}]), ('touchMove',[{'x':tx,'y':ty}]), ('touchEnd',[])]:
                cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})
            cdp.detach()
        else:
            page.mouse.move(sx, sy)
            page.mouse.down()
            page.mouse.move(tx, ty, steps=6)
            page.mouse.up()
        page.wait_for_function('proof.shots.length===1 && proof.impacts.length>0', timeout=15000)
        result['firstImpact'] = page.evaluate('proof.impacts[0]')
        snapshot('afterImpact')
        shot_image('impact')
        page.wait_for_function('!game.projectiles.length && !game.burstQueue.length', timeout=26000)
        snapshot('afterShot')
        result['received'] = page.evaluate('proof')
        assert not result['errors']
        shot = result['received']['shots'][0]
        assert (shot['ammoBefore'], shot['ammoAfter']) == (3,2)
        assert len(shot['burst']) == prior['preview']['count']
        assert result['firstImpact']['after'] < result['firstImpact']['before']
        assert len([e for e in result['received']['inputs'] if e['id']=='gameCanvas' and e['name']=='pointerup' and e['trusted']]) == 1
        result['passed'] = True
    finally:
        (OUT / f'{name}.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf8')
        context.close()
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, default=OUT.parents[4])
    parser.add_argument('--device', choices=['desktop', 'touch', 'both'], default='both')
    args = parser.parse_args()
    root = args.root.resolve()
    sys.path.insert(0, str(root/'tests'))
    from emplacement_play import BASE, checkpoint
    storage = checkpoint(URL, False)
    entry = next(x for x in storage['origins'][0]['localStorage'] if x['name']=='echo_alchemist_run_state')
    save = json.loads(entry['value'])
    assert not save['runeInventory'] and not any(save['runeGrid'])
    save['runeInventory'] = [{'id': rune[0], 'level': 1} for rune in RUNES]
    for enemy in save['enemies']:
        enemy['hp'] = enemy['maxHp'] = 100
    entry['value'] = json.dumps(save, ensure_ascii=False)
    result = {'git': subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
              'fixture': str(BASE.relative_to(root)), 'fixtureSHA256': hashlib.sha256(BASE.read_bytes()).hexdigest(),
              'controlledEdits': {'runeInventory': save['runeInventory'], 'enemyHP': 100}, 'pairs': {}}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True, args=['--autoplay-policy=no-user-gesture-required'])
        for mobile in ([False, True] if args.device=='both' else [args.device=='touch']):
            flat = socket_replay(browser, root, storage, 'edge', mobile)
            axis = socket_replay(browser, root, storage, 'axis', mobile)
            a, b = flat['beforeFire'], axis['beforeFire']
            assert a['ammo'] == b['ammo'] and a['enemies'] == b['enemies']
            assert sorted(x for x in a['slots'] if x) == sorted(x for x in b['slots'] if x)
            assert (a['preview']['count'], b['preview']['count']) == (4,1)
            assert b['preview']['damage'] - a['preview']['damage'] == 5
            ia, ib = flat['firstImpact'], axis['firstImpact']
            assert ia['index'] == ib['index'] and ia['before'] == ib['before'] == 100
            assert ib['after'] < ia['after']
            result['pairs']['touch' if mobile else 'desktop'] = {
                'edge': [a['preview'], ia, flat['afterShot']['roundDamage']],
                'axis': [b['preview'], ib, axis['afterShot']['roundDamage']],
            }
        browser.close()
    (OUT / 'rune-socket-summary.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf8')
    print(json.dumps(result, ensure_ascii=True))


if __name__ == '__main__':
    main()
