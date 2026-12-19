/**
 * src/plinko_fusion.js — [Ver 13.0] 倍率式弹珠机子弹合成核心引擎（12 槽偶对称零中段 + 纯 2D 刚体物理）
 *
 * 设计要点：
 *  1) 副弹拆珠（Ver 13.0 伤害语义与连射严格统一）：
 *     - 携带任意其他属性的副弹：基础 1 点伤害属于子弹本体，不拆伤害珠，仅 Math.max(0, damage - 1) 拆为伤害珠；
 *     - 纯白板副弹（无其他属性）：取消保底 2 颗膨胀，damage === 1 拆 1 颗、damage === 2 拆 2 颗（上限 6 颗）。
 *  2) 11 行正三角形 Plinko 盘（12 槽 0..11 偶对称），绝不继承采集钉盘任何模块或符文状态：
 *       基础盘面：[2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 2]
 *       中段 6 格（索引 3..8）恒定为 ×0，严禁出现 ×4，封顶 ×3；
 *       最外两翼 ×2 槽（索引 0、11）基础 10% 升级为 ×3，由「槽位拓宽」天赋（最高 52%）及遗物提升刷出 ×3 概率。
 *  3) 5 大熔炉天赋动态改造盘面倍率、熔渣回收、偏折磁场、精华克隆与暴击过载。
 */
import { CONFIG } from './config.js';
import { getAmmoFusionContext } from './ammo_fusion.js';
import { workshopCloneRecipes } from './workshop_flow.js';
import { ensureAmmoVault, removeVaultBullet, storeBulletsInVault } from './combat/ammo_vault.js';
import { isRefinedThisRound } from './combat/ammo_refinement.js';
import { MAX_BULLET_ATTR_LAYERS, clampSingleLayerSpecials, recordAttrPeakLayers } from './combat/attribute_scaling.js';
import { getExtraMulticast } from './utils/ammo_readability.js';
import { getCampaignWorkshopLocation } from './world_march/facility_workshop_bridge.js';
import {
    evaluateCampaignSignalTalent, getCampaignAlphaNetworkFactor, getLiveCampaignSignalTalent,
} from './campaign/campaign_meta_talents.js';
import {
    calcStarScaledPlinkoGains,
    getRecipeStarEfficiencies,
    getStarConversionEfficiency,
} from './combat/damage_calc.js';

export { getRecipeStarEfficiencies, getStarConversionEfficiency, calcStarScaledPlinkoGains };

export const PLINKO_ROWS = 11;
export const PLINKO_BUCKETS = PLINKO_ROWS + 1; // 12 槽: 0..11（偶对称）
export const BASE_BUCKET_MULTIPLIERS = [2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 2];
export const MAX_PLINKO_MULTIPLIER = 3;
export const PLINKO_ZERO_BUCKET_START = 3;
export const PLINKO_ZERO_BUCKET_END = 8; // 含首尾，共 6 格恒定为 0
const BINOM_11 = [1, 11, 55, 165, 330, 462, 462, 330, 165, 55, 11, 1];
export const MAX_FUSION_TIER = 3;
export const BASE_TILT_INFLUENCE = 0.13; // 物理倾台基础偏移权重（满倾 ±13%，叠加磁场天赋最高 ±21%）

// [Ver 15.1] 炼金熔炉 Fever 狂热系统（取代 Ver 14.0 连续 3 次未变异保底）
// ──────────────────────────────────────────────────────────────────────────────
// 数值与状态口径（逐条对齐玩家需求并保持无头单测与实时 UI 严格一致）：
//  1) 双通道 Fever 能量：
//     - persistentFever（持久值）：跨整局保留，每次熔炉结束不清空（存档/切场景保留，仅新局或 Fever 完整结束后归零）。
//     - temporaryFever（临时值）：单次熔炉内随落空累积，熔炉开始推进后按「0.5 / 1」口径衰减（最低 0），
//       单次未触发 Fever 的熔炉结束时临时值归 0（持久值保持不变）。
//  2) 「0.5 / 1」衰减口径：
//     - 分子 PLINKO_FEVER_TEMP_DECAY_PER_STEP = 0.5，分母权重 PLINKO_FEVER_TEMP_DECAY_STEP_WEIGHT = 1。
//     - 无头步进模型：每推进 1 步（steps = 1）临时值减少 0.5（例如初始 4 走 3 步 -> 2.5）；
//     - 实时 UI 演出：投珠开始（dropping 阶段）后按每秒 0.5（steps = dt / 1）连续平滑衰减，两者共享同一速率常数。
//     - Fever 激活期间暂停临时值衰减。
//  3) 落空与触发：
//     - 命中 ×0 槽（落空）：persistentFever += 1 且 temporaryFever += 1。
//     - 触发判定：totalFever = persistentFever + temporaryFever >= 10（PLINKO_FEVER_THRESHOLD）立即进入 Fever。
//  4) Fever 狂热效果与上限保护：
//     - 保底抬升：所有槽位倍率至少为 ×1（×0 槽全部抬至 ×1，原 ×1/×2/×3 槽不降）。
//     - 加成游标（bonus cursor）：从左到右再返回（0 -> 11 -> 0 往返摆动），每次 tick 给当前停靠槽位 +1 倍率。
//     - 上限保护：单槽封顶 ×3，单次 Fever 累计加成封顶 +14。
//  5) Fever 结束归零口径：
//     - 当次 Fever 至少结算 1 颗弹珠后，在本次熔炉结束时 persistentFever 与 temporaryFever 双清零至新基线 (0, 0)。
//     - 若在单次熔炉最后一颗弹珠才刚触发 Fever（0 颗弹珠享受 Fever），则将 active=true 顺延至下一次熔炉以免白白浪费。
// ──────────────────────────────────────────────────────────────────────────────
export const PLINKO_FEVER_THRESHOLD = 10;
export const PLINKO_FIRST_FEVER_THRESHOLD = 6;
export const PLINKO_FEVER_MISS_PERSISTENT_GAIN = 1;
export const PLINKO_FEVER_MISS_TEMP_GAIN = 1;
export const PLINKO_FEVER_TEMP_DECAY_PER_STEP = 0.5;
export const PLINKO_FEVER_TEMP_DECAY_STEP_WEIGHT = 1;
export const PLINKO_FEVER_MIN_BUCKET_MULT = 1;
export const PLINKO_FEVER_SLOT_CAP = 3;
export const PLINKO_FEVER_TOTAL_BONUS_CAP = 14;
export const PLINKO_FEVER_CURSOR_TICK_SEC = 0.22;
export const PLINKO_FEVER_IGNITION_DELAY_SEC = 0.95;
const SALVAGE_CHARGE_PER_MARBLE = 4.0;

function isCampaign100fMode(game) {
    return (game?.campaignMode || game?.saveData?.campaignMode) === 'campaign_100f';
}

function hasPreviousPlinkoRun(game) {
    return Number.isInteger(game?._runLifecycleEpoch) && game._plinkoFeverEpoch !== undefined
        && game._plinkoFeverEpoch !== game._runLifecycleEpoch;
}

export function resolvePlinkoFeverThreshold(game) {
    if (isCampaign100fMode(game) && (hasPreviousPlinkoRun(game)
        || (!game?.plinkoFever?.active && !(Number(game?.plinkoFever?.triggerCount) > 0)))) {
        return PLINKO_FIRST_FEVER_THRESHOLD;
    }
    return PLINKO_FEVER_THRESHOLD;
}

function clampAlphaFactor(value) {
    return Math.max(0, Math.min(1.5, Number(value) || 0));
}

/** @deprecated [Ver 15.1] 已由 PLINKO_FEVER_THRESHOLD (10) 替代，保留兼容导出防止 dangling import */
export const PLINKO_MUTATION_PITY_THRESHOLD = PLINKO_FEVER_THRESHOLD;
/** @deprecated [Ver 15.1] Fever 现覆盖全盘 12 槽，保留兼容导出防止 dangling import */
export const PLINKO_MUTATION_PITY_SLOTS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

function roundFeverVal(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const rounded = Math.round(n * 10000) / 10000;
    return rounded === 0 ? 0 : rounded;
}

function normalizeSlotBonuses(raw, bucketCount = PLINKO_BUCKETS) {
    const len = Math.max(1, Math.floor(Number(bucketCount) || PLINKO_BUCKETS));
    const out = new Array(len).fill(0);
    if (Array.isArray(raw)) {
        let remaining = PLINKO_FEVER_TOTAL_BONUS_CAP;
        for (let i = 0; i < Math.min(len, raw.length); i++) {
            const v = Math.floor(Number(raw[i]) || 0);
            out[i] = Math.min(remaining, PLINKO_FEVER_SLOT_CAP, Math.max(0, v));
            remaining -= out[i];
        }
    }
    return out;
}

/**
 * 纯函数：构建/规范化炼金熔炉 Fever 状态机对象（禁止依赖 DOM，永不产出 NaN 或负值）
 */
export function createPlinkoFeverState(init = {}) {
    const src = (init && typeof init === 'object') ? init : {};
    const bucketCount = Math.max(1, Math.floor(Number(src.bucketCount) || PLINKO_BUCKETS));
    const threshold = Math.max(1, Number(src.threshold) || PLINKO_FEVER_THRESHOLD);
    const persistentFever = roundFeverVal(src.persistentFever);
    const temporaryFever = roundFeverVal(src.temporaryFever);
    const totalFever = roundFeverVal(persistentFever + temporaryFever);
    const active = src.active !== undefined ? Boolean(src.active) : (totalFever >= threshold);
    const rawCursor = Math.floor(Number(src.cursorIndex));
    const cursorIndex = Number.isFinite(rawCursor) ? Math.max(0, Math.min(bucketCount - 1, rawCursor)) : 0;
    const cursorDir = Number(src.cursorDir) < 0 ? -1 : 1;
    const cursorTicks = Math.max(0, Math.floor(Number(src.cursorTicks) || 0));
    const slotBonuses = normalizeSlotBonuses(src.slotBonuses, bucketCount);
    const sumBonus = slotBonuses.reduce((a, b) => a + b, 0);
    const rawTotalBonus = Math.max(0, Math.floor(Number(src.totalBonusApplied) || 0));
    const totalBonusApplied = Math.min(PLINKO_FEVER_TOTAL_BONUS_CAP, Math.max(sumBonus, rawTotalBonus));
    const feverDropsResolved = Math.max(0, Math.floor(Number(src.feverDropsResolved) || 0));
    const triggerCount = Math.max(0, Math.floor(Number(src.triggerCount) || 0));
    const lastTickEvent = src.lastTickEvent && typeof src.lastTickEvent === 'object' ? { ...src.lastTickEvent } : null;

    return {
        persistentFever,
        temporaryFever,
        totalFever,
        threshold,
        active,
        cursorIndex,
        cursorDir,
        cursorTicks,
        slotBonuses,
        totalBonusApplied,
        feverDropsResolved,
        triggerCount,
        bucketCount,
        justTriggered: Boolean(src.justTriggered),
        lastTickEvent,
    };
}

/**
 * 读取并初始化当前局的炼金熔炉 Fever 持久状态（持久化在 game.plinkoFever，跨熔炉保留，新局自动归零）
 */
export function ensurePlinkoFeverState(game, bucketCount = PLINKO_BUCKETS, { preview = false } = {}) {
    if (!game || typeof game !== 'object') {
        return createPlinkoFeverState({ bucketCount });
    }
    const epoch = Number.isInteger(game._runLifecycleEpoch) ? game._runLifecycleEpoch : null;
    const campaign = isCampaign100fMode(game);
    const threshold = resolvePlinkoFeverThreshold(game);
    if (hasPreviousPlinkoRun(game)) {
        game.plinkoFever = createPlinkoFeverState({ bucketCount, threshold });
        game.plinkoMutationPity = 0;
    }
    if (!game.plinkoFever || typeof game.plinkoFever !== 'object') {
        // 兼容旧存档/外部直接写入 game.plinkoMutationPity 的情况
        const legacyPity = roundFeverVal(game.plinkoMutationPity);
        game.plinkoFever = createPlinkoFeverState({
            persistentFever: legacyPity,
            temporaryFever: 0,
            threshold,
            bucketCount,
        });
    } else {
        game.plinkoFever = createPlinkoFeverState({ ...game.plinkoFever, bucketCount, ...(campaign && { threshold }) });
    }
    if (epoch !== null) {
        game._plinkoFeverEpoch = epoch;
        game._plinkoMutationPityEpoch = epoch;
    }
    const prep = campaign && game.campaignMarchEngine?.campPrepEffects;
    if (!preview && prep?.feverPreHeat > 0 && !game.plinkoFever.active) {
        game.plinkoFever = createPlinkoFeverState({
            ...game.plinkoFever,
            temporaryFever: game.plinkoFever.temporaryFever + prep.feverPreHeat,
        });
        prep.feverPreHeat = 0;
    }
    game.plinkoMutationPity = Math.floor(game.plinkoFever.persistentFever);
    return game.plinkoFever;
}

