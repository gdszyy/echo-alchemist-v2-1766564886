"""Browser evidence for commerce, save recovery and account rune resources.

The runner does not start a web server. Every request to
http://localhost:3002/** is fulfilled by Playwright's context.route from the
repository selected with --root. Requests to any other origin are aborted.

Typical run:
  python docs/design/player-experience/features/commerce/evidence/browser/commerce_browser.py \
    --root . \
    --out tmp/codex/REQ-20261203-feature-leads/commerce/browser

One isolated browser context and assertion list is used per case. A failing
assertion never stops the remaining independent cases.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import re
import subprocess
import sys
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[7] / "tests"))
from gpu_chrome import launch_gpu_chrome


URL = "http://localhost:3002/"
ORIGIN = "http://localhost:3002"
ACCOUNT_KEY = "echo_alchemist_save"
RUN_KEY = "echo_alchemist_run_state"
PURCHASE_JOURNAL_KEY = "echo_alchemist_workshop_purchase_journal"
DEFAULT_CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

MIME_OVERRIDES = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def parse_json_or_none(value):
    if not value:
        return None
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return None


def git_value(root: Path, *args: str):
    try:
        completed = subprocess.run(
            ["git", "-C", str(root), *args],
            check=False,
            capture_output=True,
            text=True,
            timeout=10,
        )
        return completed.stdout.strip() if completed.returncode == 0 else None
    except (OSError, subprocess.SubprocessError):
        return None


class StaticRoute:
    """Path-safe static file responder for one Playwright context."""

    def __init__(self, context, root: Path, asset_root: Path | None):
        self.root = root.resolve()
        self.asset_root = asset_root
        self.local_requests = 0
        self.not_found = []
        self.external_aborted = []
        context.route("**/*", self.fulfill)

    def _content_type(self, path: Path) -> str:
        if path.suffix.lower() in MIME_OVERRIDES:
            return MIME_OVERRIDES[path.suffix.lower()]
        guessed, _ = mimetypes.guess_type(str(path))
        if guessed and guessed.startswith("text/"):
            return f"{guessed}; charset=utf-8"
        return guessed or "application/octet-stream"

    def fulfill(self, route):
        request = route.request
        parsed = urlsplit(request.url)
        if f"{parsed.scheme}://{parsed.netloc}" != ORIGIN:
            self.external_aborted.append(request.url)
            route.abort("blockedbyclient")
            return

        self.local_requests += 1
        raw_path = unquote(parsed.path)
        relative = raw_path.lstrip("/") or "index.html"
        base = self.root
        if self.asset_root is not None and relative.startswith("assets/"):
            base = self.asset_root
            relative = relative.removeprefix("assets/")
        candidate = (base / relative).resolve()
        try:
            candidate.relative_to(base)
        except ValueError:
            self.not_found.append(parsed.path)
            route.fulfill(status=404, body=b"Not Found", content_type="text/plain")
            return

        if candidate.is_dir():
            candidate = candidate / "index.html"
        if not candidate.is_file():
            self.not_found.append(parsed.path)
            route.fulfill(status=404, body=b"Not Found", content_type="text/plain")
            return

        body = b"" if request.method == "HEAD" else candidate.read_bytes()
        route.fulfill(
            status=200,
            body=body,
            headers={
                "Content-Type": self._content_type(candidate),
                "Cache-Control": "no-store",
            },
        )

    def snapshot(self) -> dict:
        return {
            "localRequests": self.local_requests,
            "notFound": sorted(set(self.not_found)),
            "externalAborted": sorted(set(self.external_aborted)),
        }


def base_account(**overrides) -> dict:
    account = {
        "currency": 0,
        "runeFragments": 0,
        "resources": {"rune_fragments": 0},
        "upgrades": {},
        "temporaryUpgrades": {},
        "unlockedItems": [],
        "highScore": 0,
        "runeInventory": [],
        "discoveredRunewords": [],
        "debugStartRelicId": None,
        "debugStartRelicIds": [],
        "tutorialCompleted": True,
    }
    account.update(overrides)
    return account


def storage_state(account: dict, run_state: dict | None = None) -> dict:
    local_storage = [
        {"name": ACCOUNT_KEY, "value": json.dumps(account, ensure_ascii=False)}
    ]
    if run_state is not None:
        local_storage.append(
            {"name": RUN_KEY, "value": json.dumps(run_state, ensure_ascii=False)}
        )
    return {
        "cookies": [],
        "origins": [{"origin": ORIGIN, "localStorage": local_storage}],
    }


def make_case(case_id: str, purpose: str, synthetic: list[str], natural: list[str]) -> dict:
    return {
        "id": case_id,
        "purpose": purpose,
        "status": "ERROR",
        "syntheticSetup": synthetic,
        "naturalOperations": natural,
        "assertions": [],
        "evidence": {},
        "screenshots": [],
        "pageErrors": [],
        "runtimeError": None,
    }


def add_assertion(
    case: dict,
    name: str,
    condition: bool,
    expected,
    actual,
    category: str = "behavior",
) -> bool:
    item = {
        "name": name,
        "category": category,
        "status": "PASS" if condition else "FAIL",
        "expected": expected,
        "actual": actual,
    }
    case["assertions"].append(item)
    return bool(condition)


def screenshot(page, case: dict, shots: Path, name: str):
    path = shots / f"{case['id']}-{name}.png"
    try:
        page.screenshot(path=str(path), full_page=True, animations="disabled")
        case["screenshots"].append(str(path))
        return path
    except Exception as error:  # preserve evidence failure; the test continues
        add_assertion(
            case,
            f"screenshot {name}",
            False,
            "captured",
            f"{type(error).__name__}: {error}",
            "evidence",
        )
        return None


def page_errors(page, errors: list[str]):
    page.on("pageerror", lambda error: errors.append(str(error)))


def wait_loaded(page, timeout: int = 60000):
    page.wait_for_function(
        "() => !!window.game && document.readyState === 'complete'",
        timeout=timeout,
    )
    page.evaluate("async () => { window.cfg = (await import('./src/config.js')).CONFIG; }")


def load_game(page):
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    page.wait_for_function("() => window.game.phase === 'meta'", timeout=60000)


def stored(page, key: str):
    return page.evaluate("key => JSON.parse(localStorage.getItem(key) || 'null')", key)


def stored_raw(page, key: str):
    return page.evaluate("key => localStorage.getItem(key)", key)


def click_meta_shop(page):
    page.locator("#phase-meta button").filter(has_text=re.compile("工坊商店|炼金工坊")).click()
    page.wait_for_function("() => game.phase === 'shop'", timeout=10000)
    page.wait_for_selector("#shop-items-container .shop-upgrade-card")


def click_shop_category(page, label: str):
    page.locator("#shop-category-tabs button").filter(has_text=label).first.click()
    page.wait_for_selector("#shop-items-container .shop-upgrade-card")


def find_shop_card(page, name: str):
    return page.locator("#shop-items-container .shop-upgrade-card").filter(
        has_text=name
    ).first


def click_shop_card_action(page, name: str):
    card = find_shop_card(page, name)
    button = card.locator("button").first
    enabled = button.is_enabled()
    if enabled:
        button.click()
    return enabled


def click_start_game(page):
    page.locator("#phase-meta button").filter(has_text="开始炼成").first.click()
    page.wait_for_function(
        "() => !!localStorage.getItem('echo_alchemist_run_state')",
        timeout=30000,
    )


def click_continue(page, expected_round: int | None = None):
    button = page.locator("#meta-continue-btn")
    button.wait_for(state="visible", timeout=8000)
    if not button.is_enabled():
        raise RuntimeError("continue button is disabled")
    button.click()
    round_guard = (
        f" && game.round === {expected_round}" if expected_round is not None else ""
    )
    # A round_start restore intentionally remains in the meta phase while the
    # production round-start resolver opens the relic overlay. Waiting only for
    # "phase != meta" therefore reports a false timeout for a successful load.
    page.wait_for_function(
        "() => game._runStateRestoreActive === false && ("
        "game.phase !== 'meta'"
        " || !!game._runTemporaryGrant"
        " || !!game._relicOverlaySession?.active"
        " || game.round > 1)"
        + round_guard,
        timeout=30000,
    )


def cfg_and_pegs(page) -> dict:
    return page.evaluate(
        """
        () => {
            game.phase_gathering_initPachinko(false);
            return {
                config: {
                    startRows: cfg.gameplay.startRows,
                    initWindPegs: cfg.gameplay.initWindPegs || 0,
                    initSwordPegs: cfg.gameplay.initSwordPegs || 0,
                },
                pegs: {
                    wind: game.pegs.filter(peg => peg.type === 'wind').length,
                    sword: game.pegs.filter(peg => peg.type === 'flying_sword').length,
                    total: game.pegs.length,
                },
                grant: game._runTemporaryGrant || null,
                account: JSON.parse(localStorage.getItem('echo_alchemist_save') || 'null'),
                phase: game.phase,
                round: game.round,
            };
        }
        """
    )


def configure_active_run_shop(page, round_number: int, fragments: int) -> dict:
    return page.evaluate(
        """
        async ({ roundNumber, fragments }) => {
            const { Enemy } = await import('/src/entities.js');
            game.sys_clearRunState();
            game.sys_resetGame();
            game.round = roundNumber;
            game.score = roundNumber * 100;
            game.runFragments = fragments;
            game.phase = 'gathering';
            game.phase_gathering_initPachinko(false);
            game.phase_switchPhase('combat');
            game.enemies = [new Enemy(game.width / 2, 100, 36, 30, 12)];
            game.projectiles = [];
            game.isEnemyTurn = false;
            game.enemyWaveActive = false;
            game._runeClaimPending = false;
            // Reuse the real combat checkpoint ammo shape from
            // tests/workshop_purchase_resume_play.py. The charged copy is
            // separately restored for the bench-choice sample.
            game.ammoQueue = [
                { damage: 4, scatter: 1, multicast: 1, _marbleType: 'scatter' },
                { damage: 3, bounce: 2, _marbleType: 'bounce' },
                { damage: 2, _marbleType: 'white' },
            ];
            game._chargedAmmoQueue = game.ammoQueue.map(recipe => ({ ...recipe }));
            game.runShopLastArrivalRound = roundNumber;
            game.runShopActiveUntilRound = roundNumber + 1;
            game.runShopNextOfferRound = null;
            game.runShopScheduleStartRound = roundNumber;
            game.runShopScheduleGap = 1;
            game.runShopInventory = [];
            game._runShopInventoryGeneratedForRound = 0;
            game._roundStartCheckpointReady = false;
            game._combatCheckpointReady = true;
            const saved = game.sys_saveRunState();
            return {
                saved,
                checkpoint: localStorage.getItem('echo_alchemist_run_state'),
                valid: game.sys_getRunStateSummary({ discardInvalid: false }),
                round: game.round,
                fragments: game.runFragments,
                enemyCount: game.enemies.length,
                ammoCount: game.ammoQueue.length,
                resumePoint: JSON.parse(localStorage.getItem('echo_alchemist_run_state') || 'null')?.resumePoint,
            };
        }
        """,
        {"roundNumber": round_number, "fragments": fragments},
    )


def open_run_shop_synthetically(page, reason: str):
    page.evaluate(
        "reason => game.ui_showRunShop(null, { reason })",
        reason,
    )
    page.wait_for_selector("#run-shop-overlay .run-shop-item")


def case_meta_rerun(page, case: dict, shots: Path):
    load_game(page)
    initial = page.evaluate(
        """
        () => ({
            phase: game.phase,
            runeInventory: game.runeInventory.length,
            account: JSON.parse(localStorage.getItem('echo_alchemist_save')),
        })
        """
    )
    case["evidence"]["initial"] = initial

    click_meta_shop(page)
    click_shop_category(page, "阵地防御")
    add_assertion(
        case,
        "防线加固真实卡片可见",
        find_shop_card(page, "防线加固").is_visible(),
        True,
        find_shop_card(page, "防线加固").is_visible(),
        "ui",
    )
    defense_clicked = click_shop_card_action(page, "防线加固")
    add_assertion(
        case,
        "防线加固按钮可用并由实际按钮购买",
        defense_clicked,
        True,
        defense_clicked,
        "transaction",
    )

    click_shop_category(page, "临时增强")
    wind_clicked = click_shop_card_action(page, "风暴之眼")
    sword_clicked = click_shop_card_action(page, "剑冢")
    add_assertion(
        case,
        "临时风钉与剑钉均由实际按钮购买",
        wind_clicked and sword_clicked,
        {"wind": True, "sword": True},
        {"wind": wind_clicked, "sword": sword_clicked},
        "transaction",
    )

    purchased = stored(page, ACCOUNT_KEY)
    case["evidence"]["accountAfterPurchase"] = purchased
    expected_purchase = {
        "rune_fragments": 17,
        "rune_scatter": 2,
        "rune_pierce": 3,
        "upgrades": {"defense_line": 1},
        "temporaryUpgrades": {"init_wind_peg": 1, "init_sword_peg": 1},
    }
    actual_purchase = {
        "rune_fragments": purchased["resources"].get("rune_fragments", 0),
        "rune_scatter": purchased["resources"].get("rune_scatter", 0),
        "rune_pierce": purchased["resources"].get("rune_pierce", 0),
        "upgrades": purchased.get("upgrades", {}),
        "temporaryUpgrades": purchased.get("temporaryUpgrades", {}),
    }
    add_assertion(
        case,
        "三项购买一次扣账且权益写入账号",
        actual_purchase == expected_purchase,
        expected_purchase,
        actual_purchase,
        "economy",
    )
    screenshot(page, case, shots, "meta-shop-purchased")

    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    before_start = page.evaluate(
        """
        () => ({
            config: {
                startRows: cfg.gameplay.startRows,
                initWindPegs: cfg.gameplay.initWindPegs || 0,
                initSwordPegs: cfg.gameplay.initSwordPegs || 0,
            },
            account: JSON.parse(localStorage.getItem('echo_alchemist_save')),
        })
        """
    )
    case["evidence"]["reloadBeforeFirstStart"] = before_start
    add_assertion(
        case,
        "刷新后永久与临时 CONFIG 正确",
        before_start["config"] == {
            "startRows": 2,
            "initWindPegs": 1,
            "initSwordPegs": 1,
        },
        {"startRows": 2, "initWindPegs": 1, "initSwordPegs": 1},
        before_start["config"],
        "config",
    )

    click_start_game(page)
    first_start = page.evaluate(
        """
        () => ({
            phase: game.phase,
            round: game.round,
            enemyRows: new Set(game.enemies.map(enemy => enemy.pos.y.toFixed(3))).size,
            temporaryGrant: game._runTemporaryGrant,
            account: JSON.parse(localStorage.getItem('echo_alchemist_save')),
            checkpoint: JSON.parse(localStorage.getItem('echo_alchemist_run_state')),
        })
        """
    )
    first_pegs = cfg_and_pegs(page)
    first_start["board"] = first_pegs
    case["evidence"]["firstStart"] = first_start
    add_assertion(
        case,
        "首次开局生成两行敌人",
        first_start["enemyRows"] == 2,
        2,
        first_start["enemyRows"],
        "runtime",
    )
    add_assertion(
        case,
        "首次开局临时权益只随本局生效",
        first_pegs["grant"] is not None
        and first_pegs["grant"].get("levels") == {
            "init_wind_peg": 1,
            "init_sword_peg": 1,
        }
        and first_pegs["account"].get("temporaryUpgrades") == {},
        {
            "runGrant": {"init_wind_peg": 1, "init_sword_peg": 1},
            "accountTemporary": {},
        },
        {
            "runGrant": first_pegs["grant"],
            "accountTemporary": first_pegs["account"].get(
                "temporaryUpgrades", {}
            ),
        },
        "cross_run",
    )
    add_assertion(
        case,
        "首次开局实际钉盘为 1 风钉和 1 剑钉",
        first_pegs["pegs"]["wind"] == 1 and first_pegs["pegs"]["sword"] == 1,
        {"wind": 1, "sword": 1},
        first_pegs["pegs"],
        "runtime",
    )
    screenshot(page, case, shots, "first-run-board")

    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    click_continue(page, expected_round=1)
    resumed = cfg_and_pegs(page)
    case["evidence"]["resumed"] = resumed
    add_assertion(
        case,
        "首局续档保留永久与临时权益",
        resumed["config"] == {
            "startRows": 2,
            "initWindPegs": 1,
            "initSwordPegs": 1,
        },
        {"startRows": 2, "initWindPegs": 1, "initSwordPegs": 1},
        resumed["config"],
        "resume",
    )
    add_assertion(
        case,
        "首局续档实际钉盘仍为 1 风钉和 1 剑钉",
        resumed["pegs"]["wind"] == 1 and resumed["pegs"]["sword"] == 1,
        {"wind": 1, "sword": 1},
        resumed["pegs"],
        "resume",
    )
    screenshot(page, case, shots, "first-run-resumed")

    # Synthetic navigation returns to the menu without claiming to be a player
    # game-over path. The second-run start and board generation remain real.
    page.evaluate(
        """
        () => {
            game.sys_clearRunState();
            game.phase_switchPhase('meta');
        }
        """
    )
    click_start_game(page)
    second = cfg_and_pegs(page)
    case["evidence"]["secondRun"] = second
    add_assertion(
        case,
        "第二局永久权益保留、临时权益不重放",
        second["config"] == {
            "startRows": 2,
            "initWindPegs": 0,
            "initSwordPegs": 0,
        },
        {"startRows": 2, "initWindPegs": 0, "initSwordPegs": 0},
        second["config"],
        "cross_run",
    )
    add_assertion(
        case,
        "第二局实际钉盘为 0 风钉和 0 剑钉",
        second["pegs"]["wind"] == 0 and second["pegs"]["sword"] == 0,
        {"wind": 0, "sword": 0},
        second["pegs"],
        "cross_run",
    )
    final_account = second["account"]
    status_ok = (
        final_account["resources"].get("rune_fragments", 0) == 17
        and final_account["resources"].get("rune_scatter", 0) == 2
        and final_account["resources"].get("rune_pierce", 0) == 3
    )
    add_assertion(
        case,
        "两局后账号余额不重复扣减",
        status_ok,
        {"rune_fragments": 17, "rune_scatter": 2, "rune_pierce": 3},
        final_account.get("resources"),
        "economy",
    )
    screenshot(page, case, shots, "second-run-board")


def case_starter_boost(page, case: dict, shots: Path):
    load_game(page)
    setup = configure_active_run_shop(page, 3, 0)
    case["evidence"]["checkpoint"] = setup
    add_assertion(
        case,
        "R3 测试现场有真实安全点",
        bool(setup["saved"] and setup["valid"].get("valid")),
        True,
        {"saved": setup["saved"], "valid": setup["valid"]},
        "setup",
    )
    open_run_shop_synthetically(page, "synthetic_r3_shop")
    starter = page.locator("#run-shop-overlay .run-shop-item").filter(
        has_text="商人应急包"
    ).first
    visible = starter.is_visible()
    button_text = starter.inner_text() if visible else ""
    case["evidence"]["starterBeforeClaim"] = button_text
    add_assertion(
        case,
        "R3 商人应急包以真实免费按钮可见",
        visible and "商人应急包" in button_text and "免费" in button_text,
        True,
        {"visible": visible, "text": button_text},
        "ui",
    )
    screenshot(page, case, shots, "r3-starter-before")
    if visible:
        starter.click()
        page.wait_for_timeout(150)
    claimed = page.evaluate(
        """
        () => ({
            fragments: game.runFragments,
            shield: game.playerShield,
            flatDamageBonus: game.flatDamageBonus,
            boostDamageAmount: game.runShopStarterBoostDamageAmount,
            boostDamageRounds: game.runShopStarterBoostDamageRounds,
            claimed: game.runShopStarterBoostClaimed,
            inventory: game.runShopInventory.map(item => ({
                itemId: item.itemId,
                kind: item.kind,
                name: item.name,
            })),
            saved: JSON.parse(localStorage.getItem('echo_alchemist_run_state') || 'null'),
        })
        """
    )
    case["evidence"]["starterAfterClaim"] = claimed
    add_assertion(
        case,
        "实际领取一次得到 12 碎片和 2 盾",
        claimed["fragments"] == 12 and claimed["shield"] == 2,
        {"fragments": 12, "shield": 2},
        {"fragments": claimed["fragments"], "shield": claimed["shield"]},
        "economy",
    )
    add_assertion(
        case,
        "应急包提供两轮各 +1 基础伤害",
        claimed["flatDamageBonus"] == 1
        and claimed["boostDamageAmount"] == 1
        and claimed["boostDamageRounds"] == 2,
        {
            "flatDamageBonus": 1,
            "boostDamageAmount": 1,
            "boostDamageRounds": 2,
        },
        {
            "flatDamageBonus": claimed["flatDamageBonus"],
            "boostDamageAmount": claimed["boostDamageAmount"],
            "boostDamageRounds": claimed["boostDamageRounds"],
        },
        "runtime",
    )
    add_assertion(
        case,
        "免费包领取后从货架移除",
        all(item["kind"] != "starter_boost" for item in claimed["inventory"]),
        True,
        claimed["inventory"],
        "ui",
    )
    screenshot(page, case, shots, "r3-starter-claimed")

    page.locator("#run-shop-close-btn").click()
    page.wait_for_function("() => !game._runShopSession?.active", timeout=10000)
    open_run_shop_synthetically(page, "synthetic_r3_reopen")
    reopened_text = page.locator("#run-shop-overlay").inner_text()
    reopened = page.evaluate(
        """
        () => ({
            fragments: game.runFragments,
            shield: game.playerShield,
            flatDamageBonus: game.flatDamageBonus,
            boostDamageAmount: game.runShopStarterBoostDamageAmount,
            boostDamageRounds: game.runShopStarterBoostDamageRounds,
            claimed: game.runShopStarterBoostClaimed,
        })
        """
    )
    case["evidence"]["starterAfterReopen"] = reopened
    add_assertion(
        case,
        "同次 R3 到访重开不能再次领取",
        "商人应急包" not in reopened_text
        and reopened["fragments"] == 12
        and reopened["shield"] == 2
        and reopened["claimed"] is True,
        {
            "starterVisible": False,
            "fragments": 12,
            "shield": 2,
            "claimed": True,
        },
        {
            "starterVisible": "商人应急包" in reopened_text,
            **reopened,
        },
        "idempotence",
    )


    page.locator("#run-shop-close-btn").click()
    observed = page.evaluate(
        """
        () => {
            const readBoost = () => ({
                round: game.round,
                damage: game.flatDamageBonus,
                roundsRemaining: game.runShopStarterBoostDamageRounds,
            });
            const states = [readBoost()];
            game.phase_finalizeRound();
            states.push(readBoost());
            game.phase_finalizeRound();
            states.push(readBoost());
            return states;
        }
        """
    )
    case["evidence"]["starterBoostAcrossRoundFinalization"] = observed
    expected = [
        {"round": 3, "damage": 1, "roundsRemaining": 2},
        {"round": 4, "damage": 1, "roundsRemaining": 1},
        {"round": 5, "damage": 0, "roundsRemaining": 0},
    ]
    add_assertion(case, "两次受控回合结算观测到 R3/R4 +1、R5 到期",
                  observed == expected, expected, observed, "runtime")


def arm_unsafe_combat(page):
    return page.evaluate(
        """
        () => {
            game.projectiles = [{ active: true, update() {}, draw() {} }];
            game.isEnemyTurn = true;
            game.enemyWaveActive = true;
            return {
                activeProjectile: game.projectiles.some(projectile => projectile.active),
                enemyTurn: game.isEnemyTurn,
                savePoint: game.sys_getRunSavePoint(),
            };
        }
        """
    )


def run_shop_payment_state(page) -> dict:
    return page.evaluate(
        """
        () => ({
            fragments: game.runFragments,
            shield: game.playerShield,
            damage: game.flatDamageBonus,
            rounds: game.runShopStarterBoostDamageRounds,
            claimed: game.runShopStarterBoostClaimed,
            runeIds: game.runeInventory.map(rune => rune.id),
            shelfIds: game.runShopInventory.map(item => item.itemId),
            phase: game.phase,
            round: game.round,
            account: JSON.parse(localStorage.getItem('echo_alchemist_save')),
        })
        """
    )


def case_unsafe_merchant_payment(page, case: dict, shots: Path, kind: str):
    load_game(page)
    starter = kind == "starter_boost"
    round_number, fragments = (3, 0) if starter else (6, 300)
    setup = configure_active_run_shop(page, round_number, fragments)
    open_run_shop_synthetically(page, f"synthetic_unsafe_{kind}")
    item = page.evaluate("kind => game.runShopInventory.find(item => item.kind === kind)", kind)
    guard = arm_unsafe_combat(page)
    case["evidence"]["setup"] = {"checkpoint": setup, "item": item, "unsafe": guard}
    add_assertion(case, "真实战斗安全档存在，商城点击时场上仍有活动投射物",
                  setup["saved"] and setup["valid"].get("valid")
                  and guard == {"activeProjectile": True, "enemyTurn": True, "savePoint": None},
                  {"checkpoint": "valid", "liveProjectile": True, "safePoint": None},
                  {"checkpoint": setup["valid"], "unsafe": guard}, "setup")
    button = page.locator(f'#run-shop-overlay [data-item-id="{item["itemId"]}"]')
    button.wait_for(state="visible", timeout=8000)
    before = run_shop_payment_state(page)
    screenshot(page, case, shots, f"{kind}-unsafe-before")
    button.click()
    live = run_shop_payment_state(page)
    case["evidence"]["afterClick"] = live
    expected = {
        "fragments": 12 if starter else fragments - item["price"],
        "shield": 2 if starter else before["shield"],
        "damage": 1 if starter else before["damage"],
        "rounds": 2 if starter else before["rounds"],
        "claimed": starter,
        "runeIds": before["runeIds"] if starter else [*before["runeIds"], item["runeId"]],
    }
    add_assertion(case, "真实商品点击当场完成一次正确交易并下架",
                  all(live[key] == value for key, value in expected.items())
                  and item["itemId"] not in live["shelfIds"],
                  {**expected, "shelfItemRemoved": True}, live, "transaction")
    screenshot(page, case, shots, f"{kind}-unsafe-just-bought")
    add_assertion(case, "非安全状态交易不会伪造可恢复战局快照",
                  stored_raw(page, RUN_KEY) == setup["checkpoint"], True,
                  stored_raw(page, RUN_KEY) == setup["checkpoint"], "recovery")

    for attempt in range(1, 3):
        page.reload(wait_until="domcontentloaded", timeout=60000)
        wait_loaded(page)
        click_continue(page, expected_round=round_number)
        restored = run_shop_payment_state(page)
        case["evidence"][f"recovery{attempt}"] = restored
        add_assertion(case, f"第{attempt}次刷新续档保留交易且余额、符文、权益均不重复",
                      all(restored[key] == value for key, value in expected.items())
                      and restored["phase"] == "combat" and restored["round"] == round_number
                      and item["itemId"] not in restored["shelfIds"]
                      and restored["account"].get("resources") == before["account"].get("resources"),
                      {**expected, "phase": "combat", "round": round_number,
                       "accountResources": before["account"].get("resources")},
                      restored, "recovery")
        screenshot(page, case, shots, f"{kind}-unsafe-restored-{attempt}")

    open_run_shop_synthetically(page, f"synthetic_reopen_{kind}")
    can_repeat = page.locator(f'#run-shop-overlay [data-item-id="{item["itemId"]}"]').is_visible()
    if starter:
        can_repeat = page.locator("#run-shop-overlay .run-shop-item").filter(
            has_text="商人应急包").first.is_visible()
    add_assertion(case, "恢复后本次商人货架不会重新出售已领取的同一件",
                  not can_repeat, False, can_repeat, "idempotence")


def case_starter_unsafe_recovery(page, case: dict, shots: Path):
    case_unsafe_merchant_payment(page, case, shots, "starter_boost")


def case_rune_unsafe_recovery(page, case: dict, shots: Path):
    case_unsafe_merchant_payment(page, case, shots, "rune")


def purchase_first_run_pack(
    page,
    round_number: int,
    fragments: int,
    unsafe_live: bool,
    case: dict,
    shots: Path,
):
    setup = configure_active_run_shop(page, round_number, fragments)
    case["evidence"]["purchaseSetup"] = setup
    add_assertion(
        case,
        f"第 {round_number} 回合现场建立可恢复安全点",
        bool(setup["saved"] and setup["valid"].get("valid")
             and setup["resumePoint"] == "combat_idle" and setup["ammoCount"] == 3),
        "已保存、可恢复、combat_idle、三枚现有弹药",
        {k: v for k, v in setup.items() if k != "checkpoint"},
        "setup",
    )
    open_run_shop_synthetically(page, f"synthetic_pack_r{round_number}")
    pack_button = page.locator("#run-shop-overlay .run-shop-item").filter(
        has_text="待加工弹珠包"
    ).first
    before_text = pack_button.inner_text()
    before = page.evaluate(
        """
        () => ({
            fragments: game.runFragments,
            checkpoint: localStorage.getItem('echo_alchemist_run_state'),
            items: game.runShopInventory.map(item => ({
                itemId: item.itemId,
                name: item.name,
                price: item.price,
                kind: item.kind,
            })),
        })
        """
    )
    case["evidence"]["beforePurchase"] = before
    add_assertion(
        case,
        "杂色三珠包定价 18 且交易前余额正确",
        before["fragments"] == fragments and "18" in before_text,
        {"fragments": fragments, "priceTextHas18": True},
        {"fragments": before["fragments"], "text": before_text},
        "transaction",
    )
    screenshot(page, case, shots, f"paid-pack-before-r{round_number}")

    if unsafe_live:
        arm_unsafe_combat(page)
    purchase_item = next(item for item in before["items"] if item["kind"] == "marble_pack")
    item_id = purchase_item["itemId"]
    pack_button.click()
    page.wait_for_function("() => !game._runShopSession?.active", timeout=30000)
    after = page.evaluate(
        """
        () => {
            const journalRaw = localStorage.getItem('echo_alchemist_workshop_purchase_journal');
            return {
                fragments: game.runFragments,
                overlayDisplay: document.getElementById('run-shop-overlay')?.style.display || '',
                phase: game.phase,
                round: game.round,
                ammoCount: game.ammoQueue.length,
                inventory: game.runShopInventory.map(item => ({
                    itemId: item.itemId,
                    name: item.name,
                    price: item.price,
                    kind: item.kind,
                })),
                packs: game.pendingWorkshopPacks.map(pack => ({
                    id: pack.id,
                    purchasedItemId: pack.purchasedItemId,
                    marbleTypes: pack.marbleTypes,
                })),
                journal: journalRaw ? JSON.parse(journalRaw) : null,
                checkpoint: localStorage.getItem('echo_alchemist_run_state'),
                checkpointValidation: (() => {
                    const raw = localStorage.getItem('echo_alchemist_run_state');
                    if (!raw) return null;
                    try {
                        return game.sys_validateRunStatePayload(JSON.parse(raw));
                    } catch (error) {
                        return { valid: false, reason: String(error) };
                    }
                })(),
                stated: game.sys_getRunSavePoint(),
            };
        }
        """
    )
    case["evidence"]["afterPurchase"] = after
    add_assertion(
        case,
        "实际点击 18 碎片包后只扣一次余额",
        after["fragments"] == fragments - 18,
        fragments - 18,
        after["fragments"],
        "economy",
    )
    add_assertion(
        case,
        "购买后该商品售罄并返回同一回合的战斗",
        all(item["itemId"] != item_id for item in after["inventory"])
        and after["overlayDisplay"] == "none"
        and page.locator("#phase-combat").is_visible()
        and after["phase"] == "combat" and after["round"] == round_number
        and after["ammoCount"] == 3,
        {"itemOnShelf": False, "overlayDisplay": "none", "phase": "combat",
         "round": round_number, "ammoCount": 3},
        {
            "itemOnShelf": any(
                item["itemId"] == item_id for item in after["inventory"]
            ),
            "overlayDisplay": after["overlayDisplay"],
            "phase": after["phase"],
            "round": after["round"],
            "ammoCount": after["ammoCount"],
            "combatPanelVisible": page.locator("#phase-combat").is_visible(),
        },
        "ui",
    )
    add_assertion(
        case,
        "固定三珠包保留商品身份与 FIFO 顺序",
        len(after["packs"]) == 1
        and after["packs"][0]["purchasedItemId"] == item_id
        and len(after["packs"][0]["marbleTypes"]) == 3,
        {"packCount": 1, "purchasedItemId": item_id, "marbleTypes": 3},
        after["packs"],
        "persistence",
    )
    if unsafe_live:
        add_assertion(
            case,
            "非安全购买不覆盖最后安全点",
            after["checkpoint"] == before["checkpoint"]
            and after["journal"] is not None,
            {"checkpointUnchanged": True, "journalPresent": True},
            {
                "checkpointUnchanged": after["checkpoint"] == before["checkpoint"],
                "journalPresent": after["journal"] is not None,
                "savePoint": after["stated"],
            },
            "recovery",
        )
        add_assertion(
            case,
            "非安全购买日志只记录一笔 18 碎片交易",
            len((after["journal"] or {}).get("operations", [])) == 1
            and after["journal"]["operations"][0].get("price") == 18,
            1,
            len((after["journal"] or {}).get("operations", [])),
            "recovery",
        )
    else:
        saved = parse_json_or_none(after["checkpoint"]) or {}
        add_assertion(
            case,
            "安全购买把余额与三珠包直接写入安全点",
            after["journal"] is None
            and saved.get("runFragments") == fragments - 18
            and saved.get("resumePoint") == "combat_idle"
            and len(saved.get("ammoQueue", [])) == 3
            and after["checkpointValidation"] == {"valid": True, "reason": None}
            and len(saved.get("pendingWorkshopPacks", [])) == 1
            and len(
                saved["pendingWorkshopPacks"][0].get("marbleTypes", [])
            )
            == 3,
            {
                "journal": None,
                "savedFragments": fragments - 18,
                "savedPacks": 1,
                "marbleTypes": 3,
            },
            {
                "journal": after["journal"],
                "savedFragments": saved.get("runFragments"),
                "savedPacks": len(saved.get("pendingWorkshopPacks", [])),
                "marbleTypes": len(
                    (saved.get("pendingWorkshopPacks") or [{}])[0].get(
                        "marbleTypes", []
                    )
                ),
            },
            "recovery",
        )
    screenshot(page, case, shots, f"paid-pack-after-r{round_number}")
    return item_id, after["packs"][0]["marbleTypes"]


def case_paid_pack_unsafe(page, case: dict, shots: Path):
    load_game(page)
    item_id, expected_types = purchase_first_run_pack(
        page, 6, 45, True, case, shots
    )

    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    click_continue(page, expected_round=6)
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
            run: JSON.parse(localStorage.getItem('echo_alchemist_run_state') || 'null'),
        })
        """
    )
    case["evidence"]["firstRecovery"] = recovered
    add_assertion(
        case,
        "刷新续档恢复真实扣账与同一顺序三珠包",
        recovered["fragments"] == 27
        and len(recovered["packs"]) == 1
        and recovered["packs"][0]["purchasedItemId"] == item_id
        and recovered["packs"][0]["marbleTypes"] == expected_types
        and recovered["journal"] is None,
        {
            "fragments": 27,
            "purchasedItemId": item_id,
            "marbleTypes": expected_types,
            "journal": None,
        },
        recovered,
        "recovery",
    )
    saved = recovered["run"] or {}
    add_assertion(
        case,
        "恢复后的首次写回已消费购买日志",
        saved.get("runFragments") == 27
        and len(saved.get("pendingWorkshopPacks", [])) == 1
        and len(saved.get("appliedWorkshopPurchaseIds", [])) == 1,
        {
            "savedFragments": 27,
            "savedPacks": 1,
            "appliedPurchaseIds": 1,
        },
        {
            "savedFragments": saved.get("runFragments"),
            "savedPacks": len(saved.get("pendingWorkshopPacks", [])),
            "appliedPurchaseIds": len(saved.get("appliedWorkshopPurchaseIds", [])),
        },
        "recovery",
    )
    screenshot(page, case, shots, "paid-pack-unsafe-recovered")

    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    click_continue(page, expected_round=6)
    second = page.evaluate(
        """
        () => ({
            fragments: game.runFragments,
            packs: game.pendingWorkshopPacks.map(pack => ({
                purchasedItemId: pack.purchasedItemId,
                marbleTypes: pack.marbleTypes,
            })),
            journal: localStorage.getItem('echo_alchemist_workshop_purchase_journal'),
        })
        """
    )
    case["evidence"]["secondRecovery"] = second
    add_assertion(
        case,
        "第二次刷新续档不重复扣账或增包",
        second["fragments"] == 27
        and len(second["packs"]) == 1
        and second["packs"][0]["marbleTypes"] == expected_types
        and second["journal"] is None,
        {
            "fragments": 27,
            "packs": 1,
            "marbleTypes": expected_types,
            "journal": None,
        },
        second,
        "idempotence",
    )

    boundary = page.evaluate(
        """
        () => {
            const opened = game.workshop_handleSafeBoundary();
            return {
                opened,
                phase: game.phase,
                chargedRecipeCount: game.workshopState?.chargedRecipes?.length || 0,
                status: game.workshopState?.status || null,
                packageId: game.workshopState?.packageId || null,
                purchasedItemId: game.workshopState?.purchasedItemId || null,
                marbleTypes: game.workshopState?.marbleTypes || [],
                pending: game.pendingWorkshopPacks.length,
            };
        }
        """
    )
    case["evidence"]["safeBoundary"] = boundary
    page.wait_for_function(
        "() => game.phase === 'gathering' && !!game.workshopState?.active",
        timeout=30000,
    )
    add_assertion(
        case,
        "安全边界取回已付费三珠包且不再次扣账",
        boundary["opened"] is True
        and boundary["packageId"] == f"purchase:{item_id}"
        and boundary["purchasedItemId"] == item_id
        and boundary["marbleTypes"] == expected_types
        and boundary["pending"] == 0,
        {
            "opened": True,
            "packageId": f"purchase:{item_id}",
            "purchasedItemId": item_id,
            "marbleTypes": expected_types,
            "pending": 0,
        },
        boundary,
        "recovery",
    )
    screenshot(page, case, shots, "paid-pack-ready-at-workshop")

    grind_button = page.locator(
        '#workshop-hud [data-workshop-action="grind"]'
    ).first
    grind_visible = grind_button.is_visible()
    add_assertion(
        case,
        "实际研磨入口“现在研磨”可见",
        grind_visible,
        True,
        grind_visible,
        "ui",
    )
    if grind_visible:
        grind_button.click()
    launch = page.locator('#workshop-hud [data-workshop-action="launch"]')
    launch.wait_for(state="visible", timeout=8000)
    grinding = page.evaluate(
        """
        () => ({
            phase: game.phase,
            status: game.workshopState?.status || null,
            packageId: game.workshopState?.packageId || null,
            marbleTypes: game.workshopState?.marbleTypes || [],
            launchVisible: !!document.querySelector(
                '#workshop-hud [data-workshop-action="launch"]'
            ),
            pending: game.pendingWorkshopPacks.length,
            fragments: game.runFragments,
        })
        """
    )
    case["evidence"]["grindingEntry"] = grinding
    add_assertion(
        case,
        "点击后进入实际三珠研磨准备态",
        grinding["phase"] == "gathering"
        and grinding["status"] == "ready"
        and grinding["packageId"] == f"purchase:{item_id}"
        and grinding["marbleTypes"] == expected_types
        and grinding["launchVisible"] is True
        and grinding["pending"] == 0,
        {
            "phase": "gathering",
            "status": "ready",
            "packageId": f"purchase:{item_id}",
            "marbleTypes": expected_types,
            "launchVisible": True,
            "pending": 0,
        },
        grinding,
        "runtime",
    )
    screenshot(page, case, shots, "paid-pack-grinding")
    launch.click()
    page.wait_for_function("() => game.workshopState?.status === 'settled'", timeout=45000)
    settled = page.evaluate(
        """
        () => ({
            packageId: game.workshopState.packageId,
            sourceTypes: game.workshopState.marbleTypes,
            recipeCount: game.workshopState.recipes.length,
            fragments: game.runFragments,
            pending: game.pendingWorkshopPacks.length,
        })
        """
    )
    case["evidence"]["grindingSettlement"] = settled
    expected = {
        "packageId": f"purchase:{item_id}", "sourceTypes": expected_types,
        "recipeCount": 3, "fragments": 27, "pending": 0,
    }
    add_assertion(case, "真实投珠后结算三枚配方且余额没有再扣", settled == expected,
                  expected, settled, "runtime")
    screenshot(page, case, shots, "paid-pack-settled")


