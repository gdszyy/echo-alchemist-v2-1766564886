/**
 * src/combat/rune_forging.js — [Ver 14.0] 暗黑炼金「锻铁精准锤击」符文打造纯逻辑状态机与概率数学引擎
 *
 * 严格遵循 docs/ui_architecture/04_rune_forging_anvil_spec.md：
 *  1. 100% 脱离 DOM / Canvas / Audio，支持无头单测与蒙特卡洛验算；
 *  2. 本轮每次起炉或付费重掷翻倍，最高 160 碎片；
 *  3. 元素定向偏置超线性公式：W(e) = 1.0 + 12.0 * Math.pow(count, 1.25)，覆盖全部 19 种弹珠属性映射；
 *  4. 精准锤击堆箱子收缩曲线：
 *     - 阶段一（合格线 Q >= 100）：48% → 38% → 30%（极淬 +50 / 精准 +36，2 格炉温容错）→ 成型 T0 Lv.1 符文并解锁「收锤落袋」；
 *     - 阶段二（超锻赌阶跃 T1→T4，零容错失手全毁归零）：22% (1.05×) → 15% (1.18×) → 10% (1.32×) → 6.5% (1.48×)；
 *  5. 「稀有度 × 等级」双重池跃迁矩阵 + 严格单调不降级截断 + RUNEWORD_DB 共现邻域有机小偏移 + 17 符文稀疏矩阵代偿解析（0 空池）。
 */

import { RUNE_DB, RUNEWORD_DB, STAT_DISPLAY, RARITY_DISPLAY } from '../rune_config.js';
import { getUnifiedPoolOdds, rollUnifiedAttrAndRarity } from '../data/unified_loot_pool.js';
import { commitFragmentSpend } from '../data/run_economy_config.js';
import { ONBOARDING_GIFT_RUNES_BY_STARTER } from '../data/progression_manifest.js';

export const RUNE_FORGE_UPGRADE_CONFIG = Object.freeze({
    tierBaseChance: Object.freeze([0.20, 0.14, 0.09, 0.05]),
    normalZoneMultiplier: 1.0,
    goodZoneMultiplier: 1.5,
    perfectZoneMultiplier: 2.2,
    perfectDoubleJumpChance: 0.35,
});

export const RUNE_FORGE_FRAGMENT_COST = 20;
export const RUNE_FORGE_PRICE_CAP = 160;
export const FORGE_BASE_COST = RUNE_FORGE_FRAGMENT_COST;

export function getRuneForgePrice(forgesThisRound = 0) {
    return Math.min(RUNE_FORGE_PRICE_CAP, FORGE_BASE_COST * Math.pow(2, Math.max(0, Math.floor(forgesThisRound) || 0)));
}

// The economy snapshot already persists and resets _paidRuneOffer each round.
// After claim or shatter retain only the counter, never a claimable duplicate.
export function getRuneForgeCount(game) {
    const offer = game?._paidRuneOffer;
    if (!offer || offer.round !== game.round) return 0;
    const count = offer.forgesThisRound ?? (offer.currentRune ? 1 + (offer.paidRerolls || 0) : 0);
    return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

export function clearRuneForgeOffer(game) {
    game._paidRuneOffer = { round: game.round, forgesThisRound: getRuneForgeCount(game) };
}
export const RUNE_FORGE_QUALIFY_SCORE = 100;
export const RUNE_FORGE_MAX_CATALYSTS = 3;
export const RUNE_FORGE_MAX_STRIKES = 6;
export const RUNE_FORGE_COYOTE_TOLERANCE = 0.008;
export const RUNE_FORGE_LOCK_MS = 240;
/**
 * [Ver 16.9] 6 锤塑形进度的单锤推进量（0..100，逐锤累计，不再第一锤假满格）
 * - perfect：甜区正中（神匠）25~30 区间取 28
 * - good：普通命中 15~18 区间取 17
 * - miss：脱靶/过冷 仅 +5（乱锤堆不满）
 */
export const RUNE_FORGE_SHAPING_GAIN = Object.freeze({ perfect: 28, good: 17, miss: 5 });

function isCampaign100fMode(game) {
    return (game?.campaignMode || game?.saveData?.campaignMode) === 'campaign_100f';
}

export const RUNE_ELEMENTS = Object.freeze([
    'pyro',
    'cryo',
    'lightning',
    'bounce',
    'pierce',
    'scatter',
    'venom',
    'overcharge',
    'echo',
    'laser',
]);

export const RARITY_ORDER = Object.freeze(['common', 'rare', 'epic', 'legendary']);

export const RARITY_RANK = Object.freeze({
    common: 0,
    rare: 1,
    epic: 2,
    legendary: 3,
});

/**
 * 复合价值标尺 V(rarity, level)（spec §4.4）
 */
export const RUNE_VALUE_TABLE = Object.freeze({
    common:    Object.freeze([0, 10, 22, 40]),
    rare:      Object.freeze([0, 20, 42, 72]),
    epic:      Object.freeze([0, 38, 76, 128]),
    legendary: Object.freeze([0, 70, 135, 220]),
});

/**
 * 阶段一：合格塑形 3 锤宽容曲线（Q >= 100 即成型 T0 Lv.1 有效符文）
 */
export const STAGE1_STRIKE_CURVE = Object.freeze([
    Object.freeze({ strike: 1, width: 0.48, coreRatio: 0.25, speed: 0.72, perfectPoints: 50, goodPoints: 36 }),
    Object.freeze({ strike: 2, width: 0.38, coreRatio: 0.25, speed: 0.82, perfectPoints: 50, goodPoints: 36 }),
    Object.freeze({ strike: 3, width: 0.30, coreRatio: 0.25, speed: 0.92, perfectPoints: 50, goodPoints: 36 }),
]);

/**
 * 阶段二：超锻赌阶跃 T1 → T4 收缩曲线（零容错，砸偏即全毁归零）
 */
export const STAGE2_OVERFORGE_CURVE = Object.freeze([
    Object.freeze({ tier: 1, tierKey: 'T1', label: '超锻 +1', width: 0.22,  coreRatio: 0.25, speed: 1.05, driftRate: 0.18 }),
    Object.freeze({ tier: 2, tierKey: 'T2', label: '超锻 +2', width: 0.15,  coreRatio: 0.25, speed: 1.18, driftRate: 0.15 }),
    Object.freeze({ tier: 3, tierKey: 'T3', label: '超锻 +3', width: 0.10,  coreRatio: 0.25, speed: 1.32, driftRate: 0.12 }),
    Object.freeze({ tier: 4, tierKey: 'T4', label: '神匠绝品', width: 0.065, coreRatio: 0.25, speed: 1.48, driftRate: 0.10 }),
]);

/**
 * 各阶允许的稀有度与等级。先按公示抽档，再在同档内按权重抽等级。
 */
export const TIER_POOL_MATRIX = Object.freeze({
    T0: Object.freeze([
        // Rarity is drawn by the unified pool. These weights only select levels within a rarity.
        ...Object.entries(getUnifiedPoolOdds().rarities).map(([rarity, weight]) => ({ rarity, level: 1, weight })),
    ]),
    T1: Object.freeze([
        { rarity: 'common',    level: 2, weight: 22 },
        { rarity: 'rare',      level: 1, weight: 36 },
        { rarity: 'rare',      level: 2, weight: 18 },
        { rarity: 'epic',      level: 1, weight: 22 },
        { rarity: 'legendary', level: 1, weight: 2  },
    ]),
    T2: Object.freeze([
        { rarity: 'common',    level: 2, weight: 8  },
        { rarity: 'rare',      level: 2, weight: 32 },
        { rarity: 'epic',      level: 1, weight: 22 },
        { rarity: 'epic',      level: 2, weight: 22 },
        { rarity: 'legendary', level: 1, weight: 13 },
        { rarity: 'legendary', level: 2, weight: 3  },
    ]),
    T3: Object.freeze([
        { rarity: 'rare',      level: 2, weight: 8  },
        { rarity: 'rare',      level: 3, weight: 16 },
        { rarity: 'epic',      level: 2, weight: 34 },
        { rarity: 'epic',      level: 3, weight: 18 },
        { rarity: 'legendary', level: 1, weight: 12 },
        { rarity: 'legendary', level: 2, weight: 9  },
        { rarity: 'legendary', level: 3, weight: 3  },
    ]),
    T4: Object.freeze([
        { rarity: 'rare',      level: 3, weight: 5  },
        { rarity: 'epic',      level: 2, weight: 7  },
        { rarity: 'epic',      level: 3, weight: 36 },
        { rarity: 'legendary', level: 2, weight: 32 },
        { rarity: 'legendary', level: 3, weight: 20 },
    ]),
});

/**
 * 19 属性 → 10 符文元素催化映射表（spec §3.2）
 */
export const CATALYST_ATTR_MAP = Object.freeze({
    pyro:         { elements: { pyro: 1.0 }, stage1Bonus: 5, kind: 'element' },
    cryo:         { elements: { cryo: 1.0 }, stage1Bonus: 5, kind: 'element' },
    lightning:    { elements: { lightning: 1.0 }, stage1Bonus: 5, kind: 'element' },
    bounce:       { elements: { bounce: 1.0 }, stage1Bonus: 5, kind: 'element' },
    pierce:       { elements: { pierce: 1.0 }, stage1Bonus: 5, kind: 'element' },
    scatter:      { elements: { scatter: 1.0 }, stage1Bonus: 5, kind: 'element' },
    venom:        { elements: { venom: 1.0 }, stage1Bonus: 5, kind: 'element' },
    overcharge:   { elements: { overcharge: 1.0 }, stage1Bonus: 5, kind: 'element' },
    echo:         { elements: { echo: 1.0 }, stage1Bonus: 5, kind: 'element' },
    laser:        { elements: { laser: 1.0 }, stage1Bonus: 5, kind: 'element' },
    explosive:    { elements: { pyro: 0.5, overcharge: 0.5 }, stage1Bonus: 5, kind: 'element' },
    wind:         { elements: { bounce: 1.0 }, stage1Bonus: 5, kind: 'element' },
    flying_sword: { elements: { pierce: 1.0 }, stage1Bonus: 5, kind: 'element' },
    rainbow:      { elements: {}, rainbowBonus: 0.12, stage1Bonus: 5, kind: 'rainbow' },
    white:        { elements: {}, stage1Bonus: 10, kind: 'neutral' },
    damage:       { elements: {}, stage1Bonus: 10, kind: 'neutral' },
    multicast:    { elements: {}, stage1Bonus: 10, kind: 'neutral' },
    resonance:    { elements: {}, stage1Bonus: 10, kind: 'neutral' },
    matryoshka:   { elements: {}, stage1Bonus: 10, kind: 'neutral' },
});

/**
 * 基于 RUNEWORD_DB 真实词条共现 + spec §4.5 兜底构建的协同偏移邻域图
 */
function _buildRunewordCooccurrenceNeighbors() {
    const runeById = new Map(RUNE_DB.map((r) => [r.id, r]));
    const graph = {};
    for (const e of RUNE_ELEMENTS) graph[e] = {};

    for (const rw of RUNEWORD_DB) {
        const pattern = Array.isArray(rw?.pattern) ? rw.pattern : [];
        const elems = Array.from(new Set(
            pattern.map((id) => runeById.get(id)?.element).filter((e) => e && graph[e])
        ));
        if (elems.length < 2) continue;
        for (let i = 0; i < elems.length; i++) {
            for (let j = i + 1; j < elems.length; j++) {
                const a = elems[i];
                const b = elems[j];
                graph[a][b] = (graph[a][b] || 0) + 1;
                graph[b][a] = (graph[b][a] || 0) + 1;
            }
        }
    }

    // spec §4.5 兜底协同邻域（确保剧毒/超载/回响/激光均有有机偏移路径）
    const fallbacks = {
        overcharge: { bounce: 2, pyro: 1 },
        echo:       { bounce: 2, scatter: 1 },
        laser:      { pyro: 2, pierce: 1 },
        venom:      { pyro: 1, pierce: 1, cryo: 1 },
    };
    for (const [elem, extras] of Object.entries(fallbacks)) {
        for (const [nb, w] of Object.entries(extras)) {
            if (!graph[elem][nb] || graph[elem][nb] < w) {
                graph[elem][nb] = w;
            }
        }
    }

    const frozen = {};
    for (const e of RUNE_ELEMENTS) {
        frozen[e] = Object.freeze({ ...graph[e] });
    }
    return Object.freeze(frozen);
}

export const RUNEWORD_COOCCURRENCE_NEIGHBORS = _buildRunewordCooccurrenceNeighbors();

const RUNE_BY_ID = new Map(RUNE_DB.map((r) => [r.id, r]));
const RUNES_BY_ELEMENT = new Map(
    RUNE_ELEMENTS.map((e) => [
        e,
        RUNE_DB.filter((r) => r.element === e).sort((a, b) => RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity]),
    ])
);

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function safeRng(rng) {
    return typeof rng === 'function' ? rng : Math.random;
}

