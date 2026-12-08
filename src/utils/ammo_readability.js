import { CONFIG } from '../config.js';
// [Ver 17.2] 五阶阀值 / 散射拆分 / 精炼词条唯一事实源（引擎未上线时本文件内同源兼底）
import * as AttrScaling from '../combat/attribute_scaling.js';

const ATTR_LAYER_CAP_172 = 50;
const MASTERY_STOPS_172 = Object.freeze([1, 10, 20, 35, 50]);

const SIGNAL_KEYS = [
    'pyro', 'cryo', 'lightning', 'laser', 'pierce', 'bounce', 'scatter',
    'wind', 'flying_sword', 'resonance', 'venom', 'overcharge', 'echo'
];

export const MULTICAST_RULE_EXPLAINER = '普通单发不算连射（连射=0）；通过钉盘连射槽、充能满格或倍率熔炉获得的每 +1 层连射额外追加 1 发（总发数 = 1 + 连射层数）。';

export const REFINE_RANK_ROMAN = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ']);

export const REFINE_FORM_ORDER = Object.freeze([
    'wind', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism'
]);

/**
 * [Ver 13.1] 8 大独立超凡精炼形态元数据（仅存于 recipe._refine.forms，绝不混入常规属性累加或锁连射）
 */
export const REFINE_FORM_META = Object.freeze({
    wind:       Object.freeze({ key: 'wind',       name: '疾风',     short: '疾风', icon: '🌪️', color: '#5eead4', source: 'bounce',    desc: '弹射超凡：锚点落地即爆、蝴蝶网格聚怪减速与高阶风暴风道' }),
    sword:      Object.freeze({ key: 'sword',      name: '飞剑',     short: '飞剑', icon: '⚔️', color: '#bae6fd', source: 'pierce',    desc: '穿透超凡：分化索敌子剑、穿透留剑墙与 3 剑痕万剑归宗' }),
    cluster:    Object.freeze({ key: 'cluster',    name: '集束星雨', short: '星雨', icon: '☄️', color: '#fbbf24', source: 'scatter',   desc: '散射超凡：命中二段裂变子破片、磁吸弹幕与最密列陨星雨' }),
    solar:      Object.freeze({ key: 'solar',      name: '熔核',     short: '熔核', icon: '🌋', color: '#fdba74', source: 'pyro',      desc: '火焰超凡：灼烧焦土格、过热击杀十字火环与破盾热浪' }),
    permafrost: Object.freeze({ key: 'permafrost', name: '冰棺',     short: '冰棺', icon: '🧊', color: '#67e8f9', source: 'cryo',      desc: '冰霜超凡：低温邻格冻溅、冻结击杀生成冰棱路障与极寒斩杀' }),
    tesla:      Object.freeze({ key: 'tesla',      name: '磁暴',     short: '磁暴', icon: '🌩️', color: '#fde047', source: 'lightning', desc: '闪电超凡：高血挂引雷针导弧、双针高压电网与电弧清盾' }),
    plague:     Object.freeze({ key: 'plague',     name: '瘟疫',     short: '瘟疫', icon: '☣️', color: '#4ade80', source: 'venom',     desc: '剧毒超凡：击杀全额毒层邻格传染、行动提前毒跳与毒囊引爆' }),
    prism:      Object.freeze({ key: 'prism',      name: '棱镜',     short: '棱镜', icon: '🌈', color: '#f0abfc', source: 'elements',  desc: '多元素混修超凡：同帧强制元素反应、补齐 Boss 破绽与全光谱折射' }),
});

function _num(value) {
    if (typeof value === 'boolean') return 0;
    return Number.isFinite(Number(value)) ? Number(value) : 0;
}

/**
 * [Ver 13.1] 读取配方上所有已觉醒的超凡精炼形态徽章（按阶位降序、8 形态标准序排列）
 * 严格只读 recipe._refine.forms，绝不修改原属性、绝不计入普通属性累加、绝不触发单发锁。
 * @param {object} recipe
 * @returns {Array<{key:string, name:string, short:string, icon:string, color:string, rank:number, rankRoman:string}>}
 */