def case_paid_pack_safe(page, case: dict, shots: Path):
    load_game(page)
    item_id, expected_types = purchase_first_run_pack(
        page, 7, 40, False, case, shots
    )
    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    case["evidence"]["reloadValidation"] = page.evaluate(
        """
        () => game.sys_getRunStateSummary({ discardInvalid: false })
        """
    )
    click_continue(page, expected_round=7)
    restored = page.evaluate(
        """
        () => ({
            fragments: game.runFragments,
            packs: game.pendingWorkshopPacks.map(pack => ({
                purchasedItemId: pack.purchasedItemId,
                marbleTypes: pack.marbleTypes,
            })),
            journal: localStorage.getItem('echo_alchemist_workshop_purchase_journal'),
        })
        """
    )
    case["evidence"]["safeRecovery"] = restored
    add_assertion(
        case,
        "安全点购买刷新后保持 22 碎片和同一三珠包",
        restored["fragments"] == 22
        and len(restored["packs"]) == 1
        and restored["packs"][0]["purchasedItemId"] == item_id
        and restored["packs"][0]["marbleTypes"] == expected_types
        and restored["journal"] is None,
        {
            "fragments": 22,
            "purchasedItemId": item_id,
            "marbleTypes": expected_types,
            "journal": None,
        },
        restored,
        "recovery",
    )
    screenshot(page, case, shots, "paid-pack-safe-recovered")


