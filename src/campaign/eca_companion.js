/**
 * src/campaign/eca_companion.js — [Ver 16.0] ECA 陪玩伴侣「回音 Lira」与锚点 NPC 轻量化演出引擎
 *
 * Event-Condition-Action (ECA) 架构：
 * - 响应真实实战/工坊/遗物/地形/Boss 事件
 * - 严格非阻塞：1–2 行瞬读横幅，1600–2500ms 自动淡出，轻点瞬跳，绝不拦截发炮或覆盖模态框
 * - 同步驱动 saveData.narrativeProgress 跨周目记忆与 5 锚点线索解锁
 */

import {
    FIRST_LIFE_ZERO_SPOILER_COPY,
    getCampaignGateEvidence,
    isFirstLifeZeroSpoilerContext,
    NARRATIVE_NPCS,
    OPENING_FLASHBACKS,
    BOSS_PRE_BATTLE_QUOTES,
    WORKSHOP_NPC_WHISPERS,
    createDefaultNarrativeProgress,
    getActForRound,
} from '../data/narrative_fragments.js';
import { getNpcPortraitDataUrl } from '../ui/npc_portrait_renderer.js';
import { isCampaign100fMode } from './campaign_meta_economy.js';
import { ALPHA_LOW_SIGNAL_THRESHOLD, previewVeinCutImpact } from '../world_sim/campaign/alpha_network_telemetry.js';

export { FIRST_LIFE_ZERO_SPOILER_COPY, FIRST_LIFE_FORBIDDEN_SPOILER_TERMS, isFirstLifeZeroSpoilerContext } from '../data/narrative_fragments.js';

// Accept a WP-1 preview directly (or under ctx.preview), or simulate once on its private grid.
function carrierWarning(ctx, game, lowSignalOnly) {
    let impact = ctx.preview ?? ctx;
    const coords = ctx.targetCoords ?? ctx.coords;
    if (!ctx.preview && Array.isArray(coords)) {
        const session = ctx.session ?? game.campaignMarchEngine?.session ?? game.campaignWorldSession;
        if (!coords.length || !session?.engine) return null;
        impact = previewVeinCutImpact(session, coords);
    }
    const ratio = impact.alphaRatioAfter ?? impact.alphaRatio;
    const factor = impact.factorAfter ?? impact.alphaNetworkFactor;
    if (!Number.isFinite(ratio) || !Number.isFinite(factor)) return null;
    const low = ratio < ALPHA_LOW_SIGNAL_THRESHOLD;
    if (lowSignalOnly && !low) return null;
    if (!lowSignalOnly && (!Array.isArray(impact.newlyDormantCoords) || !Array.isArray(impact.newlyBetaCoords))) return null;
    const dormant = impact.newlyDormantCoords?.length;
    const beta = impact.newlyBetaCoords?.length;
    const signal = `预计载波系数 ${Number((factor * 100).toFixed(2))}%`;
    const subline = ratio === 0 ? '载波已断，A2 效能为 0%。'
        : low ? '信号低于 20%，A2 效能减半（50%）。' : '';
    return {
        speakerId: 'lira',
        badge: low ? '低信号警报' : '切脉预览',
        line: dormant !== undefined ? `下游 ${dormant} 格休眠，${beta ?? 0} 格矿化。${signal}。` : `${signal}。`,
        subline, newlyDormantCount: dormant, newlyBetaCount: beta,
        factorAfter: factor, alphaRatioAfter: ratio, triggersLowSignalWarning: low,
        durationMs: low ? 2500 : 2000,
    };
}

function _getNpcName(id) {
    return NARRATIVE_NPCS.find(n => n.id === id)?.name || '回音';
}

function _getNpcAccent(id) {
    return NARRATIVE_NPCS.find(n => n.id === id)?.accentColor || '#38bdf8';
}

