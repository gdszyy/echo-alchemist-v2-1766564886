/**
 * src/combat/attribute_scaling.js — [Ver 17.1] 百层缩放引擎 · 浓缩转化 · 单层特殊属性（单一事实源）
 *
 * 设计铁律：
 *  1) **纯函数 + 零依赖**：本文件不 import 任何模块（含 config / damage_calc / ammo_refinement），
 *     保证 `damage_calc` / `ammo_refinement` / `collision_shapes` / `projectile_recipe` / `plinko_fusion`
 *     与 UI 渲染层都能安全 import，永远不会形成循环依赖。
 *  2) **防 NaN / 防负数 / 防对象入参**：任何非有限值一律退化为安全默认（层数 0、倍率 1、半径基础值），
 *     绝不让 NaN 流进 `enemy.takeDamage` 或 CSS 尺寸。
 *  3) **单层特殊属性**：`laser / overcharge / echo` 为不可堆叠的特殊属性，任何时刻严格钳制到 `0 | 1`；
 *     `explosive` 为布尔型特殊属性，同样不参与层数累加。
 *  4) **五阶专精**：`1 / 10 / 25 / 50 / 100` 层 → 阶位 `Ⅰ..Ⅴ`（凡/精/极/宗/劫），浓缩阶可把阶位推高到 Ⅴ。
 *  5) **物理封顶 + 溢层化能**：散射 8 副、连射 12 发、穿透 10 次、弹跳 14 次为硬物理上限，
 *     超出部分平滑折算为 `damageMult`（对数收敛，永不爆炸），这才是「百层」真正的收益来源。
 */

// ─────────────────────────────────────────────────────────────────────────────
// 契约常量（不可变，供四个工位共同 import）
// ─────────────────────────────────────────────────────────────────────────────

export const SINGLE_LAYER_SPECIAL_ATTRS = Object.freeze(['laser', 'overcharge', 'echo', 'explosive']);
export const SINGLE_LAYER_NUMERIC_SPECIALS = Object.freeze(['laser', 'overcharge', 'echo']);

export const MASTERY_THRESHOLDS = Object.freeze([1, 10, 25, 50, 100]);
export const MASTERY_ROMAN = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ']);
export const MASTERY_TITLES = Object.freeze(['无', '凡阶', '精阶', '极阶', '宗阶', '劫阶']);

export const STACKABLE_ATTR_KEYS = Object.freeze([
    'damage', 'bounce', 'pierce', 'scatter', 'multicast', 'pyro', 'cryo', 'lightning', 'venom',
]);

export const ELEMENTAL_ATTR_KEYS = Object.freeze(['pyro', 'cryo', 'lightning', 'venom']);

export const PHYSICAL_ATTR_CAPS = Object.freeze({
    scatterCopies: 8,
    scatterFanHalfRad: 0.9075,
    multicastShots: 12,
    pierce: 10,
    bounce: 14,
    echoTriggersPerShot: 3,
});

/** Ⅰ–Ⅳ 阶浓缩转化（门槛 / 消耗层 / 保留层 / 倍率），与 `ammo_refinement.CONDENSATION_RANKS` 同源 */
export const CONDENSATION_TIERS = Object.freeze([
    Object.freeze({ rank: 0, roman: '', name: '未浓缩', threshold: 0, spend: 0, keepFloor: 0, mult: 1 }),
    Object.freeze({ rank: 1, roman: 'Ⅰ', name: '精炼浓缩', threshold: 10, spend: 4, keepFloor: 4, mult: 1.30 }),
    Object.freeze({ rank: 2, roman: 'Ⅱ', name: '极境浓缩', threshold: 25, spend: 10, keepFloor: 8, mult: 1.70 }),
    Object.freeze({ rank: 3, roman: 'Ⅲ', name: '宗师浓缩', threshold: 50, spend: 20, keepFloor: 14, mult: 2.30 }),
    Object.freeze({ rank: 4, roman: 'Ⅳ', name: '临界浓缩', threshold: 100, spend: 40, keepFloor: 24, mult: 3.20 }),
]);

// ─────────────────────────────────────────────────────────────────────────────
// 内部数值工具（防 NaN / 防负数）
// ─────────────────────────────────────────────────────────────────────────────

