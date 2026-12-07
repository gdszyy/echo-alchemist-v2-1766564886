/**
 * src/combat/skill_synergy.js — Ver 15.4「技能联动中枢」P0 实现（纯逻辑，可在 Node 内单测）
 *
 * 依据：docs/design/v154/05_v154_master_blueprint.md（A.4 / A.5 / A.6，SSOT）
 *       docs/design/v154/02_skill_synergy_proposal.md（R5）
 *
 * 职责边界
 *  - 本文件只做「技能侧」：4 段管线（Context → Mutation → Dispatch → Echo）、阶位派生、
 *    超频经济、共鸣爆发、词条变异、引爆催化、晶石拦截/反射窗、`cat` 层原始值 `U_cat`。
 *  - 层算子硬钳 `M_k = min(max(1,U_k), cap_k(d), Upc_k(d))` 归 03（`damage_calc.js`）；
 *    本文件只产出**被生产方上限钳过的** `U_cat`（05 §A.4：R1–9 1.00 / R10–19 ≤2.5 / R20+ ≤3.60）。
 *  - `crystalResonance` 的唯一写入口是 03 的 `combat_addCrystalResonance`；本文件不写它，
 *    反射一律经 `game.combat_crystalShot_reflect(shot, {source:'skill', ratio:3})`（I9）。
 *  - 回滚开关：`CONFIG.skillSynergy.enabled === false` ⇒ 全部入口返回 v15.3 行为（I10）。
 */

import { CONFIG } from '../config.js';
import { estimateRecipeExpectedShotDamage } from './damage_calc.js';

export const SKILL_SYNERGY_VERSION = '15.4';

// ============================================================================
// 0. 常量 / 默认配置（与 02 §11.1 逐字段一致；CONFIG.skillSynergy 缺失时的兜底）
// ============================================================================

/** @type {Readonly<object>} 02 §11.1 的 `CONFIG.skillSynergy` 兜底值（配置尚未落地时也能跑） */
const DEFAULT_SKILL_SYNERGY = Object.freeze({
    enabled: true,
    tierRules: {
        t1: { requires: 'slot2_unlocked', minRound: 6 },
        t2: { round: 10, bossKills: 1 },
        t3: { round: 20, bossKills: 2 },
    },
    overclock: {
        capByTier: [0, 1, 2, 3],
        perRoundGainCap: 2,
        outputMult: 1.5,
        overflowCharge: 0.25,
        bankCap: 2.0,
        bankPerCharge: 1.0,
        bankChargesPerRound: 1,
        jackpotFirstPerRound: true,
    },
    catalyst: {
        stackValue: 0.2,
        stackCapByTier: [0, 0, 5, 10],
        uCapByTier: [1, 1, 2.5, 4.0],
        overclockExtraStack: 1,
        damageBudgetMult: 2.5,
        displayMinEffective: 1.15,
    },
    burst: { shots: 2, bonusByTier: [0, 0, 0.5, 1.0], openCatalystHits: 2, openReflects: 2 },
    mutation: { maxByTier: [0, 1, 1, 2], enabledHooks: 'P0' },
    pulse: { enabled: false, countByTier: [0, 0, 1, 2], overclockExtra: 1 },
    crystal: {
        interceptPerCost: 1,
        aegisParryBase: 2,
        parryTag: 'defense',
        reflectsPerTurnMax: 2,
        reflectResonanceRatio: 3,
        reflectAmmoCost: 0,
    },
    p2: {
        grandResonance: false,
        echoCast: false,
        pinboardEchoMarks: false,
        furnaceSeals: false,
        keepOverclockToggle: false,
    },
});

/**
 * 05 §A.4 的 `cat` 层生产方上限 `Upc_cat(d)`（03 §B.3 深度参考 3.60）。
 * 这是**生产端**上限：`U_cat` 永远不越过它，03 之后再执行 `min(…, cap(d), Upc(d))`。
 * 运行时以 `CONFIG.balance.v154Compound.layers.cat.upcSteps` 为准（config 是 SSOT），
 * 常量表只在配置缺失时兜底。
 */
export const CATALYST_UPC_BY_DEPTH = Object.freeze({ shallow: 1.0, mid: 2.5, deep: 3.6 });

/** 05 §A.4：`cat` 层阶位上限（Grand 6.0 属 P2，不进本版） */
export function getCatalystUpc(depth) {
    const d = clampFinite(depth, 1, 100, 1);
    const steps = CONFIG?.balance?.v154Compound?.layers?.cat?.upcSteps;
    if (Array.isArray(steps) && steps.length) {
        for (const step of steps) {
            if (!Array.isArray(step) || step.length < 2) continue;
            const maxDepth = step[0];
            const value = Number(step[1]);
            if (!Number.isFinite(value)) continue;
            if (maxDepth == null || d <= Number(maxDepth)) return clampFinite(value, 1, 8, CATALYST_UPC_BY_DEPTH.deep);
        }
    }
    if (d <= 9) return CATALYST_UPC_BY_DEPTH.shallow;
    if (d <= 19) return CATALYST_UPC_BY_DEPTH.mid;
    return CATALYST_UPC_BY_DEPTH.deep;
}

/** 过热爆炸阈值（与 `combat_activateSkill` 的 `skill_meltdown_nova` 同口径 100） */
const OVERHEAT_THRESHOLD = 100;

/** 冻结判定（与 `enemy.isFrozen` 同口径：≤ −34 或 frozenTurns > 0） */
const FREEZE_THRESHOLD = -34;

/** 02 §5.1 技能标签表（`SKILL_DB[].tags` 尚未写入时的兜底，字段合并优先级低于技能自带 tags） */
export const SKILL_TAGS = Object.freeze({
    skill_overload_chamber: ['ammo'],
    skill_res_volley: ['ammo', 'physical'],
    skill_res_pyro: ['pyro', 'aoe', 'detonate'],
    skill_res_cryo: ['cryo', 'freeze', 'defense'],
    skill_res_lightning: ['lightning', 'strike'],
    skill_res_echo: ['ammo', 'bounce'],
    skill_res_venom: ['venom', 'aoe', 'detonate'],
    skill_alchemy_aegis: ['defense', 'push'],
    skill_arcane_missiles: ['strike'],
    skill_kinetic_charge: ['ammo'],
    skill_frost_prison: ['cryo', 'freeze', 'defense'],
    skill_thunder_call: ['lightning', 'strike', 'aoe'],
    skill_kinetic_burst: ['ammo', 'bounce'],
    skill_meltdown_nova: ['pyro', 'aoe'],
    skill_blade_rain: ['summon', 'physical'],
    skill_prismatic_shot: ['ammo', 'prism'],
    skill_frost_nova_burst: ['cryo', 'aoe'],
    skill_irradiate_field: ['laser', 'aoe'],
    skill_flame_sword_dance: ['summon', 'pyro'],
    skill_static_field: ['lightning', 'defense'],
    skill_precision_volley: ['ammo', 'physical'],
    skill_chrono_freeze: ['freeze', 'defense'],
    skill_meteor_strike: ['pyro', 'aoe'],
    skill_prism_overload: ['ammo', 'prism'],
    skill_fortune_strike: ['aoe'],
    skill_gravity_well: ['defense', 'push'],
    skill_phoenix_blessing: ['defense', 'pyro'],
});

// ============================================================================
// 1. 基础工具
// ============================================================================

/**
 * 有限数值钳制：NaN / ±Infinity / 字符串 / 对象 / null 一律回退 `fallback`，再夹到 [min, max]。
 * @param {*} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
export function clampFinite(value, min, max, fallback = min) {
    const lo = Number.isFinite(min) ? min : 0;
    const hi = Number.isFinite(max) ? Math.max(lo, max) : lo;
    const fb = Number.isFinite(fallback) ? Math.min(hi, Math.max(lo, fallback)) : lo;
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return fb;
    return Math.min(hi, Math.max(lo, n));
}

function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function depthOf(game) {
    return Math.floor(clampFinite(game?.round ?? game?.depth, 1, 100, 1));
}

/**
 * 单调「回合序号」：用于所有「每回合一次」的幂等判定（大奖、银行兑换、爆发开窗、催化每回合上限）。
 * 首选 `skillTurnState.turnId`（`onSkillRoundStart` 每回合 +1，与 `round` 同步递增且不随深度回退），
 * 缺失时回落到 `round`。这样固定深度的稳态驱动与真实对局语义一致。
 */
