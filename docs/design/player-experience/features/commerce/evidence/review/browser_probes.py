"""Independent browser probes. The worktree passed as --root is read-only."""
import argparse
import importlib.util
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--root", type=Path, required=True)
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--only", nargs="+", choices=["purchase","terminal","legacy","starter","full_sp","consumed","paid_rune"])
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
source = Path(__file__).resolve().parents[1] / "browser" / "commerce_browser.py"
spec = importlib.util.spec_from_file_location("commerce_browser_support", source)
support = importlib.util.module_from_spec(spec)
spec.loader.exec_module(support)
checks = []

def check(label, actual, expected):
    checks.append(dict(check=label, actual=actual, expected=expected, passed=actual == expected))
    print(("PASS " if actual == expected else "FAIL ") + label)

def page_for(browser, account, run=None):
    context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
                                  service_workers="block", storage_state=support.storage_state(account, run))
    support.StaticRoute(context, args.root, None)
    page = context.new_page()
    support.load_game(page)
    return context, page

def state(page):
    return page.evaluate("""() => { const key='echo_alchemist_save'; const read=a=>[a.resources.rune_lightning||0,a.upgrades.sp_regen||0]; return [read(game.saveData),read(JSON.parse(localStorage.getItem(key)))]; }""")

def inject_failure(page, enabled):
    page.evaluate("""enabled => { if (enabled) { window.reviewWrite = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) { if(key === 'echo_alchemist_save') throw new DOMException('injected persistence failure','QuotaExceededError'); return window.reviewWrite.call(this,key,value); }; } else { Storage.prototype.setItem = window.reviewWrite; } }""", enabled)

def purchase(browser):
    c, p = page_for(browser, support.base_account(resources={"rune_lightning":11}))
    try:
        support.click_meta_shop(p)
        support.click_shop_category(p, "资源")
        card = support.find_shop_card(p, "雷光充能")
        check("price before failure", "2 闪电符文" in card.inner_text(), True)
        inject_failure(p, True)
        support.click_shop_card_action(p, "雷光充能")
        check("failed purchase preserves live and durable currency and level", state(p), [[11,0],[11,0]])
        inject_failure(p, False)
        p.reload(wait_until="domcontentloaded")
        support.wait_loaded(p)
        support.click_meta_shop(p)
        support.click_shop_category(p, "资源")
        for level,cost,balance in [(1,2,9),(2,3,6),(3,6,0)]:
            check(f"level {level} quoted price",f"{cost} 闪电符文" in card.inner_text(),True)
            support.click_shop_card_action(p,"雷光充能")
            check(f"level {level} live and durable",state(p),[[balance,level],[balance,level]])
        check("max level forbids another debit", p.evaluate("()=>game.meta_buyUpgrade('sp_regen')"), False)
        check("max state visible", "已满级" in card.inner_text(), True)
    finally:
        c.close()

