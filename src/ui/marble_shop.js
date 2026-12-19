import {
    MARBLE_SHOP_PRICE, MARBLE_SHOP_RARITIES, MARBLE_SHOP_RARITY_BY_ID,
    isMarbleShopDraw, rollMarbleShopDraw,
} from '../marble_shop_data.js';
import { isTranscendentMarbleType, workshopMarbleDisplay } from '../workshop_flow.js';
import { getWorkshopAvailability } from '../workshop_regrind.js';
import { marbleArt } from '../pixel/art_registry.js';
import { isPixelArtMode } from '../render/art_mode.js';
import { buyPinboardShopItem, createPinboardShopPage } from './marble_shop_pinboards.js';
import { renderMerchantPortraitDataUrl, OFFICIAL_VESPER_PORTRAIT_SRC } from './merchant_ceremony.js';

const REVEAL_INTERVAL_MS = 350;
const REPEAT_PRESS_MS = 400;
const CHECKPOINT_RETRY_REASONS = new Set(['missing', 'checkpoint_missing', 'checkpoint_funds', 'checkpoint_mismatch']);
let purchaseSequence = 0;

function element(tag, { text, className, ...attributes } = {}) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
}

function button(text, handler, { disabled = false, primary = false } = {}) {
    const node = element('button', { text, type: 'button', className: primary ? 'marble-shop-primary' : undefined });
    node.disabled = disabled;
    node.addEventListener('click', handler);
    return node;
}

function pendingPacks(game) {
    return Array.isArray(game.pendingWorkshopPacks) ? game.pendingWorkshopPacks : [];
}

function recoverablePackPurchase(game, operation) {
    const first = game.sys_commitWorkshopPurchase(operation);
    if (first?.ok || !CHECKPOINT_RETRY_REASONS.has(first?.reason)
        || !game.sys_getRunSavePoint?.() || game.sys_saveRunState?.() !== true) return first;
    return game.sys_commitWorkshopPurchase(operation);
}

function statusMessage(result) {
    if (result.reason === 'funds') return '局内碎片不足。';
    if (result.reason === 'checkpoint_funds') return '这笔碎片将在回合结束后可用。';
    if (CHECKPOINT_RETRY_REASONS.has(result.reason)) return '现在无法保存。等当前行动结束后重试。';
    return '购买未保存，碎片没有扣除。请重试。';
}

function putStatus(session, message = '') {
    session.status.textContent = message;
    session.status.hidden = !message;
}

function renderOdds() {
    const details = element('details', { className: 'marble-shop-odds', open: '' });
    details.append(element('summary', { text: '每枚弹珠的稀有度概率' }));
    const list = element('dl');
    for (const tier of MARBLE_SHOP_RARITIES) {
        list.append(
            element('dt', { text: `${tier.label} ${tier.chance}%`, 'data-rarity': tier.id }),
            element('dd', { text: tier.choices
                .map(choice => `${workshopMarbleDisplay(choice.type).name} · ${choice.effect}`).join(' / ') }),
        );
    }
    details.append(list);
    return details;
}

function renderReveal(session) {
    const list = element('ol', { className: 'marble-shop-result', 'aria-label': '三枚弹珠的抽取结果' });
    const types = session.result?.marbleTypes || [null, null, null];
    types.forEach((type, index) => {
        const card = element('li');
        if (index < session.revealed) {
            const tier = MARBLE_SHOP_RARITY_BY_ID[session.result.marbleRarities[index]];
            const display = workshopMarbleDisplay(type);
            const art = isPixelArtMode() ? marbleArt(type) : null;
            card.dataset.rarity = tier.id;
            card.append(
                art ? element('img', { src: art.url, alt: '', className: 'marble-shop-orb' })
                    : element('span', { text: display.icon, className: 'marble-shop-orb', 'aria-hidden': 'true' }),
                element('span', { text: tier.label, className: 'marble-shop-tier' }),
                element('strong', { text: display.name }),
                element('span', { text: tier.choices.find(choice => choice.type === type).effect }),
            );
        } else {
            card.append(
                element('span', { className: 'marble-shop-orb marble-shop-orb-sealed', 'aria-hidden': 'true' }),
                element('span', { text: '待揭示' }),
            );
        }
        list.append(card);
    });
    return list;
}