function roundKeyOf(game) {
    const turnId = Number(game?.skillTurnState?.turnId);
    if (Number.isFinite(turnId) && turnId > 0) return Math.floor(clampFinite(turnId, 1, 1e6, 1));
    return depthOf(game);
}

function bossKillsOf(game) {
    const logged = Array.isArray(game?.bossDefeatedLog) ? game.bossDefeatedLog.length : 0;
    const direct = clampFinite(game?.bossKills, 0, 99, 0);
    return Math.max(logged, Math.floor(direct));
}

function maxSkillPointsOf(game) {
    const raw = game?.maxSkillPoints ?? CONFIG?.gameplay?.maxSkillPoints ?? 3;
    return Math.floor(clampFinite(raw, 0, 20, 3));
}

/** 槽 2 是否已解锁（新局 `slotCount = 2`；字段缺失时按已解锁处理，避免误判 T0） */
function slot2Unlocked(game) {
    const slotCount = Number(game?.slotCount);
    const unlocked = Array.isArray(game?.unlockedSlots) ? game.unlockedSlots.length : 0;
    const active = Array.isArray(game?.activeSkills) ? game.activeSkills.length : 0;
    if (Number.isFinite(slotCount)) return slotCount >= 2;
    if (unlocked || active) return unlocked >= 2 || active >= 2;
    return true;
}

let _cfgCache = null;
let _cfgSource = null;

/**
 * 解析并规范化 `CONFIG.skillSynergy`（缺失字段用 02 §11.1 兜底）。
 * 只做结构合并与数值安全检查，**不改写** SSOT 语义（例如 `damageBudgetMult` 原样透出）。
 * @param {{skillSynergy?: object}} [game]
 */
export function getSkillSynergyConfig(game) {
    const live = (game && game.skillSynergy) || CONFIG?.skillSynergy || null;
    if (_cfgCache && _cfgSource === live) return _cfgCache;
    const cfg = JSON.parse(JSON.stringify(DEFAULT_SKILL_SYNERGY));
    if (isPlainObject(live)) {
        for (const key of Object.keys(live)) {
            const value = live[key];
            if (isPlainObject(value) && isPlainObject(cfg[key])) Object.assign(cfg[key], value);
            else if (typeof value === 'boolean' || typeof value === 'string') cfg[key] = value;
        }
    }
    cfg.catalyst.damageBudgetMult = clampFinite(cfg.catalyst.damageBudgetMult, 0.1, 10, 2.5);
    cfg.burst.openReflects = Math.floor(clampFinite(cfg.burst.openReflects, 1, 9, 2));
    cfg.burst.shots = Math.floor(clampFinite(cfg.burst.shots, 1, 9, 2));
    cfg.crystal.reflectsPerTurnMax = Math.floor(clampFinite(cfg.crystal.reflectsPerTurnMax, 1, 9, 2));
    cfg.crystal.reflectResonanceRatio = clampFinite(cfg.crystal.reflectResonanceRatio, 0, 99, 3);
    cfg.crystal.parryTag = typeof cfg.crystal.parryTag === 'string' ? cfg.crystal.parryTag : 'defense';
    cfg.overclock.capByTier = normalizeTierArray(cfg.overclock.capByTier, [0, 1, 2, 3], 0, 9);
    cfg.catalyst.stackCapByTier = normalizeTierArray(cfg.catalyst.stackCapByTier, [0, 0, 5, 10], 0, 99);
    cfg.catalyst.uCapByTier = normalizeTierArray(cfg.catalyst.uCapByTier, [1, 1, 2.5, 4.0], 1, 8);
    cfg.burst.bonusByTier = normalizeTierArray(cfg.burst.bonusByTier, [0, 0, 0.5, 1.0], 0, 8);
    cfg.mutation.maxByTier = normalizeTierArray(cfg.mutation.maxByTier, [0, 1, 1, 2], 0, 9);
    _cfgCache = cfg;
    _cfgSource = live;
    return cfg;
}

function normalizeTierArray(raw, fallback, min, max) {
    const out = [];
    for (let i = 0; i < 4; i++) {
        const base = Array.isArray(fallback) ? fallback[i] : min;
        out.push(clampFinite(Array.isArray(raw) ? raw[i] : undefined, min, max, base));
    }
    return out;
}

/** 技能标签：技能自带 `tags` 优先，其次 02 §5.1 兜底表 */
export function getSkillTags(skill) {
    if (!skill) return [];
    if (Array.isArray(skill.tags) && skill.tags.length) {
        return skill.tags.filter(t => typeof t === 'string');
    }
    const mapped = SKILL_TAGS[skill.id || skill.methodId];
    return Array.isArray(mapped) ? mapped.slice() : [];
}

// ============================================================================
// 2. 状态容器（懒初始化 + 读档校验，见 05 §A.7）
// ============================================================================

export function ensureOverclock(game) {
    if (!isPlainObject(game.skillOverclock)) {
        game.skillOverclock = { charges: 0, gainedThisRound: 0, lastGainRound: 0, jackpotRound: 0 };
    }
    const oc = game.skillOverclock;
    oc.charges = Math.floor(clampFinite(oc.charges, 0, 99, 0));
    oc.gainedThisRound = Math.floor(clampFinite(oc.gainedThisRound, 0, 99, 0));
    oc.lastGainRound = Math.floor(clampFinite(oc.lastGainRound, 0, 1e6, 0));
    oc.jackpotRound = Math.floor(clampFinite(oc.jackpotRound, -1, 1e6, -1));
    return oc;
}

export function ensureTurnState(game) {
    if (!isPlainObject(game.skillTurnState)) {
        game.skillTurnState = { turnId: 0, overclockedCasts: 0, reflectsThisTurn: 0, burstOpened: false };
    }
    const st = game.skillTurnState;
    st.turnId = Math.floor(clampFinite(st.turnId, 0, 1e6, 0));
    st.overclockedCasts = Math.floor(clampFinite(st.overclockedCasts, 0, 99, 0));
    st.reflectsThisTurn = Math.floor(clampFinite(st.reflectsThisTurn, 0, 99, 0));
    st.burstOpened = st.burstOpened === true;
    return st;
}

export function ensureBurst(game) {
    if (!isPlainObject(game.resonanceBurst)) {
        game.resonanceBurst = { active: false, shotsLeft: 0, bonus: 0, openedTurn: -1 };
    }
    const burst = game.resonanceBurst;
    burst.active = burst.active === true;
    burst.shotsLeft = Math.floor(clampFinite(burst.shotsLeft, 0, 9, 0));
    burst.bonus = clampFinite(burst.bonus, 0, 8, 0);
    burst.openedTurn = Math.floor(clampFinite(burst.openedTurn, -1, 1e6, -1));
    return burst;
}

function ensureCatalystStacks(game) {
    game.catalystStacks = Math.floor(clampFinite(game.catalystStacks, 0, 99, 0));
    return game.catalystStacks;
}

// ============================================================================
// 3. 联动阶位（T0–T3，单调峰值不回退）
// ============================================================================

/**
 * `getSkillSynergyTier(game)` → 0..3（05 §A.4 / 02 §4.1）
 * T0 R1–5 硬地板；T1 槽2 且 R≥6；T2 R≥10 或首领 ≥1；T3 R≥20 或首领 ≥2。
 * 同时维护单调峰值 `game.skillSynergyTierPeak`（读档/回退不降阶）。
 */
export function getSkillSynergyTier(game) {
    const cfg = getSkillSynergyConfig(game);
    if (cfg.enabled === false) return 0;
    const round = depthOf(game);
    if (round <= 5) return 0;
    const bosses = bossKillsOf(game);
    let tier = 0;
    if (slot2Unlocked(game) && round >= cfg.tierRules.t1.minRound) tier = 1;
    if (round >= cfg.tierRules.t2.round || bosses >= cfg.tierRules.t2.bossKills) tier = Math.max(tier, 2);
    if (round >= cfg.tierRules.t3.round || bosses >= cfg.tierRules.t3.bossKills) tier = Math.max(tier, 3);
    const peak = Math.floor(clampFinite(game?.skillSynergyTierPeak, 0, 3, 0));
    const out = Math.max(tier, peak);
    if (isPlainObject(game) || (game && typeof game === 'object')) {
        try { game.skillSynergyTierPeak = out; } catch (_) { /* 只读对象容错 */ }
    }
    return out;
}

