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

import { CONFIG } from '../config.js';
import { hasRelic } from '../relic_passives.js';
import { audio } from '../audio.js';
import { pxIconHtml, runShopItemIconSpec } from '../pixel/icon_html.js';
import { workshop_system } from './workshop_hud.js';
import { applyRunShopResourcePurchase } from '../workshop_flow.js';
import { addModuleComponentToInventory } from '../pinboard_modules.js';
import { showToast } from '../entities.js';
import { openInfoBubble } from './kit/info_bubble.js';
import { Z_INDEX, RARITY_TOKENS } from './kit/tokens.js';
import { getStageShopProfile, generateStageShopInventory, resolveMarblePackArtSpec } from '../data/stage_shop_catalog.js';
import { renderMerchantPortraitDataUrl, OFFICIAL_VESPER_PORTRAIT_SRC } from './merchant_ceremony.js';
import { getCampaignWorkshopLocation } from '../world_march/facility_workshop_bridge.js';
import { reconcileSettlementPurchases } from '../world_march/settlement_town_adapter.js';

const RUN_FRAGMENT_ICON = '<span data-px-icon="shard:fire">🔮</span>';
const RUN_SHOP_STYLE_ID = 'alch-run-shop-styles';

const KIND_LABELS = Object.freeze({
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

// A visit can span multiple rounds. Only sys_activateRunShopVisit resets this counter.
function hasFreeRefresh(game, marketContext) {
    return (game.runShopRefreshes || 0) === 0 && hasRelic(game, 'fate_reroll_token')
        && (!marketContext || marketContext.market.stock > 0);
}

function isStarterBoostVisit(game) {
    const cfg = CONFIG.gameplay || {};
    const firstRound = cfg.runShopFirstOfferRound || 3;
    return !!game && !game.runShopStarterBoostClaimed && (game.runShopLastArrivalRound || 0) === firstRound;
}

function getRunShopVisitKey(game) {
    if (game && typeof game.sys_isRunShopActive === 'function' && game.sys_isRunShopActive()) {
        return game.runShopLastArrivalRound || game.round || 0;
    }
    return game && game.round ? game.round : 0;
}

function isMerchantStock(item) {
    return item && item.kind !== 'marble_pack' && item.kind !== 'module'
        && item.kind !== 'campaign_market_receipt';
}

function campaignMarketContext(game) {
    if (game?._runShopReason !== 'workshop_merchant') return null;
    const location = getCampaignWorkshopLocation(game);
    const access = location?.access?.merchant_shop;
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

function ensureInventoryForCurrentVisit(game, count) {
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
        const isFirstVisit = !receipt;
        if (!receipt) {
            receipt = { kind: 'campaign_market_receipt', marketId: context.access.settlementId,
                purchaseIds: [], deliveryCount: context.market.delivered || 0 };
        }
        let items = (inventory || []).filter(isMerchantStock).slice(0, context.market.stock);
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
    if (Array.isArray(game.runShopInventory) && game.runShopInventory.some(item => !isMerchantStock(item))) {
        game.runShopInventory = game.runShopInventory.filter(isMerchantStock);
    }
    const visitKey = getRunShopVisitKey(game);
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
    if (event.shiftKey && document.activeElement === first) {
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
            padding: 12px;
            box-sizing: border-box;
            overflow: hidden;
            font-family: var(--font-pixel, 'Fusion Pixel 12px Proportional SC', 'Microsoft YaHei', monospace);
            color: #f0f3f5;
        }
        .rs-shell {
            width: min(740px, 100%);
            height: min(680px, calc(100dvh - 24px));
            max-height: calc(100dvh - 24px);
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
            font-size: 11px;
            color: #cbd3dc;
            line-height: 1.3;
            white-space: normal;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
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
            padding: 12px;
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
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
            }
            .rs-title {
                font-size: 13px;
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
            align-items: stretch;
        }
        .run-shop-item {
            position: relative;
            flex: 1 1 auto;
            width: 100%;
            min-height: 92px;
            padding: 10px;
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
            padding-right: 26px;
        }
        .rs-card-left {
            display: inline-flex;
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
        .rs-price-tag.is-free {
            background: #102a22;
            border-color: #4ec796;
            color: #e6faf1;
        }
        .rs-card-name {
            font-size: 13px;
            font-weight: 900;
            color: #f0e8d4;
            line-height: 1.25;
        }
        .rs-card-summary {
            font-size: 11px;
            color: #cbd3dc;
            line-height: 1.35;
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
        .rs-info-btn {
            position: absolute;
            top: 8px;
            right: 8px;
            width: 24px;
            height: 24px;
            padding: 0;
            background: #181d25;
            color: #f3dfaa;
            border: 1px solid #6e5529;
            border-radius: 0 !important;
            font-size: 12px;
            font-weight: 900;
            cursor: pointer;
            z-index: 2;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .rs-info-btn:hover {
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
            background: #d4a644;
            color: #07060c;
            border: 2px solid #f4c856;
        }
        .rs-btn-jade {
            background: #102a22;
            color: #e6faf1;
            border: 2px solid #4ec796;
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

function openItemInfoBubble(item, anchorEl, game = null) {
    const items = [];
    if (item.desc || item.summary) items.push(item.desc || item.summary);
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

export const run_shop = {
    ...workshop_system,
    /**
     * 打开局内商店
     * @param {Function} onClose - 关闭后的回调
     * @param {object} [options]
     */
    ui_showRunShop(onClose, options = {}) {
        const cfg = CONFIG.gameplay || {};
        const requestedReason = options.reason || this._runShopReason || 'manual';
        this._runShopReason = requestedReason;
        const location = requestedReason === 'workshop_merchant' ? getCampaignWorkshopLocation(this) : null;
        if (location?.access.merchant_shop.locked) {
            window.showToast?.('此处没有可交易的城镇补给');
            return false;
        }
        ensureRunShopStyles();
        ensureInventoryForCurrentVisit(this, cfg.runShopItemsPerOffer || 6);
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
            getDialogFocusable(overlay)[0]?.focus();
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
        (getDialogFocusable(overlay)[0] || overlay).focus?.();
        return true;
    },

    ui_offerRunShop(onClose, reason = 'interval') {
        const cfg = CONFIG.gameplay || {};
        this._runShopReason = reason;
        ensureInventoryForCurrentVisit(this, cfg.runShopItemsPerOffer || 6);
        this._runShopOpenedRound = this.round || 0;
        this._runShopReason = reason;

        const fragments = this.runFragments || 0;
        const marketContext = campaignMarketContext(this);
        const affordableCount = countAffordable(this.runShopInventory, fragments, marketContext);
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
        const openDisabled = affordableCount <= 0 && !hasFreeRefresh(this, marketContext);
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
                    <span>可购买 <b style="color:${affordableCount > 0 ? '#4ec796' : '#fca5a5'};">${affordableCount}</b> 件</span>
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
                this.runShopInventory = [];
                this._runShopInventoryGeneratedForRound = 0;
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

    ui_hasAffordableRunShopItem() {
        const cfg = CONFIG.gameplay || {};
        ensureInventoryForCurrentVisit(this, cfg.runShopItemsPerOffer || 6);
        return countAffordable(this.runShopInventory, this.runFragments || 0, campaignMarketContext(this)) > 0;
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
        const refreshCost = freeRefresh ? 0 : (cfg.runShopRefreshCost || 5);
        const portraitFallbackUrl = renderMerchantPortraitDataUrl(84);

        const itemsHtml = inventory.map((it, i) => {
            if (!isMerchantStock(it)) return '';
            const price = marketItemPrice(it, marketContext);
            it = { ...it, price };
            const canAfford = fragments >= it.price;
            const rarityTok = RARITY_TOKENS[it.rarity] || RARITY_TOKENS.common;
            const rarityLabel = it.rarityLabel || rarityTok.label;
            const kindLabel = KIND_LABELS[it.kind] || '奇珍';
            const summaryText = (it.summary || it.desc || '').slice(0, 18);
            const isFree = (it.price || 0) <= 0;
            const priceLabel = isFree ? '免费' : `${it.price} 局内碎片`;
            const priceHtml = isFree ? '免费' : `${it.price} ${RUN_FRAGMENT_ICON}`;
            const deficit = Math.max(0, it.price - fragments);
            const deficitLabel = canAfford ? '' : `还差 ${deficit} 碎片`;
            // 稀有度色由 CSS 变量承载：买不起态的 dashed 只改线型，不覆盖颜色
            const borderStyle = `--rs-rarity-border:${rarityTok.border};`;
            const nameStyle = it.rarity && it.rarity !== 'common' ? ` style="color:${rarityTok.hi};"` : '';
            const rarityBadge = `<span class="rs-rarity-tag" data-rarity="${escapeHtml(it.rarity || 'common')}" style="color:var(--ea-text-primary);border-color:${rarityTok.border};background:${rarityTok.bg};">${escapeHtml(rarityLabel)}</span>`;

            const packIconHtml = it.kind === 'grind_material_pack'
                ? (() => {
                    const art = resolveMarblePackArtSpec(it);
                    return `<img src="${art.imgSrc}" alt="${escapeHtml(it.name)}" width="24" height="30" style="width:24px;height:30px;object-fit:cover;border-radius:4px;border:1px solid ${art.border};image-rendering:pixelated;" />`;
                })()
                : pxIconHtml(runShopItemIconSpec(it), it.icon);

            return `<div class="rs-card-wrap">
                <button type="button" data-item-id="${escapeHtml(it.itemId)}" data-item-idx="${i}" class="run-shop-item${canAfford ? '' : ' is-unaffordable'}" ${canAfford ? '' : 'disabled'} aria-disabled="${canAfford ? 'false' : 'true'}" title="${escapeHtml(`${rarityLabel}·${canAfford ? `购买 ${it.name}` : `还差 ${deficit} 碎片`}`)}" aria-label="${escapeHtml(`${rarityLabel}·${it.name}，${priceLabel}${deficitLabel ? `，${deficitLabel}` : ''}`)}" style="${borderStyle}">
                    <span class="rs-card-stack">
                        <span class="rs-card-top">
                            <span class="rs-card-left">
                                <span class="rs-card-icon">${packIconHtml}</span>
                                <span class="rs-kind-tag">${escapeHtml(kindLabel)}</span>
                                ${rarityBadge}
                            </span>
                            <span class="rs-price-tag${isFree ? ' is-free' : ''}">${priceHtml}</span>
                        </span>
                        <span class="rs-card-name"${nameStyle}>${escapeHtml(it.name)}</span>
                        <span class="rs-card-summary">${escapeHtml(summaryText)}</span>
                        ${deficitLabel ? `<span class="rs-deficit-badge">${escapeHtml(deficitLabel)}</span>` : ''}
                    </span>
                </button>
                <button type="button" class="rs-info-btn" data-info-idx="${i}" aria-label="${escapeHtml(`查看 ${it.name} 详情`)}" title="查看详情">ⓘ</button>
            </div>`;
        }).join('');

        const canRefresh = fragments >= refreshCost && (!marketContext || marketContext.market.stock > 0);
        let refreshText = freeRefresh ? '免费刷新（0 碎片）' : `刷新 (${refreshCost} ${RUN_FRAGMENT_ICON})`;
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
                        <div class="rs-lore">${escapeHtml(profile.loreQuote)}</div>
                    </div>
                    <div class="rs-head-right">
                        <div class="rs-shard-box">持有 ${fragments} ${RUN_FRAGMENT_ICON}</div>
                        <button id="run-shop-close-x" type="button" class="rs-close-x" aria-label="关闭商摊">✕</button>
                    </div>
                </header>
                <div class="alch-scroll-list rs-body">
                    ${marketContext ? `<div>库存 ${marketContext.market.stock} · ${marketContext.access.tradeIsolated ? '商路中断' : '商路畅通'}</div>` : ''}
                    ${itemsHtml || (marketContext && marketContext.market.stock === 0
                        ? '<div style="color:#a9b2bc;font-size:12px;">货架已售罄，等待商队送达。</div>'
                        : '<div style="color:#a9b2bc;font-size:12px;">货架已售罄，可刷新或离开商摊。</div>')}
                </div>
                <footer class="rs-footer">
                    <button id="run-shop-refresh-btn" type="button" class="rs-btn rs-btn-secondary" ${canRefresh ? '' : 'disabled'} aria-disabled="${canRefresh ? 'false' : 'true'}">${refreshText}</button>
                    <div class="rs-footer-right">
                        ${hasDepart ? '<button id="run-shop-depart-btn" type="button" class="rs-btn rs-btn-primary">⚔️ 满载出战</button>' : ''}
                        <button id="run-shop-close-btn" type="button" class="rs-btn ${hasDepart ? 'rs-btn-secondary' : 'rs-btn-jade'}">${session.reason === 'workshop_merchant' ? '← 返回炼金桌' : '离开商摊'}</button>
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
                const count = marketContext ? Math.min(marketContext.market.stock, cfg.runShopItemsPerOffer || 6)
                    : (cfg.runShopItemsPerOffer || 6);
                const receipt = marketReceipt(this.runShopInventory);
                this.runShopInventory = generateStageShopInventory(this, count);
                if (receipt) this.runShopInventory.push(receipt);
                this._runShopInventoryGeneratedForRound = getRunShopVisitKey(this);
                ensureInventoryForCurrentVisit(this, cfg.runShopItemsPerOffer || 6);
                this.runFragments = (this.runFragments || 0) - refreshCost;
                this.runShopRefreshes = refreshes + 1;
                audio.playShopPurchase?.('refresh');
                if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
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
        if (!isMerchantStock(it) || it._sold || this._runShopPurchaseInFlight) return false;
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
        this._runShopPurchaseInFlight = it.itemId || `index:${idx}`;
        it._sold = true;
        const cfg = CONFIG.gameplay || {};

        if (it.kind === 'board_layout') {
            this.boardLayout = it.layoutId;
            if (!Array.isArray(this.ownedBoardLayouts)) this.ownedBoardLayouts = [];
            if (!this.ownedBoardLayouts.includes(it.layoutId)) {
                this.ownedBoardLayouts.push(it.layoutId);
            }
            if (this.phase === 'gathering') {
                this.phase_gathering_initPachinko?.(false);
            }
            showToast(`已切换阵型：${it.name}`);
        } else if (it.kind === 'slot_expand') {
            const totalSlots = (cfg.moduleCols || 4) * (cfg.moduleRows || 3);
            this.unlockedModuleSlots = Math.min(totalSlots, (this.unlockedModuleSlots || cfg.moduleDefaultSlots || 3) + 1);
            if (this.phase === 'gathering') {
                this.phase_gathering_initPachinko?.(false);
                this.ui_showModuleEditorEntry?.();
            }
            if (window.showToast) window.showToast(`钉板槽位 +1（当前 ${this.unlockedModuleSlots}/${totalSlots}）`);
        } else if (it.kind === 'slot_unlock') {
            if (!Array.isArray(this.unlockedSlots)) this.unlockedSlots = ['multicast', 'skill_point'];
            if (!this.unlockedSlots.includes(it.slotType)) {
                this.unlockedSlots.push(it.slotType);
            }
            this._lastUnlockedSlotType = it.slotType;
            this.slotCount = Math.min(5, Math.max(this.slotCount || 2, Math.min(4, this.unlockedSlots.length)));
            if (window.showToast) window.showToast(`已解锁特殊槽: ${it.name}（下轮必现）`);
        } else if (it.kind === 'slot_count') {
            this.slotCount = Math.min(5, (this.slotCount || 2) + 1);
            if (window.showToast) window.showToast(`特殊槽数量 +1（当前 ${this.slotCount}/5）`);
        } else if (it.kind === 'pinboard_module') {
            this.ownedModuleComponents = addModuleComponentToInventory(this.ownedModuleComponents, it.moduleId);
            if (this.phase === 'gathering') {
                this.ui_showModuleEditorEntry?.();
            }
            showToast(`获得${it.name}！可在研磨台「调整钉盘」装配`);
        } else if (it.kind === 'grind_material_pack') {
            if (!Array.isArray(this.pendingGrindMaterialPacks)) this.pendingGrindMaterialPacks = [];
            this.pendingGrindMaterialPacks.push({
                name: it.name,
                packDirection: it.packDirection,
                biasMarble: it.biasMarble,
                marbleTypes: Array.isArray(it.marbleTypes) ? it.marbleTypes.slice() : ['white', 'white', 'damage', 'damage'],
                preservePackSize: true,
                round: this.round || 1,
            });
            showToast(`已购「${it.name}」（${(it.marbleTypes || []).length} 枚，含 50% 纯净弹），下次分馏研磨投入`);
        } else if (it.kind === 'skill_unlock') {
            if (!Array.isArray(this.purchasedSkillIds)) this.purchasedSkillIds = [];
            if (!this.purchasedSkillIds.includes(it.skillId)) this.purchasedSkillIds.push(it.skillId);
            if (typeof this.combat_recomputeActiveSkills === 'function') this.combat_recomputeActiveSkills();
            if (window.showToast) window.showToast(`习得技能: ${it.name}`);
        }

        this.runFragments -= price;
        audio.playShopPurchase?.(it.kind);
        inventory.splice(idx, 1);
        if (marketContext) {
            this.runShopInventory = withMarketPurchase(inventory, it.itemId);
            reconcileSettlementPurchases(marketContext.session, this.runShopInventory);
        }
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        this.ui_updateMetaCurrency?.();
        this._runShopPurchaseInFlight = null;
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
        if (!visiblePhase || !state || state.hidden) {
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
            if (detailEl) detailEl.textContent = remaining <= 1 ? '本回合结束后离开' : `至第 ${state.activeUntilRound} 回合结束`;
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