function renderPackAction(game, session) {
    const pending = pendingPacks(game);
    if (!pending.length) return null;
    const wrap = element('div', { className: 'marble-shop-pack-action' });
    const { canOpenPack } = availabilityAfterShop(game, session);
    const earlierCount = pending.findIndex(pack => pack.id === session.result?.id);
    const lead = earlierCount > 0 ? '研磨最早待领包' : '去研磨';
    const grind = button(lead, () => enterGrinding(game, session), { disabled: !canOpenPack, primary: true });
    grind.id = 'marble-shop-grind';
    wrap.append(
        element('p', { text: `待领 ${pending.length} 包。${earlierCount > 0 ? `前面有 ${earlierCount} 包，按顺序研磨。` : ''}研磨时在钉盘上收集属性，完成后可选择装入弹仓。` }),
        grind,
    );
    if (!canOpenPack) wrap.append(
        element('small', { text: '在可研磨的战斗回合开火前打开待领包。' }),
        button('返回', () => game.ui_closeMarbleShop()),
    );
    return wrap;
}

function availabilityAfterShop(game, session) {
    const remaining = Array.from(game._pauseLeases?.keys() || [])
        .some(token => token !== session.pauseToken && token !== game._pauseMenuLeaseToken);
    if (remaining) return { canOpenPack: false };
    // Read eligibility with the two pauses this handoff will release.
    return getWorkshopAvailability(Object.create(game, { isPaused: { value: false } }));
}

function enterGrinding(game, session) {
    if (!availabilityAfterShop(game, session).canOpenPack) return;
    const fromPause = !!game._pauseMenuLeaseToken;
    if (fromPause && game.ui_closePause?.() !== true) return;
    game.ui_closeMarbleShop({ restoreFocus: false, invokeOnClose: false });
    if (game.workshop_openPendingPack?.()) return;
    if (fromPause) game.ui_openPause?.();
    if (game.ui_openMarbleShop({
        returnFocus: session.returnFocus,
        merchantMode: session.merchantMode,
        onClose: session.onClose,
        onDepart: session.onDepart,
        onOpenRunShop: session.onOpenRunShop,
    })) {
        putStatus(game._marbleShopSession, '当前无法进入研磨，待领包已保留。');
    }
}

function revealNext(game, session, skip = false) {
    clearTimeout(session.revealTimer);
    if (game._marbleShopSession !== session) return;
    const count = session.result.marbleTypes.length;
    session.revealed = skip ? count : Math.min(count, session.revealed + 1);
    if (session.tab === 'marbles') {
        session.resultPanel?.replaceChildren(renderReveal(session));
    }
    if (session.revealed < count) {
        session.revealTimer = setTimeout(() => revealNext(game, session), REVEAL_INTERVAL_MS);
        return;
    }
    if (session.tab === 'marbles') {
        const resultHadFocus = session.resultPanel === document.activeElement;
        const skipHadFocus = session.skipButton === document.activeElement;
        renderShopTab(game, session);
        if (resultHadFocus) {
            session.resultPanel.focus({ preventScroll: true });
        } else if (skipHadFocus) {
            (session.main.querySelector('#marble-shop-grind:not(:disabled)')
                || session.main.querySelector('button:not([disabled])') || session.tabs.marbles).focus();
        }
        putStatus(session, `已收好 3 枚 · 花费 ${MARBLE_SHOP_PRICE} 局内碎片。`);
    }
}