export function ensureNarrativeProgress(game) {
    if (!game) return createDefaultNarrativeProgress();
    if (!game.saveData || typeof game.saveData !== 'object') {
        game.saveData = {};
    }
    if (!game.saveData.narrativeProgress || typeof game.saveData.narrativeProgress !== 'object') {
        game.saveData.narrativeProgress = createDefaultNarrativeProgress();
    }
    const np = game.saveData.narrativeProgress;
    if (!np.anchorClues || typeof np.anchorClues !== 'object') {
        np.anchorClues = createDefaultNarrativeProgress().anchorClues;
    }
    if (!Array.isArray(np.unlockedEndings)) np.unlockedEndings = [];
    if (!Array.isArray(np.seenTerrains)) np.seenTerrains = [];
    if (!Array.isArray(np.defeatedBosses)) np.defeatedBosses = [];
    return np;
}

export function ensureEcaRuntimeState(game) {
    if (!game) return { firedRuleIds: new Set(), lastTriggerRound: new Map(), activeToast: null, history: [] };
    const campaignRun = isCampaign100fMode(game) ? game._runId ?? null : undefined;
    if (!game._ecaState || game._ecaState.campaignRun !== campaignRun) {
        game._ecaState = {
            ...(campaignRun === undefined ? {} : { campaignRun }),
            firedRuleIds: new Set(),
            lastTriggerRound: new Map(),
            activeToast: null,
            history: [],
        };
    }
    return game._ecaState;
}