def seed_pyro_account() -> dict:
    return base_account(
        resources={"rune_fragments": 0, "rune_pyro": 0},
        runeInventory=[
            {"id": "rune_pyro_1", "level": 1},
            {"id": "rune_pyro_1", "level": 1},
        ],
    )


def pyro_balance(page) -> dict:
    return page.evaluate(
        """
        () => ({
            resourceCount: game.meta_getResourceCount('rune_pyro'),
            liveRunRunes: game.runeInventory.length,
            round: game.round,
            phase: game.phase,
            account: JSON.parse(localStorage.getItem('echo_alchemist_save')),
            checkpoint: (() => {
                const { valid, round, reason } = game.sys_getRunStateSummary({ discardInvalid: false });
                return { valid, round, reason };
            })(),
        })
        """
    )


def assert_payable_pyro(page, case: dict, shots: Path):
    click_meta_shop(page)
    click_shop_category(page, "属性炼金")
    card = find_shop_card(page, "纯净燃油")
    buy = card.locator("button").first
    title = page.locator('#shop-resource-overview [title="火焰符文: 2"]').count()
    before = {"visible": buy.is_visible(), "enabled": buy.is_enabled(),
              "overviewHasTwo": title == 1, "text": card.inner_text()}
    case["evidence"]["shopBeforeBuy"] = before
    add_assertion(case, "商店显示两份火焰材料且升级可买",
                  before["visible"] and before["enabled"] and before["overviewHasTwo"],
                  {"visible": True, "enabled": True, "overviewHasTwo": True},
                  before, "transaction")
    screenshot(page, case, shots, "rune-overview-before-buy")
    card.scroll_into_view_if_needed()
    screenshot(page, case, shots, "rune-shop-before-buy")
    if before["enabled"]:
        buy.click()
    paid = pyro_balance(page)
    case["evidence"]["afterBuy"] = paid
    add_assertion(case, "真实升级扣除两份账号火焰材料并写入等级",
                  paid["resourceCount"] == 0
                  and paid["account"]["resources"].get("rune_pyro", 0) == 0
                  and paid["account"]["upgrades"].get("pyro_efficiency") == 1,
                  {"balance": 0, "level": 1}, paid, "economy")
    card.scroll_into_view_if_needed()
    screenshot(page, case, shots, "rune-shop-after-buy")