def terminal(browser):
    c, p = page_for(browser, support.base_account(resources={"rune_fragments":4,"rune_pyro":2}))
    try:
        support.click_start_game(p)
        run = support.stored(p,support.RUN_KEY)
        rid = run["runId"]
        check("new game checkpoint has identifier", bool(rid), True)
        p.evaluate("""() => {
          game.sys_invalidateRunLifecycle('review-end');game.phase_switchPhase('combat');game.gameOver=true;
          const shared={id:'rune_pyro_1',level:3,uid:'alpha'};
          game.runeInventory=[shared,{id:'rune_pyro_1',level:1,uid:'beta'}];
          game.runeGrid=Array(9).fill(null);
          game.runeGrid[2]={...shared};
          game.runeGrid[3]={id:'rune_cryo_1',level:2,uid:'ice'};
          game.pendingFusions=[{runeUid:'fused',element:'lightning',count:3}];
          game.runFragments=17;
          window.reviewReport=[];
          window.reviewEndWrites=[];
          const storageWrite=Storage.prototype.setItem;
          Storage.prototype.setItem=function(key,value) {
              const result=storageWrite.call(this,key,value);
              if(key==='echo_alchemist_save') reviewEndWrites.push(JSON.parse(value));
              return result;
          };
          const show=game.gameover_show.bind(game);
          game.gameover_show=s=>{reviewReport.push(structuredClone(s));return show(s);};
        }""")
        inject_failure(p, True)
        p.evaluate("()=>game._gameover_triggerPhase(1)")
        read=p.evaluate("""() => ({
          balance:[game.saveData.resources.rune_fragments, game.saveData.resources.rune_pyro],
          initial:JSON.parse(localStorage.getItem('echo_alchemist_save')).resources,
          runExists:!!localStorage.getItem('echo_alchemist_run_state'),
          runFragments:game.runFragments,accountWrites:reviewEndWrites.length
        })""")
        check("terminal failed persistence keeps wallet, run, leftovers", [read["balance"],read["runExists"],read["runFragments"],read["accountWrites"]],[[4,2],True,17,0])
        p.wait_for_function("()=>reviewReport.some(r=>r && r.elementRuneSettlement===null) || game.phase !== 'combat'",timeout=5000)
        failure_ui=p.locator("#gameover-content").inner_text()
        (args.out/"terminal-failure-status.json").write_text(json.dumps(p.evaluate("()=>({phase:game.phase,reportRan:reviewReport.some(r=>r && r.elementRuneSettlement===null),visible: getComputedStyle(document.querySelector('#phase-gameover')).display})")),encoding="utf-8")
        (args.out/"terminal-failure-ui.txt").write_text(failure_ui,encoding="utf-8")
        check("failed terminal does not display an already-settled fragment label", "已结算 · 局外符文碎片" in failure_ui, False)
        inject_failure(p, False)
        p.evaluate("()=>game._gameover_triggerPhase(1)")
        p.wait_for_function("()=>reviewReport.some(s=>s?.elementRuneSettlement)", timeout=5000)
        data=p.evaluate("""() => ({receipt:reviewReport.find(s=>s?.elementRuneSettlement).elementRuneSettlement,
            remaining:game.runFragments,writes:reviewEndWrites.map(a=>a.resources),
            account:JSON.parse(localStorage.getItem('echo_alchemist_save')).resources,
            runExists:!!localStorage.getItem('echo_alchemist_run_state')})""")
        expected={"runId":rid,"round":1,"outcome":"defeat","total":3,"credited":[{"resourceId":"rune_pyro","count":2},{"resourceId":"rune_cryo","count":1}],"fragmentsCredited":5,"fragmentBalanceAfter":9}
        check("recovered receipt matches quantities, identity and fragments",data["receipt"],expected)
        check("one wallet write contains all credits",data["writes"],[{"rune_fragments":9,"rune_pyro":4,"rune_cryo":1}])
        check("terminal clears only after commit",[data["remaining"],data["runExists"]],[0,False])
        check("direct report replay preserves stored wallet",p.evaluate("""() => {const s=reviewReport.find(s=>s?.elementRuneSettlement); const a=localStorage.getItem('echo_alchemist_save'); game.gameover_show(s); game.gameover_show(s); return a===localStorage.getItem('echo_alchemist_save');}"""),True)
        repeated=p.evaluate("""()=>{const before=localStorage.getItem('echo_alchemist_save');const got=game.sys_settleRunElementRunes({round:9,outcome:'victory',fragmentCredit:999});return [got?.receipt, before===localStorage.getItem('echo_alchemist_save')];}""")
        check("same run returns original receipt",repeated,[expected,True])
        p.evaluate("run=>localStorage.setItem('echo_alchemist_run_state',JSON.stringify(run))",run)
        p.reload(wait_until="domcontentloaded")
        support.wait_loaded(p)
        replay=p.evaluate("""rid=>{const saved=JSON.parse(localStorage.getItem('echo_alchemist_save'));return [saved.elementRuneSettlements[rid],game.sys_loadRunState()];}""",rid)
        check("old checkpoint cannot reopen settled run after cold refresh",replay,[expected,False])
    finally:
        c.close()

