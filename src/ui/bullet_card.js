/**
 * src/ui/bullet_card.js — [v14.0] 四维可视化子弹卡（无灰边净光水平进度星条）、解剖弹窗与视觉验收演示板
 *
 * 人类 0.3 秒扫视优先架构（全站统一零撞色色盘）：
 *   - 顶部/左侧：36–40px 实装复合弹珠成像（getAmmoTokenCanvas）+ 中性阶位综合分徽章（绝不再用不明黄星）
 *   - 维度 1 · 火力（firepower）：基础伤害（赤红 #ef4444 ×1.0）+ 额外连射（蔚蓝 #60a5fa ×3.5），1★..5★ = 2 / 5 / 9 / 14 / 20
 *   - 维度 2 · 弹道（ballistics）：弹射（弹力粉 #f472b6 ×1.0）+ 穿透（穿甲紫 #a855f7 ×2.0）+ 散射（琥珀橙 #f59e0b ×2.6），1★..5★ = 2.5 / 6 / 11 / 17 / 24
 *   - 维度 3 · 元素（elements）：火（橙 #fb923c）+ 冰（青 #67e8f9）+ 雷（黄 #facc15，全站唯一黄色）+ 毒（绿 #4ade80），1★..5★ = 2 / 5 / 9 / 14 / 20
 *   - 星条样式（Ver 14.0）：5 颗无灰边精致五角星——未填充槽位为低对比内凹暗影小槽（rgba(15, 23, 42, 0.72)），填充星为纯粹饱满属性色+柔光高光渐变与柔和深色投影发光（支持半星/小数连续进度）
 *   - 维度 4 · 特殊形态（specials）：爆破/激光/超载/回响/八大超凡，独立高辨识角标（绝不混入星条）
 *   - 详情零冲突交互：支持独立右上角「详」按钮及战斗底部弹珠长按直接打开 openBulletAnatomyModal，不与选弹/切换冲突。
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
import { getAttributeIconSrcByKey } from '../bitmap_icons.js';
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
    multicast:    { name: '连射', short: '连', icon: '⏩', color: '#60a5fa', bg: 'rgba(96,165,250,0.22)', border: 'rgba(96,165,250,0.74)' },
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
    firepower: Object.freeze({ damage: '#ef4444', multicast: '#60a5fa' }),
    ballistics: Object.freeze({ bounce: '#f472b6', pierce: '#a855f7', scatter: '#f59e0b' }),
    elements: Object.freeze({ pyro: '#fb923c', cryo: '#67e8f9', lightning: '#facc15', venom: '#4ade80' }),
});

/**
 * [Ver 13.2] 三大维度 1★–5★ 权威分档标准与属性权重表（供星条计算、详情弹窗标尺与测试共享）
 * - 弹道维度：穿透（×2.0）与散射（×2.6）评分权重显著高于弹射（×1.0）
 * - 火力维度：伤害（红 ×1.0）+ 额外连射（蔚蓝 ×3.5），彻底分离雷霆黄
 * - 元素维度：火/冰/雷/毒（×1.0，多元素混修 +15% 协同）
 */