function weightedPick(entries, rng) {
    const rand = safeRng(rng);
    let total = 0;
    for (let i = 0; i < entries.length; i++) {
        const w = Number(entries[i]?.weight) || 0;
        if (w > 0) total += w;
    }
    if (total <= 0) return entries[0] || null;
    let r = rand() * total;
    for (let i = 0; i < entries.length; i++) {
        const w = Number(entries[i]?.weight) || 0;
        if (w <= 0) continue;
        r -= w;
        if (r <= 0) return entries[i];
    }
    return entries[entries.length - 1] || null;
}


function makeRuneOutput(runeDef, level) {
    const lv = clamp(Math.floor(Number(level) || 1), 1, 3);
    const def = typeof runeDef === 'string' ? RUNE_BY_ID.get(runeDef) : runeDef;
    if (!def) {
        const fallback = RUNE_DB[0];
        return {
            id: fallback.id,
            name: fallback.name,
            rarity: fallback.rarity,
            element: fallback.element,
            icon: fallback.icon,
            baseStat: fallback.baseStat,
            baseStatPerLevel: fallback.baseStatPerLevel,
            level: lv,
        };
    }
    return {
        id: def.id,
        name: def.name,
        rarity: def.rarity,
        element: def.element,
        icon: def.icon,
        baseStat: def.baseStat,
        baseStatPerLevel: def.baseStatPerLevel,
        level: lv,
    };
}

/**
 * 获取 (rarity, level) 的复合价值标尺 V(r, lv)
 */
export function getRuneCompositeValue(rarity, level = 1) {
    const row = RUNE_VALUE_TABLE[rarity] || RUNE_VALUE_TABLE.common;
    const lv = clamp(Math.floor(Number(level) || 1), 1, 3);
    return row[lv] || 10;
}

export function getRuneEntryValue(runeEntry) {
    if (!runeEntry) return 0;
    const id = typeof runeEntry === 'string' ? runeEntry : runeEntry.id;
    const def = RUNE_BY_ID.get(id);
    const rarity = (typeof runeEntry === 'object' && runeEntry.rarity) || def?.rarity || 'common';
    const level = (typeof runeEntry === 'object' && runeEntry.level) ? runeEntry.level : 1;
    return getRuneCompositeValue(rarity, level);
}

/**
 * 摆锤运动方程（spec §4.1）：
 * 归一化相位 phi ∈ [0, 2)，微阻尼端点平滑，返回位置 x ∈ [0, 1]
 */
export function computePendulumPosition(phase) {
    const raw = Number(phase) || 0;
    const phi = ((raw % 2) + 2) % 2;
    const pLin = phi <= 1 ? phi : 2 - phi;
    const smooth = (1 - Math.cos(Math.PI * pLin)) * 0.5;
    return clamp(0.88 * pLin + 0.12 * smooth, 0, 1);
}

/** 每个单程就是一拍。只走旧曲线的去程，换拍时由画布在两端淡出、淡入。 */
export function computeForgeRingNorm(phase) {
    const beat = Number(phase);
    if (!Number.isFinite(beat)) return 0;
    return computePendulumPosition(beat - Math.floor(beat));
}

/**
 * 从闲置备弹配方中拆解 1..maxSlots 颗催化弹珠（严格遵循 Ver 13.1 隔离规则：禁止拆解 _refine 超凡形态）
 */
export function extractCatalystsFromRecipe(recipe, maxSlots = RUNE_FORGE_MAX_CATALYSTS) {
    if (!recipe || typeof recipe !== 'object') return [];
    // 防套利铁律：超凡精炼形态禁止拆解为催化珠
    if (recipe._refine || recipe.refinedForm) return [];
    const cap = clamp(Math.floor(Number(maxSlots) || RUNE_FORGE_MAX_CATALYSTS), 1, 5);
    const candidates = [];
    for (const key of RUNE_ELEMENTS) {
        const val = key === 'laser'
            ? (Number(recipe.laser) || (recipe.isLaser ? 1 : 0))
            : (Number(recipe[key]) || 0);
        if (val > 0) candidates.push({ key, val, priority: 2 });
    }
    if (Number(recipe.explosive) > 0) candidates.push({ key: 'explosive', val: Number(recipe.explosive), priority: 1 });
    if (Number(recipe.rainbow) > 0 || recipe.isRainbow) candidates.push({ key: 'rainbow', val: Math.max(1, Number(recipe.rainbow) || 1), priority: 1 });
    if (Number(recipe.multicast) > 0) candidates.push({ key: 'multicast', val: Number(recipe.multicast), priority: 0 });
    if (Number(recipe.damage) > 0 && candidates.length === 0) {
        candidates.push({ key: 'damage', val: Number(recipe.damage), priority: 0 });
    }
    if (candidates.length === 0) return ['white'];

    candidates.sort((a, b) => (b.priority - a.priority) || (b.val - a.val));
    const result = [];
    // 按最高层数折算 1..cap 颗催化珠（优先取主要元素，层数高时最多拆出 cap 颗）
    for (const c of candidates) {
        if (result.length >= cap) break;
        const shares = Math.min(cap - result.length, Math.max(1, Math.min(2, Math.ceil(c.val / 2))));
        for (let k = 0; k < shares && result.length < cap; k++) {
            result.push(c.key);
        }
    }
    return result.slice(0, cap);
}

