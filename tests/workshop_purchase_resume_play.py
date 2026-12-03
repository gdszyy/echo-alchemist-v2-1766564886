"""Real browser gate for a paid workshop pack across an unsafe refresh.

The test uses the actual Game/sys_saveRunState/localStorage/reload/continue
path. It deliberately leaves a projectile and enemy turn live at purchase time,
then verifies that only the last safe checkpoint plus the purchase delta comes
back.
"""
from __future__ import annotations

import json
import os
import sys

from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


URL = os.environ.get("ECHO_URL", "http://127.0.0.1:3002/")
CHROME = os.environ.get(
    "ECHO_CHROME",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
)
def run() -> int:
    checks = 0

    def check(condition, message):
        nonlocal checks
        if not condition:
            raise AssertionError(message)
        checks += 1
        print(f"  PASS {message}")

    with sync_playwright() as playwright:
        browser = launch_gpu_chrome(
            playwright.chromium,
            executable_path=CHROME,
            headless=True,
        )
        context = browser.new_context(viewport={"width": 390, "height": 844})
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(f"console:{message.text}")
                if message.type == "error" else None)
        page.goto(URL, wait_until="domcontentloaded", timeout=60000)
        page.wait_for_function("() => !!window.game && document.readyState === 'complete'", timeout=60000)

        setup = page.evaluate(
            """
            () => {
                game.sys_clearRunState();
                game.sys_resetGame();
                game.round = 6;
                game.score = 723;
                game.runFragments = 45;
                game.phase = 'gathering';
                game.phase_gathering_initPachinko(false);
                game.phase = 'combat';
                game.enemies = [];
                game.projectiles = [];
                game.isEnemyTurn = false;
                game.enemyWaveActive = false;
                game._runeClaimPending = false;
                game._runShopSession = null;
                game._relicOverlaySession = null;
                game.ammoQueue = [
                    { damage: 4, scatter: 1, multicast: 1, _marbleType: 'scatter' },
                    { damage: 3, bounce: 2, _marbleType: 'bounce' },
                    { damage: 2, _marbleType: 'white' },
                ];
                game._roundStartCheckpointReady = false;
                game._combatCheckpointReady = true;
                const saved = game.sys_saveRunState();
                window.__checkpointMap = {
                    round: game.round,
                    score: game.score,
                    phase: game.phase,
                    pegs: game.pegs.map(peg => ({
                        x: Number(peg.pos.x.toFixed(3)),
                        y: Number(peg.pos.y.toFixed(3)),
                        type: peg.type,
                    })),
                };
                return {
                    saved,
                    save: localStorage.getItem('echo_alchemist_run_state'),
                    map: window.__checkpointMap,
                    pegCount: game.pegs.length,
                };
            }
            """
        )
        check(setup["saved"] is True, "real safe combat checkpoint is written")
        check(bool(setup["save"]), "checkpoint is present in echo_alchemist_run_state")
        check(setup["pegCount"] > 0, "checkpoint contains a real pinned map")
        saved_before_purchase = setup["save"]
        expected_map = setup["map"]

        page.evaluate(
            """
            () => {
                game._runShopInventoryGeneratedForRound = game.round;
                game.runShopInventory = [{
                    itemId: 'browser-pack',
                    kind: 'marble_pack',
                    packId: 'mixed',
                    name: '待加工弹珠包',
                    icon: '🔮',
                    desc: '购买后立即固定 3 枚弹珠并封存。',
                    price: 18,
                    rarity: 'common',
                }];
                game.ui_showRunShop(null, { reason: 'manual' });
                game.runShopInventory = [{
                    itemId: 'browser-pack',
                    kind: 'marble_pack',
                    packId: 'mixed',
                    name: '待加工弹珠包',
                    icon: '🔮',
                    desc: '购买后立即固定 3 枚弹珠并封存。',
                    price: 18,
                    rarity: 'common',
                }];
                game.ui_renderRunShop();
                // Keep the browser in an unsafe live boundary while the
                // purchase overlay commits its journal.
                game.projectiles = [{ active: true, update() {}, draw() {} }];
                game.isEnemyTurn = true;
                game.enemyWaveActive = true;
            }
            """
        )
        page.wait_for_selector('.run-shop-item[data-item-id="browser-pack"]')
        page.evaluate(
            """
            () => {
                const button = document.querySelector('.run-shop-item[data-item-id="browser-pack"]');
                if (!button) throw new Error('paid pack button missing');
                button.click();
                button.click();
            }
            """
        )
        live = page.evaluate(
            """
            () => {
                const raw = localStorage.getItem('echo_alchemist_workshop_purchase_journal');
                return {
                    fragments: game.runFragments,
                    packs: game.pendingWorkshopPacks.map(pack => ({
                        id: pack.id,
                        purchasedItemId: pack.purchasedItemId,
                        marbleTypes: pack.marbleTypes,
                    })),
                    journal: raw ? JSON.parse(raw) : null,
                    saveUnchanged: localStorage.getItem('echo_alchemist_run_state') === %s,
                };
            }
            """
            % json.dumps(saved_before_purchase)
        )
        check(live["fragments"] == 27, "paid fee is deducted exactly once")
        check(len(live["packs"]) == 1, "one fixed package exists after double touch")
        check(live["packs"][0]["purchasedItemId"] == "browser-pack",
              "package retains the paid shelf item identity")
        check(len(live["packs"][0]["marbleTypes"]) == 3,
              "package retains exactly three ordered marbles")
        check(live["journal"] is not None
              and len(live["journal"]["operations"]) == 1
              and live["journal"]["operations"][0]["price"] == 18,
              "unsafe purchase writes exactly one relative journal operation")
        check(live["saveUnchanged"] is True,
              "unsafe live state does not overwrite the last safe checkpoint")
        expected_types = live["packs"][0]["marbleTypes"]

        page.reload(wait_until="domcontentloaded", timeout=60000)
        page.wait_for_function("() => !!window.game && document.readyState === 'complete'", timeout=60000)
        page.evaluate("() => game.meta_updateContinueButton()")
        page.locator("#meta-continue-btn").click()
        page.wait_for_function("() => game.phase === 'combat' && game.round === 6", timeout=60000)

        recovered = page.evaluate(
            """
            () => ({
                fragments: game.runFragments,
                packs: game.pendingWorkshopPacks.map(pack => ({
                    id: pack.id,
                    purchasedItemId: pack.purchasedItemId,
                    marbleTypes: pack.marbleTypes,
                })),
                journal: localStorage.getItem('echo_alchemist_workshop_purchase_journal'),
                runRaw: localStorage.getItem('echo_alchemist_run_state'),
                map: {
                    round: game.round,
                    score: game.score,
                    phase: game.phase,
                    pegs: game.pegs.map(peg => ({
                        x: Number(peg.pos.x.toFixed(3)),
                        y: Number(peg.pos.y.toFixed(3)),
                        type: peg.type,
                    })),
                },
                projectiles: game.projectiles.length,
            })
            """
        )
        check(recovered["fragments"] == 27,
              f"refresh restores the real post-purchase fragment balance (got {recovered['fragments']})")
        check(len(recovered["packs"]) == 1
              and recovered["packs"][0]["purchasedItemId"] == "browser-pack"
              and recovered["packs"][0]["marbleTypes"] == expected_types,
              "refresh restores one package with the same order and identity")
        check(recovered["journal"] is None,
              "merged purchase journal is consumed on first recovery")
        check(recovered["map"] == expected_map,
              "refresh restores the same round, score and pinned map")
        check(recovered["projectiles"] == 0,
              "refresh does not replay a half-live projectile state")

        page.reload(wait_until="domcontentloaded", timeout=60000)
        page.wait_for_function("() => !!window.game && document.readyState === 'complete'", timeout=60000)
        page.evaluate("() => game.meta_updateContinueButton()")
        page.locator("#meta-continue-btn").click()
        page.wait_for_function("() => game.phase === 'combat' && game.round === 6", timeout=60000)
        second = page.evaluate(
            """
            () => ({
                fragments: game.runFragments,
                packs: game.pendingWorkshopPacks.map(pack => ({
                    id: pack.id,
                    purchasedItemId: pack.purchasedItemId,
                    marbleTypes: pack.marbleTypes,
                })),
                journal: localStorage.getItem('echo_alchemist_workshop_purchase_journal'),
            })
            """
        )
        check(second["fragments"] == 27
              and len(second["packs"]) == 1
              and second["packs"][0]["marbleTypes"] == expected_types
              and second["journal"] is None,
              "a second refresh cannot deduct or duplicate the purchase")

        retrieved = page.evaluate(
            """
            () => {
                game._chaosSlotMachineActive = false;
                game._inWallClearLotteryActive = false;
                game._roundStartCheckpointReady = true;
                const saved = game.sys_saveRunState();
                const opened = game.workshop_handleSafeBoundary();
                const rawSaved = localStorage.getItem('echo_alchemist_run_state');
                const persisted = rawSaved ? JSON.parse(rawSaved) : null;
                return {
                    saved,
                    opened,
                    phase: game.phase,
                    status: game.workshopState?.status || null,
                    packageId: game.workshopState?.packageId || null,
                    pending: game.pendingWorkshopPacks.length,
                    fragments: game.runFragments,
                    persistedPhase: persisted?.phase || null,
                    persistedPoint: persisted?.resumePoint || null,
                    persistedPackage: persisted?.workshopState?.packageId || null,
                    persistedAmmo: persisted?.ammoQueue?.length ?? null,
                };
            }
            """
        )
        check(retrieved["saved"] is True
              and retrieved["opened"] is True
              and retrieved["persistedPoint"] == "gathering_idle"
              and retrieved["persistedPackage"] == "purchase:browser-pack",
              "the paid package is saved and retrievable at the next safe boundary")
        check(retrieved["phase"] == "gathering"
              and retrieved["status"] in ("ready", "choice")
              and retrieved["packageId"] == "purchase:browser-pack"
              and retrieved["pending"] == 0,
              "safe-boundary retrieval opens the same package exactly once")
        check(retrieved["fragments"] == 27,
              "safe-boundary retrieval does not charge the pack again")

        page.reload(wait_until="domcontentloaded", timeout=60000)
        page.wait_for_function("() => !!window.game && document.readyState === 'complete'", timeout=60000)
        page.evaluate("() => game.meta_updateContinueButton()")
        page.locator("#meta-continue-btn").click()
        page.wait_for_function("() => game.phase === 'gathering' && !!game.workshopState?.active", timeout=12000)
        retrieved_restore = page.evaluate(
            """
            () => ({
                fragments: game.runFragments,
                packageId: game.workshopState?.packageId || null,
                status: game.workshopState?.status || null,
                marbleTypes: game.workshopState?.marbleTypes || [],
                pending: game.pendingWorkshopPacks.length,
                journal: localStorage.getItem('echo_alchemist_workshop_purchase_journal'),
            })
            """
        )
        check(retrieved_restore["fragments"] == 27
              and retrieved_restore["packageId"] == "purchase:browser-pack"
              and retrieved_restore["status"] in ("ready", "choice")
              and retrieved_restore["marbleTypes"] == expected_types
              and retrieved_restore["pending"] == 0
              and retrieved_restore["journal"] is None,
              "refresh during the retrieved workshop keeps the same package and fee")

        safe_setup = page.evaluate(
            """
            () => {
                game.sys_clearRunState();
                game.sys_resetGame();
                game.round = 7;
                game.score = 811;
                game.runFragments = 40;
                game.phase = 'gathering';
                game.phase_gathering_initPachinko(false);
                game.phase = 'combat';
                game.enemies = [];
                game.projectiles = [];
                game.isEnemyTurn = false;
                game.enemyWaveActive = false;
                game._runeClaimPending = false;
                game.ammoQueue = [{ damage: 5, _marbleType: 'white' }];
                game._combatCheckpointReady = true;
                const saved = game.sys_saveRunState();
                game._runShopInventoryGeneratedForRound = game.round;
                game.runShopInventory = [{
                    itemId: 'safe-browser-pack',
                    kind: 'marble_pack',
                    packId: 'mixed',
                    name: '待加工弹珠包',
                    icon: '🔮',
                    desc: '购买后立即固定 3 枚弹珠并封存。',
                    price: 18,
                    rarity: 'common',
                }];
                game.ui_showRunShop(null, { reason: 'manual' });
                game.runShopInventory = [{
                    itemId: 'safe-browser-pack',
                    kind: 'marble_pack',
                    packId: 'mixed',
                    name: '待加工弹珠包',
                    icon: '🔮',
                    desc: '购买后立即固定 3 枚弹珠并封存。',
                    price: 18,
                    rarity: 'common',
                }];
                game.ui_renderRunShop();
                return saved;
            }
            """
        )
        check(safe_setup is True, "safe-time browser purchase starts from a real checkpoint")
        page.wait_for_selector('.run-shop-item[data-item-id="safe-browser-pack"]')
        page.evaluate(
            """
            () => {
                const button = document.querySelector('.run-shop-item[data-item-id="safe-browser-pack"]');
                if (!button) throw new Error('safe paid pack button missing');
                button.click();
            }
            """
        )
        safe_saved = page.evaluate(
            """
            () => {
                const raw = localStorage.getItem('echo_alchemist_run_state');
                const saved = raw ? JSON.parse(raw) : null;
                return {
                    fragments: saved?.runFragments ?? null,
                    packs: (saved?.pendingWorkshopPacks || []).map(pack => ({
                        id: pack.id,
                        purchasedItemId: pack.purchasedItemId,
                        marbleTypes: pack.marbleTypes,
                    })),
                    journal: localStorage.getItem('echo_alchemist_workshop_purchase_journal'),
                };
            }
            """
        )
        check(safe_saved["fragments"] == 22
              and len(safe_saved["packs"]) == 1
              and safe_saved["packs"][0]["purchasedItemId"] == "safe-browser-pack"
              and len(safe_saved["packs"][0]["marbleTypes"]) == 3,
              "safe-time purchase writes fee and fixed package into the real checkpoint")
        check(safe_saved["journal"] is None,
              "safe-time save consumes the journal immediately")
        safe_types = safe_saved["packs"][0]["marbleTypes"]
        page.reload(wait_until="domcontentloaded", timeout=60000)
        page.wait_for_function("() => !!window.game && document.readyState === 'complete'", timeout=60000)
        page.evaluate("() => game.meta_updateContinueButton()")
        page.locator("#meta-continue-btn").click()
        page.wait_for_function("() => game.phase === 'combat' && game.round === 7", timeout=60000)
        safe_restored = page.evaluate(
            """
            () => ({
                fragments: game.runFragments,
                packs: game.pendingWorkshopPacks.map(pack => ({
                    purchasedItemId: pack.purchasedItemId,
                    marbleTypes: pack.marbleTypes,
                })),
            })
            """
        )
        check(safe_restored["fragments"] == 22
              and len(safe_restored["packs"]) == 1
              and safe_restored["packs"][0]["purchasedItemId"] == "safe-browser-pack"
              and safe_restored["packs"][0]["marbleTypes"] == safe_types,
              "safe-time purchase survives reload from the same checkpoint")

        check(not errors, f"no browser runtime errors: {errors[:3]}")
        browser.close()
        print(f"Result: {checks}/{checks} passed")
        return 0


if __name__ == "__main__":
    try:
        sys.exit(run())
    except Exception as error:
        print(f"FAIL: {error}", file=sys.stderr)
        sys.exit(1)