export const STAR_DIMENSION_RULES = Object.freeze({
    firepower: Object.freeze({
        key: 'firepower',
        label: '火力',
        weights: Object.freeze({ damage: 1.0, multicast: 3.5 }),
        thresholds: Object.freeze([2, 5, 9, 14, 20]),
        ruleText: '伤害×1 + 额外连射×3.5 ｜ 1★:2 · 2★:5 · 3★:9 · 4★:14 · 5★:20',
    }),
    ballistics: Object.freeze({
        key: 'ballistics',
        label: '弹道',
        weights: Object.freeze({ bounce: 1.0, pierce: 2.0, scatter: 2.6 }),
        thresholds: Object.freeze([2.5, 6, 11, 17, 24]),
        ruleText: '弹射×1 + 穿透×2.0 + 散射×2.6 ｜ 1★:2.5 · 2★:6 · 3★:11 · 4★:17 · 5★:24',
    }),
    elements: Object.freeze({
        key: 'elements',
        label: '元素',
        weights: Object.freeze({ pyro: 1.0, cryo: 1.0, lightning: 1.0, venom: 1.0 }),
        multiElementSynergyMult: 1.15,
        thresholds: Object.freeze([2, 5, 9, 14, 20]),
        ruleText: '火/冰/雷/毒×1（≥2元素+15%）｜ 1★:2 · 2★:5 · 3★:9 · 4★:14 · 5★:20',
    }),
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
 * [Ver 13.2] 将加权得分连续分段线性映射为 0.0..5.0 精确星级（支持水平进度条小数填充）
 * thresholds 为 5 档阈值 [t1, t2, t3, t4, t5]，对应 1★ / 2★ / 3★ / 4★ / 5★。
 */
export function scoreToExactStars(raw, thresholds) {
    if (!Number.isFinite(raw) || raw <= 0 || !Array.isArray(thresholds) || thresholds.length < 5) return 0;
    const [t1, t2, t3, t4, t5] = thresholds;
    if (raw >= t5) return 5.0;
    let exact = 0;
    if (raw <= t1) exact = raw / Math.max(0.001, t1);
    else if (raw <= t2) exact = 1 + (raw - t1) / Math.max(0.001, t2 - t1);
    else if (raw <= t3) exact = 2 + (raw - t2) / Math.max(0.001, t3 - t2);
    else if (raw <= t4) exact = 3 + (raw - t3) / Math.max(0.001, t4 - t3);
    else exact = 4 + (raw - t4) / Math.max(0.001, t5 - t4);
    return Math.max(0, Math.min(5, Math.round(exact * 100) / 100));
}

/**
 * 构建单维度连续水平星条数据（同时保留 stars 整数与 starColors 兼容旧接口）：
 * - exactStars: 0.0..5.0 连续星级，fillPercent = exactStars / 5 * 100
 * - segments: 严格和为 1 的占比切分，用于水平进度条左→右无缝分色渲染
 */
function buildStarDimension(key, label, entries, rule, synergyMult = 1) {
    const thresholds = rule.thresholds;
    const active = entries.filter(e => e.weight > 0 && e.value > 0);
    const baseWeight = active.reduce((s, e) => s + e.weight, 0);
    const totalWeight = Math.round(baseWeight * synergyMult * 100) / 100;
    const exactStars = scoreToExactStars(totalWeight, thresholds);
    const stars = totalWeight > 0 ? Math.max(1, Math.min(5, Math.round(exactStars))) : 0;
    const fillPercent = Math.max(0, Math.min(100, Math.round((exactStars / 5) * 1000) / 10));

    if (totalWeight <= 0 || baseWeight <= 0) {
        return {
            key,
            label,
            stars: 0,
            exactStars: 0,
            fillPercent: 0,
            maxStars: 5,
            raw: 0,
            thresholds,
            ruleText: rule.ruleText,
            segments: [],
            starColors: [],
        };
    }

    // 1. 精确占比（总和严格 = 1，按主导权重降序，水平条从左至右由主到次铺开）
    const segments = active
        .map(item => ({
            key: item.key,
            label: item.label,
            value: item.value,
            weight: item.weight,
            ratio: item.weight / baseWeight,
            color: item.color,
            starCount: 0,
        }))
        .sort((a, b) => b.weight - a.weight);

    // 2. 兼容整数 starColors（最大余数法）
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

    const starColors = [];
    for (const seg of segments) {
        for (let c = 0; c < seg.starCount; c++) {
            starColors.push(seg.color);
        }
    }

    return {
        key,
        label,
        stars,
        exactStars,
        fillPercent,
        maxStars: 5,
        raw: totalWeight,
        thresholds,
        ruleText: rule.ruleText,
        segments,
        starColors,
    };
}

/**
 * [v13.2] 权威四维星级可视化子弹评分函数
 * 供 dom_cards.js / bullet_showcase.js / hud.js / ammo_vault.js / plinko_fusion_ui.js / emplacement.js 全局共用。
 */
export function computeBulletStarProfile(recipe = {}) {
    const r = recipe && typeof recipe === 'object' ? recipe : {};
    const rawDmg = r.damage === 0 ? 0 : Math.max(1, Math.round(Number(r.damage) || 1));
    const extraMulticast = getExtraMulticast(r, { respectSingleLock: true });

    // 维度 1 · 火力（赤红 #ef4444 = 伤害×1.0，蔚蓝 #60a5fa = 额外连射×3.5）
    const fpRule = STAR_DIMENSION_RULES.firepower;
    const firepower = buildStarDimension(
        'firepower',
        fpRule.label,
        [
            { key: 'damage', label: '伤害', value: rawDmg, weight: rawDmg * fpRule.weights.damage, color: BULLET_STAR_COLORS.firepower.damage },
            { key: 'multicast', label: '连射', value: extraMulticast, weight: extraMulticast * fpRule.weights.multicast, color: BULLET_STAR_COLORS.firepower.multicast },
        ],
        fpRule
    );

    // 维度 2 · 弹道（弹力粉 #f472b6 = 弹射×1.0，穿甲紫 #a855f7 = 穿透×2.0，琥珀橙 #f59e0b = 散射×2.6）
    const bounce = _nonNegInt(r.bounce);
    const pierce = _nonNegInt(r.pierce);
    const scatter = _nonNegInt(r.scatter);
    const balRule = STAR_DIMENSION_RULES.ballistics;
    const ballistics = buildStarDimension(
        'ballistics',
        balRule.label,
        [
            { key: 'bounce', label: '弹射', value: bounce, weight: bounce * balRule.weights.bounce, color: BULLET_STAR_COLORS.ballistics.bounce },
            { key: 'pierce', label: '穿透', value: pierce, weight: pierce * balRule.weights.pierce, color: BULLET_STAR_COLORS.ballistics.pierce },
            { key: 'scatter', label: '散射', value: scatter, weight: scatter * balRule.weights.scatter, color: BULLET_STAR_COLORS.ballistics.scatter },
        ],
        balRule
    );

    // 维度 3 · 元素（橙火 / 青冰 / 黄雷 / 绿毒，≥2 种元素享 +15% 混修协同）
    const pyro = _nonNegInt(r.pyro);
    const cryo = _nonNegInt(r.cryo);
    const lightning = _nonNegInt(r.lightning);
    const venom = _nonNegInt(r.venom);
    const elemKinds = (pyro > 0 ? 1 : 0) + (cryo > 0 ? 1 : 0) + (lightning > 0 ? 1 : 0) + (venom > 0 ? 1 : 0);
    const elRule = STAR_DIMENSION_RULES.elements;
    const elements = buildStarDimension(
        'elements',
        elRule.label,
        [
            { key: 'pyro', label: '火焰', value: pyro, weight: pyro * elRule.weights.pyro, color: BULLET_STAR_COLORS.elements.pyro },
            { key: 'cryo', label: '冰霜', value: cryo, weight: cryo * elRule.weights.cryo, color: BULLET_STAR_COLORS.elements.cryo },
            { key: 'lightning', label: '闪电', value: lightning, weight: lightning * elRule.weights.lightning, color: BULLET_STAR_COLORS.elements.lightning },
            { key: 'venom', label: '剧毒', value: venom, weight: venom * elRule.weights.venom, color: BULLET_STAR_COLORS.elements.venom },
        ],
        elRule,
        elemKinds >= 2 ? elRule.multiElementSynergyMult : 1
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

    // 综合星级（1..5，基于连续精确星级 + 特殊/超凡正向加权，绝不因精炼消耗层数而降级）
    const fusionTier = getFusionTier(r);
    const nonRefineSpecialsCount = specials.filter(s => !s.isRefine).length;
    const refineBonus = refinedForms.reduce((sum, rb) => sum + 1.45 + rb.rank * 0.85, 0);
    const weighted = firepower.exactStars + ballistics.exactStars + elements.exactStars
        + Math.min(4.2, nonRefineSpecialsCount * 1.6)
        + Math.min(6.0, refineBonus)
        + (fusionTier > 0 ? Math.min(1.5, fusionTier * 0.5) : 0);
    const overallExact = Math.max(0.5, Math.min(5.0, Math.round((weighted / 2.4) * 10) / 10));
    let overallStars = 1;
    if (weighted > 9.8) overallStars = 5;
    else if (weighted > 6.8) overallStars = 4;
    else if (weighted > 4.0) overallStars = 3;
    else if (weighted > 1.8) overallStars = 2;

    const tierKey = overallStars >= 4 ? 'S' : overallStars === 3 ? 'A' : overallStars === 2 ? 'B' : 'C';

    return {
        overallStars,
        overallExact,
        tierKey,
        firepower,
        ballistics,
        elements,
        specials,
        refinedForms,
        dimensions: [firepower, ballistics, elements],
        isPlainBlank: firepower.exactStars <= 0.6 && ballistics.exactStars === 0 && elements.exactStars === 0 && specials.length === 0,
    };
}

let _starSvgUid = 0;

function _fiveStarPoints(cx, cy, outerR, innerR) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
    }
    return pts.join(' ');
}

const FIVE_STAR_POLYGONS = Object.freeze(
    [10, 30, 50, 70, 90].map(cx => _fiveStarPoints(cx, 9, 7.9, 3.55))
);

/**
 * [Ver 14.0] 渲染「无灰边 · 内凹暗影槽 + 饱满柔光属性进度」5 星 SVG：
 * - 彻底移除旧版刺眼灰描边（零 polygon stroke）
 * - 未填充槽位：内凹暗影深色小槽（rgba(15, 23, 42, 0.72) + 柔和内凹明暗渐变），低对比克制干净
 * - 填充星（filled）：纯粹饱满的属性纯色/分段色 + 宝石光泽高光渐变 + 柔和深色投影发光（连续支持半星与小数进度）
 */
export function renderStarBarSvg(dim, { compact = false } = {}) {
    const uid = ++_starSvgUid;
    const clipId = `vbc-sc-${uid}`;
    const recessGradId = `vbc-sr-${uid}`;
    const glossGradId = `vbc-sg-${uid}`;
    const fillW = Math.max(0, Math.min(100, Number(dim?.fillPercent ?? ((Number(dim?.stars) || 0) * 20))));
    const segs = Array.isArray(dim?.segments) ? dim.segments : [];
    let cursorX = 0;
    const fillRects = [];
    if (fillW > 0 && segs.length > 0) {
        segs.forEach((seg, idx) => {
            const isLast = idx === segs.length - 1;
            const w = isLast ? Math.max(0, fillW - cursorX) : Math.max(0, fillW * seg.ratio);
            if (w > 0.05) {
                fillRects.push(`<rect x="${cursorX.toFixed(2)}" y="0" width="${(w + (isLast ? 0 : 0.35)).toFixed(2)}" height="18" fill="${seg.color}"/>`);
            }
            cursorX += w;
        });
    }
    const primaryGlow = (fillW > 0 && segs[0]?.color) ? segs[0].color : 'transparent';
    const clipPolys = FIVE_STAR_POLYGONS.map(pts => `<polygon points="${pts}"/>`).join('');
    const fillLayerHtml = (fillW > 0 && fillRects.length > 0)
        ? `<g class="vbc-star-fill-layer">
            <g clip-path="url(#${clipId})">
                ${fillRects.join('')}
                <rect x="0" y="0" width="${fillW.toFixed(2)}" height="18" fill="url(#${glossGradId})"/>
            </g>
        </g>`
        : '';

    return `<svg class="vbc-star-bar-svg ${compact ? 'is-compact' : ''} ${fillW > 0 ? 'has-fill' : 'is-unfilled'}" style="--vbc-star-glow:${primaryGlow};" viewBox="0 0 100 18" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
            <clipPath id="${clipId}">${clipPolys}</clipPath>
            <linearGradient id="${recessGradId}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="rgba(2, 6, 23, 0.62)"/>
                <stop offset="55%" stop-color="rgba(15, 23, 42, 0.14)"/>
                <stop offset="100%" stop-color="rgba(51, 65, 85, 0.22)"/>
            </linearGradient>
            <linearGradient id="${glossGradId}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="rgba(255, 255, 255, 0.34)"/>
                <stop offset="46%" stop-color="rgba(255, 255, 255, 0.04)"/>
                <stop offset="100%" stop-color="rgba(2, 6, 23, 0.26)"/>
            </linearGradient>
        </defs>
        <g class="vbc-star-recess-layer" clip-path="url(#${clipId})">
            <rect x="0" y="0" width="100" height="18" fill="rgba(15, 23, 42, 0.72)"/>
            <rect x="0" y="0" width="100" height="18" fill="url(#${recessGradId})"/>
        </g>
        ${fillLayerHtml}
    </svg>`;
}

/**
 * 渲染单行 5 星无灰边水平进度条 HTML
 */
export function renderStarRowHtml(dim, { compact = false, showNumeric = false, showRule = false } = {}) {
    const exactLabel = dim.exactStars > 0 ? `${dim.exactStars.toFixed(1)}★` : '0★';
    return `<div class="vbc-star-row ${dim.exactStars <= 0 ? 'is-zero' : ''} ${compact ? 'is-compact' : ''}" data-dim="${dim.key}" data-exact-stars="${dim.exactStars}" data-fill-pct="${dim.fillPercent}">
        <span class="vbc-star-lbl">${dim.label}</span>
        <span class="vbc-star-pips" aria-label="${dim.label}${exactLabel}">${renderStarBarSvg(dim, { compact })}</span>
        ${showNumeric ? `<span class="vbc-star-num">${exactLabel}</span>` : ''}
    </div>${showRule && dim.ruleText ? `<div class="vbc-star-rule-hint">${dim.ruleText}</div>` : ''}`;
}

/**
 * [Ver 14.0] 构建战斗底部放大弹珠正下方的「具体属性标签 chips」模型（如 伤8 / 火3 / 穿2 / 弹4 / ×2连 / 疾风Ⅰ）
 * 所有前景文字均保证在深曜石底（#0d1320）上 ≥ 10:1 WCAG 2.1 AAA 对比度。
 */
const COMPACT_CHIP_COLORS = Object.freeze({
    damage:       { text: '#fca5a5', dot: '#ef4444' },
    multicast:    { text: '#93c5fd', dot: '#60a5fa' },
    pyro:         { text: '#fdba74', dot: '#fb923c' },
    cryo:         { text: '#a5f3fc', dot: '#67e8f9' },
    lightning:    { text: '#fef08a', dot: '#facc15' },
    venom:        { text: '#86efac', dot: '#4ade80' },
    pierce:       { text: '#d8b4fe', dot: '#a855f7' },
    bounce:       { text: '#f9a8d4', dot: '#f472b6' },
    scatter:      { text: '#fcd34d', dot: '#f59e0b' },
    laser:        { text: '#7dd3fc', dot: '#38bdf8' },
    explosive:    { text: '#fca5a5', dot: '#f97316' },
    overcharge:   { text: '#bae6fd', dot: '#38bdf8' },
    echo:         { text: '#e2e8f0', dot: '#cbd5e1' },
    wind:         { text: '#99f6e4', dot: '#2dd4bf' },
    flying_sword: { text: '#bae6fd', dot: '#38bdf8' },
    rainbow:      { text: '#fde68a', dot: '#f0abfc' },
    matryoshka:   { text: '#e9d5ff', dot: '#c084fc' },
});

export function buildCompactBulletAttrChips(recipe = {}, { maxChips = 4 } = {}) {
    if (!recipe || typeof recipe !== 'object') return [];
    const cap = Math.max(2, Math.floor(Number(maxChips) || 4));
    const dmg = Math.max(1, Math.round(Number(recipe.damage) || 1));
    const extraMulticast = getExtraMulticast(recipe, { respectSingleLock: true });
    const totalShots = getTotalShotCount(recipe);
    const refinedForms = getRefinedFormBadges(recipe);
    const refinedKeySet = new Set(refinedForms.map(rb => rb.key));

    const chips = [];
    // 1. 必显伤害
    chips.push({
        key: 'damage',
        label: `伤${dmg}`,
        name: '基础伤害',
        value: dmg,
        color: COMPACT_CHIP_COLORS.damage.text,
        dotColor: COMPACT_CHIP_COLORS.damage.dot,
        iconSrc: getAttributeIconSrcByKey('damage'),
        isRefine: false,
    });
    // 2. 连射（严格遵循 Ver 12.0：单发不显 ×1 / 连）
    if (extraMulticast > 0) {
        chips.push({
            key: 'multicast',
            label: `×${totalShots}连`,
            name: `连射+${extraMulticast}`,
            value: totalShots,
            color: COMPACT_CHIP_COLORS.multicast.text,
            dotColor: COMPACT_CHIP_COLORS.multicast.dot,
            iconSrc: getAttributeIconSrcByKey('multicast'),
            isRefine: false,
        });
    }
    // 3. 超凡形态（高辨识暗金标）
    for (const rb of refinedForms) {
        chips.push({
            key: rb.key,
            label: `${rb.short}${rb.rankRoman}`,
            name: `${rb.name}${rb.rankRoman}`,
            value: rb.rank,
            color: rb.color || '#fde68a',
            dotColor: '#fbbf24',
            iconSrc: getAttributeIconSrcByKey(rb.key),
            isRefine: true,
        });
    }
    // 4. 具体数值属性（按层数降序，直出 属性短名+数值）
    const numericCandidates = [
        ['pyro', '火', _nonNegInt(recipe.pyro)],
        ['cryo', '冰', _nonNegInt(recipe.cryo)],
        ['lightning', '雷', _nonNegInt(recipe.lightning)],
        ['venom', '毒', _nonNegInt(recipe.venom)],
        ['pierce', '穿', _nonNegInt(recipe.pierce)],
        ['scatter', '散', _nonNegInt(recipe.scatter)],
        ['bounce', '弹', _nonNegInt(recipe.bounce)],
        ['laser', '光', recipe.isLaser ? Math.max(1, _nonNegInt(recipe.laser)) : _nonNegInt(recipe.laser)],
        ['explosive', '爆', recipe.explosive === true ? 1 : _nonNegInt(recipe.explosive)],
        ['overcharge', '载', _nonNegInt(recipe.overcharge)],
        ['echo', '响', _nonNegInt(recipe.echo)],
    ].filter(([, , val]) => val > 0);

    if (!refinedKeySet.has('wind') && (recipe.wind === true || _nonNegInt(recipe.wind) > 0)) {
        numericCandidates.push(['wind', '风', Math.max(1, _nonNegInt(recipe.wind))]);
    }
    if (!refinedKeySet.has('sword') && (recipe.type === 'flying_sword' || recipe._replaceWithSonSword || _nonNegInt(recipe.flying_sword) > 0)) {
        numericCandidates.push(['flying_sword', '剑', Math.max(1, _nonNegInt(recipe.flying_sword))]);
    }
    if (!refinedKeySet.has('prism') && (recipe._prismRefined || recipe.rainbow || recipe.type === 'rainbow')) {
        numericCandidates.push(['rainbow', '棱', 1]);
    }
    if (recipe.isMatryoshka) {
        numericCandidates.push(['matryoshka', '娃', 1]);
    }

    numericCandidates.sort((a, b) => b[2] - a[2]);
    for (const [key, shortName, val] of numericCandidates) {
        const pal = COMPACT_CHIP_COLORS[key] || { text: '#e2e8f0', dot: '#94a3b8' };
        const showVal = !(key === 'rainbow' || key === 'matryoshka') && (val > 0);
        chips.push({
            key,
            label: showVal ? `${shortName}${val}` : shortName,
            name: getAttrMeta(key).name,
            value: val,
            color: pal.text,
            dotColor: pal.dot,
            iconSrc: getAttributeIconSrcByKey(key),
            isRefine: false,
        });
    }

    if (chips.length <= cap) return chips;
    const kept = chips.slice(0, cap - 1);
    const hidden = chips.slice(cap - 1);
    kept.push({
        key: 'more',
        label: `+${hidden.length}`,
        name: hidden.map(c => c.label).join(' · '),
        value: hidden.length,
        color: '#e2e8f0',
        dotColor: '#94a3b8',
        iconSrc: null,
        isRefine: false,
        isMore: true,
    });
    return kept;
}

/**
 * [Ver 13.2] 渲染综合阶位与评级徽章（中性银灰/青/紫/铂金阶位，彻底告别不明黄色星星）
 */
export function renderOverallStarsHtml(overallStars = 1, { tierKey = null, exactScore = null } = {}) {
    const n = Math.max(1, Math.min(5, Math.round(Number(overallStars) || 1)));
    const resolvedTier = tierKey || (n >= 4 ? 'S' : n === 3 ? 'A' : n === 2 ? 'B' : 'C');
    const scoreText = Number.isFinite(Number(exactScore)) ? Number(exactScore).toFixed(1) : `${n}.0`;
    return `<span class="vbc-overall-stars vbc-tier-pill tier-${resolvedTier}" data-overall-stars="${n}" aria-label="综合${resolvedTier}级 ${scoreText}分"><span class="vbc-tier-letter">${resolvedTier}</span><span class="vbc-tier-score">${scoreText}</span></span>`;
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
 * [Ver 13.3] 渲染全站统一四维星级可视化弹药卡 HTML（固定四角点位 + 紧凑高密结构）：
 * - 左上角：位置/状态标（出战 #1 / 库存 #2 / 试射中 / 主弹 / 副弹）+ 熔阶/留弹
 * - 右上角：中性综合阶位徽章（C 0.5 ~ S 5.0）+ 独立零冲突「详」按钮
 * - 中部行：34–38px 真形态弹珠圆井 + 弹名（单行不换行）+ 核心伤害/连发与上下文状态（伤5 ×2 · 淬火 20%）
 * - 底部区：可选超凡/特殊角标行 + 3 行统一灰描边连续水平 5 星进度条（火力 / 弹道 / 元素）
 * 适配 375×667 全部场景：选弹、预演、弹药库、倍率熔炉、概率淬火、战斗底栏与演示画廊。
 */
export function renderBulletCardHtml(recipe, options = {}) {
    const {
        index = 0,
        role = '',          // 'chamber' | 'reserve' | 'primary' | 'donor' | ''
        badgeText = '',     // 如 '出战 #1' / '主弹' / '副弹' / '试射中'
        statusBadgeHtml = '', // 上下文短状态徽标（如 ✦淬20% / 🔒已炼 / 拆4珠）
        compact = false,
        selected = false,
        disabled = false,
        disabledReason = '',
        showInfoBtn = false,
        infoBtnAttrs = '',
        extraClass = '',
        dataAttrs = '',
        tokenSize = compact ? 34 : 38,
    } = options;

    if (!recipe) {
        return `<div class="vbc-card vbc-empty ${compact ? 'is-compact' : ''} ${extraClass}" ${dataAttrs}>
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

    const maxSpecials = compact ? 2 : 3;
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
    const infoBtnHtml = showInfoBtn
        ? `<button type="button" class="vbc-info-btn" data-vbc-info-btn="true" aria-label="查看${m.shapeLabel}详细属性" title="查看详细属性" ${infoBtnAttrs}>详</button>`
        : '';

    // 严守 Ver 12.0 规则：单发弹（extraMulticast === 0）绝不出现 ×1 或 连射 字样
    const multiPart = m.extraMulticast > 0
        ? `<span class="vbc-stat-multi">×${m.hits}</span>`
        : '';
    const statsInlineHtml = `<div class="vbc-stats-inline">
        <span class="vbc-stat-dmg">伤${m.dmg}</span>${multiPart}${statusBadgeHtml || ''}${disabledReason ? `<span class="vbc-disabled-msg">${disabledReason}</span>` : ''}
    </div>`;

    const starRowsHtml = sp.dimensions.map(dim => renderStarRowHtml(dim, { compact })).join('');
    const outerTag = showInfoBtn ? 'div' : 'button';
    const outerAttrs = showInfoBtn
        ? `role="button" tabindex="${disabled ? '-1' : '0'}" ${disabled ? 'aria-disabled="true"' : ''}`
        : `type="button" ${disabled ? 'disabled aria-disabled="true"' : ''}`;

    return `<${outerTag} class="vbc-card vbc-star-card tier-${sp.tierKey} ${roleClass} ${selClass} ${compact ? 'is-compact' : ''} ${disabled ? 'is-disabled' : ''} ${showInfoBtn ? 'has-info-btn' : ''} ${extraClass}"
        style="--vbc-accent:${m.primaryMeta.color};--vbc-accent-bg:${m.primaryMeta.bg};"
        data-overall-stars="${sp.overallStars}"
        ${outerAttrs} ${dataAttrs}>
        ${infoBtnHtml}
        <div class="vbc-corner-bar">
            <div class="vbc-corner-left">${topBadge}${tierBadge}${carryTag}</div>
            <div class="vbc-corner-right">${renderOverallStarsHtml(sp.overallStars, { tierKey: sp.tierKey, exactScore: sp.overallExact })}</div>
        </div>
        <div class="vbc-top-row">
            ${orbVisual}
            <div class="vbc-head-right">
                <div class="vbc-name-line">
                    <span class="vbc-name">${m.shapeLabel}</span>
                </div>
                ${statsInlineHtml}
            </div>
        </div>
        ${specialRow}
        <div class="vbc-star-matrix">${starRowsHtml}</div>
    </${outerTag}>`;
}

/**
 * [Ver 13.3] 渲染未觉醒「？？？ 形态」神秘淬火预览卡（与统一子弹卡同框高、绝不剧透形态真名）
 */
export function renderMysteryForgedCardHtml(baseRecipe, { chancePct = 10, badgeText = '未知态', sourceHint = '' } = {}) {
    const m = buildBulletCardModel(baseRecipe || {}, 0);
    const sp = m.starProfile;
    const starRowsHtml = sp.dimensions.map(dim => renderStarRowHtml(dim, { compact: true })).join('');
    return `<div class="vbc-card vbc-star-card is-compact is-mystery" tabindex="-1">
        <div class="vbc-corner-bar">
            <div class="vbc-corner-left"><span class="vbc-role-tag">${badgeText}</span></div>
            <div class="vbc-corner-right"><span class="vbc-tier-pill">？</span></div>
        </div>
        <div class="vbc-top-row">
            <span class="vbc-token-frame is-mystery-orb" aria-hidden="true">？</span>
            <div class="vbc-head-right">
                <div class="vbc-name-line"><span class="vbc-name">？？？ 形态</span></div>
                <div class="vbc-stats-inline">
                    <span class="vbc-stat-mystery">感应 ${chancePct}%</span>
                    ${sourceHint ? `<span class="vbc-stat-sub">${sourceHint}</span>` : ''}
                </div>
            </div>
        </div>
        <div class="vbc-specials-row"><span class="vbc-special-tag is-mystery-tag">◈ 未知超凡</span></div>
        <div class="vbc-star-matrix">${starRowsHtml}</div>
    </div>`;
}

/**
 * 打开移动端友好的「弹药解剖弹窗」（保留全部精确层数、1★–5★ 分档规则标尺、单发出膛预估与上下文动作）
 * 支持传 ammoIndex（弹匣索引）或直接传入 recipe 对象（供选弹/库存/预演/演示板查看详情）。
 */
export function openBulletAnatomyModal(game, ammoIndexOrRecipe = 0, options = {}) {
    if (typeof document === 'undefined') return false;
    const isDirectRecipe = ammoIndexOrRecipe && typeof ammoIndexOrRecipe === 'object';
    const queue = Array.isArray(game?.ammoQueue) ? game.ammoQueue : [];
    const ammoIndex = isDirectRecipe ? -1 : Number(ammoIndexOrRecipe) || 0;
    const recipe = isDirectRecipe ? ammoIndexOrRecipe : (queue[ammoIndex] || queue[0]);
    if (!recipe) return false;
    const { isSelected = null, onToggleSelect = null } = options || {};

    const existing = document.getElementById('bullet-anatomy-overlay');
    if (existing) existing.remove();

    const m = buildBulletCardModel(recipe, Math.max(0, ammoIndex));
    const sp = m.starProfile;
    const tokenUrl = getAmmoTokenDataUrl(recipe, 52);
    let shotEstimate = '';
    if (!isDirectRecipe) {
        try {
            const shot = readQueuedShot(game, queue, ammoIndex, ammoIndex === 0);
            if (shot) shotEstimate = `出膛预估：${shot.power} · ${shot.burst}`;
        } catch { /* fallback */ }
    }

    const allRows = [];
    allRows.push({
        key: 'damage',
        icon: '💎',
        name: '基础伤害',
        val: `${m.dmg}`,
        color: '#fca5a5',
        codexId: 'truth_core_ammo_replace',
    });
    if (m.extraMulticast > 0) {
        allRows.push({
            key: 'multicast',
            icon: '⏩',
            name: `连射+${m.extraMulticast}`,
            val: `×${m.hits}`,
            color: '#93c5fd',
            codexId: 'truth_core_ammo_replace',
        });
    }
    for (const entry of m.traits) {
        const meta = getAttrMeta(entry.key);
        allRows.push({
            key: entry.key,
            icon: meta.icon,
            name: meta.name,
            val: `×${entry.value}`,
            color: meta.color,
            codexId: entry.key,
        });
    }
    for (const spec of sp.specials) {
        if (spec.isRefine) {
            allRows.push({
                key: spec.key,
                icon: spec.icon,
                name: `${spec.fullName || spec.label}`,
                val: `${spec.rankRoman || spec.value}阶`,
                color: spec.color,
                codexId: 'truth_core_refinement',
            });
            continue;
        }
        if (allRows.some(r => r.name === spec.label)) continue;
        allRows.push({
            key: spec.key,
            icon: spec.icon,
            name: spec.label,
            val: spec.value > 1 ? `×${spec.value}` : '✓',
            color: spec.color,
            codexId: spec.key,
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

    const slotTag = !isDirectRecipe
        ? (ammoIndex === 0 ? ' · 当前主膛' : ` · 候弹 #${ammoIndex + 1}`)
        : '';

    overlay.innerHTML = `
        <div class="vbc-anatomy-sheet">
            <div class="vbc-anatomy-head">
                <div class="vbc-anatomy-title-wrap">
                    ${headOrbHtml}
                    <div>
                        <div class="vbc-anatomy-title">${m.shapeLabel}${slotTag}${m.tier > 0 ? ` <span class="vbc-tier">熔${m.tier}阶</span>` : ''}</div>
                        <div class="vbc-anatomy-sub">${renderOverallStarsHtml(sp.overallStars, { tierKey: sp.tierKey, exactScore: sp.overallExact })} · ${shotEstimate || m.statsBadge}</div>
                    </div>
                </div>
                <button type="button" class="vbc-anatomy-close pf-mini-btn" aria-label="关闭">✕</button>
            </div>
            <div class="vbc-anatomy-stars-box">
                ${sp.dimensions.map(d => renderStarRowHtml(d, { compact: false, showNumeric: true, showRule: true })).join('')}
                ${sp.specials.length > 0 ? `<div class="vbc-specials-row">${sp.specials.map(s => (
                    s.isRefine
                        ? `<span class="vbc-special-tag vbc-refine-chip is-rank-${s.rank}" data-refine-form="${s.key}" data-refine-rank="${s.rank}" style="color:${s.color};">${s.icon}${s.label}</span>`
                        : `<span class="vbc-special-tag" style="color:${s.color};background:${s.bg};border-color:${s.border};">${s.icon}${s.label}</span>`
                )).join('')}</div>` : ''}
            </div>
            <div class="vbc-anatomy-list vbc-anatomy-icon-grid">
                ${allRows.map(row => {
                    const attrSrc = row.key ? getAttributeIconSrcByKey(row.key) : null;
                    const iconVisual = attrSrc
                        ? `<img src="${attrSrc}" alt="${row.name}" class="vbc-anatomy-row-img" />`
                        : `<span class="vbc-anatomy-row-icon">${row.icon}</span>`;
                    return `
                    <button type="button" class="vbc-anatomy-row vbc-anatomy-tile" data-anatomy-codex="${row.codexId || ''}" title="点击查看${row.name}图鉴说明">
                        ${iconVisual}
                        <span class="vbc-anatomy-row-name" style="color:${row.color};">${row.name}</span>
                        <span class="vbc-anatomy-row-val" style="color:${row.color};">${row.val}</span>
                    </button>
                `;
                }).join('')}
            </div>
            <div class="vbc-anatomy-foot">
                ${typeof onToggleSelect === 'function' ? `<button type="button" class="pf-btn-primary vbc-anatomy-action vbc-anatomy-select">${isSelected ? '取消选择此弹' : '✓ 选择此弹上阵'}</button>` : ''}
                ${(!isDirectRecipe && ammoIndex > 0) ? `<button type="button" class="pf-btn-primary vbc-anatomy-action vbc-anatomy-swap">⚡ 切换此弹入膛</button>` : ''}
                <button type="button" class="pf-mini-btn vbc-anatomy-codex" data-anatomy-open-book>📖 图鉴</button>
                <button type="button" class="pf-btn-secondary vbc-anatomy-action vbc-anatomy-ok">关闭</button>
            </div>
        </div>
    `;

    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.vbc-anatomy-close')?.addEventListener('click', close);
    overlay.querySelector('.vbc-anatomy-ok')?.addEventListener('click', close);
    overlay.querySelector('[data-anatomy-open-book]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const firstCodex = allRows.find(r => r.codexId)?.codexId || 'pyro';
        game?.ui_openTruthBook?.({ fromOverlay: true, entryId: firstCodex });
    });
    overlay.querySelectorAll('[data-anatomy-codex]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const cid = btn.dataset.anatomyCodex;
            if (cid) game?.ui_openTruthBook?.({ fromOverlay: true, entryId: cid });
        });
    });
    overlay.querySelector('.vbc-anatomy-select')?.addEventListener('click', () => {
        close();
        onToggleSelect?.();
    });
    overlay.querySelector('.vbc-anatomy-swap')?.addEventListener('click', () => {
        close();
        if (typeof game?.combat_swapAmmoSlot === 'function') {
            game.combat_swapAmmoSlot(ammoIndex);
        } else if (typeof game?.ui_swapAmmoToChamber === 'function') {
            game.ui_swapAmmoToChamber(ammoIndex);
        }
    });

    // [Ver 13.2b] 统一挂载到 document.body 并置顶（z-index 10080），彻底杜绝在特效画廊/实弹预演/倍率熔炉弹层内点「详」被遮挡
    (document.body || document.getElementById('game-container')).appendChild(overlay);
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
                        <span><i style="background:#60a5fa"></i>连</span>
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