def legacy(browser):
    first, p=page_for(browser,support.base_account())
    support.click_start_game(p)
    run=support.stored(p,support.RUN_KEY)
    first.close()
    run.pop("runId",None)
    items=[{"id":"rune_lightning_1","level":1},{"id":"rune_lightning_1","level":2}]
    run["runeInventory"]=items
    c,p=page_for(browser,support.base_account(resources={"rune_lightning":2},runeInventory=items),run)
    try:
        check("old active inventory cannot fund shop on cold boot",p.evaluate("()=>game.meta_getResourceCount('rune_lightning')"),2)
        support.click_meta_shop(p)
        support.click_shop_category(p,"资源")
        support.click_shop_card_action(p,"雷光充能")
        check("legacy payment debits account alone",state(p),[[0,1],[0,1]])
        p.reload(wait_until="domcontentloaded")
        support.wait_loaded(p)
        support.click_continue(p,run["round"])
        check("continuing legacy preserves two same-name runes",p.evaluate("()=>game.runeInventory.map(x=>x.level)"),[1,2])
        check("old checkpoint never reintroduces spent wallet",p.evaluate("()=>game.meta_getResourceCount('rune_lightning')"),0)
        receipt=p.evaluate("""()=>game.sys_settleRunElementRunes({round:game.round,outcome:'defeat',fragmentCredit:0}).receipt""")
        check("distinct legacy runes bank once at terminal", [receipt["total"], p.evaluate("()=>game.meta_getResourceCount('rune_lightning')")],[2,2])
    finally:
        c.close()
    c,p=page_for(browser,support.base_account(runeInventory=items))
    try:
        check("standalone old account converts on cold boot",p.evaluate("()=>game.meta_getResourceCount('rune_lightning')"),2)
        p.reload(wait_until="domcontentloaded");support.wait_loaded(p)
        check("repeat cold boot cannot migrate twice",p.evaluate("()=>game.meta_getResourceCount('rune_lightning')"),2)
    finally:
        c.close()

def starter(browser):
    c,p=page_for(browser,support.base_account())
    try:
        support.click_start_game(p)
        rid=support.stored(p,support.RUN_KEY)["runId"]
        support.configure_active_run_shop(p,3,0)
        p.evaluate("""rid=>{game._runId=rid;const key='echo_alchemist_run_state';const save=JSON.parse(localStorage.getItem(key));save.runId=rid;localStorage.setItem(key,JSON.stringify(save));game._combatCheckpointReady=false;}""",rid)
        support.open_run_shop_synthetically(p,"review-starter")
        claim=p.locator("#run-shop-overlay .run-shop-item").filter(has_text="商人应急包").first
        p.evaluate("""()=>{window.oldWrite=Storage.prototype.setItem;window.starterFailures=0;Storage.prototype.setItem=function(k,v){if(k==='echo_alchemist_workshop_purchase_journal'){window.starterFailures++;throw new DOMException('injected starter write failure','QuotaExceededError');}return oldWrite.call(this,k,v);};}""")
        claim.click()
        check("failed starter write gives no fragment, shield, damage or claim",p.evaluate("()=>[starterFailures>0,game.runFragments,game.playerShield,game.flatDamageBonus,game.runShopStarterBoostClaimed]"),[True,0,0,0,False])
        p.evaluate("()=>{Storage.prototype.setItem=window.oldWrite}")
        claim.click()
        def starter_state():
            return p.evaluate("""()=>{const d=JSON.parse(localStorage.getItem('echo_alchemist_run_state'));return [game.phase,game.runFragments,game.playerShield,game.flatDamageBonus,game.runShopStarterBoostClaimed,game.runShopStarterBoostDamageRounds,d?.runFragments,d?.runShopStarterBoostClaimed,d?.runShopStarterBoostDamageRounds,game.sys_getRunSavePoint(),game._combatCheckpointReady];}""")
        before=starter_state()
        p.locator("#run-shop-close-btn").click()
        after=starter_state()
        (args.out/"starter-click.json").write_text(json.dumps({"bought":before,"closed":after}),encoding="utf-8")
        check("actual R3 claim",before[1:6],[12,2,1,True,2])
        p.reload(wait_until="domcontentloaded")
        support.wait_loaded(p)
        support.click_continue(p,3)
        p.reload(wait_until="domcontentloaded");support.wait_loaded(p);support.click_continue(p,3)
        check("two reloads preserve starter fragment and shield exactly once",p.evaluate("()=>[game.runFragments,game.playerShield,game.runShopStarterBoostClaimed]"),[12,2,True])
        actual=p.evaluate("""async()=>{const {applyFiringModifiers}=await import('./src/combat/emplacement_recipe.js');const read=()=>{const bullet={damage:10};applyFiringModifiers(game,bullet,[],false);return [game.round,game.flatDamageBonus,game.runShopStarterBoostDamageRounds,bullet.damage];};const values=[read()];game.phase_finalizeRound();values.push(read()); game.phase_finalizeRound();values.push(read());return values;}""")
        check("R3 refresh then two production round ends expire +1",actual,[[3,1,2,11],[4,1,1,11],[5,0,0,10]])
    finally:
        c.close()

