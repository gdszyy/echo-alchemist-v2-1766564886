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
import { getMetaProgressionDisclosure, shouldShowMetaProgression } from './progressive_disclosure.js';
import { renderCrossEraCutscene } from './cross_era_cutscene_ui.js';

// ==================== Boss 元数据（用于节点图标注） ====================
const BOSS_META = {
    // Mini-Boss
    ignis:    { name: '炎核', icon: '🔥', color: '#f97316', isBig: false },
    glacies:  { name: '冰晶', icon: '❄️', color: '#06b6d4', isBig: false },
    mikro:    { name: '微核', icon: '⚡', color: '#c084fc', isBig: false },
    devourer: { name: '噬界', icon: '🌑', color: '#6b7280', isBig: false },
    // Big-Boss
    viridis:  { name: '翠毒', icon: '☠️', color: '#22c55e', isBig: true },
    tesla:    { name: '雷皇', icon: '⚡', color: '#a855f7', isBig: true },
    chimera:  { name: '奇美拉', icon: '🐉', color: '#ef4444', isBig: true },
    custos:   { name: '库斯托斯', icon: '🛡️', color: '#f59e0b', isBig: true },
    ouroboros:{ name: '衔尾蛇', icon: '🐍', color: '#f59e0b', isBig: true },
    arche:    { name: '阿刻', icon: '💠', color: '#e879f9', isBig: true },
};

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
    },

    _gameover_renderCampaignEndings(snapshot) {
        if (!snapshot?.isCampaignR100Victory) return '';
        const np = ensureNarrativeProgress(this);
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
        const activeTab = this._gameoverActiveTab || 'overview';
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
            : (elementRuneSettlement === null ? '待结算' : '0');

        container.innerHTML = `
            ${this._gameover_renderHeader(snapshot)}
            <div class="alch-shell-header px-3 py-2 border-b border-[#3c4657]" style="background:#10131c;">
                <div class="grid grid-cols-3 gap-2 mb-2 text-center">
                    <div class="px-2 py-1.5 border border-[#3c4657]" style="background:#141923;">
                        <div class="text-[11px]" style="color:#cbd3dc;">总伤害</div>
                        <div class="text-sm font-bold tabular-nums" style="color:#f0f3f5;">${Math.floor(totalDamage).toLocaleString()}</div>
                    </div>
                    <div class="px-2 py-1.5 border border-[#3c4657]" style="background:#141923;">
                        <div class="text-[11px]" style="color:#cbd3dc;">击杀数</div>
                        <div class="text-sm font-bold tabular-nums" style="color:#f3dfaa;">${killCount.toLocaleString()}</div>
                    </div>
                    ${!hideMeta ? `<div class="px-2 py-1.5 border border-[#3c4657]" style="background:#141923;">
                        <div class="text-[11px]" style="color:#cbd3dc;">带出碎片</div>
                        <div class="text-sm font-bold tabular-nums" style="color:var(--ea-success);">${fragmentSummary}</div>
                    </div>` : ''}
                </div>
                <div class="alch-shell-tabs gap-1.5" role="tablist" aria-label="结算详情分页">
                    <button type="button" role="tab" data-go-tab="overview" aria-selected="${activeTab === 'overview'}"
                            class="px-3 py-1.5 text-xs font-bold border transition-colors">
                        总览与历程
                    </button>
                    <button type="button" role="tab" data-go-tab="loadout" aria-selected="${activeTab === 'loadout'}"
                            class="px-3 py-1.5 text-xs font-bold border transition-colors">
                        遗物与符文 (${relics.length + runesGained.length})
                    </button>
                    <button type="button" role="tab" data-go-tab="ammo" aria-selected="${activeTab === 'ammo'}"
                            class="px-3 py-1.5 text-xs font-bold border transition-colors">
                        末轮弹药 (${terminalAmmo.length})
                    </button>
                </div>
            </div>
            <div class="alch-scroll-list px-3 py-3 space-y-4" style="background:#0c0b14;">
                <div class="px-2.5 py-2 border border-[#3c4657] font-mono text-[11px] leading-snug" style="background:#0a0d16;color:#f3dfaa;">
                    ${formatObservationLog(ensureNarrativeProgress(this), snapshot, this)}
                </div>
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
                snapshot.endingId = eid;
                this._gameover_render(snapshot);
            });
        });

        container.querySelectorAll?.('[data-go-tab]')?.forEach((btn) => {
            btn.addEventListener('click', () => {
                const nextTab = btn.getAttribute('data-go-tab') || 'overview';
                this._gameoverActiveTab = nextTab;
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
        if (this._gameoverEscHandler) {
            document.removeEventListener('keydown', this._gameoverEscHandler);
        }
        this._gameoverEscHandler = (e) => {
            if (e.key !== 'Escape') return;
            const panel = document.getElementById('phase-gameover');
            if (!panel || panel.classList.contains('hidden-phase') || panel.style.display === 'none') return;
            e.preventDefault();
            this.gameover_goHome();
        };
        document.addEventListener('keydown', this._gameoverEscHandler);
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
                <h1 class="text-lg font-bold tracking-wider" style="color:#f4c856;">🏆 战役胜利</h1>
                <p class="mt-1 px-2 py-1 text-xs border border-[#3c4657]" style="background:#141923;color:#f0f3f5;">你在零号实验室击败了阿刻。</p>
            </div>
            `;
        }
        if (snapshot.standardVictory) {
            return `
            <div class="gameover-header alch-shell-header text-center px-3 pt-3 pb-2 border-b border-[#544326]" style="background:#0c0e17;">
                <h1 class="text-lg font-bold tracking-wider" style="color:#f4c856;">🏆 炼金大成 · 标准局通关</h1>
                <p class="mt-1 px-2 py-1 text-xs border border-[#3c4657]" style="background:#141923;color:#f0f3f5;">你已征服全部 4 个章节（20 回合）并斩杀终局首领！</p>
            </div>
            `;
        }
        if (snapshot.tutorialVictory) {
            return `
            <div class="gameover-header alch-shell-header text-center px-3 pt-3 pb-2 border-b border-[#544326]" style="background:#0c0e17;">
                <h1 class="text-lg font-bold tracking-wider" style="color:#f4c856;">⚡ 试炼通关 · 第一章达成</h1>
                <p class="mt-1 px-2 py-1 text-xs border border-[#3c4657]" style="background:#141923;color:#f0f3f5;">你已击败首领，完成第一章炼金试炼。</p>
            </div>
            `;
        }
        const { breach, totalRounds } = snapshot;
        const lane = breach?.column ? `从左数第 ${breach.column} 列的` : '';
        const cause = breach ? `第 ${totalRounds} 回合，${lane}${breach.name}越过了防线。` : `止步第 ${totalRounds} 回合`;
        return `
        <div class="gameover-header alch-shell-header text-center px-3 pt-3 pb-2 border-b border-[#9e4b4b]" style="background:#0c0e17;">
            <h1 class="text-lg font-bold tracking-wider" style="color:#fba494;">💀 防线失守</h1>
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
        const { totalRounds, bossLog } = snapshot;
        const endLabel = snapshot.tutorialVictory ? '通关回合' : '失守回合';
        const endColor = snapshot.tutorialVictory ? 'bg-emerald-400' : 'bg-red-500';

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
                    const meta = BOSS_META[node.boss.bossId] || { name: node.boss.bossName || '首领', icon: '👹', color: '#ef4444', isBig: false };
                    const sizeClass = meta.isBig ? 'w-11 h-11 text-lg' : 'w-9 h-9 text-base';
                    return `
                    <div class="gameover-node flex flex-col items-center gap-1 relative">
                        <div class="gameover-node-boss ${sizeClass} flex items-center justify-center cursor-default"
                             style="background: ${meta.color}22; border: 2px solid ${meta.color}; box-shadow: 0 0 10px ${meta.color}44;"
                             title="第 ${node.round} 回合：${meta.name}">
                            <span>${meta.icon}</span>
                            ${isLast ? `<span class="absolute -top-1 -right-1 w-3 h-3 ${endColor}" aria-label="第 ${node.round} 回合 · ${endLabel}" title="${endLabel}"></span>` : ''}
                        </div>
                        <span class="text-[11px] font-bold" style="color: ${meta.color};">${meta.name}</span>
                        <span class="text-[11px]" style="color: #cbd3dc;">第${node.round}回合</span>
                    </div>
                    `;
                } else {
                    const dotClass = isLast
                        ? `w-3 h-3 ${endColor}`
                        : isFirst
                            ? 'w-3 h-3 bg-amber-400'
                            : 'w-2.5 h-2.5 bg-slate-400';
                    return `
                    <div class="gameover-node flex flex-col items-center gap-1 relative">
                        <div class="gameover-node-dot ${dotClass} cursor-default" title="第 ${node.round} 回合"></div>
                        <span class="text-[11px]" style="color: #cbd3dc;">${node.round}</span>
                    </div>
                    `;
                }
            }).join(`
                <div class="gameover-connector flex-1 h-px self-center mb-4 min-w-[8px] max-w-[20px]" style="background:#3c4657;"></div>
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
            <div class="gameover-timeline border border-[#3c4657] p-3 overflow-x-auto" style="background:#141923;">
                <div class="flex flex-col gap-3 min-w-max mx-auto">
                    ${rowsHtml}
                </div>
                <div class="flex items-center gap-3 mt-3 pt-2 border-t border-[#2b3342] flex-wrap">
                    <div class="flex items-center gap-1.5">
                        <div class="w-2.5 h-2.5 bg-amber-400"></div>
                        <span class="text-[11px]" style="color:#cbd3dc;">起始</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-2.5 h-2.5 bg-slate-400"></div>
                        <span class="text-[11px]" style="color:#cbd3dc;">普通回合</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-3.5 h-3.5 border border-orange-500 flex items-center justify-center text-[11px]" style="background:rgba(249,115,22,0.2);">👹</div>
                        <span class="text-[11px]" style="color:#cbd3dc;">小首领</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-4 h-4 border-2 border-red-500 flex items-center justify-center text-[11px]" style="background:rgba(239,68,68,0.2);">👹</div>
                        <span class="text-[11px]" style="color:#cbd3dc;">大首领</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-3 h-3 ${endColor}"></div>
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
                <div class="gameover-stat-card border border-[#3c4657] p-3 flex flex-col items-center justify-center gap-1" style="background:#141923;">
                    <span class="text-xs" style="color:#cbd3dc;">${snapshot.damagePartial ? '已记录伤害（旧档）' : '总伤害'}</span>
                    <span class="text-lg font-bold tabular-nums" style="color:#fba494;">${Math.floor(totalDamage).toLocaleString()}</span>
                </div>
                <div class="gameover-stat-card border border-[#3c4657] p-3 flex flex-col items-center justify-center gap-1" style="background:#141923;">
                    <span class="text-xs" style="color:#cbd3dc;">击杀数</span>
                    <span class="text-lg font-bold tabular-nums" style="color:#f4c856;">${killCount.toLocaleString()}</span>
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
        const fragmentText = Number.isFinite(fragmentCount) && fragmentCount >= 0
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
                <div class="w-1 h-4" style="background:#4ec796;"></div>
                <span class="text-xs font-bold tracking-widest" style="color:#f3dfaa;">本局收获</span>
            </div>
            <div class="grid grid-cols-2 gap-2 mb-3" aria-label="碎片结算：局内碎片转为局外符文碎片">
                <div class="border border-[#544326] p-3" style="background:#141923;">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🧩</span><span class="text-base font-bold tabular-nums" style="color:#f3dfaa;">${runeFragmentsGained.toLocaleString()}</span></div>
                    <div class="text-[11px] mt-1" style="color:#cbd3dc;">本局获得 · 局内碎片（仅本局）</div>
                </div>
                <div class="border border-[#544326] p-3" style="background:#141923;">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🧩</span><span class="text-base font-bold tabular-nums" style="color:#f0e8d4;">${runFragmentsRemaining.toLocaleString()}</span></div>
                    <div class="text-[11px] mt-1" style="color:#cbd3dc;">结算前剩余 · 局内碎片（仅本局）</div>
                </div>
                <div class="border border-[#3c4657] p-3" style="background:#141923;">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🔮</span><span class="text-base font-bold tabular-nums" style="color:#cf9cf2;">${carryOutEligible.toLocaleString()}</span></div>
                    <div class="text-[11px] mt-1" style="color:#cbd3dc;">${carryOutPercent}% 可带出 · 局外符文碎片（跨局保留）</div>
                </div>
                <div class="border border-[#3d8c70] p-3" style="background:#102a22;">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🔮</span><span class="text-base font-bold tabular-nums" style="color:#4ec796;">${fragmentText}</span></div>
                    <div class="text-[11px] mt-1" style="color:#f0f3f5;">${Number.isFinite(fragmentCount) && fragmentCount >= 0
                        ? '已结算 · 局外符文碎片（跨局保留）'
                        : '局外符文碎片'}</div>
                    ${Number.isFinite(elementRuneSettlement?.fragmentBalanceAfter)
                        ? `<div class="text-[11px] mt-1" style="color:#cbd3dc;">结算后持有 ${elementRuneSettlement.fragmentBalanceAfter.toLocaleString()}</div>`
                        : ''}
                </div>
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
                        class="w-full py-3 font-bold text-sm border"
                        data-primary-action style="background:var(--ea-cta-primary-bg);border-color:var(--ea-cta-primary-border);color:var(--ea-cta-primary-text);">
                    重试结算
                </button>
            </section>`;
        }
        const endlessBtn = standardVictory ? `
            <button onclick="game.gameover_continueEndless()"
                    class="w-full py-2.5 font-bold text-xs tracking-wider border"
                    style="background:#102a22;border-color:#4ec796;color:#f0f3f5;">
                ♾️ 继续无尽炼金（第 21 回合起）
            </button>` : '';
        return `
        <section class="gameover-buttons alch-shell-footer px-3 py-2.5 border-t border-[#544326] flex flex-col gap-2" style="background:#0c0e17;">
            ${endlessBtn}
            <div class="grid grid-cols-2 gap-2">
                <button onclick="game.gameover_playAgain()"
                        class="py-3 font-bold text-sm tracking-wider border"
                        data-primary-action style="background:var(--ea-cta-primary-bg);border-color:var(--ea-cta-primary-border);color:var(--ea-cta-primary-text);">
                    🔄 再来一局
                </button>
                <button onclick="game.gameover_goHome()"
                        class="py-3 font-bold text-sm tracking-wider border"
                        style="background:#141923;border-color:#3c4657;color:#f0f3f5;">
                    🏛️ 回主圣所
                </button>
            </div>
            ${allowMetaStore && shouldShowMetaProgression(this) ? `<button onclick="game.gameover_goToShop()"
                    class="w-full py-2 font-medium text-xs tracking-wider border"
                    style="background:#181d25;border-color:#544326;color:#f3dfaa;">
                ⚒️ 前往商店整备
            </button>` : ''}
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
        if (this._gameoverEscHandler) {
            document.removeEventListener('keydown', this._gameoverEscHandler);
            this._gameoverEscHandler = null;
        }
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
