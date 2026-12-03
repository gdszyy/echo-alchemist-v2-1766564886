"""Exercise real potion and independent skill changes across safe-checkpoint refreshes."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import sync_playwright
import potion_and_persistence_replay as evidence
from rune_socket_replay import URL

TRANSACTION_STATE = """() => {
    const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
    const copy = (source, fields) => Object.fromEntries(fields.map(f=>[f,source[f]??null]));
    const fields = ['preparedPotionSpell','runeInventory','potionRecipeHistory','knownPotionSpellIds',
       'runFragments','equippedSkillIds','skillPoints','runeGrid','round','phase','ammoQueue'];
    const draft = data => data && ({form:data.formId, state:data.state,
        consumed:data.consumedRunes?.map(r=>[r.id,r.level]),
        pending:data.pendingRunes?.map(r=>[r.id,r.level]),
        rootId:data.root?.potionId, restored:!!data.restoredFromSave});
    return {live:{...copy(game,fields), draft:draft(game._potionAlchemyDraft),
                 activeSkills:game.activeSkills.map(s=>s.id)},
        saved:{...copy(saved,fields), draft:draft(saved.potionAlchemyDraft), point:saved.resumePoint},
        slot:document.querySelector('[data-hotspot=potion]')?.getAttribute('aria-label') ?? null,
        ui:['potion-preview-card','potion-current-card','potion-action-result','skill-editor-count'].map(
            id=>document.getElementById(id)?.innerText)};
}"""
SKILL_ID = 'skill_arcane_missiles'
SKILL_NAME = '奥术飞弹'


def run(browser, root, storage, case, device, revision):
    mobile = device == 'touch'
    evidence.fixture(storage, 'potion' if case != 'independent-skill' else 'add')
    context = browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1366,'height':900},
                                  is_mobile=mobile, has_touch=mobile, storage_state=storage,
                                  service_workers='block')
    evidence.intercept(context,root)
    page = context.new_page()
    page.set_default_timeout(9000)
    page.set_default_navigation_timeout(25000)
    name = f'{case}-{device}'
    result = {'git':revision,'device':device,'case':case,'errors':[],'inputs':[],'dialogs':[]}
    page.on('pageerror',lambda error:result['errors'].append(str(error)))

    def confirm(dialog):
        result['dialogs'].append(dialog.message)
        dialog.accept()

    page.on('dialog',confirm)

    def click(selector, label=None):
        element = page.locator(selector)
        if label:
            element = element.filter(has_text=label)
        element = element.first
        element.tap() if mobile else element.click()
        result['inputs'].append({'selector':selector,'label':label})

    def enter():
        click('#meta-continue-btn')
        page.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")

    def reload_game():
        page.reload(wait_until='domcontentloaded')
        enter()

    def snapshot(key):
        result[key] = page.evaluate(TRANSACTION_STATE)
        return result[key]

    def verify_checkpoint(before, after):
        for field in ('round','phase','ammoQueue','skillPoints'):
            assert before['live'][field] == after['live'][field],field
        assert before['saved']['point'] == after['saved']['point'] == 'combat_idle'

    def open_potion():
        click('[data-hotspot=runes]')
        click('#rune-tab-potion')

    def open_skill():
        click('[data-hotspot=skilledit]')

    try:
        page.goto(URL,wait_until='domcontentloaded')
        enter()
        initial = snapshot('initial')
        if case == 'independent-skill':
            assert SKILL_ID in initial['live']['activeSkills']
            open_skill()
            click('.skill-editor-card',SKILL_NAME)
            removed = snapshot('unequipped')
            assert SKILL_ID not in removed['live']['activeSkills']
            assert removed['saved']['equippedSkillIds'] == removed['live']['equippedSkillIds']
            reload_game()
            resumed = snapshot('resumedUnequipped')
            verify_checkpoint(initial,resumed)
            assert SKILL_ID not in resumed['live']['activeSkills']
            open_skill()
            click('.skill-editor-card',SKILL_NAME)
            added = snapshot('reequipped')
            assert SKILL_ID in added['live']['activeSkills']
            assert added['saved']['equippedSkillIds'] == added['live']['equippedSkillIds']
            reload_game()
            resumed = snapshot('resumedReequipped')
            verify_checkpoint(initial,resumed)
            assert SKILL_ID in resumed['live']['activeSkills']
            assert initial['live']['runeInventory'] == resumed['live']['runeInventory']
            assert initial['live']['runeGrid'] == resumed['live']['runeGrid']
            open_skill()
            evidence.save_screen(context,page,name+'-resumed')
        else:
            open_potion()
            for label in ('寒冰符文','冰晶符文','寒冰符文'):
                click('#potion-rune-inventory button',label)
            click('#potion-form-controls [data-form-id=bottle]')
            draft = snapshot('readyDraft')
            assert not draft['live']['runeInventory'] and draft['live']['preparedPotionSpell'] is None
            assert len(draft['live']['draft']['consumed']) == 3 and len(draft['live']['draft']['pending']) == 3
            assert page.locator('#potion-confirm-btn').is_enabled()
            if case == 'potion-seal':
                click('#potion-confirm-btn')
                sealed = snapshot('sealed')
                assert sealed['live']['preparedPotionSpell']['potionId'] == 'potion_frost_seal'
                assert sealed['live']['preparedPotionSpell']['charges'] == 3
                if mobile:
                    click('#phase-rune-launcher .rune-launcher-close-btn')
                reload_game()
                resumed = snapshot('sealedResumed')
                verify_checkpoint(initial,resumed)
                for field in ('preparedPotionSpell','runeInventory','potionRecipeHistory','knownPotionSpellIds'):
                    assert resumed['live'][field] == sealed['live'][field],field
                    assert resumed['saved'][field] == sealed['live'][field],field
                open_potion()
                page.locator('#potion-current-card').scroll_into_view_if_needed()
                evidence.save_screen(context,page,name+'-resumed')
            else:
                fields = ('form','consumed','pending','rootId')
                assert all(draft['saved']['draft'][key] == draft['live']['draft'][key] for key in fields)
                assert not draft['saved']['runeInventory']
                reload_game()
                resumed = snapshot('draftResumed')
                verify_checkpoint(initial,resumed)
                assert all(resumed['live']['draft'][key] == draft['live']['draft'][key] for key in fields)
                assert resumed['live']['draft']['restored'] is True
                assert resumed['live']['runeInventory'] == []
                assert resumed['live']['runFragments'] == initial['live']['runFragments']
                open_potion()
                assert page.locator('#potion-confirm-btn').is_enabled()
                assert snapshot('draftPanelResumed')['live']['draft']['state'] == draft['live']['draft']['state']
                assert '霜封药剂' not in page.locator('#potion-preview-card').inner_text()
                evidence.save_screen(context,page,name+'-resumed')
                if case == 'potion-abort':
                    click('#rune-tab-launcher')
                    aborted = snapshot('aborted')
                    assert len(result['dialogs']) == 1 and '不会返还' in result['dialogs'][0]
                    assert not aborted['live']['runeInventory'] and not aborted['live']['draft']['consumed']
                    entry = aborted['live']['potionRecipeHistory'][-1]
                    assert entry['outcome'] == 'aborted' and entry['refund'] > 0
                    assert aborted['live']['runFragments'] == initial['live']['runFragments'] + entry['refund']
                    reload_game()
                    after = snapshot('abortResumed')
                    verify_checkpoint(initial,after)
                    for field in ('runFragments','runeInventory','potionRecipeHistory','preparedPotionSpell'):
                        assert after['live'][field] == aborted['live'][field],field
                    open_potion()
                    click('#rune-tab-launcher')
                    final = snapshot('noReplayedRefund')
                    assert len(result['dialogs']) == 1
                    assert final['live']['runFragments'] == after['live']['runFragments']
                    assert final['live']['potionRecipeHistory'] == after['live']['potionRecipeHistory']
                    evidence.save_screen(context,page,name+'-no-repeat')
        assert not result['errors']
        result['completed'] = True
        print(name,flush=True)
    finally:
        (evidence.OUT/f'{name}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    parser.add_argument('--device',choices=('desktop','touch','both'),default='both')
    cases = ('potion-draft','potion-seal','potion-abort','independent-skill')
    parser.add_argument('--cases',nargs='+',choices=cases,default=cases)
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
            for case in args.cases:
                run(browser,root,checkpoint(URL,False),case,device,revision)
        browser.close()


if __name__=='__main__':
    main()
