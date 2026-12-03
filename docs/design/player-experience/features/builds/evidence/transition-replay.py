"""Real PC transition guard replay from valid saved unfinished-potion checkpoints."""
import argparse
import copy
import hashlib
import io
import json
import mimetypes
from pathlib import Path
import subprocess
import sys
import tarfile
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright
import potion_and_persistence_replay as evidence
from rune_socket_replay import URL

READ = """() => {
    const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
    const readDraft = d => d ? {state:d.state, consumed:d.consumedRunes?.map(r=>[r.id,r.level])||[]} : null;
    const recipes = q => q?.map(r=>r.damage) || [];
    const overlay = document.getElementById('chaos-slot-machine-overlay');
    return {round:game.round, phase:game.phase, mode:game.selectionMode,
        liveAmmo:recipes(game.ammoQueue), charged:recipes(game._chargedAmmoQueue),
        workshop:game.workshopState?.status||null, workshopAmmo:recipes(game.workshopState?.recipes),
        workshopCharged:recipes(game.workshopState?.chargedRecipes), chaosActive:!!game._chaosSlotMachineActive,
        chaosOverlay:overlay?.style.display === 'flex', workshopButton:!!document.querySelector('[data-workshop-action=emplace]')?.getClientRects().length,
        chaosButton:!!document.getElementById('skip-chaos-btn')?.getClientRects().length,
        draft:readDraft(game._potionAlchemyDraft), wallet:game.runFragments, history:game.potionRecipeHistory,
        savePoint:game.sys_getRunSavePoint(), saved:{phase:saved.phase,point:saved.resumePoint,
          wallet:saved.runFragments,draft:readDraft(saved.potionAlchemyDraft),
          inventory:saved.runeInventory,history:saved.potionRecipeHistory},
        toast:document.getElementById('toast')?.innerText,
        trace:window.transitionTrace||[],
    };
}"""

WATCH = """() => {
    window.transitionTrace = [];
    for (const method of ['sys_saveRunState','_sys_saveLauncherAtCombatCheckpoint',
        '_ui_abortPotionAlchemyDraft','ui_handlePotionAlchemyInterrupt']) {
        if (typeof game[method] !== 'function') continue;
        const action = game[method];
        game[method] = function (...args) {
            const before = {phase:this.phase,workshop:this.workshopState?.status||null,ammo:this.ammoQueue.length,
                chaosActive:!!this._chaosSlotMachineActive,savePoint:this.sys_getRunSavePoint()};
            const entry = {method,before,result:null};
            transitionTrace.push(entry);
            const result = action.apply(this,args);
            entry.result = result ?? null;
            return result;
        };
    }
}"""


def setup(storage, kind, draft):
    safe = evidence.fixture(storage,'potion')
    safe.update(potionAlchemyDraft=copy.deepcopy(draft),runeInventory=[],potionRecipeHistory=[],
                preparedPotionSpell=None,runFragments=24,selectedMarbles=[],pendingRoundStartRewards=[],
                pendingSelectionMode=None,marbleQueue=[{'type':'white'} for _ in range(3)])
    starter = [dict(damage=damage, type='normal',finalHits=0,multicast=0) for damage in (7,8,9)]
    if kind == 'workshop':
        safe.update(phase='gathering',resumePoint='gathering_idle',ammoQueue=starter,
                    _chargedAmmoQueue=[],_carryOverAmmo=[],_lastFiredAmmoSnapshot=[])
        safe['workshopState'] = dict(version=1,active=True,status='settled',packageId='transition-fixture',
             packId='mixed',source='run_start',sourceLabel='开局弹珠包',round=safe['round'],
             marbleTypes=['white']*3,launchX=240,recipes=starter,chargedRecipes=[],
             deferredCount=0,boundaryChoice=False,deferAllowed=False)
    else:
        safe.update(phase='selection',resumePoint='selection',ammoQueue=[],workshopState=None,
                    selectionMode='chaos_essence',selectionRequiredCount=3,
                    marblesPool=[{'type':'white'} for _ in range(3)],_chargedAmmoQueue=starter,
                    fateMomentContext={'type':'chaos_essence','active':True,'round':safe['round']})
    saved = next(e for e in storage['origins'][0]['localStorage'] if e['name']=='echo_alchemist_run_state')
    saved['value'] = json.dumps(safe)


