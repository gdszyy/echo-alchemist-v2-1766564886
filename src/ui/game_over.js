/**
 * game_over.js - 每局结束结算页面 UI 子系统
 *
 * 职责：
 * - 渲染横向回合节点图（标注 Boss 回合）
 * - 展示本局统计：总伤害、击杀数、持有遗物
 * - 展示本局收获：结算符文碎片数量、获得的符文列表
 * - 提供三个操作按钮：前往商店 / 再来一局 / 返回首页
 *
 * Mixin 规范：
 * - 所有方法挂载在 game_over_mixin 对象上，通过 core.js 的 bind(this) 注入
 * - 读取 Game 实例状态时使用 this.xxx（Mixin 正常用法）
 * - 不直接修改 Game 实例状态，仅读取并渲染
 */

import { RUNE_DB } from '../rune_config.js';
import { RELIC_DB, BOSS_DB, CONFIG, META_SHOP_CONFIG } from '../config.js';
import { getRuneId } from '../rune_system.js';
import { normalizeBossKey } from '../utils/boss_schedule_utils.js';
import { pxIconHtml } from '../pixel/icon_html.js';
import { buildAmmoPlateModel } from './bullet_card.js';
import { RARITY_TOKENS } from './kit/tokens.js';
import { renderAmmoPlateHtml } from '../pixel/dom_cards.js';
import { playRunFinaleCeremony } from './ceremony_director.js';
import { formatObservationLog, ENDING_DEFINITIONS, hasAllFiveAnchorClues } from '../data/narrative_fragments.js';
import { ensureNarrativeProgress } from '../campaign/eca_companion.js';
import { buildCampaignCrossEraSettlement, isCampaign100fMode } from '../campaign/campaign_meta_economy.js';
import {
    getMetaProgressionDisclosure, shouldShowMetaProgression, isOnboardingActive, hasSeenFeatureTip, markFeatureTipSeen,
} from './progressive_disclosure.js';
import { ONBOARDING_COPY } from '../data/progression_manifest.js';
import { onboardingDirector } from '../systems/onboarding_director.js';
import { renderCrossEraCutscene } from './cross_era_cutscene_ui.js';

// ==================== Boss 元数据（用于节点图标注） ====================
const BOSS_MARK = `<svg class="report-boss-mark" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2">
    <path d="m2 4 5 5 5-6 5 6 5-5-2 12-8 6-8-6zM7 13l3 2m7-2-3 2"/>
</svg>`;
const BOSS_META = {
    // Mini-Boss
    ignis:    { name: '炎核', color: '#f97316', isBig: false },
    glacies:  { name: '冰晶', color: '#06b6d4', isBig: false },
    mikro:    { name: '微核', color: '#c084fc', isBig: false },
    devourer: { name: '噬界', color: '#6b7280', isBig: false },
    // Big-Boss
    viridis:  { name: '翠毒', color: '#22c55e', isBig: true },
    tesla:    { name: '雷皇', color: '#a855f7', isBig: true },
    chimera:  { name: '奇美拉', color: '#ef4444', isBig: true },
    custos:   { name: '库斯托斯', color: '#f59e0b', isBig: true },
    ouroboros:{ name: '衔尾蛇', color: '#f59e0b', isBig: true },
    arche:    { name: '阿刻', color: '#e879f9', isBig: true },
};

// Keyboard ownership belongs to the mounted report, not the campaign save.
const reportKeyHandlers = new WeakMap();

function detachReportKeys(container) {
    const handler = reportKeyHandlers.get(container);
    if (!handler) return;
    document.removeEventListener('keydown', handler);
    reportKeyHandlers.delete(container);
}

