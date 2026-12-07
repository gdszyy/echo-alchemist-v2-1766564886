import { CONFIG } from '../config.js';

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

function _displayFor(key) {
    return (CONFIG.ui && CONFIG.ui.attributeDisplay && CONFIG.ui.attributeDisplay[key])
        ? CONFIG.ui.attributeDisplay[key]
        : { name: key, icon: '', color: '#cbd5e1' };
}

function _clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

export function getAmmoSignalEntries(recipe) {
    if (!recipe) return [];

    const entries = [];
    for (const key of SIGNAL_KEYS) {
        let value = _num(recipe[key]);
        if (key === 'laser' && recipe.isLaser) value = Math.max(1, value);
        if (key === 'flying_sword' && recipe.type === 'flying_sword') value = Math.max(1, value);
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
    let layers = getExtraMulticast(cfg);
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
    const tier = layers >= 6 ? 3 : layers >= 3 ? 2 : layers > 0 ? 1 : 0;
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

    const scatterPelletCount = single ? 1 : 1 + Math.ceil(scatter / 2);
    const barrelCount = Math.min(6, multicastCount);
    const loadCount = _clamp(Math.ceil((totalStacks + Math.max(0, damage - 2)) / 4), 1, 6);
    const signalRatio = _clamp((totalStacks + Math.max(0, damage - 2)) / 24, 0.08, 1);
    const attributeSummary = entries.slice(0, 4).map(entry => `${entry.icon}${entry.value}`).join(' ');
    const directSummary = [
        attributeSummary || `⚔${damage}`,
        scatter > 0 ? `散${scatterPelletCount}` : '',
        effectiveMulticast > 0 ? `×${multicastCount}` : '',
    ].filter(Boolean).join(' ');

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
        summary: `${shapeLabel} · ${directSummary}`,
        attributeSummary: attributeSummary || `⚔${damage}`,
        directSummary,
    };
}
