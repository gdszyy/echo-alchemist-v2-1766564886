import {
    INJECTION_FIDELITY,
    injectVolatileExtractToImprints,
    isCampaign100fMode,
    previewVolatileExtractInjection,
    withCampaignCarveLock,
} from '../campaign/campaign_meta_economy.js';
import { buildSettlementTownState, executeTownAction } from '../world_march/settlement_town_adapter.js';
import { shouldShowMetaProgression } from './progressive_disclosure.js';

const WORKING_RELAY_STATUSES = new Set(['intact_base', 'intact', 'player_built', 'player_upgraded']);
const PREPARATIONS = Object.freeze([
    { id: 'anvilHeatBonus', label: '铁砧余热 +1', cost: 1 },
    { id: 'feverPreHeat', label: '熔炉预热 +2', cost: 2 },
]);

const STYLE = `
    .settlement-town { box-sizing: border-box; width: 100%; max-width: 54rem; max-height: 100%;
        overflow-y: auto; overscroll-behavior: contain; padding: 16px; color: #f0f3f5;
        background: #0f1218; font: 16px/1.5 system-ui, sans-serif; }
    .settlement-town *, .settlement-town *::before, .settlement-town *::after { box-sizing: border-box; }
    .settlement-town__header { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
    .settlement-town__header h2 { flex: 1; margin: 0; font-size: 1.3rem; line-height: 1.25; }
    .settlement-town__badges { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; }
    .settlement-town__badge { display: inline-flex; align-items: center; padding: 4px 9px;
        border: 1px solid #6e5529; background: #291f0d; color: #fde9a6; }
    .settlement-town__badge.is-danger { border-color: #e8685c; background: #2b1416; color: #fba494; }
    .settlement-town__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px; }
    .settlement-town__card { min-width: 0; padding: 14px; border: 1px solid #3c4657; background: #181d25; }
    .settlement-town__card h3 { margin: 0 0 8px; font-size: 1.05rem; color: #f3dfaa; }
    .settlement-town__card p, .settlement-town__card ul { margin: 8px 0; }
    .settlement-town__card ul { padding-left: 1.25rem; }
    .settlement-town__actions { display: grid; gap: 8px; margin-top: 12px; }
    .settlement-town__hint { color: #cbd3dc; font-size: .9rem; }
    .settlement-town__notice { min-height: 1.5em; margin: 12px 0 0; color: #fde9a6; }
    .settlement-town button,
    html.art-pixel.px-kit-ready .settlement-town button:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
        min-height: 44px; max-width: 100%; padding: 9px 14px; border: 1px solid #a6823c;
        border-image: none !important; background-image: none !important; background-color: #291f0d;
        color: #f0f3f5; font: inherit; text-align: left; cursor: pointer; }
    .settlement-town button:disabled,
    html.art-pixel.px-kit-ready .settlement-town button:disabled:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
        border-color: #4a576c; background-color: #161b24; color: #a9b2bc; cursor: not-allowed; }
    .settlement-town button:focus-visible { outline: 3px solid #fde9a6; outline-offset: 2px; }
    @media (max-width: 390px) { .settlement-town { padding: 12px; } }
`;

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
}

function sameCoord(left, right) {
    return Boolean(left && right && left.gx === right.gx && left.gy === right.gy);
}

function relayChannel(relay) {
    if (!relay || relay.isSuperseded || relay.facilityId !== 'fac_relay_tower') return null;
    if (relay.status === 'damaged' || (relay.needsStructuralRepair && WORKING_RELAY_STATUSES.has(relay.status))) {
        return 'damaged_relay';
    }
    return WORKING_RELAY_STATUSES.has(relay.status) ? 'intact_relay' : null;
}

function button(action, label, disabled = false) {
    return `<button type="button" data-town-action="${escapeHtml(action)}"${disabled ? ' disabled' : ''}>${escapeHtml(label)}</button>`;
}

