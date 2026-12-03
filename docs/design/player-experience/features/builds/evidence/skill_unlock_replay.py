"""Compare real Frost Nova unlock/equip/cast with the same save and no cast."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import sync_playwright
import potion_and_persistence_replay as evidence
from rune_socket_replay import OBSERVE, URL

SKILL_ID = 'skill_frost_nova_burst'
SKILL_NAME = '冰霜新星'
RUNES = ('rune_cryo_1', 'rune_bounce_1', 'rune_cryo_2')
READ_SKILL = """() => ({
    round:game.round, phase:game.phase, skillPoints:game.skillPoints, charge:game.skillChargeActualValue,
    inventory:game.runeInventory, grid:game.runeGrid, purchased:game.purchasedSkillIds,
    words:[...game._activeRunewordIds], unlocked:game.unlockedSkills.map(s=>({id:s.id,cost:s.cost,source:s.source})),
    equipped:game.equippedSkillIds, active:game.activeSkills.map(s=>s.id), damage:game.roundDamage,
    magazine:game.ammoQueue.map(r=>r.damage),
    enemies:game.enemies.map(e=>({hp:e.hp,temp:e.temp,x:e.pos.x,y:e.pos.y})),
    inputs:[...document.querySelectorAll('[data-hotspot^=skill]')].map(e=>({
        slot:e.dataset.hotspot, label:e.getAttribute('aria-label'), disabled:e.getAttribute('aria-disabled'),
    })),
    editorCount:document.getElementById('skill-editor-count').innerText,
    toast:document.getElementById('toast').innerText,
})"""


def replay(browser, root, storage, leg, device, revision):
    mobile = device == 'touch'
    state = evidence.fixture(storage, 'add')
    assert not any(state['runeGrid'])
    state['runeInventory'] = [{'id': rune, 'level':1} for rune in RUNES]
    state['skillPoints'] = 2
    state['skillChargeActualValue'] = 0
    state['skillChargeTempValue'] = 0
    saved = next(v for v in storage['origins'][0]['localStorage'] if v['name']=='echo_alchemist_run_state')
    saved['value'] = json.dumps(state)
    result = {'git':revision, 'device':device, 'leg':leg, 'runes':state['runeInventory'],
              'fixtureSkillPoints':2, 'errors':[], 'operations':[]}
    viewport = {'width':390,'height':844} if mobile else {'width':1366,'height':900}
    context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile,
                                  storage_state=storage, service_workers='block')
    evidence.intercept(context, root)
    page = context.new_page()
    page.set_default_timeout(9000)
    page.set_default_navigation_timeout(25000)
    name = f'frost-nova-{device}-{leg}'
    page.on('pageerror', lambda error:result['errors'].append(str(error)))

    def hit(selector, label=None):
        control = page.locator(selector)
        if label:
            control = control.filter(has_text=label)
        control = control.first
        control.tap() if mobile else control.click()
        result['operations'].append({'selector':selector,'exactSkill':label})

    def snapshot(key):
        result[key] = page.evaluate(READ_SKILL)
        return result[key]

    try:
        page.goto(URL, wait_until='domcontentloaded')
        hit('#meta-continue-btn')
        page.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
        page.evaluate(OBSERVE)
        initial = snapshot('initial')
        assert SKILL_ID not in [s['id'] for s in initial['unlocked']]
        assert initial['skillPoints'] == 2 and not initial['purchased']
        hit('[data-hotspot=runes]')
        for i, rune in enumerate(('寒冰符文','弹跃符文','冰晶符文'),3):
            hit(f'#rune-cell-{i}')
            hit('#rune-picker-list button',rune)
        unlocked = snapshot('unlocked')
        assert unlocked['words'] == ['runeword_frost_nova'] and not unlocked['inventory']
        assert {'id':SKILL_ID,'cost':2,'source':'runeword'} in unlocked['unlocked']
        assert SKILL_ID in unlocked['active']
        if mobile:
            hit('#phase-rune-launcher .rune-launcher-close-btn')
        hit('[data-hotspot=skilledit]')
        card = page.locator('.skill-editor-card').filter(has_text=SKILL_NAME).first
        assert card.is_visible()
        result['editorCard'] = card.inner_text()
        assert '词条' in result['editorCard'] and '2 SP' in result['editorCard']
        hit('.skill-editor-card',SKILL_NAME)
        assert SKILL_ID not in snapshot('unequipped')['equipped']
        hit('.skill-editor-card',SKILL_NAME)
        assert SKILL_ID in snapshot('equipped')['active']
        evidence.save_screen(context,page,name+'-equipped')
        hit('#skill-editor-close-btn')
        if mobile and page.locator('#info-drawer:not(.translate-y-full)').count():
            hit('#info-drawer .enemy-info-close')
            page.wait_for_function("document.getElementById('info-drawer').classList.contains('translate-y-full')")
        skill_button = f'[data-hotspot^=skill][aria-label^="{SKILL_NAME}，"]'
        page.wait_for_function("s=>document.querySelector(s)?.ariaDisabled==='false'",arg=skill_button)
        before = snapshot('beforeCast')
        if leg == 'cast':
            hit(skill_button)
            page.wait_for_function("s=>game.skillPoints===0 && document.querySelector(s)?.ariaDisabled==='true'",arg=skill_button)
        after = snapshot('after')
        assert after['magazine'] == before['magazine']
        result['received'] = page.evaluate('proof')
        if leg == 'cast':
            assert after['skillPoints'] == 0 and after['damage'] > 0
            assert all(post['hp'] < pre['hp'] and post['temp'] < pre['temp']
                       for pre,post in zip(before['enemies'],after['enemies'],strict=True))
            assert any(SKILL_NAME in (s['label'] or '') and 'SP不足' in s['label'] for s in after['inputs'])
            assert any(e['trusted'] and e['name']=='click' and SKILL_NAME in e['text'] for e in result['received']['inputs'])
            evidence.save_screen(context,page,name+'-after')
        else:
            assert after['skillPoints'] == 2 and after['damage'] == 0 and before['enemies'] == after['enemies']
        assert not result['errors']
        result['completed'] = True
        print(name, after['skillPoints'], after['damage'], flush=True)
    finally:
        (evidence.OUT / f'{name}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        context.close()
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    parser.add_argument('--device',choices=('desktop','touch','both'),default='both')
    args = parser.parse_args()
    root = args.root.resolve()
    evidence.OUT = args.out.resolve()
    evidence.OUT.mkdir(parents=True,exist_ok=True)
    sys.path.insert(0,str(root/'tests'))
    from emplacement_play import checkpoint
    revision = subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',headless=True,args=['--autoplay-policy=no-user-gesture-required'])
        for device in ('touch','desktop') if args.device=='both' else (args.device,):
            control,cast = [replay(browser,root,checkpoint(URL,False),leg,device,revision) for leg in ('control','cast')]
            for field in ('skillPoints','charge','grid','magazine','enemies'):
                assert control['beforeCast'][field] == cast['beforeCast'][field]
        browser.close()


if __name__=='__main__':
    main()