def run(browser, root, storage, kind, decision, draft, revision, expected, runtime, overlay):
    setup(storage,kind,draft)
    context = browser.new_context(viewport={'width':1366,'height':900}, storage_state=storage,
                                  service_workers='block')
    evidence.intercept(context,root)
    if runtime:
        def pinned_runtime(route):
            url = urlsplit(route.request.url)
            name = unquote(url.path).lstrip('/') or 'index.html'
            if url.netloc != urlsplit(URL).netloc:
                route.fallback()
                return
            if name not in runtime:
                if name == 'index.html' or name.startswith('src/'):
                    route.fulfill(status=404,body='not in pinned runtime')
                else:
                    route.fallback()
                return
            mime = 'text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0]
            route.fulfill(status=200,body=runtime[name],content_type=mime or 'application/octet-stream')
        context.route('**/*',pinned_runtime)
    page = context.new_page()
    page.set_default_timeout(8500)
    page.set_default_navigation_timeout(25000)
    result = {'git':revision,'runtimeSource':'Git src/index snapshot' if runtime else 'live working tree',
              'overlay':overlay,'kind':kind,'decision':decision,'inputs':[],'dialogs':[],'errors':[]}
    name = f'{kind}-{decision}'
    page.on('pageerror',lambda error:result['errors'].append(str(error)))

    def dialog_handler(dialog):
        result['dialogs'].append({'message':dialog.message,'decision':decision})
        dialog.accept() if decision=='accept' else dialog.dismiss()

    page.on('dialog',dialog_handler)

    def click(selector):
        page.locator(selector).click()
        result['inputs'].append(selector)

    try:
        page.goto(URL,wait_until='domcontentloaded')
        page.wait_for_function("!!window.game && typeof game.sys_getRunStateSummary === 'function'")
        validity = page.evaluate("game.sys_getRunStateSummary({discardInvalid:false})")
        result['validatedFixture'] = {k:validity.get(k) for k in ('valid','reason','round','phase','resumePoint')}
        assert validity['valid'],result['validatedFixture']
        click('#meta-continue-btn')
        initial_selector = '[data-workshop-action=emplace]' if kind=='workshop' else '#skip-chaos-btn'
        page.locator(initial_selector).wait_for()
        page.evaluate(WATCH)
        before = page.evaluate(READ)
        result['before'] = before
        before_phase = 'gathering' if kind=='workshop' else 'selection'
        assert before['phase']==before_phase and before['wallet']==24
        assert len(before['draft']['consumed'])==3 and before['savePoint']
        if kind=='workshop':
            assert before['workshop']=='settled' and before['workshopCharged']==[]
            assert page.locator(initial_selector).inner_text()=='装填并出战'
        else:
            assert before['mode']=='chaos_essence' and before['charged']==[7,8,9]
        evidence.save_screen(context,page,name+'-before')
        click(initial_selector)
        if kind=='chaos' and page.locator('#chaos-slot-machine-overlay').is_visible():
            page.locator('#chaos-slot-machine-continue').wait_for()
            result['chaosResult'] = page.locator('#chaos-slot-machine-result').inner_text()
            evidence.save_screen(context,page,name+'-upgrade')
            click('#chaos-slot-machine-continue')
        assert len(result['dialogs'])==1 and '已投入符文不会返还' in result['dialogs'][0]['message']
        after = page.evaluate(READ)
        result['after'] = after
        if decision=='cancel':
            shared = ('phase','mode','wallet','draft','history','liveAmmo','charged','workshop','workshopAmmo')
            same = all(after[k]==before[k] for k in shared) and not after['chaosActive'] and not after['chaosOverlay']
            source_visible = after['workshopButton'] if kind=='workshop' else after['chaosButton']
            result['checks'] = {'sourcePreserved':same and source_visible,
                                'noStorageMutation':after['saved']==before['saved']}
        else:
            refund = after['wallet']-before['wallet']
            result['checks'] = {'continuedToCombat':after['phase']=='combat',
                'refundedOnce':refund==8 and len(after['history'])==1 and after['history'][0]['refund']==8,
                'refundAndNoRunesStored':after['saved']['wallet']==after['wallet'] and not after['saved']['inventory']
                    and not (after['saved']['draft'] or {}).get('consumed'),
                'liveDraftCleared':not (after['draft'] or {}).get('consumed'),
                'expectedAmmo':after['liveAmmo']==([7,8,9] if kind=='workshop' else [12,13,14])}
        evidence.save_screen(context,page,name+'-after')
        assert not result['errors']
        result['completed'] = True
        print(name,result['checks'],flush=True)
        if expected:
            assert all(result['checks'].values()),result['checks']
    finally:
        (evidence.OUT/f'{name}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    parser.add_argument('--cases',nargs='+',choices=('workshop','chaos'),default=('workshop','chaos'))
    parser.add_argument('--expect-fixed',action='store_true')
    parser.add_argument('--ref',help='Read all runtime source from this archived git revision in memory')
    parser.add_argument('--overlay',type=Path,help='Overlay contains only the replacement src/ and index.html from the transition fix')
    args = parser.parse_args()
    root = args.root.resolve()
    evidence.OUT = args.out.resolve()
    evidence.OUT.mkdir(parents=True,exist_ok=True)
    sys.path.insert(0,str(root/'tests'))
    from emplacement_play import checkpoint
    actual = json.loads((Path(__file__).resolve().parent/'potion-touch.json').read_text(encoding='utf-8'))
    revision = subprocess.check_output(['git','rev-parse',args.ref or 'HEAD'],cwd=root,text=True).strip()
    runtime = {}
    if args.ref:
        packed = subprocess.check_output(['git','archive',revision,'--','index.html','src'],cwd=root)
        with tarfile.open(fileobj=io.BytesIO(packed)) as archive:
            runtime = {entry.name: archive.extractfile(entry).read() for entry in archive if entry.isfile()}
    overlay = {}
    if args.overlay:
        assert args.ref and args.overlay.is_dir()
        base = args.overlay.resolve()
        for file in base.rglob('*'):
            if not file.is_file():
                continue
            key = file.relative_to(base).as_posix()
            if key != 'index.html' and not key.startswith('src/'):
                continue
            replacement = file.read_bytes()
            overlay[key] = hashlib.sha256(replacement).hexdigest()
            runtime[key] = replacement
        assert overlay
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',headless=True,args=['--autoplay-policy=no-user-gesture-required'])
        for kind in args.cases:
            for decision in ('cancel','accept'):
                run(browser,root,checkpoint(URL,False),kind,decision,actual['stable']['draft'],revision,
                    args.expect_fixed,runtime,overlay)
        browser.close()


if __name__=='__main__':
    main()