/**
 * 元素定向偏置权重计算（严格实现 spec §3.3）：
 *   W(e) = 1.0 + 12.0 * Math.pow(c_e, 1.25)
 *   P(e) = W(e) / sum(W)
 *
 * @param {Array<string|object>|Object} catalystMarbles
 */
export function computeElementBiasWeights(catalystMarbles = []) {
    const counts = {};
    for (const e of RUNE_ELEMENTS) counts[e] = 0;

    let rainbowBonus = 0;
    let elemProgressBonus = 0;
    let neutralProgressBonus = 0;
    let catalystCount = 0;
    const rawCatalysts = [];

    const applyAttr = (attrKey, qty = 1) => {
        const key = String(attrKey || '').trim().toLowerCase();
        const amount = Math.max(0, Number(qty) || 0);
        if (!key || amount <= 0) return;
        const spec = CATALYST_ATTR_MAP[key] || { elements: {}, stage1Bonus: 10, kind: 'neutral' };
        catalystCount += amount;
        for (let i = 0; i < Math.round(amount); i++) rawCatalysts.push(key);
        if (spec.elements) {
            for (const [el, ratio] of Object.entries(spec.elements)) {
                if (Object.prototype.hasOwnProperty.call(counts, el)) {
                    counts[el] += ratio * amount;
                }
            }
        }
        if (spec.rainbowBonus) {
            rainbowBonus += spec.rainbowBonus * amount;
        }
        if (spec.kind === 'neutral') {
            neutralProgressBonus += (spec.stage1Bonus || 10) * amount;
        } else {
            elemProgressBonus += (spec.stage1Bonus || 5) * amount;
        }
    };

    if (Array.isArray(catalystMarbles)) {
        for (const item of catalystMarbles) {
            if (!item) continue;
            if (typeof item === 'string') {
                applyAttr(item, 1);
            } else if (typeof item === 'object') {
                const key = item.element || item.type || item.key || item.attr;
                const qty = item.count != null ? item.count : 1;
                applyAttr(key, qty);
            }
        }
    } else if (catalystMarbles && typeof catalystMarbles === 'object') {
        for (const [key, qty] of Object.entries(catalystMarbles)) {
            applyAttr(key, qty);
        }
    }

    const weights = {};
    let totalWeight = 0;
    const activeElements = [];
    for (const e of RUNE_ELEMENTS) {
        const c = counts[e] || 0;
        if (c > 0) activeElements.push(e);
        const w = 1.0 + 12.0 * Math.pow(c, 1.25);
        weights[e] = w;
        totalWeight += w;
    }

    const probabilities = {};
    for (const e of RUNE_ELEMENTS) {
        probabilities[e] = totalWeight > 0 ? weights[e] / totalWeight : (1 / RUNE_ELEMENTS.length);
    }

    // 阶段一起始纯度加温：元素催化每颗 +5（上限 +15），中性助熔剂每颗 +10（总上限 30，绝不跳过精准锤击）
    const startProgressBonus = Math.min(30, Math.min(15, elemProgressBonus) + Math.min(20, neutralProgressBonus));

    return {
        weights,
        probabilities,
        totalWeight,
        counts,
        activeElements,
        catalystCount,
        rawCatalysts,
        rainbowBonus: Math.min(0.36, rainbowBonus),
        startProgressBonus,
    };
}

function normalizeBiasInput(biasWeights) {
    if (biasWeights && typeof biasWeights === 'object' && biasWeights.weights && biasWeights.counts) {
        return biasWeights;
    }
    const weights = {};
    const counts = {};
    const activeElements = [];
    let totalWeight = 0;
    for (const e of RUNE_ELEMENTS) {
        const w = Number(biasWeights?.[e]);
        const validW = Number.isFinite(w) && w > 0 ? w : 1.0;
        weights[e] = validW;
        totalWeight += validW;
        if (validW > 1.0001) {
            const estCount = Math.pow(Math.max(0, (validW - 1.0) / 12.0), 1 / 1.25);
            counts[e] = estCount;
            activeElements.push(e);
        } else {
            counts[e] = 0;
        }
    }
    const probabilities = {};
    for (const e of RUNE_ELEMENTS) {
        probabilities[e] = weights[e] / totalWeight;
    }
    return {
        weights,
        probabilities,
        totalWeight,
        counts,
        activeElements,
        catalystCount: activeElements.length,
        rainbowBonus: Number(biasWeights?.rainbowBonus) || 0,
        startProgressBonus: 0,
    };
}

function normalizeTierKey(poolTier) {
    if (typeof poolTier === 'number') {
        const idx = clamp(Math.floor(poolTier), 0, 4);
        return { tierIdx: idx, tierKey: `T${idx}` };
    }
    const m = String(poolTier || 'T0').toUpperCase().match(/^T?([0-4])$/);
    const idx = m ? Number(m[1]) : 0;
    return { tierIdx: idx, tierKey: `T${idx}` };
}

function findNeighborRuneAtRarity(element, targetRarity, rng, { allowLowerFallback = false } = {}) {
    const nbMap = RUNEWORD_COOCCURRENCE_NEIGHBORS[element] || {};
    const exactNeighbors = [];
    const fallbackNeighbors = [];
    const targetRank = RARITY_RANK[targetRarity] ?? 0;

    for (const [nbElem, w] of Object.entries(nbMap)) {
        const nbRunes = RUNES_BY_ELEMENT.get(nbElem) || [];
        for (const r of nbRunes) {
            if (r.rarity === targetRarity) {
                exactNeighbors.push({ rune: r, weight: w });
            } else if (allowLowerFallback && RARITY_RANK[r.rarity] <= targetRank) {
                fallbackNeighbors.push({ rune: r, weight: w });
            }
        }
    }

    if (exactNeighbors.length > 0) {
        return weightedPick(exactNeighbors, rng)?.rune || exactNeighbors[0].rune;
    }
    if (fallbackNeighbors.length > 0) {
        return weightedPick(fallbackNeighbors, rng)?.rune || fallbackNeighbors[0].rune;
    }

    // 全局同稀有度兜底（0 空池铁律）
    const globalExact = RUNE_DB.filter((r) => r.rarity === targetRarity);
    if (globalExact.length > 0) {
        const rand = safeRng(rng);
        return globalExact[Math.floor(rand() * globalExact.length) % globalExact.length];
    }
    const globalLower = RUNE_DB.filter((r) => RARITY_RANK[r.rarity] <= targetRank);
    if (globalLower.length > 0) {
        const rand = safeRng(rng);
        return globalLower[Math.floor(rand() * globalLower.length) % globalLower.length];
    }
    return RUNE_DB[0];
}

/**
 * [spec §4.5 Step 3] 17 符文稀疏矩阵同元素等阶代偿解析（保证 0 空池）
 */
export function resolveSparseMatrixRune(element, targetRarity, targetLevel, opts = {}) {
    const rng = safeRng(opts.rng);
    const tierIdx = Number.isFinite(opts.tierIdx) ? opts.tierIdx : 0;
    const catCount = Number(opts.catalystCountForElement) || 0;
    const elemRunes = RUNES_BY_ELEMENT.get(element) || [];
    const targetRank = RARITY_RANK[targetRarity] ?? 0;
    const safeLv = clamp(Math.floor(Number(targetLevel) || 1), 1, 3);

    if (elemRunes.length === 0) {
        return makeRuneOutput(findNeighborRuneAtRarity(element, targetRarity, rng, { allowLowerFallback: true }), safeLv);
    }

    // 1. 精确命中
    const exact = elemRunes.find((r) => r.rarity === targetRarity);
    if (exact) {
        return makeRuneOutput(exact, safeLv);
    }

    const minRune = elemRunes[0];
    const maxRune = elemRunes[elemRunes.length - 1];
    const minRank = RARITY_RANK[minRune.rarity];
    const maxRank = RARITY_RANK[maxRune.rarity];

    // 2. 低于该元素最低稀有度（如 pierce 起步 epic、scatter 仅 legendary，但在 T0/T1 抽到 common/rare）
    if (targetRank < minRank) {
        if (tierIdx >= 2) {
            return makeRuneOutput(minRune, safeLv);
        }
        // T0/T1：若玩家主动投入了该元素催化珠，35% 给惊喜提前出最低稀有度 Lv.1，65% 走词条协同邻域防刷爆传说
        if (catCount > 0 && rng() < 0.35) {
            return makeRuneOutput(minRune, 1);
        }
        const neighbor = findNeighborRuneAtRarity(element, targetRarity, rng, { allowLowerFallback: true });
        return makeRuneOutput(neighbor, safeLv);
    }

    // 3. 高于该元素最高稀有度（如 pyro/cryo/venom 最高 epic，bounce/echo 最高 rare，但抽到 legendary）
    if (targetRank > maxRank) {
        const keepChance = catCount >= 2 ? 0.70 : 0.50;
        if (rng() < keepChance) {
            return makeRuneOutput(maxRune, Math.min(3, safeLv + 1));
        }
        const neighbor = findNeighborRuneAtRarity(element, targetRarity, rng, { allowLowerFallback: false });
        return makeRuneOutput(neighbor, safeLv);
    }

    // 4. 中间稀有度缺档（例如 pyro 缺 rare，拥有 common 与 epic）
    let lowerRune = minRune;
    let higherRune = maxRune;
    for (const r of elemRunes) {
        const rk = RARITY_RANK[r.rarity];
        if (rk < targetRank) lowerRune = r;
        if (rk > targetRank && RARITY_RANK[higherRune.rarity] > rk) higherRune = r;
    }
    if (rng() < 0.70) {
        return makeRuneOutput(lowerRune, Math.min(3, safeLv + 1));
    }
    return makeRuneOutput(higherRune, safeLv);
}

