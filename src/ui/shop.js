/**
 * src/ui/shop.js - 商店/选择界面渲染模块
 * 
 * 职责：局外商店和遗物选择界面的渲染
 * - 商店物品列表渲染（分类标签、升级卡片）
 * - 遗物选择界面（加权随机抽取、卡片渲染）
 * - 价格显示和购买反馈
 * - 遗物选择/跳过/关闭逻辑
 * 
 * 通信方式：通过 bind(this) 组合模式注入到 Game 实例
 * [Task 3.2 说明] 此模块作为实例方法注入 Game 实例，读取 this.xxx 是架构正常用法
 * 
 * @module ui/shop
 */

import { META_SHOP_CONFIG, CONFIG, RELIC_DB, BOARD_STRUCTURE_RELICS, SKILL_DB, getRelicGiftFragments } from '../config.js';
import { RUNE_DB } from '../rune_config.js';
import { metaUpgradeLevel } from '../meta_upgrades.js';
import { getCampaignMetaState, isCampaign100fMode } from '../campaign/campaign_meta_economy.js';
import { CAMPAIGN_TALENTS } from '../campaign/campaign_meta_talents.js';
import { getMetaProgressionDisclosure } from './progressive_disclosure.js';
import { showToast, MarbleDefinition } from '../entities.js';
import { eventBus } from '../event_bus.js';
import { getRelicIconSrc } from '../bitmap_icons.js'; // [Phase 5A Task 5.A7] 位图遗物图标
import { createModuleInstance, getActiveModuleSlots } from '../pinboard_modules.js';
import { drawRelicChoices, relicImpactText, relicUnavailableReason, persistRelicOffer } from '../relic_choices.js';
import { commitFragmentSpend, getRelicRerollPrice } from '../data/run_economy_config.js';
import { buildMirrorMagazinePhantomShot, countRelic } from '../relic_passives.js';
import { applyRelicEcho } from '../relic_echo.js';
import { openInfoBubble, closeInfoBubble } from './kit/info_bubble.js';
import { RARITY_TOKENS } from './kit/tokens.js';

function _purifySpText(text) {
    return String(text ?? '').replace(/\bSP\b/gi, '灵能');
}