// ============================================================================
// 4. 超频（Overclock）经济 —— 05 §A.7 / 02 §4.2
// ============================================================================

/**
 * 加超频。所有来源都必须走这里（I5）。
 *  - tier 0：完全不发放（v13 SP 溢出行为保持，R1–R5 逐位一致）
 *  - 超过 `capByTier[tier]`：每个溢出 1 枚 → `+overflowCharge`(0.25) 技能充能
 *  - 每回合获取 ≤ `perRoundGainCap`(2)（溢出折算也占名额，防无限充能）
 * @param {object} game
 * @param {number} [n]
 * @param {string} [source] 'slot' | 'bank' | 'jackpot' | ...
 * @returns {{gained:number, overflowCharge:number, charges:number, reason?:string}}
 */
export function addOverclock(game, n = 1, source = 'unknown') {
    const cfg = getSkillSynergyConfig(game);
    const tier = getSkillSynergyTier(game);
    const oc = ensureOverclock(game);
    if (!game || cfg.enabled === false) return { gained: 0, overflowCharge: 0, charges: oc.charges, reason: 'disabled' };
    if (tier < 1) return { gained: 0, overflowCharge: 0, charges: oc.charges, reason: 'tier0' };

    const cap = cfg.overclock.capByTier[tier] || 0;
    const perRound = cfg.overclock.perRoundGainCap;
    const round = roundKeyOf(game);
    if (oc.lastGainRound !== round) {
        oc.lastGainRound = round;
        oc.gainedThisRound = 0;
    }
    const want = Math.floor(clampFinite(n, 0, 99, 0));
    let gained = 0;
    let overflowCharge = 0;
    for (let i = 0; i < want; i++) {
        if (oc.gainedThisRound >= perRound) break;
        oc.gainedThisRound += 1;
        if (oc.charges >= cap) {
            overflowCharge += cfg.overclock.overflowCharge;
        } else {
            oc.charges += 1;
            gained += 1;
        }
    }
    if (overflowCharge > 0) {
        const cur = clampFinite(game.skillChargeActualValue, 0, 1, 0);
        game.skillChargeActualValue = Math.min(1, cur + overflowCharge);
    }
    return { gained, overflowCharge, charges: oc.charges, source, tier, cap };
}

/**
 * 战斗回合开局：清 `gainedThisRound` / 回合态、把钉盘银行兑换成超频（每回合 ≤1 枚）。
 * 由 `combat_beginRound` 调用（05 §A.6 #16）。
 */
export function onSkillRoundStart(game) {
    const cfg = getSkillSynergyConfig(game);
    if (!game) return { overclockGained: 0, bank: 0 };
    const oc = ensureOverclock(game);
    const st = ensureTurnState(game);
    st.turnId += 1;
    oc.gainedThisRound = 0;
    oc.lastGainRound = st.turnId;
    st.overclockedCasts = 0;
    st.reflectsThisTurn = 0;
    st.burstOpened = false;
    const burst = ensureBurst(game);
    if (burst.openedTurn !== st.turnId) {
        burst.active = false;
        burst.shotsLeft = 0;
        burst.bonus = 0;
    }
    const exchanged = exchangeOverclockBank(game);
    // 出膛快照读的 `cat` 层上游值：回合开局刷新一次（层数已在敌方回合开始清零）
    game.skillCatalystMult = computeSkillCatalystMult(game);
    return { overclockGained: exchanged.gained, bank: clampFinite(game.pinboardSpChargeBank, 0, cfg.overclock.bankCap, 0) };
}

/**
 * 钉盘银行 → 超频：`bank ≥ 1.0` 每次扣 1.0 换 1 枚，每回合最多 `bankChargesPerRound` 次。
 * tier 0 只累积不兑换（B5.1）。
 */
export function exchangeOverclockBank(game) {
    const cfg = getSkillSynergyConfig(game);
    if (!game) return { gained: 0, spent: 0, bank: 0, reason: 'no_game' };
    const tier = getSkillSynergyTier(game);
    game.pinboardSpChargeBank = clampFinite(game.pinboardSpChargeBank, 0, cfg.overclock.bankCap, 0);
    if (tier < 1) return { gained: 0, spent: 0, bank: game.pinboardSpChargeBank, reason: 'tier0' };
    const perRound = Math.floor(clampFinite(cfg.overclock.bankChargesPerRound, 0, 9, 1));
    let spent = 0;
    let gained = 0;
    for (let i = 0; i < perRound; i++) {
        if (game.pinboardSpChargeBank < cfg.overclock.bankPerCharge) break;
        const res = addOverclock(game, 1, 'bank');
        if (!res.gained) break;
        game.pinboardSpChargeBank = clampFinite(game.pinboardSpChargeBank - cfg.overclock.bankPerCharge, 0, cfg.overclock.bankCap, 0);
        spent += cfg.overclock.bankPerCharge;
        gained += res.gained;
    }
    return { gained, spent, bank: game.pinboardSpChargeBank };
}

/** 钉盘账本提交：银行累加（01 侧 `pinboardSpChargeBank += min(ledger.spCharge, 1.2)`，封顶 2.0） */
export function addSpChargeBank(game, amount) {
    const cfg = getSkillSynergyConfig(game);
    const add = clampFinite(amount, 0, 10, 0);
    game.pinboardSpChargeBank = clampFinite(
        clampFinite(game.pinboardSpChargeBank, 0, cfg.overclock.bankCap, 0) + add,
        0,
        cfg.overclock.bankCap,
        0
    );
    return game.pinboardSpChargeBank;
}

/** 每回合首个 `pinboard:jackpot` → +1 超频（同回合第 2 个只记 spCharge） */
export function onJackpot(game, payload = {}) {
    const cfg = getSkillSynergyConfig(game);
    const oc = ensureOverclock(game);
    const round = roundKeyOf(game);
    if (cfg.overclock.jackpotFirstPerRound && oc.jackpotRound === round) {
        return { gained: 0, reason: 'already_this_round' };
    }
    oc.jackpotRound = round;
    const res = addOverclock(game, 1, 'jackpot');
    if (payload && Number.isFinite(payload.n)) oc.jackpotCount = payload.n;
    return res;
}

/**
 * `skill_point` 槽在 SP 已满时的分支（`entities.js` 调用）。
 * T0 → 保持 v13 原行为（什么也不给，I10）；T1+ → +1 超频。
 */
export function onSkillPointOverflow(game) {
    const tier = getSkillSynergyTier(game);
    if (tier < 1) return { gained: 0, reason: 'tier0' };
    return addOverclock(game, 1, 'slot');
}

/**
 * 技能充能发放（镜像 `combat_skillCharge_tryAward` 的 SP 段，并把 SP 已满的分支接到超频）。
 * 供 `combat_skillCharge_add` / 生产端测试驱动器使用；tier 0 行为与 v15.3 逐位一致。
 */
export function grantSkillCharge(game, amount) {
    if (!game) return { spGained: 0, ocGained: 0, charge: 0 };
    const gain = clampFinite(amount, 0, 100, 0);
    if (gain <= 0) return { spGained: 0, ocGained: 0, charge: clampFinite(game.skillChargeActualValue, 0, 1, 0) };
    const maxSP = maxSkillPointsOf(game);
    game.skillPoints = Math.floor(clampFinite(game.skillPoints, 0, maxSP, 0));
    if (game.skillPoints >= maxSP) {
        game.skillChargeActualValue = 1;
        const res = onSkillPointOverflow(game);
        return { spGained: 0, ocGained: res.gained || 0, charge: 1 };
    }
    let total = clampFinite(game.skillChargeActualValue, 0, 1, 0) + gain;
    let spGained = 0;
    while (total >= 1 && game.skillPoints < maxSP) {
        game.skillPoints += 1;
        spGained += 1;
        total -= 1;
    }
    game.skillChargeActualValue = Math.max(0, Math.min(1, total));
    return { spGained, ocGained: 0, charge: game.skillChargeActualValue };
}

// ============================================================================
// 5. 共鸣爆发（Resonance Burst）
// ============================================================================

/**
 * 开启共鸣爆发（T2+，每玩家回合最多 1 次，不叠加 —— I7）。
 * @param {object} game
 * @param {'catalyst'|'reflect'} trigger
 */