/**
 * 强单调不降级 + 蜕变防原地踏步终检（保证阶段二每次成功超锻 100% 升级、0 降级、0 原地踏步）
 */
function enforceMonotonicUpgrade(candidate, prevRune, targetRarity, targetLevel, preferredElement, rng) {
    if (!prevRune) return candidate;
    const prevDef = RUNE_BY_ID.get(prevRune.id);
    const prevRarity = prevRune.rarity || prevDef?.rarity || 'common';
    const prevLevel = clamp(Math.floor(Number(prevRune.level) || 1), 1, 3);
    const prevRank = RARITY_RANK[prevRarity] ?? 0;
    const prevVal = getRuneCompositeValue(prevRarity, prevLevel);

    // 封顶态（传说 Lv.3）：保持传说 Lv.3，尽量换不同传说符文以示蜕变
    if (prevVal >= 220) {
        if (candidate.rarity === 'legendary' && candidate.level === 3 && candidate.id !== prevRune.id) {
            return candidate;
        }
        const otherLegs = RUNE_DB.filter((r) => r.rarity === 'legendary' && r.id !== prevRune.id);
        if (otherLegs.length > 0) {
            const pick = otherLegs[Math.floor(safeRng(rng)() * otherLegs.length) % otherLegs.length];
            return makeRuneOutput(pick, 3);
        }
        return makeRuneOutput(prevDef || RUNE_DB[0], 3);
    }

    const candRank = RARITY_RANK[candidate.rarity] ?? 0;
    const candVal = getRuneCompositeValue(candidate.rarity, candidate.level);
    const isDifferent = candidate.id !== prevRune.id || candidate.level !== prevLevel;
    if (candRank >= prevRank && candVal > prevVal && isDifferent) {
        return candidate;
    }

    // 尝试直接在同符文上提一级（若稀有度不降且价值严格更高）
    if (candRank >= prevRank && candidate.level < 3) {
        const nextLv = candidate.level + 1;
        if (getRuneCompositeValue(candidate.rarity, nextLv) > prevVal) {
            return makeRuneOutput(candidate.id, nextLv);
        }
    }

    // 从全库筛选所有满足 rank >= prevRank && V > prevVal 的合法 (runeDef, level) 候选，优先目标元素与词条邻域
    const targetVal = Math.max(prevVal + 1, getRuneCompositeValue(targetRarity, targetLevel));
    const nbSet = new Set(Object.keys(RUNEWORD_COOCCURRENCE_NEIGHBORS[preferredElement] || {}));
    const prevElement = prevRune.element || prevDef?.element;

    const legal = [];
    for (const def of RUNE_DB) {
        const rk = RARITY_RANK[def.rarity] ?? 0;
        if (rk < prevRank) continue;
        for (let lv = 1; lv <= 3; lv++) {
            const val = getRuneCompositeValue(def.rarity, lv);
            if (val <= prevVal) continue;
            if (def.id === prevRune.id && lv === prevLevel) continue;
            let affinity = 0;
            if (def.element === preferredElement) affinity = 3;
            else if (def.element === prevElement) affinity = 2;
            else if (nbSet.has(def.element)) affinity = 1;
            const dist = Math.abs(val - targetVal);
            legal.push({ def, lv, affinity, dist, val });
        }
    }

    if (legal.length === 0) {
        // 极端兜底：任意更高价值传说符文
        const leg = RUNE_DB.find((r) => r.rarity === 'legendary') || RUNE_DB[0];
        return makeRuneOutput(leg, 3);
    }

    legal.sort((a, b) => (b.affinity - a.affinity) || (a.dist - b.dist) || (a.val - b.val));
    const topBand = legal.filter((item) => item.affinity === legal[0].affinity && item.dist <= legal[0].dist + 18);
    const chosen = topBand[Math.floor(safeRng(rng)() * topBand.length) % topBand.length] || legal[0];
    return makeRuneOutput(chosen.def, chosen.lv);
}

// Draw rarity first, then renormalize within that rarity. A missing element
// must never silently turn a common roll into a legendary rune (or vice versa).
function drawRune(odds, allowedRarities, bias, rng, excludeId = null) {
    const { rarity, attr } = rollUnifiedAttrAndRarity(null, rng, {
        odds,
        allowedRarities,
        attributesForRarity(key, weights) {
            const attrs = {};
            for (const rune of RUNE_DB) {
                if (rune.rarity !== key || rune.id === excludeId) continue;
                attrs[rune.element] = weights[rune.element] * (bias?.weights[rune.element] ?? 1);
            }
            return attrs;
        },
    });
    return RUNE_DB.find(rune => rune.rarity === rarity && rune.element === attr && rune.id !== excludeId);
}

export function rollRuneReplacement(game, current, rng = Math.random) {
    if (!RARITY_ORDER.includes(current?.rarity)) return null;
    const def = drawRune(getUnifiedPoolOdds(game), [current.rarity], null, rng, current.id);
    return makeRuneOutput(def, current.level);
}

function eligibleForgeCells(tierKey, prevRune) {
    const pool = TIER_POOL_MATRIX[tierKey];
    if (!prevRune) return pool;
    const previous = prevRune.rarity ?? RUNE_BY_ID.get(prevRune.id)?.rarity;
    const value = getRuneCompositeValue(previous, prevRune.level);
    const cells = pool.filter(cell => RARITY_RANK[cell.rarity] >= RARITY_RANK[previous]
        && getRuneCompositeValue(cell.rarity, cell.level) > value);
    // An early legendary may already exceed every cell in the next tier.
    if (cells.length) return cells;
    return [{ rarity: 'legendary', level: Math.min(3, (prevRune.level || 1) + 1), weight: 1 }];
}

export function rollForgedRune(poolTier, biasWeights, prevRune = null, rng = Math.random, options = {}) {
    const rand = safeRng(rng);
    const { tierKey } = normalizeTierKey(poolTier);
    const bias = normalizeBiasInput(biasWeights);
    const odds = options.odds ?? getUnifiedPoolOdds(options.game);
    const cells = eligibleForgeCells(tierKey, prevRune);
    const def = drawRune(odds, cells.map(cell => cell.rarity), bias, rand);
    const levels = cells.filter(cell => cell.rarity === def.rarity);
    const best = Math.max(...levels.map(cell => cell.level));
    const weightedLevels = levels.map(cell => ({
        ...cell,
        weight: cell.level === best
            ? cell.weight * (options.isCritical ? 1.35 : 1) * (1 + (bias.rainbowBonus || 0))
            : cell.weight,
    }));
    const { level } = weightedPick(weightedLevels, rand);
    return enforceMonotonicUpgrade(makeRuneOutput(def, level), prevRune, def.rarity, level, def.element, rand);
}

/**
 * 计算下一锤的精准区中心（满足安全边界 [0.16 + w/2, 0.84 - w/2] 且与上一锤偏移 >= 0.14）
 */
export function pickNextSweetSpotCenter(width, prevCenter = null, rng = Math.random) {
    const rand = safeRng(rng);
    const halfW = clamp(Number(width) || 0.22, 0.04, 0.8) * 0.5;
    const lo = Math.min(0.48, 0.16 + halfW);
    const hi = Math.max(0.52, 0.84 - halfW);
    if (prevCenter == null || !Number.isFinite(prevCenter)) {
        return 0.5;
    }
    for (let attempt = 0; attempt < 20; attempt++) {
        const c = lo + rand() * (hi - lo);
        if (Math.abs(c - prevCenter) >= 0.14) return c;
    }
    // 确定性远端兜底
    return prevCenter < 0.5 ? hi : lo;
}

/**
 * 创建全新的符文铁砧锻造会话状态（纯数据对象）
 */