export const ECA_COMPANION_RULES = Object.freeze([
    {
        id: 'eca_run_start',
        event: 'run_start',
        priority: 100,
        oncePerRun: true,
        cooldownTurns: 0,
        condition: () => true,
        action: (ctx, np, game) => {
            if (isFirstLifeZeroSpoilerContext(game)) {
                return { speakerId: 'lira', badge: FIRST_LIFE_ZERO_SPOILER_COPY.openingBadge, line: FIRST_LIFE_ZERO_SPOILER_COPY.opening, durationMs: 2400 };
            }
            if (isCampaign100fMode(game)) {
                const { awakenedAfterDeath } = getCampaignGateEvidence(game);
                return { speakerId: 'lira', badge: '信道接通',
                    line: awakenedAfterDeath ? OPENING_FLASHBACKS.cycle2to4 : '回音：前代同型复制体信道已接通，正在校对音叉记录。', durationMs: 2400 };
            }
            const runCount = Math.max(1, Number(np.runCount) || 1);
            let line = OPENING_FLASHBACKS.cycle1;
            if ((np.unlockedEndings || []).length > 0) line = OPENING_FLASHBACKS.postClearCycle;
            else if ((np.highestActCleared || 0) >= 2) line = OPENING_FLASHBACKS.seenAct2Bones;
            else if (runCount >= 5) line = OPENING_FLASHBACKS.cycle5plus;
            else if (runCount >= 2) line = OPENING_FLASHBACKS.cycle2to4;
            return {
                speakerId: 'lira',
                badge: `观测 #${String(runCount).padStart(3, '0')}`,
                line,
                durationMs: 2400,
            };
        },
    },
    {
        id: 'eca_act_enter',
        event: 'act_enter',
        priority: 85,
        oncePerRun: false,
        cooldownTurns: 10,
        condition: (ctx) => Number(ctx?.act) >= 2 && Number(ctx?.act) <= 5,
        action: (ctx, np, game) => {
            const firstLife = isFirstLifeZeroSpoilerContext(game);
            const firstRoundOfAct = (ctx.act - 1) * 20 + 1;
            const act = getActForRound(firstLife ? firstRoundOfAct : ctx.round || firstRoundOfAct);
            const speakerByAct = { 2: 'vera', 3: 'marta', 4: 'vesper', 5: 'lira' };
            return {
                speakerId: speakerByAct[act.act] || 'lira',
                badge: `第 ${act.act} 幕 · ${act.title}`,
                line: firstLife && act.act === 2 ? FIRST_LIFE_ZERO_SPOILER_COPY.oldCity : act.summary,
                durationMs: 2500,
            };
        },
    },
    {
        id: 'eca_boss_encounter',
        event: 'boss_encounter',
        priority: 95,
        oncePerRun: false,
        cooldownTurns: 1,
        condition: (ctx) => Boolean(ctx?.bossKey),
        action: (ctx, np, game) => {
            const key = String(ctx.bossKey).replace(/^boss_/, '');
            const quotes = BOSS_PRE_BATTLE_QUOTES[key];
            const defeated = (np.defeatedBosses || []).includes(key);
            const firstLife = isFirstLifeZeroSpoilerContext(game);
            const pair = defeated && !firstLife ? quotes?.repeat : quotes?.first;
            const speaker = key === 'viridis' ? 'marta' : (key === 'chimera' ? 'vesper' : (key === 'custos' ? 'custos' : 'lira'));
            return {
                speakerId: speaker,
                badge: `首领预警 · R${ctx.round || '?'}`,
                line: firstLife && key === 'devourer' ? FIRST_LIFE_ZERO_SPOILER_COPY.devourer : pair?.[0] || '回音：前方检测到高密度晶石共鸣体！',
                subline: pair?.[1] || '',
                durationMs: 2600,
            };
        },
    },
    {
        id: 'eca_boss_defeated',
        event: 'boss_defeated',
        priority: 92,
        oncePerRun: false,
        cooldownTurns: 1,
        condition: (ctx) => Boolean(ctx?.bossKey),
        action: (ctx, np, game) => {
            const key = String(ctx.bossKey).replace(/^boss_/, '');
            if (!np.defeatedBosses.includes(key)) np.defeatedBosses.push(key);
            const clueUnlockByBoss = {
                ignis: { clueId: 'caspar_plate', speakerId: 'caspar', line: '卡斯帕：这半块热循环铭牌……原来我当年也在铸炉旁。' },
                devourer: { clueId: 'vesper_code', speakerId: 'vesper', line: '维斯帕：密道暗号对上了——这整座城下的仓都是我修的？' },
                mikro: { clueId: 'vera_codex', speakerId: 'vera', line: '薇拉：旧城课本的笔迹和我一模一样……我们是被反复播种的。' },
                viridis: { clueId: 'marta_report', speakerId: 'marta', line: '玛尔塔：一号缺陷单的签字折笔……当年我叫停过这场实验。' },
                custos: { clueId: 'custos_override', speakerId: 'custos', line: '库斯托斯：拿着我的最高安保副钥……去确认门后到底是什么。' },
            };
            const hit = clueUnlockByBoss[key];
            if (hit) {
                np.anchorClues[hit.clueId] = true;
                const line = key === 'mikro' && isFirstLifeZeroSpoilerContext(game) ? FIRST_LIFE_ZERO_SPOILER_COPY.codex : hit.line;
                return { speakerId: hit.speakerId, badge: '锚点证据解锁', line, clueId: hit.clueId, durationMs: 2500 };
            }
            return {
                speakerId: 'lira',
                badge: '观测归档',
                line: '回音：高能晶核已瓦解，前路坐标正在写入真理之书。',
                durationMs: 2000,
            };
        },
    },
    {
        id: 'eca_workshop_enter',
        event: 'workshop_enter',
        priority: 45,
        oncePerRun: false,
        cooldownTurns: 3,
        condition: () => true,
        action: (ctx) => {
            const act = getActForRound(ctx?.round || 1);
            return {
                speakerId: 'caspar',
                badge: `三仪殿 · 第 ${act.act} 幕`,
                line: WORKSHOP_NPC_WHISPERS.caspar[act.act] || WORKSHOP_NPC_WHISPERS.caspar[1],
                durationMs: 1800,
            };
        },
    },
    {
        id: 'eca_merchant_visit',
        event: 'merchant_visit',
        priority: 60,
        oncePerRun: false,
        cooldownTurns: 2,
        condition: () => true,
        action: (ctx, np, game) => {
            const act = getActForRound(ctx?.round || 1);
            return {
                speakerId: 'vesper',
                badge: '神秘炼金商',
                line: act.act === 3 && isFirstLifeZeroSpoilerContext(game)
                    ? FIRST_LIFE_ZERO_SPOILER_COPY.merchant : WORKSHOP_NPC_WHISPERS.vesper[act.act] || WORKSHOP_NPC_WHISPERS.vesper[1],
                durationMs: 2000,
            };
        },
    },
    {
        id: 'eca_relic_acquired',
        event: 'relic_acquired',
        priority: 65,
        oncePerRun: false,
        cooldownTurns: 2,
        condition: (ctx) => Boolean(ctx?.relicId),
        action: (ctx) => {
            if (ctx.relicId === 'chaos_pact') {
                return { speakerId: 'marta', badge: '医官警示', line: WORKSHOP_NPC_WHISPERS.marta.chaos_pact, durationMs: 2200 };
            }
            if (ctx.relicId === 'smuggler_bag') {
                return { speakerId: 'vesper', badge: '黑市暗语', line: '维斯帕：手感还顺吗？这袋子比教团的铁匣能装多了。', durationMs: 2000 };
            }
            return { speakerId: 'vera', badge: '遗物考据', line: '薇拉：又是一件晶冕纪工程插件——我先记在《真理之书》页边。', durationMs: 1900 };
        },
    },
    {
        id: 'eca_terrain_first_seen',
        event: 'terrain_first_seen',
        priority: 75,
        oncePerRun: false,
        cooldownTurns: 1,
        condition: (ctx, np) => Boolean(ctx?.terrainId) && !(np.seenTerrains || []).includes(ctx.terrainId),
        action: (ctx, np) => {
            np.seenTerrains.push(ctx.terrainId);
            const tips = {
                beta_vein_cluster: '回音：Beta 供能晶簇——先敲碎它断掉敌人护盾，还能抢回碎片！',
                alpha_resonant_prism: '回音：Alpha 谐振棱晶——控在 3-5 击内借光增伤，6 击过载会推进整排敌人！',
                stasis_vat_barrier: '玛尔塔：废弃培养仓！用火/毒/穿透灭活它，千万别让怪物压碎！',
                alpha_collector_conduit_net: '回音：Alpha 汲能脉网！拆后排根脉断源，或用风/冰/激光切线抢 SP！',
                self_repair_aegis_wall: '卡斯帕：自修复屏障每两回合散热一次，趁散热窗或挂火毒猛攻！',
                eternity_auth_pylon: '库斯托斯（残响）：权限锁柱会降伤——用匹配属性打三次就能反转归顺我方！',
            };
            return {
                speakerId: 'lira',
                badge: '新晶石机关',
                line: tips[ctx.terrainId] || '回音：检测到未记录的晶石地形，已录入战术手札。',
                durationMs: 2400,
            };
        },
    },
    {
        id: 'eca_prism_overload',
        event: 'prism_overload',
        priority: 72,
        oncePerRun: false,
        cooldownTurns: 2,
        condition: () => true,
        action: () => ({
            speakerId: 'lira',
            badge: 'Alpha -> Beta',
            line: '回音：棱晶过载已不可逆矿化为 Beta 碎岩！敌阵被脉冲推前了一格！',
            durationMs: 2000,
        }),
    },
    {
        id: 'eca_carrier_cut_warning',
        event: 'carrier_cut_preview',
        priority: 90,
        condition: (ctx, np, game) => isCampaign100fMode(game),
        action: (ctx, np, game) => carrierWarning(ctx, game, false),
    },
    {
        id: 'eca_signal_low_20',
        event: 'alpha_signal_low',
        priority: 95,
        condition: (ctx, np, game) => isCampaign100fMode(game),
        action: (ctx, np, game) => carrierWarning(ctx, game, true),
    },
    {
        id: 'eca_conduit_severed',
        event: 'conduit_severed',
        priority: 70,
        oncePerRun: false,
        cooldownTurns: 2,
        condition: () => true,
        action: () => ({
            speakerId: 'lira',
            badge: '脉网断源',
            line: '回音：输能脉切断成功！下游晶核即将矿化，顺便抢到了 +1 SP！',
            durationMs: 1900,
        }),
    },
    {
        id: 'eca_pylon_converted',
        event: 'pylon_converted',
        priority: 78,
        oncePerRun: false,
        cooldownTurns: 1,
        condition: () => true,
        action: () => ({
            speakerId: 'lira',
            badge: '权限反转',
            line: '回音：音叉晶频认证通过！锁柱已倒戈成为我方回声分裂中继塔！',
            durationMs: 2100,
        }),
    },
    {
        id: 'eca_parry_success',
        event: 'parry_success',
        priority: 55,
        oncePerRun: false,
        cooldownTurns: 3,
        condition: () => true,
        action: () => ({
            speakerId: 'lira',
            badge: '自动格挡共鸣',
            line: '回音：防御技捕获远程晶弹——零弹药反振已命中敌阵！',
            durationMs: 1700,
        }),
    },
    {
        id: 'eca_overclock_trigger',
        event: 'overclock_trigger',
        priority: 58,
        oncePerRun: false,
        cooldownTurns: 3,
        condition: () => true,
        action: () => ({
            speakerId: 'caspar',
            badge: '超频共鸣',
            line: '卡斯帕：这股超频脉动……整台炮台和炼金盘在同步震响！',
            durationMs: 1800,
        }),
    },
    {
        id: 'eca_pinball_jackpot',
        event: 'pinball_jackpot',
        priority: 56,
        oncePerRun: false,
        cooldownTurns: 2,
        condition: () => true,
        action: () => ({
            speakerId: 'vesper',
            badge: '弹珠机关大奖',
            line: '维斯帕：漂亮！全靶标清台爆出高纯晶簇了！',
            durationMs: 1700,
        }),
    },
    {
        id: 'eca_low_shield',
        event: 'low_shield',
        priority: 62,
        oncePerRun: false,
        cooldownTurns: 4,
        condition: () => true,
        action: () => ({
            speakerId: 'marta',
            badge: '防线告急',
            line: '玛尔塔：结界只剩一层！用防御技能自动格挡或先清前排！',
            durationMs: 1900,
        }),
    },
    {
        id: 'eca_r100_phase_shift',
        event: 'r100_phase_shift',
        priority: 98,
        oncePerRun: false,
        cooldownTurns: 0,
        condition: (ctx) => Number(ctx?.phase) >= 2,
        action: (ctx, np, game) => ({
            speakerId: 'lira',
            badge: `阿刻 · P${ctx.phase}`,
            line: ctx.phase === 2
                ? '回音：零号残响展开 Alpha 双脉！切断后方汲能根就能震出破绽！'
                : isFirstLifeZeroSpoilerContext(game) ? FIRST_LIFE_ZERO_SPOILER_COPY.memoryPillar
                    : '回音：击碎前世记忆晶柱——把你的这一世全功率灌进炮膛！',
            durationMs: 2500,
        }),
    },
    {
        id: 'eca_run_over',
        event: 'run_over',
        priority: 88,
        oncePerRun: true,
        cooldownTurns: 0,
        condition: () => true,
        action: (ctx, np, game) => {
            if (isFirstLifeZeroSpoilerContext(game)) {
                const line = ctx.victory ? FIRST_LIFE_ZERO_SPOILER_COPY.victory : FIRST_LIFE_ZERO_SPOILER_COPY.defeat;
                return { speakerId: 'lira', badge: '行军记录', line, durationMs: 2200 };
            }
            const defeat = isCampaign100fMode(game) ? '回音：信道记录已封存，未注入的晶萃已散失。'
                : `回音：第 ${np.runCount || 1} 世观测结束，30% 稳态碎片已封入铅铜暗匣。`;
            return {
                speakerId: 'lira', badge: ctx.victory ? '终局观测存档' : '余烬封存',
                line: ctx.victory ? '回音：永恒时代之门已被改写，观测日志归档完成。' : defeat,
                durationMs: 2200,
            };
        },
    },
]);