/** 城镇与中继塔共用已有世界会话，所有可改变状态的操作都在点击时重新核验。 */
export class SettlementTownController {
    constructor(game, settlementId, options = {}) {
        this.game = game;
        this.settlementId = settlementId;
        this.options = options;
        this.session = game?.campaignWorldSession ?? game?.campaignMarchEngine?.session;
        this.eraIndex = this.session?.eraIndex;
        this.runEpoch = game?._runLifecycleEpoch;
        this.runId = game?._runId;
        this.returnFocus = typeof document !== 'undefined' ? document.activeElement : null;
        this.root = document.createElement('section');
        this.root.className = 'settlement-town';
        this.root.setAttribute('aria-label', settlementId ? '城镇' : '中继塔');
        this.root.tabIndex = -1;
        this.root.controller = this;
        this.notice = '';
        this.disposed = false;
        this.onClick = async event => {
            event.stopPropagation();
            const target = event.target.closest('[data-town-action]');
            if (!target || !this.root.contains(target) || target.disabled
                || (target.dataset.townAction === 'inject' && event.detail > 1)) return;
            if (target.dataset.townAction !== 'inject') return this.perform(target.dataset.townAction);
            const quote = this.relayQuote;
            try {
                return await withCampaignCarveLock(() => this.perform('inject', quote));
            } catch {
                this.notice = '未能确认保存，请重试。';
                this.render();
            }
        };
        this.onKeyDown = event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                this.back();
            }
        };
        this.stopPointer = event => event.stopPropagation();
        this.root.addEventListener('click', this.onClick);
        this.root.addEventListener('keydown', this.onKeyDown);
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
            this.root.addEventListener(type, this.stopPointer);
        }
        this.render();
    }

    context() {
        const game = this.game;
        const engine = game?.campaignMarchEngine;
        const session = game?.campaignWorldSession ?? engine?.session;
        const staleSession = this.session !== session || this.eraIndex !== session?.eraIndex
            || this.runEpoch !== game?._runLifecycleEpoch || this.runId !== game?._runId;
        const staleEngine = Boolean(engine && engine.session !== session);
        const playerCoord = engine && !staleEngine ? (engine.workshopCoord ?? session?.playerCoord) : session?.playerCoord;
        const aliveEnemies = engine?.enemies?.some(enemy => enemy.hp > 0)
            || game?.enemies?.some(enemy => enemy.hp > 0);
        const stopped = !game?.gameOver && !staleSession && !staleEngine && !aliveEnemies && (!engine
            || engine.mode === 'settlement_town' || !engine.forwardSliceBuffer?.length
            || engine.workshopCampType === 'key_landmark');
        const activeTowns = (session?.settlements || []).filter(town => town.isActive);
        const selectedTown = activeTowns.find(town => town.settlementId === this.settlementId) || null;
        const localTown = activeTowns.find(town => sameCoord(town.coord, playerCoord)) || null;
        const town = selectedTown ? buildSettlementTownState(session, selectedTown.settlementId) : null;
        const localTownState = localTown && localTown !== selectedTown
            ? buildSettlementTownState(session, localTown.settlementId) : town;
        const nearbyRelays = (session?.facilities || []).filter(facility =>
            facility.facilityId === 'fac_relay_tower' && !facility.isSuperseded && sameCoord(facility.coord, playerCoord));
        const relay = this.options.relayId
            ? (session?.facilities || []).find(facility => facility.uid === this.options.relayId) || null
            : nearbyRelays.find(facility => relayChannel(facility) === 'intact_relay')
                || nearbyRelays.find(facility => relayChannel(facility)) || nearbyRelays[0] || null;
        const atTown = Boolean(town && sameCoord(playerCoord, town.coord));
        const atRelay = Boolean(relay && sameCoord(playerCoord, relay.coord));
        const peaceful = !localTownState || (!localTownState.isUnderSiege && localTownState.services.canRest);
        return { session, engine, playerCoord, town, localTownState, relay, atTown, atRelay, peaceful, stopped, staleSession, staleEngine };
    }

    render() {
        if (this.disposed) return this.root;
        this.relayQuote = null;
        const context = this.context();
        const { session, engine, town, relay, atTown, atRelay, peaceful } = context;
        const modeValid = isCampaign100fMode(this.game);
        const standaloneRelay = !this.settlementId && Boolean(this.options.relayId);
        const atLocation = standaloneRelay ? atRelay : atTown;
        const title = standaloneRelay ? '共鸣中继塔' : (town?.name || '城镇');
        let content = '';

        if (!modeValid || !session) {
            content = '<p>当前没有可用的战役世界。</p>';
        } else if (context.staleSession || context.staleEngine) {
            content = '<p>世界已更新，请返回地图重新进入。</p>';
        } else if (!context.stopped) {
            content = '<p>请先停靠并清除附近威胁。</p>';
        } else if (!standaloneRelay && !town) {
            content = '<p>这处聚落已不在当前世界中。</p>';
        } else if (standaloneRelay && (!relay || relay.facilityId !== 'fac_relay_tower' || relay.isSuperseded)) {
            content = '<p>这座中继塔已不在当前世界中。</p>';
        } else if (!atLocation) {
            content = '<p>请先抵达此处，再使用当地设施。</p>';
        } else {
            const siege = town?.isUnderSiege || context.localTownState?.isUnderSiege;
            const hostile = town?.attitude === 'hostile_barricade';
            const badges = town ? `<div class="settlement-town__badges">
                <span class="settlement-town__badge${hostile ? ' is-danger' : ''}">${escapeHtml(town.attitudeLabel)} · 敌意 ${escapeHtml(town.hostility)}</span>
                ${siege ? '<span class="settlement-town__badge is-danger">正在围困</span>' : ''}
            </div>` : '';
            let townCards = '';
            if (town) {
                const repairable = session.facilities?.some(facility => !facility.isSuperseded
                    && (facility.needsStructuralRepair || facility.status === 'damaged')
                    && facility.coord && Math.hypot(facility.coord.gx - town.coord.gx, facility.coord.gy - town.coord.gy) <= 1.5);
                const canUseServices = peaceful && town.services.canRepair;
                const inquiryAvailable = town.ruinLeads.length > 0;
                const proverbs = town.tavernProverbs.slice(0, 4).map(item => `<li>${escapeHtml(item.text)}</li>`).join('');
                const defense = siege && typeof this.options.onStartDefense === 'function'
                    ? button('defend', '前往守城') : '';
                const serviceHint = siege ? '城镇正在围困，须先解除威胁。'
                    : hostile ? '城镇拒绝接待，暂不能使用后勤服务。'
                        : `当地交易价格系数 ${town.services.priceMultiplier}。`;
                townCards += `<section class="settlement-town__card"><h3>城镇见闻</h3>
                    <p class="settlement-town__hint">${escapeHtml(serviceHint)}</p>
                    ${proverbs && peaceful ? `<ul>${proverbs}</ul>` : ''}
                    <div class="settlement-town__actions">
                        ${button('inquire_ruin', '打听附近遗迹', !canUseServices || !inquiryAvailable)}
                        ${button('repair_facility', '维修附近设施', !canUseServices || !repairable)}
                        ${defense}
                    </div></section>`;

                const validEngine = engine?.session === session && typeof engine.redeemMomentumPrepBonus === 'function';
                const currentEra = !validEngine || engine.prepEraIndex === engine.session?.eraIndex;
                const points = validEngine && currentEra ? Math.max(0, Math.floor(Number(engine.momentumPrepBonus) || 0)) : 0;
                const prepButtons = PREPARATIONS.map(prep => {
                    const alreadyPrepared = Boolean(engine?.campPrepEffects?.[prep.id]);
                    const label = alreadyPrepared ? `${prep.label} · 已准备` : `${prep.label} · ${prep.cost} 冲量`;
                    return button(`prep:${prep.id}`, label, !canUseServices || !validEngine || alreadyPrepared || points < prep.cost);
                }).join('');
                townCards += `<section class="settlement-town__card"><h3>停靠整备</h3>
                    <p>可用冲量 <strong>${points}</strong></p>
                    <p class="settlement-town__hint">冲量用于整备，不兑换货币。</p>
                    <div class="settlement-town__actions">${prepButtons}</div></section>`;
            }

            let relayCard = '';
            if (relay) {
                const channel = relayChannel(relay);
                const usable = peaceful && atRelay && channel;
                const fidelity = channel ? INJECTION_FIDELITY[channel] : 0;
                const quote = previewVolatileExtractInjection(this.game, relay.uid);
                this.relayQuote = { ...quote, relayId: relay.uid };
                const { available: extract, limit } = quote;
                const locationHint = !peaceful ? '当前地点不安全，暂不能操作中继塔。'
                    : !atRelay ? '请先抵达中继塔所在位置。'
                        : !channel ? '中继塔当前不可用。'
                            : `${channel === 'damaged_relay' ? '受损' : '运转中'} · 转换率 ${Math.round(fidelity * 100)}%`;
                const limitHint = limit < extract ? `本次最多注入 ${limit} 晶萃。` : '';
                relayCard = `<section class="settlement-town__card"><h3>共鸣中继塔</h3>
                    <p class="settlement-town__hint">${escapeHtml(locationHint)}</p>
                    <p>随身晶萃 <strong>${extract}</strong></p>
                    ${limitHint ? `<p class="settlement-town__hint">${escapeHtml(limitHint)}</p>` : ''}
                    <div class="settlement-town__actions">${button('inject', '注入晶萃', !usable || Math.floor(limit * fidelity) < 1)}</div>
                </section>`;
            } else if (town) {
                relayCard = '<section class="settlement-town__card"><h3>共鸣中继塔</h3><p class="settlement-town__hint">此处没有中继塔。</p></section>';
            }
            content = `${badges}<div class="settlement-town__grid">${townCards}${relayCard}</div>`;
        }

        this.root.innerHTML = `<style>${STYLE}</style>
            <header class="settlement-town__header">${button('back', '返回')}<h2>${escapeHtml(title)}</h2></header>
            ${content}<p class="settlement-town__notice" role="status" aria-live="polite">${escapeHtml(this.notice)}</p>`;
        return this.root;
    }

    perform(action, relayQuote = this.relayQuote) {
        if (this.disposed) return { ok: false, reason: 'disposed' };
        if (action === 'back') return this.back();
        const context = this.context();
        const { session, engine, town, relay, atTown, atRelay, peaceful } = context;
        let result = { ok: false, reason: 'location_unavailable' };
        if (!isCampaign100fMode(this.game) || !session) {
            this.notice = '当前没有可用的战役世界。';
        } else if (context.staleSession || context.staleEngine || !context.stopped) {
            this.notice = context.staleSession || context.staleEngine
                ? '世界已更新，请返回地图重新进入。' : '请先停靠并清除附近威胁。';
        } else if (action === 'inject' && atRelay && peaceful && (!this.settlementId || atTown) && relayChannel(relay)) {
            const quote = relayQuote;
            if (quote?.relayId === relay.uid) {
                result = injectVolatileExtractToImprints(this.game, quote.limit, relayChannel(relay), {
                    relayId: relay.uid, expectedReceiptId: quote.receiptId,
                });
            }
            this.notice = result.ok
                ? `已注入 ${result.consumed} 晶萃${shouldShowMetaProgression(this.game) ? `，刻录 ${result.imprints} 印记` : '，中继塔已回应'}。`
                : result.reason === 'already_recorded' ? '本次晶萃已处理，请查看剩余数量。'
                    : result.reason === 'storage_failed' ? '未能确认保存，请重试。' : '晶萃不足或中继不可用。';
        } else if (action === 'defend' && atTown && town?.isUnderSiege && typeof this.options.onStartDefense === 'function') {
            this.options.onStartDefense({ game: this.game, session, town });
            return;
        } else if (atTown && peaceful && town?.services.canRepair && action.startsWith('prep:')) {
            const prep = PREPARATIONS.find(item => item.id === action.slice(5));
            const validEngine = engine?.session === session && typeof engine.redeemMomentumPrepBonus === 'function';
            const currentEra = validEngine && engine.prepEraIndex === session.eraIndex;
            if (prep && currentEra && !engine.campPrepEffects?.[prep.id]
                && Math.floor(Number(engine.momentumPrepBonus) || 0) >= prep.cost) {
                const effects = engine.redeemMomentumPrepBonus({ campType: 'settlement_town', reward: prep.id });
                result = { ok: Boolean(effects[prep.id]), effects };
                this.notice = result.ok ? `已准备 ${prep.label}。` : '冲量不足，未完成整备。';
            } else {
                this.notice = '冲量不足或整备已准备。';
            }
        } else if (atTown && peaceful && town?.services.canRepair
            && (action === 'inquire_ruin' || action === 'repair_facility')) {
            result = executeTownAction(session, town.settlementId, action);
            this.notice = result.ok
                ? action === 'inquire_ruin' ? '已获悉附近遗迹的位置。' : '附近设施已修复。'
                : action === 'inquire_ruin' ? '附近没有新的遗迹线索。' : '附近没有可维修的设施。';
        } else {
            this.notice = '当前位置或当地状态已变化，无法执行此操作。';
        }
        this.render();
        const focusTarget = [...this.root.querySelectorAll('[data-town-action]')]
            .find(element => element.dataset.townAction === action && !element.disabled);
        (focusTarget || this.root.querySelector('[data-town-action="back"]'))?.focus();
        this.options.onChange?.({ action, result, settlementId: this.settlementId, relayId: relay?.uid || null });
        return result;
    }

    mount(container) {
        if (this.disposed) throw new Error('settlement_town_disposed');
        container.appendChild(this.root);
        this.root.focus();
        return this.root;
    }

    back() {
        const callback = this.options.onBack;
        this.destroy({ restoreFocus: typeof callback !== 'function' });
        callback?.();
    }

    destroy({ restoreFocus = true } = {}) {
        if (this.disposed) return;
        this.disposed = true;
        this.root.removeEventListener('click', this.onClick);
        this.root.removeEventListener('keydown', this.onKeyDown);
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
            this.root.removeEventListener(type, this.stopPointer);
        }
        this.root.remove();
        if (restoreFocus && this.returnFocus?.isConnected) this.returnFocus.focus();
    }
}

/** 返回可直接挂载的 DOM，独立中继塔用 settlementId=null 与 options.relayId。 */
export function renderSettlementTownView(game, settlementId, options = {}) {
    const controller = new SettlementTownController(game, settlementId, options);
    if (options.container) controller.mount(options.container);
    return controller.root;
}
