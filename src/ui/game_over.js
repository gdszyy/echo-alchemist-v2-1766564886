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
import { getAmmoReadabilityProfile } from '../utils/ammo_readability.js';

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
    ouroboros:{ name: '衔尾蛇', icon: '🐍', color: '#f59e0b', isBig: true },
};

export const game_over_mixin = {

    /**
     * @method _gameover_triggerPhase
     * @description 触发游戏结束阶段切换，由 game_phase.js 中 gameOver 设为 true 后调用。
     * 使用 run 生命周期调度器延迟切换，确保渲染循环安全退出，且旧局回调不能复活终局。
     */
    _gameover_triggerPhase(lastRound = this.round, breachedBy = null) {
        const pityRuneId = breachedBy?.type === 'boss' ? this._triggerPityDrop(breachedBy) : null;
        // 在局内碎片清零前收集完整快照；结算完成后把真实写入值附加到同一对象，
        // 再传给延迟渲染，避免 gameover_show 从已清零状态重算收益。
        const snapshot = this._gameover_collectSnapshot(lastRound, breachedBy);
        snapshot.pityRuneName = RUNE_DB.find(rune => rune.id === pityRuneId)?.name;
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
        if (typeof this.ui_clearTransientOverlays === 'function') {
            this.ui_clearTransientOverlays();
        }
        // 延迟一帧，确保当前渲染帧安全完成；若期间 reset/new-run，生命周期 token 会拒绝旧回调。
        const enterGameOver = () => {
            this._gameoverSettlementSnapshot = snapshot;
            this.phase_switchPhase('gameover');
            this.gameover_show(snapshot);
        };
        if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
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
            ? this._lastFiredAmmoSnapshot.filter(Boolean).map(getAmmoReadabilityProfile)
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

        container.innerHTML = `
            ${this._gameover_renderHeader(snapshot)}
            ${this._gameover_renderRoundTimeline(snapshot)}
            ${this._gameover_renderStats(snapshot)}
            ${this._gameover_renderLoadout(snapshot)}
            ${this._gameover_renderHarvest(snapshot)}
            ${this._gameover_renderButtons(snapshot)}
        `;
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

    /**
     * @method _gameover_renderHeader
     * @description 渲染顶部标题区域。
     */
    _gameover_renderHeader(snapshot) {
        if (snapshot.standardVictory) {
            return `
            <div class="gameover-header text-center mb-6 pt-8">
                <div class="text-6xl mb-3 animate-pulse-slow">🏆</div>
                <h1 class="text-4xl font-bold text-amber-400 font-[Cinzel] tracking-widest drop-shadow-[0_0_20px_rgba(251,191,36,0.6)] mb-1">
                    炼金大成！标准局通关
                </h1>
                <p class="text-slate-400 text-sm tracking-[0.3em] uppercase">Standard Run Cleared</p>
                <p class="mx-4 mt-2 rounded px-3 py-2 text-sm" style="background:#111827;color:#f1f5f9">你已征服全部 4 个章节（20 回合）并斩杀终局首领！可带回战利品或继续挑战无尽炼金。</p>
            </div>
            `;
        }
        // 新手试炼局真实击杀 R5 首领后的胜利标题
        if (snapshot.tutorialVictory) {
            return `
            <div class="gameover-header text-center mb-6 pt-8">
                <div class="text-6xl mb-3 animate-pulse-slow">⚡</div>
                <h1 class="text-4xl font-bold text-amber-400 font-[Cinzel] tracking-widest drop-shadow-[0_0_20px_rgba(251,191,36,0.6)] mb-1">
                    试炼通关！
                </h1>
                <p class="text-slate-400 text-sm tracking-[0.4em] uppercase">Chapter 1 Cleared</p>
                <p class="mx-4 mt-2 rounded px-3 py-2 text-sm" style="background:#111827;color:#f1f5f9">你已击败首领，完成第一章炼金试炼。</p>
            </div>
            `;
        }
        const { breach, totalRounds } = snapshot;
        const lane = breach?.column ? `从左数第 ${breach.column} 列的` : '';
        const cause = breach ? `第 ${totalRounds} 回合，${lane}${breach.name}越过了防线。` : '本局结束';
        return `
        <div class="gameover-header text-center mb-6 pt-8">
            <div class="text-6xl mb-3 animate-pulse-slow">💀</div>
            <h1 class="text-4xl font-bold text-red-400 font-[Cinzel] tracking-widest drop-shadow-[0_0_20px_rgba(248,113,113,0.5)] mb-1">
                防线失守
            </h1>
            <p class="mx-4 rounded px-3 py-2 text-sm" style="background:#111827;color:#f1f5f9">${cause}</p>
            ${snapshot.pityRuneName ? `<p class="text-slate-300 text-sm">首领越线补偿 · ${snapshot.pityRuneName}已收入本局背包。</p>` : ''}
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
                    const meta = BOSS_META[node.boss.bossId] || { name: node.boss.bossName || 'Boss', icon: '👹', color: '#ef4444', isBig: false };
                    const sizeClass = meta.isBig ? 'w-12 h-12 text-xl' : 'w-9 h-9 text-base';
                    const ringClass = meta.isBig
                        ? 'ring-2 ring-offset-1 ring-offset-slate-900'
                        : 'ring-1 ring-offset-1 ring-offset-slate-900';
                    return `
                    <div class="gameover-node flex flex-col items-center gap-1 relative">
                        <div class="gameover-node-boss ${sizeClass} rounded-full flex items-center justify-center ${ringClass} shadow-lg transition-transform hover:scale-110 cursor-default"
                             style="background: ${meta.color}22; border: 2px solid ${meta.color}; box-shadow: 0 0 10px ${meta.color}44;"
                             title="Round ${node.round}: ${meta.name}">
                            <span>${meta.icon}</span>
                            ${isLast ? `<span class="absolute -top-1 -right-1 w-3 h-3 rounded-full ${endColor}" aria-label="第 ${node.round} 回合 · ${endLabel}" title="${endLabel}"></span>` : ''}
                        </div>
                        <span class="text-[9px] font-bold" style="color: ${meta.color};">${meta.name}</span>
                        <span class="text-[8px] text-slate-600">R${node.round}</span>
                    </div>
                    `;
                } else {
                    const dotClass = isLast
                        ? `w-3 h-3 ${endColor} ring-2 ring-offset-1 ring-offset-slate-900`
                        : isFirst
                            ? 'w-3 h-3 bg-indigo-500 ring-2 ring-indigo-400 ring-offset-1 ring-offset-slate-900'
                            : 'w-2.5 h-2.5 bg-slate-600 hover:bg-slate-400';
                    return `
                    <div class="gameover-node flex flex-col items-center gap-1 relative">
                        <div class="gameover-node-dot ${dotClass} rounded-full transition-colors cursor-default" title="Round ${node.round}"></div>
                        <span class="text-[8px] text-slate-700">R${node.round}</span>
                    </div>
                    `;
                }
            }).join(`
                <div class="gameover-connector flex-1 h-px bg-gradient-to-r from-slate-700 to-slate-600 self-center mb-4 min-w-[8px] max-w-[24px]"></div>
            `);

            return `
            <div class="gameover-timeline-row flex items-end justify-center gap-0 flex-wrap">
                ${nodesHtml}
            </div>
            `;
        }).join('<div class="h-2"></div>');

        return `
        <section class="gameover-section mb-6 px-4">
            <div class="gameover-section-title flex items-center gap-2 mb-3">
                <div class="w-1 h-4 bg-indigo-500 rounded-full"></div>
                <span class="text-xs font-bold text-slate-400 tracking-widest uppercase">回合历程</span>
                <span class="ml-auto text-xs text-slate-600">共 ${totalRounds} 回合</span>
            </div>
            <div class="gameover-timeline bg-slate-900/60 border border-slate-800 rounded-xl p-4 overflow-x-auto">
                <div class="flex flex-col gap-3 min-w-max mx-auto">
                    ${rowsHtml}
                </div>
                <div class="flex items-center gap-4 mt-3 pt-3 border-t border-slate-800 flex-wrap">
                    <div class="flex items-center gap-1.5">
                        <div class="w-2.5 h-2.5 rounded-full bg-indigo-500"></div>
                        <span class="text-[10px] text-slate-500">起始</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-2.5 h-2.5 rounded-full bg-slate-600"></div>
                        <span class="text-[10px] text-slate-500">普通回合</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-3 h-3 rounded-full bg-orange-500/30 border border-orange-500 flex items-center justify-center text-[8px]">👹</div>
                        <span class="text-[10px] text-slate-500">小首领</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-4 h-4 rounded-full bg-red-500/30 border-2 border-red-500 flex items-center justify-center text-[8px]">👹</div>
                        <span class="text-[10px] text-slate-500">大首领</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <div class="w-3 h-3 rounded-full ${endColor}"></div>
                        <span class="text-[10px] text-slate-500">${endLabel}</span>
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
                const rarityColor = {
                    common: '#94a3b8',
                    rare: '#60a5fa',
                    legendary: '#f59e0b',
                    cursed: '#a855f7',
                }[r.rarity] || '#94a3b8';
                return `
                <div class="flex items-center gap-2 bg-slate-800/60 rounded-lg px-2.5 py-1.5 border border-slate-700/50 hover:border-slate-600 transition-colors cursor-default"
                     title="${r.name}">
                    <span class="text-lg">${pxIconHtml({ kind: 'relic', id: r.id, emoji: r.icon }, r.icon)}</span>
                    <span class="text-xs font-medium" style="color: ${rarityColor};">${r.name}</span>
                </div>
                `;
            }).join('')
            : `<span class="text-xs text-slate-600 italic">本局未获得遗物</span>`;

        return `
        <section class="gameover-section mb-6 px-4">
            <div class="gameover-section-title flex items-center gap-2 mb-3">
                <div class="w-1 h-4 bg-purple-500 rounded-full"></div>
                <span class="text-xs font-bold text-slate-400 tracking-widest uppercase">本局统计</span>
            </div>
            <div class="grid grid-cols-2 gap-3 mb-3">
                <!-- 总伤害 -->
                <div class="gameover-stat-card bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col items-center justify-center gap-1 hover:border-red-500/30 transition-colors">
                    <span class="text-2xl">⚔️</span>
                    <span class="text-xl font-bold text-red-400 tabular-nums">${Math.floor(totalDamage).toLocaleString()}</span>
                    <span class="text-[10px] text-slate-500 tracking-wider uppercase">${snapshot.damagePartial ? '已记录伤害（旧档）' : '总伤害'}</span>
                </div>
                <!-- 击杀数 -->
                <div class="gameover-stat-card bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col items-center justify-center gap-1 hover:border-amber-500/30 transition-colors">
                    <span class="text-2xl">💀</span>
                    <span class="text-xl font-bold text-amber-400 tabular-nums">${killCount.toLocaleString()}</span>
                    <span class="text-[10px] text-slate-500 tracking-wider uppercase">击杀数</span>
                </div>
            </div>
            <!-- 遗物 -->
            <div class="bg-slate-900/60 border border-slate-800 rounded-xl p-3">
                <div class="text-[10px] text-slate-500 tracking-wider uppercase mb-2">选用遗物 (${relics.length})</div>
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
    _gameover_renderHarvest(snapshot) {
        const {
            runeFragmentsGained = 0,
            runFragmentsRemaining = 0,
            carryOutRatio = 0.3,
            carryOutEligible = 0,
            elementRuneSettlement,
            runesGained = [],
        } = snapshot;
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
                const rarityColor = {
                    common: '#94a3b8',
                    rare: '#60a5fa',
                    epic: '#a855f7',
                    legendary: '#f59e0b',
                }[r.rarity] || '#94a3b8';
                const rarityBg = {
                    common: 'rgba(148,163,184,0.08)',
                    rare: 'rgba(96,165,250,0.08)',
                    epic: 'rgba(168,85,247,0.08)',
                    legendary: 'rgba(245,158,11,0.08)',
                }[r.rarity] || 'rgba(148,163,184,0.08)';
                return `
                <div class="flex items-center gap-2 rounded-lg px-2.5 py-1.5 border transition-colors cursor-default"
                     style="background: ${rarityBg}; border-color: ${rarityColor}33;"
                     title="${r.name} Lv.${r.level}">
                    <span class="text-base">${pxIconHtml({ kind: 'rune', element: r.element, level: Math.min(2, r.level || 1) }, r.icon)}</span>
                    <div class="flex flex-col">
                        <span class="text-xs font-medium leading-tight" style="color: ${rarityColor};">${r.name}</span>
                        <span class="text-[9px] text-slate-400">${r.location || '背包'} · Lv.${r.level}</span>
                    </div>
                </div>
                `;
            }).join('')
            : `<span class="text-xs text-slate-600 italic">结束时没有持有符文</span>`;

        return `
        <section class="gameover-section mb-6 px-4">
            <div class="gameover-section-title flex items-center gap-2 mb-3">
                <div class="w-1 h-4 bg-cyan-500 rounded-full"></div>
                <span class="text-xs font-bold text-slate-400 tracking-widest uppercase">本局收获</span>
            </div>
            <!-- 局内获得、终局剩余、可带出与真实入账必须分开展示。 -->
            <div class="grid grid-cols-2 gap-2 mb-3" aria-label="碎片结算：局内碎片转为局外符文碎片">
                <div class="bg-slate-900/60 border border-amber-700/40 rounded-xl p-3">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🧩</span><span class="text-lg font-bold text-amber-300 tabular-nums">${runeFragmentsGained.toLocaleString()}</span></div>
                    <div class="text-[10px] text-slate-400 mt-1">本局获得 · 局内碎片（仅本局）</div>
                </div>
                <div class="bg-slate-900/60 border border-amber-700/40 rounded-xl p-3">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🧩</span><span class="text-lg font-bold text-amber-200 tabular-nums">${runFragmentsRemaining.toLocaleString()}</span></div>
                    <div class="text-[10px] text-slate-400 mt-1">结算前剩余 · 局内碎片（仅本局）</div>
                </div>
                <div class="bg-slate-900/60 border border-purple-700/40 rounded-xl p-3">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🔮</span><span class="text-lg font-bold text-purple-300 tabular-nums">${carryOutEligible.toLocaleString()}</span></div>
                    <div class="text-[10px] text-slate-400 mt-1">${carryOutPercent}% 可带出 · 局外符文碎片（跨局保留）</div>
                </div>
                <div class="bg-slate-900/60 border border-emerald-700/40 rounded-xl p-3">
                    <div class="flex items-center gap-2"><span aria-hidden="true">🔮</span><span class="text-lg font-bold text-emerald-300 tabular-nums">${fragmentText}</span></div>
                    <div class="text-[10px] text-slate-400 mt-1">${Number.isFinite(fragmentCount) && fragmentCount >= 0
                        ? '已结算 · 局外符文碎片（跨局保留）'
                        : '局外符文碎片'}</div>
                    ${Number.isFinite(elementRuneSettlement?.fragmentBalanceAfter)
                        ? `<div class="text-[9px] text-slate-400 mt-1">结算后持有 ${elementRuneSettlement.fragmentBalanceAfter.toLocaleString()}</div>`
                        : ''}
                </div>
            </div>
            <div class="bg-slate-900/60 border border-slate-800 rounded-xl p-3 mb-3">
                <h2 class="text-xs font-bold text-slate-200 mb-2">${credits === null ? '局外元素材料' : '实际到账 · 局外元素材料'}</h2>
                <div class="text-xs text-slate-300">${elementText}</div>
            </div>
            <!-- 符文列表 -->
            <div class="bg-slate-900/60 border border-slate-800 rounded-xl p-3">
                <div class="text-[10px] text-slate-500 tracking-wider uppercase mb-2">结束时持有的符文 (${runesGained.length})</div>
                <div class="flex flex-wrap gap-2">
                    ${runesHtml}
                </div>
            </div>
        </section>
        `;
    },

    _gameover_renderLoadout({ terminalAmmo = [] }) {
        const ammo = terminalAmmo.length
            ? `<ul class="space-y-1">${terminalAmmo.map(slot => `
                <li>${slot.shapeLabel} · 基础伤害 ${slot.damage} · ${slot.multicastCount === 1 ? '单发' : `${slot.multicastCount} 连发`}
                    ${slot.entries.length ? ` · ${slot.entries.map(entry => `${entry.name} ${entry.value}`).join('、')}` : ''}
                </li>`).join('')}</ul>`
            : '没有可用的弹药记录';
        return `
        <section class="gameover-section mb-6 px-4 text-sm text-slate-300">
            <h2 class="mb-2 font-bold">最后一轮配备的弹药</h2>
            ${ammo}
        </section>`;
    },

    /**
     * @method _gameover_renderButtons
     * @description 渲染底部操作按钮区域。
     */
    _gameover_renderButtons({ elementRuneSettlement, standardVictory } = {}) {
        if (elementRuneSettlement === null) {
            return `
            <section class="gameover-buttons px-4 pb-10 flex flex-col gap-3">
                <p role="status" class="text-sm text-slate-200">奖励保存失败。请恢复浏览器存储空间，然后重试结算。</p>
                <button onclick="game.gameover_retrySettlement()"
                        class="w-full py-4 rounded-xl border border-amber-500/50 text-amber-200">
                    重试结算
                </button>
            </section>`;
        }
        const endlessBtn = standardVictory ? `
            <button onclick="game.gameover_continueEndless()"
                    class="w-full py-4 rounded-xl font-bold text-sm tracking-widest uppercase transition-all duration-200
                           bg-emerald-700/40 border border-emerald-400/70 text-emerald-100
                           hover:bg-emerald-600/50 hover:scale-[1.02] active:scale-[0.98] shadow-lg">
                <span class="text-lg mr-2">♾️</span>继续无尽炼金（第 21 回合起）
            </button>` : '';
        return `
        <section class="gameover-buttons px-4 pb-10 flex flex-col gap-3">
            <p class="text-xs text-slate-400">新一局保留局外资源与永久升级，重新选择遗物、制作弹药和收集局内符文。</p>
            ${endlessBtn}
            <!-- 前往商店 -->
            <button onclick="game.gameover_goToShop()"
                    class="w-full py-4 rounded-xl font-bold text-sm tracking-widest uppercase transition-all duration-200
                           bg-amber-900/20 border border-amber-500/40 text-amber-300
                           hover:bg-amber-900/40 hover:border-amber-400 hover:text-amber-100 hover:scale-[1.02]
                           active:scale-[0.98] shadow-lg">
                <span class="text-lg mr-2">⚒️</span>前往商店
            </button>
            <!-- 再来一局 -->
            <button onclick="game.gameover_playAgain()"
                    class="w-full py-4 rounded-xl font-bold text-sm tracking-widest uppercase transition-all duration-200
                           bg-indigo-900/30 border border-indigo-500/50 text-indigo-300
                           hover:bg-indigo-900/50 hover:border-indigo-400 hover:text-indigo-100 hover:scale-[1.02]
                           active:scale-[0.98] shadow-lg">
                <span class="text-lg mr-2">🔄</span>再来一局
            </button>
            <!-- 返回首页 -->
            <button onclick="game.gameover_goHome()"
                    class="w-full py-3 rounded-xl font-medium text-sm tracking-wider transition-all duration-200
                           bg-transparent border border-slate-700 text-slate-500
                           hover:border-slate-500 hover:text-slate-300 hover:bg-slate-800/30
                           active:scale-[0.98]">
                <span class="text-base mr-2">🏠</span>返回首页
            </button>
        </section>
        `;
    },

    // ==================== 按钮回调 ====================

    gameover_retrySettlement() {
        const snapshot = this._gameoverSettlementSnapshot;
        if (this.phase !== 'gameover' || snapshot?.elementRuneSettlement !== null) return;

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