function renderMarbles(game, session) {
    const balance = Number(game.runFragments) || 0;
    const drawing = session.result && session.revealed < session.result.marbleTypes.length;
    const content = element('section', { className: 'marble-shop-section', 'aria-labelledby': 'marble-shop-draw-title' });
    content.append(element('h3', { id: 'marble-shop-draw-title', text: '抽取三枚弹珠' }));
    const action = button(`抽 3 枚 · ${MARBLE_SHOP_PRICE} 局内碎片`, event => {
        if (event.detail > 1 || Date.now() - (session.lastDrawAt || 0) < REPEAT_PRESS_MS) return;
        if (game._marbleShopSession !== session || session.revealed < (session.result?.marbleTypes.length || 0)) return;
        const result = game.ui_buyMarbleShopPack();
        if (!result.ok) {
            putStatus(session, statusMessage(result));
            return;
        }
        session.lastDrawAt = Date.now();
        session.result = result.pack;
        session.revealed = 0;
        putStatus(session);
        const skipMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
        revealNext(game, session, skipMotion);
        if (!skipMotion) renderShopTab(game, session);
        session.resultPanel.focus({ preventScroll: event.detail > 0 });
    }, { disabled: drawing || balance < MARBLE_SHOP_PRICE, primary: true });
    action.id = 'marble-shop-buy';
    session.resultPanel = element('div', {
        className: 'marble-shop-result-panel', role: 'group', tabindex: '-1', 'aria-label': '抽取结果',
    });
    session.resultPanel.append(renderReveal(session));
    content.append(session.resultPanel);
    const price = element('div', { className: 'marble-shop-board-row' });
    const after = balance >= MARBLE_SHOP_PRICE
        ? `持有 ${balance} → 剩 ${balance - MARBLE_SHOP_PRICE}`
        : `还差 ${MARBLE_SHOP_PRICE - balance} 局内碎片。`;
    price.append(action, element('small', { text: after }));
    content.append(price);

    if (drawing) {
        // Keep the disabled price in its original row. A repeated purchase press
        // must never land on the newly available skip action.
        session.skipButton = button('直接看结果', event => {
            if (event.detail <= 1) revealNext(game, session, true);
        });
        session.skipButton.id = 'marble-shop-reveal-skip';
        content.append(session.skipButton);
    } else {
        session.skipButton = null;
        const packAction = renderPackAction(game, session);
        if (packAction) content.append(packAction);
    }
    content.append(renderOdds());
    return content;
}