export function getRefinedFormBadges(recipe) {
    const forms = recipe && typeof recipe === 'object' ? recipe._refine?.forms : null;
    if (!forms || typeof forms !== 'object') return [];
    const badges = [];
    for (const key of REFINE_FORM_ORDER) {
        const entry = forms[key];
        if (!entry) continue;
        const rawRank = typeof entry === 'number' ? entry : entry.rank;
        const rank = Math.max(0, Math.min(3, Math.floor(Number(rawRank) || 0)));
        if (rank <= 0) continue;
        const meta = REFINE_FORM_META[key];
        if (!meta) continue;
        const rankRoman = REFINE_RANK_ROMAN[rank] || String(rank);
        badges.push({
            key,
            name: meta.name,
            short: meta.short,
            icon: meta.icon,
            color: meta.color,
            rank,
            rankRoman,
        });
    }
    return badges.sort((a, b) => (b.rank - a.rank) || (REFINE_FORM_ORDER.indexOf(a.key) - REFINE_FORM_ORDER.indexOf(b.key)));
}

/**
 * 判断配方是否为强制单发（旧原生风弹 / 飞剑不受连射倍增）
 * [Ver 13.1 P0-1 铁律] 严禁因 recipe._refine 锁死连射，确保精炼零伤害暴跌。
 */
export function isSingleShotLockedRecipe(recipe) {
    return !!(recipe?.wind || recipe?._replaceWithSonSword || recipe?.type === 'flying_sword');
}

/**
 * Ver 12.0 权威连射语义：
 * 返回额外连射次数 = Math.max(0, totalShots - 1)。
 * 普通单发子弹（总发射 1 次）严格返回 0；布尔脏值绝不当作 1 层连射。
 */
export function getExtraMulticast(recipe, { respectSingleLock = false } = {}) {
    if (!recipe || typeof recipe !== 'object') return 0;
    if (respectSingleLock && isSingleShotLockedRecipe(recipe)) return 0;
    const val = _num(recipe.multicast);
    return val > 0 ? Math.floor(val) : 0;
}

/**
 * 返回本次实际发射总发数：普通单发返回 1，连射+N 返回 1 + N。
 */
export function getTotalShotCount(recipe) {
    if (isSingleShotLockedRecipe(recipe)) return 1;
    return 1 + getExtraMulticast(recipe, { respectSingleLock: true });
}

/**
 * 格式化连射标签：单发（multicast === 0）严格返回空串 ''，绝不显示「连射 1 / ×1」。
 * @param {object} recipe
 * @param {'short'|'full'|'verbose'} [style='short']
 */
export function formatMulticastBadge(recipe, style = 'short') {
    const extra = getExtraMulticast(recipe, { respectSingleLock: true });
    if (extra <= 0) return '';
    const total = 1 + extra;
    if (style === 'full') return `连射+${extra} (${total}连发)`;
    if (style === 'verbose') return `连射+${extra} · 共${total}发`;
    return `×${total}`;
}

// [Ver 17.1] 单层特殊属性的统一图标（与子弹卡/徽章区同源，绝不拼层数数字）
const SINGLE_LAYER_ICON_OVERRIDE = Object.freeze({ laser: '🔦', overcharge: '⚡', echo: '🔁' });

function _displayFor(key) {
    const base = (CONFIG.ui && CONFIG.ui.attributeDisplay && CONFIG.ui.attributeDisplay[key])
        ? CONFIG.ui.attributeDisplay[key]
        : { name: key, icon: '', color: '#cbd5e1' };
    const icon = SINGLE_LAYER_ICON_OVERRIDE[key];
    return icon ? { ...base, icon } : base;
}

function _clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

// [Ver 17.1] 单层特殊属性：laser / overcharge / echo 永远只有 1 层，标签不拼层数数字
export const SINGLE_LAYER_READABILITY_KEYS = Object.freeze(['laser', 'overcharge', 'echo']);

function _isSingleLayerKey(key) {
    return SINGLE_LAYER_READABILITY_KEYS.includes(key);
}

/** 浓缩阶总和（0..36）：读 recipe._condensed，缺失时 0 */
function _condensedRankTotal(recipe) {
    const bag = recipe && typeof recipe === 'object' ? recipe._condensed : null;
    if (!bag || typeof bag !== 'object') return 0;
    let total = 0;
    for (const entry of Object.values(bag)) {
        const rank = Number(typeof entry === 'number' ? entry : entry?.rank);
        if (Number.isFinite(rank) && rank > 0) total += Math.min(4, Math.floor(rank));
    }
    return total;
}

const CONDENSED_LABELS = Object.freeze({
    damage: '伤害', bounce: '弹射', pierce: '穿透', scatter: '散射', multicast: '连射',
    pyro: '火焰', cryo: '冰霜', lightning: '闪电', venom: '毒素',
});
const CONDENSED_ROMAN = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ']);
const CONDENSED_MULT_FALLBACK = Object.freeze([1, 1.3, 1.7, 2.3, 3.2]);