def case_rune_cold_start(page, case: dict, shots: Path):
    load_game(page)
    cold = pyro_balance(page)
    case["evidence"]["coldStart"] = cold
    add_assertion(case, "无续档时两枚旧账号火焰符文迁入可支付余额",
                  not cold["checkpoint"]["valid"] and cold["liveRunRunes"] == 0
                  and cold["resourceCount"] == 2
                  and cold["account"]["resources"].get("rune_pyro") == 2
                  and "runeInventory" not in cold["account"],
                  {"run": None, "balance": 2, "legacyInventoryRemoved": True},
                  cold, "migration")
    assert_payable_pyro(page, case, shots)

    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    reloaded = pyro_balance(page)
    case["evidence"]["afterReload"] = reloaded
    add_assertion(case, "冷启动迁移后买走的两份材料刷新时不会重复迁入",
                  reloaded["resourceCount"] == 0
                  and reloaded["account"]["resources"].get("rune_pyro", 0) == 0
                  and "runeInventory" not in reloaded["account"]
                  and reloaded["account"]["upgrades"].get("pyro_efficiency") == 1,
                  {"balance": 0, "legacyInventoryRemoved": True, "level": 1},
                  reloaded, "persistence")


def case_rune_resume(page, case: dict, shots: Path):
    load_game(page)
    checkpoint = configure_active_run_shop(page, 6, 25)
    fixture = page.evaluate(
        """
        () => {
            const runes = [{ id: 'rune_pyro_1', level: 1 }, { id: 'rune_pyro_1', level: 1 }];
            game.runeInventory = runes;
            const saved = game.sys_saveRunState();
            const rawAccount = JSON.parse(localStorage.getItem('echo_alchemist_save'));
            rawAccount.runeInventory = runes;
            localStorage.setItem('echo_alchemist_save', JSON.stringify(rawAccount));
            const { valid, round, state } = game.sys_getRunStateSummary({ discardInvalid: false });
            return {
                saved, valid, round, runInventory: state?.runeInventory,
                activeMirror: rawAccount.runeInventory, accountBalance: rawAccount.resources.rune_pyro,
            };
        }
        """
    )
    case["evidence"]["activeMirrorSetup"] = fixture
    add_assertion(case, "活动旧档与旧账号镜像各写入同两枚符文",
                  checkpoint["saved"] and fixture["saved"] and fixture["valid"]
                  and fixture["round"] == 6 and fixture["accountBalance"] == 2
                  and fixture["runInventory"] == fixture["activeMirror"]
                  and len(fixture["runInventory"]) == 2,
                  {"runRound": 6, "runRunes": 2, "mirroredRunes": 2, "creditedMaterials": 2},
                  fixture, "setup")
    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    cold = pyro_balance(page)
    case["evidence"]["beforeBuyWithContinue"] = cold
    add_assertion(case, "有活动续档时旧账号镜像隔离且账号余额仍为已到账两份",
                  cold["checkpoint"]["valid"] and cold["checkpoint"]["round"] == 6
                  and cold["resourceCount"] == 2
                  and cold["account"]["resources"].get("rune_pyro") == 2
                  and cold["account"].get("legacyActiveRuneMirror") == fixture["activeMirror"]
                  and "runeInventory" not in cold["account"],
                  {"runRound": 6, "balance": 2, "activeMirrorIsolated": True},
                  cold, "migration")
    assert_payable_pyro(page, case, shots)

    page.reload(wait_until="domcontentloaded", timeout=60000)
    wait_loaded(page)
    click_continue(page, expected_round=6)
    resumed = pyro_balance(page)
    case["evidence"]["resumed"] = resumed
    add_assertion(case, "实际续档保存已扣账号余额及两枚未花掉的局内符文",
                  resumed["phase"] == "combat" and resumed["round"] == 6
                  and resumed["liveRunRunes"] == 2 and resumed["resourceCount"] == 0
                  and resumed["account"]["upgrades"].get("pyro_efficiency") == 1,
                  {"round": 6, "phase": "combat", "runRunes": 2, "balance": 0, "level": 1},
                  resumed, "resume")
    screenshot(page, case, shots, "rune-resume")
    page.evaluate("() => { game.sys_clearRunState(); game.phase_switchPhase('meta'); }")
    click_start_game(page)
    next_run = pyro_balance(page)
    case["evidence"]["nextRun"] = next_run
    add_assertion(case, "第二局无上局符文且账号扣款保持",
                  next_run["round"] == 1 and next_run["liveRunRunes"] == 0
                  and next_run["resourceCount"] == 0
                  and next_run["account"]["upgrades"].get("pyro_efficiency") == 1,
                  {"round": 1, "runRunes": 0, "balance": 0, "level": 1},
                  next_run, "idempotence")


