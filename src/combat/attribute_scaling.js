/**
 * src/combat/attribute_scaling.js — [Ver 17.2] 50 层阶梯注入 · 分阶专属强化 · 精炼专精词条 · 斐波那契毒伤 · 20%/层散射（单一事实源）
 *
 * 设计铁律：
 *  1) **纯函数 + 零依赖**：本文件不 import 任何模块（含 config / damage_calc / ammo_refinement），
 *     保证 `damage_calc` / `ammo_refinement` / `collision_shapes` / `projectile_recipe` / `plinko_fusion`
 *     与 UI 渲染层都能安全 import，永远不会形成循环依赖。
 *  2) **防 NaN / 防负数 / 防对象入参**：任何非有限值一律退化为安全默认（层数 0、倍率 1、半径基础值），
 *     绝不让 NaN 流进 `enemy.takeDamage` 或 CSS 尺寸。
 *  3) **单层特殊属性**：`laser / overcharge / echo` 为不可堆叠的特殊属性，任何时刻严格钳制到 `0 | 1`；
 *     `explosive` 为布尔型特殊属性，同样不参与层数累加。
 *  4) **50 层硬上限 + 阶梯注入**：0–9 层每层 1 点、10–19 层 2 点、20–34 层 3 点、35–49 层 5 点；
 *     达到 50 层后的原始注入全部沉积到 `_attrOverflow`，专供 `ammo_refinement` 转化为精炼词条。
 *  5) **五阶专精**：`1 / 10 / 20 / 35 / 50` 层 → 阶位 `Ⅰ..Ⅴ`（凡/精/极/宗/满）。
 *  6) **符文属性共鸣已取消**：所有非加层效果改由 `ATTR_TIER_PERKS` + `resolveBulletAttrPerks` 提供。
 *  7) **散射 20%/层**：5 层 = 1 枚满伤副弹，50 层 = 10 枚满伤副弹（1 主 + 10 副 = 11 弹），
 *     不足 5 层的余数生成 1 枚按 `0.56 + 0.34 * share` 缩放的 partial 副弹。
 */

// ─────────────────────────────────────────────────────────────────────────────
// 契约常量（不可变，供四个工位共同 import）
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_BULLET_ATTR_LAYERS = 50;

export const SINGLE_LAYER_SPECIAL_ATTRS = Object.freeze(['laser', 'overcharge', 'echo', 'explosive']);
export const SINGLE_LAYER_NUMERIC_SPECIALS = Object.freeze(['laser', 'overcharge', 'echo']);

/** [Ver 17.2] 五阶门槛：1–9 凡 / 10–19 精 / 20–34 极 / 35–49 宗 / 50 满阶 */
export const MASTERY_THRESHOLDS = Object.freeze([1, 10, 20, 35, 50]);
export const MASTERY_ROMAN = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ']);
export const MASTERY_TITLES = Object.freeze(['无', '凡阶', '精阶', '极阶', '宗阶', '满阶']);

export const STACKABLE_ATTR_KEYS = Object.freeze([
    'damage', 'bounce', 'pierce', 'scatter', 'multicast', 'pyro', 'cryo', 'lightning', 'venom',
]);

export const ELEMENTAL_ATTR_KEYS = Object.freeze(['pyro', 'cryo', 'lightning', 'venom']);

export const PHYSICAL_ATTR_CAPS = Object.freeze({
    scatterCopies: 10,
    scatterFanHalfRad: 0.9075,
    multicastShots: 12,
    pierce: 10,
    bounce: 14,
    echoTriggersPerShot: 3,
});

/** [Ver 17.2] 阶梯注入区间：当前层数落在 [minLayer, maxLayer) 时，升 1 层消耗 costPerLayer 点原始注入 */
export const ATTR_INJECTION_BANDS = Object.freeze([
    Object.freeze({ tier: 1, minLayer: 0, maxLayer: 10, costPerLayer: 1 }),
    Object.freeze({ tier: 2, minLayer: 10, maxLayer: 20, costPerLayer: 2 }),
    Object.freeze({ tier: 3, minLayer: 20, maxLayer: 35, costPerLayer: 3 }),
    Object.freeze({ tier: 4, minLayer: 35, maxLayer: 50, costPerLayer: 5 }),
]);

/**
 * Ⅰ–Ⅳ 阶精炼专精（门槛 / 消耗层 / 保留底线 / 词条等级）。
 * [Ver 17.2] `mult` 恒为 1：精炼不再提供纯数值倍率，改为 `ammo_refinement.REFINEMENT_MASTERY_AFFIXES` 的词条机制。
 */
export const CONDENSATION_TIERS = Object.freeze([
    Object.freeze({ rank: 0, roman: '', name: '未专精', threshold: 0, spend: 0, keepFloor: 0, mult: 1 }),
    Object.freeze({ rank: 1, roman: 'Ⅰ', name: '精炼专精', threshold: 10, spend: 4, keepFloor: 4, mult: 1 }),
    Object.freeze({ rank: 2, roman: 'Ⅱ', name: '极境专精', threshold: 20, spend: 8, keepFloor: 8, mult: 1 }),
    Object.freeze({ rank: 3, roman: 'Ⅲ', name: '宗师专精', threshold: 35, spend: 14, keepFloor: 14, mult: 1 }),
    Object.freeze({ rank: 4, roman: 'Ⅳ', name: '临界专精', threshold: 50, spend: 20, keepFloor: 20, mult: 1 }),
]);

/** [Ver 17.2] 剧毒斐波那契档位权重（每 5 层一档，覆盖 1..50 层） */
export const VENOM_FIB_BAND_WEIGHTS = Object.freeze([1, 1, 2, 3, 5, 8, 13, 21, 34, 55]);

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