export function mountEcaCompanionToast(game, payload) {
    if (!payload || typeof document === 'undefined' || typeof document.getElementById !== 'function') return null;
    const container = document.getElementById('game-container') || document.body;
    if (!container || typeof document.createElement !== 'function') return null;

    const prev = document.getElementById('eca-companion-banner');
    if (prev && typeof prev.remove === 'function') prev.remove();

    const banner = document.createElement('div');
    banner.id = 'eca-companion-banner';
    banner.setAttribute?.('role', 'status');
    banner.setAttribute?.('aria-live', 'polite');

    const portraitUrl = getNpcPortraitDataUrl(payload.speakerId || 'lira', 48);
    const accent = payload.triggersLowSignalWarning ? '#fbbf24' : _getNpcAccent(payload.speakerId || 'lira');
    const speakerName = _getNpcName(payload.speakerId || 'lira');

    banner.style.borderColor = accent;
    banner.innerHTML = `
        <img class="eca-portrait" src="${portraitUrl}" alt="${speakerName}" width="40" height="40" />
        <div class="eca-body">
            <div class="eca-meta">
                <span class="eca-speaker" style="color:${accent};">${speakerName}</span>
                ${payload.badge ? `<span class="eca-badge">${payload.badge}</span>` : ''}
                <span class="eca-skip-hint">轻点跳过</span>
            </div>
            <div class="eca-line">${payload.line || ''}</div>
            ${payload.subline ? `<div class="eca-subline">${payload.subline}</div>` : ''}
        </div>
    `;

    const dismiss = () => {
        if (banner.parentNode) banner.remove();
        if (game?._ecaTimerId) {
            clearTimeout(game._ecaTimerId);
            game._ecaTimerId = null;
        }
    };
    banner.addEventListener?.('click', dismiss, { once: true });
    container.appendChild?.(banner);

    const ttl = Math.max(1200, Math.min(3000, Number(payload.durationMs) || 2000));
    if (game?._ecaTimerId) clearTimeout(game._ecaTimerId);
    if (game) {
        game._ecaTimerId = setTimeout(dismiss, ttl);
    }
    return banner;
}