function _makeShortL0Summary(text, maxLen = 20) {
    const clean = _purifySpText(text).replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, Math.max(1, maxLen - 1))}…`;
}

function _ensureShopRelicStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('alch-shop-relic-v153-styles')) return;
    const style = document.createElement('style');
    style.id = 'alch-shop-relic-v153-styles';
    style.textContent = `
        #phase-relic .relic-shell {
            padding: 12px 10px !important;
            justify-content: space-between !important;
            gap: 10px !important;
            max-height: 100dvh !important;
            overflow: hidden !important;
        }
        #phase-relic .relic-title-block {
            margin-bottom: 4px !important;
            flex: 0 0 auto;
        }
        #phase-relic .relic-title-block h2 {
            font-size: 22px !important;
            margin-bottom: 2px !important;
        }
        #phase-relic .relic-title-block p {
            font-size: 11px !important;
            color: #cbd3dc !important;
        }
        #phase-relic:not(.relic-debug-picker) #relic-container {
            grid-auto-rows: max-content !important;
            display: grid !important;
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 8px !important;
            width: 100% !important;
            max-width: 560px !important;
            flex: 1 1 auto;
            align-content: start !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
        }
        #phase-relic:not(.relic-debug-picker) #relic-container[data-choice-count="4"] {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            max-height: 60% !important;
        }
        #phase-relic:not(.relic-debug-picker) .relic-card {
            display: flex !important;
            flex-direction: column !important;
            align-items: stretch !important;
            justify-content: flex-start !important;
            background: var(--ea-surface-2) !important;
            border: 2px solid var(--ea-border-default) !important;
            border-radius: 0px !important;
            padding: 8px 6px !important;
            height: auto !important;
            max-height: none !important;
            min-height: 120px !important;
            width: 100% !important;
            text-align: left !important;
            box-shadow: 0 2px 0 #07060c !important;
            overflow: hidden !important;
            cursor: pointer;
            transition: border-color 0.12s ease, background-color 0.12s ease;
        }
        #phase-relic:not(.relic-debug-picker) .relic-card.is-selected {
            border-color: var(--ea-border-selected) !important;
            background: var(--ea-surface-3) !important;
        }
        #phase-relic:not(.relic-debug-picker) .relic-card.is-selected .relic-name::before {
            content: '✓ ';
            color: var(--ea-border-selected);
        }
        #phase-relic .relic-card-stack {
            display: flex;
            flex-direction: column;
            flex: none;
            gap: 4px;
            width: 100%;
            min-width: 0;
        }
        #phase-relic .relic-card-top {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 4px;
            width: 100%;
        }
        #phase-relic .relic-card-icon-box {
            width: 34px;
            height: 34px;
            flex: 0 0 auto;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background: #0a0d12;
            border: 1px solid var(--relic-rarity-border, #3c4657);
            border-radius: 0px;
            overflow: hidden;
            font-size: 18px;
        }
        #phase-relic .relic-info-btn,
        #phase-shop .shop-info-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 44px;
            min-height: 44px;
            box-sizing: border-box;
            padding: 0 4px;
            background: var(--ea-surface-1);
            border: 1px solid var(--ea-border-default);
            border-radius: 0px;
            color: var(--ea-text-primary);
            font-size: 12px;
            font-weight: 700;
            line-height: 1;
            cursor: pointer;
            flex: 0 0 auto;
        }
        #phase-relic .relic-info-btn:hover,
        #phase-shop .shop-info-btn:hover {
            border-color: #d4a644;
            background: #291f0d;
        }
        #phase-relic #relic-action-bar {
            flex: 0 0 auto;
            width: 100%;
            max-width: 560px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 8px 0 4px;
            border-top: 1px solid #2b3342;
            background: transparent;
        }
        #phase-shop .shop-upgrade-card {
            background: #141923 !important;
            border: 2px solid #3c4657 !important;
            border-radius: 0px !important;
            box-shadow: 0 2px 0 #07060c !important;
            opacity: 1 !important;
            padding: 10px 12px !important;
            gap: 8px !important;
        }
        #phase-shop .shop-upgrade-card.previewing {
            border-color: var(--ea-border-strong) !important;
        }
        #phase-shop .shop-upgrade-card button:disabled,
        #phase-shop .shop-upgrade-card button[aria-disabled="true"] {
            background: var(--ea-surface-1) !important;
            border: 1px dashed var(--ea-border-default) !important;
            color: var(--ea-text-muted) !important;
            opacity: 1 !important;
            border-radius: 0px !important;
        }
    `;
    document.head.appendChild(style);
}

function firstShotChargeDescription(upgrade, level) {
    const targetLevel = Math.min(level + 1, upgrade.maxLevel);
    const bonusPercent = Math.round(targetLevel * upgrade.effect.valuePerLevel * 100);
    const retainPercent = Math.round(CONFIG.gameplay.skillChargeRetainRatio * 100);
    const prefix = level < targetLevel ? `升至 ${targetLevel} 级后，` : '';
    return `${prefix}每回合第一次打出伤害的射击，技能条额外充能 ${bonusPercent}%。这份充能保留 ${retainPercent}%，其余 ${100 - retainPercent}% 会逐渐消退。`;
}

const _ATTR_KEYS = ['cryo', 'pyro', 'lightning', 'laser', 'overcharge', 'wind', 'bounce', 'pierce', 'scatter', 'flying_sword'];

// 工具函数：统计 recipe 中实际持有的"属性种类数"（attribute_protocol 使用）
export function recipe_countAttributeKinds(r) {
    if (!r) return 0;
    let n = 0;
    for (const k of _ATTR_KEYS) if (r[k] && r[k] > 0) n++;
    return n;
}

function _isCoarsePointerInput() {
    if (typeof window === 'undefined') return false;
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

function _getDialogFocusable(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    return Array.from(container.querySelectorAll('button:not([disabled]), [href], [role="button"], [tabindex]:not([tabindex="-1"])'))
        .filter(element => element && element.getAttribute('aria-hidden') !== 'true');
}

function _trapDialogFocus(event, container, onEscape) {
    if (event.key === 'Escape') {
        event.preventDefault();
        onEscape();
        return;
    }
    if (event.key !== 'Tab') return;
    const focusable = _getDialogFocusable(container);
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

function _isVisibleFocusTarget(target) {
    if (!target || target.isConnected === false) return false;
    return typeof target.getClientRects !== 'function' || target.getClientRects().length > 0;
}

function _resolveOverlayCloseFocusTarget(target) {
    if (_isVisibleFocusTarget(target)) return target;
    let scope = target?.parentElement || null;
    while (scope && scope !== document.body) {
        const fallback = _getDialogFocusable(scope).find(_isVisibleFocusTarget);
        if (fallback) return fallback;
        scope = scope.parentElement;
    }
    const activePhase = document.querySelector?.('.active-phase');
    return _getDialogFocusable(activePhase).find(_isVisibleFocusTarget) || null;
}

function _restoreFocusAfterOverlayClose(game, target) {
    if (game._relicOverlaySession?.active || game._runShopSession?.active) return false;
    const focusTarget = _resolveOverlayCloseFocusTarget(target);
    if (!focusTarget) return false;
    focusTarget.focus?.();
    return document.activeElement === focusTarget;
}

function _isRelicUnavailableInShop(game, relic, options = {}) {
    const reason = relicUnavailableReason(game, relic, options);
    // 所有 14 枚弹珠解锁遗物（含爆破/激光）只要未达叠加上限且未签混沌契约，均可进入遗物三选一抽池
    if (reason === 'no_reward_lane' && relic?.effect === 'unlock_marble') return null;
    return reason;
}

function _drawRelicChoicesForOverlay(game, options = {}, random = Math.random) {
    if (!options.paidReroll && options.source === 'run_start' && !game._isTutorialRun) {
        return drawRelicChoices(game, options, random);
    }
    const pool = RELIC_DB.filter(r => !_isRelicUnavailableInShop(game, r, options)
        && (!options.paidReroll || (!(game.ownedRelics || []).includes(r.id)
            && !game._relicOverlaySession?.choiceIds?.includes(r.id))));
    if (pool.length === 0) return options.paidReroll ? [] : drawRelicChoices(game, options, random);
    const unlockedSet = new Set([
        ...(Array.isArray(game.unlockedMarbleTypes) ? game.unlockedMarbleTypes : []),
        ...(Array.isArray(game.unlockedMarbles) ? game.unlockedMarbles : []),
    ]);
    const weightOf = (r) => {
        let w = CONFIG.balance?.relicRarityWright?.[r.rarity] || 10;
        if (r.effect === 'unlock_marble') {
            w *= unlockedSet.has(r.marbleType) ? 0.65 : 1.25;
        }
        return Math.max(0.1, w);
    };
    const result = [];
    const take = (candidates) => {
        if (!candidates.length) return;
        const total = candidates.reduce((sum, r) => sum + weightOf(r), 0);
        let roll = random() * total;
        const pick = candidates.find(r => (roll -= weightOf(r)) <= 0) || candidates[candidates.length - 1];
        result.push(pick);
        const idx = pool.indexOf(pick);
        if (idx >= 0) pool.splice(idx, 1);
    };
    const matched = pool.filter(r => !['unlock_marble', 'grant_runes'].includes(r.effect));
    take(matched.length ? matched : pool);
    const targetCount = CONFIG.gameplay?.relicChoiceNum || 3;
    while (result.length < targetCount && pool.length) take(pool);
    return result;
}

function _grantRelicResourcePack(game) {
    const amount = getRelicGiftFragments();
    if (typeof game.spawn_dropRuneFragments === 'function') {
        const x = (game.width || 400) / 2;
        const y = Math.max(90, (game.height || 700) * 0.32);
        game.spawn_dropRuneFragments(x, y, amount, 'resource_pack');
    } else {
        if (typeof game.runFragments !== 'number') game.runFragments = 0;
        if (typeof game.runRuneFragmentsGained !== 'number') game.runRuneFragmentsGained = 0;
        game.runFragments += amount;
        game.runRuneFragmentsGained += amount;
    }
    return amount;
}

/**
 * 商店渲染方法集合
 * 通过 bind(this) 组合模式作为实例方法注入到 Game 实例
 */
export const shop_system = {
    ui_paidRelicReroll(sessionId) {
        const session = this._relicOverlaySession;
        const options = this._lastRelicSelectionOptions;
        if (!session?.active || session.settled || session.id !== sessionId || !options || options.showAllRelics) return false;
        const n = session.paidRerolls || 0;
        const price = getRelicRerollPrice(n);
        if (!(this.runFragments >= price)) return false;
        const choices = _drawRelicChoicesForOverlay(this, { ...options, paidReroll: true });
        if (!choices.length) return false;
        const offer = { ...this.relicOverlayReturnState, choiceIds: choices.map(r => r.id), paidRerolls: n + 1 };
        if (!commitFragmentSpend(this, price, { relicOverlayReturnState: offer })) return false;
        session.paidRerolls = n + 1;
        this.ui_updateMetaCurrency?.();
        this.ui_showRelicSelection({ ...options, isReroll: true, paidChoices: choices });
        return true;
    },


    /**
     * 显示遗物选择界面 (支持稀有度权重 + 防重复)
     */
    ui_showRelicSelection(options = {}) {
        // 1. 记录之前的状态 (用于关闭时恢复)
        this.stateBeforeRelic = options.resumeTarget || this.phase;
        const isReroll = options.isReroll === true;
        const existingSession = this._relicOverlaySession;
        const restoredOffer = !existingSession?.active && options.rewardId
            && this.relicOverlayReturnState?.rewardId === options.rewardId
            ? this.relicOverlayReturnState : null;
        if (existingSession?.active && !isReroll) {
            const existingOverlay = document.getElementById('phase-relic');
            (_getDialogFocusable(existingOverlay)[0] || existingOverlay)?.focus?.();
            return false;
        }
        if (!existingSession?.active && typeof this.input_cancelActiveInteraction === 'function') {
            this.input_cancelActiveInteraction(null, { reason: 'overlay:relic' });
        }
        const session = existingSession?.active ? existingSession : {
            id: `relic:${this._runLifecycleEpoch || 0}:${options.rewardId || Date.now()}`,
            active: true,
            settled: false,
            rewardId: options.rewardId || null,
            returnState: { phase: options.resumeTarget || this.phase },
            previousFocus: document.activeElement || null,
            pauseToken: null,
            choiceIds: [],
            paidRerolls: restoredOffer?.paidRerolls || 0,
        };
        if (!session.pauseToken && typeof this.sys_acquirePauseLease === 'function') {
            session.pauseToken = this.sys_acquirePauseLease(session.id);
        }
        this._relicOverlaySession = session;
        this._relicOverlayPauseLeaseToken = session.pauseToken;
        this.relicOverlayReturnState = { ...session.returnState, rewardId: session.rewardId };

        const showAllRelics = options.showAllRelics === true;
        this._lastRelicSelectionOptions = {
            resumeTarget: options.resumeTarget || this.stateBeforeRelic,
            source: options.source || null, showAllRelics, rewardId: session.rewardId,
        };
        this.relicSelectionContext = showAllRelics && options.source === 'debug_pick_any_relic'
            ? { mode: 'debug_start_relics' } : null;
        if (!isReroll) this.relicRerollUsed = !!restoredOffer?.rerollUsed;
        const cached = !isReroll && Array.isArray(restoredOffer?.choiceIds)
            ? restoredOffer.choiceIds.map(id => RELIC_DB.find(r => r.id === id)).filter(Boolean) : [];
        const choices = showAllRelics
            ? RELIC_DB.slice().sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id, 'zh-Hans-CN'))
            : options.paidChoices || (cached.length ? cached : _drawRelicChoicesForOverlay(this, options));
        session.choiceIds = choices.map(relic => relic.id);
        if (!showAllRelics && !isReroll && !restoredOffer?.selectionCounted) {
            this.relicSelectionCount = (this.relicSelectionCount || 0) + 1;
        }
        this.relicOverlayReturnState = {
            ...session.returnState, rewardId: session.rewardId,
            choiceIds: session.choiceIds.slice(), selectionCounted: true,
            rerollUsed: !!this.relicRerollUsed,
            paidRerolls: session.paidRerolls,
        };
        if (!showAllRelics) persistRelicOffer(this, session);
        _ensureShopRelicStyles();
        closeInfoBubble();
        const showRecommendation = !showAllRelics && this.relicSelectionCount <= 3;
        const preview = document.getElementById('relic-preview-panel');
        if (preview) {
            preview.hidden = showAllRelics || !choices.length;
            preview.replaceChildren();
        }
        const escapeText = value => String(value ?? '').replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
        const highlight = text => escapeText(text).replace(
            /首次(?:刷新)?免费|免费刷新|每回合首发|首发伤害|每层|击杀时|[+×−-]?\d+(?:\.\d+)?(?:%|°|px|\s*层)?/g,
            '<strong class="relic-num">$&</strong>'
        );
        // 窄屏用机制标签概括，不截取原句，避免丢掉条件或否定词。
        const effectTags = {
            pink_peg_up: ['粉钉强化', '命中增伤'],
            combat_wall: ['底墙反弹'],
            grant_runes: ['获得符文'],
            desperation_damage: ['近防线增伤'],
            mirror_magazine: ['回合开始', '复制强弹'],
            echo_reverberation: ['属性达标', '追补弹匣'],
            element_injector: ['首发强化', '属性吸收'],
            corridor_arc: ['贴墙闪电', '撞墙强化'],
            chaos_pact: ['伤害翻倍', '禁用研磨'],
            greedy_wheel: ['连射转伤', '概率补射'],
            selection_reroll: ['商店刷新', '首次免费'],
        };
        const getTags = relic => {
            if (relic.effect === 'unlock_marble') {
                const type = CONFIG.ui.attributeDisplay[relic.marbleType]?.name || relic.marbleType;
                return [type + '强化', '弹珠解锁', '获得碎片'];
            }
            const tags = effectTags[relic.effect] || relic.tags || [];
            return tags.filter(tag => tag && tag !== '新手友好').slice(0, 3);
        };

        let selectedRelic = (!showAllRelics && choices.length > 0) ? choices[0] : null;
        const updateConfirmBtnState = () => {
            const confirmBtn = document.getElementById('relic-confirm-btn');
            if (!confirmBtn) return;
            confirmBtn.setAttribute('aria-hidden', String(showAllRelics));
            if (showAllRelics) {
                confirmBtn.style.display = 'none';
                return;
            }
            confirmBtn.style.display = 'inline-flex';
            const hasSel = Boolean(selectedRelic);
            confirmBtn.disabled = !hasSel;
            confirmBtn.setAttribute('aria-disabled', hasSel ? 'false' : 'true');
            confirmBtn.textContent = hasSel ? `确认获取 · ${selectedRelic.name}` : '确认获取';
        };

        const openRelicInfoBubble = (anchorEl, relic) => {
            if (!relic) return;
            const rarityKey = relic.rarity || 'common';
            const rarityToken = RARITY_TOKENS[rarityKey] || RARITY_TOKENS.common;
            const impactFull = _purifySpText(relicImpactText(this, relic, options));
            const descFull = _purifySpText(relic.desc || '');
            const count = countRelic(this, relic.id);
            const max = relic.maxStacks || 1;
            const items = [];
            if (impactFull) items.push({ label: '本次效果', value: impactFull, tone: 'main' });
            if (descFull && descFull !== impactFull) items.push({ label: '机制说明', value: descFull });
            if (max > 1) items.push({ label: '持有层数', value: `${count} / ${max}`, tone: 'gold' });
            if (showRecommendation && relic.recommended && relic.recommendTip) {
                items.push({ label: '推荐提示', value: _purifySpText(relic.recommendTip), tone: 'gold' });
            }
            openInfoBubble(anchorEl, {
                title: relic.name,
                badge: { label: rarityToken.label, color: rarityToken.hi, bg: rarityToken.bg, border: rarityToken.border },
                items,
                entryId: relic.codexId || relic.id,
                categoryId: 'relic',
                showCodex: true,
                game: this,
            });
        };

        const fillRelicIcon = (frame, relic) => {
            const src = getRelicIconSrc(relic.id);
            const fallback = relic.icon || '✦';
            if (src) {
                const image = document.createElement('img');
                image.alt = '';
                image.loading = 'lazy';
                image.onerror = () => { frame.textContent = fallback; };
                image.src = src;
                frame.replaceChildren(image);
                return;
            }
            // 部分遗物没有旧位图，按遗物 ID 查询像素物件，不能共用同一只箱子。
            frame.textContent = fallback;
            import('../pixel/icon_html.js').then(({ pxIconHtml }) => {
                frame.innerHTML = pxIconHtml({ kind: 'relic', id: relic.id, emoji: relic.icon },
                    escapeText(fallback), 'relic-art');
            }).catch(() => { frame.textContent = fallback; });
        };

        const renderPreview = (relic, token, impact, owned, tags) => {
            if (!preview || showAllRelics) return;
            const description = _purifySpText(relic.desc || '');
            const recommended = showRecommendation && relic.recommended;
            preview.dataset.relicId = relic.id;
            preview.dataset.rarity = relic.rarity || 'common';
            preview.style.setProperty('--relic-rarity-border', token.border);
            preview.innerHTML = `
                <div class="relic-preview-header">
                    <span class="relic-preview-icon" aria-hidden="true"></span>
                    <div class="relic-preview-identity">
                        <h3 class="relic-preview-name">${escapeText(relic.name)}</h3>
                        <span class="relic-grade">${token.label}</span>
                        ${relic.maxStacks > 1 ? `<span class="relic-preview-stack">已持有 ${owned}/${relic.maxStacks} 层</span>` : ''}
                    </div>
                    <button type="button" class="relic-info-btn" aria-label="查看${escapeText(relic.name)}图鉴详情">图鉴详</button>
                </div>
                <p class="relic-preview-desc" data-relic-impact="${escapeText(impact)}">${highlight(impact)}</p>
                <div class="relic-preview-tags">${tags.map(tag => `<span>${escapeText(tag)}</span>`).join('')}</div>
                ${recommended ? `<p class="relic-preview-tip">★ 推荐${relic.recommendTip ? ' · ' + highlight(_purifySpText(relic.recommendTip)) : ''}</p>` : ''}
                ${description && description !== impact ? `<p class="relic-mechanism">机制说明 · ${highlight(description)}</p>` : ''}
            `;
            fillRelicIcon(preview.querySelector('.relic-preview-icon'), relic);
            preview.scrollTop = 0;
            const detail = preview.querySelector('.relic-info-btn');
            detail.onclick = () => openRelicInfoBubble(detail, relic);
        };

        // 4. 生成候选卡
        const container = document.getElementById('relic-container');
        if (container) {
            container.innerHTML = '';
            container.dataset.choiceCount = String(choices.length);

            choices.forEach((relic, idx) => {
                const cardSessionId = session.id;
                const rarityKey = relic.rarity || 'common';
                const rarityToken = RARITY_TOKENS[rarityKey] || RARITY_TOKENS.common;
                const impactFull = _purifySpText(relicImpactText(this, relic, options));
                const tags = getTags(relic);
                const count = countRelic(this, relic.id);

                if (showAllRelics) {
                    const el = document.createElement('div');
                    el.className = `relic-card ${rarityKey}`;
                    el.tabIndex = 0;
                    el.setAttribute('role', 'button');
                    el.setAttribute('aria-label', `选择遗物 ${relic.name}：${impactFull}`);
                    el.dataset.relicId = relic.id;
                    el.dataset.rarity = rarityKey;
                    const debugStartRelicIds = Array.isArray(this.saveData?.debugStartRelicIds)
                        ? this.saveData.debugStartRelicIds
                        : (this.saveData?.debugStartRelicId ? [this.saveData.debugStartRelicId] : []);
                    if (this.relicSelectionContext?.mode === 'debug_start_relics' && debugStartRelicIds.includes(relic.id)) {
                        el.classList.add('selected', 'is-selected');
                    }
                    el.setAttribute('aria-pressed', String(el.classList.contains('is-selected')));
                    el.innerHTML = `
                        <div class="relic-icon"></div>
                        <div class="relic-name">${escapeText(relic.name)}</div>
                        <div class="relic-desc" data-relic-impact="${escapeText(impactFull)}">${highlight(impactFull)}</div>
                    `;
                    fillRelicIcon(el.querySelector('.relic-icon'), relic);
                    el.onclick = (e) => {
                        e.stopPropagation();
                        this.ui_selectRelic(relic, { sessionId: cardSessionId });
                    };
                    el.onkeydown = (e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        e.stopPropagation();
                        this.ui_selectRelic(relic, { sessionId: cardSessionId });
                    };
                    container.appendChild(el);
                    return;
                }

                const el = document.createElement('button');
                el.type = 'button';
                el.className = `relic-card ${rarityKey}${idx === 0 ? ' is-selected' : ''}`;
                el.style.setProperty('--relic-rarity-border', rarityToken.border);
                el.setAttribute('aria-label', `选择遗物 ${relic.name}：${impactFull}`);
                el.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
                el.dataset.relicId = relic.id;
                el.dataset.rarity = rarityKey;

                const recommended = showRecommendation && relic.recommended;
                el.setAttribute('aria-controls', 'relic-preview-panel');
                el.innerHTML = `
                    <span class="relic-card-icon-box" aria-hidden="true"></span>
                    <span class="relic-grade">${rarityToken.label}</span>
                    ${recommended ? '<span class="relic-ribbon">★ 推荐</span>' : ''}
                    <span class="relic-name">${escapeText(relic.name)}</span>
                    <span class="relic-desc" data-relic-impact="${escapeText(impactFull)}">${highlight(impactFull)}</span>
                    <span class="relic-keywords">${escapeText(tags.slice(0, 2).join(' · '))}</span>
                    <span role="button" tabindex="0" class="relic-info-btn" data-relic-info="true"
                        aria-label="查看 ${escapeText(relic.name)} 详情"><span>详</span></span>
                `;

                fillRelicIcon(el.querySelector('.relic-card-icon-box'), relic);
                const infoBtn = el.querySelector('[data-relic-info="true"]');
                if (infoBtn) {
                    infoBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        openRelicInfoBubble(infoBtn, relic);
                    });
                    infoBtn.addEventListener('keydown', (e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        e.stopPropagation();
                        openRelicInfoBubble(infoBtn, relic);
                    });
                }

                const showPreview = () => renderPreview(relic, rarityToken, impactFull, count, tags);
                if (idx === 0) showPreview();
                const selectCard = () => {
                    closeInfoBubble();
                    selectedRelic = relic;
                    container.querySelectorAll('.relic-card').forEach((card) => {
                        const isMe = card === el;
                        card.classList.toggle('is-selected', isMe);
                        card.setAttribute('aria-pressed', isMe ? 'true' : 'false');
                    });
                    showPreview();
                    updateConfirmBtnState();
                };

                el.onclick = (e) => {
                    e.stopPropagation();
                    selectCard();
                };
                el.onkeydown = (e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    e.stopPropagation();
                    selectCard();
                };
                container.appendChild(el);
            });
        }

        // 5. 显示界面与底部固定操作栏
        const overlay = document.getElementById('phase-relic');
        if (overlay) {
            overlay.classList.toggle('relic-debug-picker', showAllRelics);
            const titleEl = overlay.querySelector('.relic-title-block h2');
            const subtitleEl = overlay.querySelector('.relic-title-block p');
            if (titleEl) {
                titleEl.id = 'relic-dialog-title';
                titleEl.textContent = showAllRelics ? '测试遗物库' : '古代遗物';
            }
            if (subtitleEl) {
                const countLabel = choices.length === 3 ? '三种' : `${choices.length} 种`;
                const choiceHint = `从${countLabel}遗物中选择一件`;
                subtitleEl.textContent = showAllRelics ? '点击切换多个开局遗物，返回商店后从首页开始下一局生效' : choiceHint;
            }

            const shell = overlay.querySelector('.relic-shell') || overlay;
            let actionBar = document.getElementById('relic-action-bar');
            if (!actionBar && shell) {
                actionBar = document.createElement('div');
                actionBar.id = 'relic-action-bar';
                shell.appendChild(actionBar);
            }

            let confirmBtn = document.getElementById('relic-confirm-btn');
            if (!confirmBtn && actionBar) {
                confirmBtn = document.createElement('button');
                confirmBtn.type = 'button';
                confirmBtn.id = 'relic-confirm-btn';
                confirmBtn.setAttribute('aria-describedby', 'relic-preview-panel');
                actionBar.appendChild(confirmBtn);
            }
            if (confirmBtn) {
                confirmBtn.onclick = (e) => {
                    e.stopPropagation();
                    if (!selectedRelic || showAllRelics) return;
                    closeInfoBubble();
                    this.ui_selectRelic(selectedRelic, { sessionId: session.id });
                };
            }

            const skipBtn = document.getElementById('relic-skip-to-shop-btn');
            if (skipBtn) {
                if (actionBar && skipBtn.parentNode !== actionBar) {
                    actionBar.appendChild(skipBtn);
                }
                skipBtn.className = '';
                skipBtn.setAttribute('aria-hidden', String(!showAllRelics));
                if (showAllRelics) {
                    skipBtn.style.display = 'inline-flex';
                    skipBtn.textContent = '返回商店';
                    skipBtn.onclick = () => { closeInfoBubble(); this.ui_closeRelicSelection({ sessionId: session.id }); };
                } else {
                    skipBtn.style.cssText = 'display:none;';
                    skipBtn.onclick = null;
                }
            }
            let rerollBtn = document.getElementById('relic-reroll-btn');
            if (!rerollBtn && actionBar) {
                rerollBtn = document.createElement('button');
                rerollBtn.type = 'button';
                rerollBtn.id = 'relic-reroll-btn';
                actionBar.appendChild(rerollBtn);
            }
            if (rerollBtn) {
                const hasRerollRelic = (this.ownedRelics || []).includes('relic_reroll_seal');
            const free = hasRerollRelic && !this.relicRerollUsed;
            const price = getRelicRerollPrice(session.paidRerolls);
            rerollBtn.className = 'forge-spend';
            rerollBtn.style.display = showAllRelics ? 'none' : 'inline-flex';
            rerollBtn.setAttribute('aria-hidden', String(showAllRelics));
            rerollBtn.disabled = showAllRelics || (!free && !(this.runFragments >= price));
            rerollBtn.textContent = free ? '刷新候选 · 免费' : `碎片重掷遗物 · ${price} 碎片`;
            rerollBtn.onclick = () => {
                closeInfoBubble();
                if (free) this.ui_rerollRelicSelection();
                else if (!this.ui_paidRelicReroll(session.id)) showToast('未能刷新候选，碎片未扣除');
            };
            }
            updateConfirmBtnState();
            overlay.style.display = 'flex';
            overlay.style.pointerEvents = 'auto';
            overlay.classList.remove('hidden-phase');
            overlay.classList.add('active-phase');
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-labelledby', 'relic-dialog-title');
            overlay.tabIndex = -1;
            if (!session.keydownHandler) {
                session.keydownHandler = event => _trapDialogFocus(event, overlay, () => {
                    if (showAllRelics) this.ui_closeRelicSelection({ sessionId: session.id });
                });
                overlay.addEventListener('keydown', session.keydownHandler);
            }
            (_getDialogFocusable(overlay)[0] || overlay).focus?.();
        }
        // 通知教程系统：遗物选择界面已打开
        eventBus.emit('tutorial:relic_shown');
        return true;
    },

    /**
     * 刷新当前遗物候选（由鉴宝重掷印提供，每次遗物选择最多一次）
     */
    ui_rerollRelicSelection() {
        if (!(this.ownedRelics || []).includes('relic_reroll_seal')) {
            if (window.showToast) showToast('需要遗物「鉴宝重掷印」才能刷新遗物候选。');
            return;
        }
        if (this.relicRerollUsed) {
            if (window.showToast) showToast('本次遗物选择已经刷新过。');
            return;
        }
        const options = this._lastRelicSelectionOptions || { resumeTarget: this.stateBeforeRelic || this.phase };
        if (options.showAllRelics) return;
        this.relicRerollUsed = true;
        if (window.showToast) showToast('遗物候选已刷新。');
        this.ui_showRelicSelection({ ...options, isReroll: true });
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

    /**
     * 玩家选择遗物
     */
    ui_selectRelic(relic, options = {}) {
        if (this.relicSelectionContext?.mode === 'debug_start_relics') {
            if (!this.saveData) this.saveData = {};
            const selected = Array.isArray(this.saveData.debugStartRelicIds)
                ? this.saveData.debugStartRelicIds.slice()
                : (this.saveData.debugStartRelicId ? [this.saveData.debugStartRelicId] : []);
            const selectedSet = new Set(selected);
            if (selectedSet.has(relic.id)) {
                selectedSet.delete(relic.id);
            } else {
                selectedSet.add(relic.id);
            }
            this.saveData.debugStartRelicIds = [...selectedSet];
            this.saveData.debugStartRelicId = this.saveData.debugStartRelicIds[0] || null;
            if (typeof this.sys_saveData === 'function') this.sys_saveData();
            if (window.showToast) {
                const action = selectedSet.has(relic.id) ? '已加入' : '已移除';
                showToast(`${action}开局遗物：${relic.name}（共 ${this.saveData.debugStartRelicIds.length} 个）`);
            }
            if (typeof this.ui_showRelicSelection === 'function') {
                this.ui_showRelicSelection({
                    ...(this._lastRelicSelectionOptions || {}),
                    resumeTarget: 'shop',
                    source: 'debug_pick_any_relic',
                    showAllRelics: true,
                    isReroll: true,
                });
            }
            return;
        }

        const relicSession = this._relicOverlaySession;
        if (!options.skipClose) {
            if (!relicSession?.active || relicSession.settled) return false;
            if (options.sessionId && options.sessionId !== relicSession.id) return false;
            if (Array.isArray(relicSession.choiceIds) && relicSession.choiceIds.length > 0
                && !relicSession.choiceIds.includes(relic.id)) return false;
            if (RELIC_DB.some(r => r.id === relic.id)
                && _isRelicUnavailableInShop(this, relic, this._lastRelicSelectionOptions || {})) {
                showToast('当前构筑已不满足这件遗物的条件，请重开选择。');
                return false;
            }
            // Claim the UI action before applying any effect. Queued click/key
            // events from the old card can no longer grant the relic twice.
            relicSession.settled = true;
        }

        if (!this.ownedRelics) this.ownedRelics = [];
        this.ownedRelics.push(relic.id);
        if (window.showToast) showToast(`获得遗物: ${relic.name}`);
        
        // 处理遗物效果
        if (relic.effect === 'unlock_skill') {
            // [技能来源扩展] 解锁主动技能的遗物：实际解锁由 combat_recomputeActiveSkills()
            // 读取 ownedRelics 完成（本函数末尾统一调用）。
            const sk = (SKILL_DB || []).find(s => s.id === relic.skillId);
            if (window.showToast && sk) showToast(`解锁技能: ${sk.name}`);
        }
        else if (relic.effect === 'unlock_potion_alchemy') {
            this.potionAlchemyUnlocked = true;
            if (!Array.isArray(this.knownPotionSpellIds)) this.knownPotionSpellIds = [];
            if (!Array.isArray(this.potionRecipeHistory)) this.potionRecipeHistory = [];
            this._selectedPotionRuneIndices = new Set();
            if (window.showToast) showToast('贤者药匣已开启：炼金台新增药剂炼成。');
            if (typeof this.ui_updatePotionAlchemyPanel === 'function') this.ui_updatePotionAlchemyPanel();
            if (this.ui && typeof this.ui.updateSkillBar === 'function') {
                this.ui.updateSkillBar(this.skillPoints || 0, this.activeSkills || []);
            }
            if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        }
        else if (relic.effect === 'pink_peg_up') {
            this.pinkPegCount = (this.pinkPegCount || 0) + 3;
        }
        else if (relic.effect === 'combat_wall') {
            this.hasCombatWall = true;
        } else if (relic.effect === 'permanent_size_up') {
            this.marbleSizeBonus = (this.marbleSizeBonus || 0) + (CONFIG.physics.maxMarbleSizeBonus || 1.6);
        } else if (relic.effect === 'unlock_slot') {
            if (!this.unlockedSlots) this.unlockedSlots = ['multicast', 'skill_point'];
            if (!this.unlockedSlots.includes(relic.slotType)) {
                this.unlockedSlots.push(relic.slotType);
            }
            this._lastUnlockedSlotType = relic.slotType;
            this.slotCount = Math.min(5, Math.max(this.slotCount || 2, Math.min(4, this.unlockedSlots.length)));
        }
        else if (relic.effect === 'slot_count_up') {
            this.slotCount = Math.min(5, (this.slotCount || 2) + 1);
        } else if (relic.effect === 'module_row_unlock') {
            const cfg = CONFIG.gameplay || {};
            const cols = cfg.moduleCols || 5;
            const rows = cfg.moduleRows || 3;
            const totalSlots = cols * rows;
            const beforeSlots = Math.max(0, Math.min(this.unlockedModuleSlots || cfg.moduleDefaultSlots || cols, totalSlots));
            const targetSlots = Math.max(beforeSlots, Math.min(totalSlots, relic.targetSlots || (cols * 2)));
            const beforeActive = new Set(getActiveModuleSlots(beforeSlots, totalSlots, cfg));
            const afterActive = getActiveModuleSlots(targetSlots, totalSlots, cfg);

            if (!Array.isArray(this.currentModuleLayout) || this.currentModuleLayout.length !== totalSlots) {
                const previous = Array.isArray(this.currentModuleLayout) ? this.currentModuleLayout : [];
                this.currentModuleLayout = Array.from({ length: totalSlots }, (_, i) => previous[i] || null);
            }

            this.unlockedModuleSlots = targetSlots;
            for (const slotIdx of afterActive) {
                if (beforeActive.has(slotIdx) || this.currentModuleLayout[slotIdx]) continue;
                this.currentModuleLayout[slotIdx] = createModuleInstance('dense_stagger');
            }

            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(false);
            if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
            if (window.showToast) showToast(`钉盘第二行已解锁：${beforeSlots} → ${targetSlots} 个槽位。`);
        }
        else if (relic.effect === 'bullet_cap_up') {
            this.bulletCapBonus = 0;
            this.selectionRequiredCount = CONFIG.gameplay.selectionReq || 3;
            if (window.showToast) showToast('核心槽固定为 3 个，旧弹药带已折算为校准零件。');
        }
        else if (relic.effect === 'row_count_up') {
            this.currentRows = (this.currentRows || 0) + 2;
            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(true);
        } else if (relic.effect === 'row_count_up_1') {
            // 维度碎片（rare）：每次只加 1 行
            this.currentRows = (this.currentRows || 0) + 1;
            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(true);
        } else if (relic.effect === 'flat_damage_up') {
            // 炼金火药管：所有弹珠基础伤害 +N
            const val = relic.flatDamageValue || 3;
            this.flatDamageBonus = (this.flatDamageBonus || 0) + val;
            if (window.showToast) showToast(`炼金火药管已装填！基础伤害 +${val}。`);
        } else if (relic.effect === 'early_temp_shield') {
            const val = relic.shieldValue || 5;
            this.playerShield = (this.playerShield || 0) + val;
            if (window.showToast) showToast(`守护者结界展开！防线屏障 +${val}。`);
        } else if (relic.effect === 'grant_runes') {
            // 走私者系列：立即给予指定稀有度的符文
            this._grantRunesByRarity(relic.grantRarity || 'common', relic.grantCount || 2);
            if (window.showToast) showToast(`获得 ${relic.grantCount} 个${relic.grantRarity === 'common' ? '普通' : relic.grantRarity === 'rare' ? '稀有' : relic.grantRarity === 'epic' ? '史诗' : '传说'}符文！`);
        } else if (relic.effect === 'board_layout_triangle') {
            this.boardLayout = 'triangle';
            // [补偿] 三角形底部钉子极少，+3 行补偿漏斗深度
            this.currentRows = (this.currentRows || CONFIG.gameplay.rows) + 3;
            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(true);
            if (window.showToast) showToast('三角阵形启动！钉盘 +3 行，漏斗共鸣激活。');
        } else if (relic.effect === 'board_layout_diamond') {
            this.boardLayout = 'diamond';
            // [补偿] 菱形顶底稀疏，+2 行让菱形更饱满
            this.currentRows = (this.currentRows || CONFIG.gameplay.rows) + 2;
            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(true);
            if (window.showToast) showToast('菱形阵形启动！钉盘 +2 行，中段爆发激活。');
        } else if (relic.effect === 'board_layout_sparse') {
            this.boardLayout = 'sparse';
            // [补偿] 稀疏布局钉子总数约为 default 的 75%，+4 行补偿总量
            this.currentRows = (this.currentRows || CONFIG.gameplay.rows) + 4;
            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(true);
            if (window.showToast) showToast('稀疏间隔启动！钉盘 +4 行，通道蓄力激活。');
        } else if (relic.effect === 'board_layout_mirror_sync') {
            this.boardLayout = 'mirror_sync';
            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(true);
        } else if (relic.effect === 'board_layout_wide_narrow') {
            this.boardLayout = 'wide_narrow';
            // [补偿] 宽窄交替分布不均，+2 行轻度补偿
            this.currentRows = (this.currentRows || CONFIG.gameplay.rows) + 2;
            if (typeof this.phase_gathering_initPachinko === 'function') this.phase_gathering_initPachinko(true);
            if (window.showToast) showToast('宽窄交替启动！钉盘 +2 行，边缘共振激活。');
        } else if (relic.effect === 'unlock_marble') {
            const mt = relic.marbleType;
            const boost = relic.boost || 10;
            const rewardOnlyTypes = new Set(CONFIG.gameplay?.bottomRewardOnlyTypes || []);
            // 1. 真正解锁并登记到 unlockedMarbleTypes / unlockedMarbles，同时提升出现权重
            if (!Array.isArray(this.unlockedMarbleTypes)) this.unlockedMarbleTypes = [];
            if (mt && !this.unlockedMarbleTypes.includes(mt)) this.unlockedMarbleTypes.push(mt);
            if (!Array.isArray(this.unlockedMarbles)) this.unlockedMarbles = [];
            if (mt && !this.unlockedMarbles.includes(mt)) this.unlockedMarbles.push(mt);
            if (!this.unlockedWeights) this.unlockedWeights = {};
            const current = this.unlockedWeights[mt] || 0;
            this.unlockedWeights[mt] = Math.max(current, CONFIG.probabilities?.[mt] || 0) + Math.floor(boost * 1.5);

            // 2. 立即赠予 1 颗该属性弹珠加入本局可用弹珠池，并登记 guaranteedNextRound 保证下一回合/立即兑现
            if (mt) {
                if (!Array.isArray(this.guaranteedNextRound)) this.guaranteedNextRound = [];
                this.guaranteedNextRound.push(mt);
                const giftedMarble = new MarbleDefinition(mt);
                if (!Array.isArray(this.marblesPool)) this.marblesPool = [];
                this.marblesPool.push(giftedMarble);
                if (Array.isArray(this.marblePool)) this.marblePool.push(giftedMarble);

                // 若当前正好停留在未投珠的研磨工坊准备态，立即将队列中的 1 颗白胚珠替换为找回的弹珠
                if (this.workshopState?.active
                    && ['ready', 'choice'].includes(this.workshopState.status)
                    && Array.isArray(this.marbleQueue)
                    && this.marbleQueue.length > 0
                    && !this.marbleQueue.some(m => m?.type === mt)) {
                    const whiteIdx = this.marbleQueue.findIndex(m => m?.type === 'white');
                    if (whiteIdx >= 0) {
                        this.marbleQueue[whiteIdx] = new MarbleDefinition(mt);
                        if (Array.isArray(this.workshopState.marbleTypes) && whiteIdx < this.workshopState.marbleTypes.length) {
                            this.workshopState.marbleTypes[whiteIdx] = mt;
                        }
                        if (Array.isArray(this.workshopState.pack?.marbleTypes) && whiteIdx < this.workshopState.pack.marbleTypes.length) {
                            this.workshopState.pack.marbleTypes[whiteIdx] = mt;
                        }
                        if (typeof this.workshop_renderHud === 'function') this.workshop_renderHud();
                    }
                }
            }

            const display = CONFIG.ui?.attributeDisplay?.[mt]?.name || mt;
            const fragments = _grantRelicResourcePack(this);
            if (rewardOnlyTypes.has(mt)) {
                if (window.showToast) showToast(`已解锁【${display}】弹珠，底部奖励区权重提升，获得 ${fragments} 局内碎片！`);
            } else {
                if (!this.assimilationBoostRounds) this.assimilationBoostRounds = {};
                if (!this.doubleAssimilationBoostRounds) this.doubleAssimilationBoostRounds = {};
                this.assimilationBoostRounds[mt] = Infinity;
                this.doubleAssimilationBoostRounds[mt] = Infinity;
                if (window.showToast) showToast(`已解锁【${display}】弹珠并赠予 1 颗入池，获得 ${fragments} 局内碎片！`);
            }
        } else if (relic.effect === 'assimilation_surge') {
            // [兼容旧存档] 保留旧效果处理
            const mt = relic.marbleType;
            if (!this.guaranteedNextRound) this.guaranteedNextRound = [];
            this.guaranteedNextRound.push(mt);
            this.guaranteedNextRound.push(mt);
            if (!this.assimilationBoostRounds) this.assimilationBoostRounds = {};
            if (!this.doubleAssimilationBoostRounds) this.doubleAssimilationBoostRounds = {};
            this.assimilationBoostRounds[mt] = 2;
            this.doubleAssimilationBoostRounds[mt] = 2;
            const display = CONFIG.ui?.attributeDisplay?.[mt]?.name || mt;
            if (window.showToast) showToast(`${relic.name}已启动！${display} 同化率 x${CONFIG.gameplay.assimilationDoubleMultiplier || 2}（持续 2 回合）。`);
            _grantRelicResourcePack(this);
        } else if (relic.effect === 'pure_essence') {
            const packFragments = _grantRelicResourcePack(this);
            if (window.showToast) showToast(`纯净精华已转化为资源包 +${packFragments}，去局内商店消费。`);
        }
        
        if (relic.unlocks) {
            const keys = Array.isArray(relic.unlocks) ? relic.unlocks : [relic.unlocks];
            const boost = relic.boost || 10;
            if (!this.unlockedWeights) this.unlockedWeights = {};
            if (!this.guaranteedNextRound) this.guaranteedNextRound = [];

            keys.forEach(key => {
                const current = this.unlockedWeights[key] || 0;
                this.unlockedWeights[key] = Math.max(current, CONFIG.probabilities?.[key] || 0) + Math.floor(boost * 1.5);
                _grantRelicResourcePack(this, 0.35);
            });
            if (window.showToast) showToast(`相关弹珠权重已提升，并获得局内资源补给。`);
        }

        // 战斗中补发本轮幻影。非战斗阶段交给开战钩子，不往基础弹匣写临时弹药。
        if (relic.effect === 'mirror_magazine' && this.phase === 'combat') {
            const queueKey = this.ammoQueue?.length ? 'ammoQueue' : '_chargedAmmoQueue';
            const queue = this[queueKey];
            if (queue?.length && !queue.some(shot => shot?._isMirrorPhantom)) {
                const phantom = buildMirrorMagazinePhantomShot(queue, countRelic(this, 'mirror_magazine'));
                if (phantom) {
                    if (queue === this.workshopRun?.baseMagazine) this[queueKey] = queue.slice();
                    this[queueKey].push(phantom);
                    this._mirrorMagazineRound = this.round || 1;
                    this.ui_updateAmmoUI?.();
                    if (window.showToast) showToast('镜像弹夹已装填幻影弹（此后每回合自动触发）！');
                }
            }
        } else if (relic.effect === 'element_injector') {
            if (window.showToast) showToast('元素注入器已激活：每回合首发自动吸收其余弹药属性！');
        } else if (relic.effect === 'echo_reverberation') {
            // 旧存档的队列可能共用同一配方，applyRelicEcho 的回执保证只追补一次。
            for (const queue of [this.ammoQueue, this._chargedAmmoQueue, this.workshopRun?.baseMagazine]) {
                for (const shot of queue || []) {
                    if (shot) applyRelicEcho(shot);
                }
            }
            this.ui_updateAmmoUI?.();
        } else if (relic.effect === 'chaos_pact') {
            // 立即获得 3 个随机稀有符文 + 设置永久伤害倍率
            this._grantRunesByRarity('rare', 3);
            this.chaosPactDamageMult = (this.chaosPactDamageMult || 1) * 2.0;
            if (window.showToast) showToast(`混沌契约已签订！子弹伤害 ×2，但研磨阶段被禁用。`);
        }
        // ============================================================================

        // [技能来源扩展] 拾取任意遗物后重算技能并集（unlock_skill 遗物据此解锁对应主动技能）
        if (typeof this.combat_recomputeActiveSkills === 'function') {
            this.combat_recomputeActiveSkills();
        }

        if (!options.skipClose) {
            this.ui_closeRelicSelection({ outcome: 'selected', sessionId: relicSession?.id });
        }
        return true;
    },

    ui_resumeRelicReturnState(returnState = {}, options = {}) {
        if (returnState.phase === 'gathering') {
            if (typeof this.phase_gathering_attemptComplete === 'function') this.phase_gathering_attemptComplete();
            return true;
        }
        if (returnState.phase === 'selection') {
            if (typeof this.phase_switchPhase === 'function') this.phase_switchPhase('selection');
            if (typeof this.ui_refreshSelectionModeUI === 'function') this.ui_refreshSelectionModeUI();
            return true;
        }
        if (returnState.phase === 'round_start_resolver') {
            if (options.rewardCompleted) {
                return typeof this.sys_startRoundStartResolver === 'function'
                    ? this.sys_startRoundStartResolver()
                    : false;
            }
            return typeof this.sys_continueRoundStartResolver === 'function'
                ? this.sys_continueRoundStartResolver(options.rewardId || null)
                : false;
        }
        if (returnState.phase === 'shop') {
            if (typeof this.phase_switchPhase === 'function') this.phase_switchPhase('shop');
            if (typeof this.ui_renderShop === 'function') this.ui_renderShop();
            return true;
        }
        if (returnState.phase === 'training') {
            if (typeof this.phase_switchPhase === 'function') this.phase_switchPhase('training');
            return true;
        }
        if (typeof this.sys_initSelectionPhase === 'function') this.sys_initSelectionPhase();
        return true;
    },

    /**
     * 跳过遗物选择 → 进入局内商店。The session is settled before
     * granting the bonus so click/Escape races cannot pay twice.
     */
    ui_skipRelic(options = {}) {
        const session = this._relicOverlaySession;
        if (!session?.active || session.settled) return false;
        if (options.sessionId && options.sessionId !== session.id) return false;
        session.settled = true;
        const returnState = { ...(session.returnState || { phase: this.stateBeforeRelic }) };
        const rewardId = session.rewardId || null;
        const returnFocus = session.previousFocus || null;
        if (rewardId && typeof this.sys_completeRoundStartReward === 'function') {
            this.sys_completeRoundStartReward(rewardId);
        }

        const skipBonus = ((CONFIG.gameplay || {}).runShopSkipRelicBonus || 0);
        if (skipBonus > 0) {
            this.runFragments = (this.runFragments || 0) + skipBonus;
        }
        if (window.showToast) showToast(skipBonus > 0 ? `放弃遗物，获得 ${skipBonus} 局内碎片` : "放弃遗物，前往商人");
        this.ui_closeRelicSelection({
            resume: false,
            restoreFocus: false,
            outcome: 'skipped',
            sessionId: session.id,
        });
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        this._relicSkippedThisRound = true;
        if (typeof this.ui_showRunShop === 'function') {
            this.ui_showRunShop(() => {
                this.ui_resumeRelicReturnState(returnState, { rewardCompleted: true });
            }, { reason: 'skip_relic', returnFocus });
        } else {
            this.ui_resumeRelicReturnState(returnState, { rewardCompleted: true });
        }
        return true;
    },

    /**
     * 关闭界面并恢复
     */
    ui_closeRelicSelection(options = {}) {
        closeInfoBubble();
        const session = this._relicOverlaySession;
        if (!session?.active) return false;
        if (options.sessionId && options.sessionId !== session.id) return false;
        session.active = false;
        const returnState = { ...(session.returnState || { phase: this.stateBeforeRelic }) };
        const rewardId = session.rewardId || null;
        const overlay = document.getElementById('phase-relic');
        if (overlay) {
            overlay.style.display = 'none';
            overlay.classList.remove('active-phase');
            overlay.classList.remove('relic-debug-picker');
            overlay.classList.add('hidden-phase');
            overlay.style.pointerEvents = 'none';
            if (session.keydownHandler) overlay.removeEventListener('keydown', session.keydownHandler);
        }
        const pauseToken = session.pauseToken;
        session.pauseToken = null;
        this._relicOverlayPauseLeaseToken = null;
        if (this._relicOverlaySession === session) this._relicOverlaySession = null;
        this.relicSelectionContext = null;
        this._lastRelicSelectionOptions = null;
        this.relicRerollUsed = false;
        this.relicOverlayReturnState = null;
        this.stateBeforeRelic = null;
        if (pauseToken && typeof this.sys_releasePauseLease === 'function') {
            this.sys_releasePauseLease(pauseToken);
        }
        try {
            if (options.resume !== false) {
                this.ui_resumeRelicReturnState(returnState, { rewardId, rewardCompleted: false });
            }
        } finally {
            if (options.restoreFocus !== false) {
                _restoreFocusAfterOverlayClose(this, session.previousFocus);
            }
        }
        return true;
    },

    /**
     * [UI] 渲染商店内容
     */
    ui_renderShop(options = {}) {
        _ensureShopRelicStyles();
        closeInfoBubble();
        const shopPanel = document.getElementById('phase-shop');
        const cofferLabel = document.getElementById('shop-coffer-label');
        const levelPips = (level, maxLevel) => {
            // Repeatable debug purchases have no meaningful finite pip track.
            if (maxLevel > 10) return '';
            const pips = Array.from({ length: maxLevel }, (_, i) =>
                i < level ? '<i class="is-filled"></i>' : '<i></i>');
            return `<span class="shop-level-pips" aria-hidden="true">${pips.join('')}</span>`;
        };
        if (isCampaign100fMode(this)) {
            const account = getCampaignMetaState(this);
            const tabs = document.getElementById('shop-category-tabs');
            const items = document.getElementById('shop-items-container');
            const currency = document.getElementById('shop-currency-display');
            const resources = document.getElementById('shop-resource-overview');
            const preview = document.getElementById('shop-upgrade-preview');
            const gate = getMetaProgressionDisclosure(this);
            if (!gate.metaProgression) {
                shopPanel?.setAttribute('data-meta-gate-state', gate.metaGateState);
                for (const el of [tabs, items, cofferLabel, currency, resources, preview]) {
                    if (el) el.textContent = '';
                }
                if (this.phase === 'shop') this.phase_switchPhase('meta');
                return;
            }
            shopPanel?.removeAttribute?.('data-meta-gate-state');
            if (cofferLabel) cofferLabel.textContent = '相位印记';
            if (currency) currency.textContent = account.metaPhaseImprints.toLocaleString();
            if (resources) resources.innerHTML = `<div class="shop-coffer"><span>随身晶萃</span><span class="alch-lcd">${(this.runVolatileAlphaExtract || 0).toLocaleString()}</span></div>`;
            if (preview) preview.textContent = '';
            if (tabs) {
                tabs.innerHTML = '<button type="button" role="tab" aria-selected="true">相位烙印工坊</button>';
            }
            if (items) {
                items.innerHTML = '';
                for (const talent of CAMPAIGN_TALENTS.filter(item => item.category !== 'core')) {
                    const level = Math.min(talent.maxLevel, Math.max(0, Math.floor(Number(account.ownedLevels[talent.id]) || 0)));
                    const cost = talent.costs[level];
                    const card = document.createElement('div');
                    card.className = 'shop-upgrade-card alch-riveted-panel flex flex-col gap-2';
                    const title = document.createElement('div');
                    title.className = 'shop-talent-heading';
                    title.innerHTML = `<strong>${talent.name} · ${talent.category}</strong>
                        <span class="shop-rank">${level}/${talent.maxLevel}${levelPips(level, talent.maxLevel)}</span>`;
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.textContent = level >= talent.maxLevel ? '满阶' : `刻录 · ${cost} 相位印记`;
                    if (level >= talent.maxLevel) button.className = 'shop-wax-seal';
                    button.disabled = level >= talent.maxLevel || account.metaPhaseImprints < cost;
                    button.addEventListener('click', () => this.meta_buyUpgrade(talent.id));
                    card.appendChild(title);
                    card.appendChild(button);
                    items.appendChild(card);
                    if (options.focusUpgrade === talent.id) button.focus?.({ preventScroll: true });
                }
            }
            return;
        }
        // @section:shop_resource_summary - 刷新商店资源摘要
        shopPanel?.removeAttribute?.('data-meta-gate-state');
        const categoryContainer = document.getElementById('shop-category-tabs');
        const itemsContainer = document.getElementById('shop-items-container');
        const currencyDisplay = document.getElementById('shop-currency-display');
        const resourceOverview = document.getElementById('shop-resource-overview');
        
        if (currencyDisplay) {
            const fragments = (typeof this.meta_getResourceCount === 'function')
                ? this.meta_getResourceCount('rune_fragments')
                : (this.saveData && this.saveData.runeFragments ? this.saveData.runeFragments : 0);
            currencyDisplay.innerText = fragments.toLocaleString();
        }

        if (resourceOverview) {
            // [v9 里程碑2] 将 8 种截断货币收敛为清晰的「双货币总览」（符文碎片 + 炼金精华），仅当旧档持有元素符文时附带展示
            resourceOverview.innerHTML = '';
            const primaryIds = ['rune_fragments', 'alchemy_essence'];
            primaryIds.forEach(id => {
                const res = META_SHOP_CONFIG.resources?.[id];
                if (!res) return;
                if (id === 'rune_fragments' && currencyDisplay) {
                    if (cofferLabel) cofferLabel.textContent = res.name;
                    return;
                }
                const amount = (typeof this.meta_getResourceCount === 'function')
                    ? this.meta_getResourceCount(res.id)
                    : 0;
                const item = document.createElement('div');
                item.className = 'shop-coffer';
                item.title = `${res.name}: ${amount.toLocaleString()}`;
                item.innerHTML = `
                    <span>${res.name}</span>
                    <span class="alch-lcd">${amount.toLocaleString()}</span>
                `;
                resourceOverview.appendChild(item);
            });
            const legacyTotal = Object.values(META_SHOP_CONFIG.resources || {})
                .filter(resource => resource.element)
                .reduce((count, resource) => count + ((typeof this.meta_getResourceCount === 'function') ? this.meta_getResourceCount(resource.id) : 0), 0);
            if (legacyTotal > 0) {
                const legacyBadge = document.createElement('div');
                legacyBadge.className = 'shop-coffer shop-legacy';
                legacyBadge.innerHTML = `<span>旧档元素符文（可优先抵扣）</span><span class="alch-lcd">${legacyTotal.toLocaleString()}</span>`;
                resourceOverview.appendChild(legacyBadge);
            }
        }
        
        const shopRuneCount = document.getElementById('shop-rune-count');
        if (shopRuneCount) {
            const total = Object.values(META_SHOP_CONFIG.resources).filter(resource => resource.element)
                .reduce((count, resource) => count + this.meta_getResourceCount(resource.id), 0);
            shopRuneCount.textContent = `${total}个符文`;
        }
        const debugShopDisabled = typeof localStorage !== 'undefined'
            && localStorage.getItem('echo_debug_shop') === '0';
        const debugShopEnabled = !debugShopDisabled && (
            CONFIG.debugShopDefaultEnabled === true
            || CONFIG.debug === true
            || this.debugMode === true
            || (typeof localStorage !== 'undefined' && localStorage.getItem('echo_debug_shop') === '1')
        );
        if (this.meta_currentShopCategory === 'debug' && !debugShopEnabled) {
            this.meta_currentShopCategory = 'attribute';
        }
        
        // @section:shop_category_navigation - 渲染单行摘要条与分类
        const renderShopPreview = (upgrade, state, cardEl) => {
            const preview = document.getElementById('shop-upgrade-preview');
            if (!preview || !upgrade || !state) return;
            document.querySelectorAll('#shop-items-container .shop-upgrade-card.previewing').forEach(el => el.classList.remove('previewing'));
            if (cardEl) cardEl.classList.add('previewing');
            const category = META_SHOP_CONFIG.categories[upgrade.category] || {};
            const resDef = state.resDef || META_SHOP_CONFIG.resources.rune_fragments;
            this.meta_selectedShopUpgradeId = upgrade.id;
            const costText = upgrade.unavailableReason ? '暂不可购' : state.isMax
                ? (upgrade.temporary ? '下局生效' : '已满级')
                : `${state.cost.toLocaleString()} ${resDef.name}`;
            preview.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-bottom:8px;background:#121723;border:1px solid #2b3342;border-radius:0px;font-size:11px;color:#cbd3dc;min-height:30px;box-sizing:border-box;';
            preview.innerHTML = `
                <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#f0f3f5;font-weight:700;">
                    <span>${upgrade.icon || ''}</span>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${upgrade.name}</span>
                    <span style="color:#a9b2bc;font-weight:400;">· ${category.name || upgrade.category} · ${state.levelText}</span>
                </span>
                <span style="flex:0 0 auto;color:#f3dfaa;font-weight:700;white-space:nowrap;">${costText}</span>
            `;
        };

        if (categoryContainer) {
            categoryContainer.innerHTML = '';
            for (let catId in META_SHOP_CONFIG.categories) {
                if (catId === 'debug' && !debugShopEnabled) continue;
                const cat = META_SHOP_CONFIG.categories[catId];
                const isActive = this.meta_currentShopCategory === catId;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.setAttribute('aria-pressed', String(isActive));
                btn.textContent = cat.name;
                btn.onclick = () => {
                    closeInfoBubble();
                    this.meta_currentShopCategory = catId;
                    this.ui_renderShop();
                };
                categoryContainer.appendChild(btn);
            }
        }

        // @section:shop_upgrade_cards - 渲染升级商品卡
        if (itemsContainer) {
            const shopPhase = document.getElementById('phase-shop');
            const fineHover = window.matchMedia?.('(any-hover: hover) and (any-pointer: fine)');
            let pointerBrowsing = false;
            // Pointer-driven focus can precede click, including on touch-enabled desktops.
            if (shopPhase) {
                shopPhase.onpointerdown = () => { pointerBrowsing = true; };
                shopPhase.onkeydown = event => {
                    if (event.key === 'Tab') pointerBrowsing = false;
                };
            }
            const selectedId = options.focusUpgrade || this.meta_selectedShopUpgradeId;
            const scrollTop = itemsContainer.scrollTop;
            let selectedCard = null;
            let fallbackCard = null;
            itemsContainer.innerHTML = '';
            const upgrades = META_SHOP_CONFIG.upgrades.filter(u =>
                u.category === this.meta_currentShopCategory && (!u.debugOnly || debugShopEnabled)
            );
            
            upgrades.forEach(upgrade => {
                const isTemporary = upgrade.temporary || false;
                const currentData = isTemporary ? (this.saveData.temporaryUpgrades || {}) : (this.saveData.upgrades || {});
                const level = metaUpgradeLevel(upgrade, currentData);
                const isMax = level >= upgrade.maxLevel;
                const cost = (typeof this.meta_calculateUpgradeCost === 'function') ? this.meta_calculateUpgradeCost(upgrade, level) : 0;
                const rawResourceId = upgrade.cost.resourceId || 'rune_fragments';
                const rawPlayerHas = (typeof this.meta_getResourceCount === 'function') ? this.meta_getResourceCount(rawResourceId) : 0;
                const useFragmentFallback = rawResourceId !== 'rune_fragments' && rawPlayerHas < cost;
                const resourceId = useFragmentFallback ? 'rune_fragments' : rawResourceId;
                const effectiveCost = useFragmentFallback ? Math.max(1, cost * 4) : cost;
                const resDef = META_SHOP_CONFIG.resources[resourceId] || META_SHOP_CONFIG.resources.rune_fragments;
                const playerHas = (typeof this.meta_getResourceCount === 'function') ? this.meta_getResourceCount(resourceId) : 0;
                const canAfford = playerHas >= effectiveCost;

                const card = document.createElement('div');
                card.className = 'shop-upgrade-card alch-riveted-panel flex flex-col gap-2 relative overflow-hidden group';
                card.style.opacity = '1';
                card.tabIndex = 0;
                const levelText = isTemporary
                    ? (level > 0 ? '已购' : '未购买')
                    : `${isMax ? '已满级' : '当前'} ${level}/${upgrade.maxLevel} 级`;
                const previewState = { level, levelText, isMax, cost: effectiveCost, resDef };
                const isDebugRelicPicker = upgrade.effect && upgrade.effect.type === 'debug_pick_any_relic';
                const debugStartRelicIds = isDebugRelicPicker
                    ? (Array.isArray(this.saveData?.debugStartRelicIds)
                        ? this.saveData.debugStartRelicIds
                        : (this.saveData?.debugStartRelicId ? [this.saveData.debugStartRelicId] : []))
                    : [];
                const selectedDebugRelicNames = debugStartRelicIds
                    .map(id => RELIC_DB.find(r => r.id === id)?.name || id)
                    .join('、');

                const topRow = document.createElement('div');
                topRow.className = 'flex justify-between items-center gap-2';

                const iconGroup = document.createElement('div');
                iconGroup.className = 'flex items-center gap-2.5 min-w-0';

                const iconBg = document.createElement('div');
                iconBg.className = 'w-9 h-9 flex items-center justify-center text-lg shrink-0';
                iconBg.style.cssText = 'background:#0a0d12;border:1px solid #3c4657;border-radius:0px;';
                iconBg.innerText = upgrade.icon;

                const nameGroup = document.createElement('div');
                nameGroup.className = 'min-w-0';
                nameGroup.innerHTML = `<div class="text-sm font-bold truncate" style="color:#f0f3f5;">${upgrade.name}</div><div class="text-[11px]" style="color:#cbd3dc;">${isTemporary ? '仅下一局' : '永久强化'}</div>`;

                iconGroup.appendChild(iconBg);
                iconGroup.appendChild(nameGroup);

                const rightTopGroup = document.createElement('div');
                rightTopGroup.className = 'flex items-center gap-1.5 shrink-0';

                const levelBadge = document.createElement('div');
                levelBadge.className = 'shop-rank';
                levelBadge.innerHTML = isDebugRelicPicker
                    ? (debugStartRelicIds.length > 0 ? `已选 ${debugStartRelicIds.length}` : '未选')
                    : levelText + (isTemporary ? '' : levelPips(level, upgrade.maxLevel));

                const infoBtn = document.createElement('button');
                infoBtn.type = 'button';
                infoBtn.className = 'shop-info-btn';
                infoBtn.setAttribute('aria-label', `查看 ${upgrade.name} 详情`);
                infoBtn.textContent = 'ⓘ';
                const fullDesc = _purifySpText(
                    selectedDebugRelicNames
                        ? `${upgrade.desc}（当前开局遗物：${selectedDebugRelicNames}）`
                        : (upgrade.unavailableReason || (upgrade.id === 'sp_regen' ? firstShotChargeDescription(upgrade, level) : upgrade.desc))
                );
                infoBtn.onclick = (e) => {
                    e.stopPropagation();
                    const category = META_SHOP_CONFIG.categories[upgrade.category] || {};
                    const items = [
                        { label: '效果说明', value: fullDesc, tone: 'main' },
                        { label: '当前状态', value: levelText, tone: 'gold' },
                    ];
                    if (!upgrade.unavailableReason && !isMax) {
                        items.push({ label: '升级花费', value: `${effectiveCost.toLocaleString()} ${resDef.name}` });
                    }
                    if (upgrade.unavailableReason) {
                        items.push({ label: '限制说明', value: upgrade.unavailableReason, tone: 'warn' });
                    }
                    openInfoBubble(infoBtn, {
                        title: upgrade.name,
                        badge: `${category.name || upgrade.category} · ${isTemporary ? '仅下一局' : '永久强化'}`,
                        items,
                        game: this,
                    });
                };

                rightTopGroup.appendChild(levelBadge);
                rightTopGroup.appendChild(infoBtn);
                topRow.appendChild(iconGroup);
                topRow.appendChild(rightTopGroup);

                const desc = document.createElement('div');
                desc.className = 'shop-upgrade-desc text-[11px] leading-snug';
                desc.style.cssText = 'color:#cbd3dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:0;';
                if (upgrade.unavailableReason) desc.classList.remove('shop-upgrade-desc');
                desc.innerText = _makeShortL0Summary(fullDesc, 26);

                const bottomRow = document.createElement('div');
                bottomRow.className = 'flex items-center justify-between pt-1.5';
                bottomRow.style.borderTop = '1px solid #2b3342';

                if (upgrade.unavailableReason) {
                    const button = document.createElement('button');
                    button.disabled = true;
                    button.className = 'px-3 py-1.5 text-xs font-bold cursor-not-allowed';
                    button.style.cssText = 'background:var(--ea-surface-1);border:1px dashed var(--ea-border-default);color:var(--ea-text-muted);border-radius:0px;opacity:1;';
                    button.textContent = upgrade.unavailableReason;
                    button.setAttribute('aria-disabled', 'true');
                    button.setAttribute('aria-label', `${upgrade.name}暂不可购买，${upgrade.unavailableReason}`);
                    bottomRow.appendChild(button);
                } else if (isMax) {
                    bottomRow.innerHTML = isTemporary
                        ? '<span class="text-xs font-bold">已购 · 下一局生效</span>'
                        : '<span class="shop-wax-seal">满阶</span>';
                } else {
                    const costGroup = document.createElement('div');
                    costGroup.className = 'flex items-center gap-1';
                    costGroup.innerHTML = `<span class="text-xs font-bold" style="color:${canAfford ? '#f0f3f5' : '#fca5a5'};">${effectiveCost.toLocaleString()} ${resDef.name}</span>`;

                    const buyBtn = document.createElement('button');
                    buyBtn.className = 'px-3 py-1.5 text-xs font-bold transition-all';
                    const shortfall = Math.max(0, effectiveCost - playerHas);
                    buyBtn.disabled = !canAfford;
                    buyBtn.setAttribute('aria-disabled', canAfford ? 'false' : 'true');
                    const availableAction = isDebugRelicPicker ? '选择'
                        : isTemporary ? '购买' : `升至 ${level + 1} 级`;
                    const action = canAfford ? availableAction : `还差 ${shortfall} ${resDef.name}`;
                    buyBtn.style.cssText = canAfford
                        ? 'background:var(--ea-surface-2);border:2px solid var(--ea-border-strong);color:var(--ea-text-primary);border-radius:0px;cursor:pointer;opacity:1;'
                        : 'background:var(--ea-surface-1);border:1px dashed var(--ea-border-default);color:var(--ea-text-muted);border-radius:0px;cursor:not-allowed;opacity:1;';
                    buyBtn.title = action;
                    buyBtn.setAttribute('aria-label', canAfford
                        ? `${upgrade.name}，${action}，花费 ${effectiveCost} ${resDef.name}`
                        : `${upgrade.name}，${action}`);
                    buyBtn.innerText = action;
                    buyBtn.onclick = (e) => {
                        e.stopPropagation();
                        if (!canAfford) return;
                        closeInfoBubble();
                        if (typeof this.meta_buyUpgrade === 'function') this.meta_buyUpgrade(upgrade.id);
                    };

                    bottomRow.appendChild(costGroup);
                    bottomRow.appendChild(buyBtn);
                }
                
                card.appendChild(topRow);
                card.appendChild(desc);
                card.appendChild(bottomRow);
                const selectPreview = () => {
                    if (this.meta_selectedShopUpgradeId !== upgrade.id) renderShopPreview(upgrade, previewState, card);
                };
                card.onclick = event => {
                    if (!event.target.closest('button')) selectPreview();
                };
                // Real motion avoids another hover when reflow moves a card below a stationary pointer.
                card.onpointermove = event => {
                    if (event.pointerType === 'mouse' && event.buttons === 0
                        && !event.sourceCapabilities?.firesTouchEvents && fineHover?.matches
                        && !event.target.closest('button')) selectPreview();
                };
                card.addEventListener('focusin', event => {
                    if (!pointerBrowsing && event.target.matches(':focus-visible')) selectPreview();
                });
                
                itemsContainer.appendChild(card);
                const entry = { upgrade, previewState, card };
                fallbackCard ??= entry;
                if (upgrade.id === selectedId) selectedCard = entry;
            });
            // @section:shop_initial_preview - 保留所查看或购买的商品
            const result = selectedCard || fallbackCard;
            if (result) {
                renderShopPreview(result.upgrade, result.previewState, result.card);
                if (options.focusUpgrade === result.upgrade.id) result.card.focus?.({ preventScroll: true });
                itemsContainer.scrollTop = scrollTop;
            } else {
                const preview = document.getElementById('shop-upgrade-preview');
                if (preview) preview.innerHTML = '';
            }
        }
    },

    /**
     * 走私者系列辅助方法：按稀有度立即给予符文
     * @param {string} rarity - 'common' | 'rare' | 'epic' | 'legendary'
     * @param {number} count - 给予数量
     */
    _grantRunesByRarity(rarity, count) {
        try {
            // 直接使用模块级导入的 RUNE_DB
            const pool = RUNE_DB.filter(r => r.rarity === rarity);
            if (pool.length === 0) {
                console.warn('[_grantRunesByRarity] 没有匹配的符文：', rarity);
                return;
            }
            if (!this.runeInventory) this.runeInventory = [];
            if (!this.runeLootItems) this.runeLootItems = [];
            if (!Array.isArray(this.runeGrid) || this.runeGrid.length < 9) {
                this.runeGrid = Array(9).fill(null);
            }
            let autoEquippedCount = 0;
            for (let i = 0; i < count; i++) {
                const picked = pool[Math.floor(Math.random() * pool.length)];
                const entry = { id: picked.id, level: 1 };
                // [v9] 优先自动填入 3×3 首个空位立即生效，满格后再入背包
                const emptyIdx = this.runeGrid.findIndex(cell => !cell);
                if (emptyIdx >= 0) {
                    this.runeGrid[emptyIdx] = entry;
                    autoEquippedCount++;
                } else {
                    this.runeInventory.push(entry);
                }
            }
            // [v9] 修复拼写错（ui_updateRuneInventory → _ui_updateRuneInventoryDisplay）并即时重算符文词条
            if (typeof this.ui_updateRuneGrid === 'function') this.ui_updateRuneGrid();
            if (typeof this._ui_updateRuneInventoryDisplay === 'function') this._ui_updateRuneInventoryDisplay();
            if (autoEquippedCount > 0 && window.showToast) {
                showToast(`✨ ${autoEquippedCount} 枚符文已自动装配至炼金盘并立即生效`);
            }
        } catch(e) {
            console.error('[_grantRunesByRarity] 异常:', e);
        }
    },
};