export function createRuneForgeSession(options = {}) {
    const maxCatalysts = clamp(Math.floor(Number(options.maxCatalysts) || RUNE_FORGE_MAX_CATALYSTS), 1, 5);
    const initialCatalysts = Array.isArray(options.catalysts) ? options.catalysts.slice(0, maxCatalysts) : [];
    const bias = computeElementBiasWeights(initialCatalysts);
    return {
        phase: 'prepare', // 'prepare' | 'stage1' | 'forged_ready' | 'stage2' | 'finalized' | 'masterwork' | 'claimed' | 'shattered'
        ...(isCampaign100fMode(options.game ?? options) && { requiresOverforgeConfirmation: true }),
        fuelCost: getRuneForgePrice(getRuneForgeCount(options.game)),
        poolOdds: getUnifiedPoolOdds(options.game),
        fuelPaid: 0,
        usedFreeWorkshopFuel: Boolean(options.usedFreeWorkshopFuel),
        freeWorkshopFuelActive: false,
        isOnboardingGift: false,
        giftRunId: null,
        giftRuneId: null,
        maxCatalysts,
        maxStrikes: RUNE_FORGE_MAX_STRIKES,
        catalysts: initialCatalysts,
        bias,
        qualityScore: 0,
        qualifyTarget: RUNE_FORGE_QUALIFY_SCORE,
        furnaceHeat: 2,
        maxFurnaceHeat: 2,
        stage1Strikes: 0,
        totalStrikes: 0,
        strikesExhausted: false,
        overforgeTier: 0, // 0 = T0, 1..4 = T1..T4
        currentRune: null,
        canClaim: false,
        sweetSpot: {
            width: STAGE1_STRIKE_CURVE[0].width,
            coreRatio: STAGE1_STRIKE_CURVE[0].coreRatio,
            speed: STAGE1_STRIKE_CURVE[0].speed,
            center: 0.5,
        },
        pendulumPhase: 0,
        pendulumDir: 1,
        history: [],
        strikeRecords: [],
        lastOutcome: null,
        shatteredLoss: null,
        claimedOutput: null,
        nextStrikeCatalyst: null,
    };
}

/**
 * 评估催化弹珠的品级与元素催化强度（Ver 15.3）
 * 以「S 级弹珠 = 100% 必成（effectiveChance=1.0）」反推各品级与元素数量的催化增益：
 *  - S 级：guaranteedSuccess=true, catalystBonus=1.0, effectiveChance=1.0
 *  - A 级：+0.58~0.72
 *  - B 级：+0.32~0.48
 *  - C 级：+0.14~0.24
 */
export function evaluateCatalystMarblePower(marble) {
    const elements = {};
    const elementList = [];
    let totalLayers = 0;

    if (typeof marble === 'string') {
        const key = marble.trim().toLowerCase();
        if (key) {
            elements[key] = 1;
            elementList.push(key);
            totalLayers = 1;
        }
    } else if (marble && typeof marble === 'object') {
        const singleKey = marble.element || marble.type || marble.key || marble.attr;
        if (typeof singleKey === 'string' && singleKey.trim()) {
            const k = singleKey.trim().toLowerCase();
            const cnt = Math.max(1, Number(marble.count ?? marble.layers ?? 1) || 1);
            elements[k] = (elements[k] || 0) + cnt;
            totalLayers += cnt;
            for (let i = 0; i < Math.round(cnt); i++) elementList.push(k);
        }
        for (const attrKey of Object.keys(CATALYST_ATTR_MAP)) {
            if (attrKey === singleKey) continue;
            let val = 0;
            if (attrKey === 'laser') {
                val = Number(marble.laser) || (marble.isLaser ? 1 : 0);
            } else if (attrKey === 'rainbow') {
                val = Number(marble.rainbow) || (marble.isRainbow ? 1 : 0);
            } else {
                val = Number(marble[attrKey]) || 0;
            }
            if (val > 0) {
                elements[attrKey] = (elements[attrKey] || 0) + val;
                totalLayers += val;
                for (let i = 0; i < Math.round(val); i++) elementList.push(attrKey);
            }
        }
    }

    const distinctCount = Object.keys(elements).length;
    const rawGrade = marble && typeof marble === 'object'
        ? String(marble.grade || marble.tier || '').trim().toUpperCase()
        : '';
    const rawRarity = marble && typeof marble === 'object'
        ? String(marble.rarity || '').trim().toLowerCase()
        : '';

    let grade = 'C';
    if (rawGrade === 'S' || rawGrade === 'A' || rawGrade === 'B' || rawGrade === 'C') {
        grade = rawGrade;
    } else if (rawRarity === 'legendary' || rawRarity === 'transcendent') {
        grade = 'S';
    } else if (rawRarity === 'epic') {
        grade = 'A';
    } else if (rawRarity === 'rare') {
        grade = 'B';
    } else if (rawRarity === 'common') {
        grade = 'C';
    } else if (marble && typeof marble === 'object') {
        const isRefined = Boolean(marble._refine || marble.refinedForm);
        const isRainbow = Boolean(marble.isRainbow || Number(marble.rainbow) > 0);
        if (isRefined || totalLayers >= 7 || (isRainbow && totalLayers >= 4)) {
            grade = 'S';
        } else if (totalLayers >= 5 || isRainbow) {
            grade = 'A';
        } else if (totalLayers >= 3) {
            grade = 'B';
        } else {
            grade = 'C';
        }
    }

    let guaranteedSuccess = false;
    let catalystBonus = 0;
    if (grade === 'S') {
        guaranteedSuccess = true;
        catalystBonus = 1.0;
    } else if (grade === 'A') {
        catalystBonus = clamp(0.58 + Math.min(0.14, Math.max(0, totalLayers - 1) * 0.03 + distinctCount * 0.02), 0.58, 0.72);
    } else if (grade === 'B') {
        catalystBonus = clamp(0.32 + Math.min(0.16, Math.max(0, totalLayers - 1) * 0.035 + distinctCount * 0.02), 0.32, 0.48);
    } else {
        catalystBonus = clamp(0.14 + Math.min(0.10, Math.max(0, totalLayers - 1) * 0.025 + distinctCount * 0.015), 0.14, 0.24);
    }

    const baseT0 = RUNE_FORGE_UPGRADE_CONFIG.tierBaseChance[0] || 0.20;
    const effectiveChance = guaranteedSuccess ? 1.0 : clamp(baseT0 + catalystBonus, 0, 1);
    const bias = computeElementBiasWeights(elementList.length > 0 ? elementList : ['white']);
    let primaryElement = null;
    let bestProb = -1;
    for (const el of RUNE_ELEMENTS) {
        if ((bias.counts[el] || 0) > 0 && (bias.probabilities[el] || 0) > bestProb) {
            bestProb = bias.probabilities[el];
            primaryElement = el;
        }
    }

    return {
        grade,
        guaranteedSuccess,
        catalystBonus,
        effectiveChance,
        totalLayers,
        elementCount: distinctCount,
        elements,
        elementList,
        bias,
        primaryElement,
    };
}

/**
 * 锻造中途投珠接口：允许在 prepare / stage1 / stage2 任意阶段投入弹珠，
 * 写入 session.nextStrikeCatalyst（下一锤生效并在击锤后消耗），叠加元素偏好与升阶概率。
 */
export function feedForgeCatalystMarble(session, marble) {
    if (!session || (session.phase !== 'prepare' && session.phase !== 'stage1' && session.phase !== 'stage2')) {
        return { ok: false, reason: 'invalid_phase', catalyst: null };
    }
    if (!marble) {
        return { ok: false, reason: 'invalid_marble', catalyst: null };
    }
    const power = evaluateCatalystMarblePower(marble);
    session.nextStrikeCatalyst = {
        ...power,
        marble,
    };
    return {
        ok: true,
        catalyst: session.nextStrikeCatalyst,
    };
}

function mergeBiasWithCatalyst(baseBias, nextCatalyst) {
    if (!nextCatalyst || !Array.isArray(nextCatalyst.elementList) || nextCatalyst.elementList.length === 0) {
        return baseBias || computeElementBiasWeights([]);
    }
    const baseList = Array.isArray(baseBias?.rawCatalysts) ? baseBias.rawCatalysts : [];
    return computeElementBiasWeights([...baseList, ...nextCatalyst.elementList]);
}

function rollSameTierTransmuteRune(tierKey, biasWeights, prevRune, rng, odds) {
    const pool = TIER_POOL_MATRIX[tierKey] || TIER_POOL_MATRIX.T0;
    const def = drawRune(odds, pool.map(cell => cell.rarity), normalizeBiasInput(biasWeights), rng, prevRune?.id);
    const cell = weightedPick(pool.filter(entry => entry.rarity === def.rarity), rng);
    return makeRuneOutput(def, cell.level);
}

/**
 * 更新准备态催化弹珠并重算实时偏置
 */
export function setSessionCatalysts(session, catalysts = []) {
    if (!session || session.phase !== 'prepare') return session?.bias || computeElementBiasWeights([]);
    session.catalysts = Array.isArray(catalysts) ? catalysts.slice(0, session.maxCatalysts || RUNE_FORGE_MAX_CATALYSTS) : [];
    session.bias = computeElementBiasWeights(session.catalysts);
    return session.bias;
}

