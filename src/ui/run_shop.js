/**
 * run_shop.js - [Ver 15.3] 阶段纯卖商店与钉盘直购
 *
 * 玩家用局内累计的符文碎片 (game.runFragments) 购买：
 *   - 直购钉盘阵型 (board_layout)
 *   - 阶段特色钉板组件 (pinboard_module)
 *   - 特殊槽解锁/扩容 (slot_unlock / slot_count / slot_expand)
 *   - 阶段主动技能解锁 (skill_unlock)
 *   - 阶段符文 (rune) 与 R3 首访应急补给 (starter_boost)
 *
 * 绝对零 marble_pack / 抽卡券，彻底移除旧抽卡入口链接。
 */

import { CONFIG, RELIC_DB } from '../config.js';
import { getOnboardingGateState, isOnboardingActive } from './progressive_disclosure.js';
import { SHOP_ALLOWED_ATTR_TYPES, SHOP_RELIC_PRICE_BY_RARITY, COMBAT_POTION_CATALOG, commitFragmentSpend,
    REFORGE_TICKET_PRICE, runShelfCapacity, getTargetedMarblePrice, getRunShopRefreshPrice, readRunEconomy } from '../data/run_economy_config.js';
import { formatDisclosedOddsRows } from '../data/unified_loot_pool.js';
import { catalyzeCondensationWithFragments } from '../combat/ammo_refinement.js';
import { hasRelic } from '../relic_passives.js';
import { audio } from '../audio.js';
import { pxIconHtml, runShopItemIconSpec } from '../pixel/icon_html.js';
import { workshop_system } from './workshop_hud.js';
import { applyRunShopResourcePurchase } from '../workshop_flow.js';
import { addModuleComponentToInventory } from '../pinboard_modules.js';
import { showToast } from '../entities.js';
import { openInfoBubble } from './kit/info_bubble.js';
import { Z_INDEX, RARITY_TOKENS } from './kit/tokens.js';
import { RUN_SHELF_SIZE, getShelfCatalyst, isShelfItemUnlocked, containsTranscendent, availableShopRelic, getStageShopProfile, generateStageShopInventory, resolveMarblePackArtSpec } from '../data/stage_shop_catalog.js';
import { renderMerchantPortraitDataUrl, OFFICIAL_VESPER_PORTRAIT_SRC } from './merchant_ceremony.js';
import { getCampaignWorkshopLocation } from '../world_march/facility_workshop_bridge.js';
import { reconcileSettlementPurchases } from '../world_march/settlement_town_adapter.js';

const RUN_FRAGMENT_ICON = '<svg width="13" height="16" viewBox="0 0 16 20" aria-hidden="true"><path d="M8 1 15 7 10 19 3 15 1 7Z" fill="#926d33" stroke="#f4d484"/><path d="M8 1 10 8 3 15 1 7Z" fill="#ffe3a1"/></svg>';
const RUN_SHOP_STYLE_ID = 'alch-run-shop-styles';

const KIND_LABELS = Object.freeze({
    combat_potion: '药剂', targeted_marble: '定向珠', shop_relic: '遗物',
    reforge_ticket: '重铸', refinement_catalyst: '专精',
    board_layout: '阵型',
    pinboard_module: '钉板件',
    slot_unlock: '特殊槽',
    slot_count: '特殊槽',
    slot_expand: '特殊槽',
    skill_unlock: '技能',
    rune: '符文',
    grind_material_pack: '研磨料包',
    starter_boost: '补给',
});

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function countAffordable(items, fragments, market = null) {
    return (items || []).filter(it => isMerchantStock(it) && fragments >= marketItemPrice(it, market)).length;
}

// Always-on visits renew each round. Legacy visits keep their counter until the next arrival.
function hasFreeRefresh(game, marketContext) {
    return (game.runShopRefreshes || 0) === 0 && hasRelic(game, 'fate_reroll_token')
        && (!marketContext || marketContext.market.stock > 0);
}

function isStarterBoostVisit(game) {
    return !game.runShopStarterBoostClaimed && (game.round ?? game.runShopLastArrivalRound) === 3;
}

function getRunShopVisitKey(game) {
    if (game && typeof game.sys_isRunShopActive === 'function' && game.sys_isRunShopActive()) {
        return game.runShopLastArrivalRound || game.round || 0;
    }
    return game && game.round ? game.round : 0;
}

function isMerchantStock(item) {
    return item && !containsTranscendent(item) && item.kind !== 'marble_pack' && item.kind !== 'module'
        && item.kind !== 'campaign_market_receipt';
}

function shelfIcon(item) {
    const paths = {
        combat_potion: 'M9 3h6M10 3v6L4 18l2 3h12l2-3-6-9V3M8 14h8',
        targeted_marble: 'M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M11 12h2',
        shop_relic: 'M12 2 21 12 12 22 3 12ZM12 7l4 5-4 5-4-5Z',
        reforge_ticket: 'M3 4h18v6l-3 2 3 2v6H3v-6l3-2-3-2ZM12 8v8m-4-4h8',
        refinement_catalyst: 'M9 3h6m-5 0v7L4 20h16l-6-10V3M9 15h6',
    };
    if (!Object.hasOwn(paths, item.kind)) return pxIconHtml(runShopItemIconSpec(item), item.icon || '');
    return `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#f3d795" stroke-width="2"><path d="${paths[item.kind]}"/></svg>`;
}

function campaignMarketContext(game) {
    if (game?._runShopReason !== 'workshop_merchant') return null;
    const location = getCampaignWorkshopLocation(game);
    const access = location?.access?.merchant_shop;
    if (access?.locked && CONFIG.gameplay.runShopAlwaysAvailable !== false) return null;
    if (!access?.settlementId) return null;
    const market = location.session.tradeMarkets?.[access.settlementId];
    return market ? { ...location, access, market } : null;
}

function marketReceipt(inventory) {
    return inventory?.find(item => item?.kind === 'campaign_market_receipt');
}

function withMarketPurchase(inventory, itemId) {
    const receipt = marketReceipt(inventory);
    if (!receipt) return inventory;
    const purchaseId = `${receipt.marketId}:${itemId}`;
    return inventory.map(item => item === receipt
        ? { ...receipt, purchaseIds: [...new Set([...(receipt.purchaseIds || []), purchaseId])] }
        : item);
}

function marketItemPrice(item, context) {
    return context && item.price > 0 ? Math.ceil(item.price * context.access.priceMultiplier) : item.price;
}

function needsFirstShelf(game) {
    return isOnboardingActive(game) && game.round === 2
        && !game.onboardingRun.r2ShopCuratedDone && !game.runShopRefreshes;
}

function firstMerchantShelf(game) {
    const wall = wallState(game);
    const protection = wall.hp >= wall.max ? 'iron_ward_tonic' : 'vital_salve';
    const items = ['blade_elixir', protection].map(potionId => {
        const potion = COMBAT_POTION_CATALOG[potionId];
        return { kind: 'combat_potion', potionId, name: potion.name, desc: potion.desc,
            rarity: 'common', price: potion.price(game.round) };
    });
    items.push({ kind: 'targeted_marble', marbleType: 'damage', name: '定向珠 · 伤害',
        desc: '下一次研磨获得一枚伤害珠', rarity: 'common',
        price: getTargetedMarblePrice(game.runShopTargetedMarblesBoughtThisRound || 0) });
    return items;
}

