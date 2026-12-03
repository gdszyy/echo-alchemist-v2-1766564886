"""Run the integrated game and observe its storage and real mobile-width report controls."""
import argparse
import importlib.util
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

arg = argparse.ArgumentParser()
arg.add_argument("--root", type=Path, required=True)
arg.add_argument("--out", type=Path, required=True)
a = arg.parse_args()
a.out.mkdir(parents=True, exist_ok=True)
location = a.root / "docs/design/player-experience/features/commerce/evidence/browser/commerce_browser.py"
spec = importlib.util.spec_from_file_location("commerce_browser_support", location)
support = importlib.util.module_from_spec(spec)
spec.loader.exec_module(support)
observations = []

def require(label, actual, expected):
    observations.append(dict(label=label, actual=actual, expected=expected, passed=actual==expected))
    print(("PASS " if actual==expected else "FAIL ")+label, flush=True)

def game(browser, zero):
    context=browser.new_context(viewport={"width":390,"height":844}, device_scale_factor=1, is_mobile=True,
                                has_touch=True,service_workers="block",storage_state=support.storage_state(
                                    support.base_account(resources={"rune_fragments":4,"rune_pyro":2})))
    support.StaticRoute(context,a.root,None)
    page=context.new_page()
    support.load_game(page)
    support.click_start_game(page)
    rid=support.stored(page,support.RUN_KEY)["runId"]
    fixture=support.configure_active_run_shop(page,7,0 if zero else 17)
    require("round seven has a valid combat checkpoint "+str(zero),[fixture["saved"],fixture["valid"]["round"]],[True,7])
    page.evaluate("""({rid,zero})=>{
        const saveKey='echo_alchemist_run_state'; const cp=JSON.parse(localStorage.getItem(saveKey));
        cp.runId=rid;game._runId=rid;localStorage.setItem(saveKey,JSON.stringify(cp));
        game.sys_invalidateRunLifecycle('independent-terminal-review');
        game.phase_switchPhase('combat');game.round=7;game.gameOver=true;
        game.runeInventory=zero?[]:[{id:'rune_pyro_1',level:2,uid:'fire-a'},{id:'rune_pyro_1',level:1,uid:'fire-b'}];
        game.runeGrid=Array(9).fill(null);
        if(!zero) game.runeGrid[1]={id:'rune_cryo_1',level:3,uid:'ice'};
        game.runFragments=zero?0:17;
        window.auditWrites=[];window.blockWallet=!zero;window.denied=0;
        const write=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,val){
          if(key==='echo_alchemist_save' && window.blockWallet) {++window.denied;throw new DOMException('independent injected quota failure','QuotaExceededError');}
          const r=write.call(this,key,val);
          if(key==='echo_alchemist_save') auditWrites.push(JSON.parse(val).resources);
          return r;
        };
        game._gameover_triggerPhase(7);
    }""",{"rid":rid,"zero":zero})
    page.wait_for_function("()=>game.phase==='gameover' && document.querySelector('#gameover-content')?.innerText.includes('本局收获')")
    return context,page,rid

def capture(page, tag):
    report=page.locator("#gameover-content")
    text=report.inner_text()
    (a.out/(tag+".txt")).write_text(text,encoding="utf-8")
    section=report.locator("section").filter(has_text="本局收获").first
    section.locator("h2").first.scroll_into_view_if_needed()
    page.screenshot(path=str(a.out/(tag+".png")),animations="disabled")
    return text

def ledger(page,rid):
    return page.evaluate("""rid=>{const stored=JSON.parse(localStorage.getItem('echo_alchemist_save'));const snap=game._gameoverSettlementSnapshot;
      return {wallet:stored.resources,receipt:stored.elementRuneSettlements?.[rid]??null,live:game.saveData.resources,
      snapshot:snap?.elementRuneSettlement??null,count:(window.auditWrites||[]).length,denied:window.denied,
      checkpoint:!!localStorage.getItem('echo_alchemist_run_state'),fragments:game.runFragments};}""",rid)