export function addPlinkoPaidPreHeat(game, amount = 4) {
    const state = ensurePlinkoFeverState(game, game?.plinkoFever?.bucketCount, { preview: true });
    const heat = roundFeverVal(amount);
    if (!game || typeof game !== 'object' || !heat) return state;
    const persistentFever = roundFeverVal(state.persistentFever + heat);
    const heated = createPlinkoFeverState({ ...state, persistentFever });
    // 与自然触发共用首炉阈值切换、游标和奖励重置，不计作一次实际落珠。
    game.plinkoFever = !state.active && heated.totalFever >= heated.threshold
        ? recordPlinkoFeverDrop(heated, 1)
        : heated;
    game.plinkoMutationPity = Math.floor(persistentFever);
    return game.plinkoFever;
}

/**
 * 纯函数：按 0.5 / 1 口径衰减临时 Fever 值（每步/每秒减少 0.5，最低 0；持久值永不衰减）
 * - 支持传入原始数字：decayPlinkoTemporaryFever(4, 3) => 2.5
 * - 支持传入 Fever 状态对象：返回更新后的新状态对象（Fever 激活中暂停衰减）
 */
export function decayPlinkoTemporaryFever(stateOrTemp, steps = 1) {
    const safeSteps = Number.isFinite(Number(steps)) ? Math.max(0, Number(steps)) : 0;
    const rate = PLINKO_FEVER_TEMP_DECAY_PER_STEP / PLINKO_FEVER_TEMP_DECAY_STEP_WEIGHT;
    const delta = safeSteps * rate;

    if (typeof stateOrTemp === 'number' || stateOrTemp === null || stateOrTemp === undefined) {
        const cur = roundFeverVal(stateOrTemp);
        return roundFeverVal(Math.max(0, cur - delta));
    }
    const s = createPlinkoFeverState(stateOrTemp);
    if (s.active || delta <= 0) {
        return { ...s, justTriggered: false };
    }
    const nextTemp = roundFeverVal(Math.max(0, s.temporaryFever - delta));
    return createPlinkoFeverState({
        ...s,
        temporaryFever: nextTemp,
        active: false,
        justTriggered: false,
    });
}

/**
 * 纯函数：根据本次落槽倍率更新 Fever 状态
 * - 若已处于 Fever 中：累计 feverDropsResolved += 1，不重复加能
 * - 若未处于 Fever 中：
 *     1) 先按可选 decaySteps 衰减临时值（0.5 / 1 口径）；
 *     2) 若落空（hitMultiplier <= 0）：persistentFever += 1 且 temporaryFever += 1；
 *     3) 若 persistentFever + temporaryFever >= 10：立即激活 Fever（游标就位于 0 号槽、向右摆动）。
 */
export function recordPlinkoFeverDrop(state, hitMultiplier = 0, options = {}) {
    const bucketCount = Math.max(1, Math.floor(Number(options.bucketCount) || state?.bucketCount || PLINKO_BUCKETS));
    const s = createPlinkoFeverState({ ...(state || {}), bucketCount });
    const mult = Number(hitMultiplier) || 0;
    const decaySteps = Number.isFinite(Number(options.decaySteps)) ? Math.max(0, Number(options.decaySteps)) : 0;

    if (s.active) {
        return createPlinkoFeverState({
            ...s,
            active: true,
            feverDropsResolved: s.feverDropsResolved + 1,
            justTriggered: false,
        });
    }

    const decayed = decaySteps > 0 ? decayPlinkoTemporaryFever(s, decaySteps) : s;
    let persistentFever = decayed.persistentFever;
    let temporaryFever = decayed.temporaryFever;

    if (mult <= 0) {
        persistentFever = roundFeverVal(persistentFever + PLINKO_FEVER_MISS_PERSISTENT_GAIN);
        temporaryFever = roundFeverVal(temporaryFever + PLINKO_FEVER_MISS_TEMP_GAIN);
    }

    const totalFever = roundFeverVal(persistentFever + temporaryFever);
    if (totalFever >= s.threshold) {
        return createPlinkoFeverState({
            ...decayed,
            persistentFever,
            temporaryFever,
            threshold: s.threshold === PLINKO_FIRST_FEVER_THRESHOLD ? PLINKO_FEVER_THRESHOLD : s.threshold,
            active: true,
            cursorIndex: 0,
            cursorDir: 1,
            cursorTicks: 0,
            slotBonuses: new Array(bucketCount).fill(0),
            totalBonusApplied: 0,
            feverDropsResolved: 0,
            triggerCount: s.triggerCount + 1,
            bucketCount,
            justTriggered: true,
            lastTickEvent: null,
        });
    }

    return createPlinkoFeverState({
        ...decayed,
        persistentFever,
        temporaryFever,
        active: false,
        justTriggered: false,
    });
}

/**
 * 便捷纯函数：记录一次落空（命中 ×0 槽）
 */
export function recordPlinkoFeverMiss(state, options = {}) {
    return recordPlinkoFeverDrop(state, 0, options);
}

/**
 * 纯函数：Fever 保底抬升——所有槽位倍率至少 ×1（×0 -> ×1，原 ≥×1 不降）
 */
export function applyPlinkoFeverFloor(baseBuckets = BASE_BUCKET_MULTIPLIERS) {
    const base = Array.isArray(baseBuckets) && baseBuckets.length > 0
        ? baseBuckets
        : BASE_BUCKET_MULTIPLIERS;
    return base.map((m) => Math.max(PLINKO_FEVER_MIN_BUCKET_MULT, Math.floor(Number(m) || 0)));
}

/**
 * 纯函数：根据 Fever 状态计算当前有效盘面倍率
 * - 非 Fever：原样返回 baseBuckets（不修改入参）
 * - Fever 中：先全槽抬升至 >= ×1，再逐槽叠加 slotBonuses（单槽硬封顶 ×4）
 */
export function applyPlinkoFeverToBoard(baseBuckets, feverState = null, game = null) {
    const base = Array.isArray(baseBuckets) && baseBuckets.length > 0
        ? baseBuckets.map((m) => Math.max(0, Math.floor(Number(m) || 0)))
        : [...BASE_BUCKET_MULTIPLIERS];
    const len = base.length;
    const state = (feverState && typeof feverState === 'object')
        ? createPlinkoFeverState({ ...feverState, bucketCount: len })
        : createPlinkoFeverState({ persistentFever: roundFeverVal(feverState), temporaryFever: 0, bucketCount: len });

    if (!state.active) {
        const floorBuckets = game?._runFurnaceFloorPaid === true ? applyPlinkoFeverFloor(base) : base;
        return {
            active: false,
            buckets: [...floorBuckets],
            slots: [...floorBuckets],
            floorBuckets: [...floorBuckets],
            slotBonuses: new Array(len).fill(0),
            liftedIndices: base.flatMap((v, i) => v < floorBuckets[i] ? [i] : []),
            boostedIndices: [],
            pityIndices: [],
            cursorIndex: -1,
            cursorDir: 1,
            totalBonusApplied: 0,
            slotCap: PLINKO_FEVER_SLOT_CAP,
            totalBonusCap: PLINKO_FEVER_TOTAL_BONUS_CAP,
            fever: state,
        };
    }

    const floorBuckets = applyPlinkoFeverFloor(base);
    const liftedIndices = [];
    const boostedIndices = [];
    const buckets = new Array(len);
    const slotBonuses = normalizeSlotBonuses(state.slotBonuses, len);

    for (let i = 0; i < len; i++) {
        if (base[i] < PLINKO_FEVER_MIN_BUCKET_MULT && floorBuckets[i] >= PLINKO_FEVER_MIN_BUCKET_MULT) {
            liftedIndices.push(i);
        }
        const effective = Math.min(PLINKO_FEVER_SLOT_CAP, floorBuckets[i] + slotBonuses[i]);
        buckets[i] = effective;
        if (effective > floorBuckets[i]) {
            boostedIndices.push(i);
        }
    }

    return {
        active: true,
        buckets,
        slots: buckets,
        floorBuckets,
        slotBonuses,
        liftedIndices,
        boostedIndices,
        pityIndices: liftedIndices,
        cursorIndex: state.cursorIndex,
        cursorDir: state.cursorDir,
        totalBonusApplied: state.totalBonusApplied,
        slotCap: PLINKO_FEVER_SLOT_CAP,
        totalBonusCap: PLINKO_FEVER_TOTAL_BONUS_CAP,
        fever: state,
    };
}

/**
 * 纯函数：推进一次 Fever 加成游标（bonus cursor）巡游
 * - 往返路径：0 -> 1 -> ... -> N-1 -> N-2 -> ... -> 0 -> 1 ...（触碰两端自动反向，绝不越界或连击端点）
 * - 首跳（cursorTicks === 0）落在 0 号槽并施加 +1，后续每次 tick 前进 1 槽并施加 +1
 * - 上限保护：单槽不超过 slotCap（默认 ×4），累计总加成不超过 totalBonusCap（默认 +24）
 */
export function tickPlinkoFeverCursor(state, baseBuckets = BASE_BUCKET_MULTIPLIERS, options = {}) {
    const base = Array.isArray(baseBuckets) && baseBuckets.length > 0
        ? baseBuckets
        : BASE_BUCKET_MULTIPLIERS;
    const len = base.length;
    const s = createPlinkoFeverState({ ...(state || {}), bucketCount: len });
    if (!s.active) {
        return { ...s, lastTickEvent: null };
    }

    const slotCap = Math.min(PLINKO_FEVER_SLOT_CAP, Math.max(1, Math.floor(Number(options.slotCap) || PLINKO_FEVER_SLOT_CAP)));
    const totalBonusCap = Math.min(PLINKO_FEVER_TOTAL_BONUS_CAP, Math.max(0, Math.floor(Number(options.totalBonusCap ?? PLINKO_FEVER_TOTAL_BONUS_CAP))));
    const floorBuckets = applyPlinkoFeverFloor(base);
    const slotBonuses = normalizeSlotBonuses(s.slotBonuses, len);

    let nextIdx = s.cursorIndex;
    let nextDir = s.cursorDir;
    if (len <= 1) {
        nextIdx = 0;
        nextDir = 1;
    } else if (s.cursorTicks === 0) {
        // 第 1 次 tick 直接作用于起始槽位（默认最左 0 号槽），与 UI 高亮槽严格对齐
        nextIdx = Math.max(0, Math.min(len - 1, s.cursorIndex));
        nextDir = nextIdx >= len - 1 ? -1 : (nextIdx <= 0 ? 1 : s.cursorDir);
    } else {
        let candidate = s.cursorIndex + s.cursorDir;
        if (candidate >= len) {
            nextDir = -1;
            candidate = len - 2;
        } else if (candidate < 0) {
            nextDir = 1;
            candidate = 1;
        }
        nextIdx = Math.max(0, Math.min(len - 1, candidate));
        if (nextIdx >= len - 1) nextDir = -1;
        else if (nextIdx <= 0) nextDir = 1;
    }

    const prevMult = Math.min(slotCap, floorBuckets[nextIdx] + slotBonuses[nextIdx]);
    let nextMult = prevMult;
    let applied = false;
    let cappedReason = null;
    let totalBonusApplied = s.totalBonusApplied;

    if (totalBonusApplied >= totalBonusCap) {
        cappedReason = 'total_cap';
    } else if (prevMult >= slotCap) {
        cappedReason = 'slot_cap';
    } else {
        slotBonuses[nextIdx] += 1;
        totalBonusApplied += 1;
        nextMult = Math.min(slotCap, floorBuckets[nextIdx] + slotBonuses[nextIdx]);
        applied = true;
    }

    const lastTickEvent = {
        slotIndex: nextIdx,
        dir: nextDir,
        applied,
        prevMult,
        nextMult,
        delta: applied ? 1 : 0,
        cappedReason,
        totalBonusApplied,
        tickNumber: s.cursorTicks + 1,
    };

    return createPlinkoFeverState({
        ...s,
        active: true,
        cursorIndex: nextIdx,
        cursorDir: nextDir,
        cursorTicks: s.cursorTicks + 1,
        slotBonuses,
        totalBonusApplied,
        bucketCount: len,
        justTriggered: false,
        lastTickEvent,
    });
}

/**
 * 纯函数：显式结束 Fever，持久值与临时值全部归零至新基线 (0, 0)
 */
export function endPlinkoFever(state) {
    const s = createPlinkoFeverState(state);
    return createPlinkoFeverState({
        persistentFever: 0,
        temporaryFever: 0,
        active: false,
        cursorIndex: 0,
        cursorDir: 1,
        cursorTicks: 0,
        slotBonuses: new Array(s.bucketCount).fill(0),
        totalBonusApplied: 0,
        feverDropsResolved: 0,
        triggerCount: s.triggerCount,
        bucketCount: s.bucketCount,
        justTriggered: false,
        lastTickEvent: null,
    });
}

/**
 * 纯函数：单次熔炉结算结束后的 Fever 状态收尾
 * - 若本轮处于 Fever 且至少有 1 颗弹珠享受了 Fever：完整结束 Fever，持久/临时双清零；
 * - 若本轮最后一颗弹珠才刚触发 Fever（0 颗享受）：保留 active=true 带入下次熔炉（清空巡游进度待下次开启）；
 * - 若本轮未触发 Fever：持久值 persistentFever 完整保留（每次熔炉结束不清空），临时值 temporaryFever 归 0。
 */