function ensureInventoryForCurrentVisit(game, count, opening = false) {
    if (CONFIG.gameplay.runShopAlwaysAvailable !== false) {
        count = runShelfCapacity(game.round);
        game.sys_updateRunShopScheduleForRound?.();
    }
    const world = game?.campaignMarchEngine?.session ?? game?.campaignWorldSession;
    if (world) reconcileSettlementPurchases(world, game.runShopInventory);
    const context = campaignMarketContext(game);
    if (context) {
        let inventory = game.runShopInventory;
        let receipt = marketReceipt(inventory);
        if (receipt?.marketId !== context.access.settlementId) {
            inventory = context.market.shopInventory ? JSON.parse(JSON.stringify(context.market.shopInventory)) : [];
            receipt = marketReceipt(inventory);
        }
        const nextRound = CONFIG.gameplay.runShopAlwaysAvailable !== false && receipt?.round !== game.round;
        const isFirstVisit = !receipt || nextRound;
        if (!receipt) {
            receipt = { kind: 'campaign_market_receipt', marketId: context.access.settlementId,
                purchaseIds: [], deliveryCount: context.market.delivered || 0 };
        }
        receipt.round = game.round;
        let items = nextRound ? [] : (inventory || []).filter(it => isShelfItemUnlocked(game, it))
            .slice(0, Math.min(count, context.market.stock));
        if (isFirstVisit || (context.market.delivered || 0) > (receipt.deliveryCount || 0)) {
            const available = Math.min(count, context.market.stock) - items.length;
            if (available > 0) items.push(...generateStageShopInventory(game, available));
            receipt.deliveryCount = context.market.delivered || 0;
        }
        game.runShopInventory = [...items, receipt];
        game._runShopInventoryGeneratedForRound = getRunShopVisitKey(game);
        if (!Number.isInteger(game._runShopItemSequence)) game._runShopItemSequence = 0;
        for (const item of items) {
            if (!item.itemId) item.itemId = `shop-${getRunShopVisitKey(game)}-${++game._runShopItemSequence}`;
        }
        reconcileSettlementPurchases(context.session, game.runShopInventory);
        return;
    }
    if (Array.isArray(game.runShopInventory)) {
        game.runShopInventory = game.runShopInventory.filter(it => isShelfItemUnlocked(game, it)).slice(0, count);
    }
    const visitKey = getRunShopVisitKey(game);
    const curated = opening && needsFirstShelf(game);
    if (curated) {
        game.runShopInventory = firstMerchantShelf(game);
        game._runShopInventoryGeneratedForRound = visitKey;
        game.onboardingRun.r2ShopCuratedDone = true;
    }
    const alreadyGenerated = game._runShopInventoryGeneratedForRound === visitKey;
    if (!Array.isArray(game.runShopInventory) || (game.runShopInventory.length === 0 && !alreadyGenerated)) {
        game.runShopInventory = generateStageShopInventory(game, count);
        game._runShopInventoryGeneratedForRound = visitKey;
    }
    if (!Number.isInteger(game._runShopItemSequence)) game._runShopItemSequence = 0;
    (game.runShopInventory || []).forEach(item => {
        if (!item.itemId) {
            item.itemId = `shop-${visitKey}-${++game._runShopItemSequence}`;
        }
    });
    if (curated) game.sys_saveRunState?.({ economyPurchase: [
        'onboardingRun', 'runShopInventory', '_runShopInventoryGeneratedForRound', '_runShopItemSequence',
    ] });
}

