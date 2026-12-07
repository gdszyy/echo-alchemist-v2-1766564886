/**
 * src/ui/bullet_card.js — [v13.0] 四维星级可视化子弹卡（Visual Bullet Card）、解剖弹窗与视觉验收演示板
 *
 * 人类 0.3 秒扫视优先架构：
 *   - 顶部/左侧：36–40px 实装复合弹珠成像（getAmmoTokenCanvas）+ 综合星级（1..5★）
 *   - 维度 1 · 火力（firepower）：基础伤害（红 #ef4444）+ 额外连射（金 #fde047），0–5★ 分色填充
 *   - 维度 2 · 弹道（ballistics）：弹射（粉 #f472b6）+ 穿透（紫 #a855f7）+ 散射（橙 #f59e0b），0–5★ 分色填充
 *   - 维度 3 · 元素（elements）：火（橙 #fb923c）+ 冰（青 #67e8f9）+ 雷（黄 #facc15）+ 毒（绿 #4ade80），0–5★ 分色填充
 *   - 维度 4 · 特殊形态（specials）：爆破/激光/超载/回响/疾风/飞剑/棱镜/套娃，独立高辨识角标（绝不混入星条）
 *   - 精确数值保留在 openBulletAnatomyModal 解剖弹窗中查看。
 */
import { CONFIG } from '../config.js';
import {
    getAmmoReadabilityProfile,
    getExtraMulticast,
    getTotalShotCount,
    formatMulticastBadge,
    MULTICAST_RULE_EXPLAINER,
    REFINE_FORM_META,
    getRefinedFormBadges,
} from '../utils/ammo_readability.js';
import { readQueuedShot } from '../combat/emplacement_load.js';
import { getAmmoTokenDataUrl } from '../pixel/ammo_token.js';
import { drawCompositeAmmo, getScatterStackOffsets } from '../render/composite_ammo_visuals.js';

export const BULLET_ATTR_META = {
    pyro:         { name: '火焰', short: '火', icon: '🔥', color: '#fb923c', bg: 'rgba(251,146,60,0.22)', border: 'rgba(251,146,60,0.72)' },
    cryo:         { name: '冰霜', short: '冰', icon: '❄️', color: '#67e8f9', bg: 'rgba(103,232,249,0.22)', border: 'rgba(103,232,249,0.72)' },
    lightning:    { name: '闪电', short: '雷', icon: '⚡', color: '#facc15', bg: 'rgba(250,204,21,0.24)', border: 'rgba(250,204,21,0.74)' },
    venom:        { name: '剧毒', short: '毒', icon: '☠️', color: '#4ade80', bg: 'rgba(74,222,128,0.22)', border: 'rgba(74,222,128,0.72)' },
    bounce:       { name: '弹射', short: '弹', icon: '🔄', color: '#f472b6', bg: 'rgba(244,114,182,0.22)', border: 'rgba(244,114,182,0.72)' },
    pierce:       { name: '穿透', short: '穿', icon: '↗️', color: '#a855f7', bg: 'rgba(168,85,247,0.24)', border: 'rgba(168,85,247,0.72)' },
    scatter:      { name: '散射', short: '散', icon: '✴️', color: '#f59e0b', bg: 'rgba(245,158,11,0.22)', border: 'rgba(245,158,11,0.72)' },
    laser:        { name: '激光', short: '光', icon: '🔦', color: '#38bdf8', bg: 'rgba(56,189,248,0.24)', border: 'rgba(56,189,248,0.75)' },
    echo:         { name: '回响', short: '响', icon: '🔊', color: '#e2e8f0', bg: 'rgba(203,213,225,0.22)', border: 'rgba(203,213,225,0.68)' },
    multicast:    { name: '连射', short: '连', icon: '⭐', color: '#fde047', bg: 'rgba(253,224,71,0.24)', border: 'rgba(253,224,71,0.76)' },
    damage:       { name: '增伤', short: '伤', icon: '💎', color: '#ef4444', bg: 'rgba(239,68,68,0.22)', border: 'rgba(239,68,68,0.72)' },
    wind:         { name: '疾风', short: '风', icon: '🌪️', color: '#5eead4', bg: 'rgba(45,212,191,0.24)', border: 'rgba(45,212,191,0.75)' },
    explosive:    { name: '爆破', short: '爆', icon: '💥', color: '#fca5a5', bg: 'rgba(249,115,22,0.26)', border: 'rgba(251,113,133,0.78)' },
    overcharge:   { name: '超载', short: '载', icon: '⚡', color: '#7dd3fc', bg: 'rgba(56,189,248,0.24)', border: 'rgba(125,211,252,0.78)' },
    flying_sword: { name: '飞剑', short: '剑', icon: '⚔️', color: '#bae6fd', bg: 'rgba(56,189,248,0.24)', border: 'rgba(186,230,253,0.78)' },
    sword:        { name: '飞剑', short: '飞剑', icon: '⚔️', color: '#bae6fd', bg: '#1a1305', border: '#fbbf24' },
    cluster:      { name: '集束星雨', short: '星雨', icon: '☄️', color: '#fbbf24', bg: '#1a1305', border: '#fbbf24' },
    solar:        { name: '熔核', short: '熔核', icon: '🌋', color: '#fdba74', bg: '#1a1305', border: '#fbbf24' },
    permafrost:   { name: '冰棺', short: '冰棺', icon: '🧊', color: '#67e8f9', bg: '#1a1305', border: '#fbbf24' },
    tesla:        { name: '磁暴', short: '磁暴', icon: '🌩️', color: '#fde047', bg: '#1a1305', border: '#fbbf24' },
    plague:       { name: '瘟疫', short: '瘟疫', icon: '☣️', color: '#4ade80', bg: '#1a1305', border: '#fbbf24' },
    prism:        { name: '棱镜', short: '棱镜', icon: '🌈', color: '#f0abfc', bg: '#1a1305', border: '#fbbf24' },
    rainbow:      { name: '棱镜', short: '棱', icon: '🌈', color: '#fde68a', bg: 'rgba(250,204,21,0.22)', border: 'rgba(244,114,182,0.75)' },
    matryoshka:   { name: '套娃', short: '娃', icon: '🪆', color: '#d8b4fe', bg: 'rgba(168,85,247,0.24)', border: 'rgba(192,132,252,0.75)' },
};