export function finishPlinkoForgeSession(state) {
    const s = createPlinkoFeverState(state);
    if (s.active) {
        if (s.feverDropsResolved > 0) {
            return endPlinkoFever(s);
        }
        return createPlinkoFeverState({
            ...s,
            active: true,
            cursorIndex: 0,
            cursorDir: 1,
            cursorTicks: 0,
            slotBonuses: new Array(s.bucketCount).fill(0),
            totalBonusApplied: 0,
            feverDropsResolved: 0,
            justTriggered: false,
            lastTickEvent: null,
        });
    }
    return createPlinkoFeverState({
        ...s,
        persistentFever: s.persistentFever,
        temporaryFever: 0,
        active: false,
        justTriggered: false,
        lastTickEvent: null,
    });
}

/**
 * @deprecated [Ver 15.1] 兼容别名：请改用 ensurePlinkoFeverState(game)
 */
export function ensurePlinkoMutationPity(game) {
    const st = ensurePlinkoFeverState(game);
    return Math.floor(st.persistentFever);
}

/**
 * @deprecated [Ver 15.1] 兼容别名：请改用 recordPlinkoFeverDrop / recordPlinkoFeverMiss
 */
export function updatePlinkoMutationPity(pityCountOrState = 0, hitMultiplier = 0) {
    if (pityCountOrState && typeof pityCountOrState === 'object') {
        return recordPlinkoFeverDrop(pityCountOrState, hitMultiplier);
    }
    const cur = roundFeverVal(pityCountOrState);
    const mult = Number(hitMultiplier) || 0;
    if (mult <= 0) {
        return roundFeverVal(cur + PLINKO_FEVER_MISS_PERSISTENT_GAIN);
    }
    return cur;
}

/**
 * @deprecated [Ver 15.1] 兼容别名：请改用 applyPlinkoFeverToBoard(slots, feverState)
 */
export function applyPlinkoMutationPity(slots, feverStateOrCount = 0) {
    const boardRes = applyPlinkoFeverToBoard(slots, feverStateOrCount);
    return {
        ...boardRes,
        pityCount: boardRes.fever.totalFever,
        threshold: PLINKO_FEVER_THRESHOLD,
    };
}