function getDialogFocusable(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    return Array.from(container.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
        .filter(element => element && element.getAttribute('aria-hidden') !== 'true');
}

function isVisibleFocusTarget(target) {
    if (!target || target.isConnected === false) return false;
    return typeof target.getClientRects !== 'function' || target.getClientRects().length > 0;
}

function resolveOverlayCloseFocusTarget(target) {
    if (isVisibleFocusTarget(target)) return target;
    let scope = target?.parentElement || null;
    while (scope && scope !== document.body) {
        const fallback = getDialogFocusable(scope).find(isVisibleFocusTarget);
        if (fallback) return fallback;
        scope = scope.parentElement;
    }
    const activePhase = document.querySelector?.('.active-phase');
    return getDialogFocusable(activePhase).find(isVisibleFocusTarget) || null;
}

function restoreFocusAfterOverlayClose(game, target) {
    if (game._runShopSession?.active || game._relicOverlaySession?.active) return false;
    const focusTarget = resolveOverlayCloseFocusTarget(target);
    if (!focusTarget) return false;
    focusTarget.focus?.();
    return document.activeElement === focusTarget;
}

function trapDialogFocus(event, container, onEscape) {
    if (event.key === 'Escape') {
        event.preventDefault();
        onEscape();
        return;
    }
    if (event.key !== 'Tab') return;
    const focusable = getDialogFocusable(container);
    if (focusable.length === 0) {
        event.preventDefault();
        container.focus?.();
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === container)) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function ensureRunShopStyles() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    if (document.getElementById(RUN_SHOP_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = RUN_SHOP_STYLE_ID;
    style.textContent = `
        #run-shop-overlay {
            position: fixed;
            inset: 0;
            width: 100vw;
            height: 100dvh;
            max-height: 100dvh;
            z-index: ${Z_INDEX.RUN_SHOP || 2210};
            background: rgba(7, 6, 12, 0.90);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 12px) 12px max(12px, env(safe-area-inset-bottom, 0px)) 12px;
            box-sizing: border-box;
            overflow: hidden;
            font-family: var(--font-pixel, 'Fusion Pixel 12px Proportional SC', 'Microsoft YaHei', monospace);
            color: #f0f3f5;
        }
        .rs-shell {
            width: min(740px, 100%);
            height: min(680px, calc(100dvh - var(--pwa-safe-top, env(safe-area-inset-top, 0px)) - 24px));
            max-height: calc(100dvh - var(--pwa-safe-top, env(safe-area-inset-top, 0px)) - 24px);
            background: #10131c;
            border: 2px solid #a6823c;
            box-shadow: inset 1px 1px 0 #293142, inset -2px -2px 0 #07060c, 0 8px 0 #07060c;
            border-radius: 0 !important;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            box-sizing: border-box;
        }
        .rs-header {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 10px 12px;
            background: #0c0b14;
            border-bottom: 2px solid #544326;
        }
        .rs-portrait {
            width: 64px;
            height: 64px;
            flex: 0 0 64px;
            border: 2px solid #a6823c;
            background: #07060c;
            box-sizing: border-box;
            display: block;
            object-fit: contain;
        }
        .rs-head-meta {
            flex: 1 1 0;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .rs-head-top {
            display: flex;
            align-items: center;
            flex-wrap: nowrap;
            gap: 6px;
            min-width: 0;
        }
        .rs-title {
            font-size: 15px;
            font-weight: 900;
            color: #f3dfaa;
            letter-spacing: 0.02em;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
        }
        .rs-round-badge {
            padding: 1px 6px;
            font-size: 10px;
            font-weight: 800;
            color: #fde9a6;
            background: #291f0d;
            border: 1px solid #a6823c;
            border-radius: 0 !important;
            white-space: nowrap;
            flex-shrink: 0;
        }
        .rs-lore {
            font-size: 12px;
            color: #cbd3dc;
            line-height: 1.3;
            white-space: nowrap;
        }
        .rs-head-right {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .rs-shard-box {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 6px 10px;
            background: #291f0d;
            border: 2px solid #d4a644;
            color: #fde9a6;
            font-size: 12px;
            font-weight: 900;
            border-radius: 0 !important;
        }
        #run-shop-overlay:focus,
        #run-shop-overlay #run-shop-close-x:focus:not(:focus-visible) {
            outline: none !important;
        }
        #run-shop-overlay #run-shop-close-x:focus-visible {
            outline: 2px solid #efc75a !important;
            outline-offset: 2px;
        }
        #run-shop-overlay #run-shop-close-btn {
            border: 2px solid #ac8a4e !important;
            border-image: none !important;
            border-radius: 0 !important;
            background: linear-gradient(#393b40, #1c2029) !important;
            color: #ffe7b6 !important;
            box-shadow: inset 0 1px #65625b, inset 0 -3px #0b1017 !important;
        }
        .rs-close-x {
            min-width: 36px;
            min-height: 36px;
            background: #181d25;
            color: #f0f3f5;
            border: 2px solid #4a576c;
            border-radius: 0 !important;
            font-size: 14px;
            font-weight: 900;
            cursor: pointer;
        }
        .rs-body {
            flex: 1 1 0;
            min-height: 0;
            overflow-y: auto;
            overflow-x: hidden;
            -webkit-overflow-scrolling: touch;
            overscroll-behavior-y: contain;
            padding: calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 12px) 12px max(12px, env(safe-area-inset-bottom, 0px)) 12px;
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            grid-auto-rows: max-content;
            gap: 10px;
            align-content: start;
        }
        @media (max-width: 520px) {
            .rs-header {
                gap: 8px;
                padding: 8px 10px;
            }
            .rs-portrait {
                width: 48px;
                height: 48px;
                flex: 0 0 48px;
            }
            .rs-head-top {
                gap: 5px;
                flex-wrap: wrap;
            }
            .rs-title {
                font-size: 13px;
                white-space: normal;
            }
            .rs-round-badge {
                padding: 1px 4px;
                font-size: 10px;
            }
            .rs-head-right {
                gap: 5px;
            }
            .rs-shard-box {
                padding: 4px 7px;
                font-size: 11px;
                white-space: nowrap;
            }
            .rs-close-x {
                min-width: 30px;
                min-height: 30px;
                font-size: 13px;
            }
            .rs-body {
                grid-template-columns: 1fr;
            }
        }
        .rs-card-wrap {
            position: relative;
            display: flex;
            min-width: 0;
            align-items: stretch;
        }
        /* The shared pixel theme rounds these faces, including disabled controls. */
        #run-shop-overlay .rs-shell,
        #run-shop-overlay .rs-shell :is(.run-shop-item, .rs-info-btn, .rs-btn, .rs-close-x) {
            border-radius: 0 !important;
        }
        .run-shop-item {
            position: relative;
            flex: 1 1 auto;
            width: 100%;
            min-width: 0;
            min-height: 92px;
            padding: 10px 10px 12px 13px;
            text-align: left;
            color: #f0f3f5;
            background: #141923;
            border: 2px solid #3c4657;
            border-color: var(--rs-rarity-border, #3c4657);
            border-radius: 0 !important;
            box-shadow: inset 1px 1px 0 #293142, inset -2px -2px 0 #07060c, 0 2px 0 #07060c;
            cursor: pointer;
            opacity: 1 !important;
            display: block;
            box-sizing: border-box;
        }
        /* 左侧稀有度色条：买不起态也不擦除，保留“这件是史诗/传说”的记忆线索 */
        .run-shop-item::before {
            content: '';
            position: absolute;
            left: 0;
            top: 0;
            bottom: 0;
            width: 3px;
            background: var(--rs-rarity-border, #4a576c);
            pointer-events: none;
        }
        #run-shop-overlay .run-shop-item {
            border-color: var(--rs-rarity-border) !important;
            background: var(--ea-surface-2) !important;
            border-image: none !important;
            background-image: none !important;
            opacity: 1 !important;
            filter: none !important;
        }
        #run-shop-overlay .run-shop-item:hover:not(:disabled) {
            background-color: var(--ea-surface-3) !important;
        }
        .run-shop-item.is-unaffordable,
        .run-shop-item:disabled {
            background: #161b24 !important;
            color: #d4dae0 !important;
            /* 只改线型不改颜色：稀有度边框色（--rs-rarity-border）必须活到买不起态 */
            border-style: dashed !important;
            border-width: 2px !important;
            box-shadow: none !important;
            cursor: not-allowed !important;
            opacity: 1 !important;
        }
        .rs-card-stack {
            display: flex;
            flex-direction: column;
            gap: 6px;
            width: 100%;
            min-width: 0;
        }
        .rs-card-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            padding-right: 36px;
            min-height: 26px;
            flex-wrap: wrap;
        }
        .rs-card-left {
            display: inline-flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
            min-width: 0;
        }
        .rs-card-icon {
            font-size: 18px;
            line-height: 1;
            flex-shrink: 0;
        }
        .rs-kind-tag {
            padding: 1px 5px;
            font-size: 10px;
            font-weight: 800;
            background: #0a0d12;
            border: 1px solid #4a576c;
            color: #cbd3dc;
            white-space: nowrap;
        }
        .rs-rarity-tag {
            padding: 1px 5px;
            font-size: 12px;
            font-weight: 700;
            border-radius: 0;
            opacity: 1;
            border: 1px solid var(--rs-rarity-border);
            color: var(--ea-text-primary);
            white-space: nowrap;
            flex-shrink: 0;
        }
        .rs-price-tag {
            padding: 2px 6px;
            font-size: 11px;
            font-weight: 900;
            background: #291f0d;
            border: 1px solid #d4a644;
            color: #fde9a6;
            white-space: nowrap;
        }
        .rs-card-name {
            font-size: 14px;
            font-weight: 900;
            color: #f0e8d4;
            line-height: 1.25;
            overflow-wrap: anywhere;
        }
        .rs-card-summary {
            font: 500 13px/1.55 var(--ea-font-ui, "Microsoft YaHei", sans-serif);
            color: var(--ea-text-secondary, #cbd3dc);
            white-space: pre-line;
            overflow-wrap: anywhere;
        }
        .rs-deficit-badge {
            display: inline-block;
            align-self: flex-start;
            padding: 1px 6px;
            font-size: 10px;
            font-weight: 900;
            background: #2b1416;
            border: 1px solid #9e4b4b;
            color: #fca5a5;
        }
        #run-shop-overlay .rs-info-btn {
            position: absolute;
            top: 2px;
            right: 2px;
            width: 44px;
            height: 44px;
            padding: 0;
            background: transparent !important;
            border: 0 !important;
            box-shadow: none !important;
            cursor: pointer;
            z-index: 2;
            display: grid;
            place-items: center;
        }
        .rs-info-btn > span {
            width: 28px;
            height: 28px;
            background: #181d25;
            color: #f3dfaa;
            border: 1px solid #6e5529;
            border-radius: 0 !important;
            font-size: 16px;
            font-weight: 900;
            display: grid;
            place-items: center;
        }
        .rs-info-btn:hover > span, .rs-info-btn:focus-visible > span {
            border-color: #d4a644;
            background: #291f0d;
        }
        .rs-footer {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px;
            padding: 10px 12px;
            background: #0c0b14;
            border-top: 2px solid #544326;
        }
        .rs-footer-right {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-left: auto;
        }
        .rs-btn {
            min-height: 44px;
            padding: 0 14px;
            border-radius: 0 !important;
            font-family: inherit;
            font-size: 12px;
            font-weight: 900;
            cursor: pointer;
            opacity: 1 !important;
        }
        .rs-btn-secondary {
            background: #181d25;
            color: #f0e8d4;
            border: 2px solid #4a576c;
        }
        .rs-btn-primary {
            background: var(--alch-gold-face);
            color: #140d05;
            border: 2px solid #f7df9d;
        }
        .rs-btn:disabled {
            background: #161b24 !important;
            color: #d4dae0 !important;
            border: 2px dashed #4a576c !important;
            cursor: not-allowed !important;
            opacity: 1 !important;
        }
    `;
    document.head?.appendChild(style);
}

const STALL_QUOTES = {
    act1_early: '「旧刻板尚有余温。」',
    act1_mid: '「提灯照亮了竖井。」',
    act1_late: '「深层回声渐密。」',
    act2: '「灯芯还暖着。」',
    act3: '「余烬挡住了菌丝。」',
    act4: '「当心井底的磁暴。」',
    act5: '「最后一盏灯了。」',
};

function shelfEffect(item) {
    if (item.kind === 'reforge_ticket') return '下次研磨首颗必出新基底，可继承旧弹 55% 层数或熔炼为 60% 素材。';
    return item.desc || item.summary || '';
}

function openItemInfoBubble(item, anchorEl, game = null) {
    const items = [];
    const effect = shelfEffect(item);
    if (effect) items.push(effect);
    if (item.price > 0) items.push({ label: '售价', value: `${item.price} 局内碎片`, tone: 'gold' });
    else items.push({ label: '售价', value: '免费补给', tone: 'gold' });
    openInfoBubble(anchorEl, {
        title: item.name,
        badge: KIND_LABELS[item.kind] || '商品',
        items,
        game: game || globalThis.window?.game,
    });
    return true;
}

function wallState(game) {
    // Older runs use the live defense barrier instead of a separate wall HP pool.
    if (Number.isFinite(game.wallHp)) return { key: 'wallHp', hp: game.wallHp, max: game.wallMaxHp ?? game.maxWallHp ?? 5 };
    return { key: 'playerShield', hp: game.playerShield || 0, max: (game.ownedRelics || []).filter(id => id === 'guardian_barrier').length >= 2 ? 8 : 5 };
}

function catalystMatches(game, item) {
    const offer = getShelfCatalyst(game);
    return offer && offer.slot === item.slot && offer.attrKey === item.attrKey
        && offer.rank === item.rank && offer.cost === item.price;
}

// Prepare changes on clones so a rejected save never applies part of a paid upgrade.
function catalystPatch(game, item) {
    if (!catalystMatches(game, item)) return null;
    const base = game.workshopRun?.baseMagazine || game.ammoQueue;
    const recipe = structuredClone(base[item.slot]);
    const staged = { round: game.round, runFragments: item.price,
        runRefineCount: game.runRefineCount, runCondenseCount: game.runCondenseCount };
    if (!catalyzeCondensationWithFragments(staged, recipe, item.attrKey).ok || containsTranscendent(recipe)) return null;
    const patch = { runCondenseCount: staged.runCondenseCount, runRefineCount: staged.runRefineCount };
    const id = recipe._workshopOrigin?.id;
    for (const field of ['ammoQueue', '_chargedAmmoQueue', 'baseMagazine']) {
        const queue = field === 'baseMagazine' ? game.workshopRun?.baseMagazine : game[field];
        if (!Array.isArray(queue)) continue;
        const index = queue === base ? item.slot : queue.findIndex(r => id && r?._workshopOrigin?.id === id);
        if (index < 0) continue;
        const next = queue.slice();
        next[index] = { ...queue[index], _condensed: structuredClone(recipe._condensed),
            _refinementMastery: structuredClone(recipe._refinementMastery) };
        if (field === 'baseMagazine') patch.workshopRun = { ...game.workshopRun, baseMagazine: next };
        else patch[field] = next;
    }
    return patch;
}

function supplyPatch(game, item) {
    const round = game.round || 1;
    if (item.kind === 'combat_potion') {
        const potion = COMBAT_POTION_CATALOG[item.potionId];
        if (!potion?.price || item.price !== potion.price(round)) return null;
        const buffs = readRunEconomy(game)._runPreCombatBuffs;
        const bought = (game.runShopPotionsBoughtThisRound || 0) + 1;
        const patch = { runShopPotionsBoughtThisRound: bought, _runPreCombatBuffs: buffs };
        buffs.potionPurchasesThisRound = bought;
        buffs.damageMultBonus += potion.damageMultBonus || 0;
        buffs.shieldGrant += potion.shieldGrant || 0;
        if (potion.heal) {
            const wall = wallState(game);
            if (wall.hp >= wall.max) return null;
            patch[wall.key] = Math.min(wall.max, wall.hp + potion.heal);
        }
        return patch;
    }
    if (item.kind === 'reforge_ticket' && item.price === REFORGE_TICKET_PRICE) {
        return { reforgeTickets: (game.reforgeTickets || 0) + 1 };
    }
    if (item.kind === 'refinement_catalyst') return catalystPatch(game, item);
    if (item.kind === 'targeted_marble') {
        const bought = game.runShopTargetedMarblesBoughtThisRound || 0;
        if (!SHOP_ALLOWED_ATTR_TYPES.includes(item.marbleType) || item.price !== getTargetedMarblePrice(bought)) return null;
        const pack = { id: `targeted:${round}:${bought}`, name: item.name, source: 'grind_material_pack',
            packId: 'mixed', preservePackSize: true, marbleTypes: [item.marbleType], round };
        return { runShopTargetedMarblesBoughtThisRound: bought + 1,
            pendingWorkshopPacks: [...(game.pendingWorkshopPacks || []), pack] };
    }
    if (item.kind === 'shop_relic') {
        const relic = RELIC_DB.find(r => r.id === item.relicId);
        if (round < 2 || !availableShopRelic(game, relic) || item.price !== SHOP_RELIC_PRICE_BY_RARITY[relic.rarity]) return null;
        const patch = { ownedRelics: [...(game.ownedRelics || []), relic.id] };
        if (relic.effect === 'pink_peg_up') patch.pinkPegCount = (game.pinkPegCount || 0) + 3;
        if (relic.effect === 'permanent_size_up') patch.marbleSizeBonus = (game.marbleSizeBonus || 0) + (CONFIG.physics.maxMarbleSizeBonus || 1.6);
        if (relic.effect === 'flat_damage_up') patch.flatDamageBonus = (game.flatDamageBonus || 0) + (relic.flatDamageValue || 3);
        if (relic.effect === 'early_temp_shield') patch.playerShield = (game.playerShield || 0) + (relic.shieldValue || 5);
        return patch;
    }
    if (item.kind === 'grind_material_pack') {
        if (!Array.isArray(item.marbleTypes) || !item.marbleTypes.length) return null;
        const pack = { name: item.name, packDirection: item.packDirection, biasMarble: item.biasMarble,
            marbleTypes: item.marbleTypes.slice(), preservePackSize: true, round };
        return { pendingGrindMaterialPacks: [...(game.pendingGrindMaterialPacks || []), pack] };
    }
    if (item.kind === 'board_layout') {
        if (!item.layoutId || game.ownedBoardLayouts?.includes(item.layoutId)) return null;
        return { boardLayout: item.layoutId, ownedBoardLayouts: [...(game.ownedBoardLayouts || []), item.layoutId] };
    }
    if (item.kind === 'slot_expand') {
        const cfg = CONFIG.gameplay;
        const slots = game.unlockedModuleSlots || cfg.moduleDefaultSlots || 3;
        if (slots >= (cfg.moduleCols || 4) * (cfg.moduleRows || 3)) return null;
        return { unlockedModuleSlots: slots + 1 };
    }
    if (item.kind === 'slot_unlock') {
        const slots = game.unlockedSlots || ['multicast', 'skill_point'];
        if (!item.slotType || slots.includes(item.slotType)) return null;
        return { unlockedSlots: [...slots, item.slotType], _lastUnlockedSlotType: item.slotType,
            slotCount: Math.min(5, Math.max(game.slotCount || 2, Math.min(4, slots.length + 1))) };
    }
    if (item.kind === 'slot_count' && !(game.slotCount >= 5)) return { slotCount: (game.slotCount || 2) + 1 };
    if (item.kind === 'pinboard_module') {
        const ownedModuleComponents = addModuleComponentToInventory(game.ownedModuleComponents, item.moduleId);
        if (ownedModuleComponents.length <= (game.ownedModuleComponents?.length || 0)) return null;
        return { ownedModuleComponents };
    }
    if (item.kind === 'skill_unlock' && item.skillId && !game.purchasedSkillIds?.includes(item.skillId)) {
        return { purchasedSkillIds: [...(game.purchasedSkillIds || []), item.skillId] };
    }
    return null;
}

export function refreshRunShelf(game) {
    const market = campaignMarketContext(game);
    if (market && (market.access.locked || market.market.stock < 1)) return false;
    const refreshes = game.runShopRefreshes || 0;
    const price = hasFreeRefresh(game, market) ? 0 : getRunShopRefreshPrice(refreshes);
    if ((game.runFragments || 0) < price) return false;
    const count = market ? Math.min(market.market.stock, RUN_SHELF_SIZE) : RUN_SHELF_SIZE;
    const inventory = generateStageShopInventory(game, count);
    let sequence = game._runShopItemSequence || 0;
    const visit = getRunShopVisitKey(game);
    for (const item of inventory) item.itemId = `shop-${visit}-${++sequence}`;
    const receipt = marketReceipt(game.runShopInventory);
    if (receipt && market) inventory.push(receipt);
    if (!commitFragmentSpend(game, price, { runShopInventory: inventory, runShopRefreshes: refreshes + 1,
        _runShopInventoryGeneratedForRound: visit, _runShopItemSequence: sequence })) return false;
    if (market) reconcileSettlementPurchases(market.session, inventory);
    return true;
}

export const run_shop = {
    ...workshop_system,
    /**
     * 打开局内商店
     * @param {Function} onClose - 关闭后的回调
     * @param {object} [options]
     */
    ui_showRunShop(onClose, options = {}) {
        if (getOnboardingGateState(this, 'merchant_shop') !== 'unlocked') return false;
        const cfg = CONFIG.gameplay || {};
        const requestedReason = options.reason || this._runShopReason || 'manual';
        this._runShopReason = requestedReason;
        const location = requestedReason === 'workshop_merchant' ? getCampaignWorkshopLocation(this) : null;
        if (location?.access.merchant_shop.locked && CONFIG.gameplay.runShopAlwaysAvailable === false) {
            window.showToast?.('此处没有可交易的城镇补给');
            return false;
        }
        ensureRunShopStyles();
        ensureInventoryForCurrentVisit(this, cfg.runShopItemsPerOffer || 6, true);
        this._runShopOpenedRound = this.round || 0;

        let overlay = document.getElementById('run-shop-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'run-shop-overlay';
            document.body.appendChild(overlay);
        }
        if (this._runShopSession?.active) {
            if (typeof options.onDepart === 'function') {
                this._runShopSession.onDepart = options.onDepart;
            }
            this.ui_renderRunShop();
            overlay.focus?.({ preventScroll: true });
            return false;
        }
        if (typeof this.input_cancelActiveInteraction === 'function') {
            this.input_cancelActiveInteraction(null, { reason: 'overlay:run_shop' });
        }
        this._runShopReason = requestedReason;

        const sessionId = `run-shop:${this._runLifecycleEpoch || 0}:${this.round || 1}:${Date.now()}`;
        const session = {
            id: sessionId,
            active: true,
            onClose: typeof onClose === 'function' ? onClose : null,
            onDepart: typeof options.onDepart === 'function' ? options.onDepart : null,
            reason: this._runShopReason,
            previousFocus: options.returnFocus || document.activeElement || null,
            pauseToken: null,
        };
        if (typeof this.sys_acquirePauseLease === 'function') {
            session.pauseToken = this.sys_acquirePauseLease(sessionId);
        }
        session.keydownHandler = event => trapDialogFocus(event, overlay, () => this.ui_hideRunShop({ reason: 'escape', sessionId }));
        overlay.addEventListener('keydown', session.keydownHandler);
        this._runShopSession = session;
        this._runShopPauseLeaseToken = session.pauseToken;
        this._runShopOnClose = session.onClose;

        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'run-shop-dialog-title');
        overlay.tabIndex = -1;
        overlay.style.display = 'flex';
        this.ui_renderRunShop();
        overlay.focus?.({ preventScroll: true });
        return true;
    },

    ui_offerRunShop(onClose, reason = 'interval') {
        if (getOnboardingGateState(this, 'merchant_shop') !== 'unlocked') {
            onClose?.();
            return false;
        }
        const cfg = CONFIG.gameplay || {};
        this._runShopReason = reason;
        ensureInventoryForCurrentVisit(this, cfg.runShopItemsPerOffer || 6);
        this._runShopOpenedRound = this.round || 0;
        this._runShopReason = reason;

        const fragments = this.runFragments || 0;
        const marketContext = campaignMarketContext(this);
        const affordableCount = this.ui_countAffordableRunShopItems();
        const profile = getStageShopProfile(this.round || 1, this.chapter);

        let overlay = document.getElementById('run-shop-offer-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'run-shop-offer-overlay';
            overlay.style.cssText = `
                position: fixed; inset: 0; z-index: ${Z_INDEX.RUN_SHOP_OFFER || 2200};
                background: rgba(7, 6, 12, 0.82);
                display: flex; align-items: center; justify-content: center;
                padding: 16px; box-sizing: border-box;
                font-family: var(--font-pixel, 'Fusion Pixel 12px Proportional SC', 'Microsoft YaHei', monospace);
                color: #f0f3f5;
            `;
            document.body.appendChild(overlay);
        }
        const reasonText = reason === 'boss'
            ? '首领余波未散，提灯拾荒商带来了稀有蓝图与秘宝。'
            : `${profile.loreQuote}`;
        const openDisabled = affordableCount <= 0 && !hasFreeRefresh(this, marketContext)
            && !(isOnboardingActive(this) && this.round === 2);
        const openDisabledReason = openDisabled ? '当前没有买得起的商品' : '';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'run-shop-offer-title');
        overlay.tabIndex = -1;
        overlay.innerHTML = `
            <div style="width:min(420px, 100%);background:#10131c;border:2px solid #a6823c;border-radius:0;padding:16px;box-shadow:inset 1px 1px 0 #293142, inset -2px -2px 0 #07060c, 0 6px 0 #07060c;">
                <div id="run-shop-offer-title" style="font-size:16px;font-weight:900;color:#f3dfaa;margin-bottom:6px;">${escapeHtml(profile.stallName)}</div>
                <div style="font-size:12px;color:#cbd3dc;line-height:1.5;margin-bottom:12px;">${escapeHtml(reasonText)}</div>
                <div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:14px;padding:8px;background:#0a0d12;border:1px solid #3c4657;">
                    <span>持有 <b style="color:#fde9a6;">${fragments} ${RUN_FRAGMENT_ICON}</b></span>
                    <span>可购买 <b style="color:${affordableCount > 0 ? '#f5d98a' : '#fca5a5'};">${affordableCount}</b> 件</span>
                </div>
                <div style="display:flex;gap:8px;justify-content:flex-end;">
                    <button id="run-shop-offer-skip" type="button" style="min-height:44px;padding:0 14px;background:#181d25;color:#f0e8d4;border:2px solid #4a576c;border-radius:0;cursor:pointer;font-weight:800;">继续</button>
                    <button id="run-shop-offer-open" type="button" ${openDisabled ? 'disabled' : ''} aria-disabled="${openDisabled ? 'true' : 'false'}" title="${escapeHtml(openDisabledReason || '进入商摊')}" aria-label="${escapeHtml(openDisabledReason || '进入商摊')}" style="min-height:44px;padding:0 14px;background:${openDisabled ? '#161b24' : '#d4a644'};color:${openDisabled ? '#d4dae0' : '#07060c'};border:2px ${openDisabled ? 'dashed #4a576c' : 'solid #f4c856'};border-radius:0;cursor:${openDisabled ? 'not-allowed' : 'pointer'};font-weight:900;opacity:1;">${escapeHtml(openDisabledReason || '进入商摊')}</button>
                </div>
            </div>
        `;
        overlay.style.display = 'flex';
        let settled = false;
        const closeOffer = () => {
            if (settled) return false;
            settled = true;
            overlay.style.display = 'none';
            if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
            return true;
        };
        const skipBtn = overlay.querySelector('#run-shop-offer-skip');
        if (skipBtn) {
            skipBtn.addEventListener('click', () => {
                if (settled) return;
            if (CONFIG.gameplay.runShopAlwaysAvailable === false) {
                this.runShopInventory = [];
                this._runShopInventoryGeneratedForRound = 0;
            }
                closeOffer();
                if (typeof onClose === 'function') onClose();
            });
        }
        const openBtn = overlay.querySelector('#run-shop-offer-open');
        if (openBtn && !openDisabled) {
            openBtn.addEventListener('click', () => {
                if (settled) return;
                closeOffer();
                this.ui_showRunShop(onClose, { reason });
            });
        }
        (skipBtn || openBtn || overlay).focus?.();
    },

    ui_countAffordableRunShopItems() {
        const market = campaignMarketContext(this);
        const wall = wallState(this);
        const stock = needsFirstShelf(this) ? firstMerchantShelf(this) : this.runShopInventory || [];
        const items = stock.filter(item => isShelfItemUnlocked(this, item)
            && (item.potionId !== 'vital_salve' || wall.hp < wall.max)
            && (item.kind !== 'refinement_catalyst' || catalystMatches(this, item)));
        return countAffordable(items, this.runFragments || 0, market);
    },

    ui_hasAffordableRunShopItem() {
        const cfg = CONFIG.gameplay || {};
        ensureInventoryForCurrentVisit(this, cfg.runShopItemsPerOffer || 6);
        return this.ui_countAffordableRunShopItems() > 0;
    },

    ui_hideRunShop(options = {}) {
        const overlay = document.getElementById('run-shop-overlay');
        const session = this._runShopSession;
        if (!session?.active) return false;
        if (options.sessionId && options.sessionId !== session.id) return false;
        session.active = false;
        if (overlay) overlay.style.display = 'none';
        if (overlay && session.keydownHandler) {
            overlay.removeEventListener('keydown', session.keydownHandler);
        }
        const pauseToken = session.pauseToken;
        session.pauseToken = null;
        this._runShopPauseLeaseToken = null;
        const cb = session.onClose;
        session.onClose = null;
        if (this._runShopSession === session) this._runShopSession = null;
        this._runShopOnClose = null;
        if (pauseToken && typeof this.sys_releasePauseLease === 'function') {
            this.sys_releasePauseLease(pauseToken);
        }
        try {
            if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
            if (options.invokeOnClose !== false && typeof cb === 'function') cb();
        } finally {
            if (options.restoreFocus !== false) {
                restoreFocusAfterOverlayClose(this, session.previousFocus);
            }
        }
        return true;
    },

    ui_renderRunShop() {
        const overlay = document.getElementById('run-shop-overlay');
        if (!overlay) return;
        const session = this._runShopSession;
        const sessionId = session?.active ? session.id : null;
        if (!sessionId) return;

        const activeElement = document.activeElement;
        const restoreFocusAfterRender = !!(activeElement
            && typeof overlay.contains === 'function'
            && overlay.contains(activeElement));
        const focusedItemId = restoreFocusAfterRender ? activeElement.dataset?.itemId || null : null;
        const focusedControlId = restoreFocusAfterRender ? activeElement.id || null : null;

        const cfg = CONFIG.gameplay || {};
        const round = Math.max(1, Math.floor(Number(this.round) || 1));
        const profile = getStageShopProfile(round, this.chapter);
        const inventory = Array.isArray(this.runShopInventory) ? this.runShopInventory : [];
        const marketContext = campaignMarketContext(this);
        const fragments = this.runFragments || 0;
        const refreshes = this.runShopRefreshes || 0;
        const freeRefresh = hasFreeRefresh(this, marketContext);
        const refreshCost = freeRefresh ? 0 : getRunShopRefreshPrice(refreshes);
        const portraitFallbackUrl = renderMerchantPortraitDataUrl(84);

        const odds = formatDisclosedOddsRows(this).map(row =>
            '<span>' + escapeHtml(row.label + ' ' + row.pctText) + '</span>').join('');
        const itemsHtml = inventory.map((it, i) => {
            if (!isShelfItemUnlocked(this, it)) return '';
            const unavailable = it.kind === 'refinement_catalyst' && !catalystMatches(this, it);
            const price = marketItemPrice(it, marketContext);
            it = { ...it, price };
            const wall = wallState(this);
            const full = it.potionId === 'vital_salve' && wall.hp >= wall.max;
            const canAfford = !unavailable && !full && fragments >= it.price;
            const rarityTok = RARITY_TOKENS[it.rarity] || RARITY_TOKENS.common;
            const rarityLabel = it.rarityLabel || rarityTok.label;
            const kindLabel = KIND_LABELS[it.kind] || '奇珍';
            // 部分商品的 summary 是目录短签，完整机制和消耗条件在 desc 中。
            const effectText = shelfEffect(it);
            const isFree = (it.price || 0) <= 0;
            const priceLabel = isFree ? '免费' : `${it.price} 局内碎片`;
            const priceHtml = isFree ? '免费' : `${it.price} ${RUN_FRAGMENT_ICON}`;
            const deficit = Math.max(0, it.price - fragments);
            const deficitLabel = unavailable ? '暂无匹配专精' : full ? '防线已满' : canAfford ? '' : `还差 ${deficit} 碎片`;
            // 稀有度色由 CSS 变量承载：买不起态的 dashed 只改线型，不覆盖颜色
            const borderStyle = `--rs-rarity-border:${rarityTok.border};`;
            const nameStyle = it.rarity && it.rarity !== 'common' ? ` style="color:${rarityTok.hi};"` : '';
            const rarityBadge = `<span class="rs-rarity-tag" data-rarity="${escapeHtml(it.rarity || 'common')}" style="color:var(--ea-text-primary);border-color:${rarityTok.border};background:${rarityTok.bg};">${escapeHtml(rarityLabel)}</span>`;

            const packIconHtml = it.kind === 'grind_material_pack'
                ? (() => {
                    const art = resolveMarblePackArtSpec(it);
                    return `<img src="${art.imgSrc}" alt="${escapeHtml(it.name)}" width="24" height="30" style="width:24px;height:30px;object-fit:cover;border-radius:0;border:1px solid ${art.border};image-rendering:pixelated;" />`;
                })()
                : shelfIcon(it);

            return `<div class="rs-card-wrap">
                <button type="button" data-item-id="${escapeHtml(it.itemId)}" data-item-idx="${i}" class="run-shop-item${canAfford ? '' : ' is-unaffordable'}" ${canAfford ? '' : 'disabled'} aria-disabled="${canAfford ? 'false' : 'true'}" title="${escapeHtml(`${rarityLabel}·${canAfford ? `购买 ${it.name}` : deficitLabel}`)}" aria-describedby="rs-effect-${i}" aria-label="${escapeHtml(`${rarityLabel}·${it.name}，${priceLabel}${deficitLabel ? `，${deficitLabel}` : ''}`)}" style="${borderStyle}">
                    <span class="rs-card-stack">
                        <span class="rs-card-top">
                            <span class="rs-card-left">
                                <span class="rs-card-icon">${packIconHtml}</span>
                                <span class="rs-kind-tag">${escapeHtml(kindLabel)}</span>
                                ${rarityBadge}
                            </span>
                            <span class="rs-price-tag${isFree ? ' is-free' : ''}">${canAfford ? '购买 · ' : ''}${priceHtml}</span>
                        </span>
                        <span class="rs-card-name"${nameStyle}>${escapeHtml(it.name)}</span>
                        <span class="rs-card-summary" id="rs-effect-${i}">${escapeHtml(effectText)}</span>
                        ${deficitLabel ? `<span class="rs-deficit-badge">${escapeHtml(deficitLabel)}</span>` : ''}
                    </span>
                </button>
                <button type="button" class="rs-info-btn" data-info-idx="${i}" aria-label="${escapeHtml(`查看 ${it.name} 详情`)}" title="查看详情"><span aria-hidden="true">ⓘ</span></button>
            </div>`;
        }).join('');

        const canRefresh = fragments >= refreshCost && (!marketContext || marketContext.market.stock > 0);
        let refreshText = freeRefresh ? '免费刷新（0 碎片）' : `刷新货架 · ${refreshCost} 碎片`;
        if (marketContext && marketContext.market.stock <= 0) refreshText = '本次库存已售罄';
        else if (!canRefresh) refreshText += ` · 差 ${refreshCost - fragments}`;

        const hasDepart = typeof session.onDepart === 'function';

        overlay.innerHTML = `
            <div class="rs-shell">
                <header class="rs-header">
                    <img class="rs-portrait" src="${OFFICIAL_VESPER_PORTRAIT_SRC}" data-fallback-src="${portraitFallbackUrl}" onerror="this.onerror=null;this.src=this.dataset.fallbackSrc" alt="提灯拾荒商" width="64" height="64" style="object-fit:cover;" />
                    <div class="rs-head-meta">
                        <div class="rs-head-top">
                            <div id="run-shop-dialog-title" class="rs-title">${escapeHtml(profile.stallName)}</div>
                            <span class="rs-round-badge">第 ${round} 回合</span>
                        </div>
                        <div class="rs-lore" title="${escapeHtml(profile.loreQuote)}">${STALL_QUOTES[profile.id] || '「提灯还亮着。」'}</div>
                    </div>
                    <div class="rs-head-right">
                        <div class="rs-shard-box">持有 <span class="alch-lcd">${fragments}</span> ${RUN_FRAGMENT_ICON}</div>
                        <button id="run-shop-close-x" type="button" class="rs-close-x" aria-label="关闭商摊">✕</button>
                    </div>
                </header>
                <div class="rs-odds"><strong>概率公示 · 基础掉落</strong>${odds}</div>
                <div class="alch-scroll-list rs-body">
                    ${marketContext ? `<div>库存 ${marketContext.market.stock} · ${marketContext.access.tradeIsolated ? '商路中断' : '商路畅通'}</div>` : ''}
                    ${itemsHtml || (marketContext && marketContext.market.stock === 0
                        ? '<div style="color:#a9b2bc;font-size:12px;">货架已售罄，等待商队送达。</div>'
                        : '<div style="color:#a9b2bc;font-size:12px;">货架已售罄，可刷新或离开商摊。</div>')}
                </div>
                <footer class="rs-footer">
                    <button id="run-shop-refresh-btn" type="button" class="rs-btn rs-btn-secondary" ${canRefresh ? '' : 'disabled'} aria-disabled="${canRefresh ? 'false' : 'true'}">${refreshText}</button>
                    <div class="rs-footer-right">
                        ${hasDepart ? '<button id="run-shop-depart-btn" type="button" class="rs-btn rs-btn-primary">满载出战</button>' : ''}
                        <button id="run-shop-close-btn" type="button" class="rs-btn rs-btn-secondary">${session.reason === 'workshop_merchant' ? '← 返回炼金桌' : '离开商摊'}</button>
                    </div>
                </footer>
            </div>
        `;

        overlay.querySelectorAll('.run-shop-item').forEach(el => {
            el.addEventListener('click', () => {
                this.ui_buyRunShopItem(el.dataset.itemId, sessionId);
            });
        });

        overlay.querySelectorAll('.rs-info-btn').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const idx = Number(btn.dataset.infoIdx);
                const original = inventory[idx];
                const item = original && { ...original, price: marketItemPrice(original, marketContext) };
                if (item) openItemInfoBubble(item, btn);
            });
        });

        const refreshBtn = overlay.querySelector('#run-shop-refresh-btn');
        if (refreshBtn && canRefresh) {
            refreshBtn.addEventListener('click', () => {
                if (!this._runShopSession?.active || this._runShopSession.id !== sessionId) return;
                if ((this.runShopRefreshes || 0) !== refreshes) return;
                if ((this.runFragments || 0) < refreshCost) {
                    if (window.showToast) window.showToast('碎片不足');
                    return;
                }
                if (!refreshRunShelf(this)) {
                    try { showToast('刷新未保存，碎片未扣除'); } catch (_) {}
                    return;
                }
                audio.playShopPurchase?.('refresh');
                this.ui_updateMetaCurrency?.();
                this.ui_renderRunShop();
            });
        }

        const departBtn = overlay.querySelector('#run-shop-depart-btn');
        if (departBtn && hasDepart) {
            departBtn.addEventListener('click', () => {
                const onDepart = session.onDepart;
                this.ui_hideRunShop({ sessionId, restoreFocus: false, invokeOnClose: false });
                if (typeof onDepart === 'function') onDepart();
            });
        }

        const handleClose = () => {
            if (typeof this.sys_isRunShopActive !== 'function' || !this.sys_isRunShopActive()) {
                this.runShopInventory = [];
                this._runShopInventoryGeneratedForRound = 0;
            }
            this.ui_hideRunShop({ sessionId });
        };

        overlay.querySelector('#run-shop-close-btn')?.addEventListener('click', handleClose);
        overlay.querySelector('#run-shop-close-x')?.addEventListener('click', handleClose);

        if (restoreFocusAfterRender) {
            let nextFocus = null;
            if (focusedItemId) {
                nextFocus = Array.from(overlay.querySelectorAll('[data-item-id]'))
                    .find(element => element.dataset?.itemId === focusedItemId) || null;
            }
            if (!nextFocus && focusedControlId) {
                nextFocus = overlay.querySelector(`#${focusedControlId}`);
            }
            (nextFocus || getDialogFocusable(overlay)[0] || overlay).focus?.();
        }
    },

    _ui_buyRunShopResource(item, index, inventory) {
        if (!isShelfItemUnlocked(this, item)) return false;
        const starter = item.kind === 'starter_boost';
        if (starter && !isStarterBoostVisit(this)) return false;
        const cfg = CONFIG.gameplay || {};
        const offer = starter ? {
            id: 'run-shop:starter-boost',
            type: 'run_shop_starter_boost',
            shield: cfg.runShopStarterBoostShield || 2,
            damage: cfg.runShopStarterBoostFlatDamage || 1,
            damageRounds: cfg.runShopStarterBoostDamageRounds || 2,
            fragments: cfg.runShopStarterBoostFragments || 12,
        } : {
            id: `run-shop:rune:${item.itemId}`,
            type: 'run_shop_rune_purchase',
            runeId: item.runeId,
        };
        const operation = {
            ...offer,
            itemId: item.itemId,
            price: item.price,
            visit: getRunShopVisitKey(this),
            itemSequence: this._runShopItemSequence || 0,
            inventoryAfter: withMarketPurchase(inventory.filter((_, itemIndex) => itemIndex !== index), item.itemId),
        };
        this._runShopPurchaseInFlight = item.itemId;
        let result;
        const retryableReasons = new Set(['missing', 'checkpoint_missing', 'checkpoint_funds', 'checkpoint_mismatch']);
        try {
            result = this.sys_commitWorkshopPurchase?.(operation);
            if (!result?.ok && retryableReasons.has(result?.reason)
                && this.sys_getRunSavePoint?.() && this.sys_saveRunState?.() === true) {
                result = this.sys_commitWorkshopPurchase?.(operation);
            }
        } catch (error) {
            console.error('[RunShop] 商店购买记录写入失败:', error);
        } finally {
            this._runShopPurchaseInFlight = null;
        }
        let directFallback = false;
        if (!result?.ok) {
            if (retryableReasons.has(result?.reason) && this._runId && !this.gameOver && (this.runFragments || 0) >= item.price) {
                directFallback = true;
            } else {
                const message = result?.reason === 'checkpoint_funds'
                    ? '本回合新得的碎片尚未保存，请在回合结束后购买。'
                    : '购买未保存，碎片和商品仍在，可重试。';
                window.showToast?.(message);
                return false;
            }
        }
        const hadGridSpaceBefore = !starter
            && Array.isArray(this.runeGrid)
            && this.runeGrid.slice(0, 9).some(cell => !cell);
        applyRunShopResourcePurchase(this, operation);
        const marketContext = campaignMarketContext(this);
        if (marketContext) reconcileSettlementPurchases(marketContext.session, this.runShopInventory);
        if (directFallback && typeof this.sys_saveRunState === 'function') {
            this.sys_saveRunState();
        }
        audio.playShopPurchase?.(item.kind);
        this.ui_updateMetaCurrency?.();
        this.ui_updateRuneCountDisplay?.();
        this.ui_updateShieldPill?.();
        if (!starter) {
            if (typeof this.ui_updateRuneGrid === 'function') this.ui_updateRuneGrid();
            if (typeof this._ui_updateRuneInventoryDisplay === 'function') this._ui_updateRuneInventoryDisplay();
            if (this.phase === 'gathering') this.ui_showModuleEditorEntry?.();
        }
        showToast(starter
            ? `首访援助：防线屏障 +${offer.shield} / 伤害 +${offer.damage}（${offer.damageRounds} 回合） / 碎片 +${offer.fragments}`
            : (hadGridSpaceBefore
                ? `获得符文「${item.name}」并已装配到符文盘`
                : `获得符文「${item.name}」，已收入符文背包`));
        this.ui_renderRunShop();
        return true;
    },

    ui_buyRunShopItem(itemRef, sessionId = null) {
        const activeSession = this._runShopSession;
        if (!activeSession?.active || (sessionId && sessionId !== activeSession.id)) return false;
        const inventory = Array.isArray(this.runShopInventory) ? this.runShopInventory : [];
        const idx = typeof itemRef === 'string'
            ? inventory.findIndex(item => item?.itemId === itemRef)
            : Number(itemRef);
        const it = inventory[idx];
        if (!isShelfItemUnlocked(this, it) || it._sold || this._runShopPurchaseInFlight) return false;
        const marketContext = campaignMarketContext(this);
        if (marketContext && (marketContext.access.locked || marketContext.market.stock <= 0)) return false;
        const price = marketItemPrice(it, marketContext);
        if ((this.runFragments || 0) < price) {
            if (window.showToast) window.showToast('碎片不足');
            return false;
        }
        if (it.kind === 'starter_boost' || it.kind === 'rune') {
            return this._ui_buyRunShopResource({ ...it, price }, idx, inventory);
        }
        const patch = supplyPatch(this, it);
        if (!patch) return false;
        patch.runShopInventory = withMarketPurchase(inventory.filter((_, i) => i !== idx), it.itemId);
        if (!commitFragmentSpend(this, price, patch)) {
            window.showToast?.('购买未保存，碎片未扣除');
            return false;
        }
        if (marketContext) reconcileSettlementPurchases(marketContext.session, this.runShopInventory);
        if (it.kind === 'shop_relic' || it.kind === 'skill_unlock') this.combat_recomputeActiveSkills?.();
        if (it.kind === 'targeted_marble') this.workshop_publishAvailability?.();
        if (this.phase === 'gathering') {
            if (it.kind === 'board_layout' || it.kind === 'slot_expand') this.phase_gathering_initPachinko?.(false);
            if (it.kind === 'pinboard_module' || it.kind === 'slot_expand') this.ui_showModuleEditorEntry?.();
        }
        audio.playShopPurchase?.(it.kind);
        window.showToast?.(`已购入「${it.name}」`);
        this.ui_updateMetaCurrency?.();
        this.ui_renderRunShop();
        return true;
    },

    ui_updateRunShopScheduleUI() {
        const dock = document.getElementById('run-shop-status-dock');
        if (!dock) return;

        const visiblePhase = this.phase === 'gathering' || this.phase === 'combat';
        const state = typeof this.sys_getRunShopScheduleState === 'function'
            ? this.sys_getRunShopScheduleState()
            : null;
        if (!visiblePhase || !state || state.hidden || getOnboardingGateState(this, 'merchant_shop') !== 'unlocked') {
            dock.classList.remove('is-gathering-top');
            dock.classList.remove('is-combat-top');
            dock.style.display = 'none';
            return;
        }

        const titleEl = document.getElementById('run-shop-status-title');
        const detailEl = document.getElementById('run-shop-status-detail');
        const fillEl = document.getElementById('run-shop-status-fill');
        const btn = document.getElementById('run-shop-status-open');
        const pct = Math.max(0, Math.min(100, Math.round((state.progress || 0) * 100)));

        dock.style.display = 'flex';
        dock.classList.toggle('is-gathering-top', this.phase === 'gathering');
        dock.classList.toggle('is-combat-top', this.phase === 'combat');
        dock.classList.toggle('is-active', !!state.isActive);
        if (fillEl) fillEl.style.width = `${pct}%`;

        if (state.isActive) {
            const remaining = state.remainingRounds || 1;
            if (titleEl) titleEl.textContent = '拾荒商已到访';
            if (detailEl) detailEl.textContent = CONFIG.gameplay.runShopAlwaysAvailable !== false ? `每轮补货 · ${this.runFragments || 0} 碎片` : remaining <= 1 ? '本回合结束后离开' : `至第 ${state.activeUntilRound} 回合结束`;
            if (btn) {
                btn.style.display = 'inline-flex';
                btn.disabled = false;
            }
        } else {
            if (titleEl) titleEl.textContent = `拾荒商 ${state.roundsUntilArrival} 回合后到`;
            if (detailEl) detailEl.textContent = `第 ${state.nextRound} 回合到访`;
            if (btn) {
                btn.style.display = 'none';
                btn.disabled = true;
            }
        }

        if (btn && btn.dataset.runShopBound !== 'true') {
            btn.dataset.runShopBound = 'true';
            btn.addEventListener('click', () => {
                if (typeof this.sys_isRunShopActive === 'function' && !this.sys_isRunShopActive()) return;
                this.ui_showRunShop(null, { reason: 'status_dock' });
            });
        }
    },
};