export const BULLET_STAR_COLORS = Object.freeze({
    firepower: Object.freeze({ damage: '#ef4444', multicast: '#fde047' }),
    ballistics: Object.freeze({ bounce: '#f472b6', pierce: '#a855f7', scatter: '#f59e0b' }),
    elements: Object.freeze({ pyro: '#fb923c', cryo: '#67e8f9', lightning: '#facc15', venom: '#4ade80' }),
});

export function getAttrMeta(key) {
    if (BULLET_ATTR_META[key]) return BULLET_ATTR_META[key];
    const cfg = CONFIG?.ui?.attributeDisplay?.[key];
    return {
        name: cfg?.name || key,
        short: String(cfg?.name || key).slice(0, 1),
        icon: cfg?.icon || '✦',
        color: cfg?.color || '#cbd5e1',
        bg: 'rgba(148,163,184,0.18)',
        border: 'rgba(148,163,184,0.45)',
    };
}

export function getFusionTier(recipe) {
    if (!recipe || !recipe._ammoFusion) return 0;
    const t = Number(recipe._ammoFusion.tier);
    return Number.isFinite(t) && t > 0 ? t : 1;
}

function _nonNegInt(val) {
    if (typeof val === 'boolean') return 0;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * 将得分映射为 0..5 整数星级
 */
function scoreToStars(raw, thresholds) {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    for (let i = 0; i < thresholds.length; i++) {
        if (raw <= thresholds[i]) return i + 1;
    }
    return 5;
}

/**
 * 按各子项占比（严格和为 1）通过最大余数法分配 discrete 星格色彩，
 * 且当 stars >= 在场子项数时保证每个在场子项至少占 1 颗星，确保一眼能看出复配结构。
 */
function buildStarDimension(key, label, entries, thresholds) {
    const active = entries.filter(e => e.weight > 0 && e.value > 0);
    const totalWeight = active.reduce((s, e) => s + e.weight, 0);
    const stars = scoreToStars(totalWeight, thresholds);

    if (stars <= 0 || totalWeight <= 0) {
        return {
            key,
            label,
            stars: 0,
            maxStars: 5,
            raw: 0,
            segments: [],
            starColors: [],
        };
    }

    // 1. 精确占比（总和严格 = 1）
    const segments = active.map(item => ({
        key: item.key,
        label: item.label,
        value: item.value,
        weight: item.weight,
        ratio: item.weight / totalWeight,
        color: item.color,
        starCount: 0,
    }));

    // 2. 最大余数法分星（优先满足每个在场属性至少 1 星，当 stars >= segments.length 时）
    const minEach = stars >= segments.length ? 1 : 0;
    const remainingPool = stars - minEach * segments.length;
    const exacts = segments.map(seg => seg.ratio * remainingPool);
    let allocated = minEach * segments.length;
    const remainders = segments.map((seg, idx) => {
        const base = minEach + Math.floor(exacts[idx]);
        seg.starCount = base;
        allocated += Math.floor(exacts[idx]);
        return { idx, rem: exacts[idx] - Math.floor(exacts[idx]), weight: seg.weight };
    });

    remainders.sort((a, b) => (b.rem - a.rem) || (b.weight - a.weight));
    let leftover = stars - allocated;
    for (let i = 0; i < remainders.length && leftover > 0; i++) {
        segments[remainders[i].idx].starCount += 1;
        leftover -= 1;
    }

    // 按主属性权重降序排星色，使视觉一眼聚焦主导色
    const orderedForStars = [...segments].sort((a, b) => (b.starCount - a.starCount) || (b.weight - a.weight));
    const starColors = [];
    for (const seg of orderedForStars) {
        for (let c = 0; c < seg.starCount; c++) {
            starColors.push(seg.color);
        }
    }

    return {
        key,
        label,
        stars,
        maxStars: 5,
        raw: totalWeight,
        segments,
        starColors,
    };
}

/**
 * [v13.0] 权威四维星级可视化子弹评分函数
 * 供 dom_cards.js / bullet_showcase.js / hud.js / ammo_vault.js / plinko_fusion_ui.js 全局共用。
 */
export function computeBulletStarProfile(recipe = {}) {
    const r = recipe && typeof recipe === 'object' ? recipe : {};
    const rawDmg = r.damage === 0 ? 0 : Math.max(1, Math.round(Number(r.damage) || 1));
    const extraMulticast = getExtraMulticast(r, { respectSingleLock: true });

    // 维度 1 · 火力（红 #ef4444 = 伤害，金 #fde047 = 连射）
    const firepower = buildStarDimension(
        'firepower',
        '火力',
        [
            { key: 'damage', label: '伤害', value: rawDmg, weight: rawDmg, color: BULLET_STAR_COLORS.firepower.damage },
            { key: 'multicast', label: '连射', value: extraMulticast, weight: extraMulticast * 3.5, color: BULLET_STAR_COLORS.firepower.multicast },
        ],
        [2, 4.5, 8, 13]
    );

    // 维度 2 · 弹道（粉 #f472b6 = 弹射，紫 #a855f7 = 穿透，橙 #f59e0b = 散射）
    const bounce = _nonNegInt(r.bounce);
    const pierce = _nonNegInt(r.pierce);
    const scatter = _nonNegInt(r.scatter);
    const ballistics = buildStarDimension(
        'ballistics',
        '弹道',
        [
            { key: 'bounce', label: '弹射', value: bounce, weight: bounce * 1.0, color: BULLET_STAR_COLORS.ballistics.bounce },
            { key: 'pierce', label: '穿透', value: pierce, weight: pierce * 1.35, color: BULLET_STAR_COLORS.ballistics.pierce },
            { key: 'scatter', label: '散射', value: scatter, weight: scatter * 1.75, color: BULLET_STAR_COLORS.ballistics.scatter },
        ],
        [2.5, 5.5, 10, 16]
    );

    // 维度 3 · 元素（橙火 / 青冰 / 黄雷 / 绿毒）
    const pyro = _nonNegInt(r.pyro);
    const cryo = _nonNegInt(r.cryo);
    const lightning = _nonNegInt(r.lightning);
    const venom = _nonNegInt(r.venom);
    const elements = buildStarDimension(
        'elements',
        '元素',
        [
            { key: 'pyro', label: '火焰', value: pyro, weight: pyro, color: BULLET_STAR_COLORS.elements.pyro },
            { key: 'cryo', label: '冰霜', value: cryo, weight: cryo, color: BULLET_STAR_COLORS.elements.cryo },
            { key: 'lightning', label: '闪电', value: lightning, weight: lightning, color: BULLET_STAR_COLORS.elements.lightning },
            { key: 'venom', label: '剧毒', value: venom, weight: venom, color: BULLET_STAR_COLORS.elements.venom },
        ],
        [2, 5, 9, 15]
    );

    // 维度 4 · 特殊形态（独立高辨识角标 + Ver 13.1 八大超凡并列金框徽章，绝不混进普通星条、绝不降级原星级）
    const specials = [];
    const refinedForms = getRefinedFormBadges(r);
    const refinedKeys = new Set();
    for (const rb of refinedForms) {
        refinedKeys.add(rb.key);
        specials.push({
            key: rb.key,
            id: `refine_${rb.key}`,
            label: `${rb.short}${rb.rankRoman}`,
            fullName: `${rb.name}${rb.rankRoman}`,
            short: rb.short,
            icon: rb.icon,
            color: rb.color,
            bg: '#1a1305',
            border: '#fbbf24',
            value: rb.rank,
            rank: rb.rank,
            rankRoman: rb.rankRoman,
            isRefine: true,
        });
    }

    const pushSpecial = (key, value = 1) => {
        const meta = getAttrMeta(key);
        specials.push({
            key,
            label: meta.name,
            short: meta.short,
            icon: meta.icon,
            color: meta.color,
            bg: meta.bg,
            border: meta.border,
            value,
            isRefine: false,
        });
    };

    if (!refinedKeys.has('sword') && (r.type === 'flying_sword' || r._replaceWithSonSword || _nonNegInt(r.flying_sword) > 0)) {
        pushSpecial('flying_sword', Math.max(1, _nonNegInt(r.flying_sword)));
    }
    if (!refinedKeys.has('wind') && (r.wind === true || _nonNegInt(r.wind) > 0)) {
        pushSpecial('wind', Math.max(1, _nonNegInt(r.wind)));
    }
    if (r.isLaser || _nonNegInt(r.laser) > 0) {
        pushSpecial('laser', Math.max(1, _nonNegInt(r.laser)));
    }
    if (r.explosive === true || _nonNegInt(r.explosive) > 0) {
        pushSpecial('explosive', Math.max(1, _nonNegInt(r.explosive)));
    }
    if (_nonNegInt(r.overcharge) > 0) {
        pushSpecial('overcharge', _nonNegInt(r.overcharge));
    }
    if (_nonNegInt(r.echo) > 0) {
        pushSpecial('echo', _nonNegInt(r.echo));
    }
    if (!refinedKeys.has('prism') && (r._prismRefined || r.rainbow || r.type === 'rainbow' || r._marbleType === 'rainbow')) {
        pushSpecial('rainbow', 1);
    }
    if (r.isMatryoshka) {
        pushSpecial('matryoshka', 1);
    }

    // 综合星级（1..5）：超凡精炼阶位正向加权，绝不因精炼消耗层数而导致星级降级
    const fusionTier = getFusionTier(r);
    const nonRefineSpecialsCount = specials.filter(s => !s.isRefine).length;
    const refineBonus = refinedForms.reduce((sum, rb) => sum + 1.45 + rb.rank * 0.85, 0);
    const weighted = firepower.stars + ballistics.stars + elements.stars
        + Math.min(4.2, nonRefineSpecialsCount * 1.6)
        + Math.min(6.0, refineBonus)
        + (fusionTier > 0 ? Math.min(1.5, fusionTier * 0.5) : 0);
    let overallStars = 1;
    if (weighted > 10.6) overallStars = 5;
    else if (weighted > 7.4) overallStars = 4;
    else if (weighted > 4.6) overallStars = 3;
    else if (weighted > 2.2) overallStars = 2;

    const tierKey = overallStars >= 4 ? 'S' : overallStars === 3 ? 'A' : overallStars === 2 ? 'B' : 'C';

    return {
        overallStars,
        tierKey,
        firepower,
        ballistics,
        elements,
        specials,
        refinedForms,
        dimensions: [firepower, ballistics, elements],
        isPlainBlank: firepower.stars <= 1 && ballistics.stars === 0 && elements.stars === 0 && specials.length === 0,
    };
}

/**
 * 渲染单行 5 星分色条 HTML
 */
export function renderStarRowHtml(dim, { compact = false } = {}) {
    const pips = [];
    for (let i = 0; i < 5; i++) {
        const col = dim.starColors[i];
        if (col) {
            pips.push(`<span class="vbc-star is-filled" style="color:${col};--star-col:${col};">★</span>`);
        } else {
            pips.push(`<span class="vbc-star is-empty">★</span>`);
        }
    }
    return `<div class="vbc-star-row ${dim.stars === 0 ? 'is-zero' : ''} ${compact ? 'is-compact' : ''}" data-dim="${dim.key}">
        <span class="vbc-star-lbl">${dim.label}</span>
        <span class="vbc-star-pips" aria-label="${dim.label}${dim.stars}星">${pips.join('')}</span>
    </div>`;
}

/**
 * 渲染综合星级（1..5★）HTML
 */
export function renderOverallStarsHtml(overallStars = 1) {
    const n = Math.max(1, Math.min(5, Math.round(Number(overallStars) || 1)));
    let html = '';
    for (let i = 0; i < 5; i++) {
        html += i < n
            ? '<span class="vbc-ov-star is-lit">★</span>'
            : '<span class="vbc-ov-star is-dim">★</span>';
    }
    return `<span class="vbc-overall-stars" data-overall-stars="${n}" aria-label="综合${n}星">${html}</span>`;
}

/**
 * 提取可视化弹药卡的结构化展示模型（保持向后兼容 + 附带 starProfile）
 */
export function buildBulletCardModel(recipe, index = 0) {
    const profile = getAmmoReadabilityProfile(recipe || {});
    const starProfile = computeBulletStarProfile(recipe || {});
    const tier = getFusionTier(recipe);
    const dmg = Math.max(1, Math.round(Number(recipe?.damage) || 1));
    // Ver 12.0 权威语义：单发不算连射（extraMulticast=0, hits=1）；连射+N 对应总发数 1+N
    const extraMulticast = getExtraMulticast(recipe, { respectSingleLock: true });
    const hits = getTotalShotCount(recipe);
    const multicastBadge = formatMulticastBadge(recipe, 'full');
    const traits = profile.entries.filter(e => e.key !== 'damage' && e.key !== 'multicast');
    const primaryKey = starProfile.specials[0]?.key
        || traits[0]?.key
        || (recipe?.isLaser ? 'laser' : (extraMulticast > 0 ? 'multicast' : 'damage'));
    const primaryMeta = getAttrMeta(primaryKey);
    const isCarry = !!recipe?._workshopCarry;
    const isRefill = !!(recipe?._workshopOrigin?.id && String(recipe._workshopOrigin.id).startsWith('refill:'));

    return {
        index,
        recipe,
        profile,
        starProfile,
        tier,
        dmg,
        hits,
        extraMulticast,
        multicastBadge,
        shapeLabel: profile.shapeLabel || '基础弹',
        primaryKey,
        primaryMeta,
        traits,
        isCarry,
        isRefill,
        statsBadge: extraMulticast > 0 ? `伤${dmg} ×${hits}` : `伤${dmg}`,
    };
}

/**
 * 渲染统一四维星级可视化弹药卡 HTML（适配 375px 3 列窄槽、战斗底栏、预演页与熔炉选弹）
 */
export function renderBulletCardHtml(recipe, options = {}) {
    const {
        index = 0,
        role = '',          // 'chamber' | 'reserve' | 'primary' | 'donor' | ''
        badgeText = '',     // 如 '主膛' / '主弹' / '拆解' / '试射中'
        compact = false,
        selected = false,
        disabled = false,
        disabledReason = '',
        dataAttrs = '',
        tokenSize = compact ? 36 : 40,
    } = options;

    if (!recipe) {
        return `<div class="vbc-card vbc-empty ${compact ? 'is-compact' : ''}" ${dataAttrs}>
            <div class="vbc-empty-dot">○</div>
            <div class="vbc-empty-label">空槽</div>
        </div>`;
    }

    const m = buildBulletCardModel(recipe, index);
    const sp = m.starProfile;
    const tokenUrl = getAmmoTokenDataUrl(recipe, tokenSize);

    const orbVisual = tokenUrl
        ? `<span class="vbc-token-frame tier-${sp.tierKey}"><img src="${tokenUrl}" alt="" class="vbc-token-img" draggable="false" /></span>`
        : `<span class="vbc-orb" style="color:${m.primaryMeta.color};border-color:${m.primaryMeta.border};background:${m.primaryMeta.bg};">${m.primaryMeta.icon}</span>`;

    const maxSpecials = compact ? 3 : 4;
    const specialBadges = sp.specials.slice(0, maxSpecials).map(s => (
        s.isRefine
            ? `<span class="vbc-special-tag vbc-refine-chip is-rank-${s.rank}" data-refine-form="${s.key}" data-refine-rank="${s.rank}" style="color:${s.color};">${s.icon}${s.label}</span>`
            : `<span class="vbc-special-tag" style="color:${s.color};background:${s.bg};border-color:${s.border};">${s.icon}${s.label}</span>`
    ));
    if (sp.specials.length > maxSpecials) {
        specialBadges.push(`<span class="vbc-special-tag vbc-special-more">+${sp.specials.length - maxSpecials}</span>`);
    }
    const specialRow = specialBadges.length > 0
        ? `<div class="vbc-specials-row">${specialBadges.join('')}</div>`
        : '';

    const roleClass = role ? `is-${role}` : '';
    const selClass = selected ? 'is-selected' : '';
    const tierBadge = m.tier > 0 ? `<span class="vbc-tier" title="${m.tier}阶合成弹">熔${m.tier}</span>` : '';
    const topBadge = badgeText ? `<span class="vbc-role-tag">${badgeText}</span>` : '';
    const carryTag = m.isCarry ? `<span class="vbc-carry-tag">留弹</span>` : '';

    // 严守 Ver 12.0 规则：单发弹（extraMulticast === 0）绝不出现 ×1 或 连射 字样
    const starRowsHtml = sp.dimensions.map(dim => renderStarRowHtml(dim, { compact })).join('');

    return `<button type="button" class="vbc-card vbc-star-card tier-${sp.tierKey} ${roleClass} ${selClass} ${compact ? 'is-compact' : ''} ${disabled ? 'is-disabled' : ''}"
        style="--vbc-accent:${m.primaryMeta.color};--vbc-accent-bg:${m.primaryMeta.bg};"
        data-overall-stars="${sp.overallStars}"
        ${disabled ? 'disabled aria-disabled="true"' : ''} ${dataAttrs}>
        <div class="vbc-top-row">
            ${orbVisual}
            <div class="vbc-head-right">
                <div class="vbc-head-badges">
                    ${renderOverallStarsHtml(sp.overallStars)}
                    ${topBadge}
                    ${tierBadge}
                    ${carryTag}
                </div>
                <div class="vbc-name-line">
                    <span class="vbc-name">${m.shapeLabel}</span>
                    ${disabledReason ? `<span class="vbc-disabled-msg">${disabledReason}</span>` : ''}
                </div>
            </div>
        </div>
        ${specialRow}
        <div class="vbc-star-matrix">${starRowsHtml}</div>
    </button>`;
}

/**
 * 打开移动端友好的「弹药解剖弹窗」（保留全部精确层数、四维星级总览、单发出膛预估与合成阶数）
 * 支持传 ammoIndex（弹匣索引）或直接传入 recipe 对象（供库存/预演/演示板查看详情）。
 */
export function openBulletAnatomyModal(game, ammoIndexOrRecipe = 0) {
    if (typeof document === 'undefined') return false;
    const isDirectRecipe = ammoIndexOrRecipe && typeof ammoIndexOrRecipe === 'object';
    const queue = Array.isArray(game?.ammoQueue) ? game.ammoQueue : [];
    const ammoIndex = isDirectRecipe ? -1 : Number(ammoIndexOrRecipe) || 0;
    const recipe = isDirectRecipe ? ammoIndexOrRecipe : (queue[ammoIndex] || queue[0]);
    if (!recipe) return false;

    const existing = document.getElementById('bullet-anatomy-overlay');
    if (existing) existing.remove();

    const m = buildBulletCardModel(recipe, Math.max(0, ammoIndex));
    const sp = m.starProfile;
    const tokenUrl = getAmmoTokenDataUrl(recipe, 44);
    let shotEstimate = '';
    if (!isDirectRecipe) {
        try {
            const shot = readQueuedShot(game, queue, ammoIndex, ammoIndex === 0);
            if (shot) shotEstimate = `出膛预估：${shot.power} · ${shot.burst}`;
        } catch { /* fallback */ }
    }

    const allRows = [];
    allRows.push({
        icon: '💎',
        name: '基础伤害',
        val: `${m.dmg}`,
        color: '#fca5a5',
        desc: '单次碰撞基础伤害（受符文、遗物与技能倍率加成）',
    });
    if (m.extraMulticast > 0) {
        allRows.push({
            icon: '⭐',
            name: `连射+${m.extraMulticast} (${m.hits}连发)`,
            val: `×${m.hits}`,
            color: '#fde047',
            desc: MULTICAST_RULE_EXPLAINER,
        });
    }
    for (const entry of m.traits) {
        const meta = getAttrMeta(entry.key);
        allRows.push({
            icon: meta.icon,
            name: meta.name,
            val: `${entry.value} 层`,
            color: meta.color,
            desc: CONFIG?.ui?.attributeDisplay?.[entry.key]?.desc || `携带 ${entry.value} 层「${meta.name}」属性效果`,
        });
    }
    for (const spec of sp.specials) {
        if (spec.isRefine) {
            const metaDesc = REFINE_FORM_META[spec.key]?.desc || `超凡精炼形态：${spec.fullName || spec.label}`;
            allRows.push({
                icon: spec.icon,
                name: `${spec.fullName || spec.label}（超凡精炼）`,
                val: `${spec.rankRoman || spec.value} 阶`,
                color: spec.color,
                desc: metaDesc,
            });
            continue;
        }
        if (allRows.some(r => r.name === spec.label)) continue;
        allRows.push({
            icon: spec.icon,
            name: spec.label,
            val: spec.value > 1 ? `${spec.value} 阶` : '已觉醒',
            color: spec.color,
            desc: `特殊超凡形态：${spec.label}`,
        });
    }

    const overlay = document.createElement('div');
    overlay.id = 'bullet-anatomy-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '弹药详情');
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        overlay.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
    });

    const headOrbHtml = tokenUrl
        ? `<span class="vbc-token-frame vbc-token-lg tier-${sp.tierKey}"><img src="${tokenUrl}" alt="" class="vbc-token-img"/></span>`
        : `<span class="vbc-orb vbc-orb-lg" style="color:${m.primaryMeta.color};border-color:${m.primaryMeta.border};background:${m.primaryMeta.bg};">${m.primaryMeta.icon}</span>`;

    overlay.innerHTML = `
        <div class="vbc-anatomy-sheet">
            <div class="vbc-anatomy-head">
                <div class="vbc-anatomy-title-wrap">
                    ${headOrbHtml}
                    <div>
                        <div class="vbc-anatomy-title">${m.shapeLabel}${m.tier > 0 ? ` <span class="vbc-tier">熔${m.tier}阶</span>` : ''}</div>
                        <div class="vbc-anatomy-sub">${renderOverallStarsHtml(sp.overallStars)} · ${shotEstimate || m.statsBadge}</div>
                    </div>
                </div>
                <button type="button" class="vbc-anatomy-close pf-mini-btn" aria-label="关闭">✕</button>
            </div>
            <div class="vbc-anatomy-stars-box">
                ${sp.dimensions.map(d => renderStarRowHtml(d, { compact: false })).join('')}
                ${sp.specials.length > 0 ? `<div class="vbc-specials-row">${sp.specials.map(s => (
                    s.isRefine
                        ? `<span class="vbc-special-tag vbc-refine-chip is-rank-${s.rank}" data-refine-form="${s.key}" data-refine-rank="${s.rank}" style="color:${s.color};">${s.icon}${s.label}</span>`
                        : `<span class="vbc-special-tag" style="color:${s.color};background:${s.bg};border-color:${s.border};">${s.icon}${s.label}</span>`
                )).join('')}</div>` : ''}
            </div>
            <div class="vbc-anatomy-list">
                ${allRows.map(row => `
                    <div class="vbc-anatomy-row">
                        <span class="vbc-anatomy-row-icon">${row.icon}</span>
                        <div class="vbc-anatomy-row-info">
                            <div class="vbc-anatomy-row-name" style="color:${row.color};">${row.name}</div>
                            <div class="vbc-anatomy-row-desc">${row.desc}</div>
                        </div>
                        <span class="vbc-anatomy-row-val" style="color:${row.color};">${row.val}</span>
                    </div>
                `).join('')}
            </div>
            <div class="vbc-anatomy-foot">
                ${(!isDirectRecipe && ammoIndex > 0) ? `<button type="button" class="pf-btn-primary vbc-anatomy-action vbc-anatomy-swap">切换此弹入膛</button>` : ''}
                <button type="button" class="pf-btn-secondary vbc-anatomy-action vbc-anatomy-ok">关闭</button>
            </div>
        </div>
    `;

    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.vbc-anatomy-close')?.addEventListener('click', close);
    overlay.querySelector('.vbc-anatomy-ok')?.addEventListener('click', close);
    overlay.querySelector('.vbc-anatomy-swap')?.addEventListener('click', () => {
        close();
        if (typeof game?.ui_swapAmmoToChamber === 'function') {
            game.ui_swapAmmoToChamber(ammoIndex);
        }
    });

    (document.getElementById('game-container') || document.body).appendChild(overlay);
    return true;
}