// The starter mapping is authoritative. A stale session or mismatched saved gift cannot claim.
export function onboardingGiftRune(game) {
    const run = game?.onboardingRun;
    if (!run?.active || !run.runId || run.runId !== game._runId || game.round !== 3
        || run.r3GiftClaimed || run.completedCounted || game.gameOver || game._isTutorialRun
        || game.isOnboardingReplay || game._isOnboardingReplay || game._isTrainingMode
        || game.trainingGround?.active || game.phase === 'training' || isCampaign100fMode(game)
        || game.saveData?.onboarding?.mode === 'veteran') return null;
    const id = ONBOARDING_GIFT_RUNES_BY_STARTER[game.starterLoadoutId];
    if (!id || (run.r3GiftRuneId && run.r3GiftRuneId !== id)) return null;
    return RUNE_BY_ID.get(id) || null;
}

export function reservesOnboardingFuel(game) {
    const run = game?.onboardingRun;
    return game?.round === 3 && !!run?.runId && run.runId === game._runId
        && !!(run.r3GiftGranted || run.r3GiftClaimed || onboardingGiftRune(game));
}

/**
 * 普通赠火抵扣首炉并计次，首局赠礼独立结算，不占用付费次数。
 * @param {object} session - createRuneForgeSession 返回值
 * @param {object|null} game - 游戏状态（含 runFragments）
 * @param {object} [options] - { fuelPaid?, freeWorkshopFuel?, isOnboardingGift?, anvilHeatBonus? }
 */
export function igniteRuneForge(session, game = null, options = {}) {
    if (!session || session.phase !== 'prepare') {
        return { ok: false, reason: 'invalid_phase', output: null };
    }
    const gift = options.isOnboardingGift || options.freeWorkshopFuel ? onboardingGiftRune(game) : null;
    if (options.isOnboardingGift && !gift) return { ok: false, reason: 'gift_unavailable', output: null };
    const count = getRuneForgeCount(game);
    const required = gift ? 0 : getRuneForgePrice(count);
    const available = game != null
        ? Math.max(0, Math.floor(Number(game.runFragments) || 0))
        : Math.max(0, Math.floor(Number(options.fuelPaid) || 0));
    const useFreeSubsidy = !gift && !reservesOnboardingFuel(game)
        && options.freeWorkshopFuel === true && count === 0 && !session.usedFreeWorkshopFuel;
    const price = useFreeSubsidy ? 0 : required;
    if (available < price) {
        return { ok: false, reason: 'empty_furnace', required, available, output: null };
    }
    if (gift) {
        const run = game.onboardingRun;
        run.r3GiftGranted = true;
        run.r3GiftRuneId = gift.id;
        session.giftRunId = run.runId;
        session.giftRuneId = gift.id;
        session.catalysts = [];
    } else if (game) {
        const offer = { round: game.round, forgesThisRound: count + 1 };
        if (typeof game.sys_saveRunState === 'function') {
            if (!commitFragmentSpend(game, price, { _paidRuneOffer: offer })) {
                return { ok: false, reason: 'save_failed', output: null };
            }
        } else {
            game.runFragments = available - price;
            game._paidRuneOffer = offer;
        }
        if (typeof game._displayedRunFragments === 'number') {
            game._displayedRunFragments = Math.min(game._displayedRunFragments, game.runFragments);
        }
        session.poolOdds = getUnifiedPoolOdds(game);
    }
    session.isOnboardingGift = !!gift;
    session.fuelCost = required;
    if (useFreeSubsidy) session.usedFreeWorkshopFuel = true;
    session.freeWorkshopFuelActive = useFreeSubsidy;

    const bias = computeElementBiasWeights(session.catalysts);
    session.bias = bias;
    session.fuelPaid = required;
    session.phase = 'stage1';
    if (isCampaign100fMode(game ?? options)) session.requiresOverforgeConfirmation = true;
    session.qualityScore = bias.startProgressBonus;
    session.furnaceHeat = session.maxFurnaceHeat + (session.requiresOverforgeConfirmation && options.anvilHeatBonus > 0 ? 1 : 0);
    session.stage1Strikes = 0;
    session.totalStrikes = 0;
    session.maxStrikes = session.maxStrikes || RUNE_FORGE_MAX_STRIKES;
    session.strikesExhausted = false;
    session.overforgeTier = 0;
    session.currentRune = null;
    session.canClaim = false;
    session.shatteredLoss = null;
    session.claimedOutput = null;
    session.history = [];
    session.strikeRecords = [];
    session.pendulumPhase = 0.08;
    session.pendulumDir = 1;

    const s1 = STAGE1_STRIKE_CURVE[0];
    session.sweetSpot = {
        width: s1.width,
        coreRatio: s1.coreRatio,
        speed: s1.speed,
        center: 0.5,
    };

    return {
        ok: true,
        phase: session.phase,
        fuelPaid: session.fuelPaid,
        isOnboardingGift: session.isOnboardingGift,
        freeWorkshopFuel: useFreeSubsidy,
        usedFreeWorkshopFuel: Boolean(session.usedFreeWorkshopFuel),
        startQuality: session.qualityScore,
        sweetSpot: { ...session.sweetSpot },
    };
}

/** 显式解除限位只切换到超锻，不算落锤，也不消耗任何随机数。 */
export function beginRuneOverforge(session) {
    if (session?.phase !== 'forged_ready' || !session.canClaim || !session.currentRune || session.strikesExhausted) {
        return { ok: false, reason: 'not_forged_ready' };
    }
    session.phase = 'stage2';
    return { ok: true, phase: session.phase };
}

// 画面与结算共用闭区间，包含宽容量。直接比较端点，避免相减后的舍入把边界判出界。
function getForgeHitWindows(sweetSpot) {
    const center = clamp(Number(sweetSpot?.center ?? 0.5), 0, 1);
    const width = clamp(Number(sweetSpot?.width ?? 0.3), 0.01, 1);
    const coreRatio = clamp(Number(sweetSpot?.coreRatio ?? 0.25), 0.05, 1);
    const halfGood = width * 0.5 + RUNE_FORGE_COYOTE_TOLERANCE;
    const halfCore = (width * coreRatio) * 0.5 + RUNE_FORGE_COYOTE_TOLERANCE * 0.5;
    return {
        center,
        goodStart: Math.max(0, center - halfGood),
        goodEnd: Math.min(1, center + halfGood),
        perfectStart: Math.max(0, center - halfCore),
        perfectEnd: Math.min(1, center + halfCore),
    };
}

/** norm 从 0 增至 1，半径由 outerRadius 减至 baseRadius，故窗口起点在外侧。 */
export function getForgeRingRadii(sweetSpot, baseRadius, outerRadius) {
    const bounds = getForgeHitWindows(sweetSpot);
    const approachRadius = norm => outerRadius - (outerRadius - baseRadius) * clamp(norm, 0, 1);
    return {
        targetRadius: approachRadius(bounds.center),
        goodInnerRadius: approachRadius(bounds.goodEnd),
        goodOuterRadius: approachRadius(bounds.goodStart),
        perfectInnerRadius: approachRadius(bounds.perfectEnd),
        perfectOuterRadius: approachRadius(bounds.perfectStart),
        approachRadius,
    };
}

export function evaluateAnvilHit(cursorPos, sweetSpot) {
    const pos = clamp(Number(cursorPos), 0, 1);
    const { center, goodStart, goodEnd, perfectStart, perfectEnd } = getForgeHitWindows(sweetSpot);
    const dist = Math.abs(pos - center);
    if (pos >= perfectStart && pos <= perfectEnd) return { hit: true, isCritical: true, isPerfectCenter: true, zone: 'perfect', dist };
    if (pos >= goodStart && pos <= goodEnd) return { hit: true, isCritical: false, isPerfectCenter: false, zone: 'good', dist };
    return { hit: false, isCritical: false, isPerfectCenter: false, zone: 'miss', dist };
}

/**
 * 执行一次挥锤锻打（Ver 15.3 三态结算状态机）
 *
 * @param {object} session
 * @param {number} cursorPos - 落锤瞬间摆锤归一化位置 ∈ [0, 1]
 * @param {object} [options] - { rng?, zone? }
 */