export function openResonanceBurst(game, trigger = 'catalyst') {
    const cfg = getSkillSynergyConfig(game);
    const tier = getSkillSynergyTier(game);
    if (tier < 2) return false;
    const st = ensureTurnState(game);
    if (st.burstOpened) return false;
    const burst = ensureBurst(game);
    const round = roundKeyOf(game);
    burst.active = true;
    burst.shotsLeft = cfg.burst.shots;
    burst.bonus = clampFinite(cfg.burst.bonusByTier[tier], 0, 8, 0);
    burst.openedTurn = round;
    burst.trigger = trigger;
    st.burstOpened = true;
    return true;
}

/** 出膛计数：一次出膛 = 一个 `shotId`（含连射/散射整组）。挂在 `combat_skillCharge_onShot` 同一时刻。
 *  窗口用尽后才把 `game.skillCatalystMult` 里的爆发加成摘掉（前 2 发都吃得到，第 3 发回落）。 */
export function consumeBurstOnMuzzle(game) {
    const burst = ensureBurst(game);
    if (!burst.active) return { active: false, shotsLeft: 0 };
    burst.shotsLeft = Math.max(0, burst.shotsLeft - 1);
    if (burst.shotsLeft <= 0) {
        burst.active = false;
        burst.bonus = 0;
        if (game) game.skillCatalystMult = computeSkillCatalystMult(game);
    }
    return { active: burst.active, shotsLeft: burst.shotsLeft, catalystMult: game?.skillCatalystMult };
}

/** 敌方回合开始：清催化层、关爆发（I6）；`parryWindow` 在敌方回合**结束**才失效。 */
export function onEnemyTurnStart(game) {
    if (!game) return { catalystStacks: 0, burstActive: false };
    game.catalystStacks = 0;
    const burst = ensureBurst(game);
    burst.active = false;
    burst.shotsLeft = 0;
    burst.bonus = 0;
    const st = ensureTurnState(game);
    st.overclockedCasts = 0;
    st.reflectsThisTurn = 0;
    st.burstOpened = false;
    game.skillCatalystMult = computeSkillCatalystMult(game);
    return { catalystStacks: 0, burstActive: false };
}

/** 敌方回合结束：反射窗失效（05 §A.7） */
export function onEnemyTurnEnd(game) {
    if (!game) return null;
    game.parryWindow = null;
    return null;
}

// ============================================================================
// 6. 技能催化乘区 `U_cat`（层键 'cat'）
// ============================================================================

/**
 * `computeSkillCatalystMult(game)` → 原始上游 `U_cat`（**已被生产方上限钳过**，05 §A.4 / 02 §4.4）
 * `U = 1 + 0.2·min(stacks, STACK_CAP[tier]) + (burst.active ? bonus : 0)`
 * 再夹到 `[1, min(uCapByTier[tier], Upc_cat(depth))]`；非有限回退 1。
 * 03 之后仍会执行 `min(max(1,U), cap_cat(d), Upc_cat(d))`，本函数不替代它。
 */
export function computeSkillCatalystMult(game, opts = {}) {
    const cfg = getSkillSynergyConfig(game);
    const tier = getSkillSynergyTier(game);
    if (!game || cfg.enabled === false || tier < 2) return 1;
    const stackCap = cfg.catalyst.stackCapByTier[tier] || 0;
    const stacks = Math.floor(clampFinite(game.catalystStacks, 0, stackCap, 0));
    const burst = ensureBurst(game);
    const burstBonus = burst.active ? clampFinite(burst.bonus, 0, 8, 0) : 0;
    const raw = 1 + cfg.catalyst.stackValue * stacks + burstBonus;
    const depthUpc = opts.upcCat != null ? clampFinite(opts.upcCat, 1, 8, getCatalystUpc(depthOf(game))) : getCatalystUpc(depthOf(game));
    const tierCap = clampFinite(cfg.catalyst.uCapByTier[tier], 1, 8, 1);
    const capped = Math.min(raw, tierCap, depthUpc);
    return clampFinite(capped, 1, 8, 1);
}

/** 调试/UI 用：返回 `{ raw, u, tier, stacks, stackCap, burstBonus, tierCap, depthUpc }` */
export function computeSkillCatalystBreakdown(game, opts = {}) {
    const cfg = getSkillSynergyConfig(game);
    const tier = getSkillSynergyTier(game);
    const stackCap = cfg.catalyst.stackCapByTier[tier] || 0;
    const stacks = Math.floor(clampFinite(game?.catalystStacks, 0, stackCap, 0));
    const burst = ensureBurst(game || {});
    const burstBonus = burst.active ? clampFinite(burst.bonus, 0, 8, 0) : 0;
    const raw = tier < 2 ? 1 : 1 + cfg.catalyst.stackValue * stacks + burstBonus;
    const depthUpc = opts.upcCat != null ? opts.upcCat : getCatalystUpc(depthOf(game));
    const tierCap = clampFinite(cfg.catalyst.uCapByTier[tier], 1, 8, 1);
    return {
        raw,
        u: computeSkillCatalystMult(game, opts),
        tier,
        stacks,
        stackCap,
        burstBonus,
        tierCap,
        depthUpc: clampFinite(depthUpc, 1, 8, 1),
    };
}

// ============================================================================
// 7. 词条变异（段②）—— 10 条 P0
// ============================================================================

/**
 * 钩子表：`RUNEWORD_SKILL_HOOKS[effectId] = { tier, match[], mutate(ctx, rwLv) }`
 * `effectId` 与 `RUNEWORD_DB` 的 id 去 `runeword_` 前缀后一致；P1 的 15 条不进本表。
 */