function _condensedRankOf(recipe, key) {
    const entry = recipe && typeof recipe === 'object' ? recipe._condensed?.[key] : null;
    const rank = Number(typeof entry === 'number' ? entry : entry?.rank);
    return Number.isFinite(rank) && rank > 0 ? Math.min(4, Math.floor(rank)) : 0;
}

/**
 * [Ver 17.2] 浓缩转化徽记 = 精炼专精词条（形如 `🔥 余烬熔痕 Lv.2`）：
 * 词条名优先取引擎 `getCondensedBadges()`（读 `_refinementMastery` / `_condensed.affixName`），
 * 缺失时退回旧「浓缩Ⅱ ×1.7」口径（仅旧存档）。
 */
export function _buildCondensedBadges(recipe) {
    const engineBadges = (() => {
        if (typeof AttrScaling?.getCondensedBadges !== 'function') return null;
        try {
            const list = AttrScaling.getCondensedBadges(recipe);
            if (!Array.isArray(list) || list.length === 0) return null;
            const map = {};
            for (const item of list) map[item.attrKey || item.key] = item;
            return map;
        } catch { return null; }
    })();
    const out = [];
    for (const key of Object.keys(CONDENSED_LABELS)) {
        const rank = _condensedRankOf(recipe, key);
        if (rank <= 0) continue;
        const entry = recipe?._condensed?.[key];
        const storedMult = Number(typeof entry === 'number' ? 0 : entry?.mult);
        const mult = storedMult > 0 ? storedMult : CONDENSED_MULT_FALLBACK[rank];
        const roman = CONDENSED_ROMAN[rank] || String(rank);
        const masterEntry = (recipe?._refinementMastery && typeof recipe._refinementMastery === 'object') ? recipe._refinementMastery[key] : null;
        const engine = engineBadges?.[key];
        const affixName = (typeof entry === 'object' && entry?.affixName)
            || (masterEntry && masterEntry.affixName)
            || engine?.affixName
            || '';
        const affixDesc = (masterEntry && masterEntry.desc) || '';
        out.push({
            key,
            label: CONDENSED_LABELS[key],
            rank,
            roman,
            mult,
            affixName,
            affixDesc,
            isAffix: !!affixName,
            totalCondensed: Math.max(0, Math.floor(Number(typeof entry === 'object' ? entry?.totalCondensed : 0) || 0)),
            text: affixName ? `${CONDENSED_LABELS[key]}·${affixName} Lv.${rank}` : `浓缩${roman} ×${mult}`,
        });
    }
    return out.sort((a, b) => b.rank - a.rank);
}

const MASTERY_ATTR_KEYS = Object.freeze(['damage', 'bounce', 'pierce', 'scatter', 'multicast', 'pyro', 'cryo', 'lightning', 'venom']);
const MASTERY_ROMAN_READABILITY = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ']);

/** [Ver 17.2] 五阶专精：九大可堆叠属性取最高阶，阀值走引擎 `[1,10,20,35,50]`，含各自精炼专精加持 */
function _buildMastery(recipe) {
    const tiers = {};
    let top = 0;
    const stops = (Array.isArray(AttrScaling?.MASTERY_THRESHOLDS) && AttrScaling.MASTERY_THRESHOLDS.length === 5)
        ? AttrScaling.MASTERY_THRESHOLDS
        : MASTERY_STOPS_172;
    for (const key of MASTERY_ATTR_KEYS) {
        const stacks = Math.min(ATTR_LAYER_CAP_172, Math.max(0, _num(recipe?.[key])));
        const rank = _condensedRankOf(recipe, key);
        let tier;
        if (typeof AttrScaling?.getAttrMasteryTier === 'function') {
            tier = _clamp(Math.floor(_num(AttrScaling.getAttrMasteryTier(stacks, rank))), 0, 5);
            if (stacks <= 0 && rank <= 0) tier = 0;
        } else {
            let raw = 0;
            for (const stop of stops) if (stacks >= stop) raw += 1;
            tier = (stacks <= 0 && rank <= 0) ? 0 : _clamp(raw + rank, 1, 5);
        }
        tiers[key] = tier;
        if (tier > top) top = tier;
    }
    return { tier: top, badge: MASTERY_ROMAN_READABILITY[top] || '', tiers };
}

/**
 * [Ver 17.2] 五阶外观档（0..5）：按 1 / 10 / 20 / 35 / 50 层判档，再加精炼专精加持。
 * 0 = 无色/空白，1 = 凡阶，2 = 精，3 = 极，4 = 宗，5 = 满阶（50 层临界）。
 */