CASE_SPECS = [
    {
        "id": "meta-permanent-temporary",
        "runner": case_meta_rerun,
        "purpose": "永久防线、临时风/剑钉跨刷新、首局续档、第二局与余额",
        "account": base_account(
            resources={
                "rune_fragments": 20,
                "rune_scatter": 4,
                "rune_pierce": 6,
                "rune_lightning": 4,
            }
        ),
        "synthetic": [
            "独立测试账号与初始碎片/元素符文余额",
            "首局后通过清档并切回主菜单进入第二局；开局按钮本身为真实点击",
        ],
        "natural": [
            "从炼金工坊分类进入三张商品卡并由真实按钮购买",
            "浏览器刷新、继续按钮、开始炼成与生产钉板生成",
        ],
    },
    {
        "id": "r3-starter-boost",
        "runner": case_starter_boost,
        "purpose": "R3 商人免费应急包实际按钮、12 碎片、2 盾、两轮 +1、仅一次",
        "account": base_account(),
        "synthetic": [
            "注入第 3 回合战斗安全点、到访日程和 0 局内碎片",
            "从生产商店打开函数展示货架；领取按钮为真实点击",
            "脚本调用两次生产回合结算，核对实际增益到期；未模拟整轮战斗输入",
        ],
        "natural": [
            "点击商人应急包按钮一次",
            "点击离开商店并从同一货架重新打开验证不复发",
        ],
    },
    {
        "id": "r3-starter-unsafe-recovery",
        "runner": case_starter_unsafe_recovery,
        "purpose": "R3 免费包在活动投射物期间领取，两次继续与同一货架",
        "account": base_account(),
        "synthetic": ["有效R3战斗检查点、活动商人与投射物由测试建立；打开商店由脚本调用"],
        "natural": ["点击真实免费按钮，两次浏览器刷新并点击继续按钮"],
    },
    {
        "id": "paid-rune-unsafe-recovery",
        "runner": case_rune_unsafe_recovery,
        "purpose": "局内收费符文在活动投射物期间购买，两次续档金额与符文数量",
        "account": base_account(),
        "synthetic": ["有效R6战斗检查点、300局内碎片、活动商人与投射物由测试建立；打开商店由脚本调用"],
        "natural": ["在生产货架点击实际符文商品，两次浏览器刷新并点击继续按钮"],
    },
    {
        "id": "paid-pack-unsafe-recovery",
        "runner": case_paid_pack_unsafe,
        "purpose": "18 碎片三珠包：非安全点购买日志、刷新续档、FIFO、二次刷新和实际研磨入口",
        "account": base_account(),
        "synthetic": [
            "注入第 6 回合可恢复战斗安全点、45 局内碎片和活动商人",
            "购买前注入活动弹丸与敌人回合，制造非安全边界",
            "安全边界取回包的生产函数由测试触发；后续研磨按钮为真实点击",
            "起始检查点保存旧弹药与充能副本供研磨边界判断",
        ],
        "natural": [
            "点击实际“待加工弹珠包”商品按钮",
            "刷新后点击继续按钮两次",
            "点击“现在研磨”，随后实际投珠并等到三笔配方结算",
        ],
    },
    {
        "id": "paid-pack-safe-recovery",
        "runner": case_paid_pack_safe,
        "purpose": "同一 18 碎片三珠包在安全点直接写回并刷新续档",
        "account": base_account(),
        "synthetic": [
            "注入第 7 回合安全战斗点、40 局内碎片和活动商人",
            "从生产商店打开函数展示货架",
            "安全战斗点留有一名活敌与三枚已有弹药，复用原浏览器回归夹具的弹药形状",
        ],
        "natural": [
            "点击实际“待加工弹珠包”商品按钮",
            "刷新后点击继续按钮",
        ],
    },
    {
        "id": "rune-account-cold-start",
        "runner": case_rune_cold_start,
        "purpose": "无有效局档的旧账号元素符文迁移、实际购买与刷新扣账",
        "account": seed_pyro_account(),
        "synthetic": [
            "只预置旧账号两枚 rune_pyro_1，无活动局档与已到账材料",
        ],
        "natural": [
            "冷启动迁移、工坊实际点击纯净燃油、刷新核对扣账",
        ],
    },
    {
        "id": "rune-account-resume",
        "runner": case_rune_resume,
        "purpose": "有活动局档时旧镜像隔离、账号材料消费、续档和第二局",
        "account": base_account(resources={"rune_fragments": 0, "rune_pyro": 2}),
        "synthetic": [
            "初始账号两份已到账火焰材料，注入第六回合有效战斗档",
            "局存档和旧账号视图写入同两枚火焰符文，构成重复计数反例",
            "断言续档后测试器清档并切回首页，随后真实点击开启第二局",
        ],
        "natural": [
            "刷新后打开工坊、实际点击纯净燃油、再刷新并点击继续游戏",
            "点击开始炼成，核对第二局符文及账号余额",
        ],
    },
]