function trapShopTab(event, dialog) {
    const controls = [...dialog.querySelectorAll('button:enabled, input:enabled, summary, [tabindex="0"]')]
        .filter(node => node.tabIndex >= 0 && node.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (!dialog.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
    }
}

function renderShopTab(game, session) {
    session.balance.textContent = String(game.runFragments || 0);
    for (const [name, tab] of Object.entries(session.tabs)) tab.setAttribute('aria-pressed', name === session.tab ? 'true' : 'false');
    const scrollTop = session.renderedTab === session.tab ? session.main.scrollTop : session.scrollByTab[session.tab] || 0;
    session.main.replaceChildren(session.tab === 'pinboards' ? renderPinboards(game, session) : renderMarbles(game, session));
    session.main.scrollTop = scrollTop;
    session.renderedTab = session.tab;
}

const renderPinboards = createPinboardShopPage({ element, button, renderShopTab, putStatus, statusMessage });

export const marble_shop_system = {
    ui_openMarbleShop({
        tab = 'marbles',
        returnFocus = document.activeElement,
        merchantMode = false,
        onClose = null,
        onDepart = null,
        onOpenRunShop = null,
    } = {}) {
        if (merchantMode && typeof this.ui_showRunShop === 'function') {
            return this.ui_showRunShop(onClose, {
                reason: 'merchant_redirect',
                onDepart,
                returnFocus,
            });
        }
        if (this._marbleShopSession || !this._runId || this.gameOver) return false;
        this.input_cancelActiveInteraction?.(null, { reason: 'overlay:marble_shop' });
        const dialog = element('div', {
            id: 'marble-shop-dialog', role: 'dialog', 'aria-modal': 'true',
            'aria-labelledby': 'marble-shop-title',
            // systems.js also checks this marker before allowing battlefield inspection.
            open: '',
            ...(merchantMode ? { 'data-merchant-mode': 'true' } : {}),
        });
        const shell = element('div', { className: 'marble-shop-shell alch-riveted-panel' });
        const header = element('header', { className: 'marble-shop-header' });
        const portrait = element('img', {
            src: OFFICIAL_VESPER_PORTRAIT_SRC, alt: '提灯拾荒商',
            className: 'marble-shop-merchant-portrait',
        });
        portrait.addEventListener('error', () => {
            portrait.src = renderMerchantPortraitDataUrl(112);
        }, { once: true });
        const title = element('h2', {
            id: 'marble-shop-title', text: merchantMode ? '神秘炼金商' : '弹珠商店',
        });
        const balance = element('span', { className: 'alch-lcd is-amber' });
        const wallet = element('p', { className: 'marble-shop-balance' });
        wallet.append(element('span', { text: '局内碎片' }), balance);
        header.append(portrait, title, wallet);
        if (typeof this.ui_openTruthBook === 'function') {
            const book = button('图鉴', () => this.ui_openTruthBook({ fromOverlay: true, returnLabel: '返回商店' }));
            book.id = 'marble-shop-book';
            header.append(book);
        }
        const close = button(merchantMode ? '返回工坊' : '返回', () => this.ui_closeMarbleShop());
        close.id = 'marble-shop-back';
        header.append(close);
        const nav = element('nav', { className: 'marble-shop-tabs', 'aria-label': '商店分类' });
        const main = element('div', { className: 'marble-shop-main' });
        const status = element('p', { className: 'marble-shop-status', role: 'status', 'aria-live': 'polite' });
        status.hidden = true;
        const merchantBar = merchantMode && (typeof onOpenRunShop === 'function' || typeof onDepart === 'function')
            ? element('div', { className: 'marble-shop-merchant-actions' })
            : null;
        if (merchantBar) {
            if (typeof onOpenRunShop === 'function') {
                const runShopBtn = button('🕯️ 符文秘药摊', () => {
                    this.ui_closeMarbleShop({ restoreFocus: false, invokeOnClose: false });
                    onOpenRunShop();
                });
                runShopBtn.id = 'marble-shop-open-run-shop';
                merchantBar.append(runShopBtn);
            }
            if (typeof onDepart === 'function') {
                const departBtn = button('⚔️ 满载出战', () => {
                    this.ui_closeMarbleShop({ restoreFocus: false, invokeOnClose: false });
                    onDepart();
                }, { primary: true });
                departBtn.id = 'marble-shop-depart';
                merchantBar.append(departBtn);
            }
        }
        shell.append(header);
        if (merchantBar) shell.append(merchantBar);
        shell.append(nav, main, status);
        dialog.append(shell);
        const result = pendingPacks(this).findLast(isMarbleShopDraw) || null;
        const session = {
            dialog, balance, main, status, returnFocus, result, tabs: {}, scrollByTab: {},
            tab: tab === 'pinboards' ? 'pinboards' : 'marbles',
            revealed: result?.marbleTypes.length || 0,
            pinboardSelection: new Set(),
            merchantMode: Boolean(merchantMode),
            onClose: typeof onClose === 'function' ? onClose : null,
            onDepart: typeof onDepart === 'function' ? onDepart : null,
            onOpenRunShop: typeof onOpenRunShop === 'function' ? onOpenRunShop : null,
            pauseToken: this.sys_acquirePauseLease('marble-shop'),
        };
        this._marbleShopSession = session;
        for (const [id, name] of [['marbles', '抽弹珠'], ['pinboards', '钉盘']]) {
            session.tabs[id] = button(name, () => {
                if (id === session.tab) return;
                session.scrollByTab[session.tab] = session.main.scrollTop;
                session.tab = id;
                session.confirmCleaner = false;
                putStatus(session);
                renderShopTab(this, session);
            });
            session.tabs[id].id = `marble-shop-tab-${id}`;
            nav.append(session.tabs[id]);
        }
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
            dialog.addEventListener(type, event => event.stopPropagation());
        }
        session.onKeyDown = event => {
            if (event.defaultPrevented || this._overlayTruthBookOpen || this._pauseTruthBookOpen) return;
            if (event.target !== document.body && !dialog.contains(event.target)) return;
            if (event.key === 'Tab') {
                trapShopTab(event, dialog);
                return;
            }
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            if (event.repeat) return;
            if (session.confirmCleaner) {
                session.confirmCleaner = false;
                renderShopTab(this, session);
                session.main.querySelector('#marble-shop-clean')?.focus();
            } else {
                this.ui_closeMarbleShop();
            }
        };
        document.body.append(dialog);
        renderShopTab(this, session);
        document.addEventListener?.('keydown', session.onKeyDown, true);
        session.tabs[session.tab].focus();
        return true;
    },

    ui_closeMarbleShop({ restoreFocus = true, invokeOnClose = true } = {}) {
        const session = this._marbleShopSession;
        if (!session) return false;
        this._marbleShopSession = null;
        clearTimeout(session.revealTimer);
        document.removeEventListener?.('keydown', session.onKeyDown, true);
        session.dialog.remove();
        this.sys_releasePauseLease(session.pauseToken);
        if (invokeOnClose && typeof session.onClose === 'function') {
            session.onClose();
        }
        if (restoreFocus && session.returnFocus?.isConnected && session.returnFocus.getClientRects().length) {
            session.returnFocus.focus();
        }
        return true;
    },

    ui_buyPinboardShopItem(kind, options) {
        return buyPinboardShopItem(this, kind, options);
    },

    ui_buyMarbleShopPack({ rng = Math.random } = {}) {
        if (!this._runId || this.gameOver || this._marbleShopBuyInFlight
            || typeof this.sys_commitWorkshopPurchase !== 'function'
            || typeof this.workshop_enqueuePack !== 'function') return { ok: false, reason: 'unavailable' };
        const balance = Number(this.runFragments) || 0;
        if (balance < MARBLE_SHOP_PRICE) return { ok: false, reason: 'funds' };
        this._marbleShopBuyInFlight = true;
        try {
            const roll = rollMarbleShopDraw(rng);
            if (roll.some(item => item.hasTranscendent || item.transcendentForm || isTranscendentMarbleType(item.type))) {
                return { ok: false, reason: 'invalid_draw' };
            }
            const id = `marble-shop:${this._runId}:${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${++purchaseSequence}`}`;
            const pack = {
                id, source: 'marble_shop_purchase', packId: 'mixed', round: this.round, createdAt: Date.now(),
                marbleTypes: roll.map(item => item.type),
                marbleRarities: roll.map(item => item.rarity),
            };
            if (!isMarbleShopDraw(pack)) return { ok: false, reason: 'invalid_draw' };
            let committed;
            try {
                committed = recoverablePackPurchase(this, { id, type: 'marble_shop_pack_purchase', price: MARBLE_SHOP_PRICE, pack });
            } catch (error) {
                console.error('[MarbleShop] 弹珠包写入失败:', error);
                return { ok: false, reason: 'storage_failed' };
            }
            if (!committed?.ok) return { ok: false, reason: committed?.reason || 'storage_failed' };
            this.runFragments = balance - MARBLE_SHOP_PRICE;
            const enqueued = this.workshop_enqueuePack(pack, { persist: false });
            this.ui_updateMetaCurrency?.();
            this.workshop_publishAvailability?.();
            return { ok: true, pack: enqueued.pack };
        } finally {
            this._marbleShopBuyInFlight = false;
        }
    },
};