export function getAmmoAppearanceTier(totalLayers, condensedTotalRank = 0) {
    const layers = Math.min(ATTR_LAYER_CAP_172, Math.max(0, Number(totalLayers) || 0));
    const cond = Math.max(0, Number(condensedTotalRank) || 0);
    if (layers <= 0 && cond <= 0) return 0;
    if (typeof AttrScaling?.getAttrMasteryTier === 'function') {
        return _clamp(Math.floor(_num(AttrScaling.getAttrMasteryTier(layers, cond))), 1, 5);
    }
    const stops = (Array.isArray(AttrScaling?.MASTERY_THRESHOLDS) && AttrScaling.MASTERY_THRESHOLDS.length === 5)
        ? AttrScaling.MASTERY_THRESHOLDS
        : MASTERY_STOPS_172;
    let raw = 0;
    for (const stop of stops) if (layers >= stop) raw += 1;
    const boost = cond > 0 ? Math.min(2, Math.ceil(cond / 3)) : 0;
    return _clamp(raw + boost, 1, 5);
}

export function getAmmoSignalEntries(recipe) {
    if (!recipe) return [];

    const entries = [];
    for (const key of SIGNAL_KEYS) {
        let value = _num(recipe[key]);
        if (key === 'laser' && recipe.isLaser) value = Math.max(1, value);
        if (key === 'flying_sword' && recipe.type === 'flying_sword') value = Math.max(1, value);
        // [Ver 17.1] 单层特殊属性严格 0 | 1，绝不把残留旧存档的 3 / 4 / 5 层读成多层信号
        if (_isSingleLayerKey(key)) value = value > 0 ? 1 : 0;
        if (value <= 0) continue;

        const display = _displayFor(key);
        entries.push({
            key,
            value,
            name: display.name || key,
            icon: display.icon || '',
            color: display.color || '#cbd5e1',
        });
    }

    if (recipe.explosive && !entries.some(entry => entry.key === 'explosive')) {
        const display = _displayFor('explosive');
        entries.push({
            key: 'explosive',
            value: 1,
            name: display.name || '爆破',
            icon: display.icon || '!',
            color: display.color || '#fca5a5',
        });
    }

    return entries.sort((a, b) => b.value - a.value);
}

/** The emission branch determines the silhouette. An elemental mix can still tint its core. */
export function getAmmoAppearance(recipe, entries) {
    const cfg = recipe || {};
    let primary, secondary, first = 0, second = 0;
    // [Ver 17.1] 伤层也计入五阶档：1/10/25/50/100 层 → 0..5 阶（伤是最直观的堆叠面）
    let layers = getExtraMulticast(cfg) + Math.max(0, _num(cfg.damage));
    if (entries) {
        primary = entries[0]?.key;
        secondary = entries[1]?.key;
        for (const entry of entries) layers += entry.value;
    } else {
        // Flight reads the mutable recipe (a wall relic can add lightning in midair).
        // Only the leading two hues and the layer total are needed for the sprite.
        for (const key of SIGNAL_KEYS) {
            let level = Number(cfg[key]) || 0;
            if (key === 'laser' && cfg.isLaser || key === 'flying_sword' && cfg.type === 'flying_sword') level = Math.max(1, level);
            if (_isSingleLayerKey(key)) level = level > 0 ? 1 : 0;
            if (level <= 0) continue;
            layers += level;
            if (level > first) {
                second = first; secondary = primary; first = level; primary = key;
            } else if (level > second) {
                second = level; secondary = key;
            }
        }
        if (cfg.explosive) {
            layers++;
            if (!primary) primary = 'explosive';
            else if (!secondary) secondary = 'explosive';
        }
    }
    // Some earlier saves have a laser level without the flag that emits a beam.
    // Keep their cyan inlay on the ordinary physical round that actually leaves the chamber.
    const physical = primary === 'laser' || primary === 'flying_sword' ? 'white' : primary;
    const kind = cfg._replaceWithSonSword || cfg.type === 'flying_sword' ? 'flying_sword'
        : cfg.wind ? 'wind' : cfg.isLaser ? 'laser' : cfg.explosive ? 'explosive'
        : cfg.isMatryoshka ? 'matryoshka' : physical || (cfg.isScatterChild ? 'scatter' : 'white');
    const accent = (primary === kind ? secondary : primary) || kind;
    // [Ver 17.1] 0..5 五阶外观（1/10/25/50/100 层 + 浓缩加持），不再 6 层就封顶
    const tier = getAmmoAppearanceTier(layers, _condensedRankTotal(cfg));
    return { kind, accent, tier };
}

