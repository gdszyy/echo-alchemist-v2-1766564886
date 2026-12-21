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
import { resolveMarbleTier } from '../render/marble_craft_renderer.js';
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
import { drawCompositeAmmo, getScatterFormation } from '../render/composite_ammo_visuals.js';
import { REFINEMENT_RECIPES } from '../combat/ammo_refinement.js';
// [Ver 17.1] 单层特殊属性与浓缩转化徽标（唯一事实源）
import * as AttrScaling from '../combat/attribute_scaling.js';
const { getCondensedBadges, getSingleLayerSpecialBadges } = AttrScaling;

/** 单层特殊属性：永远 1 层，UI 只显示名称/图标，绝不拼「超载5 / 回响3 / 激光4」 */
export const SINGLE_LAYER_BADGE_KEYS = Object.freeze(['laser', 'overcharge', 'echo']);

/**
 * [P1 #11] 138px 选弹轨卡片的三段字号层级（收敛旧版 8 / 8.5 / 9 / 10 / 11px 五级混排）：
 *  - primary   11px #fef3c7  主层级：弹名 + 伤害核心
 *  - secondary 10px #e2c78c  次层级：关键词条 / 倍率
 *  - tertiary   9px #9ca3af  辅层级：熔阶 / 星条标题 / 综合分小数（杜绝 8px 不可读小数）
 * 样式以行内声明下发：`.vbc-*` 规则表在 src/styles/plinko_fusion.css，不在本次写入白名单内。
 */
export const BULLET_CARD_TYPE_SCALE = Object.freeze({
    primary: 'font-size:11px;color:#fef3c7;',
    secondary: 'font-size:10px;color:#e2c78c;',
    tertiary: 'font-size:9px;color:#9ca3af;',
});

export const BULLET_ATTR_META = {
    pyro:         { name: '火焰', short: '火', icon: '▲', color: '#fb923c', bg: 'rgba(251,146,60,0.22)', border: 'rgba(251,146,60,0.72)' },
    cryo:         { name: '冰霜', short: '冰', icon: '◇', color: '#67e8f9', bg: 'rgba(103,232,249,0.22)', border: 'rgba(103,232,249,0.72)' },
    lightning:    { name: '闪电', short: '雷', icon: 'ϟ', color: '#facc15', bg: 'rgba(250,204,21,0.24)', border: 'rgba(250,204,21,0.74)' },
    venom:        { name: '剧毒', short: '毒', icon: '▼', color: '#4ade80', bg: 'rgba(74,222,128,0.22)', border: 'rgba(74,222,128,0.72)' },
    bounce:       { name: '弹射', short: '弹', icon: '⌒', color: '#f472b6', bg: 'rgba(244,114,182,0.22)', border: 'rgba(244,114,182,0.72)' },
    pierce:       { name: '穿透', short: '穿', icon: '➚', color: '#a855f7', bg: 'rgba(168,85,247,0.24)', border: 'rgba(168,85,247,0.72)' },
    scatter:      { name: '散射', short: '散', icon: '⋰', color: '#f59e0b', bg: 'rgba(245,158,11,0.22)', border: 'rgba(245,158,11,0.72)' },
    laser:        { name: '激光', short: '光', icon: '═', color: '#38bdf8', bg: 'rgba(56,189,248,0.24)', border: 'rgba(56,189,248,0.75)', singleLayer: true },
    echo:         { name: '回响', short: '响', icon: '◎', color: '#e2e8f0', bg: 'rgba(203,213,225,0.22)', border: 'rgba(203,213,225,0.68)', singleLayer: true },
    multicast:    { name: '连射', short: '连', icon: '≫', color: '#60a5fa', bg: 'rgba(96,165,250,0.22)', border: 'rgba(96,165,250,0.74)' },
    damage:       { name: '增伤', short: '伤', icon: '†', color: '#ef4444', bg: 'rgba(239,68,68,0.22)', border: 'rgba(239,68,68,0.72)' },
    wind:         { name: '疾风', short: '风', icon: '≋', color: '#5eead4', bg: 'rgba(45,212,191,0.24)', border: 'rgba(45,212,191,0.75)' },
    explosive:    { name: '爆破', short: '爆', icon: '✷', color: '#fb683c', bg: 'rgba(249,115,22,0.26)', border: 'rgba(251,113,133,0.78)' },
    overcharge:   { name: '超载', short: '载', icon: 'ϟ', color: '#22d3ee', bg: 'rgba(56,189,248,0.24)', border: 'rgba(125,211,252,0.78)', singleLayer: true },
    flying_sword: { name: '飞剑', short: '剑', icon: '†', color: '#bae6fd', bg: 'rgba(56,189,248,0.24)', border: 'rgba(186,230,253,0.78)' },
    sword:        { name: '飞剑', short: '飞剑', icon: '†', color: '#bae6fd', bg: '#1a1305', border: '#fbbf24' },
    cluster:      { name: '集束星雨', short: '星雨', icon: '✧', color: '#fbbf24', bg: '#1a1305', border: '#fbbf24' },
    solar:        { name: '熔核', short: '熔核', icon: '◉', color: '#fdba74', bg: '#1a1305', border: '#fbbf24' },
    permafrost:   { name: '冰棺', short: '冰棺', icon: '◇', color: '#67e8f9', bg: '#1a1305', border: '#fbbf24' },
    tesla:        { name: '磁暴', short: '磁暴', icon: 'ϟ', color: '#fde047', bg: '#1a1305', border: '#fbbf24' },
    plague:       { name: '瘟疫', short: '瘟疫', icon: '◌', color: '#4ade80', bg: '#1a1305', border: '#fbbf24' },
    prism:        { name: '棱镜', short: '棱镜', icon: '△', color: '#f0abfc', bg: '#1a1305', border: '#fbbf24' },
    rainbow:      { name: '棱镜', short: '棱', icon: '△', color: '#fde68a', bg: 'rgba(250,204,21,0.22)', border: 'rgba(244,114,182,0.75)' },
    matryoshka:   { name: '套娃', short: '娃', icon: '◈', color: '#d8b4fe', bg: 'rgba(168,85,247,0.24)', border: 'rgba(192,132,252,0.75)' },
};

// meta.icon 为画布和纯文本通知保留单色字形，DOM 与雷达共用这套 24 单位轮廓。
const ATTR_GLYPHS = Object.freeze({
    damage: '<path fill="currentColor" stroke="none" d="M21 2l-1 7-9 8-4-4 8-10z"/><path d="M5 11l8 8M9 15l-6 6m-1-2 3 3"/>',
    multicast: '<path d="M3 4l8 8-8 8m10-16 8 8-8 8" stroke-width="3.8"/>',
    bounce: '<path d="M2 8q3 12 8 10Q17 15 18 4m-5 4 5-5 4 6M5 22h10"/><circle cx="6" cy="12" r="3.4" fill="currentColor"/>',
    pierce: '<path d="M3 21L19 5M4 7l4 4m5 5 4 4M9 4l2 2m7 7 2 2"/><path d="M12 5l9-2-2 9z" fill="currentColor"/>',
    scatter: '<path d="M12 21V4M3 8l9 13 9-13M2 12l1-5 5 1m8 0 5-1 1 5M9 6l3-4 3 4"/>',
    pyro: '<path fill="currentColor" stroke="none" d="M11 1c1 6-8 9-8 14a9 8 0 0 0 18-1c0-4-2-6-4-8q0 4-2 5c1-5-1-8-4-10Zm1 11c1 3 4 4 3 7q-3 4-6 0c-1-3 2-5 3-7Z" fill-rule="evenodd"/>',
    cryo: '<path d="M12 2v20M3 7l18 10M3 17 21 7M9 3l3 3 3-3m-6 18 3-3 3 3M3 11l4-2-1-4m12 14-1-4 4-2M3 13l4 2-1 4M18 5l-1 4 4 2"/>',
    lightning: '<path d="M14 2 4 14h7l-1 8L21 9h-8z" fill="currentColor"/>',
    venom: '<path d="M6 17C-1 14 1 3 12 3s13 11 6 14v4H6zM10 18v3m4-3v3"/><path d="m6 10 3 2m9-2-3 2" stroke-width="3.4"/>',
    explosive: '<path d="m12 2 2 7 7-4-4 7 5 4-8-1-2 7-3-7-7 1 5-5-4-6 7 4z" fill="currentColor"/><path d="M3 20h4m10 0h4"/>',
    overcharge: '<path d="M8 3H5v18h14V3h-3M10 2h4M13 6l-4 7h6l-4 5"/>',
    laser: '<path d="M2 18 15 5m-9 17L19 9M4 20 17 7M17 2v3m2 0 3-2m-2 5h2"/>',
    echo: '<circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="12" cy="12" r="7"/><path d="M4 5a11 11 0 0 0 0 14M20 5a11 11 0 0 1 0 14"/>',
    fusion: '<circle cx="8" cy="12" r="6.6"/><circle cx="16" cy="12" r="6.6"/>',
    anvil: '<path fill="currentColor" stroke="none" d="M1 8h22v4l-5 2q-3 2 0 4l3 1v2H6v-2l3-1q2-2 0-4Q3 14 1 8Z"/><path d="m11 2 2 2-2 2-2-2zM18 4l2-2"/>',
    wind: '<path d="M2 8h11a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M5 16h10a3 3 0 1 1-3 3"/>',
    sword: '<path d="M12 2 9 7l2 8h2l2-8zM7 15h10m-5 0v7M7 6 3 4l3 8m11-6 4-2-3 8"/>',
    matryoshka: '<path d="M8 10a5 5 0 1 1 8 0c6 6 4 12-4 12S2 16 8 10Z"/><ellipse cx="12" cy="16" rx="3" ry="3.5"/>',
    prism: '<path d="M3 19 12 4l9 15zM2 12h10l10-5m-10 5h10m-10 0 10 5"/>',
    solar: '<circle cx="12" cy="12" r="5" fill="currentColor"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
    permafrost: '<path d="m12 2 8 5v10l-8 5-8-5V7zM4 7l8 5 8-5m-8 5v10M12 3v5"/>',
    tesla: '<path d="M7 5a9 9 0 0 0 0 14M17 5a9 9 0 0 1 0 14M14 2 8 13h7l-5 9"/>',
    plague: '<circle cx="12" cy="12" r="3"/><path d="M7 6a5 5 0 0 0 10 0M3 13a5 5 0 0 0 8 6m10-6a5 5 0 0 1-8 6"/>',
    cluster: '<path d="m3 10 7-7m-1 9 9-9M3 18l3-3m10-5 1 4 5 1-4 3v4l-4-3-4 1 2-4-2-3z"/>',
    elements: '<path d="m12 2 9 10-9 10-9-10zM8 12h8m-4-4v8"/>',
    book: '<path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15"/>',
    swap: '<path d="M2 7h19l-5-5M22 17H3l5 5"/>',
    check: '<path d="m4 12 5 5L20 6" stroke-width="3.5"/>',
});

const GLYPH_ALIASES = Object.freeze({
    flying_sword: 'sword', rainbow: 'prism', resonance: 'echo',
    firepower: 'damage', ballistics: 'scatter',
});

