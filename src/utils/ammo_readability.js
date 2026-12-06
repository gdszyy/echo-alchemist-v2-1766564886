import { CONFIG } from '../config.js';

const SIGNAL_KEYS = [
    'pyro', 'cryo', 'lightning', 'laser', 'pierce', 'bounce', 'scatter',
    'wind', 'flying_sword', 'resonance', 'venom', 'overcharge', 'echo'
];

export const MULTICAST_RULE_EXPLAINER = '普通单发不算连射（连射=0）；通过钉盘连射槽、充能满格或倍率熔炉获得的每 +1 层连射额外追加 1 发（总发数 = 1 + 连射层数）。';

function _num(value) {
    if (typeof value === 'boolean') return 0;
    return Number.isFinite(Number(value)) ? Number(value) : 0;
}

/**
 * 判断配方是否为强制单发（风弹 / 飞剑不受连射倍增）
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