export function strikeRuneAnvil(session, cursorPos, options = {}) {
    const rand = safeRng(options.rng);
    if (!session) {
        return { ok: false, reason: 'not_forging', output: null };
    }
    const maxStrikes = Math.max(1, Math.floor(Number(session.maxStrikes) || RUNE_FORGE_MAX_STRIKES));
    if ((session.phase === 'finalized' || session.strikesExhausted || session.totalStrikes >= maxStrikes) && session.phase !== 'prepare' && session.phase !== 'claimed' && session.phase !== 'shattered') {
        session.strikesExhausted = true;
        return { ok: false, reason: 'max_strikes_reached', output: null };
    }
    if (session.phase !== 'stage1' && session.phase !== 'stage2') {
        return { ok: false, reason: 'not_forging', output: null };
    }
    if (!session.isOnboardingGift && session.fuelPaid < (session.fuelCost || RUNE_FORGE_FRAGMENT_COST)) {
        return { ok: false, reason: 'empty_furnace', output: null };
    }

    if (!Array.isArray(session.strikeRecords)) session.strikeRecords = [];
    const evalRes = evaluateAnvilHit(cursorPos, session.sweetSpot);
    session.totalStrikes += 1;
    const recordStrike = (entry) => {
        session.strikeRecords.push({
            strike: session.totalStrikes,
            hit: Boolean(entry.hit),
            outcome: entry.outcome,
            zone: evalRes.zone || 'miss',
            tier: Number.isFinite(entry.tier) ? entry.tier : (session.overforgeTier || 0),
            rarity: entry.rune?.rarity || null,
            level: entry.rune?.level || null,
            runeId: entry.rune?.id || null,
            runeName: entry.rune?.name || null,
            runeIcon: entry.rune?.icon || null,
        });
    };

    // 反转摆锤方向防止瞬移
    session.pendulumDir = -session.pendulumDir;

    // 脱靶未命中 → stage1 扣炉温 / stage2 爆胚碎裂（不消耗 nextStrikeCatalyst）
    if (!evalRes.hit) {
        // [Ver 16.9] 脱靶只给微量塑形推进（+5），绝不能靠乱锤把进度堆满
        session.qualityScore = Math.min(
            Number(session.qualifyTarget) || RUNE_FORGE_QUALIFY_SCORE,
            Math.max(0, Number(session.qualityScore) || 0) + RUNE_FORGE_SHAPING_GAIN.miss,
        );
        if (session.phase === 'stage1') {
            session.furnaceHeat -= 1;
            const rec = { phase: 'stage1', strike: session.totalStrikes, hit: false, isCritical: false, heatLeft: session.furnaceHeat };
            session.history.push(rec);
            if (session.furnaceHeat <= 0) {
                session.phase = 'shattered';
                session.currentRune = null;
                session.canClaim = false;
                session.shatteredLoss = { fragments: session.fuelPaid, catalysts: session.catalysts.slice() };
                recordStrike({ hit: false, outcome: 'shattered', tier: 0, rune: null });
                session.lastOutcome = {
                    ok: true,
                    outcome: 'shattered',
                    reason: 'heat_exhausted',
                    hit: false,
                    isCritical: false,
                    output: null,
                    loss: session.shatteredLoss,
                };
                return session.lastOutcome;
            }
            if (session.totalStrikes >= maxStrikes) {
                session.strikesExhausted = true;
                session.phase = 'shattered';
                session.currentRune = null;
                session.canClaim = false;
                session.shatteredLoss = { fragments: session.fuelPaid, catalysts: session.catalysts.slice() };
                recordStrike({ hit: false, outcome: 'shattered', tier: 0, rune: null });
                session.lastOutcome = {
                    ok: true,
                    outcome: 'shattered',
                    reason: 'max_strikes_exhausted',
                    hit: false,
                    isCritical: false,
                    output: null,
                    loss: session.shatteredLoss,
                    strikesExhausted: true,
                    maxStrikesReached: true,
                };
                return session.lastOutcome;
            }
            recordStrike({ hit: false, outcome: 'cooled', tier: 0, rune: null });
            session.lastOutcome = {
                ok: true,
                outcome: 'cooled',
                hit: false,
                isCritical: false,
                heatLeft: session.furnaceHeat,
                qualityScore: session.qualityScore,
                canClaim: false,
                output: null,
            };
            return session.lastOutcome;
        }

        const lostRune = session.currentRune ? { ...session.currentRune } : null;
        session.phase = 'shattered';
        session.currentRune = null;
        session.canClaim = false;
        session.shatteredLoss = {
            fragments: session.fuelPaid,
            catalysts: session.catalysts.slice(),
            lostRune,
        };
        session.history.push({ phase: 'stage2', strike: session.totalStrikes, hit: false, isCritical: false, lostTier: session.overforgeTier });
        recordStrike({ hit: false, outcome: 'shattered', tier: session.overforgeTier, rune: lostRune });
        session.lastOutcome = {
            ok: true,
            outcome: 'shattered',
            reason: 'overforge_miss',
            hit: false,
            isCritical: false,
            output: null,
            loss: session.shatteredLoss,
        };
        return session.lastOutcome;
    }

    // 命中（normal / good / perfect）：消耗 nextStrikeCatalyst
    // A successful teaching strike finishes immediately, before any upgrade or pool RNG.
    if (session.isOnboardingGift) {
        const rune = makeRuneOutput(session.giftRuneId, 1);
        session.currentRune = rune;
        session.phase = 'finalized';
        session.canClaim = true;
        session.stage1Strikes++;
        recordStrike({ hit: true, outcome: 'transmuted', tier: 0, rune });
        session.lastOutcome = {
            ok: true, hit: true, outcome: 'transmuted', fromRaw: true, tier: 0,
            isCritical: evalRes.isCritical, canClaim: true, rune: { ...rune },
        };
        return session.lastOutcome;
    }

    const activeCatalyst = session.nextStrikeCatalyst || null;
    session.nextStrikeCatalyst = null;

    const effectiveBias = mergeBiasWithCatalyst(session.bias, activeCatalyst);
    const zone = options.zone || evalRes.zone || (evalRes.isCritical ? 'perfect' : 'good');
    const isPerfectCenter = zone === 'perfect' || evalRes.isPerfectCenter;
    const zoneMult = zone === 'perfect'
        ? RUNE_FORGE_UPGRADE_CONFIG.perfectZoneMultiplier
        : (zone === 'good'
            ? RUNE_FORGE_UPGRADE_CONFIG.goodZoneMultiplier
            : RUNE_FORGE_UPGRADE_CONFIG.normalZoneMultiplier);

    const isRawBlank = session.phase === 'stage1' || !session.currentRune;
    const curTier = isRawBlank ? 0 : clamp(session.overforgeTier || 0, 0, 3);
    const baseChance = RUNE_FORGE_UPGRADE_CONFIG.tierBaseChance[clamp(curTier, 0, 3)] ?? 0.05;
    const upgradeChance = activeCatalyst?.guaranteedSuccess
        ? 1.0
        : clamp(baseChance * zoneMult + (activeCatalyst?.catalystBonus || 0), 0, 1);

    if (isRawBlank) {
        session.stage1Strikes += 1;
    }

    // [Ver 16.9] 塑形进度按单锤打击质量真实累计（甜区 +28 / 良好 +17 / 脱靶 +5，封顶 100）
    // 旧版命中第一锤就直接写满 qualifyTarget，导致「塑形进度 100/100」第一锤即假满格。
    const shapingGain = zone === 'perfect' ? RUNE_FORGE_SHAPING_GAIN.perfect : RUNE_FORGE_SHAPING_GAIN.good;
    session.qualityScore = Math.min(
        Number(session.qualifyTarget) || RUNE_FORGE_QUALIFY_SCORE,
        Math.max(0, Number(session.qualityScore) || 0) + shapingGain,
    );

    const roll = rand();
    if (roll < upgradeChance) {
        // 情况 A：升阶成功！（正中心极淬命中时有概率连升两阶 +2，封顶 T4）
        const doubleJump = isPerfectCenter && rand() < RUNE_FORGE_UPGRADE_CONFIG.perfectDoubleJumpChance;
        const nextTier = clamp(curTier + (doubleJump ? 2 : 1), 1, 4);
        const actualJump = nextTier - curTier;
        const prevRune = session.currentRune;
        const upgradedRune = rollForgedRune(`T${nextTier}`, effectiveBias, prevRune, rand, { odds: session.poolOdds, isCritical: evalRes.isCritical });

        session.overforgeTier = nextTier;
        session.currentRune = upgradedRune;
        session.canClaim = true;
        session.history.push({
            phase: isRawBlank ? 'stage1' : 'stage2',
            strike: session.totalStrikes,
            hit: true,
            isCritical: evalRes.isCritical,
            isPerfectCenter,
            zone,
            tier: nextTier,
            jump: actualJump,
            catalystGrade: activeCatalyst?.grade || null,
            runeId: upgradedRune.id,
            level: upgradedRune.level,
        });

        if (nextTier >= 4) {
            session.phase = 'masterwork';
            session.strikesExhausted = session.totalStrikes >= maxStrikes;
            recordStrike({ hit: true, outcome: 'masterwork', tier: 4, rune: upgradedRune });
            session.lastOutcome = {
                ok: true,
                outcome: 'masterwork',
                hit: true,
                isCritical: evalRes.isCritical,
                isPerfectCenter,
                zone,
                tier: 4,
                jump: actualJump,
                doubleJump: actualJump >= 2,
                consumedCatalyst: activeCatalyst,
                prevRune: prevRune ? { ...prevRune } : null,
                rune: { ...upgradedRune },
                canClaim: true,
                autoSeal: true,
                strikesExhausted: session.strikesExhausted,
                maxStrikesReached: session.strikesExhausted,
            };
            return session.lastOutcome;
        }

        const reachedCap = session.totalStrikes >= maxStrikes;
        session.strikesExhausted = reachedCap;
        session.phase = reachedCap ? 'finalized' : (isRawBlank && session.requiresOverforgeConfirmation ? 'forged_ready' : 'stage2');
        const nextCfg = STAGE2_OVERFORGE_CURVE[clamp(nextTier, 0, STAGE2_OVERFORGE_CURVE.length - 1)];
        session.sweetSpot = {
            width: nextCfg.width,
            coreRatio: nextCfg.coreRatio,
            speed: nextCfg.speed,
            center: pickNextSweetSpotCenter(nextCfg.width, session.sweetSpot.center, rand),
        };
        const outTag = actualJump >= 2 ? 'double_upgraded' : 'upgraded';
        recordStrike({ hit: true, outcome: outTag, tier: nextTier, rune: upgradedRune });
        session.lastOutcome = {
            ok: true,
            outcome: outTag,
            hit: true,
            isCritical: evalRes.isCritical,
            isPerfectCenter,
            zone,
            tier: nextTier,
            jump: actualJump,
            doubleJump: actualJump >= 2,
            consumedCatalyst: activeCatalyst,
            prevRune: prevRune ? { ...prevRune } : null,
            rune: { ...upgradedRune },
            canClaim: true,
            strikesExhausted: reachedCap,
            maxStrikesReached: reachedCap,
            nextSweetSpot: { ...session.sweetSpot },
        };
        return session.lastOutcome;
    }

    // 情况 B（命中但 rand() >= p）：绝不碎裂！同阶随机重塑（原胚则直接铸出 T0 基础符文）
    const prevRune = session.currentRune;
    const transmutedRune = isRawBlank
        ? rollForgedRune('T0', effectiveBias, null, rand, { odds: session.poolOdds, isCritical: evalRes.isCritical })
        : rollSameTierTransmuteRune(`T${curTier}`, effectiveBias, prevRune, rand, session.poolOdds);

    session.overforgeTier = curTier;
    session.currentRune = transmutedRune;
    session.canClaim = true;
    const reachedCap = session.totalStrikes >= maxStrikes;
    session.strikesExhausted = reachedCap;
    session.phase = reachedCap ? 'finalized' : (isRawBlank && session.requiresOverforgeConfirmation ? 'forged_ready' : 'stage2');
    const nextCfg = STAGE2_OVERFORGE_CURVE[clamp(curTier, 0, STAGE2_OVERFORGE_CURVE.length - 1)];
    session.sweetSpot = {
        width: nextCfg.width,
        coreRatio: nextCfg.coreRatio,
        speed: nextCfg.speed,
        center: pickNextSweetSpotCenter(nextCfg.width, session.sweetSpot.center, rand),
    };
    session.history.push({
        phase: isRawBlank ? 'stage1' : 'stage2',
        strike: session.totalStrikes,
        hit: true,
        isCritical: evalRes.isCritical,
        isPerfectCenter,
        zone,
        tier: curTier,
        transmuted: true,
        fromRaw: isRawBlank,
        catalystGrade: activeCatalyst?.grade || null,
        runeId: transmutedRune.id,
        level: transmutedRune.level,
    });
    recordStrike({ hit: true, outcome: 'transmuted', tier: curTier, rune: transmutedRune });
    session.lastOutcome = {
        ok: true,
        outcome: 'transmuted',
        hit: true,
        isCritical: evalRes.isCritical,
        isPerfectCenter,
        zone,
        tier: curTier,
        fromRaw: isRawBlank,
        consumedCatalyst: activeCatalyst,
        prevRune: prevRune ? { ...prevRune } : null,
        rune: { ...transmutedRune },
        canClaim: true,
        strikesExhausted: reachedCap,
        maxStrikesReached: reachedCap,
        nextSweetSpot: { ...session.sweetSpot },
    };
    return session.lastOutcome;
}