export function renderAttrSvgIcon(key, { size = 14, color = null } = {}) {
    const glyph = GLYPH_ALIASES[key] || key;
    const path = Object.hasOwn(ATTR_GLYPHS, glyph) ? ATTR_GLYPHS[glyph] : ATTR_GLYPHS.elements;
    const gold = ['fusion', 'anvil', 'book'].includes(key);
    const ink = color || (gold ? '#efc75a' : BULLET_ATTR_META[key]?.color || getAttrMeta(glyph).color);
    const side = Number(size) > 0 ? Number(size) : 14;
    return `<svg xmlns="http://www.w3.org/2000/svg" class="ea-attr-icon" data-icon="${_escapeHtml(key)}" aria-hidden="true" focusable="false" width="${side}" height="${side}" viewBox="0 0 24 24" color="${_escapeHtml(ink)}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

// 战斗 HUD 的旧调用方把 iconSrc 交给 img，仍使用同一个 SVG，不回退到错色位图。
const chipIconUrls = new Map();
function attrIconSrc(key) {
    if (!chipIconUrls.has(key)) {
        const svg = renderAttrSvgIcon(key, { size: 24 });
        chipIconUrls.set(key, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    }
    return chipIconUrls.get(key);
}

export const BULLET_STAR_COLORS = Object.freeze({
    firepower: Object.freeze({ damage: '#ef4444', multicast: '#60a5fa' }),
    ballistics: Object.freeze({ bounce: '#f472b6', pierce: '#a855f7', scatter: '#f59e0b' }),
    elements: Object.freeze({ pyro: '#fb923c', cryo: '#67e8f9', lightning: '#facc15', venom: '#4ade80' }),
});

/**
 * [Ver 13.2 / Ver 15.1] 三大维度 1★–5★ 权威分档标准与属性权重表（供星条计算、详情弹窗标尺与测试共享）
 * - 弹道维度：穿透（×2.0）与散射（×2.6）评分权重显著高于弹射（×1.0）
 * - 火力维度：伤害（红 ×1.0）+ 额外连射（蔚蓝 ×3.5），彻底分离雷霆黄
 * - 元素维度：火/冰/雷/毒（×1.0，多元素混修 +15% 协同）
 * - [Ver 15.1] thresholds 为第 1 关基准阈值，实际各关星级由 getStarThresholds(dimKey, depth) 随关卡深度动态校准。
 */
export const STAR_DIMENSION_RULES = Object.freeze({
    firepower: Object.freeze({
        key: 'firepower',
        label: '火力',
        weights: Object.freeze({ damage: 1.0, multicast: 3.5 }),
        thresholds: Object.freeze([4, 10, 24, 58, 140]),
        ruleText: '伤害×1 + 额外连射×3.5 ｜ 指数阶 1★–5★ 随关卡自动校准',
    }),
    ballistics: Object.freeze({
        key: 'ballistics',
        label: '弹道',
        weights: Object.freeze({ bounce: 1.0, pierce: 2.0, scatter: 2.6 }),
        thresholds: Object.freeze([5, 12, 28, 66, 156]),
        ruleText: '弹射×1 + 穿透×2.0 + 散射×2.6 ｜ 指数阶 1★–5★ 随关卡自动校准',
    }),
    elements: Object.freeze({
        key: 'elements',
        label: '元素',
        weights: Object.freeze({ pyro: 1.0, cryo: 1.0, lightning: 1.0, venom: 1.0 }),
        multiElementSynergyMult: 1.15,
        thresholds: Object.freeze([4, 10, 24, 58, 140]),
        ruleText: '火/冰/雷/毒×1（≥2元素+15%）｜ 指数阶 1★–5★ 随关卡自动校准',
    }),
});

/**
 * [Ver 15.1] 100 关动态阈值缩放曲线参数（由 4 流派 × 100 关蒙特卡洛属性分布拟合）：
 * - 1..100 关：scale(d) = (1 + k * (d - 1) / 99) ^ p
 *   · 第 1 关：严格 = 1.00×（100% 兼容历史基线）
 *   · 第 50 关：3★ 门槛约为第 1 关的 4.43×–4.87×（落于 3~5× 黄金区间）
 *   · 第 100 关：5★ 门槛约为第 1 关的 14.20×–17.42×（落于 12~20× 黄金区间，元素 5★≈348 解决 300+ 无感）
 * - >100 关无尽模式：在 d=100 处保持 C¹ 连续并对数收敛，杜绝指数/线性爆炸。
 */
export const STAR_SCALING_CURVE = Object.freeze({
    minDepth: 1,
    referenceMaxDepth: 100,
    chapterDepthStep: 5,
    endlessLogHorizon: 60,
    dimensions: Object.freeze({
        firepower: Object.freeze({ k: 0.72, p: 5.0 }),
        ballistics: Object.freeze({ k: 0.70, p: 5.0 }),
        elements: Object.freeze({ k: 0.61, p: 6.0 }),
    }),
});

/**
 * [Ver 15.1] 统一解析关卡深度（支持直接传数值或 { depth, round, chapter, game }，默认 1）
 */
export function normalizeScoringDepth(depthOrOpts = 1) {
    if (typeof depthOrOpts === 'number') {
        return Number.isFinite(depthOrOpts) && depthOrOpts > 1 ? Math.floor(depthOrOpts) : 1;
    }
    if (depthOrOpts && typeof depthOrOpts === 'object') {
        if (depthOrOpts.depth !== undefined && depthOrOpts.depth !== null) {
            const d = Number(depthOrOpts.depth);
            if (Number.isFinite(d)) return d > 1 ? Math.floor(d) : 1;
        }
        if (depthOrOpts.round !== undefined && depthOrOpts.round !== null) {
            const r = Number(depthOrOpts.round);
            if (Number.isFinite(r)) return r > 1 ? Math.floor(r) : 1;
        }
        if (depthOrOpts.chapter !== undefined && depthOrOpts.chapter !== null) {
            const ch = Number(depthOrOpts.chapter);
            if (Number.isFinite(ch)) {
                return 1 + Math.max(0, Math.floor(ch) - 1) * STAR_SCALING_CURVE.chapterDepthStep;
            }
        }
        if (depthOrOpts.game && Number.isFinite(Number(depthOrOpts.game.round))) {
            const gr = Number(depthOrOpts.game.round);
            return gr > 1 ? Math.floor(gr) : 1;
        }
    }
    return 1;
}

/**
 * [Ver 15.1] 计算指定维度在关卡深度 depth 下的动态缩放倍率（纯函数，严格单调递增，第 1 关恒为 1.0）
 */
export function getStarDepthScale(dimensionKey, depth = 1) {
    const d = normalizeScoringDepth(depth);
    if (d <= 1) return 1.0;
    const params = STAR_SCALING_CURVE.dimensions[dimensionKey] || STAR_SCALING_CURVE.dimensions.firepower;
    const { k, p } = params;
    const span = STAR_SCALING_CURVE.referenceMaxDepth - 1;
    if (d <= STAR_SCALING_CURVE.referenceMaxDepth) {
        const u = (d - 1) / span;
        return Math.pow(1 + k * u, p);
    }
    const s100 = Math.pow(1 + k, p);
    const slope100 = p * (k / span) * Math.pow(1 + k, p - 1);
    const horizon = STAR_SCALING_CURVE.endlessLogHorizon;
    return s100 + slope100 * horizon * Math.log1p((d - STAR_SCALING_CURVE.referenceMaxDepth) / horizon);
}

/**
 * [Ver 15.1] 计算指定维度在关卡深度 depth 下的 1★..5★ 动态阈值数组（纯函数）
 * - depth = 1（默认）严格返回原始基准阈值，保证 100% 向后兼容。
 */
export function getStarThresholds(dimensionKey, depth = 1) {
    const rule = STAR_DIMENSION_RULES[dimensionKey];
    if (!rule) return [];
    const d = normalizeScoringDepth(depth);
    if (d <= 1) return [...rule.thresholds];
    const scale = getStarDepthScale(dimensionKey, d);
    return rule.thresholds.map(base => Math.round(base * scale * 100) / 100);
}

function _formatThresholdNum(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '0';
    if (n >= 100) return String(Math.round(n));
    return String(Math.round(n * 10) / 10);
}

function _formatThresholdSummary(thresholds) {
    if (!Array.isArray(thresholds) || thresholds.length < 5) return '';
    return thresholds.map((t, i) => `${i + 1}★:${_formatThresholdNum(t)}`).join(' · ');
}

export function getAttrMeta(key) {
    if (BULLET_ATTR_META[key]) return BULLET_ATTR_META[key];
    const cfg = CONFIG?.ui?.attributeDisplay?.[key];
    return {
        name: cfg?.name || key,
        short: String(cfg?.name || key).slice(0, 1),
        icon: '✦',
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
function buildStarDimension(key, label, entries, rule, synergyMult = 1, depth = 1) {
    const resolvedDepth = normalizeScoringDepth(depth);
    const thresholds = getStarThresholds(key, resolvedDepth);
    const depthScale = Math.round(getStarDepthScale(key, resolvedDepth) * 1000) / 1000;
    const thresholdSummary = _formatThresholdSummary(thresholds);
    const calibrationTitle = `第${resolvedDepth}关校准｜${label} ${thresholdSummary}`;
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
            depth: resolvedDepth,
            depthScale,
            thresholds,
            thresholdSummary,
            calibrationTitle,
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
        depth: resolvedDepth,
        depthScale,
        thresholds,
        thresholdSummary,
        calibrationTitle,
        ruleText: rule.ruleText,
        segments,
        starColors,
    };
}

/**
 * [v13.2 / v15.1] 权威四维星级可视化子弹评分函数
 * 供 dom_cards.js / bullet_showcase.js / hud.js / ammo_vault.js / plinko_fusion_ui.js / emplacement.js 全局共用。
 * 可选第二参 opts 支持 `{ depth }` / `{ round }` / `{ chapter }`；省略时默认第 1 关（100% 向后兼容）。
 */
export function computeBulletStarProfile(recipe = {}, opts = {}) {
    const r = recipe && typeof recipe === 'object' ? recipe : {};
    const depth = normalizeScoringDepth(opts);
    const rawDmg = baseDamage(r);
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
        fpRule,
        1,
        depth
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
        balRule,
        1,
        depth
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
        elemKinds >= 2 ? elRule.multiElementSynergyMult : 1,
        depth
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
            icon: getAttrMeta(rb.key).icon,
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
        const singleLayer = SINGLE_LAYER_BADGE_KEYS.includes(key);
        specials.push({
            key,
            label: meta.name,
            short: meta.short,
            icon: meta.icon,
            color: meta.color,
            bg: meta.bg,
            border: meta.border,
            value: singleLayer ? 1 : value,
            singleLayer,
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
        pushSpecial('laser', 1);
    }
    if (r.explosive === true || _nonNegInt(r.explosive) > 0) {
        pushSpecial('explosive', Math.max(1, _nonNegInt(r.explosive)));
    }
    if (_nonNegInt(r.overcharge) > 0) {
        pushSpecial('overcharge', 1);
    }
    if (_nonNegInt(r.echo) > 0) {
        pushSpecial('echo', 1);
    }
    if (!refinedKeys.has('prism') && (r._prismRefined || r.rainbow || r.type === 'rainbow' || r._marbleType === 'rainbow')) {
        pushSpecial('rainbow', 1);
    }
    if (r.isMatryoshka || r.matryoshka || r.type === 'matryoshka') {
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
    const calibrationSummary = `第${depth}关阈值校准｜火力5★:${_formatThresholdNum(firepower.thresholds[4])} · 弹道5★:${_formatThresholdNum(ballistics.thresholds[4])} · 元素5★:${_formatThresholdNum(elements.thresholds[4])}`;

    return {
        depth,
        calibrationSummary,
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

    const depthAttr = normalizeScoringDepth(dim?.depth ?? 1);
    return `<svg class="vbc-star-bar-svg ${compact ? 'is-compact' : ''} ${fillW > 0 ? 'has-fill' : 'is-unfilled'}" style="--vbc-star-glow:${primaryGlow};" data-depth="${depthAttr}" viewBox="0 0 100 18" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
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
 * 渲染单行 5 星无灰边水平进度条 HTML（通过 title / aria-label 承载当前关卡动态阈值口径，不堆砌可见文字）
 */
export function renderStarRowHtml(dim, { compact = false, showNumeric = false, showRule = false, dense = false } = {}) {
    const exactLabel = dim.exactStars > 0 ? `${dim.exactStars.toFixed(1)}★` : '0★';
    const resolvedDepth = normalizeScoringDepth(dim?.depth ?? 1);
    const thresholds = Array.isArray(dim?.thresholds) && dim.thresholds.length >= 5
        ? dim.thresholds
        : getStarThresholds(dim?.key, resolvedDepth);
    const t5Text = _formatThresholdNum(thresholds[4] ?? 20);
    const calibrationTitle = dim.calibrationTitle || `第${resolvedDepth}关校准｜${dim.label} ${_formatThresholdSummary(thresholds)}`;
    const ariaText = `${dim.label}${exactLabel}（第${resolvedDepth}关校准，5★阈值${t5Text}）`;
    return `<div class="vbc-star-row ${dim.exactStars <= 0 ? 'is-zero' : ''} ${compact ? 'is-compact' : ''}" data-dim="${dim.key}" data-depth="${resolvedDepth}" data-exact-stars="${dim.exactStars}" data-fill-pct="${dim.fillPercent}" title="${calibrationTitle}">
        <span class="vbc-star-lbl"${dense ? ` style="${BULLET_CARD_TYPE_SCALE.tertiary}"` : ''}>${dim.label}</span>
        <span class="vbc-star-pips" aria-label="${ariaText}">${renderStarBarSvg(dim, { compact })}</span>
        ${showNumeric ? `<span class="vbc-star-num">${exactLabel}</span>` : ''}
    </div>${showRule && dim.ruleText ? `<div class="vbc-star-rule-hint" title="${calibrationTitle}">${dim.ruleText}</div>` : ''}`;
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
    const dmg = baseDamage(recipe);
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
        iconSrc: attrIconSrc('damage'),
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
            iconSrc: attrIconSrc('multicast'),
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
            iconSrc: attrIconSrc(rb.key),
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
        ['laser', '光', recipe.isLaser || _nonNegInt(recipe.laser) > 0 ? 1 : 0],
        ['explosive', '爆', recipe.explosive === true ? 1 : _nonNegInt(recipe.explosive)],
        ['overcharge', '载', _nonNegInt(recipe.overcharge) > 0 ? 1 : 0],
        ['echo', '响', _nonNegInt(recipe.echo) > 0 ? 1 : 0],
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
        // [Ver 17.1] 单层特殊属性只出短名，绝不拼层数数字
        const isSingleLayer = SINGLE_LAYER_BADGE_KEYS.includes(key);
        const showVal = !isSingleLayer && !(key === 'rainbow' || key === 'matryoshka') && (val > 0);
        chips.push({
            key,
            label: showVal ? `${shortName}${val}` : shortName,
            name: getAttrMeta(key).name,
            value: val,
            color: pal.text,
            dotColor: pal.dot,
            iconSrc: attrIconSrc(key),
            isRefine: false,
        });
    }

    // [Ver 17.1] 浓缩转化徽标（形如「浓缩Ⅱ ×1.7」）参与紧凑芯片竞争，优先于溢出＋N
    for (const cb of getCondensedBadges(recipe).slice(0, 2)) {
        chips.push({
            key: `condensed_${cb.attrKey || cb.key || 'unknown'}`,
            label: cb.text,
            name: `${cb.label}${cb.text}`,
            value: cb.rank,
            color: '#fde68a',
            dotColor: '#fbbf24',
            iconSrc: attrIconSrc(cb.attrKey || cb.key),
            isRefine: false,
            isCondensed: true,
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
    return `<span class="vbc-overall-stars vbc-tier-pill tier-${resolvedTier}" data-overall-stars="${n}" aria-label="综合${resolvedTier}级 ${scoreText}分"><span class="vbc-tier-letter">${resolvedTier}</span><span class="vbc-tier-score" style="${BULLET_CARD_TYPE_SCALE.tertiary}">${scoreText}</span></span>`;
}

// 缺失值沿用旧配方默认值，合法的零伤和小数不做最小伤害修正。
function baseDamage(recipe) {
    return recipe?.damage == null || !Number.isFinite(Number(recipe.damage))
        ? 1 : Math.max(0, Number(recipe.damage));
}

/** 卡面、轨道和详情共享读数。评分随关卡校准，实物品阶不参与校准。 */
export function buildBulletCardModel(recipe, index = 0, opts = {}) {
    const profile = getAmmoReadabilityProfile(recipe || {});
    const starProfile = computeBulletStarProfile(recipe || {}, opts);
    const tier = getFusionTier(recipe);
    const dmg = baseDamage(recipe);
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
        rarity: resolveMarbleTier(recipe),
        statsBadge: extraMulticast > 0 ? `伤${dmg} ×${hits}` : `伤${dmg}`,
    };
}

export const MASTERY_ROMAN_BADGE = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ']);

// ============================================================================
// [Ver 17.2] 50 层上限 / 阶梯注入 / 分阶专属强化 / 精炼专精词条 UI
// ============================================================================
export const ATTR_LAYER_CAP = 50;
export const MASTERY_LAYER_STOPS = Object.freeze([1, 10, 20, 35, 50]);
export const MASTERY_TIER_NAMES = Object.freeze(['', '凡阶', '精阶', '极阶', '宗阶', '满阶']);
/** 阶梯注入成本（与契约 A `ATTR_INJECTION_BANDS` 同口径，引擎上线后以引擎为准） */
export const ATTR_INJECTION_BANDS = Object.freeze([
    Object.freeze({ tier: 1, minLayer: 0, maxLayer: 10, costPerLayer: 1 }),
    Object.freeze({ tier: 2, minLayer: 10, maxLayer: 20, costPerLayer: 2 }),
    Object.freeze({ tier: 3, minLayer: 20, maxLayer: 35, costPerLayer: 3 }),
    Object.freeze({ tier: 4, minLayer: 35, maxLayer: 50, costPerLayer: 5 }),
]);

/** 9 大可堆叠属性（与契约 STACKABLE_ATTR_KEYS 同序） */
export const MASTERY_ATTR_ORDER = Object.freeze([
    'damage', 'pyro', 'cryo', 'lightning', 'venom', 'pierce', 'bounce', 'multicast', 'scatter',
]);

/** 精炼专精词条名（契约 C；引擎未上线时的展示兼底） */
export const REFINEMENT_AFFIX_FALLBACK = Object.freeze({
    pyro: '余烬熔痕',
    cryo: '脆冰裂斩',
    lightning: '过压导弧',
    venom: '蚀脉瘟种',
    bounce: '谐振跃迁',
    pierce: '裂甲穿心',
    scatter: '星簇合击',
    multicast: '连携压制',
    damage: '重锤压制',
});

function _numOf(v) {
    if (typeof v === 'boolean') return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function _layerOf(recipe, key) {
    const raw = _numOf(recipe?.[key]);
    if (key === 'laser' && recipe?.isLaser) return Math.max(1, raw);
    return Math.max(0, Math.min(ATTR_LAYER_CAP, Math.floor(raw)));
}

/** 层数 → 0..5 阶（1/10/20/35/50）；优先用引擎 SSOT，缺失时本地同源兼底 */
export function getLayerMasteryTier(layers) {
    const n = Math.max(0, Math.min(ATTR_LAYER_CAP, Math.floor(_numOf(layers))));
    if (typeof AttrScaling?.getAttrMasteryTier === 'function') {
        try {
            const t = Math.floor(_numOf(AttrScaling.getAttrMasteryTier(n, 0)));
            if (t >= 0) return Math.max(0, Math.min(5, t));
        } catch { /* 兼底 */ }
    }
    let tier = 0;
    for (let i = 0; i < MASTERY_LAYER_STOPS.length; i++) if (n >= MASTERY_LAYER_STOPS[i]) tier = i + 1;
    return tier;
}

/** 下一阶还需多少层（满阶返回 0） */
export function layersToNextTier(layers) {
    const n = Math.max(0, Math.min(ATTR_LAYER_CAP, Math.floor(_numOf(layers))));
    for (const stop of MASTERY_LAYER_STOPS) if (n < stop) return stop - n;
    return 0;
}

/** 当前层所在注入区间每层成本（>= 50 返回 Infinity）；优先用引擎 SSOT */
export function getInjectCostPerLayer(layers) {
    const n = Math.max(0, Math.floor(_numOf(layers)));
    if (n >= ATTR_LAYER_CAP) return Infinity;
    if (typeof AttrScaling?.getInjectionCostForNextLayer === 'function') {
        try {
            const cost = AttrScaling.getInjectionCostForNextLayer(n);
            if (cost === Infinity || Number.isFinite(cost)) return cost;
        } catch { /* 兼底 */ }
    }
    for (const band of ATTR_INJECTION_BANDS) {
        if (n >= band.minLayer && n < band.maxLayer) return band.costPerLayer;
    }
    return Infinity;
}

/**
 * 9 属性层数进度（按层数降序，只返回 >0 项）
 * @returns {Array<{key:string, meta:object, layers:number, cap:number, tier:number, tierName:string, pct:number, nextIn:number, injectCost:number}>}
 */
export function getAttrLayerProgress(recipe = {}) {
    if (!recipe || typeof recipe !== 'object') return [];
    const out = [];
    for (const key of MASTERY_ATTR_ORDER) {
        const layers = _layerOf(recipe, key);
        if (layers <= 0) continue;
        const tier = getLayerMasteryTier(layers);
        out.push({
            key,
            meta: BULLET_ATTR_META[key] || { name: key, short: key, icon: '✦', color: '#cbd5e1' },
            layers,
            cap: ATTR_LAYER_CAP,
            tier,
            tierName: MASTERY_TIER_NAMES[tier] || '',
            pct: Math.round((layers / ATTR_LAYER_CAP) * 100),
            nextIn: layersToNextTier(layers),
            injectCost: getInjectCostPerLayer(layers),
        });
    }
    return out.sort((a, b) => (b.layers - a.layers) || (MASTERY_ATTR_ORDER.indexOf(a.key) - MASTERY_ATTR_ORDER.indexOf(b.key)));
}

/** 全部属性的最高阶（0..5），供印章/徽章判定 */
export function getRecipeHighestTier(recipe = {}) {
    let top = 0;
    for (const key of MASTERY_ATTR_ORDER) {
        const t = getLayerMasteryTier(_layerOf(recipe, key));
        if (t > top) top = t;
    }
    return top;
}

/**
 * [Ver 17.2] 精炼专精词条（余烬熔痕 Lv.2）：优先用引擎 `resolveBulletRefinementAffixes().list`（权威表），
 * 引擎未上线时回退本地扫 `_refinementMastery` / `_condensed`，再用契约 C 名称兼底。
 */
export function buildRefinementAffixBadges(recipe = {}) {
    if (!recipe || typeof recipe !== 'object') return [];
    const raw = [];
    let fromEngine = false;
    if (typeof AttrScaling?.resolveBulletRefinementAffixes === 'function') {
        try {
            const resolved = AttrScaling.resolveBulletRefinementAffixes(recipe);
            if (Array.isArray(resolved?.list)) {
                for (const e of resolved.list) raw.push({ key: e.attrKey, level: e.level, name: e.affixName, desc: e.desc });
                fromEngine = true;
            }
        } catch { /* 兼底 */ }
    }
    if (!fromEngine) {
        const bag = (recipe._refinementMastery && typeof recipe._refinementMastery === 'object') ? recipe._refinementMastery : {};
        // 双源兼底：契约 C 同时把词条镜像进 `_condensed[attrKey]`（affixName/rank），
        // 只要任一来源落盘，卡片就能立刻显示「余烬熔痕 Lv.2」。
        const mirror = (recipe._condensed && typeof recipe._condensed === 'object') ? recipe._condensed : {};
        for (const key of MASTERY_ATTR_ORDER) {
            const entry = bag[key] || mirror[key];
            if (!entry || typeof entry !== 'object') continue;
            raw.push({ key, level: entry.level ?? entry.rank, name: entry.affixName, desc: entry.desc });
        }
    }
    const out = [];
    for (const item of raw) {
        const key = item.key;
        if (!MASTERY_ATTR_ORDER.includes(key)) continue;
        const level = Math.max(0, Math.min(4, Math.floor(_numOf(item.level))));
        if (level <= 0) continue;
        const meta = BULLET_ATTR_META[key] || { name: key, icon: '✦', color: '#fde68a' };
        const name = item.name || REFINEMENT_AFFIX_FALLBACK[key] || `${meta.name}词条`;
        out.push({
            key,
            meta,
            level,
            name,
            desc: item.desc || '',
            text: `${name} Lv.${level}`,
        });
    }
    return out.sort((a, b) => (b.level - a.level) || (MASTERY_ATTR_ORDER.indexOf(a.key) - MASTERY_ATTR_ORDER.indexOf(b.key)));
}

/**
 * [Ver 17.2] 已解锁的分阶专属强化徽章：优先读引擎 resolveBulletAttrPerks().unlockedList，
 * 引擎未上线时用通用「火 宗阶强化」展示（不伪造具体数值）。
 */
export function buildAttrPerkBadges(recipe = {}, { maxBadges = 2 } = {}) {
    const limit = Math.max(0, Math.floor(_numOf(maxBadges)));
    if (limit <= 0) return [];
    let list = null;
    if (typeof AttrScaling?.resolveBulletAttrPerks === 'function') {
        try {
            const perks = AttrScaling.resolveBulletAttrPerks(recipe);
            if (Array.isArray(perks?.unlockedList)) list = perks.unlockedList;
        } catch { /* 兼底 */ }
    }
    if (Array.isArray(list) && list.length > 0) {
        // [Ver 17.2] 引擎部分阶位词条当前为「零效果占位」（如 damage tier2 的「暴击率 +0%」），
        // 无可读收益就不占徽章位：先过滤，全部被过滤时再原样退回，绝不伪造数值。
        const meaningful = list.filter(p => !/\+\s*0(?:\.0+)?\s*%?\s*$/.test(String(p.desc || '').trim()));
        if (meaningful.length === 0) return [];  // 全是零效果占位 → 不占徽章位
        return meaningful.slice(0, limit).map(p => {
            const meta = BULLET_ATTR_META[p.attrKey] || { name: p.attrKey, icon: '✦', color: '#fde68a' };
            return {
                key: p.attrKey,
                tier: Math.max(2, Math.floor(_numOf(p.tier))),
                meta,
                text: p.name || `${meta.name}强化`,
                desc: p.desc || '',
                fromEngine: true,
            };
        });
    }
    const out = [];
    for (const row of getAttrLayerProgress(recipe)) {
        if (row.tier < 2) continue;
        out.push({
            key: row.key,
            tier: row.tier,
            meta: row.meta,
            text: `${row.meta.short} ${row.tierName}强化`,
            desc: `${row.meta.name} ${row.layers}/50 层已解锁分阶专属强化`,
            fromEngine: false,
        });
        if (out.length >= limit) break;
    }
    return out;
}

/**
 * [Ver 17.1] 浓缩转化徽记（「浓缩Ⅱ ×1.7」）+ Ⅴ阶满阶印章：
 * 卡片缩略行与解剖弹窗共用同一段 HTML，保证两处读数一致。
 */
export function buildMasteryBadgesHtml(recipe = {}, { maxBadges = 2, maxPerks = 1, compact = false, showSeal = true } = {}) {
    if (!recipe || typeof recipe !== 'object') return '';
    const limit = Math.max(0, Math.floor(_numOf(maxBadges)));
    const condensed = getCondensedBadges(recipe);
    const affixes = buildRefinementAffixBadges(recipe);
    const localTier = getRecipeHighestTier(recipe);
    const profileTier = Math.max(0, Math.min(5, _numOf(getAmmoReadabilityProfile(recipe)?.masteryTier)));
    const tier = Math.max(localTier, affixes.length > 0 ? 1 : 0);
    const parts = [];
    if (showSeal && tier >= 5) {
        parts.push(`<span class="vbc-mastery-seal" data-mastery-tier="5" title="Ⅴ阶满层 · 50 层临界核（阶梯注入已达上限）" aria-label="Ⅴ阶满层" style="font-size:10px;font-weight:900;color:#1a1305;background:linear-gradient(180deg,#fde68a,#f59e0b);border:1px solid #fbbf24;border-radius:4px;padding:0 3px;line-height:1.25;">Ⅴ</span>`);
    }
    // 1) 精炼专精词条优先（余烬熔痕 Lv.2）；无词条时回退旧「浓缩Ⅱ ×1.7」徽记
    if (affixes.length > 0) {
        for (const af of affixes.slice(0, Math.max(1, limit))) {
            parts.push(`<span class="vbc-affix-chip" data-affix-attr="${af.key}" data-affix-level="${af.level}" title="${af.meta.name}精炼专精 · ${af.name} Lv.${af.level}${af.desc ? `｜${af.desc}` : ''}" aria-label="${af.name} Lv.${af.level}" style="${BULLET_CARD_TYPE_SCALE.tertiary}color:#fde68a;background:rgba(88,28,135,0.60);border:1px solid #a855f7;border-radius:4px;padding:0 4px;font-weight:800;white-space:nowrap;">${renderAttrSvgIcon(af.key)}${_escapeHtml(af.text)}</span>`);
        }
    } else {
        for (const cb of condensed.slice(0, limit)) {
            const cbKey = cb.attrKey || cb.key || 'unknown';
            parts.push(`<span class="vbc-condensed-chip" data-condensed-attr="${cbKey}" data-condensed-rank="${cb.rank}" data-condensed-mult="${cb.mult}" title="${cb.label} ${cb.text}｜溢层化能" aria-label="${cb.label}${cb.text}" style="${BULLET_CARD_TYPE_SCALE.tertiary}color:#fde68a;background:rgba(120,53,15,0.55);border:1px solid #a16207;border-radius:4px;padding:0 4px;font-weight:800;white-space:nowrap;">${renderAttrSvgIcon(cbKey)}${_escapeHtml(cb.text)}</span>`);
        }
    }
    // 2) 已解锁的分阶专属强化（幅面紧张时只给解剖弹窗/工作台渲染；
    //    紧凑卡片在既无词条也无印章时也补 1 枚，保证「分阶强化」在卡片上可见）
    if (!compact || !parts.length) {
        for (const perk of buildAttrPerkBadges(recipe, { maxBadges: maxPerks })) {
            parts.push(`<span class="vbc-perk-chip" data-perk-attr="${perk.key}" data-perk-tier="${perk.tier}" title="${perk.desc || perk.text}" aria-label="${perk.text}" style="${BULLET_CARD_TYPE_SCALE.tertiary}color:#e9d5ff;background:rgba(30,27,75,0.66);border:1px solid #7c3aed;border-radius:4px;padding:0 4px;font-weight:800;white-space:nowrap;">${renderAttrSvgIcon(perk.key)}${_escapeHtml(perk.text)}</span>`);
        }
    }
    // 3) 层数满阶印章（无词条也无浓缩但已达 50 层）
    if (!parts.length && profileTier >= 5) {
        parts.push(`<span class="vbc-mastery-seal" data-mastery-tier="5" title="Ⅴ阶满层" style="font-size:10px;font-weight:900;color:#1a1305;background:linear-gradient(180deg,#fde68a,#f59e0b);border:1px solid #fbbf24;border-radius:4px;padding:0 3px;">Ⅴ</span>`);
    }
    if (!parts.length) return '';
    return `<div class="vbc-mastery-row" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:2px;">${parts.join('')}</div>`;
}

/**
 * [Ver 17.2] 属性层数进度条（`35/50 · 宗阶`）：解剖弹窗与弹药库工作台共用。
 * 每行含 50 格进度条 + 下阶还差多少 + 当前阶梯注入成本。
 */
export function buildAttrProgressHtml(recipe = {}, { maxRows = 4, hint = '' } = {}) {
    const rows = getAttrLayerProgress(recipe).slice(0, Math.max(1, Math.floor(_numOf(maxRows) || 4)));
    if (!rows.length) return '';
    const body = rows.map(row => {
        const cost = Number.isFinite(row.injectCost) ? `${row.injectCost} 点/层` : '已达 50 层上限';
        const next = row.nextIn > 0 ? `还差 ${row.nextIn} 层升 ${MASTERY_TIER_NAMES[row.tier + 1] || '满阶'}` : '满阶封顶';
        return `
            <div class="vbc-layer-row" data-layer-attr="${row.key}" data-layer-count="${row.layers}" data-layer-tier="${row.tier}" style="display:flex;align-items:center;gap:5px;margin-top:3px;">
                <span style="${BULLET_CARD_TYPE_SCALE.tertiary}flex:0 0 auto;color:${row.meta.color};font-weight:800;">${renderAttrSvgIcon(row.key)}${row.meta.short}</span>
                <span class="vbc-layer-track" style="flex:1 1 auto;height:4px;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.35);border-radius:2px;overflow:hidden;">
                    <i style="display:block;height:100%;width:${row.pct}%;background:${row.meta.color};"></i>
                </span>
                <span style="${BULLET_CARD_TYPE_SCALE.tertiary}flex:0 0 auto;color:#e2e8f0;font-weight:800;">${row.layers}/${ATTR_LAYER_CAP} · ${row.tierName}</span>
            </div>
            <div style="${BULLET_CARD_TYPE_SCALE.tertiary}color:#94a3b8;margin-left:14px;line-height:1.2;">${next} · ${cost}</div>
        `;
    }).join('');
    return `<div class="vbc-layer-block" data-layer-cap="${ATTR_LAYER_CAP}" style="margin-top:3px;">${body}${hint ? `<div style="${BULLET_CARD_TYPE_SCALE.tertiary}color:#64748b;margin-top:2px;">${hint}</div>` : ''}</div>`;
}

/**
 * [Ver 13.3] 渲染全站统一四维星级可视化弹药卡 HTML（固定四角点位 + 紧凑高密结构）：
 * - 左上角：位置/状态标（出战 #1 / 库存 #2 / 试射中 / 主弹 / 副弹）+ 熔阶/留弹
 * - 右上角：中性综合阶位徽章（C 0.5 ~ S 5.0）+ 独立零冲突「详」按钮
 * - 中部行：34–38px 真形态弹珠圆井 + 弹名（单行不换行）+ 核心伤害/连发与上下文状态（伤5 ×2 · 淬火 20%）
 * - 底部区：可选超凡/特殊角标行 + 3 行统一灰描边连续水平 5 星进度条（火力 / 弹道 / 元素）
 * 适配 375×667 全部场景：选弹、预演、弹药库、倍率熔炉、概率淬火、战斗底栏与演示画廊。
 */
const OVERALL_RARITIES = ['common', 'rare', 'epic', 'legendary', 'transcendent'];
const OVERALL_LABELS = ['普通', '稀有', '史诗', '传说', '超凡'];

function growthSegment(layers) {
    // 1 层解锁凡阶，但第一段进度从 0 而非 1 起算。
    const upper = MASTERY_LAYER_STOPS.findIndex(stop => stop > layers && stop > 1);
    const index = upper < 0 ? MASTERY_LAYER_STOPS.length - 1 : upper;
    const prevStop = index === 1 ? 0 : MASTERY_LAYER_STOPS[index - 1];
    const nextStop = MASTERY_LAYER_STOPS[index];
    return { prevStop, nextStop, nextTierName: MASTERY_TIER_NAMES[index + 1] };
}

function growthPct(value, { prevStop, nextStop }) {
    return Math.max(0, Math.min(100, (value - prevStop) * 100 / (nextStop - prevStop)));
}

function growthPriority(row) {
    if (row.delta < 0) return 3;
    if (!row.delta) return 2;
    return row.key === 'damage' ? 1 : 0;
}

function thermalPreview(oldRecipe, afterRecipe, gains) {
    const fromKey = oldRecipe?.cryo > 0 && gains.pyro > 0 ? 'cryo'
        : oldRecipe?.pyro > 0 && gains.cryo > 0 ? 'pyro' : null;
    if (!fromKey) return null;
    const incoming = fromKey === 'cryo' ? 'pyro' : 'cryo';
    const toKey = afterRecipe?.pyro > 0 ? 'pyro' : 'cryo';
    const kind = (afterRecipe?.pyro > 0) !== (oldRecipe?.pyro > 0) ? 'flip' : 'absorb';
    const summary = `${getAttrMeta(fromKey).short}${oldRecipe[fromKey]} + ${getAttrMeta(incoming).short}${gains[incoming]}`
        + ` → ${getAttrMeta(toKey).name}${_layerOf(afterRecipe, toKey)}`;
    return { kind, fromKey, toKey, summary };
}

function growthEssenceTitle(gains) {
    const keys = MASTERY_ATTR_ORDER.filter(key => key !== 'damage' && gains[key] > 0)
        .sort((a, b) => gains[b] - gains[a]);
    if (!keys.length) return gains.damage > 0 ? '增幅精粹' : '复合精粹';
    const [first, second] = keys;
    if (second && Number(gains[first]) === Number(gains[second])) return '复合精粹';
    const name = { pyro: '烈焰', lightning: '雷电' }[first] || getAttrMeta(first).name;
    return name + '精粹';
}

/** 只读已结算配方。原始精粹用于解释来源、契合与满层溢出，不重复执行成长算法。 */
export function buildGrowthPreviewModel(oldRecipe, afterRecipe, rawGains = {}, opts = {}) {
    const gains = rawGains ?? {};
    const rows = [];
    for (const key of MASTERY_ATTR_ORDER) {
        const before = _layerOf(oldRecipe, key);
        const after = _layerOf(afterRecipe, key);
        const delta = after - before;
        if (!delta && !(gains[key] > 0)) continue;
        const { name, short, color } = getAttrMeta(key);
        const beforeTier = getLayerMasteryTier(before);
        const afterTier = getLayerMasteryTier(after);
        const tierUp = afterTier > beforeTier;
        const segment = growthSegment(after);
        // 升阶填满旧段。跨阶损失则把旧值钳到新段的上沿，保留可见的损失区。
        const beforePct = tierUp ? Math.min(95, growthPct(before, growthSegment(before)))
            : growthPct(before, segment);
        rows.push({
            key, name, short, color, before, after, delta, beforeTier, afterTier, tierUp,
            tierUpLabel: tierUp ? `升至${MASTERY_TIER_NAMES[afterTier]}!` : '',
            ...segment, beforePct, afterPct: tierUp ? 100 : growthPct(after, segment),
            capped: after >= ATTR_LAYER_CAP,
        });
    }
    rows.sort((a, b) => growthPriority(a) - growthPriority(b) || b.delta - a.delta);

    const unlockedSpecials = [];
    const lostSpecials = [];
    for (const key of AttrScaling.SINGLE_LAYER_SPECIAL_ATTRS) {
        const before = AttrScaling.readSingleLayerSpecial(oldRecipe, key);
        const after = AttrScaling.readSingleLayerSpecial(afterRecipe, key);
        if (before === after) continue;
        const { name, color } = getAttrMeta(key);
        (after ? unlockedSpecials : lostSpecials).push({ key, name, color });
    }

    const thermalEvent = thermalPreview(oldRecipe, afterRecipe, gains);
    let affinity = null;
    if (rows.some(row => row.tierUp)) affinity = { text: '可升阶', tone: 'tierup' };
    else if (thermalEvent) affinity = { text: '冰火转化', tone: 'warn' };
    else if (Object.keys(gains).some(key => key !== 'damage' && gains[key] > 0 && oldRecipe?.[key] > 0)) {
        affinity = { text: '同系契合', tone: 'match' };
    }

    const positives = rows.filter(row => row.delta > 0);
    const damage = positives.find(row => row.key === 'damage');
    const highlights = damage && damage !== positives[0] ? [positives[0], damage] : positives.slice(0, 2);
    const beforeProfile = computeBulletStarProfile(oldRecipe, opts);
    const afterProfile = computeBulletStarProfile(afterRecipe, opts);
    return {
        rows, unlockedSpecials, lostSpecials, thermalEvent, affinity,
        starDelta: Math.round((afterProfile.overallExact - beforeProfile.overallExact) * 10) / 10,
        essenceTitle: growthEssenceTitle(gains),
        ctaGainSummary: highlights.map(row => `+${row.delta}${row.short}`).join(' '),
    };
}

const PENTAGON_LABELS = ['伤', '弹', '穿', '散', '元'];

// The inset ring marks zero. A square-root scale gives small early gains room
// without changing the underlying star ratings or their numeric readout.
function pentagonRadius(stars) {
    return 13.5 + 13.5 * Math.sqrt(Math.max(0, Math.min(5, stars)) / 5);
}

function previewDelta(delta, trait = false) {
    if (!delta) return '';
    const tag = trait ? 'em' : 'b';
    const cls = trait ? 'vbc-trait-delta' : 'vbc-inline-delta';
    return `<${tag} class="${cls} ${delta > 0 ? 'is-up' : 'is-down'}">${delta > 0 ? '+' : ''}${delta}</${tag}>`;
}

function renderCoreTraits(profile, previewProfile) {
    const traits = [...profile.ballistics.segments, ...profile.elements.segments]
        .filter(part => part.value > 0)
        .sort((a, b) => b.value - a.value);
    if (traits.length < 2) traits.push(...profile.firepower.segments.filter(part => part.value > 0));
    const preview = previewProfile ? [...previewProfile.ballistics.segments, ...previewProfile.elements.segments,
        ...previewProfile.firepower.segments] : [];
    const pills = traits.slice(0, 3).map(({ key, label, value }) => {
        const after = preview.find(part => part.key === key)?.value ?? 0;
        const delta = previewProfile ? previewDelta(after - value, true) : '';
        return `<span data-trait="${key}" style="--trait-color:${getAttrMeta(key).color}" aria-label="${_escapeHtml(label)} ${value}">${renderAttrSvgIcon(key, { size: 13 })}${value}${delta}</span>`;
    });
    if (previewProfile) {
        const existing = new Set([...traits, ...profile.firepower.segments].filter(part => part.value > 0).map(part => part.key));
        const added = preview.filter(part => part.value > 0 && part.key !== 'damage' && !existing.has(part.key))
            .sort((a, b) => b.value - a.value)[0];
        if (added) {
            const meta = getAttrMeta(added.key);
            pills.push(`<span class="vbc-trait-new" style="--trait-color:${meta.color}">${renderAttrSvgIcon(added.key, { size: 13 })}+${added.value}${meta.short}</span>`);
        }
    }
    return '<div class="vbc-core-traits">' + pills.join('') + '</div>';
}

// Damage and volley share the firepower axis. Keep physical trajectories separate.
function pentagonAxes(profile) {
    const axes = buildRadarAxes(profile).slice(2);
    axes.unshift({ label: '火力', stars: profile.firepower.exactStars, color: '#ef6666' });
    return axes;
}

export function renderBulletPentagon(recipe, options = {}) {
    const model = options.model ?? buildBulletCardModel(recipe, 0, options);
    const profile = model.starProfile;
    const axes = pentagonAxes(profile);
    const point = (index, radius) => {
        const angle = index * 2 * Math.PI / 5 - Math.PI / 2;
        return [38 + Math.cos(angle) * radius, 39 + Math.sin(angle) * radius].map(n => n.toFixed(2));
    };
    const ring = radius => axes.map((_, i) => point(i, radius).join(',')).join(' ');
    const outline = values => values.map((axis, i) => point(i, pentagonRadius(axis.stars)).join(',')).join(' ');
    const points = outline(axes);
    let previewPolygon = '';
    if (options.previewRecipe) {
        const preview = options.previewProfile ?? computeBulletStarProfile(options.previewRecipe, options);
        previewPolygon = `<polygon class="vbc-pentagon-preview" points="${outline(pentagonAxes(preview))}" stroke="#f5d47a" stroke-width="1.5" stroke-dasharray="3 2" fill="#f5d47a" fill-opacity=".22"/>`;
    }
    const labels = axes.map(axis => _escapeHtml(axis.label) + ' ' + axis.stars.toFixed(1)).join('，');
    const nodes = axes.map((axis, i) => {
        const [x, y] = point(i, pentagonRadius(axis.stars));
        const [tx, ty] = point(i, 37);
        return `<circle cx="${x}" cy="${y}" r="2.2" fill="${axis.stars ? axis.color : '#64748b'}"/>
            <text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="700" fill="${axis.stars ? '#fff1cb' : '#a2afc1'}">${PENTAGON_LABELS[i]}</text>`;
    }).join('');
    const rating = profile.overallStars;
    const grade = profile.refinedForms.length ? 4
        : Math.max(OVERALL_RARITIES.indexOf(model.rarity), Math.min(3, rating - 1));
    const stars = Array.from({ length: 5 }, (_, i) =>
        `<polygon points="${_fiveStarPoints(7 + 14 * i, 7, 6, 3)}" fill="${i < rating ? '#f3cd75' : '#485468'}"/>`).join('');
    const target = options.compareTo;
    const diff = target ? Math.round((profile.overallExact - computeBulletStarProfile(target, options).overallExact) * 10) : 0;
    const delta = diff ? `<b class="vbc-delta ${diff > 0 ? 'is-up' : 'is-down'}">${diff > 0 ? '↑' : '↓'}${(Math.abs(diff) / 10).toFixed(1)}</b>` : '';
    return `<span class="vbc-rating" data-rarity="${OVERALL_RARITIES[grade]}">
        <svg class="vbc-pentagon" viewBox="-8 -6 92 88" role="img" aria-label="${labels}"><title>${labels}</title>
            <polygon points="${ring(27)}" stroke="#596577" fill="#090e16"/>
            <polygon points="${points}" stroke="${model.primaryMeta.color}" stroke-width="1.6" fill="${model.primaryMeta.color}" fill-opacity=".29"/>
            <polygon points="${ring(13.5)}" stroke="#769095" stroke-opacity=".5" fill="none"/>${previewPolygon}${nodes}
        </svg>
        <span class="vbc-rank"><span class="vbc-rarity-badge">${OVERALL_LABELS[grade]}</span>${delta}
        <svg viewBox="0 0 70 14" role="img" aria-label="综合 ${rating} 星"><g class="vbc-star-fill-layer">${stars}</g></svg></span></span>`;
}

export function renderBulletCardHtml(recipe, options = {}) {
    const {
        index = 0,
        role = '',          // 'chamber' | 'reserve' | 'primary' | 'donor' | ''
        badgeText = '',     // 如 '出战 #1' / '主弹' / '副弹' / '试射中'
        statusBadgeHtml = '', // 上下文短状态徽标（如 ✦淬20% / 已炼 / 拆4珠）
        compact = false,
        selected = false,
        disabled = false,
        disabledReason = '',
        showInfoBtn = false,
        infoBtnAttrs = '',
        extraClass = '',
        dataAttrs = '',
        tokenSize = compact ? 34 : 38,
        depth,
        round,
        chapter,
    } = options;

    const infused = options.justInfused === true ? ' data-just-infused="true"' : '';
    if (!recipe) {
        return `<div class="vbc-card vbc-empty ${compact ? 'is-compact' : ''} ${extraClass}"${infused} ${dataAttrs}>
            <div class="vbc-empty-dot">○</div>
            <div class="vbc-empty-label">空槽</div>
        </div>`;
    }

    const m = buildBulletCardModel(recipe, index, { depth, round, chapter });
    const sp = m.starProfile;
    const previewProfile = options.previewRecipe
        ? computeBulletStarProfile(options.previewRecipe, { depth, round, chapter }) : null;
    const damageDelta = previewProfile ? previewDelta(baseDamage(options.previewRecipe) - m.dmg) : '';
    const extraGain = previewProfile
        ? getExtraMulticast(options.previewRecipe, { respectSingleLock: true }) - m.extraMulticast : 0;
    const tagText = String(options.cardStatusTag?.text ?? '')
        .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]/gu, '').trim();
    const tone = String(options.cardStatusTag?.tone || 'neutral').replace(/[^a-z0-9_-]/gi, '');
    const affinityPill = tagText ? `<span class="vbc-affinity-pill is-${tone}">${_escapeHtml(tagText)}</span>` : '';
    // [P1 #11] 缩略图直径 <= 38px 走 is-micro：成像侧（composite_ammo_visuals.drawCompositeAmmo）
    // 按 baseR 自动跳过超凡三层徽环与冗余多层外环（见 MICRO_MAX_R），只留 5 档主锻造环 + 核心色。
    const smallToken = tokenSize <= 38;
    const tokenUrl = getAmmoTokenDataUrl(recipe, tokenSize);

    const orbVisual = tokenUrl
        ? `<span class="vbc-token-frame tier-${sp.tierKey}${smallToken ? ' is-micro' : ''}"><img src="${tokenUrl}" alt="" class="vbc-token-img" draggable="false" /></span>`
        : `<span class="vbc-orb" style="color:${m.primaryMeta.color};border-color:${m.primaryMeta.border};background:${m.primaryMeta.bg};">${renderAttrSvgIcon(m.primaryKey, { size: 24 })}</span>`;

    const maxSpecials = compact ? 2 : 3;
    const specialBadges = sp.specials.slice(0, maxSpecials).map(s => (
        s.isRefine
            ? `<span class="vbc-special-tag vbc-refine-chip is-rank-${s.rank}" data-refine-form="${s.key}" data-refine-rank="${s.rank}" style="color:${s.color};${BULLET_CARD_TYPE_SCALE.secondary}">${renderAttrSvgIcon(s.key)}${s.label}</span>`
            : `<span class="vbc-special-tag" style="color:${s.color};background:${s.bg};border-color:${s.border};${BULLET_CARD_TYPE_SCALE.secondary}">${renderAttrSvgIcon(s.key)}${s.label}</span>`
    ));
    if (sp.specials.length > maxSpecials) {
        specialBadges.push(`<span class="vbc-special-tag vbc-special-more" style="${BULLET_CARD_TYPE_SCALE.secondary}">+${sp.specials.length - maxSpecials}</span>`);
    }
    const specialRow = specialBadges.length > 0
        ? `<div class="vbc-specials-row">${specialBadges.join('')}</div>`
        : '';
    // [Ver 17.1] 浓缩转化徽记 + Ⅴ阶满阶印章（特殊属性行之下，星条之上）
    const masteryRow = buildMasteryBadgesHtml(recipe, { maxBadges: compact ? 1 : 2, compact });

    const roleClass = role ? `is-${role}` : '';
    const selClass = selected ? 'is-selected' : '';
    const tierBadge = m.tier > 0 ? `<span class="vbc-tier" style="${BULLET_CARD_TYPE_SCALE.tertiary}" title="${m.tier}阶合成弹">熔${m.tier}</span>` : '';
    const topBadge = badgeText ? `<span class="vbc-role-tag" style="font-size:10px;">${badgeText}</span>` : '';
    const carryTag = m.isCarry ? `<span class="vbc-carry-tag" style="font-size:10px;">留弹</span>` : '';
    const infoBtnHtml = showInfoBtn
        ? `<button type="button" class="vbc-info-btn" data-vbc-info-btn="true" aria-label="查看${m.shapeLabel}详细属性" title="查看详细属性" ${infoBtnAttrs}>${options.showCoreTraits ? '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>' : '详'}</button>`
        : '';

    // 严守 Ver 12.0 规则：单发弹（extraMulticast === 0）绝不出现 ×1 或 连射 字样
    const multiBase = m.extraMulticast > 0 ? `×${m.hits}` : renderAttrSvgIcon('multicast');
    const multiPart = m.extraMulticast > 0 || extraGain > 0
        ? `<span class="vbc-stat-multi" style="${BULLET_CARD_TYPE_SCALE.secondary}color:#60a5fa;">${multiBase}${extraGain > 0 ? previewDelta(extraGain) : ''}</span>`
        : '';
    const statusLine = statusBadgeHtml || disabledReason
        ? `<div class="vbc-stats-inline">${statusBadgeHtml || ''}${disabledReason ? `<span class="vbc-disabled-msg" style="font-size:10px;">${disabledReason}</span>` : ''}</div>`
        : '';

    const chart = renderBulletPentagon(recipe, { ...options, model: m, previewProfile });
    const outerTag = showInfoBtn ? 'div' : 'button';
    const outerAttrs = showInfoBtn
        ? `role="button" tabindex="${disabled ? '-1' : '0'}" ${disabled ? 'aria-disabled="true"' : ''}`
        : `type="button" ${disabled ? 'disabled aria-disabled="true"' : ''}`;

    return `<${outerTag} class="vbc-card vbc-star-card tier-${sp.tierKey} ${roleClass} ${selClass} ${compact ? 'is-compact' : ''} ${disabled ? 'is-disabled' : ''} ${showInfoBtn ? 'has-info-btn' : ''} ${extraClass}"
        style="--vbc-accent:${m.primaryMeta.color};--vbc-accent-bg:${m.primaryMeta.bg};"
        data-overall-stars="${sp.overallStars}"
        data-scoring-depth="${sp.depth}"
        ${outerAttrs}${infused} ${dataAttrs}>
        ${infoBtnHtml}
        ${selected && options.showCoreTraits ? '<svg class="vbc-slot-check" viewBox="0 0 24 24" aria-hidden="true"><path fill="#e5be67" d="M0 0h24v24Z"/><path stroke="#241607" stroke-width="2.2" fill="none" d="m10 6 3 3 6-6"/></svg>' : ''}
        <div class="vbc-corner-bar">
            <div class="vbc-corner-left">${topBadge}${tierBadge}${carryTag}</div>
            <div class="vbc-corner-right">${multiPart}<span class="vbc-stat-dmg" aria-label="伤${m.dmg}" style="${BULLET_CARD_TYPE_SCALE.primary}color:#ef4444;">${renderAttrSvgIcon('damage')}${m.dmg}${damageDelta}</span></div>
        </div>
        <div class="vbc-top-row">
                ${orbVisual}
            <div class="vbc-head-right">${statusLine}${chart}</div>
            ${(options.showCoreTraits ?? previewProfile) ? renderCoreTraits(sp, previewProfile) : ''}${affinityPill}
        </div>
        ${masteryRow}
        ${specialRow}
    </${outerTag}>`;
}

/**
 * [Ver 13.3] 渲染未觉醒「？？？ 形态」神秘淬火预览卡（与统一子弹卡同框高、绝不剧透形态真名）
 */
export function renderMysteryForgedCardHtml(baseRecipe, { chancePct = 10, badgeText = '未知态', sourceHint = '', depth, round, chapter } = {}) {
    const m = buildBulletCardModel(baseRecipe || {}, 0, { depth, round, chapter });
    const sp = m.starProfile;
    const starRowsHtml = sp.dimensions.map(dim => renderStarRowHtml(dim, { compact: true, dense: true })).join('');
    return `<div class="vbc-card vbc-star-card is-compact is-mystery" data-scoring-depth="${sp.depth}" tabindex="-1">
        <div class="vbc-corner-bar">
            <div class="vbc-corner-left"><span class="vbc-role-tag" style="font-size:10px;">${badgeText}</span></div>
            <div class="vbc-corner-right"><span class="vbc-tier-pill" style="font-size:10px;">？</span></div>
        </div>
        <div class="vbc-top-row">
            <span class="vbc-token-frame is-mystery-orb" aria-hidden="true">？</span>
            <div class="vbc-head-right">
                <div class="vbc-name-line"><span class="vbc-name" style="${BULLET_CARD_TYPE_SCALE.primary}">？？？ 形态</span></div>
                <div class="vbc-stats-inline">
                    <span class="vbc-stat-mystery" style="${BULLET_CARD_TYPE_SCALE.primary}">感应 ${chancePct}%</span>
                    ${sourceHint ? `<span class="vbc-stat-sub" style="${BULLET_CARD_TYPE_SCALE.tertiary}">${sourceHint}</span>` : ''}
                </div>
            </div>
        </div>
        <div class="vbc-specials-row"><span class="vbc-special-tag is-mystery-tag" style="${BULLET_CARD_TYPE_SCALE.secondary}">◈ 未知超凡</span></div>
        <div class="vbc-star-matrix" title="${sp.calibrationSummary}" aria-label="${sp.calibrationSummary}">${starRowsHtml}</div>
    </div>`;
}

/**
 * [Ver 15.1] 弹药详情气泡文案字典（点击纯 ICON 标签 / 维度标题行时按需展开，绝不铺陈在弹窗主体）
 */
export const BULLET_ATTR_EXPLAINERS = Object.freeze({
    damage: Object.freeze({
        name: '基础伤害',
        codexId: 'truth_core_ammo_replace',
        desc: (v) => `单次命中的基础威力为 ${v}，按比例放大元素反应与部分超凡特效伤害。`,
        badgeVal: (v) => `${v}`,
    }),
    multicast: Object.freeze({
        name: '连射',
        codexId: 'truth_core_ammo_replace',
        desc: (v, ctx) => `单次发射连续射出 ${ctx?.hits ?? (v + 1)} 发（额外连射 +${ctx?.extraMulticast ?? v}）；普通单发不算连射。`,
        badgeVal: (v, ctx) => `×${ctx?.hits ?? (v + 1)}（连射+${ctx?.extraMulticast ?? v}）`,
    }),
    bounce: Object.freeze({
        name: '弹射',
        codexId: 'bounce',
        desc: (v) => `命中敌人或边界后可额外弹射 ${v} 次，适合在密集怪群中持续连击。`,
        badgeVal: (v) => `${v} 次`,
    }),
    pierce: Object.freeze({
        name: '穿透',
        codexId: 'pierce',
        desc: (v) => `弹体可贯穿 ${v} 名敌人直击后排，擅长瓦解纵列与护卫阵型。`,
        badgeVal: (v) => `${v} 次`,
    }),
    scatter: Object.freeze({
        name: '散射',
        codexId: 'scatter',
        desc: (v) => `携带 ${v} 层散射，飞行与命中时额外分裂侧翼弹幕，显著扩大清场宽度。`,
        badgeVal: (v) => `${v} 层`,
    }),
    pyro: Object.freeze({
        name: '火焰',
        codexId: 'pyro',
        desc: (v) => `命中为目标升温（${v} 层）：≥34°C 附带火伤，≥100°C 回合末持续灼烧，高温可引爆。`,
        badgeVal: (v) => `${v} 层`,
    }),
    cryo: Object.freeze({
        name: '冰霜',
        codexId: 'cryo',
        desc: (v) => `命中降低目标温度（${v} 层）：<0°C 施加易伤，达到 -100°C 冻结目标使其停动。`,
        badgeVal: (v) => `${v} 层`,
    }),
    lightning: Object.freeze({
        name: '闪电',
        codexId: 'lightning',
        desc: (v) => `命中触发连锁闪电（${v} 层）在敌群间弹跳放电，目标温度越低连锁率越高。`,
        badgeVal: (v) => `${v} 层`,
    }),
    venom: Object.freeze({
        name: '剧毒',
        codexId: 'venom',
        desc: (v) => `命中叠加 ${v} 层毒素，敌人行动前结算无视护盾的持续毒伤，过热时每回合跳 2 次。`,
        badgeVal: (v) => `${v} 层`,
    }),
    laser: Object.freeze({
        name: '激光',
        codexId: 'laser',
        desc: () => '发射瞬时穿透光束直击整条路径，连射时合并为持续高频照射（单层特殊属性，永不叠层）。',
        badgeVal: () => '单层',
    }),
    explosive: Object.freeze({
        name: '爆破',
        codexId: 'explosive',
        desc: () => '命中敌人时触发剧烈范围爆炸，对周围敌军造成溅射伤害。',
        badgeVal: (v) => (v > 1 ? `${v} 层` : '已激活'),
    }),
    overcharge: Object.freeze({
        name: '超载',
        codexId: 'overcharge',
        desc: () => '飞行中随弹跳与穿透积累充能，弹体消散时引爆大范围高额冲击波（单层特殊属性）。',
        badgeVal: () => '单层',
    }),
    echo: Object.freeze({
        name: '回响',
        codexId: 'echo',
        desc: () => '弹跳时有概率向反方向镜像分裂回响子弹，继承部分属性继续打击（单层特殊属性，每弹最多 3 次）。',
        badgeVal: () => '单层',
    }),
    wind: Object.freeze({
        name: '疾风',
        codexId: 'wind',
        desc: () => '命中落点展开风暴法阵，持续释放风刃席卷周围敌人。',
        badgeVal: (v) => (v > 1 ? `${v} 层` : '已激活'),
    }),
    flying_sword: Object.freeze({
        name: '飞剑',
        codexId: 'truth_transcendent_sword',
        desc: () => '召唤索敌飞剑主动斩击并追猎场上敌人。',
        badgeVal: (v) => (v > 1 ? `${v} 层` : '已激活'),
    }),
    rainbow: Object.freeze({
        name: '七彩',
        codexId: 'truth_transcendent_prism',
        desc: () => '蕴含全光谱棱镜之力，可同时触发并放大多种元素协同效果。',
        badgeVal: () => '已激活',
    }),
    matryoshka: Object.freeze({
        name: '套娃',
        codexId: 'matryoshka',
        desc: () => '弹体消散时自动分裂并射出内藏的下一枚子弹，形成接力连击。',
        badgeVal: () => '已激活',
    }),
    resonance: Object.freeze({
        name: '共鸣',
        codexId: 'truth_core_alchemy_table',
        desc: (v) => `强化本发子弹触发的持续效果与炼金协同倍率（${v} 层）。`,
        badgeVal: (v) => `${v} 层`,
    }),
});

// 五个独立属性使用原分组逐项权重和动态阈值。元素保留混修协同，只用主元素决定色相。
function buildRadarAxes(profile) {
    const { firepower, ballistics, elements } = profile;
    function axis(group, key, label) {
        const segment = group.segments.find(part => part.key === key);
        return {
            key, label, icon: key, color: BULLET_STAR_COLORS[group.key][key],
            value: segment?.value ?? 0,
            stars: scoreToExactStars(segment?.weight ?? 0, group.thresholds),
        };
    }
    const main = elements.segments[0];
    return [
        axis(firepower, 'damage', '伤害'),
        axis(firepower, 'multicast', '连射'),
        axis(ballistics, 'bounce', '弹射'),
        axis(ballistics, 'pierce', '穿透'),
        axis(ballistics, 'scatter', '散射'),
        {
            key: 'elements', label: main ? '元素·' + main.label : '元素',
            icon: main?.key || 'elements', color: main?.color || '#64748b',
            value: elements.segments.reduce((sum, part) => sum + part.value, 0),
            stars: elements.exactStars,
        },
    ];
}

function buildMechanismChips(model) {
    const chips = [];
    if (model.tier > 0) {
        const text = '融合' + MASTERY_ROMAN_BADGE[Math.min(3, Math.floor(model.tier))];
        chips.push({ key: 'fusion', text, label: text });
    }
    for (const item of model.starProfile.specials) {
        const text = item.isRefine ? item.short + item.rankRoman : item.label;
        chips.push({ key: item.key, text, label: item.fullName || text, isRefine: item.isRefine });
    }
    for (const affix of buildRefinementAffixBadges(model.recipe)) {
        chips.push({
            key: affix.key, isAffix: true, label: affix.text,
            text: affix.name.slice(0, 2) + MASTERY_ROMAN_BADGE[affix.level],
        });
    }
    return chips;
}

export function buildAmmoPlateModel(recipe, index = 0, options = {}) {
    const model = buildBulletCardModel(recipe, index, options);
    const axes = buildRadarAxes(model.starProfile);
    const allChips = buildMechanismChips(model);
    return { ...model, axes, chips: allChips.slice(0, 3), allChips };
}

function _escapeHtml(raw) {
    return String(raw ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function _buildAttrBubbleData(key, value, { extraMulticast = 0, hits = 1 } = {}) {
    const meta = getAttrMeta(key);
    const exp = BULLET_ATTR_EXPLAINERS[key];
    const pal = COMPACT_CHIP_COLORS[key] || { text: '#f0f3f5', dot: meta.color || '#94a3b8' };
    const ctx = { extraMulticast, hits };
    const name = exp?.name || meta.name || key;
    const desc = exp ? exp.desc(value, ctx) : `${name}强化（${value}），点击图鉴查看完整机制。`;
    const badgeVal = exp ? exp.badgeVal(value, ctx) : String(value);
    const codexId = exp?.codexId || key;
    // [Ver 17.1] 单层特殊属性只显示图标 + 名称，绝不把 5 层写成「超载5」
    const singleLayer = SINGLE_LAYER_BADGE_KEYS.includes(key);
    const valText = singleLayer
        ? ''
        : (key === 'multicast'
            ? `×${hits}`
            : ((key === 'rainbow' || key === 'matryoshka') ? '✦' : String(value)));
    return {
        key,
        name,
        value: singleLayer ? 1 : value,
        valText,
        singleLayer,
        iconSrc: attrIconSrc(key),
        fallbackIcon: meta.icon || '✦',
        color: pal.text,
        borderColor: pal.dot || meta.color || '#64748b',
        bubble: {
            anchorId: `attr:${key}`,
            kind: 'attribute',
            key,
            iconSrc: attrIconSrc(key),
            fallbackIcon: meta.icon || '✦',
            title: name,
            badge: badgeVal,
            color: pal.text,
            desc,
            subNote: key === 'multicast' ? MULTICAST_RULE_EXPLAINER : '',
            codexId,
            codexLabel: '图鉴',
        },
    };
}

/**
 * [Ver 15.1] 构建子弹详情去文本化双行维度模型（3 维度双行 + 特殊/超凡行 + 点击气泡数据）
 */
export function buildBulletAnatomyModel(recipe = {}, index = 0, options = {}) {
    const m = buildBulletCardModel(recipe, Math.max(0, index), {
        depth: options?.depth,
        round: options?.round,
        chapter: options?.chapter,
    });
    const sp = m.starProfile;
    const r = recipe && typeof recipe === 'object' ? recipe : {};

    const dimChipSpecs = {
        firepower: () => {
            const list = [];
            list.push(_buildAttrBubbleData('damage', m.dmg));
            if (m.extraMulticast > 0) {
                list.push(_buildAttrBubbleData('multicast', m.extraMulticast, {
                    extraMulticast: m.extraMulticast,
                    hits: m.hits,
                }));
            }
            return list;
        },
        ballistics: () => {
            const list = [];
            for (const k of ['bounce', 'pierce', 'scatter']) {
                const v = _nonNegInt(r[k]);
                if (v > 0) list.push(_buildAttrBubbleData(k, v));
            }
            return list;
        },
        elements: () => {
            const list = [];
            for (const k of ['pyro', 'cryo', 'lightning', 'venom']) {
                const v = _nonNegInt(r[k]);
                if (v > 0) list.push(_buildAttrBubbleData(k, v));
            }
            return list;
        },
    };

    const dimCodexFallback = {
        firepower: 'truth_core_ammo_replace',
        ballistics: 'bounce',
        elements: 'pyro',
    };

    const dimensions = sp.dimensions.map(dim => {
        const chips = (dimChipSpecs[dim.key] ? dimChipSpecs[dim.key]() : []);
        const exactText = dim.exactStars > 0 ? `${dim.exactStars.toFixed(1)}★` : '0.0★';
        const depthNote = dim.depth > 1
            ? `第 ${dim.depth} 关动态校准（门槛 ×${dim.depthScale.toFixed(2)}）：${dim.thresholdSummary}`
            : `第 1 关基准阈值：${dim.thresholdSummary}`;
        const contributorText = dim.segments.length > 0
            ? `当前构成：${dim.segments.map(s => `${s.label} ${s.value}（+${Math.round(s.weight * 10) / 10}）`).join(' · ')}`
            : `当前暂无${dim.label}属性强化`;
        const synergyNote = (dim.key === 'elements' && dim.segments.length >= 2)
            ? ' · 多元素混修已触发 +15% 协同加成'
            : '';
        const codexId = chips[0]?.bubble?.codexId || dimCodexFallback[dim.key] || 'truth_core_ammo_replace';
        return {
            key: dim.key,
            label: dim.label,
            dim,
            chips,
            bubble: {
                anchorId: `dim:${dim.key}`,
                kind: 'dimension',
                key: dim.key,
                iconSrc: null,
                fallbackIcon: '★',
                title: `${dim.label}评级`,
                badge: `${exactText} / 5★`,
                color: '#fde68a',
                desc: `评分公式：${dim.ruleText}`,
                subNote: `当前得分 ${dim.raw} 分${synergyNote}\n${depthNote}\n${contributorText}`,
                codexId,
                codexLabel: '图鉴',
            },
        };
    });

    const specials = [];
    const seenSpecialKeys = new Set();
    for (const spec of sp.specials) {
        if (spec.isRefine) {
            const recipeDef = REFINEMENT_RECIPES?.[spec.key];
            const formMeta = REFINE_FORM_META?.[spec.key];
            const tierInfo = recipeDef?.tiers?.[spec.rank];
            const rankRoman = spec.rankRoman || 'Ⅰ';
            const effectDesc = tierInfo?.effect || formMeta?.desc || '已觉醒超凡精炼形态，点击超凡图鉴查看完整机制。';
            const gainLine = recipeDef?.gainSummary ? `进阶脉络：${recipeDef.gainSummary}` : '';
            specials.push({
                key: spec.key,
                isRefine: true,
                rank: spec.rank,
                rankRoman,
                short: spec.short,
                title: spec.fullName || `${formMeta?.name || spec.label}${rankRoman}`,
                color: spec.color || '#fde68a',
                bubble: {
                    anchorId: `refine:${spec.key}`,
                    kind: 'refine',
                    key: spec.key,
                    iconSrc: null,
                    fallbackIcon: spec.icon,
                    title: `${formMeta?.name || spec.short || spec.label} ${rankRoman}`,
                    badge: `超凡 ${rankRoman}阶`,
                    color: spec.color || '#fde68a',
                    desc: effectDesc,
                    subNote: gainLine,
                    codexId: `truth_transcendent_${spec.key}`,
                    codexLabel: '超凡图鉴',
                },
            });
            seenSpecialKeys.add(`refine:${spec.key}`);
            continue;
        }
        if (seenSpecialKeys.has(spec.key)) continue;
        seenSpecialKeys.add(spec.key);
        const trait = _buildAttrBubbleData(spec.key, spec.value || 1);
        specials.push({
            ...trait,
            isRefine: false,
            bubble: {
                ...trait.bubble,
                anchorId: `spec:${spec.key}`,
                kind: 'special',
            },
        });
    }
    const resonanceVal = _nonNegInt(r.resonance);
    if (resonanceVal > 0 && !seenSpecialKeys.has('resonance')) {
        const resTrait = _buildAttrBubbleData('resonance', resonanceVal);
        specials.push({
            ...resTrait,
            isRefine: false,
            bubble: {
                ...resTrait.bubble,
                anchorId: 'spec:resonance',
                kind: 'special',
            },
        });
    }

    return {
        model: m,
        starProfile: sp,
        dimensions,
        specials,
    };
}

/** 渲染解剖详情，事件和浮层定位由打开函数绑定。 */
export function renderBulletAnatomyHtml(anatomy, {
    tokenUrl = '', isDirectRecipe = true, ammoIndex = 0, isSelected = false, onToggleSelect = null, shotEstimate = '',
} = {}) {
    const { model: m, starProfile: sp, dimensions, specials } = anatomy;
    const recipe = m.recipe || {};
    const effectiveRecipe = m.profile.multicast === m.extraMulticast
        ? recipe : { ...recipe, multicast: m.extraMulticast };
    const headOrbHtml = tokenUrl
        ? `<span class="vbc-token-frame vbc-token-lg tier-${sp.tierKey}"><img src="${tokenUrl}" alt="" class="vbc-token-img"/></span>`
        : `<span class="vbc-orb vbc-orb-lg" style="color:${m.primaryMeta.color};border-color:${m.primaryMeta.border};background:${m.primaryMeta.bg};">${renderAttrSvgIcon(m.primaryKey, { size: 24 })}</span>`;

    const slotTag = !isDirectRecipe
        ? (ammoIndex === 0 ? ' · 当前主膛' : ` · 候弹 #${ammoIndex + 1}`)
        : '';

    const dimensionsHtml = dimensions.map(g => {
        const chipsHtml = g.chips.length > 0
            ? g.chips.map(chip => {
                const iconVisual = `<span class="vbc-icon-chip-img">${renderAttrSvgIcon(chip.key, { size: 18 })}</span>`;
                return `<button type="button" class="vbc-icon-chip"
                    style="--vbc-chip-color:${chip.color};--vbc-chip-border:${chip.borderColor};"
                    data-bubble-trigger="true"
                    data-bubble-id="${chip.bubble.anchorId}"
                    data-bubble-kind="attribute"
                    data-attr-key="${chip.key}"
                    data-anatomy-codex="${chip.bubble.codexId}"
                    aria-expanded="false"
                    aria-label="${_escapeHtml(chip.name)} ${_escapeHtml(chip.valText)}，点击查看说明">${iconVisual}<span class="vbc-icon-chip-val">${_escapeHtml(chip.valText)}</span></button>`;
            }).join('')
            : `<span class="vbc-dim-empty" aria-label="暂无${g.label}属性">—</span>`;

        const exactText = g.dim.exactStars > 0 ? `${g.dim.exactStars.toFixed(1)}星` : '0星';
        return `<section class="vbc-dim-group" data-dim="${g.key}" data-depth="${g.dim.depth}">
            <button type="button" class="vbc-dim-head"
                data-bubble-trigger="true"
                data-bubble-id="${g.bubble.anchorId}"
                data-bubble-kind="dimension"
                data-dim="${g.key}"
                aria-expanded="false"
                aria-label="${g.label} ${exactText}，点击查看计算公式与第${g.dim.depth}关校准说明">
                <span class="vbc-dim-name">${g.label}</span>
                <span class="vbc-dim-stars">${renderStarBarSvg(g.dim, { compact: false })}</span>
                <span class="vbc-dim-info-dot" aria-hidden="true">ⓘ</span>
            </button>
            <div class="vbc-dim-chips">${chipsHtml}</div>
        </section>`;
    }).join('');

    const specialsHtml = specials.length > 0
        ? `<section class="vbc-special-section" data-special-section="true" aria-label="特殊与超凡形态">
            <div class="vbc-special-chips">${specials.map(spec => {
                if (spec.isRefine) {
                    return `<button type="button" class="vbc-special-chip vbc-refine-chip is-rank-${spec.rank}"
                        data-bubble-trigger="true"
                        data-bubble-id="${spec.bubble.anchorId}"
                        data-bubble-kind="refine"
                        data-refine-form="${spec.key}"
                        data-refine-rank="${spec.rank}"
                        data-anatomy-codex="${spec.bubble.codexId}"
                        aria-expanded="false"
                        aria-label="${_escapeHtml(spec.title)}，点击查看超凡效果"><span class="vbc-special-chip-ico" aria-hidden="true">${renderAttrSvgIcon(spec.key, { size: 18 })}</span><span class="vbc-special-chip-rank">${_escapeHtml(spec.short)}${spec.rankRoman}</span></button>`;
                }
                const iconVisual = `<span class="vbc-icon-chip-img">${renderAttrSvgIcon(spec.key, { size: 18 })}</span>`;
                return `<button type="button" class="vbc-special-chip is-trait"
                    style="--vbc-chip-color:${spec.color};--vbc-chip-border:${spec.borderColor};"
                    data-bubble-trigger="true"
                    data-bubble-id="${spec.bubble.anchorId}"
                    data-bubble-kind="special"
                    data-attr-key="${spec.key}"
                    data-anatomy-codex="${spec.bubble.codexId}"
                    aria-expanded="false"
                    aria-label="${_escapeHtml(spec.name)} ${_escapeHtml(spec.valText)}，点击查看说明">${iconVisual}<span class="vbc-icon-chip-val">${_escapeHtml(spec.valText)}</span></button>`;
            }).join('')}</div>
        </section>`
        : '';

    return `
        <div class="vbc-anatomy-sheet">
            <div class="vbc-anatomy-head">
                <div class="vbc-anatomy-title-wrap">
                    ${headOrbHtml}
                    <div class="vbc-anatomy-title-col">
                        <div class="vbc-anatomy-title">${m.shapeLabel}${slotTag}${m.tier > 0 ? ` <span class="vbc-tier">熔${m.tier}阶</span>` : ''}</div>
                        <div class="vbc-anatomy-sub">${renderOverallStarsHtml(sp.overallStars, { tierKey: sp.tierKey, exactScore: sp.overallExact })} · ${m.statsBadge}${shotEstimate ? ' · ' + shotEstimate : ''}</div>
                    </div>
                </div>
                <button type="button" class="vbc-anatomy-close pf-mini-btn" aria-label="关闭">✕</button>
            </div>
            <div class="vbc-anatomy-body vbc-anatomy-list vbc-anatomy-icon-grid">
                ${dimensionsHtml}
                ${specialsHtml}
                ${buildMasteryBadgesHtml(effectiveRecipe, {
                    maxBadges: MASTERY_ATTR_ORDER.length,
                    maxPerks: MASTERY_ATTR_ORDER.length * MASTERY_LAYER_STOPS.length,
                })}
                ${buildAttrProgressHtml(effectiveRecipe, { maxRows: MASTERY_ATTR_ORDER.length, hint: '阶梯注入 1/2/3/5 点每层 · 50 层封顶' })}
            </div>
            <div class="vbc-anatomy-foot">
                ${typeof onToggleSelect === 'function' ? `<button type="button" class="pf-btn-primary vbc-anatomy-action vbc-anatomy-select">${isSelected ? '取消选择此弹' : '✓ 选择此弹上阵'}</button>` : ''}
                ${(!isDirectRecipe && ammoIndex > 0) ? `<button type="button" class="pf-btn-primary vbc-anatomy-action vbc-anatomy-swap">${renderAttrSvgIcon('swap')} 切换此弹入膛</button>` : ''}
                <button type="button" class="pf-mini-btn vbc-anatomy-codex" data-anatomy-open-book>${renderAttrSvgIcon('book')} 图鉴</button>
                <button type="button" class="pf-btn-secondary vbc-anatomy-action vbc-anatomy-ok">关闭</button>
            </div>
        </div>
        <div id="vbc-anatomy-bubble" class="vbc-anatomy-bubble" role="tooltip" hidden aria-hidden="true"></div>
    `;
}

/**
 * 打开移动端友好的「弹药解剖弹窗」（Ver 15.1 去文本化极简重构：
 * 维度双行[标题+星条 / 纯ICON+数量] + 特殊/超凡徽章行 + 点击弹出暗黑炼金智能防裁切说明气泡）
 * 支持传 ammoIndex（弹匣索引）或直接传入 recipe 对象（供选弹/库存/预演/演示板查看详情）。
 */
export function openBulletAnatomyModal(game, ammoIndexOrRecipe = 0, options = {}) {
    if (typeof document === 'undefined') return false;
    const isDirectRecipe = ammoIndexOrRecipe && typeof ammoIndexOrRecipe === 'object';
    const queue = Array.isArray(game?.ammoQueue) ? game.ammoQueue : [];
    const ammoIndex = isDirectRecipe ? -1 : Number(ammoIndexOrRecipe) || 0;
    const recipe = isDirectRecipe ? ammoIndexOrRecipe : (queue[ammoIndex] || queue[0]);
    if (!recipe) return false;
    const returnFocus = document.activeElement;
    const { isSelected = null, onToggleSelect = null } = options || {};

    const existing = document.getElementById('bullet-anatomy-overlay');
    if (existing) {
        if (typeof existing._vbcCleanup === 'function') existing._vbcCleanup();
        existing.remove();
    }

    const anatomy = buildBulletAnatomyModel(recipe, Math.max(0, ammoIndex), {
        depth: options?.depth,
        round: options?.round ?? game?.round,
        chapter: options?.chapter,
    });
    const { dimensions, specials } = anatomy;
    const tokenUrl = getAmmoTokenDataUrl(recipe, 52);
    let shotEstimate = '';
    if (!isDirectRecipe) {
        try {
            const shot = readQueuedShot(game, queue, ammoIndex, ammoIndex === 0);
            if (shot) shotEstimate = `出膛预估：${shot.power} · ${shot.burst}`;
        } catch { /* fallback */ }
    }

    const bubblePayloads = new Map();
    for (const g of dimensions) {
        bubblePayloads.set(g.bubble.anchorId, g.bubble);
        for (const chip of g.chips) {
            bubblePayloads.set(chip.bubble.anchorId, chip.bubble);
        }
    }
    for (const s of specials) {
        bubblePayloads.set(s.bubble.anchorId, s.bubble);
    }

    const overlay = document.createElement('div');
    overlay.id = 'bullet-anatomy-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '弹药详情');
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        overlay.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
    });

    const firstCodexId = specials[0]?.bubble?.codexId
        || dimensions.find(d => d.chips.length > 0)?.chips[0]?.bubble?.codexId
        || 'truth_core_ammo_replace';

    overlay.innerHTML = renderBulletAnatomyHtml(anatomy, {
        tokenUrl, isDirectRecipe, ammoIndex, isSelected, onToggleSelect, shotEstimate,
    });

    const sheetEl = overlay.querySelector('.vbc-anatomy-sheet');
    const bodyEl = overlay.querySelector('.vbc-anatomy-body');
    const bubbleEl = overlay.querySelector('#vbc-anatomy-bubble');
    let activeBubbleId = null;
    let activeTriggerEl = null;

    const positionBubble = (anchorEl) => {
        if (!bubbleEl || !anchorEl) return;
        const vw = (typeof window !== 'undefined' && Number(window.innerWidth) > 0) ? Number(window.innerWidth) : 375;
        const vh = (typeof window !== 'undefined' && Number(window.innerHeight) > 0) ? Number(window.innerHeight) : 667;
        const rawAnchor = typeof anchorEl.getBoundingClientRect === 'function' ? anchorEl.getBoundingClientRect() : null;
        const rawSheet = typeof sheetEl?.getBoundingClientRect === 'function' ? sheetEl.getBoundingClientRect() : null;
        const rawBubble = typeof bubbleEl.getBoundingClientRect === 'function' ? bubbleEl.getBoundingClientRect() : null;

        const aRect = (rawAnchor && (rawAnchor.width > 0 || rawAnchor.height > 0))
            ? rawAnchor
            : { left: Math.round(vw * 0.25), top: Math.round(vh * 0.42), right: Math.round(vw * 0.75), bottom: Math.round(vh * 0.48), width: Math.round(vw * 0.5), height: 34 };
        const sRect = (rawSheet && rawSheet.width > 0)
            ? rawSheet
            : { left: 10, top: 36, right: vw - 10, bottom: vh - 36, width: vw - 20, height: vh - 72 };
        const bw = (rawBubble && rawBubble.width > 0) ? Math.min(rawBubble.width, vw - 16) : Math.min(286, vw - 24);
        const bh = (rawBubble && rawBubble.height > 0) ? rawBubble.height : 126;

        const safeLeft = Math.max(8, sRect.left + 6);
        const safeRight = Math.min(vw - 8, sRect.right - 6);
        const anchorCenterX = aRect.left + aRect.width / 2;
        const maxLeft = Math.max(safeLeft, safeRight - bw);
        const left = Math.max(safeLeft, Math.min(maxLeft, anchorCenterX - bw / 2));
        const arrowX = Math.max(16, Math.min(bw - 16, anchorCenterX - left));

        const gap = 9;
        const spaceAbove = aRect.top - 10;
        const spaceBelow = (vh - 10) - aRect.bottom;
        let placement = 'bottom';
        if (spaceAbove >= bh + gap && (spaceBelow < bh + gap || aRect.top > vh * 0.56)) {
            placement = 'top';
        } else if (spaceBelow < bh + gap && spaceAbove > spaceBelow) {
            placement = 'top';
        }
        let top = placement === 'top' ? (aRect.top - bh - gap) : (aRect.bottom + gap);
        top = Math.max(8, Math.min(Math.max(8, vh - bh - 8), top));

        bubbleEl.dataset.placement = placement;
        bubbleEl.style.left = `${Math.round(left)}px`;
        bubbleEl.style.top = `${Math.round(top)}px`;
        if (typeof bubbleEl.style.setProperty === 'function') {
            bubbleEl.style.setProperty('--vbc-bubble-arrow-x', `${Math.round(arrowX)}px`);
        }
    };

    const hideBubble = () => {
        if (activeTriggerEl) {
            activeTriggerEl.setAttribute('aria-expanded', 'false');
            activeTriggerEl.classList?.remove('is-bubble-active');
        }
        activeBubbleId = null;
        activeTriggerEl = null;
        if (bubbleEl) {
            bubbleEl.hidden = true;
            bubbleEl.setAttribute('aria-hidden', 'true');
            bubbleEl.classList?.remove('is-open');
            delete bubbleEl.dataset.bubbleId;
            delete bubbleEl.dataset.bubbleKind;
            bubbleEl.innerHTML = '';
        }
    };

    const showBubble = (anchorEl, payload) => {
        if (!bubbleEl || !payload) return;
        if (activeBubbleId === payload.anchorId) {
            hideBubble();
            return;
        }
        if (activeTriggerEl && activeTriggerEl !== anchorEl) {
            activeTriggerEl.setAttribute('aria-expanded', 'false');
            activeTriggerEl.classList?.remove('is-bubble-active');
        }
        activeBubbleId = payload.anchorId;
        activeTriggerEl = anchorEl;
        anchorEl.setAttribute('aria-expanded', 'true');
        anchorEl.classList?.add('is-bubble-active');

        const iconHtml = renderAttrSvgIcon(payload.key, { size: 22 });
        const subLinesHtml = payload.subNote
            ? `<div class="vbc-bubble-sub">${payload.subNote.split('\n').map(line => `<div class="vbc-bubble-sub-line">${_escapeHtml(line)}</div>`).join('')}</div>`
            : '';

        bubbleEl.innerHTML = `
            <div class="vbc-bubble-head">
                <div class="vbc-bubble-title-wrap">
                    ${iconHtml}
                    <span class="vbc-bubble-title" style="color:${payload.color || '#f0f3f5'};">${_escapeHtml(payload.title)}</span>
                    ${payload.badge ? `<span class="vbc-bubble-badge">${_escapeHtml(payload.badge)}</span>` : ''}
                </div>
                <button type="button" class="vbc-bubble-close" data-bubble-close="true" aria-label="关闭说明气泡">✕</button>
            </div>
            <div class="vbc-bubble-desc">${_escapeHtml(payload.desc)}</div>
            ${subLinesHtml}
            ${payload.codexId ? `<div class="vbc-bubble-foot">
                <button type="button" class="vbc-bubble-codex-btn" data-bubble-codex="${_escapeHtml(payload.codexId)}" data-anatomy-codex="${_escapeHtml(payload.codexId)}">${renderAttrSvgIcon('book')} ${_escapeHtml(payload.codexLabel || '图鉴')}</button>
            </div>` : ''}
        `;

        bubbleEl.hidden = false;
        bubbleEl.setAttribute('aria-hidden', 'false');
        bubbleEl.dataset.bubbleId = payload.anchorId;
        bubbleEl.dataset.bubbleKind = payload.kind;
        bubbleEl.classList?.add('is-open');
        positionBubble(anchorEl);

        bubbleEl.querySelector('[data-bubble-close]')?.addEventListener('click', (ev) => {
            ev.stopPropagation();
            hideBubble();
        });
        bubbleEl.querySelector('[data-bubble-codex]')?.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const cid = ev.currentTarget?.dataset?.bubbleCodex || payload.codexId;
            if (cid) game?.ui_openTruthBook?.({ fromOverlay: true, entryId: cid });
        });
    };

    const onKeyDown = (e) => {
        if (e?.key !== 'Escape') return;
        e.preventDefault?.();
        e.stopPropagation?.();
        if (activeBubbleId) {
            hideBubble();
            return;
        }
        close();
    };

    const cleanup = () => {
        hideBubble();
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('keydown', onKeyDown);
        }
    };
    const close = () => {
        cleanup();
        overlay.remove();
        if (returnFocus?.isConnected) returnFocus.focus?.({ preventScroll: true });
    };
    overlay._vbcCleanup = cleanup;

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('keydown', onKeyDown);
    }

    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            close();
            return;
        }
        if (activeBubbleId) {
            const target = e.target;
            const inBubble = typeof target?.closest === 'function' ? !!target.closest('#vbc-anatomy-bubble') : (target === bubbleEl);
            const inTrigger = typeof target?.closest === 'function' ? !!target.closest('[data-bubble-trigger]') : false;
            if (!inBubble && !inTrigger) hideBubble();
        }
    });
    sheetEl?.addEventListener('click', (e) => {
        if (!activeBubbleId) return;
        const target = e.target;
        const inBubble = typeof target?.closest === 'function' ? !!target.closest('#vbc-anatomy-bubble') : (target === bubbleEl);
        const inTrigger = typeof target?.closest === 'function' ? !!target.closest('[data-bubble-trigger]') : false;
        if (!inBubble && !inTrigger) hideBubble();
    });
    bubbleEl?.addEventListener('click', (e) => {
        e.stopPropagation();
    });
    bodyEl?.addEventListener('scroll', () => {
        if (activeBubbleId) hideBubble();
    }, { passive: true });

    overlay.querySelectorAll('[data-bubble-trigger]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const bid = btn.dataset?.bubbleId || btn.getAttribute?.('data-bubble-id');
            const payload = bid ? bubblePayloads.get(bid) : null;
            if (payload) showBubble(btn, payload);
        });
    });

    overlay.querySelector('.vbc-anatomy-close')?.addEventListener('click', close);
    overlay.querySelector('.vbc-anatomy-ok')?.addEventListener('click', close);
    overlay.querySelector('[data-anatomy-open-book]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        game?.ui_openTruthBook?.({ fromOverlay: true, entryId: firstCodexId });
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

    // [Ver 13.2b] 统一挂载到 document.body 并置顶，彻底杜绝在特效画廊/实弹预演/倍率熔炉弹层内点「详」被遮挡
    (document.body || document.getElementById('game-container')).appendChild(overlay);
    overlay.querySelector('.vbc-anatomy-close')?.focus?.({ preventScroll: true });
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
            laser: 1,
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
            overcharge: 1,
            echo: 1,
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
    {
        id: 'mastery_hundred',
        title: '⑪ 满阶Ⅴ·精炼专精',
        tag: 'Ⅴ阶满层',
        recipe: {
            damage: 50,
            pyro: 50,
            bounce: 40,
            pierce: 25,
            scatter: 50,
            venom: 12,
            multicast: 10,
            _condensed: {
                damage: { rank: 2, mult: 1, affixId: 'damage_hammer_suppress', affixName: '重锤压制', totalCondensed: 20, lastRound: 3 },
                pyro: { rank: 1, mult: 1, affixId: 'pyro_ember_scar', affixName: '余烬熔痕', totalCondensed: 10, lastRound: 3 },
                scatter: { rank: 3, mult: 1, affixId: 'scatter_star_cluster', affixName: '星簇合击', totalCondensed: 50, lastRound: 4 },
            },
            _refinementMastery: {
                pyro: { level: 1, affixName: '余烬熔痕' },
                scatter: { level: 3, affixName: '星簇合击' },
            },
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
                // [Ver 17.0 B1] 统一阵型：主弹 1.00 带环压顶，满继承副弹 0.90 无环侧位，半继承副弹 0.66 无环更小
                const formation = getScatterFormation(r.scatter, baseR, { angleMult: r._scatterAngleMultiplier });
                const ordered = formation.slice().sort((a, b) => a.z - b.z);
                for (const entry of ordered) {
                    const isMain = entry.role === 'main';
                    const subRecipe = isMain
                        ? r
                        : { ...r, scatter: 0, isScatterChild: true, _scatterRole: entry.role, _scatterInheritRatio: entry.dmgShare };
                    drawCompositeAmmo(ctx, subRecipe, {
                        x: W * 0.5 + entry.dx,
                        y: H * 0.5 + entry.dy,
                        radius: Math.max(8, baseR * entry.scale),
                        angle: -Math.PI / 2,
                        time,
                        animated: true,
                        showRarityRing: entry.ring === true,
                        inScatterFormation: true,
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