def run_case(browser, root: Path, out: Path, spec: dict, asset_root: Path | None) -> dict:
    case = make_case(
        spec["id"],
        spec["purpose"],
        spec["synthetic"],
        spec["natural"],
    )
    context = None
    route_server = None
    errors: list[str] = []
    try:
        context = browser.new_context(
            viewport={"width": 390, "height": 844},
            is_mobile=True,
            has_touch=True,
            service_workers="block",
            storage_state=storage_state(spec["account"]),
        )
        route_server = StaticRoute(context, root, asset_root)
        page = context.new_page()
        page_errors(page, errors)
        spec["runner"](page, case, out / "screenshots")
    except Exception as error:
        case["runtimeError"] = {
            "type": type(error).__name__,
            "message": str(error),
            "traceback": traceback.format_exc(),
        }
    finally:
        case["pageErrors"] = list(errors)
        if route_server is not None:
            case["evidence"]["staticRoute"] = route_server.snapshot()
        if context is not None:
            try:
                context.close()
            except Exception as error:
                errors.append(f"context.close: {type(error).__name__}: {error}")

    add_assertion(
        case, "业务断言非零", bool(case["assertions"]), ">0", len(case["assertions"]), "runner"
    )
    add_assertion(
        case,
        "浏览器无未捕获 pageerror",
        not case["pageErrors"],
        [],
        case["pageErrors"],
        "runtime",
    )
    if case["runtimeError"]:
        add_assertion(
            case,
            "用例执行完整",
            False,
            "no exception",
            case["runtimeError"],
            "runner",
        )
    failed = any(item["status"] != "PASS" for item in case["assertions"])
    case["status"] = "FAIL" if failed or case["runtimeError"] else "PASS"
    return case


