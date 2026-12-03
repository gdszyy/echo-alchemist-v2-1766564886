"""Exercise potion consumption and the persistence boundary for launcher edits."""
import argparse
import base64
import copy
import json
import mimetypes
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright
from rune_socket_replay import OBSERVE, OUT as DEFAULT_OUT, READ, RUNES, URL

OUT = DEFAULT_OUT

POTION_RUNES = ('rune_cryo_1', 'rune_cryo_2', 'rune_cryo_1')
RELIC = 'relic_sage_apothecary'
POTION_READ = """() => ({
    round:game.round, phase:game.phase, inventory:game.runeInventory, spell:game.preparedPotionSpell,
    draft:game._potionAlchemyDraft, recipeHistory:game.potionRecipeHistory, sp:game.skillPoints,
    magazine:game.ammoQueue.map(r => r.damage), roundDamage:game.roundDamage,
    enemies:game.enemies.map(e=>({hp:e.hp,temp:e.temp,frozenFrames:e.frozenTurns||0,isFrozen:!!e.isFrozen})),
    text:['potion-preview-card','potion-rune-selected-count','potion-current-card','potion-action-result'].map(
        id=>document.getElementById(id)?.innerText),
    control:document.querySelector('[data-hotspot=potion]')?.ariaLabel,
})"""

WATCH_ENEMY_TURN = """() => {
    const read = e => ({x:e.pos.x,y:e.pos.y,hp:e.hp,temp:e.temp,active:e.active,
        targetY:e.dropTargetY,
        frozenDisplay:!!e.isFrozen,frozenTurn:!!e.isFrozenCurrentTurn,
        frozenFrames:e.frozenTurns||0,frozenCount:e.frozenCount||0,
        type:e.type,affixes:e.affixes||[],actionPhase:e.actionPhase});
    const enemies = [...game.enemies];
    proof.enemyTurn = [];
    const startActions = [];
    const executions = [];
    proof.enemyPositions = () => enemies.map(read);
    enemies.forEach((enemy, index) => {
        const start = enemy.startTurnAction;
        const execute = enemy.executeTurnAction;
        startActions[index] = 0;
        executions[index] = 0;
        enemy.startTurnAction = function (...args) {
            startActions[index]++;
            return start.apply(this, args);
        };
        enemy.executeTurnAction = function (...args) {
            executions[index]++;
            return execute.apply(this, args);
        };
    });
    const process = game.phase_enemy_processTurn;
    game.phase_enemy_processTurn = function (enemy) {
        const index = enemies.indexOf(enemy);
        const before = read(enemy);
        const actions = startActions[index];
        const executed = executions[index];
        const result = process.call(this, enemy);
        proof.enemyTurn.push({index,before,after:read(enemy),waveActive:this.enemyWaveActive,
            actionStarted:startActions[index]>actions,actionExecuted:executions[index]>executed,
            claimedTurn:enemy.hasActedThisTurn});
        return result;
    };
    game.phase_enemy_startLogic();
}"""

def intercept(context, root):
    def local(route):
        url = urlsplit(route.request.url)
        if url.netloc != urlsplit(URL).netloc:
            route.abort()
            return
        path = (root / (unquote(url.path).lstrip('/') or 'index.html')).resolve()
        if path.is_relative_to(root) and path.is_file():
            mime = 'text/javascript' if path.suffix == '.js' else mimetypes.guess_type(path.name)[0]
            route.fulfill(status=200, body=path.read_bytes(), content_type=mime or 'application/octet-stream')
        else:
            route.fulfill(status=404, body='')
    context.route('**/*', local)


def save_screen(context, page, name):
    cdp = context.new_cdp_session(page)
    shot = cdp.send('Page.captureScreenshot', {'format':'png', 'fromSurface':True})
    (OUT/f'{name}.png').write_bytes(base64.b64decode(shot['data']))
    cdp.detach()


def fixture(storage, kind, temperature=None):
    saved = next(v for v in storage['origins'][0]['localStorage'] if v['name']=='echo_alchemist_run_state')
    state = json.loads(saved['value'])
    for enemy in state['enemies']:
        enemy['hp'] = enemy['maxHp'] = 100
        if temperature is not None:
            enemy['temp'] = temperature
    if kind == 'potion':
        state['ownedRelics'] = list(dict.fromkeys([*state.get('ownedRelics', []), RELIC]))
        state['runeInventory'] = [{'id':r, 'level':1} for r in POTION_RUNES]
    elif kind in ('add','auto'):
        state['runeInventory'] = [{'id':r, 'level':1} for r, _ in RUNES]
    else:
        state['runeGrid'][3:6] = [{'id':r, 'level':1} for r, _ in RUNES]
    saved['value'] = json.dumps(state, ensure_ascii=False)
    return state