def full_sp(browser):
    c,p=page_for(browser,support.base_account(upgrades={"sp_regen":3}))
    try:
        support.configure_active_run_shop(p,6,0)
        data=p.evaluate("""async()=>{const {Enemy,Vec2}=await import('./src/entities.js'); const target=new Enemy(170,175,36,36,100,100,'normal',[]);game.enemies=[target];game.skillPoints=cfg.gameplay.maxSkillPoints;game.skillChargeActualValue=1;game.skillChargeTempValue=0;game.shotIdCounter=0;game.phase='combat';game.isEnemyTurn=false;game.enemyWaveActive=false;game._combatCheckpointReady=true;game.burstQueue=[];game.projectiles=[];game.ammoQueue=[{damage:4,bounce:0,pierce:0,pyro:0,cryo:0,lightning:0,scatter:0,multicast:0,wind:0,type:'damage'}];const saved=game.sys_getRunStateSummary({discardInvalid:false}).valid;const before=target.hp;const old=Math.random; Math.random=()=>0.99;try{game.combat_fireNextShot(new Vec2(0,-12));const shot=game.burstQueue.shift();game.spawn_spawnBullet(170,350,shot.vel,shot.recipe,shot.shotId,shot.isLast);const projectile=game.projectiles[0];game.combat_damageEnemy(target,projectile);const state=JSON.parse(localStorage.getItem('echo_alchemist_run_state'));return {saved,damaged:target.hp<before,points:game.skillPoints,max:cfg.gameplay.maxSkillPoints,actual:game.skillChargeActualValue,temp:game.skillChargeTempValue,marker:state.shopChargeUsedRound};}finally{Math.random=old;}}""")
        check("full SP genuine HP hit consumes round without overfilling", [data["saved"],data["damaged"],data["points"],data["actual"],data["temp"],data["marker"]],[True,True,data["max"],1,0,6])
    finally:
        c.close()