def markdown_report(payload: dict) -> str:
    summary = payload["summary"]
    lines = [
        "# 商店线浏览器取证报告",
        "",
        f"- 运行时间：`{payload['metadata']['startedAt']}`",
        f"- 仓根：`{payload['metadata']['root']}`",
        f"- Git HEAD：`{payload['metadata']['gitHead'] or 'unknown'}`",
        f"- 浏览器：`{payload['metadata']['browser']}`",
        f"- 结果：**{summary['status']}**，{summary['passed']} PASS / {summary['failed']} FAIL / {summary['errors']} ERROR",
        "",
        "## 可复现命令",
        "",
        "```powershell",
        payload["metadata"]["reproducibleCommand"],
        "```",
        "",
        "该命令不启动 HTTP 服务。Playwright 用 `context.route` 将 "
        "`http://localhost:3002/**` 映射到 `--root`，本地未找到文件返回 404，"
        "外域请求直接 abort。",
        "",
        "## 结论",
        "",
    ]
    for case in payload["cases"]:
        counts = {
            status: sum(1 for item in case["assertions"] if item["status"] == status)
            for status in ("PASS", "FAIL")
        }
        lines.append(
            f"- `{case['id']}`：**{case['status']}**，"
            f"{counts['PASS']} PASS / {counts['FAIL']} FAIL。{case['purpose']}"
        )
    lines.extend(
        [
            "",
            "基线中的 FAIL 是实际运行结果，没有被改成 PASS，也没有修改 `src/` 或现有测试。"
            "合成账号、注入回合和测试余额均在下面逐案列出；交易点击均使用商品 DOM 按钮。",
            "",
            "## 逐案证据",
            "",
        ]
    )
    for case in payload["cases"]:
        lines.extend(
            [
                f"### {case['id']}",
                "",
                f"状态：**{case['status']}**",
                "",
                "合成初始状态：",
                "",
            ]
        )
        lines.extend(f"- {value}" for value in case["syntheticSetup"])
        lines.extend(["", "真实操作：", ""])
        lines.extend(f"- {value}" for value in case["naturalOperations"])
        lines.extend(["", "断言：", ""])
        for assertion in case["assertions"]:
            lines.append(f"- **{assertion['status']}** {assertion['name']}")
            if assertion["status"] != "PASS":
                lines.append(
                    f"  - expected: `{json.dumps(assertion['expected'], ensure_ascii=False)}`"
                )
                lines.append(
                    f"  - actual: `{json.dumps(assertion['actual'], ensure_ascii=False)}`"
                )
        if case["runtimeError"]:
            lines.extend(
                [
                    "",
                    "运行异常：",
                    "",
                    "```text",
                    case["runtimeError"]["traceback"],
                    "```",
                ]
            )
        if case["screenshots"]:
            lines.extend(["", "截图：", ""])
            for path in case["screenshots"]:
                lines.append(f"- `{path}`")
        route = case["evidence"].get("staticRoute")
        if route:
            lines.extend(
                [
                    "",
                    "静态路由读数：",
                    "",
                    f"- 本地请求：{route['localRequests']}",
                    f"- 本地 404：{json.dumps(route['notFound'], ensure_ascii=False)}",
                    f"- 外域 abort：{json.dumps(route['externalAborted'], ensure_ascii=False)}",
                ]
            )
        lines.append("")

    lines.extend(
        [
            "## 边界",
            "",
            "- 本报告不声称真实用户在正常游玩中自然获得这些合成余额或符文。",
            "- 本报告未验证真机手感、线上部署或真实支付渠道。",
            "- 按本轮约束，未加入任何关于雷光充能禁用状态的 SP 断言。",
            "- JSON 原始读数：`commerce-browser.json`；截图目录：`screenshots/`。",
            "",
        ]
    )
    return "\n".join(lines)