def run(browser, context_root, storage, kind, device, git_revision, turn=None, potion_description=None,
        native_potion_save=False):
    mobile = device == 'touch'
    viewport = {'width':390, 'height':844} if mobile else {'width':1366, 'height':900}
    state = fixture(storage, kind, None if turn is None else turn['temp'])
    result = {'git':git_revision, 'kind':kind, 'device':device, 'viewport':viewport, 'inputs':[], 'errors':[],
              'fixture': {'inventory':state['runeInventory'], 'grid':state['runeGrid'],
                          'ownedRelics':state.get('ownedRelics'), 'enemyHp':100}}
    context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile,
                                  storage_state=storage, service_workers='block', device_scale_factor=1)
    intercept(context, context_root)
    page = context.new_page()
    page.set_default_timeout(9000)
    page.set_default_navigation_timeout(25000)
    page.on('pageerror', lambda error:result['errors'].append(str(error)))
    name = f'{kind}-{device}' if turn is None else f'{kind}-{device}-turn-{turn["temp"]}-{turn["leg"]}'
    if turn is not None:
        result['comparison'] = {**turn, 'transition': 'Real enemy scan started directly to exclude projectile effects'}
    def hit(selector, text=None):
        control = page.locator(selector)
        if text:
            control = control.filter(has_text=text)
        control = control.first
        control.tap() if mobile else control.click()
        result['inputs'].append({'selector':selector, 'text':text})
    def enter():
        hit('#meta-continue-btn')
        page.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
    def close_launcher():
        if mobile:
            hit('#phase-rune-launcher .rune-launcher-close-btn')
        page.wait_for_function('!game.isPaused')
    def snapshot(key, script=READ):
        result[key] = page.evaluate(script)
        return result[key]

    def read_description(key):
        current = page.locator('#potion-current-card')
        notes = page.locator('#potion-alchemy-notes .potion-note-entry').filter(has_text='霜封药剂')
        current.scroll_into_view_if_needed()
        card_text = current.inner_text()
        save_screen(context,page,name+'-'+key+'-card')
        notes.scroll_into_view_if_needed()
        note_text = notes.inner_text()
        save_screen(context,page,name+'-'+key+'-notes')
        assert all(potion_description in field and '冻结全场' not in field for field in (card_text,note_text))
        return {'currentCard':card_text,'alchemyNotes':note_text}

    def read_combat_labels(values):
        pixel_control = page.locator('[data-hotspot=potion]')
        assert pixel_control.is_visible()
        values['pixelLabel'] = pixel_control.get_attribute('aria-label')
        assert '剩余 3/4 装药' in values['pixelLabel']
        traditional = page.locator('.potion-skill-button')
        if traditional.count():
            values['traditionalTitle'] = traditional.get_attribute('title')
            values['traditionalVisible'] = traditional.is_visible()
            assert potion_description in values['traditionalTitle'] and '冻结全场' not in values['traditionalTitle']

    try:
        page.goto(URL, wait_until='domcontentloaded')
        enter()
        page.evaluate(OBSERVE)
        hit('[data-hotspot=runes]')
        if kind == 'potion':
            hit('#rune-tab-potion')
            assert snapshot('empty', POTION_READ)['spell'] is None
            for index, rune in enumerate(('寒冰符文','冰晶符文','寒冰符文'), 1):
                hit('#potion-rune-inventory button',rune)
                fed = snapshot(f'feed{index}', POTION_READ)
                assert len(fed['inventory']) == 3-index and len(fed['draft']['consumedRunes']) == index
                assert fed['spell'] is None
                if potion_description and index == 1:
                    result['unrelatedToast'] = page.evaluate("""() => {
                        const toast = document.getElementById('toast');
                        return {text:toast.innerText, placement:toast.dataset.placement,z:getComputedStyle(toast).zIndex};
                    }""")
                    assert result['unrelatedToast']['text'].startswith('投入符文')
                    assert result['unrelatedToast']['placement'] == '' and result['unrelatedToast']['z'] == '200'
            assert '霜封药剂' not in '\n'.join(result['feed3']['text'])
            hit('#potion-form-controls [data-form-id=bottle]')
            assert page.locator('#potion-confirm-btn').is_enabled()
            snapshot('stable', POTION_READ)
            save_screen(context, page, name+'-stable')
            hit('#potion-confirm-btn')
            sealed = snapshot('sealed', POTION_READ)
            assert sealed['spell']['potionId'] == 'potion_frost_seal' and sealed['spell']['charges'] >= 1
            assert not sealed['inventory'] and sealed['spell']['spellTree']['root']['formId']=='bottle'
            assert '霜封药剂' in '\n'.join(sealed['text'])
            if potion_description:
                assert potion_description not in '\n'.join(result['stable']['text'])
                result['copyBeforeReload'] = read_description('sealed')
            save_screen(context, page, name+'-sealed')
            close_launcher()
            page.wait_for_function("()=>document.querySelector('[data-hotspot=potion]')?.ariaDisabled==='false'")
            if native_potion_save:
                result['stored'] = page.evaluate("""() => {
                    const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
                    return {spell:saved.preparedPotionSpell, inventory:saved.runeInventory, point:saved.resumePoint};
                }""")
                page.reload(wait_until='domcontentloaded')
                enter()
                resumed = snapshot('resumed', POTION_READ)
                assert resumed['round'] == sealed['round'] and resumed['magazine'] == sealed['magazine']
                result['editRetained'] = all(resumed[k] == sealed[k] and result['stored'][k] == sealed[k]
                                             for k in ('spell','inventory'))
                hit('[data-hotspot=runes]')
                hit('#rune-tab-potion')
                snapshot('resumedPanel', POTION_READ)
                save_screen(context,page,name+'-resumed')
                assert not result['errors']
                result['completed'] = True
                print(name,'native retained',result['editRetained'],flush=True)
                return result
            if potion_description:
                read_combat_labels(result['copyBeforeReload'])
            prior = snapshot('beforeRelease', POTION_READ)
            releasing = turn is None or turn['leg'] == 'release'
            if releasing:
                hit('[data-hotspot=potion]')
                page.wait_for_function("charges=>game.preparedPotionSpell?.charges===charges-1",arg=sealed['spell']['charges'])
                page.wait_for_function('proof.impacts.length>0')
            after = snapshot('afterRelease', POTION_READ)
            assert after['sp']==prior['sp'] and after['magazine']==prior['magazine']
            if releasing:
                assert after['roundDamage']>prior['roundDamage'] and any(e['isFrozen'] and e['frozenFrames']>0 for e in after['enemies'])
                assert any(e['trusted'] and e.get('hotspot')=='potion' and e['name']=='click' for e in page.evaluate('proof.inputs'))
            else:
                assert after['enemies']==prior['enemies'] and after['spell']==prior['spell']
            if turn is None:
                save_screen(context, page, name+'-release')
            else:
                page.evaluate(WATCH_ENEMY_TURN)
                page.wait_for_function("n=>proof.enemyTurn.length>=n",arg=len(prior['enemies']))
                result['enemyTurn'] = page.evaluate('proof.enemyTurn')
                assert sorted(e['index'] for e in result['enemyTurn']) == list(range(len(prior['enemies'])))
                assert all(e['waveActive'] and e['claimedTurn'] for e in result['enemyTurn'])
                page.wait_for_function("""() => !game.enemyWaveActive && proof.enemyPositions().every(
                    e => !e.active || Math.abs(e.y-e.targetY)<1)""")
                result['enemyPositionsAfterScan'] = page.evaluate('proof.enemyPositions()')
            result['received'] = page.evaluate('proof')
            if potion_description:
                result['reloadSetup'] = 'Legacy safe checkpoint with exact sealed spell and recipe history copied from real UI output'
                assert page.evaluate("""({spell,recipeHistory,inventory}) => {
                    const key = 'echo_alchemist_run_state';
                    const baseline = JSON.parse(localStorage.getItem(key));
                    Object.assign(baseline,{preparedPotionSpell:spell,potionRecipeHistory:recipeHistory,
                        knownPotionSpellIds:[spell.potionId],runeInventory:inventory});
                    const valid = game.sys_validateRunStatePayload(baseline).valid;
                    if (valid) localStorage.setItem(key,JSON.stringify(baseline));
                    return valid;
                }""",sealed)
                page.reload(wait_until='domcontentloaded')
                enter()
                page.wait_for_function("()=>document.querySelector('[data-hotspot=potion]')?.ariaDisabled==='false'")
                result['copyAfterReload'] = {}
                read_combat_labels(result['copyAfterReload'])
                hit('[data-hotspot=runes]')
                hit('#rune-tab-potion')
                result['copyAfterReload'].update(read_description('reloaded'))
                assert snapshot('reloaded',POTION_READ)['spell'] == sealed['spell']
                assert result['copyAfterReload'] == result['copyBeforeReload']
        else:
            snapshot('initial')
            if kind == 'add':
                for cell, rune in zip((3,4,5),RUNES):
                    hit(f'#rune-cell-{cell}')
                    hit('#rune-picker-list button',rune[1])
                assert snapshot('inMemory')['words'] == ['专注射击']
            elif kind == 'auto':
                hit('[onclick*="ui_autoArrangeRunes"]')
                arranged = snapshot('inMemory')
                assert len([e for e in arranged['grid'] if e]) == 3 and not arranged['inventory']
                result['autoActivated'] = arranged['words']
            else:
                hit('#rune-cell-4')
                assert not snapshot('inMemory')['words']
            save_screen(context, page, name+'-edited')
            close_launcher()
            snapshot('afterClose')
            result['stored'] = page.evaluate("""() => {
                const s=JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
                return {grid:s.runeGrid,inventory:s.runeInventory,point:s.resumePoint};
            }""")
            page.reload(wait_until='domcontentloaded')
            enter()
            replay = snapshot('resumed')
            assert replay['round'] == result['initial']['round']
            assert replay['ammo'] == result['initial']['ammo']
            result['editRetained'] = all(replay[k] == result['inMemory'][k] for k in ('grid','inventory','effects'))
            hit('[data-hotspot=runes]')
            save_screen(context, page, name+'-resumed')
        assert not result['errors']
        result['completed'] = True
        print(json.dumps({'case':name,'retained':result.get('editRetained'),
            'damage':result.get('afterRelease',{}).get('roundDamage')}, ensure_ascii=True),flush=True)
    finally:
        (OUT/f'{name}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
        context.close()
    return result


def main():
    global OUT
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=OUT.parents[4])
    parser.add_argument('--cases',nargs='+',choices=['potion','add','remove','auto'],default=['potion','add','remove','auto'])
    parser.add_argument('--device',choices=['desktop','touch','both'],default='both')
    parser.add_argument('--out',type=Path,default=OUT)
    parser.add_argument('--expect-retained',action='store_true',help='Require the stored and resumed launcher edits to match the live state')
    parser.add_argument('--potion-description',help='Require this text on the visible sealed potion card')
    parser.add_argument('--potion-save-only',action='store_true',help='Refresh the native sealed save before firing without editing it')
    parser.add_argument('--potion-turn',action='store_true',help='Compare sealed-but-unused and released with a real enemy scan')
    args=parser.parse_args()
    root=args.root.resolve()
    OUT = args.out.resolve()
    OUT.mkdir(parents=True, exist_ok=True)
    sys.path.insert(0,str(root/'tests'))
    from emplacement_play import checkpoint
    git_revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=['--autoplay-policy=no-user-gesture-required'])
        for device in (['touch','desktop'] if args.device=='both' else [args.device]):
            if args.potion_turn:
                storage = checkpoint(URL,False)
                for temperature in (0, -60):
                    legs = {leg:run(browser,root,copy.deepcopy(storage),'potion',device,git_revision,
                                   {'temp':temperature,'leg':leg}) for leg in ('control','release')}
                    control, release = legs['control'], legs['release']
                    assert control['fixture'] == release['fixture']
                    assert control['beforeRelease'] == release['beforeRelease']
                    assert all(e['before']['temp'] == temperature for e in control['enemyTurn'])
                    assert all(e['before']['temp'] == temperature - 40 for e in release['enemyTurn'])
                    assert any(e['actionStarted'] for e in control['enemyTurn'])
                continue
            for kind in args.cases:
                result = run(browser,root,checkpoint(URL,False),kind,device,git_revision,
                             potion_description=args.potion_description,native_potion_save=args.potion_save_only)
                if args.expect_retained and kind != 'potion':
                    assert result['editRetained'] and result['resumed']['words'] == result['inMemory']['words']
                    assert all(result['stored'][k] == result['inMemory'][k] for k in ('grid','inventory'))
        browser.close()


if __name__=='__main__':
    main()
