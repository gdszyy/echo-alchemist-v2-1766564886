"""Read the fixed arrangement, resonance and first-shot UI through actual input."""
import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import sync_playwright
import potion_and_persistence_replay as evidence
from rune_socket_replay import OBSERVE, READ, URL

AUTO = '[onclick*="ui_autoArrangeRunes"]'
FIVE = ('rune_cryo_1', 'rune_cryo_1', 'rune_bounce_1', 'rune_bounce_1', 'rune_pierce_1')
FOUR_AXES = ('rune_cryo_1',) * 8 + ('rune_pierce_1',)
UI = """() => {
    const text = id => document.getElementById(id).innerText;
    const visible = id => !!document.getElementById(id).getClientRects().length;
    return {toast:text('toast'), toastShown:document.getElementById('toast').classList.contains('toast-visible'),
        detail:text('rune-picker-detail'), layers:text('rune-stats-summary'),
        resonance:visible('rune-resonance-summary') ? text('rune-resonance-summary') : '',
        cryoTier:game.activeElementResonances?.cryo?.threshold || 0,
        launcherLabel:document.querySelector('[data-hotspot=runes]').getAttribute('aria-label')};
}"""


def replay(browser, root, storage, device, case, runes, revision, expected_level_four,
           expect_visible_toast, expect_codex_readable):
    mobile = device == 'touch'
    state = evidence.fixture(storage, 'add')
    assert not any(state['runeGrid'])
    state['runeInventory'] = [{'id': rune, 'level': level} for rune, level in runes]
    saved = next(v for v in storage['origins'][0]['localStorage'] if v['name'] == 'echo_alchemist_run_state')
    saved['value'] = json.dumps(state)
    viewport = {'width': 390, 'height': 844} if mobile else {'width': 1366, 'height': 900}
    context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile,
                                  storage_state=storage, service_workers='block')
    evidence.intercept(context, root)
    page = context.new_page()
    page.set_default_timeout(9000)
    page.set_default_navigation_timeout(25000)
    name = f'{case}-{device}'
    result = {'git': revision, 'device': device, 'case': case, 'fixture': state['runeInventory'],
              'errors': [], 'inputs': []}
    page.on('pageerror', lambda error: result['errors'].append(str(error)))

    def hit(selector):
        control = page.locator(selector).first
        control.tap() if mobile else control.click()
        result['inputs'].append(selector)

    def sample(key):
        result[key] = {**page.evaluate(READ), **page.evaluate(UI)}
        return result[key]

    def capture_toast(key, expected):
        page.wait_for_timeout(400)
        toast = page.evaluate("""() => {
            const toast = document.getElementById('toast');
            const panel = document.getElementById('phase-rune-launcher');
            const {x,y,width,height} = toast.getBoundingClientRect();
            const style = getComputedStyle(toast);
            return {text:toast.innerText, placement:toast.dataset.placement, toastLayer:style.zIndex,
                panelLayer:getComputedStyle(panel).zIndex, opacity:Number(style.opacity),
                pointerEvents:style.pointerEvents, rect:[x,y,width,height]};
        }""")
        result[key] = toast
        assert toast['text'] == expected and toast['opacity'] > .95
        assert toast['pointerEvents'] == 'none'
        assert toast['placement'] == 'rune-arrange'
        if mobile:
            assert int(toast['toastLayer']) > int(toast['panelLayer'])
        x,y,w,h = toast['rect']
        assert x>=0 and y>=0 and x+w<=viewport['width'] and y+h<=viewport['height']
        evidence.save_screen(context, page, name+'-'+key)

    try:
        page.goto(URL, wait_until='domcontentloaded')
        hit('#meta-continue-btn')
        page.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
        page.evaluate(OBSERVE)
        hit('[data-hotspot=runes]')
        original = sample('initial')
        if case.startswith('auto-five'):
            hit(AUTO)
            fitted = sample('arranged')
            assert set(fitted['words']) == {'专注射击', '动能衰变'}
            assert fitted['grid'][4] == {'id': 'rune_pierce_1', 'level': 1}
            actual = Counter((r['id'],r['level']) for r in fitted['grid'] if r)
            assert actual == Counter(runes) and not fitted['inventory']
            assert fitted['toastShown'] and fitted['toast'] == '已排布，激活 2 种词条'
            assert all(name in fitted['shownWords'] for name in fitted['words'])
            if expect_visible_toast:
                capture_toast('success-toast', '已排布，激活 2 种词条')
            evidence.save_screen(context, page, name)
            page.locator('#rune-active-runewords').scroll_into_view_if_needed()
            evidence.save_screen(context, page, name+'-words')
        elif case == 'auto-single':
            hit(AUTO)
            fitted = sample('arranged')
            assert not fitted['words'] and not fitted['inventory']
            assert fitted['grid'][0] == {'id':'rune_cryo_1','level':1}
            capture_toast('zero-toast','已排布，当前组合未激活词条')
            hit(AUTO)
            capture_toast('empty-toast','库存中没有符文')
            assert sample('afterEmpty')['grid'] == fitted['grid']
            page.wait_for_function("!document.getElementById('toast').classList.contains('toast-visible')")
            result['toastExpired'] = True
        elif case == 'word-four':
            hit(AUTO)
            arranged = sample('arranged')
            assert arranged['words'] == ['专注射击'] and not arranged['inventory']
            assert arranged['effects']['focused_fire']['level'] == 4
            assert arranged['effects']['focused_fire']['params'] == {'critChance':.5,'critDamage':3.5}
            assert arranged['preview']['critChance'] == .5
            assert arranged['grid'][4]['id'] == 'rune_pierce_1'
            hit('#rune-active-runewords .rune-list-card--active')
            modal_tabs = '#runeword-detail-tabs button'
            dynamic = '#runeword-detail-dynamic'
            result['modalLevels'] = page.locator(modal_tabs).all_text_contents()
            result['modalInitialEffect'] = page.locator(dynamic).inner_text()
            assert '50%' in result['modalInitialEffect'] and '350%' in result['modalInitialEffect']
            assert result['modalLevels'] == [f'Lv.{n}' for n in range(1,5 if expected_level_four else 4)]
            if expected_level_four:
                assert page.locator(modal_tabs+'[data-lv="4"]').get_attribute('aria-pressed') == 'true'
                assert 'Lv.1 基础效果' in page.locator('#runeword-detail-overlay').inner_text()
            evidence.save_screen(context,page,name+'-modal')
            if expected_level_four:
                hit(modal_tabs+'[data-lv="1"]')
                result['modalFirstEffect'] = page.locator(dynamic).inner_text()
                assert '20%' in result['modalFirstEffect'] and '200%' in result['modalFirstEffect']
                hit(modal_tabs+'[data-lv="4"]')
                assert '350%' in page.locator(dynamic).inner_text()
                assert page.locator(modal_tabs+'[data-lv="4"]').get_attribute('aria-pressed') == 'true'
                assert page.locator(modal_tabs+'[aria-pressed="true"]').count() == 1
            hit('#runeword-detail-close')
            hit('#rune-tab-codex')
            codex = '#rune-codex-list [data-runeword-id=runeword_focused_fire]'
            page.locator(codex).first.scroll_into_view_if_needed()
            codex_tab = codex+' button[data-level]'
            result['codexLevels'] = page.locator(codex_tab).all_text_contents()
            assert result['codexLevels'] == result['modalLevels']
            if expected_level_four:
                assert page.locator(codex+' button[data-level="4"]').get_attribute('aria-pressed') == 'true'
                hit(codex+' button[data-level="1"]')
                result['codexFirstEffect'] = page.locator('#codex-desc-runeword_focused_fire').inner_text()
                assert '20%' in result['codexFirstEffect'] and '200%' in result['codexFirstEffect']
                hit(codex+' button[data-level="4"]')
                result['codexFourthEffect'] = page.locator('#codex-desc-runeword_focused_fire').inner_text()
                assert '50%' in result['codexFourthEffect'] and '350%' in result['codexFourthEffect']
                assert page.locator(codex+' button[data-level="4"]').get_attribute('aria-pressed') == 'true'
                assert page.locator(codex_tab+'[aria-pressed="true"]').count() == 1
                assert 'Lv.1 基础效果' in page.locator(codex).first.inner_text()
            card = page.locator(codex).first
            result['codexLayout'] = card.evaluate("""(card) => {
                const box = e => {
                    const {x,y,width,height,right} = e.getBoundingClientRect();
                    return {x,y,width,height,right};
                };
                return {card:box(card), display:getComputedStyle(card).display,
                    dynamic:box(card.querySelector('#codex-desc-runeword_focused_fire')),
                    buttons:[...card.querySelectorAll('button[data-level]')].map(box)};
            }""")
            if expect_codex_readable:
                bounds = result['codexLayout']
                assert bounds['dynamic']['width'] >= 160
                assert all(bounds['card']['x'] <= b['x'] and b['right'] <= bounds['card']['right'] for b in bounds['buttons'])
            page.wait_for_function("!document.getElementById('toast').classList.contains('toast-visible')")
            evidence.save_screen(context,page,name+'-codex')
            if expected_level_four:
                hit('#rune-tab-launcher')
                assert sample('afterPreview')['effects'] == arranged['effects']
                hit('#rune-cell-4')
                assert not sample('afterRemovingCore')['words']
                hit('#rune-tab-codex')
                assert page.locator(codex+' button[data-level="1"]').get_attribute('aria-pressed') == 'true'
                hit(codex+' button[data-level="4"]')
                assert '350%' in page.locator('#codex-desc-runeword_focused_fire').inner_text()
                hidden = page.locator('#rune-codex-list [data-codex-state=undiscovered]').first
                assert hidden.count() == 1 and hidden.locator('button[data-level]').count() == 0
                result['inactiveAndUndiscoveredVerified'] = True
        else:
            level = runes[0][1]
            hit('#rune-cell-0')
            detail = sample('picker')['detail']
            assert f'冰霜共鸣累积 {level} 层' in detail
            evidence.save_screen(context, page, name+'-picker')
            hit('#rune-picker-list button')
            fitted = sample('fitted')
            assert f'冰霜 {level} 层' in fitted['layers']
            assert '同属性层数达到门槛后激活共鸣' in fitted['layers']
            assert '基础属性' not in fitted['layers']
            if level == 1:
                assert not fitted['resonance'] and fitted['cryoTier'] == 0
                assert fitted['ammo'] == original['ammo'] and fitted['preview'] == original['preview']
                assert fitted['preview']['cryo'] == 0
            else:
                assert '一阶' in fitted['resonance'] and fitted['cryoTier'] == 3
            page.locator('#rune-stats-summary').scroll_into_view_if_needed()
            evidence.save_screen(context, page, name+'-fitted')
            if mobile:
                hit('#phase-rune-launcher .rune-launcher-close-btn')
            page.wait_for_function('!game.isPaused')
            launcher_label = sample('combat')['launcherLabel']
            assert '计入属性共鸣层数' in launcher_label
            hit('[data-hotspot=chamber]')
            result['chamber'] = page.locator('#emplacement-inspection').inner_text()
            evidence.save_screen(context, page, name+'-chamber')
            page.keyboard.press('Escape')
            if level == 1:
                box = page.locator('#gameCanvas').bounding_box()
                x = box['x'] + box['width'] * .5
                sy, ty = [box['y'] + box['height'] * fraction for fraction in (.67, .17)]
                if mobile:
                    cdp = context.new_cdp_session(page)
                    for kind, points in [('touchStart',[{'x':x,'y':sy}]),
                                         ('touchMove',[{'x':x,'y':ty}]), ('touchEnd',[])]:
                        cdp.send('Input.dispatchTouchEvent', {'type':kind, 'touchPoints':points})
                    cdp.detach()
                else:
                    page.mouse.move(x, sy)
                    page.mouse.down()
                    page.mouse.move(x, ty, steps=5)
                    page.mouse.up()
                page.wait_for_function('proof.shots.length===1')
                shot = page.evaluate('proof.shots[0]')
                assert (shot['ammoBefore'], shot['ammoAfter']) == (3,2)
                assert shot['burst'] and all(burst['cryo'] == 0 for burst in shot['burst'])
        result['received'] = page.evaluate('proof')
        assert not result['errors']
        result['completed'] = True
        print(name, flush=True)
    finally:
        (evidence.OUT / f'{name}.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
        context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--device', choices=('desktop','touch','both'), default='both')
    parser.add_argument('--cases', nargs='+', choices=('auto-five','auto-five-reversed','auto-single','cryo-one','cryo-three','word-four'),
                        default=('auto-five','auto-five-reversed','cryo-one','cryo-three'))
    parser.add_argument('--expect-level-four', action='store_true')
    parser.add_argument('--expect-visible-toast', action='store_true')
    parser.add_argument('--expect-codex-readable', action='store_true')
    args = parser.parse_args()
    root = args.root.resolve()
    evidence.OUT = args.out.resolve()
    evidence.OUT.mkdir(parents=True, exist_ok=True)
    sys.path.insert(0, str(root/'tests'))
    from emplacement_play import checkpoint
    revision = subprocess.check_output(['git','rev-parse','HEAD'], cwd=root, text=True).strip()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=['--autoplay-policy=no-user-gesture-required'])
        for device in ('touch','desktop') if args.device == 'both' else (args.device,):
            for name, pairs in (
                ('auto-five', [(r,1) for r in FIVE]), ('auto-five-reversed', [(r,1) for r in reversed(FIVE)]),
                ('auto-single', [('rune_cryo_1',1)]),
                ('cryo-one', [('rune_cryo_1',1)]), ('cryo-three', [('rune_cryo_1',3)]),
                ('word-four', [(r,1) for r in FOUR_AXES]),
            ):
                if name in args.cases:
                    replay(browser, root, checkpoint(URL,False), device, name, pairs, revision,
                           args.expect_level_four, args.expect_visible_toast, args.expect_codex_readable)
        browser.close()


if __name__ == '__main__':
    main()