export const RUNEWORD_SKILL_HOOKS = Object.freeze({
    // 1) 熔毁：温度拉满系数 ×1.5，本次 solar 引爆系数 +0.2
    meltdown: {
        tier: 'P0',
        match: ['pyro'],
        mutate(ctx) {
            if (Number.isFinite(ctx.params.tempUp)) ctx.params.tempUp *= 1.5;
            else if (Number.isFinite(ctx.params.tempRatio)) ctx.params.tempRatio = Math.min(1, ctx.params.tempRatio * 1.5);
            ctx.catalystBias.solar = clampFinite(ctx.catalystBias.solar, -1, 2, 0) + 0.2;
            ctx.mutationLog.push({ effectId: 'meltdown', changes: ['tempUp×1.5', 'solarK+0.2'] });
        },
    },
    // 2) 绝对零度：冻结额外跳过 1 次行动压力；本回合易伤起始 5 层
    absolute_zero: {
        tier: 'P0',
        match: ['cryo', 'freeze'],
        mutate(ctx) {
            ctx.effects.freezeSkipActions = Math.floor(clampFinite(ctx.effects.freezeSkipActions, 0, 9, 0)) + 1;
            ctx.effects.fragileStartStacks = 5;
            ctx.mutationLog.push({ effectId: 'absolute_zero', changes: ['freezeSkipActions+1', 'fragileStartStacks=5'] });
        },
    },
    // 3) 冰霜新星：命中目标视为满足弹射条件，各放 1 次冰霜新星（≤6，计预算）
    frost_nova: {
        tier: 'P0',
        match: ['cryo', 'bounce'],
        mutate(ctx) {
            ctx.effects.forceFrostNovaOnHit = true;
            ctx.effects.frostNovaMaxTargets = 6;
            ctx.mutationLog.push({ effectId: 'frost_nova', changes: ['forceFrostNovaOnHit', 'frostNovaMaxTargets=6'] });
        },
    },
    // 4) 雷暴：链等级 +2，衰减按 decayBonus
    thunderstorm: {
        tier: 'P0',
        match: ['lightning'],
        mutate(ctx, rwLv) {
            const base = Number.isFinite(ctx.params.chainLevel) ? ctx.params.chainLevel : 10;
            ctx.params.chainLevel = base + 2;
            ctx.effects.chainDecayBonus = Math.max(0, Math.floor(clampFinite(rwLv, 1, 3, 1)) - 1) * 0.05;
            ctx.mutationLog.push({ effectId: 'thunderstorm', changes: ['chainLevel+2', 'chainDecayBonus'] });
        },
    },
    // 5) 雷散：每道落雷 +1 条额外链（≤extraChains；链为 compounded:true）
    thunder_scatter: {
        tier: 'P0',
        match: ['lightning', 'strike'],
        mutate(ctx) {
            const cap = 3;
            ctx.effects.extraChains = Math.min(cap, Math.floor(clampFinite(ctx.effects.extraChains, 0, cap, 0)) + 1);
            ctx.effects.extraChainsCompounded = true;
            ctx.mutationLog.push({ effectId: 'thunder_scatter', changes: ['extraChains+1'] });
        },
    },
    // 6) 动能激增：弹药型技能写入的下一发，每次弹射额外 +flatDamage×2
    kinetic_surge: {
        tier: 'P0',
        match: ['ammo', 'bounce'],
        mutate(ctx) {
            const flat = Number.isFinite(ctx.params.flatDamagePerBounce) ? ctx.params.flatDamagePerBounce : 1;
            ctx.ammoPatch._kineticSurgeFlat = (Number(ctx.ammoPatch._kineticSurgeFlat) || 0) + flat * 2;
            ctx.mutationLog.push({ effectId: 'kinetic_surge', changes: ['_kineticSurgeFlat+=flat×2'] });
        },
    },
    // 7) 剧毒绽放：plague 引爆前向半径内扩散 spreadStacks+1 层毒（扩散不计伤害）
    toxic_bloom: {
        tier: 'P0',
        match: ['venom'],
        mutate(ctx) {
            ctx.catalystBias.plagueSpread = Math.floor(clampFinite(ctx.params.spreadStacks, 0, 20, 1)) + 1;
            ctx.mutationLog.push({ effectId: 'toxic_bloom', changes: ['plagueSpread+1'] });
        },
    },
    // 8) 过载核心：本次引爆爆炸半径 +radiusBonus
    overload_core: {
        tier: 'P0',
        match: ['ammo', 'aoe', 'detonate'],
        mutate(ctx) {
            ctx.catalystBias.radiusBonus = clampFinite(ctx.catalystBias.radiusBonus, 0, 999, 0) + clampFinite(ctx.params.radiusBonus, 0, 999, 0);
            ctx.mutationLog.push({ effectId: 'overload_core', changes: ['radiusBonus+'] });
        },
    },
    // 9) 元素聚变：对每个技能命中目标强制执行 X 类聚变判定（不乘 CBL）
    elemental_fusion: {
        tier: 'P0',
        match: ['prism'],
        mutate(ctx) {
            ctx.effects.forceFusion = true;
            ctx.mutationLog.push({ effectId: 'elemental_fusion', changes: ['forceFusion'] });
        },
    },
    // 10) 集火：弹药型技能写入的下一发 critChance +0.2
    focused_fire: {
        tier: 'P0',
        match: ['ammo', 'physical'],
        mutate(ctx) {
            ctx.ammoPatch.critChance = clampFinite(ctx.ammoPatch.critChance, 0, 1, 0) + 0.2;
            ctx.mutationLog.push({ effectId: 'focused_fire', changes: ['critChance+0.2'] });
        },
    },
});

/** 把 `_activeRunewordIds` / `_activeRunewordLevels` / `runewordLevels` 归一成 `Map<id, level>` */
export function getActiveRunewordLevels(game) {
    const out = new Map();
    const direct = game?._activeRunewordLevels || game?.runewordLevels;
    if (direct instanceof Map) {
        direct.forEach((lv, id) => out.set(String(id), Math.floor(clampFinite(lv, 1, 3, 1))));
        return out;
    }
    if (isPlainObject(direct)) {
        for (const [id, lv] of Object.entries(direct)) out.set(String(id), Math.floor(clampFinite(lv, 1, 3, 1)));
        return out;
    }
    const ids = game?._activeRunewordIds;
    if (ids instanceof Set) {
        ids.forEach(id => out.set(String(id), 1));
        return out;
    }
    if (Array.isArray(ids)) {
        ids.forEach(id => out.set(String(id), 1));
    }
    return out;
}

/** `runeword_meltdown` → `meltdown`；也接受 `{ id, effectId }` 对象 */
export function normalizeRunewordEffectId(idOrObj) {
    if (idOrObj && typeof idOrObj === 'object') {
        if (typeof idOrObj.effectId === 'string') return idOrObj.effectId;
        return normalizeRunewordEffectId(idOrObj.id);
    }
    const raw = String(idOrObj || '');
    return raw.startsWith('runeword_') ? raw.slice('runeword_'.length) : raw;
}

/**
 * 变异选择（段②）：候选 = 已激活且 `match ∩ tags ≠ ∅` 的 P0 词条；
 * 按 `rwLv` 降序、effectId 字典序稳定排序，取前 `limit`（T1–T2 1 条 / T3 2 条）。
 */
export function selectRunewordMutations(game, tags, limit) {
    const cfg = getSkillSynergyConfig(game);
    const tagList = Array.isArray(tags) ? tags : [];
    const enforced = cfg.mutation?.enabledHooks || 'P0';
    const levels = getActiveRunewordLevels(game);
    const candidates = [];
    levels.forEach((rwLv, id) => {
        const effectId = normalizeRunewordEffectId(id);
        const hook = RUNEWORD_SKILL_HOOKS[effectId];
        if (!hook) return;
        if (enforced === 'P0' && hook.tier !== 'P0') return;
        const match = Array.isArray(hook.match) ? hook.match : [];
        if (!match.some(t => tagList.includes(t))) return;
        candidates.push({ effectId, rwLv, hook });
    });
    candidates.sort((a, b) => (b.rwLv - a.rwLv) || a.effectId.localeCompare(b.effectId));
    const take = Math.max(0, Math.floor(clampFinite(limit, 0, 9, 0)));
    return candidates.slice(0, take);
}

// ============================================================================
// 8. 引爆催化（段④）—— 5 个 P0 形态
// ============================================================================

function aliveEnemies(game) {
    const list = Array.isArray(game?.enemies) ? game.enemies : [];
    return list.filter(e => e && e.active !== false && (!Number.isFinite(e.hp) || e.hp > 0));
}

function venomOf(enemy) {
    return Math.max(0, Math.floor(clampFinite(enemy?.venomStacks ?? enemy?.poison, 0, 999, 0)));
}

function isFrozen(enemy) {
    if (!enemy) return false;
    const temp = Number(enemy.temp) || 0;
    return (Number(enemy.frozenTurns) || 0) > 0 || temp <= FREEZE_THRESHOLD || enemy.isFrozenCurrentTurn === true;
}

function isElectrified(enemy) {
    if (!enemy) return false;
    return (Number(enemy._teslaShockTimer) || 0) > 0 || !!enemy.electrified || !!enemy._electrocuteEffect;
}

function elementStatusCount(enemy) {
    if (!enemy) return 0;
    let n = 0;
    const temp = Number(enemy.temp) || 0;
    if (temp > 0) n += 1;          // pyro
    if (temp < 0) n += 1;          // cryo
    if (isElectrified(enemy)) n += 1;
    if (venomOf(enemy) > 0) n += 1;
    return n;
}

/** 形态在场判定（02 §6.1）：精炼 rank ≥1 **或** 炮膛弹元素层数 ≥1（`rank = min(3, 层数)`）。 */
export function getFormRank(game, form) {
    if (!form) return 0;
    const recipe = game?.ammoQueue?.[0];
    let rank = 0;
    if (recipe && typeof game?.getRefineRank === 'function') {
        const refined = Number(game.getRefineRank(recipe, form.id));
        if (Number.isFinite(refined)) rank = Math.max(rank, refined);
    }
    if (recipe && form.refinementRank && Number.isFinite(Number(recipe.refinementRank?.[form.id]))) {
        rank = Math.max(rank, Number(recipe.refinementRank[form.id]));
    }
    for (const key of form.recipeKeys || []) {
        const stacks = Number(recipe?.[key]);
        if (Number.isFinite(stacks) && stacks >= 1) rank = Math.max(rank, Math.min(3, stacks));
    }
    if (form.id === 'prism' && recipe && recipe._forceFusion === true) rank = Math.max(rank, 1);
    return clampFinite(rank, 0, 3, 0);
}

/**
 * `FORM_CATALYSTS` —— 5 个 P0 引爆（solar / permafrost / plague / prism / cluster）。
 * 每个形态导出一个 `plan(game, ctx, rank)`：返回 `{ hits, entries, xClass, consume }`。
 *  - `entries` = 计入 `catalystBudget` 的伤害（CBL 前）
 *  - `xClass`  = 按 maxHp 百分比/X 类计伤（豁免预算与 CBL，如 prism 聚变）
 *  - `consume()` = 引爆代价（I4：温度归零 / 毒层减半 / 解冻）
 */