function numOr(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function nonNeg(value) {
    const n = numOr(value, 0);
    return n > 0 ? n : 0;
}

function clampNum(value, lo, hi) {
    const n = numOr(value, lo);
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
}

function round4(n) {
    const v = numOr(n, 0);
    return Math.round(v * 10000) / 10000;
}

function isPlainObject(value) {
    return !!value && typeof value === 'object';
}

/** 读取任意可堆叠属性的层数（严格非负整数；boolean true 视为 1 层） */
export function readAttrLayers(recipe, attrKey) {
    if (!isPlainObject(recipe) || !attrKey) return 0;
    const raw = recipe[attrKey];
    if (raw === true) return 1;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 1：单层特殊属性钳制
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 将 `laser / overcharge / echo` 严格钳制到 `0 | 1`，并把 `explosive` 规范为布尔。
 * 原地修改（若传入对象）并返回同一对象，便于链式调用；传入非对象时原样返回。
 * @param {object} recipe
 * @returns {object}
 */
export function clampSingleLayerSpecials(recipe) {
    if (!isPlainObject(recipe)) return recipe;
    for (const key of SINGLE_LAYER_NUMERIC_SPECIALS) {
        const raw = Number(recipe[key]);
        recipe[key] = Number.isFinite(raw) && raw > 0 ? 1 : 0;
    }
    if (recipe.isLaser) recipe.laser = 1;
    if (recipe.laser === 1) recipe.isLaser = true;
    if ('explosive' in recipe) recipe.explosive = !!recipe.explosive;
    return recipe;
}

/** 该属性是否为不可堆叠的单层特殊属性 */
export function isSingleLayerSpecial(attrKey) {
    return SINGLE_LAYER_SPECIAL_ATTRS.includes(attrKey);
}

/** 读取单层特殊属性的有效层数（0 | 1），供视觉层/伤害层共用 */
export function readSingleLayerSpecial(recipe, attrKey) {
    if (!isPlainObject(recipe) || !attrKey) return 0;
    if (attrKey === 'explosive') return recipe.explosive ? 1 : 0;
    if (recipe[attrKey] === true) return 1;
    const n = Number(recipe[attrKey]);
    if (Number.isFinite(n) && n > 0) return 1;
    if (attrKey === 'laser' && recipe.isLaser) return 1;
    return 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 2：浓缩转化读取（`recipe._condensed[attrKey] = { rank, mult, totalCondensed, lastRound }`）
// ─────────────────────────────────────────────────────────────────────────────

function condensedEntryOf(recipe, attrKey) {
    if (!isPlainObject(recipe) || !attrKey) return null;
    const bag = recipe._condensed;
    if (!isPlainObject(bag)) return null;
    const entry = bag[attrKey];
    if (!isPlainObject(entry)) return null;
    return entry;
}

/**
 * 读取某属性的浓缩态。
 * @returns {{ rank:number, mult:number, totalCondensed:number }}
 */
export function getCondensedState(recipe, attrKey) {
    const entry = condensedEntryOf(recipe, attrKey);
    if (!entry) return { rank: 0, mult: 1, totalCondensed: 0 };
    const rank = clampNum(Math.floor(nonNeg(entry.rank)), 0, 4);
    const tierMult = CONDENSATION_TIERS[rank]?.mult ?? 1;
    const storedMult = nonNeg(entry.mult);
    const mult = storedMult > 0 ? storedMult : tierMult;
    const totalCondensed = Math.floor(nonNeg(entry.totalCondensed));
    return { rank, mult: round4(mult), totalCondensed };
}

/** 某属性的浓缩倍率（未浓缩严格 1） */
export function getCondensedMultiplier(recipe, attrKey) {
    return getCondensedState(recipe, attrKey).mult;
}

/** 全部属性的浓缩阶总和（0..36），用于「百层印章」与整体强度评估 */
export function getCondensedTotalRank(recipe) {
    if (!isPlainObject(recipe)) return 0;
    let total = 0;
    for (const key of STACKABLE_ATTR_KEYS) total += getCondensedState(recipe, key).rank;
    return total;
}

/** 已浓缩属性条目列表（供 UI / 伤害计算复用） */
export function getCondensedEntries(recipe) {
    if (!isPlainObject(recipe)) return [];
    const list = [];
    for (const key of STACKABLE_ATTR_KEYS) {
        const state = getCondensedState(recipe, key);
        if (state.rank > 0) list.push({ attrKey: key, ...state });
    }
    return list;
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 3：五阶专精 / 五阶视觉
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 五阶专精档位：按 `1/10/25/50/100` 判定原始阶位，再叠加浓缩阶，封顶 Ⅴ（5）。
 * @param {number} stacks 属性层数
 * @param {number} condensedRank 浓缩阶 0..4
 * @returns {0|1|2|3|4|5}
 */
export function getAttrMasteryTier(stacks, condensedRank = 0) {
    const s = nonNeg(stacks);
    let rawTier = 0;
    for (const threshold of MASTERY_THRESHOLDS) {
        if (s >= threshold) rawTier += 1;
    }
    const cr = clampNum(Math.floor(nonNeg(condensedRank)), 0, 4);
    if (s <= 0 && cr <= 0) return 0;
    return clampNum(rawTier + cr, 1, 5);
}

/**
 * 五阶视觉档位（供 VFX 层直接消费）。
 * @returns {{ tier:number, intensity:number, scaleMult:number, ringLayers:number, hasOverdrive:boolean, badge:string }}
 */
export function getAttrVfxProfile(attrKey, stacks, condensedRank = 0) {
    const s = nonNeg(stacks);
    const cr = clampNum(Math.floor(nonNeg(condensedRank)), 0, 4);
    const tier = getAttrMasteryTier(s, cr);
    const badge = MASTERY_ROMAN[tier] || '';
    if (tier <= 0) {
        return { attrKey, tier: 0, intensity: 0, scaleMult: 1, ringLayers: 0, hasOverdrive: false, badge: '' };
    }
    const lower = tier >= 2 ? (MASTERY_THRESHOLDS[tier - 2] ?? 0) : 0;
    const upper = MASTERY_THRESHOLDS[Math.min(4, tier - 1)] ?? 100;
    const span = Math.max(1, upper - lower);
    const progress = clampNum((s - lower) / span, 0, 1);
    const intensity = clampNum(0.16 + 0.16 * (tier - 1) + 0.14 * progress, 0, 1);
    const scaleMult = round4(1 + 0.06 * (tier - 1) + 0.05 * cr);
    const ringLayers = tier >= 5 ? 3 : (tier >= 4 ? 2 : (tier >= 3 ? 1 : 0));
    return {
        attrKey,
        tier,
        intensity: round4(intensity),
        scaleMult,
        ringLayers,
        hasOverdrive: tier >= 5 || cr >= 3,
        badge,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 4：物理封顶拆分（散射 / 连射 / 穿透 / 弹跳）
// ─────────────────────────────────────────────────────────────────────────────

/** 溢层化能：超出物理上限的层数按对数折算为伤害倍率（永不爆炸） */
export function overflowDamageMult(overflowLayers, divisor = 6, perUnit = 0.35) {
    const o = nonNeg(overflowLayers);
    if (o <= 0) return 1;
    return round4(1 + nonNeg(perUnit) * Math.log1p(o / Math.max(0.0001, numOr(divisor, 6))));
}

/**
 * 散射物理拆分：8 副封顶（1 主 + 8 副 = 9 弹），扇角硬锁 ±52°。
 * @param {number} rawLayers 散射层数（2 层 = 1 整伤副弹）
 */
export function computeScatterSplit(rawLayers) {
    const raw = nonNeg(rawLayers);
    const copyCap = PHYSICAL_ATTR_CAPS.scatterCopies;
    const fullCopies = Math.min(copyCap, Math.floor(raw / 2));
    const halfCopies = Math.min(Math.max(0, copyCap - fullCopies), Math.round(raw % 2));
    const physicalCopies = fullCopies + halfCopies;
    const overflow = Math.max(0, raw - copyCap * 2);
    return {
        raw,
        physicalCopies,
        fullCopies,
        halfCopies,
        overflow,
        damageMult: overflowDamageMult(overflow, 6, 0.35),
        fanHalfRad: PHYSICAL_ATTR_CAPS.scatterFanHalfRad,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 5：百层缩放总剖面
// ─────────────────────────────────────────────────────────────────────────────

function condensedForKey(recipe, attrKey) {
    const state = getCondensedState(recipe, attrKey);
    return { rank: state.rank, mult: state.mult };
}

function elementProfile(recipe, attrKey) {
    const raw = readAttrLayers(recipe, attrKey);
    const condensed = condensedForKey(recipe, attrKey);
    // 与 damage_calc.calcElementalSoftLayer 同口径的凹形软上限（knee 6 / scale 8），此处独立实现以保持零依赖
    const effectiveLayers = raw <= 6 ? raw : round4(6 + 8 * Math.log1p((raw - 6) / 8));
    const tier = getAttrMasteryTier(raw, condensed.rank);
    return {
        raw,
        tier,
        effectiveLayers,
        condensedMult: condensed.mult,
        damageMult: round4(condensed.mult * (1 + 0.08 * Math.log1p(effectiveLayers))),
    };
}

/**
 * 计算一枚子弹的完整百层缩放剖面（纯函数）。
 * @param {object} recipe
 * @returns {{
 *   damage:{raw:number,condensedMult:number,damageMult:number},
 *   scatter:{raw:number,physicalCopies:number,fullCopies:number,halfCopies:number,overflow:number,damageMult:number,fanHalfRad:number},
 *   multicast:{rawExtra:number,actualTotalShots:number,actualExtraShots:number,delayStepFrames:number,overflow:number,damageMult:number},
 *   pierce:{raw:number,effectivePierces:number,overflow:number,escalationPerHit:number,decayReduction:number,damageMult:number},
 *   bounce:{raw:number,effectiveBounces:number,overflow:number,momentumPerBounce:number,damageMult:number},
 *   elements:{pyro:object,cryo:object,lightning:object,venom:object},
 *   specials:{laser:object,overcharge:object,echo:object},
 *   masteryTiers:object,
 *   condensedTotalRank:number
 * }}
 */
export function computeAttrScalingProfile(recipe = {}) {
    const r = isPlainObject(recipe) ? recipe : {};

    // ── 散射 ─────────────────────────────────────────────────────────────
    const scatterSplit = computeScatterSplit(readAttrLayers(r, 'scatter'));
    const scatterCondensed = condensedForKey(r, 'scatter');
    const scatter = {
        ...scatterSplit,
        damageMult: round4(scatterSplit.damageMult * scatterCondensed.mult),
        overflowLayers: scatterSplit.overflow,
        condensedMult: scatterCondensed.mult,
    };

    // ── 连射（multicast = 额外连射次数，单发 = 0） ────────────────────────
    const rawExtra = readAttrLayers(r, 'multicast');
    const shotCap = PHYSICAL_ATTR_CAPS.multicastShots;
    const actualTotalShots = Math.min(shotCap, 1 + rawExtra);
    const multicastOverflow = Math.max(0, 1 + rawExtra - shotCap);
    const multicastCondensed = condensedForKey(r, 'multicast');
    const multicast = {
        rawExtra,
        actualTotalShots,
        actualExtraShots: actualTotalShots - 1,
        delayStepFrames: Math.max(5, Math.min(20, Math.round(60 / Math.max(1, actualTotalShots)))),
        overflow: multicastOverflow,
        damageMult: round4(overflowDamageMult(multicastOverflow, 6, 0.35) * multicastCondensed.mult),
        condensedMult: multicastCondensed.mult,
    };

    // ── 穿透（封顶 10 次，超额转「越穿越痛」） ───────────────────────────
    const pierceRaw = readAttrLayers(r, 'pierce');
    const pierceOverflow = Math.max(0, pierceRaw - PHYSICAL_ATTR_CAPS.pierce);
    const pierceCondensed = condensedForKey(r, 'pierce');
    const pierce = {
        raw: pierceRaw,
        effectivePierces: Math.min(PHYSICAL_ATTR_CAPS.pierce, pierceRaw),
        overflow: pierceOverflow,
        escalationPerHit: pierceOverflow > 0 ? round4(0.06 * Math.log1p(pierceOverflow / 4)) : 0,
        decayReduction: round4(Math.min(0.6, 0.05 * pierceOverflow)),
        damageMult: round4(overflowDamageMult(pierceOverflow, 6, 0.30) * pierceCondensed.mult),
        condensedMult: pierceCondensed.mult,
    };

    // ── 弹跳（封顶 14 次，超额转「动能蓄力」） ───────────────────────────
    const bounceRaw = readAttrLayers(r, 'bounce');
    const bounceOverflow = Math.max(0, bounceRaw - PHYSICAL_ATTR_CAPS.bounce);
    const bounceCondensed = condensedForKey(r, 'bounce');
    const bounce = {
        raw: bounceRaw,
        effectiveBounces: Math.min(PHYSICAL_ATTR_CAPS.bounce, bounceRaw),
        overflow: bounceOverflow,
        momentumPerBounce: round4(0.03 + 0.01 * Math.min(10, bounceOverflow)),
        damageMult: round4(overflowDamageMult(bounceOverflow, 8, 0.25) * bounceCondensed.mult),
        condensedMult: bounceCondensed.mult,
    };

    // ── 元素（火/冰/电/毒）────────────────────────────────────────────────
    const elements = {
        pyro: elementProfile(r, 'pyro'),
        cryo: elementProfile(r, 'cryo'),
        lightning: elementProfile(r, 'lightning'),
        venom: elementProfile(r, 'venom'),
    };

    // ── 单层特殊属性（严格 0 | 1）────────────────────────────────────────
    const specialProfile = (key) => {
        const layers = readSingleLayerSpecial(r, key);
        const condensed = condensedForKey(r, key);
        return {
            raw: readAttrLayers(r, key),
            layers,
            active: layers > 0,
            condensedMult: condensed.mult,
            damageMult: round4(condensed.mult * (layers > 0 ? 1 : 0)),
        };
    };
    const specials = {
        laser: specialProfile('laser'),
        overcharge: specialProfile('overcharge'),
        echo: specialProfile('echo'),
    };

    // ── 伤害本体（`damage` 的浓缩倍率直接乘到基础伤害上）──────────────────
    const damageRaw = readAttrLayers(r, 'damage');
    const damageCondensed = condensedForKey(r, 'damage');
    const damage = {
        raw: damageRaw,
        tier: getAttrMasteryTier(damageRaw, damageCondensed.rank),
        condensedMult: damageCondensed.mult,
        damageMult: damageCondensed.mult,
    };

    // ── 五阶专精映射（供 VFX 一次读取）────────────────────────────────────
    const masteryTiers = {};
    for (const key of STACKABLE_ATTR_KEYS) {
        masteryTiers[key] = getAttrMasteryTier(readAttrLayers(r, key), condensedForKey(r, key).rank);
    }

    return {
        damage,
        scatter,
        multicast,
        pierce,
        bounce,
        elements,
        specials,
        masteryTiers,
        condensedTotalRank: getCondensedTotalRank(r),
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 6：弹体尺寸剖面（视觉半径 / 碰撞半径 / 散射缩放）
// ─────────────────────────────────────────────────────────────────────────────

function transcendentRankTotal(recipe) {
    const forms = recipe?._refine?.forms;
    if (!isPlainObject(forms)) return 0;
    let total = 0;
    for (const entry of Object.values(forms)) {
        const rank = Math.floor(nonNeg(entry?.rank ?? entry));
        total += clampNum(rank, 0, 3);
    }
    return total;
}

/** 散射副弹尺寸缩放：只由 `_scatterRole` 决定，绝不二次误缩 */
export function getScatterScale(recipe = {}, opts = {}) {
    const role = isPlainObject(recipe) ? recipe._scatterRole : '';
    if (role === 'main') return 1.0;
    if (role === 'full') return 0.90;
    if (role === 'half') return 0.66;
    if (opts && opts.isCopy) return 0.78;
    return 1.0;
}

/**
 * 弹体尺寸剖面：powerWeight 综合伤害/主专精/其余属性/浓缩阶/超凡阶。
 * @returns {{ powerWeight:number, visualRadius:number, collisionRadius:number, masteryTier:number, scatterScale:number }}
 */
export function computeProjectileSizeProfile(recipe = {}, opts = {}) {
    const r = isPlainObject(recipe) ? recipe : {};
    const layers = {};
    let primaryStacks = 0;
    for (const key of STACKABLE_ATTR_KEYS) {
        const value = readAttrLayers(r, key);
        layers[key] = value;
        if (value > primaryStacks) primaryStacks = value;
    }
    let otherStacks = 0;
    let strippedPrimary = false;
    for (const key of STACKABLE_ATTR_KEYS) {
        if (!strippedPrimary && layers[key] === primaryStacks && primaryStacks > 0) {
            strippedPrimary = true;
            continue;
        }
        otherStacks += layers[key];
    }

    const condensedTotalRank = getCondensedTotalRank(r);
    const powerWeight = round4(
        nonNeg(layers.damage)
        + primaryStacks * 0.8
        + otherStacks * 0.35
        + condensedTotalRank * 14
        + transcendentRankTotal(r) * 10
    );

    const visualRadius = round4(Math.min(16, 6.5 + 2.3 * Math.log1p(Math.max(0, powerWeight) / 6)));
    const collisionRadius = round4(Math.min(12.5, visualRadius));

    let masteryTier = 0;
    for (const key of STACKABLE_ATTR_KEYS) {
        const tier = getAttrMasteryTier(layers[key], condensedForKey(r, key).rank);
        if (tier > masteryTier) masteryTier = tier;
    }

    return {
        powerWeight,
        visualRadius,
        collisionRadius,
        masteryTier,
        scatterScale: getScatterScale(r, opts),
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 便捷聚合（UI / 战斗钩子共用）
// ─────────────────────────────────────────────────────────────────────────────

/** 单层特殊属性徽章数据（供 bullet_card / ammo_vault 特殊属性区渲染） */
export function getSingleLayerSpecialBadges(recipe) {
    const r = isPlainObject(recipe) ? recipe : {};
    const out = [];
    const meta = {
        laser: { icon: '🔦', label: '激光' },
        overcharge: { icon: '⚡', label: '超载' },
        echo: { icon: '🔁', label: '回响' },
        explosive: { icon: '💣', label: '爆炸' },
    };
    for (const key of SINGLE_LAYER_SPECIAL_ATTRS) {
        if (readSingleLayerSpecial(r, key) > 0) out.push({ key, ...meta[key] });
    }
    return out;
}

/** 浓缩转化徽章数据（形如 `浓缩Ⅱ ×1.7`），供卡片与工作台渲染 */
export function getCondensedBadges(recipe) {
    const labels = {
        damage: '伤害', bounce: '弹射', pierce: '穿透', scatter: '散射', multicast: '连射',
        pyro: '火焰', cryo: '冰霜', lightning: '闪电', venom: '毒素',
    };
    return getCondensedEntries(recipe).map(entry => ({
        ...entry,
        label: labels[entry.attrKey] || entry.attrKey,
        roman: CONDENSATION_TIERS[entry.rank]?.roman || '',
        text: `浓缩${CONDENSATION_TIERS[entry.rank]?.roman || ''} ×${entry.mult}`,
    }));
}

export const AttributeScaling = Object.freeze({
    SINGLE_LAYER_SPECIAL_ATTRS,
    SINGLE_LAYER_NUMERIC_SPECIALS,
    MASTERY_THRESHOLDS,
    STACKABLE_ATTR_KEYS,
    PHYSICAL_ATTR_CAPS,
    CONDENSATION_TIERS,
    clampSingleLayerSpecials,
    readAttrLayers,
    readSingleLayerSpecial,
    isSingleLayerSpecial,
    getCondensedState,
    getCondensedMultiplier,
    getCondensedTotalRank,
    getCondensedEntries,
    getAttrMasteryTier,
    getAttrVfxProfile,
    computeScatterSplit,
    overflowDamageMult,
    computeAttrScalingProfile,
    computeProjectileSizeProfile,
    getScatterScale,
    getSingleLayerSpecialBadges,
    getCondensedBadges,
});