export const game_over_mixin = {

    /**
     * @method _gameover_triggerPhase
     * @description 触发游戏结束阶段切换，由 game_phase.js 中 gameOver 设为 true 后调用。
     * 使用 run 生命周期调度器延迟切换，确保渲染循环安全退出，且旧局回调不能复活终局。
     */
    _gameover_triggerPhase(lastRound = this.round, breachedBy = null, opts = {}) {
        const campaign = isCampaign100fMode(this);
        const pityRuneId = !campaign && breachedBy?.type === 'boss' ? this._triggerPityDrop(breachedBy) : null;
        // 在局内碎片清零前收集完整快照；结算完成后把真实写入值附加到同一对象，
        // 再传给延迟渲染，避免 gameover_show 从已清零状态重算收益。
        const snapshot = this._gameover_collectSnapshot(lastRound, breachedBy);
        snapshot.isCampaignArcheVictory = Boolean(campaign && opts.isCampaignArcheVictory && opts.victory);
        snapshot.victory = Boolean(opts.victory);
        snapshot.pityRuneName = RUNE_DB.find(rune => rune.id === pityRuneId)?.name;
        if (campaign) {
            // 以闭眼时的两道门为准；WP-2 成功结算后，实时世界已是下一世。
            snapshot.metaGateState = getMetaProgressionDisclosure(this).metaGateState;
            const elementSettlement = this.sys_settleRunElementRunes?.({
                round: lastRound, outcome: opts.victory ? 'victory' : 'defeat', fragmentCredit: 0,
            });
            snapshot.elementRuneSettlement = elementSettlement?.receipt || { fragmentsCredited: 0, essenceCredited: 0, credited: [] };
            snapshot.settledRuneFragments = 0;
            if (!opts.victory) {
                snapshot.crossEraSettlement = buildCampaignCrossEraSettlement(this);
                if (!snapshot.crossEraSettlement.ok) snapshot.elementRuneSettlement = null;
            }
            if (snapshot.elementRuneSettlement !== null) this.sys_clearRunState();
        } else {
        // ==================== [v2 局内符文碎片结算] ====================
        // 局结束时把未消费的 runFragments 按比例转换为 saveData.runeFragments
        // 避免玩家屯币不花。比例由 CONFIG.gameplay.runShopEndOfRunFragmentSettle 控制。
        const cfg = (CONFIG && CONFIG.gameplay) || {};
        const ratio = cfg.runShopEndOfRunFragmentSettle != null ? cfg.runShopEndOfRunFragmentSettle : 0.3;
        const leftover = Math.max(0, this.runFragments || 0);
        const settled = Math.floor(leftover * ratio);
        const readMetaFragments = () => {
            if (typeof this.meta_getResourceCount === 'function') {
                return Math.max(0, Number(this.meta_getResourceCount('rune_fragments') || 0));
            }
            return Math.max(0, Number(
                this.saveData?.resources?.rune_fragments
                ?? this.saveData?.runeFragments
                ?? this.saveData?.currency
                ?? 0
            ));
        };
        const metaFragmentsBefore = readMetaFragments();
        const elementSettlement = this.sys_settleRunElementRunes?.({
            round: lastRound,
            outcome: this._isTutorialRunCleared ? 'victory' : 'defeat',
            fragmentCredit: settled,
        });
        // Compatibility for subsystem-only callers without the account backend.
        if (!elementSettlement && settled > 0) {
            if (typeof this.meta_addCurrency === 'function') {
                this.meta_addCurrency(settled);
            } else {
                if (!this.saveData) this.saveData = { runeFragments: 0, resources: { rune_fragments: 0 } };
                if (!this.saveData.resources) this.saveData.resources = {};
                this.saveData.resources.rune_fragments = (this.saveData.resources.rune_fragments || 0) + settled;
                this.saveData.runeFragments = this.saveData.resources.rune_fragments;
                this.saveData.currency = this.saveData.resources.rune_fragments;
            }
        }
        const metaFragmentsAfter = elementSettlement?.receipt?.fragmentBalanceAfter ?? readMetaFragments();
        const actualSettled = elementSettlement
            ? (elementSettlement.receipt?.fragmentsCredited || 0)
            : Math.max(0, metaFragmentsAfter - metaFragmentsBefore);
        Object.assign(snapshot, {
            runFragmentsRemaining: leftover,
            carryOutRatio: ratio,
            carryOutEligible: settled,
            settledRuneFragments: actualSettled,
            metaRuneFragmentsAfter: metaFragmentsAfter,
        });
        if (elementSettlement?.ok !== false) this.runFragments = 0;

        snapshot.elementRuneSettlement = elementSettlement?.receipt ?? null;

        // [局内存档] 游戏结束时清除局内存档，防止下次进入 meta 时错误提示继续游戏
        if (elementSettlement?.ok !== false) this.sys_clearRunState();
        }
        if (typeof this.ui_clearTransientOverlays === 'function') {
            this.ui_clearTransientOverlays();
        }
        // 延迟一帧，确保当前渲染帧安全完成；若期间 reset/new-run，生命周期 token 会拒绝旧回调。
        const enterGameOver = () => {
            this._gameoverSettlementSnapshot = snapshot;
            if (campaign && snapshot.crossEraSettlement) {
                this._crossEraStep = 0;
                this._crossEraStoryIndex = 0;
                this._crossEraAwakeningStarted = false;
            }
            this.phase_switchPhase('gameover');
            this.gameover_show(snapshot);
        };
        if (typeof document !== 'undefined' && document.body && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            playRunFinaleCeremony(this, {
                victory: !!opts.victory,
                round: lastRound,
                onCommit: enterGameOver,
            });
        } else if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
            this.sys_scheduleLifecycleTimeout(enterGameOver, 50);
        } else {
            enterGameOver();
        }
    },

    /**
     * @method gameover_show
     * @description 进入 gameover 阶段时调用，收集统计数据并渲染结算页面。
     */
    gameover_show(settlementSnapshot = null) {
        // 正常终局使用清零前传入的结算快照；兼容直接打开页面的调试入口。
        const snapshot = settlementSnapshot
            || (this.phase === 'gameover' && this._gameoverSettlementSnapshot)
            || this._gameover_collectSnapshot();
        // 渲染页面
        this._gameover_render(snapshot);
        // A failed settlement stays pending until retry. The receipt normally counted this run already.
        if (this.phase !== 'gameover' || snapshot.elementRuneSettlement === null || !isOnboardingActive(this)) return;
        this.onboarding_markRunCompleted?.(this._runId);
        const body = ONBOARDING_COPY.first_gameover;
        if (this.round < 5) {
            onboardingDirector.mount(this)?.showUnlockPlaque({ id: 'first_gameover', title: '首次结算', body });
        } else if (typeof document !== 'undefined' && !hasSeenFeatureTip(this, 'onboarding:first_gameover')) {
            // The director stops round guidance at R5. Keep the same farewell inside the report.
            const report = document.querySelector('#gameover-content .alch-scroll-list');
            if (!report) return;
            markFeatureTipSeen(this, 'onboarding:first_gameover', { persist: false });
            const plaque = document.createElement('aside');
            plaque.className = 'alch-onboard-plaque';
            plaque.setAttribute('role', 'status');
            plaque.style.position = 'static';
            plaque.textContent = body;
            report.prepend(plaque);
            setTimeout(() => plaque.remove(), 2500);
        }
    },

    _gameover_renderCampaignEndings(snapshot) {
        if (!snapshot?.isCampaignR100Victory) return '';
        const np = this.saveData?.narrativeProgress || {};
        const isCycle2Plus = (np.unlockedEndings?.length || 0) > 0 || (np.runCount || 1) >= 2;
        const allClues = hasAllFiveAnchorClues(np);
        const cards = ENDING_DEFINITIONS.map(def => {
            const locked = Boolean(def.requiresCycle2AndAllClues && !(isCycle2Plus && allClues));
            const chosen = snapshot.endingId === def.id;
            const lockHint = locked ? '（需二周目+集齐 5 锚点证据）' : '';
            const extraEndless = def.unlocksEndless && !locked
                ? `<button type="button" data-ending-choice="${def.id}" data-enter-endless="1" class="mt-2 px-2 py-1 text-[11px] font-bold border border-[#d4a644] bg-[#241b0c] text-[#fde68a]">进入 R101+ 无尽回响</button>`
                : '';
            return `
                <div class="r100-ending-card ${locked ? 'is-locked' : ''}" data-ending-choice="${def.id}" style="${chosen ? 'border-color:#4ade80;' : ''}">
                    <div class="flex items-center justify-between text-xs font-bold" style="color:#f3dfaa;">
                        <span>${def.title}</span>
                        <span class="text-[10px]" style="color:${locked ? '#94a3b8' : '#38bdf8'};">${def.tag}${lockHint}</span>
                    </div>
                    <div class="text-[11px] mt-1" style="color:#cbd3dc;">${def.summary}</div>
                    ${extraEndless}
                </div>
            `;
        }).join('');
        return `
            <div class="r100-ending-panel">
                <div class="text-xs font-bold tracking-wider" style="color:#fde68a;">✦ 首席之抉择 · 零号共振室</div>
                ${cards}
            </div>
        `;
    },

    /**
     * @method _gameover_collectSnapshot
     * @description 从当前 Game 实例状态中收集本局所有统计数据。
     * @returns {Object} 统计数据快照
     */
    _gameover_collectSnapshot(lastRound = this.round, breachedBy = null) {
        const totalRounds = Math.max(1, lastRound || 1);
        let breach = null;
        if (breachedBy) {
            const bossId = normalizeBossKey(breachedBy.bossType || breachedBy.bossId);
            const boss = BOSS_DB.find(entry => normalizeBossKey(entry.id) === bossId);
            const type = breachedBy.type;
            const name = type === 'boss' ? (boss?.name || '首领') : type === 'elite' ? '精英魔像' : '普通魔像';
            const lane = Math.floor((breachedBy.pos.x - this.combatGridLeftX) / this.enemyWidth);
            const column = Number.isFinite(lane) ? Math.max(1, Math.min(CONFIG.gameplay.enemyCols, lane + 1)) : null;
            breach = { name, column };
        }

        // --- Boss 出现记录 ---
        // bossDefeatedLog: [{ bossId, bossName, round, isBigBoss }]
        const bossLog = (this.bossDefeatedLog || []).slice();

        const totalDamage = this.runDamageTotal || 0;

        // --- 击杀数 ---
        const killCount = this.runKillCount || 0;

        // --- 遗物列表 ---
        const relics = (this.ownedRelics || []).map(relicId => {
            const def = RELIC_DB.find(r => r.id === relicId);
            return def ? { id: relicId, name: def.name, icon: def.icon, rarity: def.rarity } : null;
        }).filter(Boolean);

        // --- 符文碎片（本局新增量） ---
        const runeFragmentsGained = this.runRuneFragmentsGained || 0;

        const runesGained = [];
        for (const [location, entries] of [['已装备', this.runeGrid], ['背包', this.runeInventory]]) {
            for (const entry of entries || []) {
                const def = RUNE_DB.find(r => r.id === getRuneId(entry));
                if (!def) continue;
                const level = Number.isInteger(entry.level) && entry.level > 0 ? entry.level : 1;
                runesGained.push({ ...def, level, location });
            }
        }

        const terminalAmmo = Array.isArray(this._lastFiredAmmoSnapshot)
            ? this._lastFiredAmmoSnapshot.filter(Boolean).map((recipe, index) => {
                const plate = buildAmmoPlateModel(recipe, index, { round: this.round });
                // 仅保存末轮快照的展示内容，结算页切换标签不再读取战斗队列。
                return { ...plate.profile, rarity: plate.rarity, allChips: plate.allChips, recipe: { ...recipe } };
            })
            : [];

        return {
            totalRounds,
            tutorialVictory: this._isTutorialRunCleared === true,
            standardVictory: this._isStandardVictory === true,
            breach,
            bossLog,
            totalDamage,
            damagePartial: this.runDamagePartial === true,
            killCount,
            relics,
            runeFragmentsGained,
            runesGained,
            terminalAmmo,
        };
    },

    /**
     * @method _gameover_render
     * @description 将统计快照渲染到 #phase-gameover 容器中。
     * @param {Object} snapshot
     */
    _gameover_render(snapshot) {
        const container = document.getElementById('gameover-content');
        if (!container) return;
        detachReportKeys(container);
        const campaign = isCampaign100fMode(this);
        const gateState = campaign ? snapshot.metaGateState ?? getMetaProgressionDisclosure(this).metaGateState : null;
        const hideMeta = campaign && gateState !== 'unlocked';
        if (hideMeta) container.setAttribute('data-meta-gate-state', gateState);
        else container.removeAttribute?.('data-meta-gate-state');
        if (campaign && snapshot.crossEraSettlement) {
            this._gameover_renderCrossEraSettlement(container, snapshot);
            return;
        }

        container.classList?.remove('cross-era-active');
        container.parentElement?.classList?.remove('cross-era-active');
        container.classList?.add('alch-viewport-shell');
        const activeTab = container.querySelector?.('[data-go-tab][aria-selected="true"]')?.getAttribute?.('data-go-tab') || 'overview';
        const {
            totalDamage = 0,
            killCount = 0,
            elementRuneSettlement,
            standardVictory = false,
            relics = [],
            runesGained = [],
            terminalAmmo = [],
        } = snapshot;
        const fragmentCount = elementRuneSettlement?.fragmentsCredited;
        const fragmentSummary = Number.isFinite(fragmentCount) && fragmentCount >= 0
            ? `+${fragmentCount.toLocaleString()}`
            : (elementRuneSettlement === null ? '待结算' : '缺少记录');
        const damageText = Math.floor(totalDamage).toLocaleString();
        // The narrative formatter falls back to a defeat when there is no ending.
        const cleared = snapshot.victory || standardVictory || snapshot.tutorialVictory || snapshot.isCampaignArcheVictory;
        const observation = cleared && !snapshot.endingId ? '' : formatObservationLog(
            this.saveData?.narrativeProgress, { ...snapshot, round: snapshot.round ?? snapshot.totalRounds }, this
        );

        container.innerHTML = `
            <header class="alch-shell-header gameover-instruments">
                ${this._gameover_renderHeader(snapshot)}
                <div class="gameover-kpis">
                    <div class="alch-riveted-panel">
                        <span>${snapshot.damagePartial ? '已记录伤害' : '总伤害'}</span>
                        <span class="alch-lcd is-amber${damageText.length > 11 ? ' is-long' : ''}">${damageText}</span>
                    </div>
                    <div class="alch-riveted-panel">
                        <span>击杀数</span>
                        <span class="alch-lcd is-amber">${killCount.toLocaleString()}</span>
                    </div>
                    ${!hideMeta ? `<div class="alch-riveted-panel">
                        <span>带出碎片</span>
                        <span class="alch-lcd">${fragmentSummary}</span>
                    </div>` : ''}
                </div>
                <div class="alch-shell-tabs gap-1.5" role="tablist" aria-label="结算详情分页">
                    <button type="button" role="tab" data-go-tab="overview" aria-selected="${activeTab === 'overview'}"
                            class="alch-btn is-tab">
                        总览与历程
                    </button>
                    <button type="button" role="tab" data-go-tab="loadout" aria-selected="${activeTab === 'loadout'}"
                            class="alch-btn is-tab">
                        遗物与符文 (${relics.length + runesGained.length})
                    </button>
                    <button type="button" role="tab" data-go-tab="ammo" aria-selected="${activeTab === 'ammo'}"
                            class="alch-btn is-tab">
                        末轮弹药 (${terminalAmmo.length})
                    </button>
                </div>
            </header>
            <div class="alch-scroll-list" role="region" tabindex="0" aria-label="结算明细">
                ${observation ? `<div class="px-2.5 py-2 border border-[#3c4657] font-mono text-[11px] leading-snug" style="background:#0a0d16;color:#f3dfaa;">
                    ${observation}
                </div>` : ''}
                ${this._gameover_renderCampaignEndings(snapshot)}
                <div data-go-panel="overview" ${activeTab === 'overview' ? '' : 'hidden'}>
                    ${this._gameover_renderRoundTimeline(snapshot)}
                    ${hideMeta ? '' : this._gameover_renderHarvest(snapshot, { includeRunes: false })}
                </div>
                <div data-go-panel="loadout" ${activeTab === 'loadout' ? '' : 'hidden'}>
                    ${this._gameover_renderStats(snapshot)}
                    ${this._gameover_renderHarvest(snapshot, { runesOnly: true })}
                </div>
                <div data-go-panel="ammo" ${activeTab === 'ammo' ? '' : 'hidden'}>
                    ${this._gameover_renderLoadout(snapshot)}
                </div>
            </div>
            ${this._gameover_renderButtons({ elementRuneSettlement, standardVictory, allowMetaStore: !campaign })}
        `;

        container.querySelectorAll?.('[data-ending-choice]')?.forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.disabled || btn.classList.contains('is-locked')) return;
                const eid = btn.getAttribute('data-ending-choice');
                const np = ensureNarrativeProgress(this);
                if (!np.unlockedEndings.includes(eid)) np.unlockedEndings.push(eid);
                this.sys_saveData?.();
                if (eid === 'ending_b_watcher' && btn.dataset.enterEndless === '1') {
                    this.campaignMode = 'endless_101+';
                    this.round = 101;
                    this.gameOver = false;
                    this.meta_setCampaignMode?.('endless_101+');
                    this.phase_switchPhase?.('combat');
                    this.phase_startCombatPhase?.();
                    return;
                }
                this._gameover_render({ ...snapshot, endingId: eid });
            });
        });

        container.querySelectorAll?.('[data-go-tab]')?.forEach((btn) => {
            btn.addEventListener('click', () => {
                const nextTab = btn.getAttribute('data-go-tab') || 'overview';
                container.querySelector('.alch-scroll-list').scrollTop = 0;
                container.querySelectorAll('[data-go-tab]').forEach((b) => {
                    const isAct = b.getAttribute('data-go-tab') === nextTab;
                    b.setAttribute('aria-selected', String(isAct));
                });
                container.querySelectorAll('[data-go-panel]').forEach((p) => {
                    const isAct = p.getAttribute('data-go-panel') === nextTab;
                    if (isAct) p.removeAttribute('hidden');
                    else p.setAttribute('hidden', '');
                });
            });
        });

        // [v9] 统一 Escape 快捷键关闭结算页返回首页
        if (elementRuneSettlement === null) return;
        const onEscape = (e) => {
            if (e.key !== 'Escape') return;
            const panel = document.getElementById('phase-gameover');
            if (!panel || panel.classList.contains('hidden-phase') || panel.style.display === 'none') return;
            e.preventDefault();
            this.gameover_goHome();
        };
        reportKeyHandlers.set(container, onEscape);
        document.addEventListener('keydown', onEscape);
    },

    _gameover_renderCrossEraSettlement(container, snapshot) {
        const gateState = snapshot.metaGateState ?? getMetaProgressionDisclosure(this).metaGateState;
        renderCrossEraCutscene(container, snapshot, {
            gateState,
            stepIndex: this._crossEraStep,
            storyIndex: this._crossEraStoryIndex,
            onStepChange: index => { this._crossEraStep = index; },
            onStoryChange: index => { this._crossEraStoryIndex = index; },
            onRetry: () => this.gameover_retrySettlement(),
            onAwaken: () => {
                if (this.phase !== 'gameover' || snapshot.elementRuneSettlement === null
                    || this._crossEraAwakeningStarted
                    || (this._gameoverSettlementSnapshot
                        && this._gameoverSettlementSnapshot.crossEraSettlement !== snapshot.crossEraSettlement)) return;
                this._crossEraAwakeningStarted = true;
                this.gameover_playAgain();
            },
        });
    },

    /**
     * @method _gameover_renderHeader
     * @description 渲染顶部标题区域。
     */
    _gameover_renderHeader(snapshot) {
        if (snapshot.isCampaignArcheVictory) {
            return `
            <div class="gameover-header alch-shell-header text-center px-3 pt-3 pb-2 border-b border-[#544326]" style="background:#0c0e17;">
                <h1 class="alch-display">战役胜利</h1>
                <p class="mt-1 px-2 py-1 text-xs border border-[#3c4657]" style="background:#141923;color:#f0f3f5;">你在零号实验室击败了阿刻。</p>
            </div>
            `;
        }
        if (snapshot.standardVictory) {
            return `
            <div class="gameover-header alch-shell-header text-center px-3 pt-3 pb-2 border-b border-[#544326]" style="background:#0c0e17;">
                <h1 class="alch-display">炼金大成 · 标准局通关</h1>
                <p class="mt-1 px-2 py-1 text-xs border border-[#3c4657]" style="background:#141923;color:#f0f3f5;">你已征服全部 4 个章节（20 回合）并斩杀终局首领！</p>
            </div>
            `;
        }
        if (snapshot.tutorialVictory) {
            return `
            <div class="gameover-header alch-shell-header text-center px-3 pt-3 pb-2 border-b border-[#544326]" style="background:#0c0e17;">
                <h1 class="alch-display">试炼通关 · 第一章达成</h1>
                <p class="mt-1 px-2 py-1 text-xs border border-[#3c4657]" style="background:#141923;color:#f0f3f5;">你已击败首领，完成第一章炼金试炼。</p>
            </div>
            `;
        }
        const { breach, totalRounds } = snapshot;
        const lane = breach?.column ? `从左数第 ${breach.column} 列的` : '';
        const cause = breach ? `第 ${totalRounds} 回合，${lane}${breach.name}越过了防线。` : `止步第 ${totalRounds} 回合`;
        return `
        <div class="gameover-header alch-shell-header text-center px-3 pt-3 pb-2 border-b border-[#9e4b4b]" style="background:#0c0e17;">
            <h1 class="alch-display">防线失守</h1>
            <p class="mt-1 px-2 py-1 text-xs border border-[#3c4657]" style="background:#141923;color:#f0f3f5;">${cause}</p>
            ${snapshot.pityRuneName ? `<p class="mt-1 text-xs" style="color:#cbd3dc;">首领越线补偿 · ${snapshot.pityRuneName}已收入本局背包。</p>` : ''}
        </div>
        `;
    },

    /**
     * @method _gameover_renderRoundTimeline
     * @description 渲染横向回合节点图。
     * @param {Object} snapshot
     */
    _gameover_renderRoundTimeline(snapshot) {
        const { totalRounds, bossLog = [] } = snapshot;
        const cleared = snapshot.victory || snapshot.tutorialVictory || snapshot.standardVictory || snapshot.isCampaignArcheVictory;
        const endLabel = cleared ? '通关回合' : '失守回合';
        const endColor = cleared ? 'is-cleared' : 'is-breached';

        // 构建 Boss 回合索引 Map: round -> bossInfo
        const bossRoundMap = {};
        for (const b of bossLog) {
            bossRoundMap[b.round] = b;
        }

        // 生成节点列表
        const nodes = [];
        for (let r = 1; r <= totalRounds; r++) {
            const boss = bossRoundMap[r];
            nodes.push({ round: r, boss: boss || null });
        }

        // 每行最多显示 N 个节点（避免单行过长）
        const MAX_PER_ROW = 10;
        const rows = [];
        for (let i = 0; i < nodes.length; i += MAX_PER_ROW) {
            rows.push(nodes.slice(i, i + MAX_PER_ROW));
        }

        const rowsHtml = rows.map((row, rowIdx) => {
            const nodesHtml = row.map((node, nodeIdx) => {
                const isLast = rowIdx === rows.length - 1 && nodeIdx === row.length - 1;
                const isFirst = rowIdx === 0 && nodeIdx === 0;

                if (node.boss) {
                    const meta = BOSS_META[node.boss.bossId] || { name: node.boss.bossName || '首领', color: '#ef4444', isBig: false };
                    const sizeClass = meta.isBig ? 'w-11 h-11 text-lg' : 'w-9 h-9 text-base';
                    return `
                    <div class="gameover-node flex flex-col items-center gap-1 relative">
                        <div class="gameover-node-boss ${sizeClass} flex items-center justify-center cursor-default"
                             style="background: ${meta.color}22; border: 2px solid ${meta.color}; box-shadow: 0 0 10px ${meta.color}44;"
                             title="第 ${node.round} 回合：${meta.name}">
                            ${BOSS_MARK}
                            ${isLast ? `<span class="gameover-node-dot absolute -top-1 -right-1 ${endColor}" aria-label="第 ${node.round} 回合 · ${endLabel}" title="${endLabel}"></span>` : ''}
                        </div>
                        <span class="text-[11px] font-bold" style="color: #f5e2b0;">${meta.name}</span>
                        <span class="text-[11px]" style="color: #cbd3dc;">第${node.round}回合</span>
                    </div>
                    `;
                } else {
                    const dotClass = isLast ? endColor : isFirst ? 'is-start' : '';
                    return `
                    <div class="gameover-node flex flex-col items-center gap-1 relative">
                        <div class="gameover-node-dot ${dotClass} cursor-default" title="第 ${node.round} 回合"></div>
                        <span class="text-[11px]" style="color: #cbd3dc;">${node.round}</span>
                    </div>
                    `;
                }
            }).join(`
                <div class="gameover-connector" aria-hidden="true"></div>
            `);

            return `
            <div class="gameover-timeline-row flex items-end justify-center gap-0 flex-wrap">
                ${nodesHtml}
            </div>
            `;
        }).join('<div class="h-2"></div>');

        return `
        <section class="gameover-section mb-4">
            <div class="gameover-section-title flex items-center gap-2 mb-2">
                <div class="w-1 h-4" style="background:#d4a644;"></div>
                <span class="text-xs font-bold tracking-widest" style="color:#f3dfaa;">回合历程</span>
                <span class="ml-auto text-xs" style="color:#cbd3dc;">共 ${totalRounds} 回合</span>
            </div>
            <div class="gameover-timeline alch-riveted-panel">
                <div class="flex flex-col gap-3 mx-auto">
                    ${rowsHtml}
                </div>
                <div class="flex items-center gap-3 mt-3 pt-2 border-t border-[#2b3342] flex-wrap">
                    <div class="flex items-center gap-1.5">
                        <div class="gameover-node-dot is-start"></div>
                        <span class="text-[11px]" style="color:#cbd3dc;">起始</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="gameover-node-dot"></div>
                        <span class="text-[11px]" style="color:#cbd3dc;">普通回合</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-3.5 h-3.5 border border-orange-500 flex items-center justify-center text-[11px]" style="background:rgba(249,115,22,0.2);">${BOSS_MARK}</div>
                        <span class="text-[11px]" style="color:#cbd3dc;">小首领</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-4 h-4 border-2 border-red-500 flex items-center justify-center text-[11px]" style="background:rgba(239,68,68,0.2);">${BOSS_MARK}</div>
                        <span class="text-[11px]" style="color:#cbd3dc;">大首领</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="gameover-node-dot ${endColor}"></div>
                        <span class="text-[11px]" style="color:#cbd3dc;">${endLabel}</span>
                    </div>
                </div>
            </div>
        </section>
        `;
    },

    /**
     * @method _gameover_renderStats
     * @description 渲染本局统计模块。
     * @param {Object} snapshot
     */
    _gameover_renderStats(snapshot) {
        const { totalDamage, killCount, relics } = snapshot;

        const relicsHtml = relics.length > 0
            ? relics.map(r => {
                const rarity = RARITY_TOKENS[r.rarity] || RARITY_TOKENS.common;
                return `
                <div class="flex items-center gap-2 px-2.5 py-1.5 border border-[#3c4657] cursor-default"
                     style="background:#181d25;"
                     title="${r.name}">
                    <span class="text-lg">${pxIconHtml({ kind: 'relic', id: r.id, emoji: r.icon }, r.icon)}</span>
                    <span class="ea-rarity" style="--plate-band:${rarity.border}">${rarity.label}</span>
                    <span class="text-xs font-medium" style="color:var(--ea-text-primary);">${r.name}</span>
                </div>
                `;
            }).join('')
            : `<span class="text-xs" style="color:#cbd3dc;">本局未获得遗物</span>`;

        return `
        <section class="gameover-section mb-4">
            <div class="gameover-section-title flex items-center gap-2 mb-2">
                <div class="w-1 h-4" style="background:#d4a644;"></div>
                <span class="text-xs font-bold tracking-widest" style="color:#f3dfaa;">本局统计与遗物</span>
            </div>
            <div class="grid grid-cols-2 gap-2 mb-3">
                <div class="gameover-stat-card alch-riveted-panel p-3 flex flex-col items-center justify-center gap-1">
                    <span class="text-xs" style="color:#cbd3dc;">${snapshot.damagePartial ? '已记录伤害（旧档）' : '总伤害'}</span>
                    <span class="alch-lcd is-amber">${Math.floor(totalDamage).toLocaleString()}</span>
                </div>
                <div class="gameover-stat-card alch-riveted-panel p-3 flex flex-col items-center justify-center gap-1">
                    <span class="text-xs" style="color:#cbd3dc;">击杀数</span>
                    <span class="alch-lcd is-amber">${killCount.toLocaleString()}</span>
                </div>
            </div>
            <div class="border border-[#3c4657] p-3" style="background:#141923;">
                <div class="text-xs font-bold mb-2" style="color:#f0f3f5;">选用遗物 (${relics.length})</div>
                <div class="flex flex-wrap gap-2">
                    ${relicsHtml}
                </div>
            </div>
        </section>
        `;
    },

    /**
     * @method _gameover_renderHarvest
     * @description 渲染本局收获模块（符文碎片 + 符文）。
     * @param {Object} snapshot
     */
    _gameover_renderHarvest(snapshot, options = {}) {
        const {
            runeFragmentsGained = 0,
            runFragmentsRemaining = 0,
            carryOutRatio = 0.3,
            carryOutEligible = 0,
            elementRuneSettlement,
            runesGained = [],
        } = snapshot;
        const { includeRunes = true, runesOnly = false } = options;
        const carryOutPercent = Math.round(Math.max(0, carryOutRatio) * 100);
        const pending = elementRuneSettlement === null;
        const credits = Array.isArray(elementRuneSettlement?.credited) ? elementRuneSettlement.credited : null;
        const fragmentCount = elementRuneSettlement?.fragmentsCredited;
        const hasCredit = Number.isFinite(fragmentCount) && fragmentCount >= 0;
        const fragmentText = hasCredit
            ? `+${fragmentCount.toLocaleString()}`
            : (pending ? '待结算' : '缺少记录');
        const elementRows = (credits || []).flatMap(entry => {
            const resource = META_SHOP_CONFIG.resources[entry?.resourceId];
            if (!resource?.element || !Number.isFinite(entry.count) || entry.count <= 0) return [];
            return [`<li>${resource.name} +${entry.count.toLocaleString()}</li>`];
        });
        const elementText = credits === null
            ? (pending ? '待结算' : '缺少元素材料到账记录')
            : (elementRows.length ? `<ul>${elementRows.join('')}</ul>` : '本局到账 0 份');

        const runesHtml = runesGained.length > 0
            ? runesGained.map(r => {
                const rarity = RARITY_TOKENS[r.rarity] || RARITY_TOKENS.common;
                const levelGems = '◆'.repeat(Math.max(1, Math.min(5, Number(r.level) || 1)));
                return `
                <div class="flex items-center gap-2 px-2.5 py-1.5 border cursor-default"
                     style="background:var(--ea-surface-2);border-color:var(--ea-border-default);"
                     title="${r.name} ${levelGems}">
                    <span class="text-base">${pxIconHtml({ kind: 'rune', element: r.element, level: Math.min(2, r.level || 1) }, r.icon)}</span>
                    <div class="flex flex-col">
                        <span class="ea-rarity" style="--plate-band:${rarity.border}">${rarity.label}</span>
                        <span class="text-xs font-medium leading-tight" style="color:var(--ea-text-primary);">${r.name}</span>
                        <span class="text-[11px]" style="color:#cbd3dc;">${r.location || '背包'} · <span style="color:#f4c856;">${levelGems}</span></span>
                    </div>
                </div>
                `;
            }).join('')
            : `<span class="text-xs" style="color:#cbd3dc;">结束时没有持有符文</span>`;

        const runesSection = includeRunes || runesOnly ? `
            <div class="border border-[#3c4657] p-3" style="background:#141923;">
                <div class="text-xs font-bold mb-2" style="color:#f0f3f5;">结束时持有的符文 (${runesGained.length})</div>
                <div class="flex flex-wrap gap-2">
                    ${runesHtml}
                </div>
            </div>
        ` : '';

        if (runesOnly) {
            return `<section class="gameover-section mb-4">${runesSection}</section>`;
        }

        return `
        <section class="gameover-section mb-4">
            <div class="gameover-section-title flex items-center gap-2 mb-2">
                <div class="w-1 h-4" style="background:var(--alch-brass-highlight);"></div>
                <span class="text-xs font-bold tracking-widest" style="color:#f3dfaa;">本局收获</span>
            </div>
            <div class="gameover-converter alch-riveted-panel" role="group" aria-label="碎片结算：局内碎片转为局外符文碎片">
                <div class="gameover-converter-head">
                    <h2>结晶转化仪</h2>
                    <span>本局获得 ${runeFragmentsGained.toLocaleString()} 局内碎片</span>
                </div>
                <div class="gameover-conversion">
                    <div>
                        <span>结算前剩余</span>
                        <span class="alch-lcd is-amber">${runFragmentsRemaining.toLocaleString()}</span>
                        <span>局内碎片</span>
                    </div>
                    <div class="gameover-refinery">
                        <strong>×${carryOutPercent}% 提炼</strong>
                        <div class="alch-tube" aria-hidden="true"><div class="alch-tube-fill"></div></div>
                        <span title="${carryOutPercent}% 可带出 ${carryOutEligible.toLocaleString()}">预计带出 ${carryOutEligible.toLocaleString()}</span>
                    </div>
                    <div>
                        <span>${pending ? '等待到账' : hasCredit ? '已结算' : '带出'}</span>
                        <span class="alch-lcd">${fragmentText}</span>
                        <span>局外符文碎片</span>
                    </div>
                </div>
                ${Number.isFinite(elementRuneSettlement?.fragmentBalanceAfter)
                    ? `<p>结算后持有 ${elementRuneSettlement.fragmentBalanceAfter.toLocaleString()} 符文碎片（跨局保留）</p>`
                    : ''}
            </div>
            <div class="border border-[#3c4657] p-3 mb-3" style="background:#141923;">
                <h2 class="text-xs font-bold mb-1.5" style="color:#f0f3f5;">${credits === null ? '局外元素材料' : '实际到账 · 局外元素材料'}</h2>
                <div class="text-xs" style="color:#cbd3dc;">${elementText}</div>
            </div>
            ${runesSection}
        </section>
        `;
    },

    _gameover_renderLoadout({ terminalAmmo = [] }) {
        const ammo = terminalAmmo.length
            ? `<ul class="space-y-2">${terminalAmmo.map((slot, idx) => {
                // 旧结算快照只存可读性 profile，不能从当前队列补造属性或品阶。
                const plate = {
                    ...slot, dmg: slot.damage, hits: slot.multicastCount,
                    extraMulticast: slot.multicastCount - 1,
                    allChips: slot.allChips || (slot.entries || []).map(entry => ({
                        label: entry.name + ' ' + entry.value, icon: entry.icon,
                    })),
                };
                const content = renderAmmoPlateHtml(plate, {
                    status: `第 ${idx + 1} 槽`, readOnly: true, sprite: slot.recipe ? undefined : '',
                });
                return `<li class="ea-plate ea-plate-readonly" data-rarity="${slot.rarity || ''}">${content}</li>`;
            }).join('')}</ul>`
            : `<div class="p-3 border border-[#3c4657] text-xs" style="background:#141923;color:#cbd3dc;">没有可用的弹药记录</div>`;
        return `
        <section class="gameover-section mb-4 text-sm">
            <h2 class="text-xs font-bold mb-2" style="color:#f3dfaa;">最后一轮配备的弹药</h2>
            ${ammo}
        </section>`;
    },

    /**
     * @method _gameover_renderButtons
     * @description 渲染底部固定操作按钮区域。
     */
    _gameover_renderButtons({ elementRuneSettlement, standardVictory, allowMetaStore = true } = {}) {
        if (elementRuneSettlement === null) {
            return `
            <section class="gameover-buttons alch-shell-footer px-3 py-3 border-t border-[#544326] flex flex-col gap-2" style="background:#0c0e17;">
                <p role="status" class="text-xs" style="color:#f0f3f5;">奖励保存失败。请恢复浏览器存储空间，然后重试结算。</p>
                <button onclick="game.gameover_retrySettlement()"
                    class="alch-btn is-primary w-full" data-primary-action>
                    重试结算
                </button>
            </section>`;
        }
        const endlessBtn = standardVictory ? `
            <button onclick="game.gameover_continueEndless()"
                class="alch-btn is-secondary w-full">
                继续无尽炼金（第 21 回合起）
            </button>` : '';
        return `
        <section class="gameover-buttons alch-shell-footer">
            ${endlessBtn}
            <div class="gameover-actions">
                <button type="button" onclick="game.gameover_playAgain()" class="alch-btn is-primary" data-primary-action>再次炼成</button>
                ${allowMetaStore && shouldShowMetaProgression(this)
                    ? '<button type="button" class="alch-btn is-secondary" onclick="game.gameover_goToShop()">工坊商店</button>'
                    : ''}
                <button type="button" class="alch-btn is-secondary" onclick="game.gameover_goHome()">返回圣所</button>
            </div>
        </section>
        `;
    },

    // ==================== 按钮回调 ====================

    gameover_retrySettlement() {
        const snapshot = this._gameoverSettlementSnapshot;
        if (this.phase !== 'gameover' || snapshot?.elementRuneSettlement !== null) return;

        if (isCampaign100fMode(this)) {
            snapshot.crossEraSettlement = buildCampaignCrossEraSettlement(this);
            if (snapshot.crossEraSettlement.ok) {
                snapshot.elementRuneSettlement = { fragmentsCredited: 0, essenceCredited: 0, credited: [] };
                this.sys_clearRunState();
            }
            this.gameover_show(snapshot);
            return;
        }

        const result = this.sys_settleRunElementRunes({
            round: snapshot.totalRounds,
            outcome: snapshot.tutorialVictory ? 'victory' : 'defeat',
            fragmentCredit: snapshot.carryOutEligible,
        });
        if (!result?.ok || !result.receipt) {
            this.gameover_show();
            return;
        }

        snapshot.elementRuneSettlement = result.receipt;
        this.runFragments = 0;
        this.sys_clearRunState();
        this.gameover_show();
    },

    _gameover_hideOverlay() {
        detachReportKeys(document.getElementById('gameover-content'));
        const panel = document.getElementById('phase-gameover');
        if (panel) {
            panel.classList.remove('active-phase');
            panel.classList.add('hidden-phase');
            panel.style.display = 'none';
        }
    },

    gameover_continueEndless() {
        this._gameover_hideOverlay();
        this._endlessMode = true;
        this._isStandardVictory = false;
        this.gameOver = false;
        if (typeof this.phase_switchPhase === 'function') this.phase_switchPhase('combat');
        if (typeof this.phase_continueFinalizeRoundAfterRelicHooks === 'function') {
            this.phase_continueFinalizeRoundAfterRelicHooks();
        }
    },

    /**
     * @method gameover_goToShop
     * @description 前往商店按钮回调。
     */
    gameover_goToShop() {
        if (this.phase === 'gameover' && isCampaign100fMode(this)) return;
        if (!shouldShowMetaProgression(this)) return;
        this._gameover_hideOverlay();
        this.meta_openShop();
    },

    /**
     * @method gameover_playAgain
     * @description 再来一局按钮回调。
     */
    gameover_playAgain() {
        if (this._gameoverSettlementSnapshot?.elementRuneSettlement === null) return;
        this._gameover_hideOverlay();
        this.meta_startRun();
    },

    /**
     * @method gameover_goHome
     * @description 返回首页按钮回调。
     */
    gameover_goHome() {
        this._gameover_hideOverlay();
        this.phase_switchPhase('meta');
    },
};