/**
 * [Ver 13.1] 10 枚典型弹药视觉验收标准样例（白胚对照 + 全部 8 大独立超凡精炼形态 + 满阶多超凡终极弹）
 * 严格使用 recipe._refine.forms 并列金框展示，绝不锁连射、绝不降级原弹外观与星级。
 */
export const BULLET_VISUAL_DEMO_PRESETS = Object.freeze([
    {
        id: 'plain_blank',
        title: '① 纯净白胚',
        tag: '白胚',
        recipe: { damage: 1, multicast: 0 },
    },
    {
        id: 'wind_refined',
        title: '② 疾风Ⅱ·聚怪',
        tag: '疾风Ⅱ',
        recipe: {
            damage: 5,
            bounce: 6,
            cryo: 2,
            multicast: 1,
            _refine: { forms: { wind: { rank: 2 } } },
        },
    },
    {
        id: 'flying_sword_refined',
        title: '③ 飞剑Ⅱ·剑墙',
        tag: '飞剑Ⅱ',
        recipe: {
            damage: 6,
            pierce: 5,
            lightning: 3,
            multicast: 1,
            _refine: { forms: { sword: { rank: 2 } } },
        },
    },
    {
        id: 'cluster_refined',
        title: '④ 集束星雨Ⅱ',
        tag: '星雨Ⅱ',
        recipe: {
            damage: 5,
            scatter: 4,
            bounce: 2,
            multicast: 0,
            _refine: { forms: { cluster: { rank: 2 } } },
        },
    },
    {
        id: 'solar_refined',
        title: '⑤ 熔核Ⅱ·过热爆',
        tag: '熔核Ⅱ',
        recipe: {
            damage: 6,
            pyro: 7,
            explosive: 1,
            multicast: 0,
            _refine: { forms: { solar: { rank: 2 } } },
        },
    },
    {
        id: 'permafrost_laser_refined',
        title: '⑥ 冰棺Ⅱ·冰棱光',
        tag: '冰棺Ⅱ',
        recipe: {
            damage: 5,
            cryo: 7,
            isLaser: true,
            laser: 2,
            multicast: 1,
            _refine: { forms: { permafrost: { rank: 2 } } },
        },
    },
    {
        id: 'tesla_refined',
        title: '⑦ 磁暴Ⅱ·高压网',
        tag: '磁暴Ⅱ',
        recipe: {
            damage: 5,
            lightning: 7,
            overcharge: 1,
            multicast: 0,
            _refine: { forms: { tesla: { rank: 2 } } },
        },
    },
    {
        id: 'plague_refined',
        title: '⑧ 瘟疫Ⅱ·毒蚀',
        tag: '瘟疫Ⅱ',
        recipe: {
            damage: 5,
            venom: 7,
            bounce: 4,
            pierce: 3,
            multicast: 0,
            _refine: { forms: { plague: { rank: 2 } } },
        },
    },
    {
        id: 'prism_refined',
        title: '⑨ 棱镜Ⅱ·混修核',
        tag: '棱镜Ⅱ',
        recipe: {
            damage: 6,
            pyro: 4,
            cryo: 4,
            lightning: 3,
            echo: 1,
            multicast: 0,
            _refine: { forms: { prism: { rank: 2 } } },
        },
    },
    {
        id: 'maxed_ultimate',
        title: '⑩ 满阶三超凡',
        tag: '终极Ⅲ',
        recipe: {
            damage: 12,
            multicast: 2,
            bounce: 8,
            pierce: 6,
            scatter: 3,
            pyro: 5,
            cryo: 5,
            lightning: 4,
            venom: 3,
            overcharge: 2,
            echo: 2,
            _refine: {
                forms: {
                    wind: { rank: 3 },
                    prism: { rank: 3 },
                    cluster: { rank: 3 },
                },
            },
            _ammoFusion: { tier: 3 },
        },
    },
]);