export const FORM_CATALYSTS = Object.freeze([
    {
        id: 'solar',
        tier: 'P0',
        match: ['pyro'],
        recipeKeys: ['pyro'],
        element: 'pyro',
        targetCap: 8,
        plan(game, ctx, rank) {
            const K = 0.6 + 0.2 * rank + clampFinite(ctx.catalystBias.solar, -1, 2, 0);
            const targets = aliveEnemies(game)
                .filter(e => (Number(e.temp) || 0) >= OVERHEAT_THRESHOLD * 0.6)
                .slice(0, this.targetCap);
            const entries = targets.map(enemy => ({
                enemy,
                amount: ctx.chamberDamage * ctx.ocMult * K,
                element: 'pyro',
                reason: 'solar',
            }));
            return {
                hits: targets.length > 0 ? 1 : 0,
                entries,
                consume: () => targets.forEach(e => { e.temp = 0; }),   // 温度归零
            };
        },
    },
    {
        id: 'permafrost',
        tier: 'P0',
        match: ['cryo', 'freeze'],
        recipeKeys: ['cryo', 'freeze'],
        element: 'cryo',
        targetCap: 8,
        plan(game, ctx, rank) {
            const K = 1.0 + 0.25 * rank;
            const targets = aliveEnemies(game).filter(isFrozen).slice(0, this.targetCap);
            const entries = targets.map(enemy => ({
                enemy,
                amount: ctx.chamberDamage * ctx.ocMult * K,
                element: 'cryo',
                reason: 'permafrost',
            }));
            return {
                hits: targets.length > 0 ? 1 : 0,
                entries,
                consume: () => targets.forEach(e => {                                 // 解冻（以控制换伤害）
                    e.temp = 0;
                    e.frozenTurns = 0;
                    e.isFrozenCurrentTurn = false;
                }),
            };
        },
    },
    {
        id: 'plague',
        tier: 'P0',
        match: ['venom', 'detonate'],
        recipeKeys: ['venom'],
        element: 'venom',
        targetCap: 10,
        plan(game, ctx, rank) {
            const targets = aliveEnemies(game).filter(e => venomOf(e) > 0).slice(0, this.targetCap);
            const entries = targets.map(enemy => ({
                enemy,
                amount: ctx.chamberDamage * ctx.ocMult * 0.05 * Math.min(venomOf(enemy), 20) * (1 + 0.25 * rank),
                element: 'venom',
                reason: 'plague',
            }));
            return {
                hits: targets.length > 0 ? 1 : 0,
                entries,
                consume: () => targets.forEach(e => {                                 // 毒层 ×0.5（向下取整）
                    if (Number.isFinite(e.venomStacks)) e.venomStacks = Math.floor(venomOf(e) / 2);
                    else if (Number.isFinite(e.poison)) e.poison = Math.floor(venomOf(e) / 2);
                }),
            };
        },
    },
    {
        id: 'prism',
        tier: 'P0',
        match: ['prism'],
        recipeKeys: ['prism', 'laser'],
        element: 'prism',
        targetCap: 12,
        plan(game, ctx, rank) {
            const round = roundKeyOf(game);
            const targets = aliveEnemies(game)
                .filter(e => elementStatusCount(e) >= 2 && e._prismCatalystTurn !== round)
                .slice(0, this.targetCap);
            return {
                hits: targets.length > 0 ? 1 : 0,
                entries: [],
                // X 类：不乘 CBL、不占预算（05 §A.5 / 02 §6.2）
                xClass: targets.map(enemy => ({ enemy, damage: ctx.chamberDamage * ctx.ocMult, reason: 'prism' })),
                consume: () => targets.forEach(e => { e._prismCatalystTurn = round; }),
            };
        },
    },
    {
        id: 'cluster',
        tier: 'P0',
        match: ['ammo', 'aoe'],
        recipeKeys: ['cluster'],
        element: 'ammo',
        targetCap: 1,
        plan(game, ctx, rank) {
            const next = game?.ammoQueue?.[0];
            const roundKey = roundKeyOf(game);
            const already = !!(next && next._catalystClusterConsumedTurn === roundKey);
            return {
                hits: next && !already ? 1 : 0,
                entries: [],
                consume: () => {
                    if (!next || already) return;
                    next._catalystClusterBonus = Math.max(0, Math.floor(clampFinite(next._catalystClusterBonus, 0, 99, 0))) + rank;
                    next._catalystClusterConsumedTurn = roundKey;   // 每发只吃 1 次（每回合重置）
                },
            };
        },
    },
    // P1（本版不启用，字段先留）
    {
        id: 'tesla',
        tier: 'P1',
        match: ['lightning'],
        recipeKeys: ['lightning'],
        element: 'lightning',
        targetCap: 6,
        plan(game, ctx, rank) {
            const targets = aliveEnemies(game).filter(isElectrified).slice(0, this.targetCap);
            return {
                hits: targets.length > 0 ? 1 : 0,
                entries: targets.map(enemy => ({
                    enemy,
                    amount: ctx.chamberDamage * ctx.ocMult * 0.5 * (1 + 0.25 * rank),
                    element: 'lightning',
                    reason: 'tesla',
                })),
                consume: () => targets.forEach(e => { e._teslaShockTimer = 0; }),
            };
        },
    },
]);

/** 技能侧伤害入口：统一打 `damageMeta.origin='skill'`，且**绝不**发放充能/SP/超频（I1）。 */
export function applySkillDamage(game, enemy, amount, meta = {}) {
    const dmg = clampFinite(amount, 0, 1e12, 0);
    if (!enemy || dmg <= 0) return { hpDamage: 0, killed: false };
    const damageMeta = {
        origin: 'skill',
        compounded: meta.compounded === true,
        exemptX: meta.exemptX === true,
        shotId: meta.castSeq != null ? meta.castSeq : null,
        sourceId: meta.sourceId || 'skill:unknown',
        cbl: meta.cbl || null,
    };
    let res = null;
    if (typeof game?.applyCompoundDamage === 'function') {
        res = game.applyCompoundDamage(enemy, dmg, damageMeta);
    } else if (typeof enemy.takeDamage === 'function') {
        res = enemy.takeDamage(dmg, null, false, { damageMeta, origin: 'skill' });
    } else if (Number.isFinite(enemy.hp)) {
        const before = enemy.hp;
        enemy.hp = Math.max(0, before - dmg);
        res = { hpDamage: before - enemy.hp, killed: enemy.hp <= 0 };
    }
    const hpDamage = clampFinite(res?.hpDamage ?? res?.actualDamage ?? 0, 0, 1e12, 0);
    if (typeof game?.combat_recordDamage === 'function' && hpDamage > 0) {
        try { game.combat_recordDamage(hpDamage, meta.element || 'skill', 'skill', meta.castSeq ?? null); } catch (_) { /* 记录失败不影响结算 */ }
    }
    return { hpDamage, killed: !!res?.killed, raw: res, damageMeta };
}

/** I1：技能来源伤害不得产生充能/SP/超频（`combat_skillCharge_onHit/onBreak` 入口早退） */
export function isSkillOriginDamage(damageMetaOrSource) {
    if (!damageMetaOrSource) return false;
    if (typeof damageMetaOrSource === 'string') return damageMetaOrSource.startsWith('skill:');
    const meta = damageMetaOrSource;
    return meta.origin === 'skill' || (typeof meta.sourceId === 'string' && meta.sourceId.startsWith('skill:'));
}