export function ecaEmit(game, eventName, ctx = {}) {
    if (!eventName) return null;
    const np = ensureNarrativeProgress(game);
    const st = ensureEcaRuntimeState(game);
    const round = Math.max(1, Math.floor(Number(ctx?.round ?? game?.round) || 1));

    const matching = ECA_COMPANION_RULES
        .filter(rule => rule.event === eventName)
        .sort((a, b) => (b.priority || 0) - (a.priority || 0));

    for (const rule of matching) {
        if (rule.oncePerRun && st.firedRuleIds.has(rule.id)) continue;
        const lastR = st.lastTriggerRound.get(rule.id);
        if (lastR !== undefined && (round - lastR) < (rule.cooldownTurns || 0)) continue;
        let ok = false;
        try {
            ok = Boolean(rule.condition(ctx, np, game));
        } catch {
            ok = false;
        }
        if (!ok) continue;

        const payload = rule.action({ ...ctx, round }, np, game);
        if (!payload || !payload.line) continue;

        if (rule.oncePerRun) st.firedRuleIds.add(rule.id);
        st.lastTriggerRound.set(rule.id, round);
        st.activeToast = payload;
        st.history.push({ ruleId: rule.id, event: eventName, round, ...payload });
        if (st.history.length > 30) st.history.shift();

        if (!ctx.silent) {
            mountEcaCompanionToast(game, payload);
        }
        return payload;
    }
    return null;
}