/**
 * 收锤落袋（仅在阶段一达标解锁 canClaim 后有效；将当前成型符文装入 game.runeInventory）
 */
export function claimForgedRune(session, game = null) {
    if (!session) return { ok: false, reason: 'no_session', output: null };
    if (!session.isOnboardingGift && session.fuelPaid < (session.fuelCost || RUNE_FORGE_FRAGMENT_COST)) {
        return { ok: false, reason: 'empty_furnace', output: null };
    }
    if (!session.canClaim || !session.currentRune || !['forged_ready', 'stage2', 'masterwork', 'finalized'].includes(session.phase)) {
        return { ok: false, reason: 'not_qualified', output: null };
    }

    const output = { ...session.currentRune };
    if (session.isOnboardingGift) {
        const gift = onboardingGiftRune(game);
        if (!gift || session.giftRunId !== game._runId || gift.id !== output.id || output.level !== 1) {
            return { ok: false, reason: 'gift_unavailable', output: null };
        }
        // Stage both fields together. Do not advance the session until the checkpoint commits.
        const inventory = game.runeInventory;
        const run = game.onboardingRun;
        game.runeInventory = [...(inventory || []), { id: gift.id, level: 1 }];
        game.onboardingRun = { ...run, r3GiftClaimed: true };
        let saved = false;
        try {
            saved = game.sys_saveRunState?.({ economyPurchase: ['runeInventory', 'onboardingRun'] }) === true;
        } catch {
            // The incremental localStorage path can throw on quota or blocked storage.
        }
        if (!saved) {
            game.runeInventory = inventory;
            game.onboardingRun = run;
            return { ok: false, reason: 'save_failed', output: null };
        }
    } else if (game) {
        if (!Array.isArray(game.runeInventory)) game.runeInventory = [];
        game.runeInventory.push({ id: output.id, level: output.level });
    }
    session.phase = 'claimed';
    session.canClaim = false;
    session.claimedOutput = output;
    session.lastOutcome = { ok: true, outcome: 'claimed', output };
    return session.lastOutcome;
}

/**
 * 中途强行弃炉（阶段一未达标前离炉严格零产出，已扣碎片不退）
 */
export function abandonRuneForge(session) {
    if (!session) return { ok: false, output: null };
    if (session.phase === 'stage1' || session.phase === 'forged_ready' || session.phase === 'stage2') {
        session.phase = 'shattered';
        session.currentRune = null;
        session.canClaim = false;
        session.shatteredLoss = { fragments: session.fuelPaid, catalysts: session.catalysts.slice() };
    }
    return { ok: true, outcome: 'abandoned', output: null };
}

/**
 * 生成下一阶奖池预览摘要芯片（零废字 UI 展示用）
 */
export function getNextTierPreviewChips(session) {
    if (!session) return [];
    const nextTierIdx = session.phase === 'stage1' || session.phase === 'prepare'
        ? 0
        : Math.min(4, (session.overforgeTier || 0) + 1);
    const tierKey = `T${nextTierIdx}`;
    const filtered = eligibleForgeCells(tierKey, session.currentRune);

    const byRarity = { common: 0, rare: 0, epic: 0, legendary: 0 };
    const maxLvByRarity = { common: 1, rare: 1, epic: 1, legendary: 1 };
    for (const c of filtered) {
        byRarity[c.rarity] += c.weight;
        if (c.level > maxLvByRarity[c.rarity]) maxLvByRarity[c.rarity] = c.level;
    }

    const cat = session.nextStrikeCatalyst;
    let resonanceLabel = '微弱共鸣';
    let resonanceRarity = 'common';
    if (cat?.guaranteedSuccess) {
        resonanceLabel = 'S级必成';
        resonanceRarity = 'legendary';
    } else if ((cat?.catalystBonus || 0) >= 0.45) {
        resonanceLabel = '耀金共鸣';
        resonanceRarity = 'epic';
    } else if ((cat?.catalystBonus || 0) >= 0.14 || (session.bias?.catalystCount || 0) > 0) {
        resonanceLabel = '炽热共鸣';
        resonanceRarity = 'rare';
    }

    const chips = [
        {
            rarity: resonanceRarity,
            name: resonanceLabel,
            maxLevel: 1,
            resonance: resonanceLabel,
            label: resonanceLabel,
        },
    ];
    for (const rk of ['legendary', 'epic', 'rare', 'common']) {
        if (byRarity[rk] <= 0) continue;
        const meta = RARITY_DISPLAY[rk] || { name: rk, color: '#e2e8f0' };
        chips.push({
            rarity: rk,
            name: meta.name,
            maxLevel: maxLvByRarity[rk],
            label: `${meta.name}${maxLvByRarity[rk] > 1 ? `·${maxLvByRarity[rk]}阶` : ''}`,
        });
    }
    return chips;
}

export function getElementDisplayMeta(element) {
    return STAT_DISPLAY[element] || { name: element, icon: '✦' };
}