/** 段④ 催化执行：统一收集 → 预算等比缩放 → 施加 → 消耗（I4/I8） */
export function applyFormCatalysts(game, ctx) {
    const cfg = getSkillSynergyConfig(game);
    const plans = [];
    for (const form of FORM_CATALYSTS) {
        if (form.tier !== 'P0') continue;                       // P0 只跑 5 个
        const rank = getFormRank(game, form);
        if (rank < 1) continue;
        const matched = form.match.some(t => ctx.tags.includes(t));
        if (!matched && !ctx.overclocked) continue;             // 普通释放只吃匹配形态；超频吃全部在场形态
        let plan = null;
        try { plan = form.plan(game, ctx, rank); } catch (_) { plan = null; }
        if (!plan) continue;
        plans.push({ form, rank, plan });
        ctx.catalysts.push({ id: form.id, rank, hits: plan.hits, targets: (plan.entries || []).length });
        ctx.catalystHits += Math.max(0, Math.floor(clampFinite(plan.hits, 0, 1, 0)));
    }

    const allEntries = plans.flatMap(p => p.plan.entries || []);
    const total = allEntries.reduce((sum, e) => sum + Math.max(0, Number(e.amount) || 0), 0);
    const budget = ctx.catalystBudget;
    const scale = total > budget && total > 0 ? budget / total : 1;

    for (const entry of allEntries) {
        applySkillDamage(game, entry.enemy, entry.amount * scale, {
            sourceId: `skill:${ctx.skillId}`,
            castSeq: ctx.castSeq,
            element: entry.element,
        });
    }
    for (const entry of plans.flatMap(p => p.plan.xClass || [])) {
        // X 类：本文件**不**直接造成伤害（聚变伤害由 03 的 elementalFusion 结算），只触发判定
        if (typeof game?.combat_runeword_elementalFusion_check === 'function') {
            try { game.combat_runeword_elementalFusion_check(entry.enemy, entry.damage, ctx.castSeq); } catch (_) { /* noop */ }
        }
    }
    for (const p of plans) {
        try { p.plan.consume?.(); } catch (_) { /* noop */ }
    }

    ctx.catalystSpent = Math.min(total, budget);
    ctx.catalystBudgetScale = scale;

    // 催化层：每个成功形态 +1；超频释放额外 +1（T2+）
    if (ctx.tier >= 2 && ctx.catalystHits > 0) {
        const stackCap = cfg.catalyst.stackCapByTier[ctx.tier] || 0;
        const extra = ctx.overclocked ? (cfg.catalyst.overclockExtraStack || 0) : 0;
        const gained = ctx.catalystHits + extra;
        ensureCatalystStacks(game);
        game.catalystStacks = Math.min(stackCap, game.catalystStacks + gained);
        ctx.stacksGained = Math.min(gained, stackCap);
    }
    return { hits: ctx.catalystHits, spent: ctx.catalystSpent, scale };
}

// ============================================================================
// 9. 晶石敌弹：通用拦截 + 反射窗（DECISION-2 泛化）
// ============================================================================

function liveCrystalShots(game) {
    const list = Array.isArray(game?.enemyProjectiles) ? game.enemyProjectiles : [];
    return list.filter(p => p && p._skillHandled !== true && (p.state === 'telegraph' || p.state === 'flight'));
}

/** 通用拦截：任何技能释放时击碎距防线最近的 `skill.cost` 发晶石弹（不产生任何资源） */
export function interceptCrystalShots(game, skill, ctx) {
    const cfg = getSkillSynergyConfig(game);
    const shots = liveCrystalShots(game);
    if (!shots.length) return { intercepted: 0 };
    const cost = Math.max(1, Math.floor(clampFinite(skill?.cost, 1, 9, 1)));
    const want = Math.floor(clampFinite(cfg.crystal.interceptPerCost, 0, 9, 1) * cost);
    const sorted = shots.slice().sort((a, b) => (Number(b?.pos?.y) || 0) - (Number(a?.pos?.y) || 0));
    let intercepted = 0;
    for (const shot of sorted) {
        if (intercepted >= want) break;
        shot.state = 'dead';
        shot._skillHandled = true;
        intercepted += 1;
    }
    if (ctx) ctx.intercepted = intercepted;
    return { intercepted };
}

/**
 * 防御技释放后开反射窗（05 §A.4：**任意** `defense` tag 技能，T2+）。
 * `parryWindow = { remaining: 2 + skillLevel, expiresAtEnemyTurnEnd: true }`
 */
export function armParryWindow(game, skill, opts = {}) {
    const cfg = getSkillSynergyConfig(game);
    const tier = getSkillSynergyTier(game);
    if (!game || tier < 2) return null;
    const tags = getSkillTags(skill);
    if (!tags.includes(cfg.crystal.parryTag)) return null;
    const lv = Math.floor(clampFinite(
        opts.skillLevel ?? game?.skillLevels?.[skill?.id] ?? (typeof game?.combat_getSkillLevel === 'function' ? game.combat_getSkillLevel(skill?.id) : 1),
        1,
        3,
        1
    ));
    const remaining = Math.floor(clampFinite(cfg.crystal.aegisParryBase, 0, 9, 2)) + lv;
    game.parryWindow = { remaining, expiresAtEnemyTurnEnd: true };
    return game.parryWindow;
}

/**
 * 一次格挡：消耗 1 点窗口、`reflectsThisTurn++`、调用 03 的唯一反射入口
 * `combat_crystalShot_reflect(shot, {source:'skill', ratio:3})`（ratio 只记账、不放大晶片伤害）。
 * 每枚晶石弹只能被处理 1 次（I9）；每回合 ≤ `reflectsPerTurnMax` 次；反射满 `openReflects` 开爆发。
 */
export function handleCrystalParry(game, shot) {
    const cfg = getSkillSynergyConfig(game);
    if (!game) return { reflected: false, reason: 'no_game' };
    const window = game.parryWindow;
    if (!window || !(Number(window.remaining) > 0)) return { reflected: false, reason: 'no_window' };
    if (!shot || shot._skillHandled === true || (shot.state !== 'telegraph' && shot.state !== 'flight')) {
        return { reflected: false, reason: 'already_handled' };
    }
    const st = ensureTurnState(game);
    if (st.reflectsThisTurn >= cfg.crystal.reflectsPerTurnMax) return { reflected: false, reason: 'turn_cap' };

    shot._skillHandled = true;
    shot.state = 'reflected';
    let reflectedPayload = null;
    if (typeof game.combat_crystalShot_reflect === 'function') {
        reflectedPayload = game.combat_crystalShot_reflect(shot, {
            source: 'skill',
            ratio: cfg.crystal.reflectResonanceRatio,
            ammoCost: cfg.crystal.reflectAmmoCost,
        });
    }
    window.remaining = Math.max(0, Number(window.remaining) - 1);
    st.reflectsThisTurn += 1;

    let burstOpened = false;
    if (st.reflectsThisTurn >= cfg.burst.openReflects) burstOpened = openResonanceBurst(game, 'reflect');
    return {
        reflected: true,
        resonanceGain: cfg.crystal.reflectResonanceRatio,
        ammoCost: cfg.crystal.reflectAmmoCost,
        burstOpened,
        payload: reflectedPayload,
    };
}

// ============================================================================
// 10. 4 段管线
// ============================================================================