def consumed(browser):
    c,p=page_for(browser,support.base_account())
    try:
        support.click_start_game(p)
        reads=p.evaluate("""async()=>{
          const {fuseRuneIntoBoard}=await import('./src/rune_system.js'); const {RUNE_DB}=await import('./src/rune_config.js');
          const fuse={id:'rune_pyro_1',level:2,uid:'fused-source'};
          game.runeInventory=[fuse,{id:'rune_scatter_1',level:1,uid:'bottle-source'},{id:'rune_cryo_1',level:1,uid:'survivor'}];
          game.runeGrid=Array(9).fill(null);
          game.potionAlchemyUnlocked=true;
          const used=fuseRuneIntoBoard(game,fuse,RUNE_DB);
          game._ui_consumePotionRune(0);
          const receipt=game.sys_settleRunElementRunes({round:1,outcome:'victory',fragmentCredit:0}).receipt;
          return {fused:used.ok,fusion:game.pendingFusions.map(f=>f.element),bottle:game._ui_getPotionAlchemyDraft().consumedRunes.map(r=>r.id),bag:game.runeInventory.map(r=>r.id),credits:receipt.credited};
        }""")
        check("real fusion and potion feeding remove their two entities before terminal credit",reads,
               {"fused":True,"fusion":["pyro"],"bottle":["rune_scatter_1"],"bag":["rune_cryo_1"],"credits":[{"resourceId":"rune_cryo","count":1}]})
    finally:
        c.close()

def paid_rune(browser):
    c,p=page_for(browser,support.base_account())
    try:
        support.click_start_game(p)
        rid=support.stored(p,support.RUN_KEY)["runId"]
        support.configure_active_run_shop(p,6,600)
        p.evaluate("""rid=>{game._runId=rid;const key='echo_alchemist_run_state';const s=JSON.parse(localStorage.getItem(key));s.runId=rid;localStorage.setItem(key,JSON.stringify(s));game._combatCheckpointReady=false;}""",rid)
        support.open_run_shop_synthetically(p,"independent-rune-recovery")
        it=p.evaluate("""()=>{const it=game.runShopInventory.find(it=>it.kind==='rune'); if(!it)throw Error('no rune offered');return it;}""")
        button=p.locator(f"#run-shop-overlay [data-item-id='{it['itemId']}']")
        def read_live():
            return p.evaluate("""id=>[game.runFragments,game.runeInventory.length,game.runShopInventory.some(i=>i.itemId===id&&!i._sold)]""",it["itemId"])
        check("paid rune is on actual shelf",read_live(),[600,0,True])
        p.evaluate("""()=>{window.writeFails=0;window.manualWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(key,val){if(key==='echo_alchemist_workshop_purchase_journal'){window.writeFails++;throw new DOMException('injected journal failure','QuotaExceededError');}return manualWrite.call(this,key,val);};}""")
        button.click()
        check("journal failure really reached durable boundary",p.evaluate("()=>window.writeFails>0"),True)
        check("journal failure leaves shelf currency and rune",read_live(),[600,0,True])
        p.evaluate("()=>{Storage.prototype.setItem=window.manualWrite}")
        if not button.count():
            return
        p.evaluate("""()=>{const key='echo_alchemist_run_state';window.backupRun=localStorage.getItem(key);const d=JSON.parse(backupRun);d.runFragments=0;localStorage.setItem(key,JSON.stringify(d));}""")
        button.click()
        check("uncheckpointed money cannot buy the rune or remove it from the shelf",read_live(),[600,0,True])
        p.evaluate("()=>localStorage.setItem('echo_alchemist_run_state',window.backupRun)")
        button.click()
        expected=600-it["price"]
        check("successful retry charges once and grants one rune",read_live(),[expected,1,False])
        for n in (1,2):
            p.reload(wait_until="domcontentloaded");support.wait_loaded(p)
            support.click_continue(p,6)
            check(f"paid rune and debit survive refresh {n}",p.evaluate("()=>[game.runFragments,game.runeInventory.map(r=>r.id)]"),[expected,[it["runeId"]]])
    finally:
        c.close()

with sync_playwright() as playwright:
    browser = support.launch_gpu_chrome(playwright.chromium, executable_path=str(support.DEFAULT_CHROME),
                                        headless=True, args=["--no-first-run"])
    try:
        for scenario in (purchase, terminal, legacy, starter, full_sp, consumed, paid_rune):
            if not args.only or scenario.__name__ in args.only:
                scenario(browser)
    finally:
        browser.close()
        (args.out/"checks.json").write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding="utf-8")
if not checks or not all(c["passed"] for c in checks): raise SystemExit(1)
