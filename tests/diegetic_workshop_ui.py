"""Render and interaction gate for the diegetic workshop decision dock.

The test uses the shared preview on port 3002. It covers the starter pack,
a paid pack with the real defer action, and settled review at phone and wide
viewports. Screenshots and measured geometry are written under docs/design.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


URL = os.environ.get("ECHO_URL", "http://127.0.0.1:3002/")
CHROME = os.environ.get(
    "ECHO_CHROME",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
)
ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "docs" / "design" / "diegetic-combat-ui" / "workshop"
VIEWPORTS = (
    ("375x667", 375, 667),
    ("390x844", 390, 844),
    ("1280x800", 1280, 800),
)


def run() -> int:
    checks = 0
    measurements: dict[str, dict] = {}
    page_errors: list[str] = []

    def check(condition, message):
        nonlocal checks
        if not condition:
            raise AssertionError(message)
        checks += 1
        print(f"  PASS {message}")

    def open_game(page):
        page.goto(URL, wait_until="domcontentloaded", timeout=60_000)
        page.wait_for_function(
            "() => !!window.game && document.readyState === 'complete'",
            timeout=60_000,
        )

    def setup_starter(page):
        page.evaluate(
            """
            () => {
                game.sys_clearRunState();
                game.sys_resetGame();
                game.round = 4;
                game.score = 420;
                game.runFragments = 31;
                game.pendingWorkshopPacks = [];
                game.workshopState = null;
                game._chargedAmmoQueue = [];
                game._carryOverAmmo = [];
                game._lastFiredAmmoSnapshot = [];
                game.marbleQueue = [
                    { type: 'white' },
                    { type: 'white' },
                    { type: 'white' },
                ];
                game.workshop_ensureActiveForGathering('run_start');
                game.phase_startGatheringPhase();
                game.workshop_renderHud();
            }
            """
        )
        page.wait_for_selector("#workshop-hud:not([hidden])")

    def show_gathering_tutorial(page):
        page.evaluate(
            """
            () => {
                if (game._tutorialActive) game.tutorial_end();
                game._tutorialActive = true;
                game._tutorial_createDOM();
                game._tutorial_showStep(3);
            }
            """
        )
        page.wait_for_selector("#tutorial-card.is-gathering-compact", state="visible")

    def settle(page):
        page.evaluate(
            """
            () => {
                const recipes = [
                    {
                        damage: 4,
                        bounce: 2,
                        scatter: 1,
                        _marbleType: 'white',
                        _marbleIndex: 0,
                    },
                    {
                        damage: 4,
                        bounce: 1,
                        multicast: 2,
                        _marbleType: 'white',
                        _marbleIndex: 1,
                    },
                    {
                        damage: 4,
                        pierce: 1,
                        _marbleType: 'white',
                        _marbleIndex: 2,
                    },
                ];
                game.ammoQueue = recipes;
                game.workshop_markSettled();
            }
            """
        )
        page.wait_for_function(
            "() => document.querySelectorAll('#workshop-hud [data-workshop-action=\"emplace\"]').length === 1"
        )

    def measure(page):
        return page.evaluate(
            """
            () => {
                const hud = document.getElementById('workshop-hud');
                const stage = document.getElementById('game-canvas') || document.querySelector('canvas');
                const tutorial = document.getElementById('tutorial-card');
                const rect = element => {
                    if (!element) return null;
                    const r = element.getBoundingClientRect();
                    return {
                        x: r.x, y: r.y, w: r.width, h: r.height,
                        right: r.right, bottom: r.bottom,
                    };
                };
                const fontSize = selector => {
                    const element = hud.querySelector(selector);
                    return element ? parseFloat(getComputedStyle(element).fontSize) : null;
                };
                const actions = [...hud.querySelectorAll('[data-workshop-action]')].map(button => {
                    const r = button.getBoundingClientRect();
                    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                    return {
                        action: button.dataset.workshopAction,
                        text: button.textContent.trim(),
                        rect: rect(button),
                        fontSize: parseFloat(getComputedStyle(button).fontSize),
                        primary: button.classList.contains('workshop-action-primary'),
                        hitTag: hit?.tagName || '',
                        hitId: hit?.id || '',
                        hitClass: typeof hit?.className === 'string' ? hit.className : '',
                    };
                });
                const primary = hud.querySelector('.workshop-action-primary');
                const hudRect = rect(hud);
                const stageRect = rect(stage);
                const tutorialRect = rect(tutorial);
                const intersect = (a, b) => !!a && !!b
                    && a.x < b.right && a.right > b.x
                    && a.y < b.bottom && a.bottom > b.y;
                const details = hud.querySelector('.workshop-explainer');
                const text = hud.innerText;
                return {
                    viewport: [innerWidth, innerHeight],
                    status: hud.dataset.status,
                    hud: hudRect,
                    stage: stageRect,
                    tutorial: tutorialRect,
                    workshopScroll: {
                        clientHeight: hud.clientHeight,
                        scrollHeight: hud.scrollHeight,
                        clientWidth: hud.clientWidth,
                        scrollWidth: hud.scrollWidth,
                    },
                    text,
                    tutorialTitle: tutorial?.querySelector('#tutorial-title')?.textContent.trim() || '',
                    tutorialVisible: !!tutorial && getComputedStyle(tutorial).display !== 'none',
                    sourceOccurrences: {
                        starter: text.split('开局遗物附赠').length - 1,
                        paid: text.split('局内商店购入').length - 1,
                    },
                    packageLedger: hud.querySelector('.workshop-identity small')?.textContent.trim() || '',
                    roundSummary: hud.querySelector('.workshop-count')?.textContent.trim() || '',
                    materialCount: hud.querySelectorAll('.workshop-marble').length,
                    resultCount: hud.querySelectorAll('.workshop-result').length,
                    resultText: [...hud.querySelectorAll('.workshop-result')].map(node => node.innerText),
                    details: details ? {
                        open: details.open,
                        summary: details.querySelector('summary')?.textContent.trim() || '',
                        body: details.querySelector('p')?.textContent.trim() || '',
                    } : null,
                    context: hud.querySelector('.workshop-context')?.innerText || '',
                    hint: hud.querySelector('.workshop-hint')?.innerText || '',
                    actions,
                    fontSizes: {
                        source: fontSize('.workshop-identity strong'),
                        cost: fontSize('.workshop-identity small'),
                        material: fontSize('.workshop-marble strong'),
                        result: fontSize('.workshop-result > strong'),
                        detail: fontSize('.workshop-result-metric'),
                        explainer: fontSize('.workshop-explainer summary'),
                        context: fontSize('.workshop-context'),
                        hint: fontSize('.workshop-hint'),
                    },
                    actionHittable: actions.every(action => {
                        const button = hud.querySelector(`[data-workshop-action="${action.action}"]`);
                        const hit = document.elementFromPoint(
                            action.rect.x + action.rect.w / 2,
                            action.rect.y + action.rect.h / 2,
                        );
                        return !!button && !!hit && (hit === button || button.contains(hit));
                    }),
                    primaryWidth: primary ? rect(primary).w : 0,
                    tutorialOverlapsHud: intersect(tutorialRect, hudRect),
                    boardExposedAboveHud: stageRect && hudRect ? hudRect.y - stageRect.y : null,
                    boardExposedRatio: stageRect && hudRect && stageRect.h > 0
                        ? (hudRect.y - stageRect.y) / stageRect.h
                        : null,
                };
            }
            """
        )

    def assert_common(measurement, label):
        check(measurement["status"] in ("ready", "choice", "settled"), f"{label}: known workshop state")
        check(measurement["workshopScroll"]["scrollWidth"] <= measurement["workshopScroll"]["clientWidth"] + 1,
              f"{label}: no horizontal panel overflow")
        check(measurement["workshopScroll"]["scrollHeight"] <= measurement["workshopScroll"]["clientHeight"] + 1,
              f"{label}: content fits without clipped copy "
              f"({measurement['workshopScroll']['scrollHeight']}px / "
              f"{measurement['workshopScroll']['clientHeight']}px)")
        check(measurement["actionHittable"], f"{label}: every visible action is hittable")
        check(measurement["tutorialOverlapsHud"] is False, f"{label}: newcomer card does not overlap the dock")
        check((measurement["boardExposedRatio"] or 0) >= 0.36,
              f"{label}: dock leaves at least 36% of the board exposed")
        readable = [value for value in measurement["fontSizes"].values() if value is not None]
        check(all(value >= 11 for value in readable), f"{label}: workshop copy is at least 11 CSS px")
        check(all(action["rect"]["h"] >= 46 for action in measurement["actions"]),
              f"{label}: visible actions keep touch height")
        check(measurement["details"] and measurement["details"]["open"] is False,
              f"{label}: long recipe explanation starts collapsed")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = launch_gpu_chrome(
            playwright.chromium,
            executable_path=CHROME,
            headless=True,
        )

        for profile, width, height in VIEWPORTS:
            context = browser.new_context(viewport={"width": width, "height": height})
            page = context.new_page()
            current_errors: list[str] = []
            page.on("pageerror", lambda error, bucket=page_errors: bucket.append(str(error)))
            page.on(
                "console",
                lambda message, bucket=page_errors: bucket.append(f"console:{message.text}")
                if message.type == "error" else None,
            )
            open_game(page)

            setup_starter(page)
            show_gathering_tutorial(page)
            ready = measure(page)
            ready["screenshot"] = f"diegetic-workshop-{profile}-ready.png"
            assert_common(ready, f"{profile} starter")
            check(ready["sourceOccurrences"]["starter"] == 1,
                  f"{profile}: starter source is stated exactly once")
            check(ready["tutorialVisible"] and ready["tutorialTitle"] == "先选落点，再确认",
                  f"{profile}: the compact gathering hint remains present")
            check(ready["packageLedger"] == "本局所属 · 不扣碎片",
                  f"{profile}: starter cost and ownership stay visible")
            check(ready["materialCount"] == 3, f"{profile}: all three ordered materials are shown")
            check(ready["actions"][0]["action"] == "launch" and ready["actions"][0]["primary"],
                  f"{profile}: throwing is the primary action")
            check(ready["actions"][1]["action"] == "edit" and not ready["actions"][1]["primary"],
                  f"{profile}: board editing is secondary")
            check(ready["primaryWidth"] > ready["actions"][1]["rect"]["w"],
                  f"{profile}: primary action is visually dominant")
            check("落点" in ready["context"] and "消耗本包 3 枚" in ready["context"],
                  f"{profile}: landing and package consumption are stated before confirming")
            page.screenshot(path=str(OUTPUT_DIR / ready["screenshot"]), full_page=False)

            settle(page)
            settled = measure(page)
            settled["screenshot"] = f"diegetic-workshop-{profile}-settled.png"
            assert_common(settled, f"{profile} settled")
            check(settled["sourceOccurrences"]["starter"] == 1,
                  f"{profile}: settled view does not repeat the source")
            check(settled["resultCount"] == 3 and settled["materialCount"] == 0,
                  f"{profile}: settled view replaces raw cards with three ordered results")
            check(all("基础" in text and "成品" in text for text in settled["resultText"]),
                  f"{profile}: every result keeps its own recipe reading")
            check("按投放顺序" in settled["text"],
                  f"{profile}: settlement order remains discoverable")
            page.screenshot(path=str(OUTPUT_DIR / settled["screenshot"]), full_page=False)

            measurements[profile] = {
                "ready": ready,
                "settled": settled,
                "pageErrors": current_errors,
            }
            context.close()

        context = browser.new_context(viewport={"width": 390, "height": 844})
        page = context.new_page()
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on(
            "console",
            lambda message: page_errors.append(f"console:{message.text}")
            if message.type == "error" else None,
        )
        open_game(page)
        page.evaluate(
            """
            () => {
                game.sys_clearRunState();
                game.sys_resetGame();
                game.round = 5;
                game.score = 512;
                game.runFragments = 27;
                game.phase = 'gathering';
                game.phase_gathering_initPachinko(false);
                game.pendingWorkshopPacks = [];
                game.workshopState = null;
                game._chargedAmmoQueue = [
                    { damage: 5, pyro: 2, _marbleType: 'pyro' },
                ];
                game._carryOverAmmo = [];
                game._lastFiredAmmoSnapshot = [];
                game.workshop_startPack({
                    id: 'purchase:diegetic-paid',
                    source: 'run_shop_purchase',
                    round: 5,
                    marbleTypes: ['white', 'white', 'scatter'],
                }, {
                    boundary: true,
                    chargedRecipes: game._chargedAmmoQueue,
                });
            }
            """
        )
        page.wait_for_selector('#workshop-hud[data-status="choice"]')
        show_gathering_tutorial(page)
        paid_choice = measure(page)
        paid_choice["screenshot"] = "diegetic-workshop-390x844-paid-choice.png"
        assert_common(paid_choice, "390x844 paid choice")
        check(paid_choice["sourceOccurrences"]["paid"] == 1,
              "390x844: paid source is stated exactly once")
        check(paid_choice["packageLedger"] == "已付 18 碎片 · 本局归属",
              "390x844: the paid cost remains visible")
        check(paid_choice["actions"][0]["action"] == "grind" and paid_choice["actions"][0]["primary"],
              "390x844: grinding is the primary choice")
        check(any(action["action"] == "defer" for action in paid_choice["actions"]),
              "390x844: defer remains a visible secondary choice")
        page.screenshot(path=str(OUTPUT_DIR / paid_choice["screenshot"]), full_page=False)

        page.locator('[data-workshop-action="defer"]').click()
        page.wait_for_function(
            "() => game.pendingWorkshopPacks?.[0]?.id === 'purchase:diegetic-paid'"
            " && game.pendingWorkshopPacks[0].deferredCount === 1",
            timeout=10_000,
        )
        deferred = page.evaluate(
            """
            () => ({
                deferredCount: game.pendingWorkshopPacks[0].deferredCount,
                packageId: game.pendingWorkshopPacks[0].id,
                purchasedItemId: game.pendingWorkshopPacks[0].purchasedItemId || null,
            })
            """
        )
        check(deferred["deferredCount"] == 1 and deferred["packageId"] == "purchase:diegetic-paid",
              "390x844: the real defer action keeps the exact paid package")

        page.evaluate(
            """
            () => {
                game.phase = 'gathering';
                game._roundStartBannerActive = false;
                game._roundStartResolverActive = false;
                game._roundStartBannerFlowKey = null;
                game._chaosSlotMachineActive = false;
                game._inWallClearLotteryActive = false;
                const banner = document.getElementById('round-start-banner');
                banner?.classList.remove('round-banner-show', 'round-banner-glow');
                banner?.classList.add('round-banner-hide');
                const chaosOverlay = document.getElementById('chaos-slot-machine-overlay');
                if (chaosOverlay) chaosOverlay.style.display = 'none';
                game.workshop_handleSafeBoundary();
                game.workshop_renderHud();
            }
            """
        )
        page.wait_for_selector('#workshop-hud[data-status="choice"]')
        deferred_choice = measure(page)
        deferred_choice["screenshot"] = "diegetic-workshop-390x844-deferred-choice.png"
        assert_common(deferred_choice, "390x844 deferred")
        check("延期 1 次" in deferred_choice["roundSummary"],
              "390x844: defer count is discoverable on the reopened pack")
        check(deferred_choice["sourceOccurrences"]["paid"] == 1,
              "390x844: reopening the deferred pack still states its source once")
        page.screenshot(path=str(OUTPUT_DIR / deferred_choice["screenshot"]), full_page=False)

        page.locator(".workshop-explainer summary").click()
        page.wait_for_function(
            "() => document.querySelector('.workshop-explainer')?.open === true"
        )
        details_open = measure(page)
        check("配方基础值" in details_open["details"]["body"]
              and "预计出膛值" in details_open["details"]["body"],
              "390x844: expanded explanation distinguishes recipe and settled readings")
        page.screenshot(
            path=str(OUTPUT_DIR / "diegetic-workshop-390x844-details-open.png"),
            full_page=False,
        )
        measurements["390x844"]["paidChoice"] = paid_choice
        measurements["390x844"]["deferredChoice"] = deferred_choice
        measurements["390x844"]["detailsOpen"] = details_open
        context.close()
        browser.close()

    check(not page_errors, f"no browser runtime errors: {page_errors[:3]}")
    (OUTPUT_DIR / "measurements.json").write_text(
        json.dumps(measurements, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Result: {checks}/{checks} passed")
    print(f"Evidence: {OUTPUT_DIR}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(run())
    except Exception as error:
        print(f"FAIL: {error}", file=sys.stderr)
        raise