function cloneParams(params) {
    if (!isPlainObject(params)) return {};
    const out = {};
    for (const [k, v] of Object.entries(params)) {
        out[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    }
    return out;
}

function nextCastSeq(game) {
    game._skillCastSeq = Math.floor(clampFinite(game._skillCastSeq, 0, 1e9, 0)) + 1;
    return game._skillCastSeq;
}

/**
 * `runSkillPipeline(game, skill, opts)` —— 技能释放的唯一入口（段①→④）。
 *
 * opts:
 *  - `dispatch(ctx, skill)`  段③：宿主执行原 `methodId` 逻辑（读 `ctx.params` / `ctx.ocMult`）
 *  - `chamberDamage`         覆盖 `estimateRecipeExpectedShotDamage(ammoQueue[0])`
 *  - `depth`                 P0 恒 0；>1 直接拒绝（I2）
 *  - `skillLevel`            反射窗 `remaining = 2 + skillLevel`
 *  - `skipEcho`              只跑 ①②③（测试/降级用）
 *
 * @returns {object} ctx 摘要（ok / tier / params / mutations / catalystHits / catalystSpent / …）
 */
export function runSkillPipeline(game, skill, opts = {}) {
    const cfg = getSkillSynergyConfig(game);
    const base = {
        ok: false,
        inert: false,
        skillId: skill?.id || null,
        tier: 0,
        depth: 0,
        tags: getSkillTags(skill),
        params: {},
        mutations: [],
        mutationLog: [],
        catalysts: [],
        catalystHits: 0,
        catalystSpent: 0,
        catalystBudget: 0,
        catalystMult: 1,
        overclocked: false,
        ocMult: 1,
        chamberDamage: 0,
        intercepted: 0,
        burstOpened: false,
        parryWindow: null,
    };

    if (!game || !skill) return { ...base, reason: 'bad_args' };

    if (cfg.enabled === false) {
        game.skillCatalystMult = 1;   // 出膛快照读到的 cat 层上游值必须回到 1（回滚开关，I10）
        return {
            ...base,
            ok: true,
            inert: true,
            params: cloneParams(skill.params),
            catalystMult: 1,
            reason: 'disabled',
        };
    }

    if (game._skillSynergyLock === true) return { ...base, reason: 'locked', depth: 1 };

    const requestedDepth = Math.floor(clampFinite(opts.depth, 0, 9, 0));
    if (requestedDepth > 1) return { ...base, reason: 'depth_exceeded', depth: requestedDepth };

    game._skillSynergyLock = true;
    try {
        const tier = getSkillSynergyTier(game);
        const tags = getSkillTags(skill);
        const castSeq = nextCastSeq(game);
        const chamberDamage = clampFinite(
            opts.chamberDamage != null ? opts.chamberDamage : estimateChamberDamage(game),
            1,
            1e7,
            1
        );

        const ctx = {
            ...base,
            ok: true,
            game,
            skill,
            skillId: skill.id || null,
            castSeq,
            sourceId: `skill:${skill.id || 'unknown'}`,
            tier,
            depth: requestedDepth,
            tags,
            params: cloneParams(skill.params),
            effects: {},
            catalystBias: { solar: 0, plagueSpread: 0, radiusBonus: 0 },
            ammoPatch: {},
            chamberDamage,
            catalystBudget: 0,
            catalystSpent: 0,
            catalystHits: 0,
            catalysts: [],
            mutations: [],
            mutationLog: [],
            overclocked: false,
            ocMult: 1,
        };

        // ① Context —— 消耗 1 枚超频（T1+，自动）
        if (tier >= 1 && opts.noOverclock !== true) {
            const oc = ensureOverclock(game);
            if (oc.charges > 0) {
                oc.charges -= 1;
                ctx.overclocked = true;
                ctx.ocMult = clampFinite(cfg.overclock.outputMult, 1, 4, 1.5);
                ensureTurnState(game).overclockedCasts += 1;
            }
        }
        ctx.catalystBudget = cfg.catalyst.damageBudgetMult * chamberDamage * ctx.ocMult;

        // ② Mutation —— 词条改写本次 params（≤1 / T3 ≤2）
        if (tier >= 1) {
            const limit = cfg.mutation.maxByTier[tier] || 0;
            const picked = selectRunewordMutations(game, tags, limit);
            for (const cand of picked) {
                try {
                    cand.hook.mutate(ctx, cand.rwLv);
                    ctx.mutations.push(cand.effectId);
                } catch (_) { /* 单条钩子失败不影响整条管线 */ }
            }
        }

        // ③ Dispatch —— 宿主原效果（伤害补乘 ocMult；所有伤害 origin:'skill'）
        if (typeof opts.dispatch === 'function') {
            opts.dispatch(ctx, skill);
        }

        // ④ Echo —— 催化 → 晶石 → 爆发判定
        if (tier >= 1 && opts.skipEcho !== true) {
            applyFormCatalysts(game, ctx);
            const burstByCatalyst = ctx.catalystHits >= cfg.burst.openCatalystHits;
            if (burstByCatalyst && tier >= 2) ctx.burstOpened = openResonanceBurst(game, 'catalyst');
        }
        interceptCrystalShots(game, skill, ctx);
        if (tier >= 2) {
            const window = armParryWindow(game, skill, { skillLevel: opts.skillLevel });
            if (window) ctx.parryWindow = { ...window };
        }

        // 出膛快照读取的 `cat` 层上游值：本次释放结束后刷新一次
        game.skillCatalystMult = computeSkillCatalystMult(game);
        ctx.catalystMult = game.skillCatalystMult;
        game.skillSynergyLastCast = {
            skillId: ctx.skillId,
            castSeq,
            tier,
            overclocked: ctx.overclocked,
            mutations: ctx.mutations.slice(),
            catalystHits: ctx.catalystHits,
            spent: ctx.catalystSpent,
        };
        return ctx;
    } finally {
        game._skillSynergyLock = false;
    }
}

/** 段③ 口径：`chamberDamage = estimateRecipeExpectedShotDamage(ammoQueue[0])`（CBL 之前） */
export function estimateChamberDamage(game) {
    const recipe = game?.ammoQueue?.[0];
    if (!recipe) return 1;
    try {
        return clampFinite(estimateRecipeExpectedShotDamage(recipe), 1, 1e7, 1);
    } catch (_) {
        return 1;
    }
}

// ============================================================================
// 11. 不变量 I1–I11（文档化 + 入口守卫）
// ============================================================================

/**
 * 05 C.3 / 02 §9：本文件负责执行的 11 条不变量。
 * `enforcedBy` 必须指向真实代码位置，验收测试逐条覆盖。
 */
export const INVARIANTS = Object.freeze([
    { id: 'I1', statement: "origin:'skill' / sourceId 'skill:*' 伤害零充能、零 SP、零超频", enforcedBy: 'applySkillDamage + isSkillOriginDamage（宿主 onHit/onBreak 早退）' },
    { id: 'I2', statement: '管线不可重入，depth ≤ 1（P0 恒 0）', enforcedBy: 'runSkillPipeline `_skillSynergyLock` + opts.depth > 1 拒绝' },
    { id: 'I3', statement: '复制上限（P1）：剑 ≤12/次、风锚 ≤2/次、风暴核 ≤4 次', enforcedBy: 'P1 钩子表（本版不启用）' },
    { id: 'I4', statement: '引爆必有消耗：温度归零 / 毒层 ×0.5 / 解冻 / 移除感电', enforcedBy: 'FORM_CATALYSTS[].plan().consume' },
    { id: 'I5', statement: '超频 ≤ capByTier；每回合获取 ≤2；银行 ≤2.0', enforcedBy: 'addOverclock + addSpChargeBank' },
    { id: 'I6', statement: 'U_cat ∈ [1, min(uCapByTier, Upc_cat(d))] 且有限；敌方回合开始清零', enforcedBy: 'computeSkillCatalystMult + onEnemyTurnStart' },
    { id: 'I7', statement: '共鸣爆发每玩家回合最多开启 1 次，不叠加', enforcedBy: 'openResonanceBurst (skillTurnState.burstOpened)' },
    { id: 'I8', statement: '每次释放催化伤害（CBL 前）≤ 2.5 × chamberDamage × ocMult', enforcedBy: 'applyFormCatalysts 等比缩放' },
    { id: 'I9', statement: '每枚晶石弹只处理 1 次；本文件不直接写 crystalResonance', enforcedBy: 'handleCrystalParry `_skillHandled` + 只调 combat_crystalShot_reflect' },
    { id: 'I10', statement: 'T0（R1–R5）：②④ 早退、ocMult ≡ 1、银行不兑换、SP 溢出维持 v13', enforcedBy: 'getSkillSynergyTier tier<=5 → 0' },
    { id: 'I11', statement: '仅 defense tag 技能开反射窗：≤2 次/回合、每次 ratio:3、0 弹药、ratio 不影响晶片伤害', enforcedBy: 'armParryWindow + handleCrystalParry' },
]);

export const SkillSynergy = Object.freeze({
    runSkillPipeline,
    getSkillSynergyTier,
    computeSkillCatalystMult,
    computeSkillCatalystBreakdown,
    getSkillSynergyConfig,
    getSkillTags,
    getCatalystUpc,
    clampFinite,
    addOverclock,
    exchangeOverclockBank,
    addSpChargeBank,
    onJackpot,
    onSkillPointOverflow,
    onSkillRoundStart,
    onEnemyTurnStart,
    onEnemyTurnEnd,
    grantSkillCharge,
    openResonanceBurst,
    consumeBurstOnMuzzle,
    armParryWindow,
    handleCrystalParry,
    interceptCrystalShots,
    applySkillDamage,
    applyFormCatalysts,
    isSkillOriginDamage,
    selectRunewordMutations,
    getActiveRunewordLevels,
    getFormRank,
    estimateChamberDamage,
    RUNEWORD_SKILL_HOOKS,
    FORM_CATALYSTS,
    SKILL_TAGS,
    INVARIANTS,
    CATALYST_UPC_BY_DEPTH,
});