function createSeededRng(seed = 1) {
    let s = (Math.floor(Math.abs(Number(seed) || 1)) * 2654435761) >>> 0;
    if (s === 0) s = 0x9e3779b9;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// [Ver 17.1] 严格隔离：严禁包含任何 _refine 超凡形态或 wind/flying_sword/overcharge/explosive/echo 等特殊属性，彻底防拆珠套利
// `laser` 已升格为与 overcharge / echo 一致的「不可拆解单层特殊属性」，不再可被拆成激光珠。
export const DISSOLVE_ATTR_KEYS = Object.freeze([
    'pyro', 'cryo', 'lightning', 'venom',
    'bounce', 'pierce', 'scatter',
    'multicast',
]);

export const NON_EXTRACTABLE_SPECIAL_ATTRS = Object.freeze([
    'flying_sword',
    'wind',
    'laser',
    'overcharge',
    'explosive',
    'echo',
    'rainbow',
    'resonance',
    'matryoshka',
]);

export const NON_EXTRACTABLE_SPECIAL_LABELS = Object.freeze({
    flying_sword: '飞剑',
    wind: '风',
    laser: '激光',
    overcharge: '超载',
    explosive: '爆炸',
    echo: '回响',
    rainbow: '彩虹',
    resonance: '共鸣',
    matryoshka: '套娃',
});

const NON_EXTRACTABLE_SET = new Set(NON_EXTRACTABLE_SPECIAL_ATTRS);

export function getNonExtractableSpecialAttrs(recipe) {
    if (!recipe || typeof recipe !== 'object') return [];
    const found = [];
    const seen = new Set();
    const push = (key, label) => {
        if (seen.has(key)) return;
        seen.add(key);
        found.push({ key, label: label || NON_EXTRACTABLE_SPECIAL_LABELS[key] || key });
    };
    const typeKey = recipe.type || recipe._marbleType || '';
    if ((Number(recipe.flying_sword) || 0) > 0 || typeKey === 'flying_sword' || recipe._replaceWithSonSword) {
        push('flying_sword');
    }
    if ((Number(recipe.wind) || 0) > 0 || typeKey === 'wind') push('wind');
    if ((Number(recipe.laser) || 0) > 0 || recipe.isLaser || typeKey === 'laser') push('laser');
    if ((Number(recipe.overcharge) || 0) > 0 || typeKey === 'overcharge') push('overcharge');
    if (Boolean(recipe.explosive) || typeKey === 'explosive') push('explosive');
    if ((Number(recipe.echo) || 0) > 0 || typeKey === 'echo') push('echo');
    if ((Number(recipe.rainbow) || 0) > 0 || typeKey === 'rainbow') push('rainbow');
    if ((Number(recipe.resonance) || 0) > 0 || typeKey === 'resonance') push('resonance');
    if (Boolean(recipe.isMatryoshka) || (Number(recipe.matryoshka) || 0) > 0) push('matryoshka');
    for (const k of Object.keys(recipe)) {
        if (k.endsWith('_refine') && recipe[k]) {
            const base = k.slice(0, -'_refine'.length);
            push(k, `${NON_EXTRACTABLE_SPECIAL_LABELS[base] || base}淬火`);
        }
    }
    return found;
}

export function getDonorsNonExtractableSummary(donorRecipes) {
    const list = Array.isArray(donorRecipes) ? donorRecipes.filter(Boolean) : (donorRecipes ? [donorRecipes] : []);
    const map = new Map();
    for (const r of list) {
        for (const item of getNonExtractableSpecialAttrs(r)) {
            if (!map.has(item.key)) map.set(item.key, item);
        }
    }
    return Array.from(map.values());
}

export function getPlinkoRefineLockReason(recipe, round = 1) {
    if (isRefinedThisRound(recipe, round)) {
        return '本回合已精炼锁定';
    }
    return '';
}

const MAX_VISUAL_MARBLES = 18;
const MAX_MULTI_VISUAL_MARBLES = 24;

/**
 * 读取熔炉工艺与遗物加成。战役 B 类保留实时读取入口，面板打开后仍跟随信号。
 */
export function readPlinkoTalents(game) {
    const cfg = CONFIG?.plinkoFusion || {};
    const upg = game?.saveData?.upgrades || {};
    const campaign = isCampaign100fMode(game);
    const read = (cfgKey, upgId, maxLv) => {
        if (campaign) {
            const level = game.campaignTalentModifiers?.talents?.[upgId]?.level ?? game.campaignMeta?.ownedLevels?.[upgId];
            return Math.max(0, Math.min(maxLv, Math.floor(Number(level) || 0)));
        }
        const fromCfg = Number(cfg[cfgKey]);
        const fromSave = Number(upg[upgId]);
        const val = Number.isFinite(fromCfg) && fromCfg > 0 ? fromCfg : (Number.isFinite(fromSave) ? fromSave : 0);
        return Math.max(0, Math.min(maxLv, Math.floor(val)));
    };
    let relicTier3Bonus = 0;
    const ownedRelics = Array.isArray(game?.ownedRelics) ? game.ownedRelics : [];
    for (const r of ownedRelics) {
        const id = typeof r === 'string' ? r : String(r?.id || '');
        const explicit = Number(r?.plinkoTier3Chance || r?.params?.plinkoTier3Chance || 0);
        if (explicit > 0) {
            relicTier3Bonus += explicit;
        } else if (id && (/plinko|fusion_luck|alchemy_furnace|golden_dice|lucky_coin/i.test(id))) {
            relicTier3Bonus += 0.08;
        }
    }
    const talents = {
        ...(game?._runFurnaceFloorPaid === true && { paidFloor: true }),
        slotWiden: read('slotWidenLevel', 'plinko_slot_widen', 3),
        slagSalvage: read('slagSalvageLevel', 'plinko_slag_salvage', 3),
        relicTier3Bonus: Math.min(0.16, Math.max(0, relicTier3Bonus)),
    };
    if (!campaign) return {
        ...talents,
        magnetBias: read('magnetBiasLevel', 'plinko_magnet_bias', 2),
        essenceClone: read('essenceCloneLevel', 'plinko_essence_clone', 2),
        critOverload: read('critOverloadLevel', 'plinko_crit_overload', 2),
    };
    const readCampaignEffect = id => getLiveCampaignSignalTalent(game, id);
    return {
        ...talents, campaignMode: 'campaign_100f', readCampaignEffect,
        get alphaFactor() { return getCampaignAlphaNetworkFactor(game); },
        get magnetBias() { return readCampaignEffect('plinko_magnet_bias')?.effectiveValue ?? 0; },
        get essenceClone() { return getEssenceCloneCount(this); },
        get critOverload() { return Math.trunc(readCampaignEffect('plinko_crit_overload')?.effectiveValue ?? 0); },
        tiltWindowBonus: game.campaignMarchEngine?.campPrepEffects?.feverPreHeat > 0 ? 0.25 : 0,
    };
}

function getEssenceCloneCount(talents) {
    if (isCampaign100fMode(talents)) {
        // Each quarter of effective clone strength yields one whole bead.
        return Math.trunc((talents.readCampaignEffect?.('plinko_essence_clone')?.effectiveValue ?? 0) * 4);
    }
    return Math.max(0, Math.floor(Number(talents.essenceClone) || 0));
}

function getPlinkoMagnetBias(board) {
    // Simulation copies the board when Fever changes the buckets. Read through that copy too.
    return board?.talents?.readCampaignEffect
        ? board.talents.readCampaignEffect('plinko_magnet_bias')?.effectiveValue ?? 0
        : Number(board?.magnetMaxBias) || 0;
}

/**
 * 计算外翼 ×2 槽刷新升级为 ×3 的概率（基础 10%，由槽位拓宽天赋 Lv1..3 提升至 24%/38%/52%，叠加遗物上限 60%）
 */
export function calcPlinkoTier3Chance(talents = {}) {
    const slotWiden = Math.max(0, Math.min(3, Math.floor(Number(talents.slotWiden) || 0)));
    const relicBonus = Math.max(0, Math.min(0.16, Number(talents.relicTier3Bonus) || 0));
    return Math.min(0.60, 0.10 + slotWiden * 0.14 + relicBonus);
}

/**
 * [Ver 13.0] 构建 11 行 12 槽偶对称倍率盘面：
 *  - 基础盘面固定为 [2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 2]
 *  - 中段 6 格（索引 3..8）恒定为 ×0，严禁被突变为非零
 *  - 严禁任何格出现 ×4，全局硬封顶 Math.min(3, ...)
 *  - 最外两翼 ×2 槽（索引 0 和 11）按基础 10% + 槽位拓宽天赋（满级 52%）+ 遗物加成刷新升级为 ×3
 * @param {object} talents - readPlinkoTalents 返回值
 * @param {number} seed - 确定性/每轮随机种子
 * @param {Function} [rng] - 可选外部随机源
 */
export function buildPlinkoBoardConfig(talents = {}, seed = 0, rng = null) {
    const campaign = isCampaign100fMode(talents);
    // Headless callers can supply an explicit board snapshot instead of a live Game.
    const snapshotLevels = campaign && !talents.readCampaignEffect ? {
        plinko_magnet_bias: talents.magnetBias,
        plinko_essence_clone: talents.essenceClone,
        plinko_crit_overload: talents.critOverload,
    } : null;
    const t = {
        slotWiden: Math.max(0, Math.min(3, Math.floor(Number(talents.slotWiden) || 0))),
        slagSalvage: Math.max(0, Math.min(3, Math.floor(Number(talents.slagSalvage) || 0))),
        relicTier3Bonus: Math.max(0, Math.min(0.16, Number(talents.relicTier3Bonus) || 0)),
        ...(campaign ? {
            campaignMode: 'campaign_100f',
            readCampaignEffect: talents.readCampaignEffect ?? (id =>
                evaluateCampaignSignalTalent(id, snapshotLevels[id], clampAlphaFactor(talents.alphaFactor))),
        } : {
            magnetBias: Math.max(0, Math.min(2, Math.floor(Number(talents.magnetBias) || 0))),
            essenceClone: Math.max(0, Math.min(2, Math.floor(Number(talents.essenceClone) || 0))),
            critOverload: Math.max(0, Math.min(2, Math.floor(Number(talents.critOverload) || 0))),
        }),
    };
    const rand = typeof rng === 'function' ? rng : createSeededRng(seed + 17);
    const buckets = [...BASE_BUCKET_MULTIPLIERS];
    const upgradedIndices = new Set();
    const mutatedIndices = new Set();
    const tier3Chance = calcPlinkoTier3Chance(t);

    // 1) 最外两翼 ×2 格（索引 0 和 11）：按 tier3Chance 刷新升级为 ×3（封顶 ×3，绝无 ×4）
    for (const wingIdx of [0, PLINKO_BUCKETS - 1]) {
        if (rand() < tier3Chance) {
            buckets[wingIdx] = Math.min(MAX_PLINKO_MULTIPLIER, 3);
            mutatedIndices.add(wingIdx);
            if (t.slotWiden > 0 || t.relicTier3Bonus > 0) {
                upgradedIndices.add(wingIdx);
            }
        }
    }

    // 2) 天赋「槽位拓宽」对次外翼 ×1 格（索引 1 和 10）提供概率升格至 ×2（绝不破中段 6 零，绝不超过 ×2）
    if (t.slotWiden > 0) {
        const wing1To2Chance = Math.min(0.32, t.slotWiden * 0.08);
        for (const innerWingIdx of [1, PLINKO_BUCKETS - 2]) {
            if (rand() < wing1To2Chance) {
                buckets[innerWingIdx] = Math.min(2, buckets[innerWingIdx] + 1);
                mutatedIndices.add(innerWingIdx);
                upgradedIndices.add(innerWingIdx);
            }
        }
    }

    // 3) 全局硬不变量守卫：中段 6 格恒定为 0，全盘面硬封顶 ×3（严禁 ×4）
    for (let i = 0; i < buckets.length; i++) {
        if (i >= PLINKO_ZERO_BUCKET_START && i <= PLINKO_ZERO_BUCKET_END) {
            buckets[i] = talents.paidFloor ? PLINKO_FEVER_MIN_BUCKET_MULT : 0;
        } else {
            buckets[i] = Math.max(0, Math.min(MAX_PLINKO_MULTIPLIER, buckets[i]));
        }
    }

    // 计算当前 11 行盘面精确二项理论数学期望（居中无倾台）
    let expectedMultiplier = 0;
    for (let i = 0; i < buckets.length; i++) {
        expectedMultiplier += (BINOM_11[i] / 2048) * buckets[i];
    }

    return {
        rows: PLINKO_ROWS,
        bucketCount: PLINKO_BUCKETS,
        buckets,
        maxMultiplier: MAX_PLINKO_MULTIPLIER,
        tier3Chance,
        upgradedIndices: Array.from(upgradedIndices),
        mutatedIndices: Array.from(mutatedIndices),
        expectedMultiplier,
        get magnetMaxBias() {
            return campaign ? t.readCampaignEffect('plinko_magnet_bias')?.effectiveValue ?? 0 : t.magnetBias * 0.04;
        },
        get alphaFactor() { return campaign ? clampAlphaFactor(talents.alphaFactor) : undefined; },
        talents: t,
        ...(campaign && {
            campaignMode: 'campaign_100f',
            tiltWindowBonus: talents.tiltWindowBonus === 0.25 ? 0.25 : 0,
        }),
    };
}

/**
 * 将副子弹的属性打散为对应属性弹珠队列
 * [Ver 13.0] 伤害拆解语义与连射严格统一：
 *  - 若副弹携带任何其他属性（非纯白板）：基础 damage=1 属于子弹本体不拆珠，仅 Math.max(0, recipeDmg - 1) 拆为伤害珠；
 *  - 若副弹是纯白板（无任何其他属性）：取消「保底 2 颗」膨胀，damage===1 只拆 1 颗、damage===2 拆 2 颗（上限 6 颗）。
 */
export function dissolveDonorToMarbles(donorRecipe, talents = {}) {
    if (!donorRecipe) return [];
    const raw = [];
    const countsByKey = new Map();

    for (const key of DISSOLVE_ATTR_KEYS) {
        if (NON_EXTRACTABLE_SET.has(key) || key.endsWith('_refine')) continue;
        // Ver 12.0 连射语义：multicast 严格等于额外连射次数（单发=0），绝不把基础首射拆成连射珠
        let layers = key === 'multicast'
            ? getExtraMulticast(donorRecipe, { respectSingleLock: false })
            : Math.max(0, Math.floor(Number(donorRecipe[key]) || 0));
        if (layers > 0) {
            countsByKey.set(key, layers);
            for (let i = 0; i < layers; i++) {
                raw.push({ key, weight: 1, cloned: false });
            }
        }
    }

    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const recipeDmg = Math.max(1, Math.floor(Number(donorRecipe.damage) || baseDmg));
    const hasOtherAttrs = raw.length > 0;

    if (hasOtherAttrs) {
        // 非纯白板：基础 1 点伤害不拆伤害珠，仅超出的额外伤害拆珠
        const extraDmg = Math.max(0, recipeDmg - baseDmg);
        if (extraDmg > 0) {
            const dmgMarbles = Math.min(6, extraDmg);
            for (let i = 0; i < dmgMarbles; i++) {
                raw.push({ key: 'damage', weight: 1, cloned: false });
            }
        }
    } else {
        // 纯白板副弹：按实际基础伤害拆珠（damage===1 只拆 1 颗，damage===2 拆 2 颗，封顶 6 颗）
        const dmgMarbles = Math.min(6, Math.max(1, recipeDmg));
        for (let i = 0; i < dmgMarbles; i++) {
            raw.push({ key: 'damage', weight: 1, cloned: false });
        }
    }

    // 天赋 4：精华增殖（克隆最高层数属性珠）
    const cloneLv = getEssenceCloneCount(talents);
    if (cloneLv > 0) {
        const ranked = Array.from(countsByKey.entries()).sort((a, b) => b[1] - a[1]);
        if (ranked.length > 0) {
            raw.push({ key: ranked[0][0], weight: 1, cloned: true });
            if (cloneLv >= 2) {
                const secondKey = ranked[1]?.[0] || ranked[0][0];
                raw.push({ key: secondKey, weight: 1, cloned: true });
            }
        } else {
            for (let i = 0; i < cloneLv; i++) {
                raw.push({ key: 'damage', weight: 1, cloned: true });
            }
        }
    }

    // 高配浓缩保护：总珠数 > 18 时，将同属性两两合并为 weight: 2 的浓缩珠，保持动画干脆
    let marbles = raw;
    if (marbles.length > MAX_VISUAL_MARBLES) {
        const grouped = new Map();
        for (const m of marbles) {
            grouped.set(m.key, (grouped.get(m.key) || 0) + m.weight);
        }
        const compacted = [];
        for (const [key, total] of grouped.entries()) {
            let rem = total;
            while (rem >= 2) {
                compacted.push({ key, weight: 2, cloned: false });
                rem -= 2;
            }
            if (rem === 1) compacted.push({ key, weight: 1, cloned: false });
        }
        marbles = compacted;
    }

    // 交错排列不同属性，让视觉掉落更具多彩层次感
    const byKey = new Map();
    for (const m of marbles) {
        if (!byKey.has(m.key)) byKey.set(m.key, []);
        byKey.get(m.key).push(m);
    }
    const interleaved = [];
    let added = true;
    while (added) {
        added = false;
        for (const list of byKey.values()) {
            if (list.length > 0) {
                interleaved.push(list.shift());
                added = true;
            }
        }
    }
    return interleaved.map((m, idx) => ({ ...m, id: idx }));
}

/**
 * [Ver 14.0] 将多颗已选副弹（素材弹珠）批量拆解为统一落盘属性珠队列
 * - 单颗副弹直接复用 dissolveDonorToMarbles，100% 保持原规则
 * - 多颗副弹逐颗拆解并保留 donorIndex 溯源，超出视觉上限时同属性浓缩为 weight >= 2，严格保持总属性权重守恒
 */
export function dissolveDonorsToMarbles(donorRecipes, talents = {}) {
    const list = Array.isArray(donorRecipes)
        ? donorRecipes.filter(Boolean)
        : (donorRecipes ? [donorRecipes] : []);
    if (list.length === 0) return [];
    if (list.length === 1) {
        return dissolveDonorToMarbles(list[0], talents).map((m, idx) => ({ ...m, id: idx, donorIndex: 0 }));
    }

    const raw = [];
    for (let dIdx = 0; dIdx < list.length; dIdx++) {
        const subMarbles = dissolveDonorToMarbles(list[dIdx], talents);
        for (const m of subMarbles) {
            raw.push({
                key: m.key,
                weight: m.weight || 1,
                cloned: !!m.cloned,
                donorIndex: dIdx,
            });
        }
    }

    // 多珠高配浓缩保护：总珠数超过 24 时按属性合并浓缩（严格保证总权重与各属性权重和不变）
    let marbles = raw;
    if (marbles.length > MAX_MULTI_VISUAL_MARBLES) {
        const grouped = new Map();
        for (const m of marbles) {
            grouped.set(m.key, (grouped.get(m.key) || 0) + (m.weight || 1));
        }
        const totalWeight = Array.from(grouped.values()).reduce((a, b) => a + b, 0);
        const unitWeight = Math.max(2, Math.ceil(totalWeight / MAX_MULTI_VISUAL_MARBLES));
        const compacted = [];
        for (const [key, total] of grouped.entries()) {
            let rem = total;
            while (rem >= unitWeight) {
                compacted.push({ key, weight: unitWeight, cloned: false, donorIndex: 0 });
                rem -= unitWeight;
            }
            if (rem > 0) compacted.push({ key, weight: rem, cloned: false, donorIndex: 0 });
        }
        marbles = compacted;
    }

    // 交错排列不同属性，保持多彩下落节奏
    const byKey = new Map();
    for (const m of marbles) {
        if (!byKey.has(m.key)) byKey.set(m.key, []);
        byKey.get(m.key).push(m);
    }
    const interleaved = [];
    let added = true;
    while (added) {
        added = false;
        for (const q of byKey.values()) {
            if (q.length > 0) {
                interleaved.push(q.shift());
                added = true;
            }
        }
    }
    return interleaved.map((m, idx) => ({ ...m, id: idx }));
}

/**
 * 汇总拆解弹珠统计，供顶部预览条显示
 */
export function summarizeMarbles(marbles) {
    const map = new Map();
    let totalCount = 0;
    let totalWeight = 0;
    for (const m of (marbles || [])) {
        totalCount += 1;
        totalWeight += m.weight || 1;
        const cur = map.get(m.key) || { key: m.key, count: 0, weight: 0, cloned: 0 };
        cur.count += 1;
        cur.weight += m.weight || 1;
        if (m.cloned) cur.cloned += 1;
        map.set(m.key, cur);
    }
    return {
        totalCount,
        totalWeight,
        groups: Array.from(map.values()).sort((a, b) => b.weight - a.weight),
    };
}

function createRefillEmbryo(game, slotTag = 0) {
    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const seq = (game && Number.isInteger(game._ammoFusionSeq)) ? game._ammoFusionSeq : 0;
    const id = `refill:${game?.round || 1}:${seq}:${slotTag}`;
    return {
        damage: baseDmg,
        bounce: 0,
        pierce: 0,
        scatter: 0,
        multicast: 0,
        finalHits: 0,
        _marbleType: 'white',
        _workshopOrigin: { id, type: 'white', runeSlots: [] },
    };
}

/**
 * 实时单行弹钉判定：根据当前物理倾台值 liveTilt ∈ [-1, 1] 与盘面磁场天赋决定向左(0)或向右(1)
 */
export function stepPlinkoRow(tilt = 0, board = {}, rng = Math.random) {
    const clampedTilt = Math.max(-1, Math.min(1, Number(tilt) || 0));
    const maxShift = BASE_TILT_INFLUENCE + getPlinkoMagnetBias(board);
    const pRight = Math.max(0.26, Math.min(0.74, 0.5 + clampedTilt * maxShift));
    return rng() < pRight ? 1 : 0;
}

/**
 * 根据已落定的逐颗弹珠结果（可由实时倾台物理逐行产生，也可由离线模拟产生）统一结算天赋奖励与产物配方
 */
export function finalizePlinkoFusion({
    primaryRecipe,
    donorRecipe,
    donorRecipes = null,
    board,
    marbles = [],
    drops = [],
    bias = 0,
    pRight = 0.5,
    round = 1,
    feverTriggerCount = 0,
    feverDropsCount = 0,
    feverPeakBonus = 0,
    feverSlotBonuses = null,
    feverFinalState = null,
    pityTriggerCount = 0,
    finalPityCount = null,
} = {}) {
    const gains = {};
    const zeroDrops = [];
    const campaign = isCampaign100fMode(board);
    let maxHitMultiplier = 0;
    let totalHitCount = 0;

    for (const d of drops) {
        const mult = Number(d.multiplier) || 0;
        const gain = Number(d.gain) || 0;
        if (mult > maxHitMultiplier) maxHitMultiplier = mult;
        if (gain > 0) {
            totalHitCount += 1;
            gains[d.key] = (gains[d.key] || 0) + gain;
        } else if (!campaign || mult <= 0) {
            zeroDrops.push({ marble: d, bucket: d.bucket });
        }
    }

    // 战役只按原珠 ×1 回捞，标准局继续使用原有返还规则。
    const originalSlagLevel = board?.talents?.slagSalvage || 0;
    const slagLv = campaign ? Math.max(0, Math.min(3, Number(originalSlagLevel) || 0)) : originalSlagLevel;
    const slagRefundPerDrop = campaign || slagLv < 1 ? 0 : slagLv >= 3 ? 3 : 2;
    const refundedFragments = zeroDrops.length * slagRefundPerDrop;
    const salvageCharge = zeroDrops.length * (1 + 0.25 * slagLv * clampAlphaFactor(board?.alphaFactor));
    const rescueCount = campaign
        ? Math.floor(salvageCharge / SALVAGE_CHARGE_PER_MARBLE)
        : slagLv < 2 ? 0 : Math.floor(zeroDrops.length / (slagLv >= 3 ? 3 : 4));
    const salvaged = [];
    for (let i = 0; i < rescueCount; i++) {
        const { key, weight } = zeroDrops[i].marble;
        const amount = weight || 1;
        gains[key] = (gains[key] || 0) + amount;
        salvaged.push({ key, amount });
    }

    // 天赋 5：暴击过载（任意弹珠命中 ≥ ×2 时额外增伤 + Lv2 送 1 SP）
    let critBonusDamage = 0;
    let critBonusSp = 0;
    if (maxHitMultiplier >= 2) {
        if (campaign) {
            const effect = board.talents?.readCampaignEffect?.('plinko_crit_overload');
            critBonusDamage = Math.trunc(effect?.effectiveValue ?? 0);
            critBonusSp = Math.trunc(effect?.skillCharge ?? 0);
        } else {
            const critLv = board?.talents?.critOverload || 0;
            critBonusDamage = critLv >= 2 ? 2 : critLv > 0 ? 1 : 0;
            critBonusSp = critLv >= 2 ? 1 : 0;
        }
        if (critBonusDamage > 0) gains.damage = (gains.damage || 0) + critBonusDamage;
    }

    const donorList = Array.isArray(donorRecipes) && donorRecipes.length > 0
        ? donorRecipes.filter(Boolean)
        : (donorRecipe ? [donorRecipe] : []);
    const donorCount = Math.max(1, donorList.length);
    const mainId = primaryRecipe?._workshopOrigin?.id || `mag:${round}:main`;
    const donorIds = donorList.length > 0
        ? donorList.map((d, idx) => d?._workshopOrigin?.id || `mag:${round}:donor:${idx}`)
        : [`mag:${round}:donor`];
    const donorId = donorIds.length === 1 ? donorIds[0] : donorIds.join('+');
    const prevTier = Number(primaryRecipe?._ammoFusion?.tier || (primaryRecipe?._ammoFusion ? 1 : 0));
    const nextTier = Math.min(MAX_FUSION_TIER, prevTier + 1);

    // [Ver 16.0] 按三维星级实时递减转换效率：不限制投料颗数与熔炼次数，逐点结算防止溢出
    const rawGains = { ...gains };
    const {
        effectiveGains,
        dimensionEfficienciesBefore,
        dimensionEfficienciesAfter,
        injectProgress = {},
        overflowGains = {},
    } = calcStarScaledPlinkoGains(primaryRecipe, rawGains, { round, targetTier: nextTier });

    // 生成最终产物配方
    const [product] = workshopCloneRecipes([primaryRecipe]);
    // 规范化主弹既有连射层数（严格非负整数，避免遗留 boolean 脏值）
    product.multicast = getExtraMulticast(primaryRecipe, { respectSingleLock: false });
    for (const [key, amount] of Object.entries(effectiveGains)) {
        if (!amount || amount <= 0) continue;
        if (NON_EXTRACTABLE_SET.has(key) || key.endsWith('_refine')) continue;
        // [Ver 17.2] 阶梯注入已在模拟阶段扣过 1/2/3/5 成本，这里只落已兑现的层数并严守 50 层上限
        const granted = Math.max(0, Math.floor(Number(amount) || 0));
        if (granted <= 0) continue;
        if (key === 'multicast') {
            const next = getExtraMulticast(product, { respectSingleLock: false }) + granted;
            product.multicast = Math.min(MAX_BULLET_ATTR_LAYERS, next);
        } else {
            const next = Math.min(MAX_BULLET_ATTR_LAYERS, (Number(product[key]) || 0) + granted);
            product[key] = next;
        }
    }

    // [Ver 17.2] 注入进度 / 溢层账本随产物继承（溢层专供精炼专精转化为词条）
    product._attrInjectProgress = {
        ...((primaryRecipe && primaryRecipe._attrInjectProgress) || {}),
    };
    for (const [key, progress] of Object.entries(injectProgress || {})) {
        if (progress > 0) product._attrInjectProgress[key] = progress;
    }
    product._attrOverflow = {
        ...((primaryRecipe && primaryRecipe._attrOverflow) || {}),
    };
    for (const [key, total] of Object.entries(overflowGains || {})) {
        if (total > 0) product._attrOverflow[key] = total;
    }

    // [Ver 17.2] 主弹的专精词条 / 精炼态 / 超凡形态必须原样传承（熔炼绝不吞掉 `_condensed` / `_refinementMastery` / `_refine`）
    if (primaryRecipe?._condensed && typeof primaryRecipe._condensed === 'object') {
        product._condensed = JSON.parse(JSON.stringify(primaryRecipe._condensed));
    }
    if (primaryRecipe?._refinementMastery && typeof primaryRecipe._refinementMastery === 'object') {
        product._refinementMastery = JSON.parse(JSON.stringify(primaryRecipe._refinementMastery));
    }
    if (primaryRecipe?._refine && typeof primaryRecipe._refine === 'object') {
        product._refine = JSON.parse(JSON.stringify(primaryRecipe._refine));
    }
    // [Ver 17.1] 单层特殊属性硬钳制：laser / overcharge / echo 严格 0 | 1（绝不再叠第 2 层）
    clampSingleLayerSpecials(product);
    if (campaign) recordAttrPeakLayers(product, board, primaryRecipe);

    product._ammoFusion = {
        mainId,
        donorId,
        donorIds,
        donorCount,
        tier: nextTier,
        round,
        plinko: true,
    };
    if (!product._workshopOrigin) {
        product._workshopOrigin = { id: mainId, type: product._marbleType || 'white', runeSlots: [] };
    }
    product._workshopOrigin.id = 'fusion:' + JSON.stringify([mainId, donorId, product._ammoFusion.tier]);
    delete product._marbleIndex;

    const effectiveFeverTriggers = Math.max(
        0,
        Math.floor(Number(feverTriggerCount || pityTriggerCount) || 0)
    );
    const normalizedFinalFever = feverFinalState
        ? createPlinkoFeverState(feverFinalState)
        : null;
    const result = {
        board,
        bias: Math.max(-1, Math.min(1, Number(bias) || 0)),
        pRight,
        marbles,
        drops,
        gains: effectiveGains,
        rawGains,
        injectProgress,
        overflowGains,
        dimensionEfficienciesBefore,
        dimensionEfficienciesAfter,
        donorCount,
        donorIds,
        zeroCount: zeroDrops.length,
        hitCount: totalHitCount,
        maxHitMultiplier,
        refundedFragments,
        ...(campaign && { salvageCharge }),
        salvaged,
        critBonusDamage,
        critBonusSp,
        feverTriggerCount: effectiveFeverTriggers,
        feverDropsCount: Math.max(0, Math.floor(Number(feverDropsCount) || 0)),
        feverPeakBonus: Math.max(0, Math.floor(Number(feverPeakBonus) || 0)),
        feverSlotBonuses: Array.isArray(feverSlotBonuses) ? [...feverSlotBonuses] : new Array(board?.bucketCount || PLINKO_BUCKETS).fill(0),
        feverFinalState: normalizedFinalFever,
        pityTriggerCount: effectiveFeverTriggers,
        product,
    };
    if (normalizedFinalFever) {
        result.finalPityCount = Math.floor(normalizedFinalFever.persistentFever);
    } else if (finalPityCount !== null && Number.isFinite(Number(finalPityCount))) {
        result.finalPityCount = Math.max(0, Math.floor(Number(finalPityCount)));
    }
    return result;
}

/**
 * 执行一次完整的倍率弹珠机模拟（支持单/多副弹 + Ver 15.1 双通道 Fever 狂热状态机，返回逐颗路径、增益与产物配方）
 */
export function simulatePlinkoFusion({
    primaryRecipe,
    donorRecipe,
    donorRecipes = null,
    game = null,
    talents = game ? readPlinkoTalents(game) : {},
    bias = 0,
    seed = 0,
    rng = Math.random,
    round = 1,
    feverState = game?.plinkoFever ?? null,
    pityCount = 0,
    enableFever = true,
    enablePity = true,
    decayStepsPerDrop = 1,
    cursorTicksPerFeverDrop = 2,
    usePhysics = false,
    width = 350,
    height = 280,
} = {}) {
    const board = buildPlinkoBoardConfig(game?._runFurnaceFloorPaid === true ? { ...talents, paidFloor: true } : talents, seed, rng);
    const baseBuckets = [...board.buckets];
    const donorList = Array.isArray(donorRecipes) && donorRecipes.length > 0
        ? donorRecipes.filter(Boolean)
        : (donorRecipe ? [donorRecipe] : []);
    const marbles = donorList.length > 1
        ? dissolveDonorsToMarbles(donorList, board.talents)
        : dissolveDonorToMarbles(donorList[0], board.talents);
    const clampBias = Math.max(-1, Math.min(1, Number(bias) || 0));
    const getRightChance = () => Math.max(0.35, Math.min(0.65, 0.5 + clampBias * getPlinkoMagnetBias(board)));
    const pRight = getRightChance();
    const geom = usePhysics ? createPlinkoPhysicsLayout(width, height, board) : null;

    const feverEnabled = Boolean(enableFever && enablePity);
    let fever = feverState
        ? createPlinkoFeverState({ ...feverState, bucketCount: board.bucketCount })
        : createPlinkoFeverState({
            persistentFever: roundFeverVal(pityCount),
            temporaryFever: 0,
            threshold: resolvePlinkoFeverThreshold(board),
            bucketCount: board.bucketCount,
        });
    let feverTriggerCount = 0;
    let feverDropsCount = 0;
    let feverPeakBonus = fever.totalBonusApplied;
    const ticksPerDrop = Math.max(1, Math.floor(Number(cursorTicksPerFeverDrop) || 1));

    const feverPeakSlotBonuses = [...fever.slotBonuses];
    const syncPeakSlotBonuses = (st) => {
        for (let i = 0; i < feverPeakSlotBonuses.length; i++) {
            if ((st.slotBonuses[i] || 0) > feverPeakSlotBonuses[i]) {
                feverPeakSlotBonuses[i] = st.slotBonuses[i];
            }
        }
    };

    // 若开局即携带已就绪的 Fever（例如上次最后一珠触发带入），先执行首跳让 0 号槽亮起
    if (feverEnabled && fever.active && fever.cursorTicks === 0 && marbles.length > 0) {
        fever = tickPlinkoFeverCursor(fever, baseBuckets);
        if (fever.totalBonusApplied > feverPeakBonus) feverPeakBonus = fever.totalBonusApplied;
        syncPeakSlotBonuses(fever);
    }

    const drops = [];
    for (const marble of marbles) {
        if (feverEnabled && fever.active) {
            for (let t = 0; t < ticksPerDrop; t++) {
                fever = tickPlinkoFeverCursor(fever, baseBuckets);
            }
            if (fever.totalBonusApplied > feverPeakBonus) feverPeakBonus = fever.totalBonusApplied;
            syncPeakSlotBonuses(fever);
        }
        const feverBoard = feverEnabled
            ? applyPlinkoFeverToBoard(baseBuckets, fever)
            : { active: false, buckets: baseBuckets, cursorIndex: -1, liftedIndices: [] };
        const activeBuckets = feverBoard.buckets;
        const feverActiveBefore = feverBoard.active;
        let steps = [];
        let bucket = 0;

        if (usePhysics) {
            const simBoard = { ...board, buckets: activeBuckets, feverActive: feverActiveBefore };
            const phys = simulatePlinkoBallPhysics({
                board: simBoard,
                layout: geom,
                tilt: clampBias,
                rng,
                feverState: feverEnabled ? fever : null,
            });
            bucket = phys.bucket;
        } else {
            for (let r = 0; r < board.rows; r++) {
                const goRight = rng() < getRightChance() ? 1 : 0;
                steps.push(goRight);
                bucket += goRight;
            }
        }

        const multiplier = activeBuckets[bucket] ?? 0;
        const gain = (marble.weight || 1) * multiplier;
        if (feverActiveBefore) feverDropsCount += 1;

        const feverBeforeSnap = {
            persistentFever: fever.persistentFever,
            temporaryFever: fever.temporaryFever,
            totalFever: fever.totalFever,
            active: fever.active,
        };
        let feverTriggeredNow = false;
        if (feverEnabled) {
            fever = recordPlinkoFeverDrop(fever, multiplier, {
                decaySteps: decayStepsPerDrop,
                bucketCount: board.bucketCount,
            });
            if (fever.justTriggered) {
                feverTriggeredNow = true;
                feverTriggerCount += 1;
                fever = tickPlinkoFeverCursor(fever, baseBuckets);
                if (fever.totalBonusApplied > feverPeakBonus) feverPeakBonus = fever.totalBonusApplied;
                syncPeakSlotBonuses(fever);
            }
        }

        drops.push({
            id: marble.id,
            key: marble.key,
            weight: marble.weight || 1,
            cloned: !!marble.cloned,
            donorIndex: marble.donorIndex ?? 0,
            steps,
            bucket,
            multiplier,
            gain,
            feverActiveBefore,
            feverTriggeredNow,
            feverBefore: feverBeforeSnap,
            feverAfter: {
                persistentFever: fever.persistentFever,
                temporaryFever: fever.temporaryFever,
                totalFever: fever.totalFever,
                active: fever.active,
            },
            cursorIndex: feverBoard.cursorIndex,
            pityTriggered: feverActiveBefore,
        });
    }

    const finalFever = feverEnabled ? finishPlinkoForgeSession(fever) : fever;

    return finalizePlinkoFusion({
        primaryRecipe,
        donorRecipe: donorList[0],
        donorRecipes: donorList,
        board,
        marbles,
        drops,
        bias: clampBias,
        pRight,
        round,
        feverTriggerCount,
        feverDropsCount,
        feverPeakBonus,
        feverSlotBonuses: feverPeakSlotBonuses,
        feverFinalState: finalFever,
        pityTriggerCount: feverTriggerCount,
        finalPityCount: Math.floor(finalFever.persistentFever),
    });
}

/**
 * [Ver 13.0 Bugfix] 扫描替换页 / 工坊上下文中所有未被选入 selectedIndices 且未被消耗为副弹的候选子弹，
 * 在覆盖 replaceAmmoContext / workshopState 之前自动收入弹药库存（并打标防止重复入库），杜绝未参合新弹蒸发！
 */
function archiveUnselectedContextCandidates(game, context, pRef, dRefOrRefs) {
    if (!game || !context || context.standalone || !context.owner) return 0;
    const owner = context.owner;
    if (owner._plinkoBenchedVaulted) return 0;

    const hasCompareLists = Array.isArray(owner.newRecipes) || Array.isArray(owner.chargedRecipes);
    const allCandidates = hasCompareLists
        ? [...(owner.newRecipes || []), ...(owner.chargedRecipes || [])]
        : (Array.isArray(owner.recipes) ? [...owner.recipes] : []);
    if (allCandidates.length === 0) return 0;

    const selectedIdxSet = new Set();
    if (Array.isArray(owner.selectedIndices)) {
        for (const idx of owner.selectedIndices) {
            if (Number.isInteger(idx) && idx >= 0 && idx < allCandidates.length) {
                selectedIdxSet.add(idx);
            }
        }
    } else {
        const slotRecipes = new Set((context.slots || []).map(s => s?.recipe).filter(Boolean));
        allCandidates.forEach((recipe, idx) => {
            if (slotRecipes.has(recipe)) selectedIdxSet.add(idx);
        });
    }

    const dRefs = Array.isArray(dRefOrRefs) ? dRefOrRefs : (dRefOrRefs ? [dRefOrRefs] : []);
    const donorRecipesSet = new Set();
    for (const dRef of dRefs) {
        if (dRef?.source === 'mag' && context.slots?.[dRef.index]?.recipe) {
            donorRecipesSet.add(context.slots[dRef.index].recipe);
        }
    }
    const primaryRecipe = (pRef?.source === 'mag' && context.slots?.[pRef.index]?.recipe)
        ? context.slots[pRef.index].recipe
        : null;

    const benched = [];
    for (let i = 0; i < allCandidates.length; i++) {
        if (selectedIdxSet.has(i)) continue;
        const rec = allCandidates[i];
        if (!rec || donorRecipesSet.has(rec) || rec === primaryRecipe) continue;
        benched.push(rec);
    }

    owner._plinkoBenchedVaulted = true;
    if (benched.length === 0) return 0;

    const added = storeBulletsInVault(game, benched, {
        silent: false,
        toastPrefix: '未参合子弹',
    });
    return added;
}

/**
 * 将倍率熔炉合成结果提交回游戏状态（支持多颗库存/出战副弹批量消耗 + 出战弹匣提交 + 保底计数持久化）
 * @param {number|{source:'mag'|'vault', index:number}} primaryRef
 * @param {number|{source:'mag'|'vault', index:number}|Array<number|{source:'mag'|'vault', index:number}>} donorRef
 */
export function commitPlinkoFusion(game, context, primaryRef, donorRef, simulation) {
    if (!game || !context || !simulation?.product) return 'stale';
    if (game._workshopActionInFlight || game._workshopLaunchInFlight || game._potionBlockedContinuation
        || game.workshop_trialActive?.()) return 'stale';

    const pRef = typeof primaryRef === 'object' && primaryRef !== null
        ? primaryRef
        : { source: 'mag', index: primaryRef };
    const rawDonors = Array.isArray(donorRef) ? donorRef : [donorRef];
    const seenDonorKeys = new Set();
    const donorRefs = [];
    for (const item of rawDonors) {
        if (item === null || item === undefined) continue;
        const d = typeof item === 'object' && item !== null
            ? { source: item.source === 'vault' ? 'vault' : 'mag', index: Number(item.index) }
            : { source: 'mag', index: Number(item) };
        if (!Number.isInteger(d.index) || d.index < 0) continue;
        if (d.source === pRef.source && d.index === pRef.index) continue;
        const key = `${d.source}:${d.index}`;
        if (seenDonorKeys.has(key)) continue;
        seenDonorKeys.add(key);
        donorRefs.push(d);
    }
    if (donorRefs.length === 0) return 'stale';

    const vault = ensureAmmoVault(game);
    const currentRound = Number(game.round) || 1;
    const primaryRec = pRef.source === 'vault' ? vault[pRef.index] : context.slots?.[pRef.index]?.recipe;
    if (isRefinedThisRound(primaryRec, currentRound)) {
        return 'refined_locked';
    }
    for (const d of donorRefs) {
        const donorRec = d.source === 'vault' ? vault[d.index] : context.slots?.[d.index]?.recipe;
        if (isRefinedThisRound(donorRec, currentRound)) {
            return 'refined_locked';
        }
    }

    // 校验库存边界，防止局部修改后失败
    if (pRef.source === 'vault' && (pRef.index < 0 || pRef.index >= vault.length)) return 'stale';
    const vaultDonorIndices = donorRefs
        .filter(d => d.source === 'vault')
        .map(d => d.index);
    for (const vIdx of vaultDonorIndices) {
        if (vIdx < 0 || vIdx >= vault.length) return 'stale';
    }
    const campaignStandalone = context.standalone && isCampaign100fMode(game);
    const location = campaignStandalone ? getCampaignWorkshopLocation(game) : null;
    if (location && typeof location === 'object' && location.access?.fusion?.locked) return 'stale';
    if (campaignStandalone && vault.length === 0) return 'stale';
    const finishCommit = () => {
        if (game._runFurnaceFloorPaid === true) game._runFurnaceFloorPaid = false;
        if (location?.access?.isSafeStop === false && location.marchEngine) location.marchEngine.furnaceHeatReady = false;
        try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        return 'ok';
    };
    const magDonorIndexSet = new Set(
        donorRefs.filter(d => d.source === 'mag').map(d => d.index)
    );

    // 持久化 Fever 状态（持久值跨熔炉保留，Fever 结束后清零，仅新局归零）
    ensurePlinkoFeverState(game);
    if (simulation.feverFinalState && typeof simulation.feverFinalState === 'object') {
        game.plinkoFever = createPlinkoFeverState(simulation.feverFinalState);
        game.plinkoMutationPity = Math.floor(game.plinkoFever.persistentFever);
    } else if (Number.isFinite(Number(simulation.finalPityCount))) {
        const nextPersistent = roundFeverVal(simulation.finalPityCount);
        game.plinkoFever = createPlinkoFeverState({
            ...game.plinkoFever,
            persistentFever: nextPersistent,
            temporaryFever: 0,
        });
        game.plinkoMutationPity = Math.floor(nextPersistent);
    }

    // 额外奖励：熔渣返碎片 & 暴击过载 SP
    if (!isCampaign100fMode(game) && simulation.refundedFragments > 0) {
        game.runFragments = (game.runFragments || 0) + simulation.refundedFragments;
    }
    if (simulation.critBonusSp > 0) {
        const cap = CONFIG?.gameplay?.maxSkillPoints || 3;
        game.skillPoints = Math.min(cap, (game.skillPoints || 0) + simulation.critBonusSp);
        if (typeof game.ui_updateSkillBar === 'function') game.ui_updateSkillBar();
    }

    const involvesVault = pRef.source === 'vault' || vaultDonorIndices.length > 0;

    // 路径 A：主弹或任意副弹来自弹药库存（库存副弹按索引降序精准出库，不破坏主弹与其他槽位）
    if (involvesVault) {
        const [productClone] = workshopCloneRecipes([simulation.product]);
        if (pRef.source === 'vault') {
            vault[pRef.index] = productClone;
        }
        // 降序删除库存副弹，彻底避免低位删除导致高位索引偏移
        vaultDonorIndices.sort((a, b) => b - a);
        for (const vIdx of vaultDonorIndices) {
            removeVaultBullet(game, vIdx);
        }

        const nextSlots = context.slots.map((slot, idx) => {
            if (pRef.source === 'mag' && idx === pRef.index) return { recipe: productClone, oldIndex: -1 };
            if (magDonorIndexSet.has(idx)) return { recipe: createRefillEmbryo(game, idx), oldIndex: -1, isRefill: true };
            return slot;
        });

        if (context.standalone) {
            game._ammoFusionSeq = (Number.isInteger(game._ammoFusionSeq) ? game._ammoFusionSeq : 0) + 1;
            const nextMag = workshopCloneRecipes(nextSlots.map(s => s.recipe));
            const carryBullets = Array.isArray(game.ammoQueue)
                ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
                : [];
            if (game.workshopRun) game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
            game.ammoQueue = [...carryBullets, ...workshopCloneRecipes(nextMag)];
            game._chargedAmmoQueue = null;
            if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
            if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
            return finishCommit();
        }

        // 先将未入选的其余新/旧候选弹自动存入弹药库存（放在 removeVaultBullet 之后避免索引偏移）
        simulation.archivedToVaultCount = archiveUnselectedContextCandidates(game, context, pRef, donorRefs);

        const comparing = game.phase === 'selection' || !!context.comparing;
        const stateKey = comparing ? 'replaceAmmoContext' : 'workshopState';
        const fresh = [], old = [], selected = [];
        const freshCount = nextSlots.filter(s => s.oldIndex < 0).length;
        for (const slot of nextSlots) {
            const [recipe] = workshopCloneRecipes([slot.recipe]);
            selected.push(slot.oldIndex < 0 ? fresh.push(recipe) - 1 : freshCount + old.push(recipe) - 1);
        }
        game[stateKey] = comparing
            ? {
                ...context.owner,
                ammoFusionSealed: true,
                _plinkoBenchedVaulted: true,
                newRecipes: fresh,
                chargedRecipes: old,
                selectedIndices: selected,
            }
            : {
                ...context.owner,
                ammoFusionSealed: true,
                _plinkoBenchedVaulted: true,
                recipes: fresh,
                presentation: { ...(context.owner.presentation || {}), reveal: fresh.length },
            };
        game.ammoQueue = workshopCloneRecipes(fresh);
        game._chargedAmmoQueue = old.length ? workshopCloneRecipes(old) : null;
        return finishCommit();
    }

    // 路径 B：主弹与所有副弹均来自出战弹匣（兼容单/多出战副弹）
    const primaryIndex = pRef.index;
    const nextSlots = context.slots.map((slot, idx) => {
        if (idx === primaryIndex) return { recipe: simulation.product, oldIndex: -1 };
        if (magDonorIndexSet.has(idx)) return { recipe: createRefillEmbryo(game, idx), oldIndex: -1, isRefill: true };
        return slot;
    });

    if (context.standalone) {
        game._ammoFusionSeq = (Number.isInteger(game._ammoFusionSeq) ? game._ammoFusionSeq : 0) + 1;
        const nextMag = workshopCloneRecipes(nextSlots.map(s => s.recipe));
        const carryBullets = Array.isArray(game.ammoQueue)
            ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
            : [];
        if (game.workshopRun) game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
        game.ammoQueue = [...carryBullets, ...workshopCloneRecipes(nextMag)];
        game._chargedAmmoQueue = null;
        if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
        if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
        return finishCommit();
    }

    // [Ver 13.0 Bugfix] 覆盖替换页/工坊上下文前，将未参合的其余新/旧候选子弹自动存入弹药库存
    simulation.archivedToVaultCount = archiveUnselectedContextCandidates(game, context, pRef, donorRefs);

    // 研磨结算 / 对比页提交
    const comparing = game.phase === 'selection' || !!context.comparing;
    const stateKey = comparing ? 'replaceAmmoContext' : 'workshopState';
    const fresh = [], old = [], selected = [];
    const freshCount = nextSlots.filter(s => s.oldIndex < 0).length;
    for (const slot of nextSlots) {
        const [recipe] = workshopCloneRecipes([slot.recipe]);
        selected.push(slot.oldIndex < 0 ? fresh.push(recipe) - 1 : freshCount + old.push(recipe) - 1);
    }
    game[stateKey] = comparing
        ? {
            ...context.owner,
            ammoFusionSealed: true,
            _plinkoBenchedVaulted: true,
            newRecipes: fresh,
            chargedRecipes: old,
            selectedIndices: selected,
        }
        : {
            ...context.owner,
            ammoFusionSealed: true,
            _plinkoBenchedVaulted: true,
            recipes: fresh,
            presentation: { ...(context.owner.presentation || {}), reveal: fresh.length },
        };
    game.ammoQueue = workshopCloneRecipes(fresh);
    game._chargedAmmoQueue = old.length ? workshopCloneRecipes(old) : null;
    return finishCommit();
}

export function getPlinkoFusionContext(game, options = {}) {
    const base = getAmmoFusionContext(game, options);
    if (!base) return base;
    const vault = ensureAmmoVault(game);
    const currentRound = Number(game?.round) || 1;
    const slots = Array.isArray(base.slots)
        ? base.slots.map(slot => {
            if (!slot) return slot;
            const refineLock = !slot.reason ? getPlinkoRefineLockReason(slot.recipe, currentRound) : '';
            return refineLock ? { ...slot, reason: refineLock } : slot;
        })
        : [];
    const validMag = slots.filter(s => s && !s.reason).length;
    const unlockedVaultCount = vault.filter(r => r && !isRefinedThisRound(r, currentRound)).length;
    const totalUnlocked = validMag + unlockedVaultCount;

    let reason = base.reason;
    if (!base.owner?.ammoFusionSealed) {
        if (reason && unlockedVaultCount > 0 && totalUnlocked >= 2 && reason !== '请先选满待装弹匣') {
            reason = null;
        }
        if (!reason && totalUnlocked < 2) {
            reason = '需要两枚可合成的独立子弹（本回合刚精炼的子弹已锁定）';
        }
    }
    if (options.standalone && isCampaign100fMode(game)) {
        const furnace = getCampaignWorkshopLocation(game, options)?.access.fusion;
        if (furnace?.locked) reason = furnace.unlockHint;
        else if (vault.length === 0) reason = '先在工坊预热补胚，将副弹放入库存';
    }
    return {
        ...base,
        slots,
        reason,
        vaultCount: vault.length,
        unlockedVaultCount,
    };
}

// ==================== [v12.0] 纯 2D 刚体物理 Plinko 引擎（UI 与万次蒙特卡洛单测共用） ====================

export const PLINKO_PHYSICS_CONFIG = Object.freeze({
    substeps: 3,
    gravityY: 535,
    maxSpeed: 485,
    dragXPer60Hz: 0.978,
    dragYPer60Hz: 0.992,
    pegRestitution: 0.415,
    pegRoughness: 13,
    // 两侧三角形物理斜导流挡板：紧贴最外侧圆钉 (r, 0) 与 (r, r) 外侧 0.95 * colSpacing 处
    railOffsetRatio: 0.95,
    railThickness: 2.2,
    railRestitution: 0.40,
    railInwardKick: 4,
    // 护栏内壁黄铜导流凸铆（中上段 r=0..7 阻断贴壁直线外淌通道，下段保留自然落槽口且零卡球）
    railBumperRadiusRatio: 0.10,
    railBumperMaxRow: 7,
    railBumperRestitution: 0.40,
    railBumperInwardKick: 6,
    // 中段倾台生效窗口：仅在第 2.0 行 ~ 第 8.2 行高度区间且限时窗口内施加侧向倾台重力
    tiltZoneStartRow: 2.0,
    tiltZoneEndRow: 8.2,
    tiltRampRows: 0.40,
    tiltMaxWindowSec: 0.65,
    tiltFadeOutSec: 0.14,
    // 柔和物理倾台侧向加速度（顶部出漏斗与底部隔板区衰减至 0）
    tiltBaseAccel: 52,
    tiltMagnetBonusAccel: 175,
    dividerCapR: 2.0,
    dividerRestitution: 0.34,
    maxBallAgeSec: 7.0,
});

function buildSlantedRail(side, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    // 左挡板向右下倾斜（dx < 0, dy > 0），朝三角形内部的法线为 (+dy/len, -dx/len)
    // 右挡板向右下倾斜（dx > 0, dy > 0），朝三角形内部的法线为 (-dy/len, +dx/len)
    const nx = side === 'left' ? (dy / len) : (-dy / len);
    const ny = side === 'left' ? (-dx / len) : (dx / len);
    return { side, x1, y1, x2, y2, dx, dy, len, nx, ny };
}

/**
 * 构建 10 行正三角钉阵、两侧三角形斜导流挡板、护栏内壁折返齿与中段倾台生效区几何布局
 */
export function createPlinkoPhysicsLayout(W, H, board = {}) {
    const rows = Math.max(1, Number(board?.rows) || PLINKO_ROWS);
    const bucketCount = Math.max(2, Number(board?.bucketCount) || PLINKO_BUCKETS);
    const colSpacing = Math.min((W - 14) / bucketCount, 33);
    const totalW = colSpacing * bucketCount;
    const startX = (W - totalW) / 2;
    const endX = startX + totalW;
    const topY = H * 0.125;
    const botY = H * 0.725;
    const rowH = (botY - topY) / rows;
    const bucketTopY = H * 0.752;
    const bucketH = Math.max(26, H * 0.132);
    const zeroCount = Math.max(1, PLINKO_ZERO_BUCKET_END - PLINKO_ZERO_BUCKET_START + 1);
    const feverBarX = startX + PLINKO_ZERO_BUCKET_START * colSpacing;
    const feverBarW = zeroCount * colSpacing;
    const feverBarY = bucketTopY + bucketH + 8;
    const feverBarH = Math.max(12, Math.min(18, H - feverBarY - 3));
    const feverBarRect = { x: feverBarX, y: feverBarY, w: feverBarW, h: feverBarH };
    const pegR = Math.max(2.5, Math.min(3.2, colSpacing * 0.105));
    const ballR = Math.max(4.4, Math.min(5.6, colSpacing * 0.185));

    const pegs = [];
    for (let r = 0; r < rows; r++) {
        const rowWidth = r * colSpacing;
        const y = topY + r * rowH;
        for (let c = 0; c <= r; c++) {
            pegs.push({
                r,
                c,
                key: `${r}:${c}`,
                x: W / 2 - rowWidth / 2 + c * colSpacing,
                y,
            });
        }
    }

    // 两侧三角形斜导流挡板：沿最外侧圆钉 (r, 0) 与 (r, r) 外侧 railOffsetRatio * colSpacing 平行下延
    const offsetRatio = PLINKO_PHYSICS_CONFIG.railOffsetRatio;
    const offsetX = offsetRatio * colSpacing;
    const rStart = -0.75;
    // 在 rEnd = bucketCount - 2 * offsetRatio 处恰好与底部最外侧箱壁 startX / endX 无缝衔接
    const rEnd = Math.min((bucketTopY - topY) / rowH, bucketCount - 2 * offsetRatio);
    const railY1 = topY + rStart * rowH;
    const railY2 = topY + rEnd * rowH;
    const leftX1 = W / 2 - (0.5 * rStart + offsetRatio) * colSpacing;
    const leftX2 = Math.max(startX, W / 2 - (0.5 * rEnd + offsetRatio) * colSpacing);
    const rightX1 = W / 2 + (0.5 * rStart + offsetRatio) * colSpacing;
    const rightX2 = Math.min(endX, W / 2 + (0.5 * rEnd + offsetRatio) * colSpacing);

    const leftRail = buildSlantedRail('left', leftX1, railY1, leftX2, railY2);
    const rightRail = buildSlantedRail('right', rightX1, railY1, rightX2, railY2);

    // 护栏内壁黄铜导流凸铆：按最外侧两钉中垂线投影至护栏，中上段封死贴壁滑槽且保证零卡球
    const segLen = Math.hypot(0.5 * colSpacing, rowH) || 1;
    const dPerp = offsetX * (rowH / segLen);
    const bumperR = Math.max(2.4, Math.min(4.0, colSpacing * PLINKO_PHYSICS_CONFIG.railBumperRadiusRatio));
    const bumperMaxRow = Math.min(rows - 2, PLINKO_PHYSICS_CONFIG.railBumperMaxRow ?? 6);
    const railBumpers = [];
    for (let r = 0; r <= bumperMaxRow; r++) {
        const my = topY + (r + 0.5) * rowH;
        const leftMidX = W / 2 - (0.5 * r + 0.25) * colSpacing;
        const lbx = leftMidX - leftRail.nx * dPerp;
        const lby = my - leftRail.ny * dPerp;
        if (lby >= railY1 + bumperR * 0.5 && lby <= railY2 - bumperR * 0.4) {
            railBumpers.push({ side: 'left', r, key: `L:${r}`, x: lbx, y: lby, radius: bumperR });
        }
        const rightMidX = W / 2 + (0.5 * r + 0.25) * colSpacing;
        const rbx = rightMidX - rightRail.nx * dPerp;
        const rby = my - rightRail.ny * dPerp;
        if (rby >= railY1 + bumperR * 0.5 && rby <= railY2 - bumperR * 0.4) {
            railBumpers.push({ side: 'right', r, key: `R:${r}`, x: rbx, y: rby, radius: bumperR });
        }
    }

    const tzStart = PLINKO_PHYSICS_CONFIG.tiltZoneStartRow;
    const tzEnd = PLINKO_PHYSICS_CONFIG.tiltZoneEndRow;
    const tiltZone = {
        startRow: tzStart,
        endRow: tzEnd,
        rampRows: PLINKO_PHYSICS_CONFIG.tiltRampRows,
        yStart: topY + tzStart * rowH,
        yEnd: topY + tzEnd * rowH,
        leftStartX: W / 2 - (0.5 * tzStart + offsetRatio) * colSpacing,
        rightStartX: W / 2 + (0.5 * tzStart + offsetRatio) * colSpacing,
        leftEndX: Math.max(startX, W / 2 - (0.5 * tzEnd + offsetRatio) * colSpacing),
        rightEndX: Math.min(endX, W / 2 + (0.5 * tzEnd + offsetRatio) * colSpacing),
        maxWindowSec: PLINKO_PHYSICS_CONFIG.tiltMaxWindowSec + (board?.tiltWindowBonus || 0),
        fadeOutSec: PLINKO_PHYSICS_CONFIG.tiltFadeOutSec,
    };

    return {
        W,
        H,
        rows,
        bucketCount,
        colSpacing,
        totalW,
        startX,
        endX,
        topY,
        botY,
        rowH,
        bucketTopY,
        bucketH,
        feverBarRect,
        pegR,
        ballR,
        pegs,
        rails: { left: leftRail, right: rightRail, offsetRatio, thickness: PLINKO_PHYSICS_CONFIG.railThickness },
        railBumpers,
        tiltZone,
    };
}

/**
 * 计算单颗弹珠当前是否处于中段倾台生效窗口，返回 [0, 1] 侧向重力衰减权重
 * - 顶部刚出漏斗（row < 2.0）与底部隔板区（row >= 7.5）：权重自动衰减为 0
 * - 进入中段后受限时窗口（maxWindowSec）约束，超时同样平滑衰减归零
 */
export function computeBallTiltFactor(ball, layout) {
    const tz = layout?.tiltZone;
    if (!ball || !tz || !layout?.rowH) {
        return { factor: 0, spatialWeight: 0, timeWeight: 0, phase: 'bottom', rowPos: 0, remainingRatio: 0 };
    }
    const rowPos = (ball.y - layout.topY) / layout.rowH;
    if (rowPos < tz.startRow) {
        return { factor: 0, spatialWeight: 0, timeWeight: 1, phase: 'top', rowPos, remainingRatio: 1 };
    }
    if (rowPos >= tz.endRow) {
        return { factor: 0, spatialWeight: 0, timeWeight: 0, phase: 'bottom', rowPos, remainingRatio: 0 };
    }

    const ramp = Math.max(0.05, tz.rampRows || 0.45);
    const inRamp = Math.max(0, Math.min(1, (rowPos - tz.startRow) / ramp));
    const outRamp = Math.max(0, Math.min(1, (tz.endRow - rowPos) / ramp));
    const spatialWeight = Math.min(inRamp, outRamp);

    const used = Math.max(0, Number(ball.tiltWindowElapsed) || 0);
    const remaining = Math.max(0, tz.maxWindowSec - used);
    const remainingRatio = tz.maxWindowSec > 0 ? remaining / tz.maxWindowSec : 0;
    const timeWeight = remaining <= 0
        ? 0
        : Math.min(1, remaining / Math.max(0.01, tz.fadeOutSec || 0.14));
    const factor = spatialWeight * timeWeight;
    const phase = remaining <= 0 ? 'expired' : 'active';
    return { factor, spatialWeight, timeWeight, phase, rowPos, remainingRatio };
}

/**
 * 生成一颗从顶部居中漏斗落出的纯 2D 刚体弹珠（顶部出漏斗阶段严禁叠加倾台偏移）
 */
export function spawnPlinkoPhysicsBall(marble, layout, rng = Math.random) {
    const funnelY = layout.topY - 22;
    const funnelX = layout.W / 2;
    const jitterX = (rng() - 0.5) * 4.4;
    const vx = (rng() - 0.5) * 26;
    const vy = 38 + rng() * 18;
    return {
        marble,
        x: funnelX + jitterX,
        y: funnelY + 5,
        vx,
        vy,
        rot: 0,
        angVel: vx * 0.14,
        age: 0,
        hitCooldown: 0,
        landed: false,
        bucket: -1,
        trail: [],
        tiltWindowElapsed: 0,
        tiltFactor: 0,
        tiltPhase: 'top',
        tiltRemainingRatio: 1,
        pegHits: 0,
        railHits: 0,
        isFeverBall: false,
    };
}

/**
 * 单帧纯 2D 刚体物理步进（3 子步积分 + 三角斜导流挡板 + 护栏折返齿 + 66 圆钉 + 13 底部隔板 + 中段限时倾台窗口）
 * 供 UI 动画、「瞬间物理结算」与 tests/sim_plinko_physics.mjs 万次蒙特卡洛验算完全共用。
 */
export function stepPlinkoPhysicsBall(ball, dt, layout, tilt = 0, options = {}) {
    if (!ball || ball.landed) return false;
    const cfg = PLINKO_PHYSICS_CONFIG;
    const board = options.board || {};
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;
    const onPegHit = typeof options.onPegHit === 'function' ? options.onPegHit : null;
    const onRailHit = typeof options.onRailHit === 'function' ? options.onRailHit : null;

    const SUBSTEPS = cfg.substeps;
    const subDt = dt / SUBSTEPS;
    const clampedTilt = Math.max(-1, Math.min(1, Number(tilt) || 0));
    // @perf-impact: 只在施加倾台时读取一个实时天赋，不新增渲染对象。
    const tiltScale = cfg.tiltBaseAccel + (clampedTilt ? getPlinkoMagnetBias(board) : 0) * cfg.tiltMagnetBonusAccel;

    const pegR = layout.pegR;
    const ballR = layout.ballR;
    const minPegDist = pegR + ballR;
    const minPegDistSq = minPegDist * minPegDist;
    const capR = cfg.dividerCapR;
    const minCapDist = capR + ballR;
    const railMinDist = ballR + (layout.rails?.thickness || cfg.railThickness) * 0.5;
    const leftWall = layout.startX + ballR + 1.5;
    const rightWall = layout.endX - ballR - 1.5;
    const railsList = layout.rails ? [layout.rails.left, layout.rails.right] : [];
    const railBumpers = layout.railBumpers || [];

    ball.age += dt;
    if (ball.hitCooldown > 0) ball.hitCooldown = Math.max(0, ball.hitCooldown - dt);

    for (let s = 0; s < SUBSTEPS; s++) {
        // 0. 中段倾台生效窗口：仅在 row ∈ [2.0, 8.2] 且未超时才施加侧向重力
        const tiltInfo = computeBallTiltFactor(ball, layout);
        if (tiltInfo.spatialWeight > 0) {
            ball.tiltWindowElapsed = (ball.tiltWindowElapsed || 0) + subDt;
        }
        ball.tiltFactor = tiltInfo.factor;
        ball.tiltPhase = tiltInfo.phase;
        ball.tiltRemainingRatio = tiltInfo.remainingRatio;

        const tiltGx = clampedTilt * tiltScale * tiltInfo.factor;
        ball.vx += tiltGx * subDt;
        ball.vy += cfg.gravityY * subDt;

        // 轻微空气/盘面阻尼与限速，防止高速隧穿与跨多列乱弹
        const dragX = Math.pow(cfg.dragXPer60Hz, subDt * 60);
        const dragY = Math.pow(cfg.dragYPer60Hz, subDt * 60);
        ball.vx *= dragX;
        ball.vy *= dragY;
        const spd = Math.hypot(ball.vx, ball.vy);
        if (spd < 14) {
            ball._stallSec = (ball._stallSec || 0) + subDt;
            if (ball._stallSec >= 0.10) {
                ball.vx += (rng() < 0.5 ? -1 : 1) * 28;
                ball.vy += 20;
                ball._stallSec = 0;
            }
        } else {
            ball._stallSec = 0;
        }
        if (spd > cfg.maxSpeed) {
            const k = cfg.maxSpeed / spd;
            ball.vx *= k;
            ball.vy *= k;
        }

        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;
        // 内部属性核心自转角积分（世界光影与阴影不随 rot 旋转）
        ball.angVel = ((ball.angVel || 0) * Math.pow(0.992, subDt * 60)) + (ball.vx / Math.max(4, ballR)) * 0.015;
        ball.rot = (ball.rot || 0) + ball.angVel * subDt;

        // 1. 两侧三角形斜导流挡板刚体碰撞（防止弹珠从三角形两侧空槽直接外淌进边角大奖槽）
        for (let ri = 0; ri < railsList.length; ri++) {
            const rail = railsList[ri];
            if (ball.y >= rail.y1 - ballR && ball.y <= rail.y2 + ballR) {
                const signedDist = (ball.x - rail.x1) * rail.nx + (ball.y - rail.y1) * rail.ny;
                if (signedDist < railMinDist) {
                    const push = railMinDist - signedDist + 0.14;
                    ball.x += rail.nx * push;
                    ball.y += rail.ny * push;
                    const vn = ball.vx * rail.nx + ball.vy * rail.ny;
                    if (vn < 0) {
                        ball.vx -= (1 + cfg.railRestitution) * vn * rail.nx;
                        ball.vy -= (1 + cfg.railRestitution) * vn * rail.ny;
                        // 轻微向内导流回弹，迫使边缘弹珠回到主钉阵参与真实随机碰撞
                        ball.vx += rail.nx * cfg.railInwardKick;
                        ball.vy += rail.ny * (cfg.railInwardKick * 0.25);
                        const rtx = -rail.ny;
                        const rty = rail.nx;
                        ball.angVel = (ball.vx * rtx + ball.vy * rty) / Math.max(4, ballR * 1.35);
                        ball.railHits = (ball.railHits || 0) + 1;
                        if (onRailHit) onRailHit(rail, ball);
                    }
                }
            }
        }

        // 1.5 护栏内壁黄铜导流凸铆碰撞（封死贴壁滑槽，确保不可顺着斜挡板直滑入 ×3/×4）
        for (let bi = 0; bi < railBumpers.length; bi++) {
            const bmp = railBumpers[bi];
            const dx = ball.x - bmp.x;
            const dy = ball.y - bmp.y;
            const minD = bmp.radius + ballR;
            const distSq = dx * dx + dy * dy;
            if (distSq < minD * minD) {
                const dist = Math.sqrt(distSq) || 0.001;
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = minD - dist;
                ball.x += nx * (overlap + 0.14);
                ball.y += ny * (overlap + 0.14);
                const vn = ball.vx * nx + ball.vy * ny;
                if (vn < 0) {
                    ball.vx -= (1 + cfg.railBumperRestitution) * vn * nx;
                    ball.vy -= (1 + cfg.railBumperRestitution) * vn * ny;
                    const inwardSign = bmp.side === 'left' ? 1 : -1;
                    ball.vx += inwardSign * cfg.railBumperInwardKick;
                    ball.angVel = (-ball.vx * ny + ball.vy * nx) / Math.max(4, ballR * 1.4);
                    ball.railHits = (ball.railHits || 0) + 1;
                    if (onRailHit) onRailHit(bmp, ball);
                }
            }
        }

        // 2. 机台左右玻璃侧壁碰撞（底部箱壁兜底）
        if (ball.x < leftWall) {
            ball.x = leftWall;
            ball.vx = Math.abs(ball.vx) * 0.56 + 10;
        } else if (ball.x > rightWall) {
            ball.x = rightWall;
            ball.vx = -Math.abs(ball.vx) * 0.56 - 10;
        }

        // 3. 66 颗圆钉真实刚体弹性碰撞
        if (ball.y < layout.bucketTopY + 4) {
            for (let i = 0; i < layout.pegs.length; i++) {
                const peg = layout.pegs[i];
                const dx = ball.x - peg.x;
                const dy = ball.y - peg.y;
                const distSq = dx * dx + dy * dy;
                if (distSq < minPegDistSq) {
                    const dist = Math.sqrt(distSq) || 0.001;
                    let nx = dx / dist;
                    let ny = dy / dist;
                    // 防止正顶死点无限平衡，施加真实微观表面偏角
                    if (Math.abs(nx) < 0.035 && ny < 0) {
                        nx = (rng() < 0.5 ? -1 : 1) * (0.06 + rng() * 0.05);
                        const normLen = Math.hypot(nx, ny);
                        nx /= normLen;
                        ny /= normLen;
                    }
                    // 分离穿透
                    const overlap = minPegDist - dist;
                    ball.x += nx * (overlap + 0.12);
                    ball.y += ny * (overlap + 0.12);

                    const vn = ball.vx * nx + ball.vy * ny;
                    if (vn < 0) {
                        ball.vx -= (1 + cfg.pegRestitution) * vn * nx;
                        ball.vy -= (1 + cfg.pegRestitution) * vn * ny;
                        // 切向微摩擦 + 物理粗糙度微小扰动
                        const tx = -ny;
                        const ty = nx;
                        const vt = ball.vx * tx + ball.vy * ty;
                        const roughness = (rng() - 0.5) * cfg.pegRoughness;
                        ball.vx = (ball.vx - vt * tx) + (vt * 0.93 + roughness) * tx;
                        ball.vy = (ball.vy - vt * ty) + (vt * 0.93 + roughness) * ty;
                        ball.angVel = Math.max(-22, Math.min(22, vt / Math.max(4, ballR * 1.15)));
                    }
                    ball.pegHits = (ball.pegHits || 0) + 1;
                    if (onPegHit) onPegHit(peg, ball);
                }
            }
        }

        // 4. 13 道底部舱口隔板圆顶 + 竖板物理碰撞（落点由真实越过隔板决定）
        if (ball.y >= layout.bucketTopY - minCapDist - 2) {
            for (let d = 0; d <= layout.bucketCount; d++) {
                const divX = layout.startX + d * layout.colSpacing;
                const cdx = ball.x - divX;
                const cdy = ball.y - layout.bucketTopY;
                const cDistSq = cdx * cdx + cdy * cdy;
                if (cDistSq < minCapDist * minCapDist) {
                    const cDist = Math.sqrt(cDistSq) || 0.001;
                    let nx = cdx / cDist;
                    let ny = cdy / cDist;
                    if (Math.abs(nx) < 0.08 && ny < 0) {
                        nx = (rng() < 0.5 ? -1 : 1) * 0.14;
                        const nLen = Math.hypot(nx, ny);
                        nx /= nLen;
                        ny /= nLen;
                    }
                    ball.x += nx * (minCapDist - cDist + 0.1);
                    ball.y += ny * (minCapDist - cDist + 0.1);
                    const vn = ball.vx * nx + ball.vy * ny;
                    if (vn < 0) {
                        ball.vx -= (1 + cfg.dividerRestitution) * vn * nx;
                        ball.vy -= (1 + cfg.dividerRestitution) * vn * ny;
                    }
                } else if (ball.y > layout.bucketTopY) {
                    const distX = ball.x - divX;
                    if (Math.abs(distX) < ballR + 1.1) {
                        const sign = distX >= 0 ? 1 : -1;
                        ball.x = divX + sign * (ballR + 1.2);
                        ball.vx = Math.abs(ball.vx) * 0.35 * sign;
                    }
                }
            }
        }

        // 5. 判定物理落入对应倍率槽
        if (ball.y >= layout.bucketTopY + 15 || ball.age >= cfg.maxBallAgeSec) {
            const rawIdx = Math.floor((ball.x - layout.startX) / layout.colSpacing);
            ball.bucket = Math.max(0, Math.min(layout.bucketCount - 1, rawIdx));
            ball.landed = true;
            return true;
        }
    }
    return false;
}

/**
 * 离线运行单颗弹珠的完整 2D 物理落点模拟（供单测与万次蒙特卡洛验算使用）
 */
export function simulatePlinkoBallPhysics({
    board = { rows: PLINKO_ROWS, bucketCount: PLINKO_BUCKETS, buckets: BASE_BUCKET_MULTIPLIERS, magnetMaxBias: 0 },
    layout = null,
    width = 350,
    height = 280,
    tilt = 0,
    rng = Math.random,
    dt = 1 / 60,
    maxFrames = 480,
    feverState = null,
    pityActive = false,
    pityCount = 0,
} = {}) {
    const baseBuckets = Array.isArray(board?.buckets) ? board.buckets : BASE_BUCKET_MULTIPLIERS;
    const useFever = Boolean(feverState?.active || pityActive || pityCount >= PLINKO_FEVER_THRESHOLD);
    const feverBoard = useFever
        ? applyPlinkoFeverToBoard(
            baseBuckets,
            feverState || { persistentFever: Math.max(pityCount, PLINKO_FEVER_THRESHOLD), active: true }
        )
        : null;
    const effectiveBoard = useFever
        ? { ...board, buckets: feverBoard.buckets, feverActive: true }
        : board;

    const geom = layout || createPlinkoPhysicsLayout(width, height, effectiveBoard);
    const ball = spawnPlinkoPhysicsBall({ id: 0, key: 'damage', weight: 1 }, geom, rng);
    if (useFever) ball.isFeverBall = true;

    let frames = 0;
    let peakTiltFactor = 0;
    while (!ball.landed && frames < maxFrames) {
        stepPlinkoPhysicsBall(ball, dt, geom, tilt, {
            board: effectiveBoard,
            rng,
        });
        if (ball.tiltFactor > peakTiltFactor) peakTiltFactor = ball.tiltFactor;
        frames++;
    }
    if (!ball.landed) {
        const rawIdx = Math.floor((ball.x - geom.startX) / geom.colSpacing);
        ball.bucket = Math.max(0, Math.min(geom.bucketCount - 1, rawIdx));
        ball.landed = true;
    }
    const buckets = Array.isArray(effectiveBoard?.buckets) ? effectiveBoard.buckets : BASE_BUCKET_MULTIPLIERS;
    const multiplier = buckets[ball.bucket] ?? 0;
    return {
        bucket: ball.bucket,
        multiplier,
        feverActive: useFever,
        pityTriggered: useFever,
        age: ball.age,
        frames,
        pegHits: ball.pegHits,
        railHits: ball.railHits,
        peakTiltFactor,
        tiltWindowElapsed: ball.tiltWindowElapsed,
    };
}