/**
 * [v13.0] 打开「子弹复合视觉与四维星级卡对照演示板」（支持 375×667 实机同屏动态 Canvas 预览与截图验收）
 */
export function openBulletVisualDemoGallery(game = null) {
    if (typeof document === 'undefined') return false;
    document.getElementById('bullet-visual-demo-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'bullet-visual-demo-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '子弹复合视觉与星级卡对照演示板');

    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        overlay.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
    });

    const itemsHtml = BULLET_VISUAL_DEMO_PRESETS.map((preset, idx) => `
        <div class="bvd-item" data-bvd-idx="${idx}">
            <div class="bvd-stage-strip">
                <canvas class="bvd-canvas" data-bvd-canvas="${idx}" width="112" height="112"></canvas>
                <div class="bvd-item-meta">
                    <div class="bvd-item-title">${preset.title}</div>
                    <div class="bvd-item-hint">点卡片查精确层数</div>
                </div>
            </div>
            ${renderBulletCardHtml(preset.recipe, {
                index: idx,
                compact: true,
                badgeText: preset.tag,
                dataAttrs: `data-bvd-card="${idx}"`,
            })}
        </div>
    `).join('');

    overlay.innerHTML = `
        <div class="bvd-shell">
            <div class="bvd-header">
                <div class="bvd-title-wrap">
                    <div class="bvd-title">✦ 子弹视觉 × 四维星级对照板</div>
                    <div class="bvd-legend">
                        <span><i style="background:#ef4444"></i>伤</span>
                        <span><i style="background:#fde047"></i>连</span>
                        <span><i style="background:#f472b6"></i>弹</span>
                        <span><i style="background:#a855f7"></i>穿</span>
                        <span><i style="background:#f59e0b"></i>散</span>
                        <span><i style="background:#fb923c"></i>火</span>
                        <span><i style="background:#67e8f9"></i>冰</span>
                        <span><i style="background:#facc15"></i>雷</span>
                        <span><i style="background:#4ade80"></i>毒</span>
                    </div>
                </div>
                <button type="button" class="pf-mini-btn bvd-close-btn" data-bvd-close>关闭</button>
            </div>
            <div class="bvd-grid custom-scrollbar">${itemsHtml}</div>
        </div>
    `;

    let rafId = null;
    const close = () => {
        if (rafId) cancelAnimationFrame(rafId);
        overlay.remove();
    };

    overlay.querySelector('[data-bvd-close]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        close();
    });
    overlay.querySelectorAll('[data-bvd-card]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = Number(btn.dataset.bvdCard) || 0;
            const preset = BULLET_VISUAL_DEMO_PRESETS[idx];
            if (preset) openBulletAnatomyModal(game, preset.recipe);
        });
    });

    document.body.appendChild(overlay);

    const canvases = BULLET_VISUAL_DEMO_PRESETS.map((preset, idx) => ({
        preset,
        canvas: overlay.querySelector(`[data-bvd-canvas="${idx}"]`),
    }));

    const renderFrame = (ts) => {
        if (!document.body.contains(overlay)) return;
        const time = (ts || 0) / 1000;
        for (const { preset, canvas } of canvases) {
            if (!canvas) continue;
            const ctx = canvas.getContext('2d');
            if (!ctx) continue;
            const W = canvas.width;
            const H = canvas.height;
            ctx.clearRect(0, 0, W, H);
            // 暗蓝星盘底托，凸显强弹发光与白胚朴素对比
            const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 4, W * 0.5, H * 0.5, W * 0.5);
            bg.addColorStop(0, '#162544');
            bg.addColorStop(0.75, '#091122');
            bg.addColorStop(1, '#040812');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);

            const r = preset.recipe;
            const baseR = 23;
            if ((r.scatter || 0) > 0) {
                const offsets = getScatterStackOffsets(r.scatter, baseR);
                for (const off of offsets) {
                    drawCompositeAmmo(ctx, r, {
                        x: W * 0.5 + off.v,
                        y: H * 0.5 - off.u,
                        radius: Math.max(8, baseR * off.scale),
                        angle: -Math.PI / 2,
                        time,
                        animated: true,
                    });
                }
            } else {
                drawCompositeAmmo(ctx, r, {
                    x: W * 0.5,
                    y: H * 0.5,
                    radius: baseR,
                    angle: -Math.PI / 2,
                    time,
                    animated: true,
                });
            }
        }
        rafId = requestAnimationFrame(renderFrame);
    };
    rafId = requestAnimationFrame(renderFrame);
    return true;
}

if (typeof window !== 'undefined') {
    window.openBulletVisualDemoGallery = openBulletVisualDemoGallery;
}