function round3(n) {
    const v = numOr(n, 0);
    return Math.round(v * 1000) / 1000;
}

function isPlainObject(value) {
    return !!value && typeof value === 'object';
}

function ensureBag(recipe, key) {
    if (!isPlainObject(recipe[key])) recipe[key] = {};
    return recipe[key];
}

/** 读取任意可堆叠属性的层数（严格非负整数；boolean true 视为 1 层；不封顶，供 UI 展示原始值） */
export function readAttrLayers(recipe, attrKey) {
    if (!isPlainObject(recipe) || !attrKey) return 0;
    const raw = recipe[attrKey];
    if (raw === true) return 1;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 读取参与缩放计算的层数（统一钳制到 50 层硬上限） */
export function readCappedAttrLayers(recipe, attrKey) {
    return Math.min(MAX_BULLET_ATTR_LAYERS, readAttrLayers(recipe, attrKey));
}

/** 读取某属性的溢层沉积（达到 50 层后的原始注入，供精炼专精转化） */
export function readAttrOverflow(recipe, attrKey) {
    if (!isPlainObject(recipe) || !attrKey) return 0;
    const bag = recipe._attrOverflow;
    if (!isPlainObject(bag)) return 0;
    return Math.floor(nonNeg(bag[attrKey]));
}

/** 读取某属性的阶梯注入进度（0 .. costPerLayer-1） */
export function readAttrInjectionProgress(recipe, attrKey) {
    if (!isPlainObject(recipe) || !attrKey) return 0;
    const bag = recipe._attrInjectProgress;
    if (!isPlainObject(bag)) return 0;
    return Math.floor(nonNeg(bag[attrKey]));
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
// 契约 A：50 层上限 + 阶梯注入成本
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 当前层数升至下一层的原始注入成本。
 * @param {number} currentLayers
 * @returns {1|2|3|5|Infinity}
 */
export function getInjectionCostForNextLayer(currentLayers) {
    const layers = Math.floor(clampNum(currentLayers, 0, MAX_BULLET_ATTR_LAYERS));
    if (layers >= MAX_BULLET_ATTR_LAYERS) return Infinity;
    for (const band of ATTR_INJECTION_BANDS) {
        if (layers >= band.minLayer && layers < band.maxLayer) return band.costPerLayer;
    }
    return Infinity;
}

/** 当前层数所在的注入区间档位（1..4；满层返回 0） */
export function getInjectionBandTier(currentLayers) {
    const layers = Math.floor(clampNum(currentLayers, 0, MAX_BULLET_ATTR_LAYERS));
    for (const band of ATTR_INJECTION_BANDS) {
        if (layers >= band.minLayer && layers < band.maxLayer) return band.tier;
    }
    return 0;
}

/**
 * [Ver 17.2 契约 A] 向配方注入原始属性点，遵守 50 层上限与 1/2/3/5 阶梯成本。
 * - 可堆叠属性：按当前层所在区间扣点升层，余数进 `_attrInjectProgress[attrKey]`；
 *   达到 50 层后所有剩余原始注入沉积到 `_attrOverflow[attrKey]`（供精炼专精转化）。
 * - 单层特殊属性（laser/overcharge/echo/explosive）：钳制在 1，溢出的原始点友好折算为 `damage`（每点 +1，仍受 50 层上限约束）。
 * @param {object} recipe
 * @param {string} attrKey
 * @param {number} rawPoints 原始注入点数（非负，小数向下取整）
 * @returns {{ addedLayers:number, newLayers:number, progress:number, costForNext:number|string, overflowAdded:number, totalOverflow:number }}
 */
export function injectAttributeLayers(recipe, attrKey, rawPoints) {
    const empty = {
        addedLayers: 0, newLayers: 0, progress: 0, costForNext: 0, overflowAdded: 0, totalOverflow: 0,
    };
    if (!isPlainObject(recipe) || !attrKey) return empty;

    const key = String(attrKey);
    let points = Math.floor(nonNeg(rawPoints));

    // ── 单层特殊属性：钳制 0|1，溢层转 +damage ─────────────────────────────
    if (isSingleLayerSpecial(key)) {
        const before = readSingleLayerSpecial(recipe, key);
        let addedLayers = 0;
        if (before <= 0 && points > 0) {
            if (key === 'explosive') recipe.explosive = true;
            else recipe[key] = 1;
            if (key === 'laser') recipe.isLaser = true;
            addedLayers = 1;
            points -= 1;
        }
        let overflowAdded = 0;
        if (points > 0) {
            const damageLayers = Math.min(MAX_BULLET_ATTR_LAYERS, readAttrLayers(recipe, 'damage'));
            const room = Math.max(0, MAX_BULLET_ATTR_LAYERS - damageLayers);
            overflowAdded = Math.min(points, room);
            if (overflowAdded > 0) recipe.damage = damageLayers + overflowAdded;
        }
        return {
            addedLayers,
            newLayers: readSingleLayerSpecial(recipe, key),
            progress: 0,
            costForNext: Infinity,
            overflowAdded,
            totalOverflow: readAttrOverflow(recipe, key),
        };
    }

    // ── 可堆叠属性：阶梯成本 + 50 层封顶 ───────────────────────────────────
    let layers = Math.min(MAX_BULLET_ATTR_LAYERS, readAttrLayers(recipe, key));
    const progressBag = ensureBag(recipe, '_attrInjectProgress');
    const overflowBag = ensureBag(recipe, '_attrOverflow');

    const startCost = getInjectionCostForNextLayer(layers);
    let progress = Number.isFinite(startCost)
        ? Math.min(Math.floor(nonNeg(progressBag[key])), Math.max(0, startCost - 1))
        : 0;

    let addedLayers = 0;
    let overflowAdded = 0;

    while (points > 0) {
        const cost = getInjectionCostForNextLayer(layers);
        if (!Number.isFinite(cost)) {
            overflowAdded += points;
            points = 0;
            break;
        }
        const need = Math.max(1, cost - progress);
        if (points >= need) {
            points -= need;
            progress = 0;
            layers += 1;
            addedLayers += 1;
        } else {
            progress += points;
            points = 0;
        }
    }

    if (layers >= MAX_BULLET_ATTR_LAYERS) progress = 0;

    recipe[key] = layers;
    progressBag[key] = progress;
    if (overflowAdded > 0) {
        overflowBag[key] = Math.floor(nonNeg(overflowBag[key])) + overflowAdded;
    }

    return {
        addedLayers,
        newLayers: layers,
        progress,
        costForNext: getInjectionCostForNextLayer(layers),
        overflowAdded,
        totalOverflow: Math.floor(nonNeg(overflowBag[key])),
    };
}

/** 一次性读取某属性的注入状态（UI 展示「层数/50 + 阶梯进度」用） */
export function getInjectionStatus(recipe, attrKey) {
    const layers = readAttrLayers(recipe, attrKey);
    const capped = Math.min(MAX_BULLET_ATTR_LAYERS, layers);
    const costForNext = getInjectionCostForNextLayer(capped);
    return {
        attrKey,
        layers: capped,
        rawLayers: layers,
        maxLayers: MAX_BULLET_ATTR_LAYERS,
        progress: readAttrInjectionProgress(recipe, attrKey),
        costForNext,
        overflow: readAttrOverflow(recipe, attrKey),
        bandTier: getInjectionBandTier(capped),
        ratio: round4(capped / MAX_BULLET_ATTR_LAYERS),
        maxed: capped >= MAX_BULLET_ATTR_LAYERS,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 2：精炼专精读取（`recipe._condensed[attrKey] = { rank, mult, affixId, affixName, totalCondensed, lastRound }`）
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
 * 读取某属性的精炼专精态。
 * [Ver 17.2] `mult` 恒为 1（词条机制取代数值膨胀），`rank` 即词条等级 1..4。
 * @returns {{ rank:number, mult:number, totalCondensed:number, affixId:string, affixName:string }}
 */
export function getCondensedState(recipe, attrKey) {
    const entry = condensedEntryOf(recipe, attrKey);
    if (!entry) return { rank: 0, mult: 1, totalCondensed: 0, affixId: '', affixName: '' };
    const rank = clampNum(Math.floor(nonNeg(entry.rank)), 0, 4);
    const totalCondensed = Math.floor(nonNeg(entry.totalCondensed));
    return {
        rank,
        mult: 1,
        totalCondensed,
        affixId: typeof entry.affixId === 'string' ? entry.affixId : '',
        affixName: typeof entry.affixName === 'string' ? entry.affixName : '',
    };
}

/** 某属性的精炼专精倍率（[Ver 17.2] 恒为 1，保留接口防止旧调用断裂） */
export function getCondensedMultiplier(recipe, attrKey) {
    return getCondensedState(recipe, attrKey).mult;
}

/** 全部属性的专精等级总和（0..36），用于「百层印章」与整体强度评估 */
export function getCondensedTotalRank(recipe) {
    if (!isPlainObject(recipe)) return 0;
    let total = 0;
    for (const key of STACKABLE_ATTR_KEYS) total += getCondensedState(recipe, key).rank;
    return total;
}

/** 已专精属性条目列表（供 UI / 伤害计算复用） */
export function getCondensedEntries(recipe) {
    if (!isPlainObject(recipe)) return [];
    const list = [];
    for (const key of STACKABLE_ATTR_KEYS) {
        const state = getCondensedState(recipe, key);
        if (state.rank > 0) list.push({ attrKey: key, ...state });
    }
    return list;
}

/**
 * [Ver 17.2 契约 C 只读镜像] 读取子弹已觉醒的精炼专精词条。
 * 权威词条表在 `ammo_refinement.REFINEMENT_MASTERY_AFFIXES`；本函数零依赖地读取落盘结果
 * `recipe._refinementMastery[attrKey]`（旧存档仅有 `_condensed.rank` 时退回只读等级、params 为空）。
 * @param {object} recipe
 * @returns {{pyro:object,cryo:object,lightning:object,venom:object,bounce:object,pierce:object,scatter:object,multicast:object,damage:object,list:Array}}
 */
export function resolveBulletRefinementAffixes(recipe) {
    const r = isPlainObject(recipe) ? recipe : {};
    const masteryBag = isPlainObject(r._refinementMastery) ? r._refinementMastery : {};
    const out = {};
    const list = [];
    for (const key of STACKABLE_ATTR_KEYS) {
        const state = getCondensedState(r, key);
        const mastery = isPlainObject(masteryBag[key]) ? masteryBag[key] : null;
        const level = clampNum(
            mastery ? Math.floor(nonNeg(mastery.level)) : state.rank,
            0,
            4
        );
        const entry = {
            attrKey: key,
            level,
            affixId: (mastery && typeof mastery.affixId === 'string' ? mastery.affixId : '') || state.affixId,
            affixName: (mastery && typeof mastery.affixName === 'string' ? mastery.affixName : '') || state.affixName,
            desc: mastery && typeof mastery.desc === 'string' ? mastery.desc : '',
            params: mastery && isPlainObject(mastery.params) ? { ...mastery.params } : {},
            totalSpent: Math.floor(nonNeg(mastery?.totalSpent ?? state.totalCondensed)),
        };
        out[key] = entry;
        if (level > 0) list.push(entry);
    }
    out.list = list;
    return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 3：五阶专精 / 五阶视觉
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 五阶专精档位：按 `1/10/20/35/50` 判定层数阶位，精炼专精等级保证至少 `1 + rank` 阶，封顶 Ⅴ（5）。
 * 由于门槛与专精门槛同源，正常情况下不会出现虚高（Ⅳ 级专精本身就需要 50 层）。
 * @param {number} stacks 属性层数
 * @param {number} condensedRank 精炼专精等级 0..4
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
    const affixTier = cr > 0 ? 1 + cr : 0;
    return clampNum(Math.max(rawTier, affixTier), 1, 5);
}

/**
 * 五阶视觉档位（供 VFX 层直接消费）。
 * @returns {{ tier:number, intensity:number, scaleMult:number, ringLayers:number, hasOverdrive:boolean, badge:string }}
 */
export function getAttrVfxProfile(attrKey, stacks, condensedRank = 0) {
    // @perf-impact: 只由实际层数开启外围效果。浓缩等级保留在专精徽章，不能提前点亮满阶。
    const s = Math.min(MAX_BULLET_ATTR_LAYERS, Math.floor(nonNeg(stacks)));
    const tier = getAttrMasteryTier(s);
    const badge = MASTERY_ROMAN[getAttrMasteryTier(s, condensedRank)] || '';
    const lower = MASTERY_THRESHOLDS[tier - 1] ?? 0;
    const upper = MASTERY_THRESHOLDS[tier] ?? MAX_BULLET_ATTR_LAYERS;
    const progress = (s - lower) / Math.max(1, upper - lower);
    const intensity = tier ? 0.08 + 0.12 * (tier - 1 + progress) : 0;
    const scaleMult = tier < 2 ? 1 : round4(1 + 0.07 * (tier - 1 + progress));
    const ringLayers = tier >= 5 ? 2 : Number(tier >= 3);
    return {
        attrKey,
        tier,
        intensity: round4(intensity),
        scaleMult,
        ringLayers,
        hasOverdrive: tier >= 5,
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
 * [Ver 17.2 契约 E] 散射物理拆分：20%/层。
 * 5 层 = 1 枚满伤（100% 继承）副弹；余数通常生成 1 枚 partial。
 * 恰好 2 层时，40% 均分成同时出膛的左右两枚 20%。
 * 50 层 = 10 枚满副弹（总 11 弹），扇角硬锁 ±52°（0.9075 rad）。
 * @param {number} rawLayers 散射层数（钳制 0..50）
 */
export function computeScatterSplit(rawLayers) {
    const layers = Math.floor(clampNum(rawLayers, 0, MAX_BULLET_ATTR_LAYERS));
    const full = Math.floor(layers / 5);
    const partialLayers = layers % 5;
    const symmetricPair = layers === 2;
    const partialCount = symmetricPair ? 2 : Number(partialLayers > 0);
    const partialShare = partialCount ? (partialLayers * 20) / (100 * partialCount) : 0;
    const totalChildren = full + partialCount;
    const partialScale = partialCount ? round3(0.56 + 0.34 * partialShare) : 0;
    return {
        layers,
        full,
        partialCount,
        partialLayers,
        partialShare,
        partialScale,
        symmetricPair,
        half: partialCount,
        physicalCopies: totalChildren,
        totalShots: totalChildren + 1,
        overflow: 0,
        condensedDamageMult: 1,
        fanHalfAngleRad: PHYSICAL_ATTR_CAPS.scatterFanHalfRad,
        isOverdriven: partialCount > 0,
        // ── 17.1 兼容别名（旧调用方仍可按原字段读取）──
        raw: nonNeg(rawLayers),
        fullCopies: full,
        halfCopies: partialCount,
        damageMult: 1,
        fanHalfRad: PHYSICAL_ATTR_CAPS.scatterFanHalfRad,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 D：剧毒斐波那契折算伤害 + 按伤害值每回合衰减
// ─────────────────────────────────────────────────────────────────────────────

/**
 * [Ver 17.2 契约 D] 剧毒层数 → 单次命中叠加的毒伤值。
 * 每 5 层一档权重 `[1,1,2,3,5,8,13,21,34,55]`：整档取 `5 × 权重`，余数取 `余数 × 当前档权重`。
 * 校验值：1→1, 5→5, 10→10, 15→20, 20→35, 25→60, 30→100, 35→165, 40→270, 45→440, 50→715。
 * @param {number} layers
 * @returns {number}
 */
export function calcVenomFibonacciDamage(layers) {
    const total = Math.floor(clampNum(layers, 0, MAX_BULLET_ATTR_LAYERS));
    if (total <= 0) return 0;
    const fullBands = Math.floor(total / 5);
    let damage = 0;
    for (let i = 0; i < fullBands; i += 1) {
        damage += 5 * (VENOM_FIB_BAND_WEIGHTS[i] ?? VENOM_FIB_BAND_WEIGHTS[VENOM_FIB_BAND_WEIGHTS.length - 1]);
    }
    const remainder = total % 5;
    if (remainder > 0) {
        const weight = VENOM_FIB_BAND_WEIGHTS[Math.min(VENOM_FIB_BAND_WEIGHTS.length - 1, fullBands)] ?? 1;
        damage += remainder * weight;
    }
    return Math.floor(damage);
}

/**
 * [Ver 17.2 契约 D] 每回合按**伤害数值**衰减（默认 25%，可被词条减免到 5%）。
 * `next = floor(dmg × (1 - 0.25 × (1 - clamp(decayReduction, 0, 0.8))))`；
 * 若 `dmg > 0 && next === dmg` 则至少 `-1`，底线 0。
 * @param {number} currentVenomDamage
 * @param {number} decayReduction 0..0.8
 * @returns {number}
 */
export function calcVenomTurnDecay(currentVenomDamage, decayReduction = 0) {
    const dmg = Math.floor(nonNeg(currentVenomDamage));
    if (dmg <= 0) return 0;
    const reduction = clampNum(decayReduction, 0, 0.8);
    let next = Math.floor(dmg * (1 - 0.25 * (1 - reduction)));
    if (next === dmg) next = dmg - 1;
    return Math.max(0, next);
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 B：属性分阶专属强化（替代已取消的符文属性共鸣）
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 9 属性 × 4 档（tier2/3/4/apex=5）专属强化表。
 * 每一档给出**该档位下的完整数值集合**（不是增量），消费方取当前最高档即可。
 */
export const ATTR_TIER_PERKS = Object.freeze({
    pyro: Object.freeze([
        Object.freeze({ tier: 2, name: '余烬引燃', desc: '燃烧温度门槛降至 34，命中必留余烬', burnTempThreshold: 34, pyroMultiplier: 1, explodeThreshold: 200, apexSplashRatio: 0 }),
        Object.freeze({ tier: 3, name: '温压攀升', desc: '燃烧门槛降至 30，火焰持续更久', burnTempThreshold: 30, pyroMultiplier: 1, explodeThreshold: 200, apexSplashRatio: 0 }),
        Object.freeze({ tier: 4, name: '炽焰增幅', desc: '火焰伤害 ×1.2，燃烧门槛归零', burnTempThreshold: 0, pyroMultiplier: 1.2, explodeThreshold: 200, apexSplashRatio: 0 }),
        Object.freeze({ tier: 5, name: '白炽临界', desc: '火焰伤害 ×1.5，爆燃门槛 100，附带 35% 溅射', burnTempThreshold: 0, pyroMultiplier: 1.5, explodeThreshold: 100, apexSplashRatio: 0.35 }),
    ]),
    cryo: Object.freeze([
        Object.freeze({ tier: 2, name: '初霜附体', desc: '冻结温度门槛降至 -80', freezeTempThreshold: -80, cryoMultiplier: 1, frozenDmgAmp: 0, apexShatterBonus: 0 }),
        Object.freeze({ tier: 3, name: '深寒侵蚀', desc: '冻结温度门槛降至 -60', freezeTempThreshold: -60, cryoMultiplier: 1, frozenDmgAmp: 0, apexShatterBonus: 0 }),
        Object.freeze({ tier: 4, name: '极冻晶化', desc: '冰霜伤害 ×1.2，冻结门槛 -40', freezeTempThreshold: -40, cryoMultiplier: 1.2, frozenDmgAmp: 0, apexShatterBonus: 0 }),
        Object.freeze({ tier: 5, name: '绝对零域', desc: '冰霜伤害 ×1.5，冻结门槛 -20，冻结目标受伤 +30%，碎冰追加 15%', freezeTempThreshold: -20, cryoMultiplier: 1.5, frozenDmgAmp: 0.3, apexShatterBonus: 0.15 }),
    ]),
    lightning: Object.freeze([
        Object.freeze({ tier: 2, name: '感电传导', desc: '连锁几率 +15%', chainChanceBonus: 0, lightningMultiplier: 1, chainDecayReduction: 0, apexSingleEchoArc: false }),
        Object.freeze({ tier: 3, name: '电弧跃迁', desc: '连锁几率 +30%', chainChanceBonus: 0.15, lightningMultiplier: 1, chainDecayReduction: 0, apexSingleEchoArc: false }),
        Object.freeze({ tier: 4, name: '雷暴共振', desc: '连锁几率 +30%，闪电伤害 ×1.2', chainChanceBonus: 0.3, lightningMultiplier: 1.2, chainDecayReduction: 0, apexSingleEchoArc: false }),
        Object.freeze({ tier: 5, name: '万雷归一', desc: '连锁几率 +50%，闪电伤害 ×1.5，连锁衰减 -20%，单体额外 1 道回响电弧', chainChanceBonus: 0.5, lightningMultiplier: 1.5, chainDecayReduction: 0.2, apexSingleEchoArc: true }),
    ]),
    bounce: Object.freeze([
        Object.freeze({ tier: 2, name: '弹性增幅', desc: '弹射伤害 +15%', bounceDmgBonus: 0, bounceDecayReduction: 0, noBounceDecay: false, apexShockwaveEvery3: false }),
        Object.freeze({ tier: 3, name: '谐振弹道', desc: '弹射伤害 +30%', bounceDmgBonus: 0.15, bounceDecayReduction: 0, noBounceDecay: false, apexShockwaveEvery3: false }),
        Object.freeze({ tier: 4, name: '无损回弹', desc: '弹射伤害 +30%，弹射衰减 -50% 且不再衰减', bounceDmgBonus: 0.3, bounceDecayReduction: 0.5, noBounceDecay: true, apexShockwaveEvery3: false }),
        Object.freeze({ tier: 5, name: '冲击共振', desc: '弹射伤害 +50%，完全无衰减，每 3 次弹射释放冲击波', bounceDmgBonus: 0.5, bounceDecayReduction: 1, noBounceDecay: true, apexShockwaveEvery3: true }),
    ]),
    pierce: Object.freeze([
        Object.freeze({ tier: 2, name: '破甲穿刺', desc: '穿透伤害 +15%', pierceDmgBonus: 0, pierceDecayReduction: 0, apexEscalationPerHit: 0 }),
        Object.freeze({ tier: 3, name: '贯穿之势', desc: '穿透伤害 +30%', pierceDmgBonus: 0.15, pierceDecayReduction: 0, apexEscalationPerHit: 0 }),
        Object.freeze({ tier: 4, name: '裂甲深穿', desc: '穿透伤害 +30%，穿透衰减 -20%', pierceDmgBonus: 0.3, pierceDecayReduction: 0.2, apexEscalationPerHit: 0 }),
        Object.freeze({ tier: 5, name: '绝对穿透', desc: '穿透伤害 +50%，衰减 -40%，每次穿透额外 +12% 伤害', pierceDmgBonus: 0.5, pierceDecayReduction: 0.4, apexEscalationPerHit: 0.12 }),
    ]),
    scatter: Object.freeze([
        Object.freeze({ tier: 2, name: '扩散展开', desc: '散射角收束 15%', scatterAngleReduction: 0, scatterMultiplier: 1, apexSplashRatio: 0 }),
        Object.freeze({ tier: 3, name: '集束散射', desc: '散射角收束 15%，弹道更集中', scatterAngleReduction: 0.15, scatterMultiplier: 1, apexSplashRatio: 0 }),
        Object.freeze({ tier: 4, name: '星簇展开', desc: '散射角收束 20%，散射伤害 ×1.2', scatterAngleReduction: 0.2, scatterMultiplier: 1.2, apexSplashRatio: 0 }),
        Object.freeze({ tier: 5, name: '星爆临界', desc: '散射角收束 30%，散射伤害 ×1.5，副弹 15% 溅射', scatterAngleReduction: 0.3, scatterMultiplier: 1.5, apexSplashRatio: 0.15 }),
    ]),
    venom: Object.freeze([
        Object.freeze({ tier: 2, name: '蚀毒附伤', desc: '剧毒持续伤害 ×1.2', dotMultiplier: 1, ignoreShield: false, apexContagionRatio: 0 }),
        Object.freeze({ tier: 3, name: '剧毒蔓延', desc: '剧毒持续伤害 ×1.2', dotMultiplier: 1.2, ignoreShield: false, apexContagionRatio: 0 }),
        Object.freeze({ tier: 4, name: '蚀脉穿盾', desc: '剧毒持续伤害 ×1.4，无视护盾', dotMultiplier: 1.4, ignoreShield: true, apexContagionRatio: 0 }),
        Object.freeze({ tier: 5, name: '瘟毒扩散', desc: '剧毒持续伤害 ×1.7，无视护盾，死亡时 50% 毒伤传染', dotMultiplier: 1.7, ignoreShield: true, apexContagionRatio: 0.5 }),
    ]),
    damage: Object.freeze([
        Object.freeze({ tier: 2, name: '精准打击', desc: '暴击率 +0%', critChanceBonus: 0, highHpBonus: 0, critDmgBonus: 0, shieldIgnoreRatio: 0, apexCurrentHpPct: 0 }),
        Object.freeze({ tier: 3, name: '弱点洞悉', desc: '暴击率 +10%', critChanceBonus: 0.1, highHpBonus: 0, critDmgBonus: 0, shieldIgnoreRatio: 0, apexCurrentHpPct: 0 }),
        Object.freeze({ tier: 4, name: '处决重击', desc: '暴击率 +10%，对高血量目标伤害 +20%', critChanceBonus: 0.1, highHpBonus: 0.2, critDmgBonus: 0, shieldIgnoreRatio: 0, apexCurrentHpPct: 0 }),
        Object.freeze({ tier: 5, name: '绝对压制', desc: '暴击率 +15%，高血量 +20%，暴击伤害 +35%，无视 20% 护盾，附 2% 当前生命伤害', critChanceBonus: 0.15, highHpBonus: 0.2, critDmgBonus: 0.35, shieldIgnoreRatio: 0.2, apexCurrentHpPct: 0.02 }),
    ]),
    multicast: Object.freeze([
        Object.freeze({ tier: 2, name: '连射加速', desc: '连射间隔 ×1.0', intervalScale: 1, lateBurstBonus: 0, apexFinisherShot: false }),
        Object.freeze({ tier: 3, name: '弹幕压制', desc: '连射间隔 ×0.80', intervalScale: 0.8, lateBurstBonus: 0, apexFinisherShot: false }),
        Object.freeze({ tier: 4, name: '弹雨倾泻', desc: '连射间隔 ×0.65，末段伤害 +15%', intervalScale: 0.65, lateBurstBonus: 0.15, apexFinisherShot: false }),
        Object.freeze({ tier: 5, name: '终曲齐射', desc: '连射间隔 ×0.55，末段伤害 +40%，追加终结射击', intervalScale: 0.55, lateBurstBonus: 0.4, apexFinisherShot: true }),
    ]),
});

/** 词条属性顺序（与 UI 展示顺序一致） */
export const PERK_ATTR_KEYS = Object.freeze([
    'pyro', 'cryo', 'lightning', 'bounce', 'pierce', 'scatter', 'venom', 'damage', 'multicast',
]);

/** 各属性 0 档基线（未解锁任何分阶强化时的安全数值） */
export const ATTR_TIER_PERK_BASELINE = Object.freeze({
    pyro: Object.freeze({ burnTempThreshold: 40, pyroMultiplier: 1, explodeThreshold: 220, apexSplashRatio: 0 }),
    cryo: Object.freeze({ freezeTempThreshold: -100, cryoMultiplier: 1, frozenDmgAmp: 0, apexShatterBonus: 0 }),
    lightning: Object.freeze({ chainChanceBonus: 0, lightningMultiplier: 1, chainDecayReduction: 0, apexSingleEchoArc: false }),
    bounce: Object.freeze({ bounceDmgBonus: 0, bounceDecayReduction: 0, noBounceDecay: false, apexShockwaveEvery3: false }),
    pierce: Object.freeze({ pierceDmgBonus: 0, pierceDecayReduction: 0, apexEscalationPerHit: 0 }),
    scatter: Object.freeze({ scatterAngleReduction: 0, scatterMultiplier: 1, apexSplashRatio: 0 }),
    venom: Object.freeze({ dotMultiplier: 1, ignoreShield: false, apexContagionRatio: 0 }),
    damage: Object.freeze({ critChanceBonus: 0, highHpBonus: 0, critDmgBonus: 0, shieldIgnoreRatio: 0, apexCurrentHpPct: 0 }),
    multicast: Object.freeze({ intervalScale: 1, lateBurstBonus: 0, apexFinisherShot: false }),
});

/** 层数 → 分阶档位（0 / 2 / 3 / 4 / 5；一档即 1–9 层，无专属强化） */
export function getPerkTierForLayers(layers) {
    const s = nonNeg(layers);
    if (s >= 50) return 5;
    if (s >= 35) return 4;
    if (s >= 20) return 3;
    if (s >= 10) return 2;
    return 0;
}

function perkEntryFor(attrKey, tier) {
    const table = ATTR_TIER_PERKS[attrKey];
    if (!Array.isArray(table) || tier < 2) return null;
    return table.find(entry => entry.tier === tier) || null;
}

/** 战役弹药的实际层数和已解锁的分阶分开记账，专精扣层前先保留峰值。 */
export function recordAttrPeakLayers(recipe, game, previousRecipe = recipe) {
    if ((game?.campaignMode || game?.saveData?.campaignMode) !== 'campaign_100f' || !isPlainObject(recipe)) return;
    const peaks = { ...recipe._attrPeakLayers };
    for (const key of PERK_ATTR_KEYS) {
        const peak = Math.max(
            readCappedAttrLayers(recipe, key),
            readCappedAttrLayers(previousRecipe, key),
            readCappedAttrLayers(previousRecipe?._attrPeakLayers, key),
            readCappedAttrLayers(peaks, key),
        );
        if (peak > 0) peaks[key] = peak;
    }
    recipe._attrPeakLayers = peaks;
}

/**
 * [Ver 17.2 契约 B] 解析一枚子弹已解锁的属性分阶专属强化。
 * @param {object} recipe
 * @returns {{pyro:object,cryo:object,lightning:object,bounce:object,pierce:object,scatter:object,venom:object,damage:object,multicast:object,unlockedList:Array}}
 */
export function resolveBulletAttrPerks(recipe) {
    const r = isPlainObject(recipe) ? recipe : {};
    const out = {};
    const unlockedList = [];
    for (const key of PERK_ATTR_KEYS) {
        const layers = readCappedAttrLayers(r, key);
        const peakLayers = readCappedAttrLayers(r._attrPeakLayers, key);
        const tier = getPerkTierForLayers(Math.max(layers, peakLayers));
        const baseline = ATTR_TIER_PERK_BASELINE[key] || {};
        const entry = perkEntryFor(key, tier);
        if (tier >= 2 && entry) {
            out[key] = { tier, name: entry.name, desc: entry.desc, ...baseline, ...entry };
            unlockedList.push({ attrKey: key, tier, name: entry.name, desc: entry.desc });
        } else {
            out[key] = { tier: 0, name: '', desc: '', ...baseline };
        }
    }
    out.unlockedList = unlockedList;
    return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// 契约 5：50 层缩放总剖面
// ─────────────────────────────────────────────────────────────────────────────

function condensedForKey(recipe, attrKey) {
    const state = getCondensedState(recipe, attrKey);
    return { rank: state.rank, mult: state.mult };
}

function elementProfile(recipe, attrKey) {
    const raw = readCappedAttrLayers(recipe, attrKey);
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
 * 计算一枚子弹的完整 50 层缩放剖面（纯函数）。
 * @param {object} recipe
 */
export function computeAttrScalingProfile(recipe = {}) {
    const r = isPlainObject(recipe) ? recipe : {};

    // ── 散射（20%/层，10 满副弹封顶）───────────────────────────────────────
    const scatterSplit = computeScatterSplit(readCappedAttrLayers(r, 'scatter'));
    const scatterCondensed = condensedForKey(r, 'scatter');
    const scatter = {
        ...scatterSplit,
        damageMult: 1,
        overflowLayers: 0,
        condensedMult: scatterCondensed.mult,
    };

    // ── 连射（multicast = 额外连射次数，单发 = 0） ────────────────────────
    const rawExtra = readCappedAttrLayers(r, 'multicast');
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
    const pierceRaw = readCappedAttrLayers(r, 'pierce');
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
    const bounceRaw = readCappedAttrLayers(r, 'bounce');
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

    // ── 伤害本体（[Ver 17.2] 无浓缩倍率，收益来自分阶强化与词条）────────────
    const damageRaw = readCappedAttrLayers(r, 'damage');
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
        masteryTiers[key] = getAttrMasteryTier(readCappedAttrLayers(r, key), condensedForKey(r, key).rank);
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
        perks: resolveBulletAttrPerks(r),
        condensedTotalRank: getCondensedTotalRank(r),
        maxLayers: MAX_BULLET_ATTR_LAYERS,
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

/**
 * 散射副弹尺寸缩放：`main` 1.0 / `full` 0.90 / `partial`、`half` = `0.56 + 0.34 * share`。
 * share 优先取 `opts.partialShare`，其次 `recipe._scatterInheritRatio`，默认 0.4。
 */
export function getScatterScale(recipe = {}, opts = {}) {
    const r = isPlainObject(recipe) ? recipe : {};
    const o = isPlainObject(opts) ? opts : {};
    const role = r._scatterRole || o.scatterRole || '';
    if (role === 'main') return 1.0;
    if (role === 'full') return clampNum(numOr(o.fullScale, 0.9), 0.5, 1);
    if (role === 'partial' || role === 'half') {
        const share = clampNum(numOr(o.partialShare, numOr(r._scatterInheritRatio, 0.4)), 0, 1);
        return round4(0.56 + 0.34 * share);
    }
    if (o.isCopy) return 0.78;
    return 1.0;
}

/** 尺寸曲线基准：1 层等效功率 → 5.8px，50 层满功率 → 11.5px */
const POWER_DIVISOR = 8;
const POWER_FLOOR = 1;
const SIZE_SPAN = Math.log1p(MAX_BULLET_ATTR_LAYERS / POWER_DIVISOR) - Math.log1p(POWER_FLOOR / POWER_DIVISOR);

/**
 * 弹体尺寸剖面：powerWeight 按最高层及其余层数计算，伤害不重复计权。
 * 1..50 层平滑跨越 6.8px → 15.5px（视觉软顶 16px，物理碰撞顶 12.5px）。
 * @returns {{ powerWeight:number, visualRadius:number, collisionRadius:number, masteryTier:number, scatterScale:number }}
 */
export function computeProjectileSizeProfile(recipe = {}, opts = {}) {
    const r = isPlainObject(recipe) ? recipe : {};
    const layers = {};
    let primaryStacks = 0;
    for (const key of STACKABLE_ATTR_KEYS) {
        const value = readCappedAttrLayers(r, key);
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
    // 形态与浓缩合计至多折算一层，空配方即使带多个形态也保持基础尺寸。
    const rankBonus = Math.min(1, condensedTotalRank * 0.15 + transcendentRankTotal(r) * 0.25);
    const powerWeight = round4(primaryStacks + otherStacks * 0.35 + rankBonus);

    const norm = SIZE_SPAN > 0
        ? clampNum((Math.log1p(Math.max(0, powerWeight) / POWER_DIVISOR) - Math.log1p(POWER_FLOOR / POWER_DIVISOR)) / SIZE_SPAN, 0, 1)
        : 0;
    const visualRadius = round4(Math.min(11.5, 5.8 + 5.7 * norm));
    const collisionRadius = round4(Math.min(10, visualRadius));

    let masteryTier = 0;
    for (const key of STACKABLE_ATTR_KEYS) {
        const tier = getAttrMasteryTier(layers[key], condensedForKey(r, key).rank);
        if (tier > masteryTier) masteryTier = tier;
    }

    return {
        primaryStacks,
        powerWeight,
        visualRadius,
        collisionRadius,
        masteryTier,
        scatterScale: getScatterScale(r, opts),
        maxLayers: MAX_BULLET_ATTR_LAYERS,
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

/**
 * 精炼专精徽章数据（形如 `🔥 余烬熔痕 Lv.2`）。
 * 词条名由 `ammo_refinement` 写入 `_condensed[attrKey].affixName`；缺失时退回「专精Ⅱ」。
 */
export function getCondensedBadges(recipe) {
    const labels = {
        damage: '伤害', bounce: '弹射', pierce: '穿透', scatter: '散射', multicast: '连射',
        pyro: '火焰', cryo: '冰霜', lightning: '闪电', venom: '毒素',
    };
    return getCondensedEntries(recipe).map(entry => {
        const label = labels[entry.attrKey] || entry.attrKey;
        const roman = MASTERY_ROMAN[entry.rank] || '';
        const affixName = entry.affixName || '';
        return {
            ...entry,
            label,
            roman,
            affixName,
            text: affixName ? `${label}·${affixName} Lv.${entry.rank}` : `专精${roman}`,
        };
    });
}

export const AttributeScaling = Object.freeze({
    MAX_BULLET_ATTR_LAYERS,
    SINGLE_LAYER_SPECIAL_ATTRS,
    SINGLE_LAYER_NUMERIC_SPECIALS,
    MASTERY_THRESHOLDS,
    MASTERY_ROMAN,
    MASTERY_TITLES,
    STACKABLE_ATTR_KEYS,
    ELEMENTAL_ATTR_KEYS,
    PHYSICAL_ATTR_CAPS,
    ATTR_INJECTION_BANDS,
    CONDENSATION_TIERS,
    VENOM_FIB_BAND_WEIGHTS,
    ATTR_TIER_PERKS,
    ATTR_TIER_PERK_BASELINE,
    PERK_ATTR_KEYS,
    clampSingleLayerSpecials,
    readAttrLayers,
    readCappedAttrLayers,
    readAttrOverflow,
    readAttrInjectionProgress,
    readSingleLayerSpecial,
    isSingleLayerSpecial,
    getInjectionCostForNextLayer,
    getInjectionBandTier,
    getInjectionStatus,
    injectAttributeLayers,
    getCondensedState,
    getCondensedMultiplier,
    getCondensedTotalRank,
    getCondensedEntries,
    resolveBulletRefinementAffixes,
    getAttrMasteryTier,
    getAttrVfxProfile,
    getPerkTierForLayers,
    resolveBulletAttrPerks,
    computeScatterSplit,
    overflowDamageMult,
    calcVenomFibonacciDamage,
    calcVenomTurnDecay,
    computeAttrScalingProfile,
    computeProjectileSizeProfile,
    getScatterScale,
    getSingleLayerSpecialBadges,
    getCondensedBadges,
});