export function getAmmoReadabilityProfile(recipe) {
    const entries = getAmmoSignalEntries(recipe);
    const refinedForms = getRefinedFormBadges(recipe);
    const damage = Math.max(0, _num(recipe && recipe.damage));
    const single = isSingleShotLockedRecipe(recipe);
    // Ver 12.0 权威语义：multicast 严格表示额外连射次数 = Math.max(0, totalShots - 1)
    const multicast = getExtraMulticast(recipe, { respectSingleLock: false });
    const effectiveMulticast = single ? 0 : multicast;
    const multicastCount = getTotalShotCount(recipe);
    const multicastBadge = formatMulticastBadge(recipe, 'full');
    const scatter = Math.max(0, _num(recipe && recipe.scatter));
    const pierce = Math.max(0, _num(recipe && recipe.pierce));
    const bounce = Math.max(0, _num(recipe && recipe.bounce));
    const totalStacks = entries.reduce((sum, entry) => sum + entry.value, 0);
    const attributeCount = entries.filter(entry => entry.key !== 'explosive').length;

    let shapeLabel = entries[0] ? entries[0].name + '弹' : '基础弹';
    if (recipe?._replaceWithSonSword || recipe?.type === 'flying_sword') shapeLabel = '剑匣';
    else if (recipe?.wind) shapeLabel = '风弹';
    else if (recipe?.isLaser) shapeLabel = '光束炮';
    else if (recipe?.explosive) shapeLabel = '爆破弹';
    else if (recipe?.isMatryoshka) shapeLabel = '套娃弹';
    else if (scatter >= 3) shapeLabel = '散射扇';
    else if (pierce >= 3) shapeLabel = '穿甲锥';
    else if (bounce >= 3) shapeLabel = '回弹芯';
    else if (attributeCount >= 3) shapeLabel = '复合弹';

    const primary = entries[0] || {
        key: 'damage',
        value: damage,
        name: '基础',
        icon: _displayFor('damage').icon || '',
        color: _displayFor('damage').color || '#a855f7',
    };

    // [Ver 17.2] 散射 20%/层：1 主 + 最多 10 满副 + 1 partial = 最多 11 弹（与 computeScatterSplit 同源）
    let scatterPelletCount;
    if (single) {
        scatterPelletCount = 1;
    } else if (typeof AttrScaling?.computeScatterSplit === 'function') {
        const split = AttrScaling.computeScatterSplit(scatter);
        const shots = Number(split?.totalShots);
        scatterPelletCount = Number.isFinite(shots) && shots > 0
            ? Math.min(11, Math.floor(shots))
            : Math.min(11, 1 + Math.floor(scatter / 5) + (scatter % 5 > 0 ? 1 : 0));
    } else {
        scatterPelletCount = Math.min(11, 1 + Math.floor(scatter / 5) + (scatter % 5 > 0 ? 1 : 0));
    }
    const barrelCount = Math.min(6, multicastCount);
    const loadCount = _clamp(Math.ceil((totalStacks + Math.max(0, damage - 2)) / 4), 1, 6);
    const signalRatio = _clamp((totalStacks + Math.max(0, damage - 2)) / 24, 0.08, 1);
    const attributeSummary = entries.slice(0, 4).map(entry => `${entry.icon}${_isSingleLayerKey(entry.key) ? '' : entry.value}`).join(' ');
    const directSummary = [
        attributeSummary || `⚔${damage}`,
        scatter > 0 ? `散${scatterPelletCount}` : '',
        effectiveMulticast > 0 ? `×${multicastCount}` : '',
    ].filter(Boolean).join(' ');

    const condensedBadges = _buildCondensedBadges(recipe);
    const mastery = _buildMastery(recipe);

    return {
        entries,
        refinedForms,
        damage,
        totalStacks,
        attributeCount,
        signalRatio,
        shapeLabel,
        primary,
        barrelCount,
        loadCount,
        multicast,
        effectiveMulticast,
        multicastCount,
        multicastBadge,
        scatter,
        scatterPelletCount,
        version: '1.7.1',
        condensedBadges,
        condensedRankTotal: condensedBadges.reduce((sum, b) => sum + b.rank, 0),
        masteryTier: mastery.tier,
        masteryBadge: mastery.badge,
        masteryTiers: mastery.tiers,
        appearanceTier: getAmmoAppearance(recipe).tier,
        summary: `${shapeLabel} · ${directSummary}`,
        attributeSummary: attributeSummary || `⚔${damage}`,
        directSummary,
    };
}
