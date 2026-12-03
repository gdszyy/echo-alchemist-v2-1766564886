"""Check paid account upgrades across page loads, v2 checkpoints and two real run starts."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


FILES = ['src/config.js', 'src/meta_upgrades.js', 'src/game_system.js', 'src/game_phase.js',
         'src/rune_system.js', 'src/ui_system.js', 'src/ui/shop.js', 'src/ui/run_shop.js',
         'src/combat_system.js', 'src/combat/collision.js', 'src/spawn_system.js', 'src/ui/game_over.js']
ACCOUNT = 'echo_alchemist_save'
RUN = 'echo_alchemist_run_state'


def run(url, overlay, output):
    account = dict(resources=dict(rune_fragments=3, rune_scatter=4, rune_lightning=4, rune_pierce=3),
                   upgrades={'sp_regen': 1}, tutorialCompleted=True)
    origin = urlsplit(url)
    storage = {'cookies': [], 'origins': [{'origin': f'{origin.scheme}://{origin.netloc}',
        'localStorage': [{'name': ACCOUNT, 'value': json.dumps(account)}]}]}
    results = {}
    with sync_playwright() as pw:
        browser = launch_gpu_chrome(pw.chromium, channel='chrome', headless=True)
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                                  storage_state=storage, service_workers='block')
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        if overlay:
            def module(route):
                path = overlay / urlsplit(route.request.url).path.lstrip('/')
                route.fulfill(body=path.read_bytes(), content_type='application/javascript')
            for file in FILES:
                page.route('**/' + file + '*', module)

        def load():
            page.goto(url, wait_until='domcontentloaded')
            page.wait_for_function("window.game?.phase === 'meta'", timeout=60000)
            page.evaluate("""async () => {window.cfg = (await import('./src/config.js')).CONFIG}""")

        def snapshot(label):
            state = page.evaluate("""() => {
                const data = JSON.parse(localStorage.getItem('echo_alchemist_save'));
                const run = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
                return {rows:cfg.gameplay.startRows, wind:cfg.gameplay.initWindPegs, sword:cfg.gameplay.initSwordPegs,
                    pending:data.temporaryUpgrades || {}, grant:run?.temporaryGrant ?? null,
                    shopCharge:cfg.gameplay.skillChargeFirstShotBonus,
                    resume:run?.resumePoint ?? null, valid:game.sys_getRunStateSummary({discardInvalid:false}).valid,
                    resources:data.resources, savedLevels:data.upgrades, phase:game.phase};
            }""")
            results[label] = state
            return state

        def start():
            # Count calls to the real row generator, retaining its native RNG and enemies.
            return page.evaluate("""() => {
                const original = game.spawn_spawnEnemyRowAt, ys = [];
                game.spawn_spawnEnemyRowAt = function(y,...rest) {ys.push(y); return original(y,...rest)};
                try {game.meta_startRun()} finally {game.spawn_spawnEnemyRowAt=original}
                return ys;
            }""")

        def pegs():
            # The round-start checkpoint precedes grinding. Inspect the production board
            # builder at that boundary without saving the resulting test board.
            return page.evaluate("""() => {game.phase_gathering_initPachinko(false);
                return ['wind','flying_sword'].map(type=>game.pegs.filter(p=>p.type===type).length)}""")

        def stored(key):
            return page.evaluate('key=>JSON.parse(localStorage.getItem(key))', key)

        def set_stored(key, value):
            page.evaluate('([key,value])=>localStorage.setItem(key,JSON.stringify(value))', [key, value])

        try:
            load()
            base = snapshot('baseline')
            assert (base['rows'], base['wind'], base['sword']) == (3, 0, 0)
            page.evaluate("game.meta_openShop(); game.meta_currentShopCategory='resource'; game.ui_renderShop()")
            sp = page.locator('.shop-upgrade-card').filter(has_text='雷光充能')
            assert base['shopCharge'] == 0.03
            assert '当前 1/3 级' in sp.inner_text()
            assert '3 闪电符文' in sp.inner_text()
            sp.get_by_role('button').click()
            assert '当前 2/3 级' in sp.inner_text()
            assert '还差 5 闪电符文' in sp.inner_text()
            preview_element = page.locator('#shop-upgrade-preview')
            assert '雷光充能' in preview_element.inner_text() and '9%' in preview_element.inner_text()
            assert '保留 35%' in preview_element.inner_text()
            results['upgraded'] = sp.inner_text()
            before = stored(ACCOUNT)
            assert page.evaluate("game.meta_buyUpgrade('sp_regen')") is False
            assert stored(ACCOUNT) == before
            assert page.evaluate("""() => ['defense_line','init_wind_peg','init_sword_peg'].every(id=>game.meta_buyUpgrade(id))""")
            assert not page.evaluate("game.meta_buyUpgrade('init_wind_peg')")
            paid = stored(ACCOUNT)
            assert [paid['resources'][k] for k in ('rune_fragments','rune_scatter','rune_pierce','rune_lightning')] == [0,2,0,1]
            load()
            page.evaluate('game.meta_applyUpgrades();game.meta_applyUpgrades()')
            preview = snapshot('reloadBeforeStart')
            assert (preview['rows'],preview['wind'],preview['sword']) == (2,1,1)
            assert preview['savedLevels']['sp_regen'] == 2 and preview['shopCharge'] == 0.06
            results['runOneRowYs'] = start()
            first = snapshot('firstCheckpoint')
            assert len(results['runOneRowYs']) == 2 and first['valid'] and first['resume'] == 'round_start'
            assert first['grant']['levels'] == {'init_wind_peg':1,'init_sword_peg':1} and first['pending']=={}
            first_run = stored(RUN)
            assert pegs() == [1,1]
            # Simulate a close between writing the run and writing back the account.
            set_stored(ACCOUNT, paid)
            load()
            assert snapshot('recoverAfterRunWrite')['pending'] == {}
            assert page.evaluate('game.sys_loadRunState()')
            assert pegs() == [1,1]
            resumed = snapshot('resumedFirst')
            assert (resumed['rows'],resumed['wind'],resumed['sword']) == (2,1,1)
            results['runTwoRowYs'] = start()
            second = snapshot('secondCheckpoint')
            assert len(results['runTwoRowYs']) == 2 and second['grant'] is None and pegs() == [0,0]
            # Legacy v2 pre-field runs stay untouched, including newer paid entitlements.
            first_run.pop('temporaryGrant',None)
            set_stored(RUN,first_run)
            load()
            assert page.evaluate("game.meta_buyUpgrade('init_wind_peg')")
            load()
            assert page.evaluate('game.sys_loadRunState()')
            old = snapshot('legacyContinueWithNewPurchase')
            assert old['valid'] and old['pending']=={'init_wind_peg':1} and (old['wind'],old['sword'])==(0,0)
            assert pegs()==[0,0]
            # Simulate a failed initial checkpoint; buying rights are still in the account.
            page.evaluate("""() => {
                const orig=Storage.prototype.setItem;
                Storage.prototype.setItem=function(k,v) {
                    if(k==='echo_alchemist_run_state') throw Error('injected checkpoint failure');
                    return orig.call(this,k,v);
                };
            }""")
            start()
            failed = snapshot('failedCheckpoint')
            assert failed['pending']=={'init_wind_peg':1} and not failed['valid']
            load()
            start()
            final = snapshot('retryCheckpoint')
            assert final['pending']=={} and final['grant']['levels']=={'init_wind_peg':1} and pegs()==[1,0]
            assert not errors, errors
        finally:
            results['pageErrors'] = errors
            if output:
                output.write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
            browser.close()
    print('PASS: shop reload, first checkpoint, same run, second start, old v2, write retry and the live charge upgrade')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--url',default='http://localhost:3002/')
    parser.add_argument('--overlay',type=Path,help='Override candidate ESM responses from this isolated source root')
    parser.add_argument('--out',type=Path)
    args=parser.parse_args()
    run(args.url,args.overlay,args.out)