def pending_then_retry(browser):
    ctx,p,rid=game(browser,False)
    try:
        pending=capture(p,"01-failed")
        first=ledger(p,rid)
        require("real failure leaves live, disk, run and snapshot pending",
                [first["wallet"],first["live"],first["receipt"],first["snapshot"],first["denied"]>0,first["count"],first["checkpoint"],first["fragments"]],
                [{"rune_fragments":4,"rune_pyro":2},{"rune_fragments":4,"rune_pyro":2},None,None,True,0,True,17])
        retry=p.get_by_role("button",name="重试结算",exact=True)
        require("visible failure has pending label, no settled amount and an actual retry",
                ["待结算" in pending,"奖励保存失败" in pending,"已结算" in pending,"结算后持有" in pending,
                 "实际到账" in pending,retry.is_visible()],[True,True,False,False,False,True])
        retry.tap(timeout=8000)
        second=ledger(p,rid)
        require("retry while quota still fails reaches storage and keeps original state",
                [second["denied"]>first["denied"],second["count"],second["receipt"],second["fragments"],retry.is_visible()],
                [True,0,None,17,True])
        p.evaluate("window.blockWallet=false")
        retry.tap(timeout=8000)
        p.wait_for_function("()=>game._gameoverSettlementSnapshot?.elementRuneSettlement?.round===7")
        committed=ledger(p,rid)
        success=capture(p,"02-success-after-retry")
        expected={"runId":rid,"round":7,"outcome":"defeat","credited":[{"resourceId":"rune_pyro","count":2},{"resourceId":"rune_cryo","count":1}],"total":3,"fragmentsCredited":5,"fragmentBalanceAfter":9}
        wallet={"rune_fragments":9,"rune_pyro":4,"rune_cryo":1}
        require("real retry taps credit exactly once from round seven, then clear the checkpoint",
                [committed["wallet"],committed["live"],committed["snapshot"],committed["receipt"],committed["count"],committed["checkpoint"],committed["fragments"]],
                [wallet,wallet,expected,expected,1,False,0])
        require("success displays only actual fragment, element and balance values",
                [x in success for x in ("已结算","结算后持有 9","实际到账","火焰符文 +2","冰霜符文 +1","待结算","重试结算")],
                [True,True,True,True,True,False,False])
        p.evaluate("()=>{game.gameover_retrySettlement();game.gameover_show();game.gameover_show()}")
        require("two report opens and a stale retry cannot create another credit",ledger(p,rid),committed)
        p.reload(wait_until="domcontentloaded");support.wait_loaded(p)
        after=ledger(p,rid)
        require("cold refresh retains original receipt and single wallet balance",[after["wallet"],after["receipt"],after["checkpoint"]],[wallet,expected,False])
        (a.out/"wallet-and-receipt.json").write_text(json.dumps({"failed":first,"failedRetry":second,"committed":committed,"refreshed":after},ensure_ascii=False,indent=2),encoding="utf-8")
    finally:ctx.close()

def zero_income(browser):
    ctx,p,rid=game(browser,True)
    try:
        visible=capture(p,"03-valid-zero")
        result=ledger(p,rid)
        expected={"runId":rid,"round":7,"outcome":"defeat","credited":[],"total":0,"fragmentsCredited":0,"fragmentBalanceAfter":4}
        require("legal zero has a durable zero receipt and no pending checkout",
                [result["receipt"],result["snapshot"],result["wallet"]["rune_fragments"],result["count"],result["checkpoint"]],
                [expected,expected,4,1,False])
        require("legal zero visibly differs from failure",
                [x in visible for x in ("已结算","本局到账 0 份","结算后持有 4","待结算","重试结算")],
                [True,True,True,False,False])
        (a.out/"zero-receipt.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    finally:ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(support.DEFAULT_CHROME),headless=True,args=["--disable-gpu","--no-first-run"])
    try: pending_then_retry(browser);zero_income(browser)
    finally:
        browser.close()
        (a.out/"checks.json").write_text(json.dumps(observations,ensure_ascii=False,indent=2),encoding="utf-8")
if not observations or any(not o["passed"] for o in observations):raise SystemExit(1)