def commerce_source_digests(root: Path) -> dict[str, str]:
    sources = (
        "src/game_system.js", "src/game_phase.js", "src/ui_system.js",
        "src/ui/run_shop.js", "src/ui/workshop_hud.js", "src/ui/shop.js",
    )
    return {source: hashlib.sha256((root / source).read_bytes()).hexdigest()
            for source in sources}


def main() -> int:
    global URL, ORIGIN
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chrome", type=Path, default=DEFAULT_CHROME)
    parser.add_argument("--url", default=URL)
    parser.add_argument("--asset-root", type=Path)
    parser.add_argument("--case", action="append", default=[],
                        choices=[spec["id"] for spec in CASE_SPECS])
    args = parser.parse_args()
    asset_root = args.asset_root.resolve() if args.asset_root is not None else None
    if asset_root is not None and not asset_root.is_dir():
        parser.error("--asset-root must name an existing directory")

    URL = args.url
    ORIGIN = f"{urlsplit(args.url).scheme}://{urlsplit(args.url).netloc}"
    root = args.root.resolve()
    out = args.out.resolve()
    shots = out / "screenshots"
    if not (root / "index.html").is_file():
        print(f"root does not contain index.html: {root}", file=sys.stderr)
        return 2
    if not args.chrome.is_file():
        print(f"Chrome executable not found: {args.chrome}", file=sys.stderr)
        return 2
    out.mkdir(parents=True, exist_ok=True)
    shots.mkdir(parents=True, exist_ok=True)

    started_at = utc_now()
    started_clock = time.monotonic()
    source_digests = commerce_source_digests(root)
    cases = []
    with sync_playwright() as playwright:
        browser = launch_gpu_chrome(
            playwright.chromium,
            executable_path=str(args.chrome),
            headless=True,
            args=["--no-first-run"],
        )
        try:
            version = browser.version
            selected_specs = [
                spec for spec in CASE_SPECS
                if not args.case or spec["id"] in set(args.case)
            ]
            for spec in selected_specs:
                case = run_case(browser, root, out, spec, asset_root)
                cases.append(case)
                print(f"{case['status']:5} {case['id']}")
        finally:
            browser.close()

    passed = sum(1 for case in cases if case["status"] == "PASS")
    failed = sum(1 for case in cases if case["status"] == "FAIL")
    errors = len(cases) - passed - failed
    total_passed = sum(
        1
        for case in cases
        for item in case["assertions"]
        if item["status"] == "PASS"
    )
    total_failed = sum(
        1
        for case in cases
        for item in case["assertions"]
        if item["status"] == "FAIL"
    )
    command = (
        f'python "{Path(__file__).resolve()}" '
        f'--root "{root}" --out "{out}" --chrome "{args.chrome}"'
    )
    if asset_root is not None:
        command += f' --asset-root "{asset_root}"'
    if args.case:
        command += " " + " ".join(f'--case "{case_id}"' for case_id in args.case)
    source_digests_after = commerce_source_digests(root)
    source_stable = source_digests == source_digests_after
    payload = {
        "metadata": {
            "startedAt": started_at,
            "finishedAt": utc_now(),
            "durationSeconds": round(time.monotonic() - started_clock, 2),
            "root": str(root),
            "out": str(out),
            "url": URL,
            "gitHead": git_value(root, "rev-parse", "HEAD") if (root / ".git").exists() else None,
            "sourceSha256": source_digests_after,
            "sourceSha256AtStart": source_digests,
            "commerceSourcesStable": source_stable,
            "assetRoot": str(asset_root) if asset_root is not None else None,
            "gitBranch": git_value(root, "rev-parse", "--abbrev-ref", "HEAD"),
            "browser": f"Google Chrome {version} via Playwright headless",
            "reproducibleCommand": command,
            "serverStarted": False,
            "routing": "context.route localhost origin to --root; missing=404; external=abort",
            "disabledSpAssertion": False,
        },
        "summary": {
            "status": "PASS" if source_stable and cases and total_passed and failed == 0 and errors == 0 else "FAIL",
            "cases": len(cases),
            "passed": passed,
            "failed": failed,
            "errors": errors,
            "assertions": total_passed + total_failed,
            "assertionsPassed": total_passed,
            "assertionsFailed": total_failed,
        },
        "cases": cases,
    }
    json_path = out / "commerce-browser.json"
    json_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    report_path = out / "browser-report.md"
    report_path.write_text(markdown_report(payload), encoding="utf-8")
    print(
        f"Result: {passed}/{len(cases)} cases passed; "
        f"{total_passed}/{total_passed + total_failed} assertions passed"
    )
    print(f"JSON: {json_path}")
    print(f"Report: {report_path}")
    return 0 if payload["summary"]["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
