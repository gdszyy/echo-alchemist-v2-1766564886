/**
 * src/render/composite_ammo_visuals.js — [Ver 15.1] 统一单引擎复合弹珠/子弹视觉渲染器
 *
 * 架构原则（彻底消除两套割裂风格，三层合一）：
 *  - 球体本体 100% 委托 `marble_craft_renderer.js` 的 `drawUnifiedOrb` 渲染：
 *      1) 5 档提亮锻造金属外环（亮银/亮蓝秘银/亮紫鎏金/耀金皇室赤金/星辉虹金，环厚 r*0.14~0.19）
 *      2) 高饱和自发光琉璃核心（单元素精美刻纹 / 多元素融合涡流扇区 + 发光脉络）
 *      3) 世界坐标系锁定左上高光与右下反光月牙
 *  - 本层在其之上统一叠加高可读性多元素外围与内核特效：
 *      伤害赤红裂纹 / 连射蔚蓝 / 穿透紫锻造矛锋 / 弹射粉金弹性环 / 散射多珠编队 /
 *      火焰双层焰尾与火星 / 冰霜六棱雪晶盾与棱镜冰锥 / 闪电锯齿电弧 / 剧毒酸液泡与浮球 /
 *      回响声波虚影与烟火 / 激光光学准星镜环 / 爆破熔岩热核与警示环 / 过载蓝紫电浆环与星芒 /
 *      疾风双螺旋风刃 / 飞剑锻造剑体与环绕子剑 / 套娃内嵌琉璃子核 / 彩虹棱镜 / 8 大超凡精炼形态 Ⅰ–Ⅲ 阶。
 */
import { CONFIG } from '../config.js';
import {
    drawUnifiedOrb,
    resolveMarbleTier,
    MARBLE_VISUAL_PALETTE,
    TRANSCENDENT_MARBLE_FORM_TYPE,
} from './marble_craft_renderer.js';
// [Ver 17.1] 五阶专精 / 浓缩转化单一事实源（命名空间导入：契约导出缺失时下面有本地兜底，绝不抛错）
import * as AttrScaling from '../combat/attribute_scaling.js';

export const COMPOSITE_COLORS = Object.freeze({
    damage: '#ef4444',      // 赤红
    damageDeep: '#7f1d1d',
    damageGlow: '#ff5252',
    multicast: '#60a5fa',   // 蔚蓝（彻底独立于闪电黄）
    pierce: '#a855f7',      // 穿甲紫
    pierceLight: '#d8b4fe',
    pierceDeep: '#581c87',
    bounce: '#f472b6',      // 弹力粉
    bounceLight: '#fbcfe8',
    bounceDeep: '#9d174d',
    lightning: '#facc15',   // 雷霆黄（全站唯一黄色专属）
    lightningDeep: '#a16207',
    lightningCore: '#fef9c3',
    pyro: '#fb923c',        // 烈焰橙
    pyroDeep: '#dc2626',
    pyroHot: '#fde047',
    pyroCore: '#fef9c3',
    cryo: '#67e8f9',        // 寒冰青
    cryoDeep: '#0284c7',
    cryoFrost: '#a5f3fc',
    cryoCore: '#ecfeff',
    venom: '#4ade80',       // 剧毒绿
    venomDeep: '#15803d',
    venomCore: '#dcfce7',
    echo: '#cbd5e1',
    scatter: '#f59e0b',     // 琥珀橙金（散射专属）
    laser: '#38bdf8',
    explosive: '#f97316',
    explosiveRing: '#fb7185',
    explosiveCore: '#fef08a',
    overcharge: '#38bdf8',
    overchargePlasma: '#60a5fa',
    overchargeCore: '#f0f9ff',
    wind: '#2dd4bf',
    windLight: '#99f6e4',
    windDeep: '#0f766e',
    flyingSword: '#bae6fd',
    flyingSwordEdge: '#f8fafc',
    flyingSwordAura: '#38bdf8',
    rainbow: '#fde68a',
    cluster: '#fbbf24',
    clusterCore: '#fef9c3',
    solar: '#fb923c',
    solarDeep: '#ea580c',
    solarCore: '#fef08a',
    permafrost: '#67e8f9',
    permafrostDeep: '#0284c7',
    permafrostCore: '#ecfeff',
    tesla: '#fde047',
    teslaArc: '#38bdf8',
    teslaCore: '#ffffff',
    plague: '#4ade80',
    plagueDeep: '#15803d',
    plagueCore: '#dcfce7',
    prism: '#f0abfc',
    refineGold: '#fbbf24',
    refineGoldBright: '#fef08a',
    ink: '#080c16',
});

function _refineRank(recipe, key) {
    const entry = recipe?._refine?.forms?.[key];
    if (!entry) return 0;
    const raw = typeof entry === 'number' ? entry : entry.rank;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(3, Math.floor(n)) : 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// [Ver 17.1] 全属性五阶专精 × 浓缩转化（1 / 10 / 20 / 35 / 50 层 + 浓缩加持）
// 所有视觉分级只从这里取数：契约模块可用时走契约，缺失时本地纯函数兜底。
// ─────────────────────────────────────────────────────────────────────────────
export const MASTERY_STOPS = Object.freeze([1, 10, 20, 35, 50]);
export const MASTERY_ROMAN = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ']);
export const CONDENSED_MULTS = Object.freeze([1, 1.3, 1.7, 2.3, 3.2]);
/** [Ver 17.2] 单属性层数硬上限与散射副弹硬上限（5 层 = 1 满副弹 → 50 层 = 10 满副弹） */
export const MAX_ATTR_LAYERS = 50;
export const MAX_SCATTER_CHILDREN = 10;
export const VFX_ATTR_KEYS = Object.freeze([
    'damage', 'pyro', 'cryo', 'lightning', 'venom', 'pierce', 'bounce', 'multicast', 'scatter',
]);

function _n(value) {
    if (typeof value === 'boolean') return 0;
    const num = Number(value);
    return Number.isFinite(num) ? num : 0;
}

/** 浓缩阶（0..4）与倍率；优先契约 getCondensedState，缺导出时读 recipe._condensed */
function getCondensedFor(recipe, attrKey) {
    if (AttrScaling && typeof AttrScaling.getCondensedState === 'function') {
        try {
            const s = AttrScaling.getCondensedState(recipe, attrKey);
            if (s && typeof s === 'object') {
                const rank = clampInt(s.rank, 0, 4);
                const mult = _n(s.mult) > 0 ? _n(s.mult) : (rank > 0 ? CONDENSED_MULTS[rank] : 1);
                return { rank, mult, totalCondensed: Math.max(0, Math.floor(_n(s.totalCondensed))) };
            }
        } catch { /* 契约模块异常时走本地兜底 */ }
    }
    const entry = recipe && typeof recipe === 'object' ? recipe._condensed?.[attrKey] : null;
    const rank = clampInt(entry?.rank, 0, 4);
    const mult = rank > 0 ? (_n(entry?.mult) > 0 ? _n(entry.mult) : CONDENSED_MULTS[rank]) : 1;
    return { rank, mult, totalCondensed: Math.max(0, Math.floor(_n(entry?.totalCondensed))) };
}

function clampInt(value, min, max) {
    const n = Math.floor(_n(value));
    return Math.max(min, Math.min(max, n));
}

/**
 * [Ver 17.2] 引擎是否已升级到 50 层上限契约。
 * 若尚未升级（仍导出旧的 100 层上限），一律用本文件内的 [1,10,20,35,50] 阀值，
 * 避免渲染层跟随旧引擎把 20/35 层误读成二阶/三阶。
 */
function _contractSupports50() {
    return !!(AttrScaling && Number(AttrScaling.MAX_BULLET_ATTR_LAYERS) === 50);
}

/** 五阶专精（0..5）：1/10/20/35/50 层门槛 + 精炼/浓缩阶加持，永不超过 5 阶 */
export function getMasteryTier(stacks, condensedRank = 0) {
    if (_contractSupports50() && typeof AttrScaling.getAttrMasteryTier === 'function') {
        try {
            const t = AttrScaling.getAttrMasteryTier(Math.min(MAX_ATTR_LAYERS, Math.max(0, _n(stacks))), condensedRank);
            if (Number.isFinite(Number(t))) return clampInt(t, 0, 5);
        } catch { /* 兜底 */ }
    }
    const n = Math.min(MAX_ATTR_LAYERS, Math.max(0, _n(stacks)));
    let raw = 0;
    for (let i = 0; i < MASTERY_STOPS.length; i++) if (n >= MASTERY_STOPS[i]) raw = i + 1;
    if (n > 0 || _n(condensedRank) > 0) raw = Math.max(1, raw + clampInt(condensedRank, 0, 4));
    return Math.max(0, Math.min(5, raw));
}

/** 单属性五阶视觉档案（tier / 强度 / 环层 / 过载 / 徽章 + 浓缩倍率） */
export function getAttrVfx(recipe, attrKey, stacks, condensedRank) {
    const cond = getCondensedFor(recipe, attrKey);
    const rank = condensedRank ?? cond.rank;
    return {
        ...AttrScaling.getAttrVfxProfile(attrKey, stacks, rank),
        condensedRank: cond.rank,
        condensedMult: cond.mult,
        totalCondensed: cond.totalCondensed,
    };
}

/**
 * 判断对象是否为「未编译的原始弹珠预览」（仅此场景才按 _marbleType 补足示意层数；
 * 凡是已编译子弹配方，严格以真实数值属性为准，绝不因残留 _marbleType 伪造穿透/元素外观！）
 */
function _isRawMarblePreview(r) {
    if (!r || typeof r !== 'object') return false;
    if (r._isMarblePreview === true) return true;
    if (!r._marbleType) return false;
    const hasCompiledNumericStats = (
        r.damage !== undefined
        || r.bounce !== undefined
        || r.pierce !== undefined
        || r.scatter !== undefined
        || r.pyro !== undefined
        || r.cryo !== undefined
        || r.lightning !== undefined
        || r.venom !== undefined
        || r.echo !== undefined
        || r.laser !== undefined
    );
    return !hasCompiledNumericStats;
}

export function extractCompositeProfile(recipe = {}) {
    const r = recipe || {};
    const rawPreview = _isRawMarblePreview(r);
    const previewType = rawPreview ? (r._marbleType || r.type || '') : '';

    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const totalDmg = Math.max(0, Number(r.damage) || 0);
    const damageBonus = Math.max(0, totalDmg - baseDmg);
    const isDamageMarble = previewType === 'damage' || r.type === 'damage';

    const damageLevel = damageBonus + (isDamageMarble && damageBonus === 0 ? 1 : 0);
    const pierce = Math.max(0, Math.floor(Number(r.pierce) || (previewType === 'pierce' ? 1 : 0)));
    const bounce = Math.max(0, Math.floor(Number(r.bounce) || (previewType === 'bounce' ? 1 : 0)));
    const lightning = Math.max(0, Math.floor(Number(r.lightning) || (previewType === 'lightning' ? 1 : 0)));
    const pyro = Math.max(0, Math.floor(Number(r.pyro) || (previewType === 'pyro' ? 1 : 0)));
    const cryo = Math.max(0, Math.floor(Number(r.cryo) || (previewType === 'cryo' ? 1 : 0)));
    const venom = Math.max(0, Math.floor(Number(r.venom) || (previewType === 'venom' ? 1 : 0)));
    // [Ver 17.1] 单层特殊属性：laser / overcharge / echo 永远只有 1 层徽记（旧存档 3–5 层也只画一层）
    const echo = Math.max(0, Math.min(1, Math.floor(Number(r.echo) || (previewType === 'echo' ? 1 : 0))));
    const scatter = Math.max(0, Math.floor(Number(r.scatter) || (previewType === 'scatter' ? 1 : 0)));
    const isLaser = !!(r.isLaser || (Number(r.laser) || 0) > 0 || previewType === 'laser');
    const explosive = Math.max(0, Math.floor(
        Number(r.explosive) || (r.explosive === true || previewType === 'explosive' || r.type === 'explosive' ? 1 : 0)
    ));
    const overcharge = Math.max(0, Math.min(1, Math.floor(
        Number(r.overcharge) || (previewType === 'overcharge' || r.type === 'overcharge' ? 1 : 0)
    )));
    const wind = Math.max(0, Math.floor(
        Number(r.wind) || (r.wind === true || previewType === 'wind' || r.type === 'wind' ? 1 : 0)
    ));
    const flyingSword = Math.max(0, Math.floor(
        Number(r.flying_sword) || ((r.type === 'flying_sword' || previewType === 'flying_sword' || r._replaceWithSonSword) ? 1 : 0)
    ));
    const rainbow = !!(r.rainbow || r._prismRefined || r.type === 'rainbow' || previewType === 'rainbow');
    const multicast = Math.max(0, Math.floor(typeof r.multicast === 'boolean' ? 0 : (Number(r.multicast) || 0)));

    // [Ver 13.1] 8 大独立超凡精炼形态（仅叠加视觉徽记与阶位光环，绝不覆写原弹主体形态与基础属性特效）
    const refinedForms = {
        wind: _refineRank(r, 'wind'),
        sword: _refineRank(r, 'sword'),
        cluster: _refineRank(r, 'cluster'),
        solar: _refineRank(r, 'solar'),
        permafrost: _refineRank(r, 'permafrost'),
        tesla: _refineRank(r, 'tesla'),
        plague: _refineRank(r, 'plague'),
        prism: _refineRank(r, 'prism'),
    };
    const refineRanks = Object.values(refinedForms);
    const maxRefineRank = Math.max(0, ...refineRanks);
    const refineCount = refineRanks.filter(v => v > 0).length;
    const refinePower = refineRanks.reduce((sum, rk) => sum + rk * 2.5, 0);

    const specialCount = (isLaser ? 1 : 0) + (explosive > 0 ? 1 : 0) + (overcharge > 0 ? 1 : 0)
        + (echo > 0 ? 1 : 0) + (wind > 0 ? 1 : 0) + (flyingSword > 0 ? 1 : 0) + (rainbow ? 1 : 0);
    const powerScore = damageLevel + multicast * 2.5 + pierce + bounce + scatter * 1.5
        + pyro + cryo + lightning + venom + specialCount * 3.5 + refinePower;

    // [Ver 17.1] 全属性五阶专精 × 浓缩转化（单层特殊属性 laser/overcharge/echo 不参与阶位累加）
    const vfxTiers = {
        damage: getAttrVfx(r, 'damage', Math.max(damageLevel, Math.max(0, Math.round(_n(r.damage))))),
        pyro: getAttrVfx(r, 'pyro', pyro),
        cryo: getAttrVfx(r, 'cryo', cryo),
        lightning: getAttrVfx(r, 'lightning', lightning),
        venom: getAttrVfx(r, 'venom', venom),
        pierce: getAttrVfx(r, 'pierce', pierce),
        bounce: getAttrVfx(r, 'bounce', bounce),
        multicast: getAttrVfx(r, 'multicast', multicast),
        scatter: getAttrVfx(r, 'scatter', scatter),
    };
    // 契约总剖面（computeAttrScalingProfile）是阶位/浓缩总和的权威；缺失时用上面逐项结果
    const scaling = (AttrScaling && typeof AttrScaling.computeAttrScalingProfile === 'function')
        ? (() => { try { return AttrScaling.computeAttrScalingProfile(r); } catch { return null; } })()
        : null;
    let masteryTier = 0;
    let condensedTotalRank = 0;
    if (scaling && typeof scaling === 'object') {
        const tiers = scaling.masteryTiers && typeof scaling.masteryTiers === 'object' ? scaling.masteryTiers : null;
        if (tiers) {
            for (const key of VFX_ATTR_KEYS) masteryTier = Math.max(masteryTier, clampInt(tiers[key], 0, 5));
        }
        condensedTotalRank = Math.max(0, Math.floor(_n(scaling.condensedTotalRank)));
    }
    if (masteryTier <= 0) {
        for (const key of VFX_ATTR_KEYS) masteryTier = Math.max(masteryTier, vfxTiers[key].tier);
    }
    if (condensedTotalRank <= 0) {
        for (const key of VFX_ATTR_KEYS) condensedTotalRank += vfxTiers[key].condensedRank;
    }

    return {
        damageLevel,
        pierce,
        bounce,
        lightning,
        pyro,
        cryo,
        venom,
        echo,
        scatter,
        isLaser,
        explosive,
        overcharge,
        wind,
        flyingSword,
        flying_sword: flyingSword,
        rainbow,
        multicast,
        refinedForms,
        maxRefineRank,
        refineCount,
        powerScore,
        vfxTiers,
        masteryTier,
        condensedTotalRank,
        scaling,
    };
}

/**
 * [Ver 17.1] 弹体尺寸剖面（契约 computeProjectileSizeProfile 的只读代理）：
 * visualRadius 上限 16px，散射缩放只由 `_scatterRole` 决定，绝不二次误缩。
 */
export function getProjectileSizeProfile(recipe = {}, opts = {}) {
    if (AttrScaling && typeof AttrScaling.computeProjectileSizeProfile === 'function') {
        try {
            const profile = AttrScaling.computeProjectileSizeProfile(recipe || {}, opts || {});
            if (profile && typeof profile === 'object') return profile;
        } catch { /* 兜底 */ }
    }
    return {
        powerWeight: 0,
        visualRadius: 5.8,
        collisionRadius: 5.8,
        masteryTier: 0,
        scatterScale: 1,
    };
}

/**
 * 构建主体路径：
 * - 'orb'   -> 圆润弹珠球体（激光、基础、纯元素、纯反弹）
 * - 'arrow' -> 沿 +X 朝向的锐利矛尖箭头（穿透）
 * - 'sword' -> 沿 +X 朝向的寒芒飞剑剑体轮廓（飞剑精炼）
 */
function traceBodyPath(ctx, r, shapeMode) {
    ctx.beginPath();
    if (shapeMode === 'sword') {
        ctx.moveTo(r * 1.42, 0);              // 剑尖
        ctx.lineTo(r * 0.56, -r * 0.34);      // 上刃锋
        ctx.lineTo(-r * 0.24, -r * 0.30);     // 上剑身
        ctx.lineTo(-r * 0.34, -r * 0.74);     // 上剑格翼
        ctx.lineTo(-r * 0.58, -r * 0.52);     // 剑格后折
        ctx.lineTo(-r * 0.52, -r * 0.18);     // 剑柄上沿
        ctx.lineTo(-r * 1.06, -r * 0.22);     // 剑首上角
        ctx.lineTo(-r * 1.18, 0);             // 剑首尖端
        ctx.lineTo(-r * 1.06, r * 0.22);      // 剑首下角
        ctx.lineTo(-r * 0.52, r * 0.18);      // 剑柄下沿
        ctx.lineTo(-r * 0.58, r * 0.52);      // 下剑格后折
        ctx.lineTo(-r * 0.34, r * 0.74);      // 下剑格翼
        ctx.lineTo(-r * 0.24, r * 0.30);      // 下剑身
        ctx.lineTo(r * 0.56, r * 0.34);       // 下刃锋
        ctx.closePath();
    } else if (shapeMode === 'arrow') {
        // 细长锐利「破甲棱晶长枪」轮廓：+1.92r 棱晶枪尖，双侧紧致破风斜翼 (-0.85r, ±0.44r)，-1.28r 燕尾
        ctx.moveTo(r * 1.92, 0);
        ctx.lineTo(r * 0.56, -r * 0.24);
        ctx.lineTo(-r * 0.16, -r * 0.30);
        ctx.lineTo(-r * 0.85, -r * 0.44);
        ctx.lineTo(-r * 0.72, -r * 0.18);
        ctx.lineTo(-r * 1.28, -r * 0.24);
        ctx.lineTo(-r * 0.96, 0);
        ctx.lineTo(-r * 1.28, r * 0.24);
        ctx.lineTo(-r * 0.72, r * 0.18);
        ctx.lineTo(-r * 0.85, r * 0.44);
        ctx.lineTo(-r * 0.16, r * 0.30);
        ctx.lineTo(r * 0.56, r * 0.24);
        ctx.closePath();
    } else {
        ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
}

/**
 * 内部冰裂折光核心（冰霜 Cryo 专属内部结晶与高光折面）
 */
function drawCryoIceCore(ctx, r, cryoLevel, shapeMode) {
    if (cryoLevel <= 0) return;
    const intensity = Math.min(1, 0.45 + cryoLevel * 0.12);
    ctx.save();
    traceBodyPath(ctx, r, shapeMode);
    ctx.clip();

    // 淡青寒晶内折光底晕
    const frostGrad = ctx.createRadialGradient(-r * 0.18, -r * 0.18, r * 0.08, 0, 0, r * 1.05);
    frostGrad.addColorStop(0, `rgba(236, 254, 255, ${(0.55 + intensity * 0.28).toFixed(2)})`);
    frostGrad.addColorStop(0.55, `rgba(103, 232, 249, ${(0.22 + intensity * 0.22).toFixed(2)})`);
    frostGrad.addColorStop(1, 'rgba(8, 145, 178, 0.18)');
    ctx.fillStyle = frostGrad;
    ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);

    // 内部锐利冰裂折光棱线（6 向微晶体裂纹）
    ctx.strokeStyle = `rgba(236, 254, 255, ${(0.58 + intensity * 0.30).toFixed(2)})`;
    ctx.lineWidth = Math.max(0.7, r * 0.085);
    ctx.lineCap = 'round';
    const rays = 6;
    for (let i = 0; i < rays; i++) {
        const a = (i * Math.PI) / 3 + 0.15;
        const len = r * (i % 2 === 0 ? 0.78 : 0.56);
        const mx = Math.cos(a + 0.14) * len * 0.52;
        const my = Math.sin(a + 0.14) * len * 0.52;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(mx, my);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();
    }
    // 晶面多边形反光片
    ctx.fillStyle = 'rgba(224, 242, 254, 0.42)';
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.52);
    ctx.lineTo(r * 0.12, -r * 0.62);
    ctx.lineTo(-r * 0.08, -r * 0.12);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
}

/**
 * 爆破（Explosive）高压熔岩裂核
 */
function drawExplosiveLavaCore(ctx, r, level, shapeMode, t) {
    if (level <= 0) return;
    const pulse = 0.78 + 0.22 * Math.sin(t * 9.5);
    ctx.save();
    traceBodyPath(ctx, r, shapeMode);
    ctx.clip();

    const magma = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 0.95);
    magma.addColorStop(0, `rgba(254, 240, 138, ${(0.88 * pulse).toFixed(2)})`);
    magma.addColorStop(0.45, `rgba(249, 115, 22, ${(0.58 * pulse).toFixed(2)})`);
    magma.addColorStop(0.85, 'rgba(185, 28, 28, 0.28)');
    magma.addColorStop(1, 'rgba(69, 10, 10, 0)');
    ctx.fillStyle = magma;
    ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);

    // 熔岩裂纹星芒
    ctx.strokeStyle = COMPOSITE_COLORS.explosiveCore;
    ctx.lineWidth = Math.max(0.85, r * 0.11);
    const veins = 5;
    for (let i = 0; i < veins; i++) {
        const a = (i * Math.PI * 2) / veins - 0.3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a + 0.22) * r * 0.42, Math.sin(a + 0.22) * r * 0.42);
        ctx.lineTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
        ctx.stroke();
    }
    ctx.restore();
}

/**
 * 内部纯红发光裂纹（伤害加强越多，裂纹分支越密集、红光越强）
 */
function drawDamageFissures(ctx, blurCap, r, level, shapeMode) {
    if (level <= 0) return;
    const strength = Math.min(1, 0.35 + level * 0.14);
    const branches = Math.min(6, 2 + Math.floor(level / 2));

    ctx.save();
    traceBodyPath(ctx, r, shapeMode);
    ctx.clip();

    // 内核红芒外溢
    const coreGlow = ctx.createRadialGradient(0, 0, 0.5, 0, 0, r * 1.05);
    coreGlow.addColorStop(0, `rgba(255, 68, 68, ${(0.52 + strength * 0.36).toFixed(2)})`);
    coreGlow.addColorStop(0.55, `rgba(239, 68, 68, ${(0.24 + strength * 0.24).toFixed(2)})`);
    coreGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = coreGlow;
    ctx.fillRect(-r * 1.5, -r * 1.5, r * 3.0, r * 3.0);

    // 锯齿状纯红能量裂纹
    ctx.strokeStyle = COMPOSITE_COLORS.damage;
    ctx.shadowColor = '#ff2a2a';
    ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.45));
    ctx.lineWidth = Math.max(1.0, Math.min(2.1, r * 0.14 + level * 0.06));
    ctx.lineCap = 'round';
    for (let i = 0; i < branches; i++) {
        const baseA = (i * Math.PI * 2) / branches + 0.38;
        const midA = baseA + (i % 2 === 0 ? 0.28 : -0.28);
        const len = r * (0.68 + Math.min(0.28, level * 0.05));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(midA) * len * 0.48, Math.sin(midA) * len * 0.48);
        ctx.lineTo(Math.cos(baseA) * len, Math.sin(baseA) * len);
        ctx.stroke();
    }
    // 裂纹高光芯
    ctx.strokeStyle = '#fecaca';
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(0.6, r * 0.06);
    for (let i = 0; i < Math.min(3, branches); i++) {
        const baseA = (i * Math.PI * 2) / branches + 0.38;
        const midA = baseA + (i % 2 === 0 ? 0.28 : -0.28);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(midA) * r * 0.42, Math.sin(midA) * r * 0.42);
        ctx.stroke();
    }
    ctx.restore();
}

/**
 * 六角雪晶星冠 + 旋转多面棱镜冰锥（冰霜 Cryo 重点精磨）
 */
function drawCryoSnowflakeAndShards(ctx, blurCap, r, cryoLevel, t) {
    // 1. 六角雪晶星冠（带分叉晶羽，缓慢自转）
    const crownSpin = t * 0.65;
    const armLen = r * (1.18 + Math.min(0.22, cryoLevel * 0.035));
    const barbPos = armLen * 0.66;
    const barbLen = Math.max(1.8, r * 0.26);

    ctx.save();
    ctx.rotate(crownSpin);
    ctx.strokeStyle = COMPOSITE_COLORS.cryoCore;
    ctx.shadowColor = COMPOSITE_COLORS.cryo;
    ctx.shadowBlur = Math.min(blurCap, Math.max(2.5, r * 0.42));
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.95, r * 0.105);

    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        // 星冠主芒（从球壳外缘向外伸展，既清晰又不糊掉内部属性）
        ctx.beginPath();
        ctx.moveTo(cosA * r * 0.58, sinA * r * 0.58);
        ctx.lineTo(cosA * armLen, sinA * armLen);
        ctx.stroke();

        // 两侧雪晶羽枝（45° 人字晶叉）
        const bx = cosA * barbPos;
        const by = sinA * barbPos;
        const aL = a - 0.62;
        const aR = a + 0.62;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(aL) * barbLen, by + Math.sin(aL) * barbLen);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(aR) * barbLen, by + Math.sin(aR) * barbLen);
        ctx.stroke();
    }

    // 中心雪晶六角微环
    ctx.strokeStyle = 'rgba(236, 254, 255, 0.85)';
    ctx.lineWidth = Math.max(0.7, r * 0.075);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * r * 0.38;
        const py = Math.sin(a) * r * 0.38;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // 2. 旋转多面棱镜冰锥（明暗双面折光）
    const shards = Math.min(6, 3 + Math.floor(cryoLevel / 2));
    const orbitR = r * 1.28;
    for (let i = 0; i < shards; i++) {
        const a = (i * Math.PI * 2) / shards - t * 1.85;
        const cx = Math.cos(a) * orbitR;
        const cy = Math.sin(a) * orbitR;
        const tipLen = Math.max(2.4, r * 0.38);
        const halfW = Math.max(1.2, r * 0.17);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a + Math.PI / 2); // 棱镜冰锥顺轨道切向排列

        // 亮晶面（左侧）
        ctx.fillStyle = COMPOSITE_COLORS.cryoCore;
        ctx.beginPath();
        ctx.moveTo(0, -tipLen);
        ctx.lineTo(-halfW, 0);
        ctx.lineTo(0, tipLen * 0.72);
        ctx.closePath();
        ctx.fill();

        // 暗冰面（右侧）
        ctx.fillStyle = COMPOSITE_COLORS.cryo;
        ctx.beginPath();
        ctx.moveTo(0, -tipLen);
        ctx.lineTo(halfW, 0);
        ctx.lineTo(0, tipLen * 0.72);
        ctx.closePath();
        ctx.fill();

        // 锐利棱边
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = Math.max(0.55, r * 0.05);
        ctx.beginPath();
        ctx.moveTo(0, -tipLen);
        ctx.lineTo(halfW, 0);
        ctx.lineTo(0, tipLen * 0.72);
        ctx.lineTo(-halfW, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
    }
}

/**
 * 疾风精炼（Wind）— 青翠双螺旋涡流 + 切风弧刃（随精炼阶位 1/2/3 增强涡流强度）
 */
function drawWindVortex(ctx, blurCap, r, windLevel, t, refineRank = 0) {
    const rank = Math.max(0, Math.min(3, Math.floor(Number(refineRank) || 0)));
    const power = Math.max(1, windLevel, rank);
    ctx.save();
    // Ⅱ/Ⅲ 阶超凡风眼内环
    if (rank >= 2) {
        ctx.strokeStyle = rank >= 3 ? 'rgba(254, 240, 138, 0.72)' : 'rgba(94, 234, 212, 0.58)';
        ctx.lineWidth = Math.max(0.95, r * (0.09 + rank * 0.025));
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.28 + rank * 0.05), 0, Math.PI * 2);
        ctx.stroke();
    }
    // 双螺旋青翠风环
    const arms = rank >= 3 ? 3 : 2;
    for (let h = 0; h < arms; h++) {
        const baseRot = t * (4.0 + rank * 0.6) + (h * Math.PI * 2) / arms;
        ctx.strokeStyle = h === 0 ? COMPOSITE_COLORS.wind : (h === 1 ? COMPOSITE_COLORS.windLight : COMPOSITE_COLORS.refineGoldBright);
        ctx.shadowColor = COMPOSITE_COLORS.wind;
        ctx.shadowBlur = Math.min(blurCap, Math.min(6, Math.max(2.5, r * (0.36 + rank * 0.08))));
        ctx.lineWidth = Math.max(1.1, r * (0.13 + rank * 0.02));
        ctx.lineCap = 'round';
        ctx.beginPath();
        const steps = 12;
        for (let s = 0; s <= steps; s++) {
            const frac = s / steps;
            const ang = baseRot + frac * Math.PI * (1.12 + rank * 0.10);
            const rad = r * (0.98 + frac * (0.38 + rank * 0.07));
            const px = Math.cos(ang) * rad;
            const py = Math.sin(ang) * rad;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.stroke();
    }

    // 切风月牙弧刃
    const blades = Math.min(5, 2 + power);
    const bladeR = r * (1.24 + rank * 0.06);
    for (let i = 0; i < blades; i++) {
        const a = (i * Math.PI * 2) / blades - t * 3.4;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = rank >= 3 && i % 2 === 0 ? '#fef08a' : '#ccfbf1';
        ctx.beginPath();
        ctx.arc(bladeR, 0, Math.max(2.0, r * (0.23 + rank * 0.03)), -0.85, 0.85);
        ctx.quadraticCurveTo(bladeR - r * 0.14, 0, bladeR + Math.cos(-0.85) * Math.max(2.0, r * (0.23 + rank * 0.03)), Math.sin(-0.85) * Math.max(2.0, r * (0.23 + rank * 0.03)));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
    ctx.restore();
}

/**
 * 飞剑精炼（Flying Sword / _refine.forms.sword）— 青白游离小剑影绕核 + 阶位剑阵环
 */
function drawFlyingSwordPhantoms(ctx, blurCap, r, swordLevel, t, refineRank = 0) {
    const rank = Math.max(0, Math.min(3, Math.floor(Number(refineRank) || 0)));
    const count = Math.min(5, Math.max(2, 1 + Math.max(swordLevel, rank)));
    const orbitR = r * (1.30 + rank * 0.06);
    ctx.save();
    // Ⅱ/Ⅲ 阶剑阵外环（保留原弹主体形态不降级）
    if (rank >= 2) {
        ctx.strokeStyle = rank >= 3 ? 'rgba(254, 240, 138, 0.78)' : 'rgba(186, 230, 253, 0.62)';
        ctx.lineWidth = Math.max(0.9, r * (0.08 + rank * 0.02));
        ctx.setLineDash(rank >= 3 ? [] : [Math.max(3, r * 0.42), Math.max(2, r * 0.24)]);
        ctx.beginPath();
        ctx.arc(0, 0, orbitR * 0.94, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    for (let i = 0; i < count; i++) {
        const a = (i * Math.PI * 2) / count + t * (2.6 + rank * 0.45);
        const sx = Math.cos(a) * orbitR;
        const sy = Math.sin(a) * orbitR;
        const len = Math.max(3.2, r * (0.44 + rank * 0.05));
        const w = Math.max(1.0, r * (0.12 + rank * 0.015));

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a + Math.PI / 2);

        // 游离剑气尾迹
        ctx.strokeStyle = rank >= 3 ? 'rgba(254, 240, 138, 0.68)' : 'rgba(56, 189, 248, 0.58)';
        ctx.lineWidth = Math.max(0.8, r * 0.085);
        ctx.beginPath();
        ctx.moveTo(-len * 0.9, 0);
        ctx.lineTo(-len * (1.45 + rank * 0.18), 0);
        ctx.stroke();

        // 小剑影实体
        ctx.fillStyle = COMPOSITE_COLORS.flyingSwordEdge;
        ctx.shadowColor = rank >= 3 ? COMPOSITE_COLORS.refineGold : COMPOSITE_COLORS.flyingSwordAura;
        ctx.shadowBlur = Math.min(blurCap, Math.min(6, Math.max(2.5, r * (0.34 + rank * 0.08))));
        ctx.beginPath();
        ctx.moveTo(len, 0);
        ctx.lineTo(0, -w);
        ctx.lineTo(-len * 0.35, -w * 1.9);
        ctx.lineTo(-len * 0.52, -w * 0.6);
        ctx.lineTo(-len * 0.9, 0);
        ctx.lineTo(-len * 0.52, w * 0.6);
        ctx.lineTo(-len * 0.35, w * 1.9);
        ctx.lineTo(0, w);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 超凡尊金基底徽环（1/2/3 阶递升，一眼区分精炼超凡弹与普通弹）
 */
function drawRefinedGoldCrest(ctx, r, maxRank, t) {
    if (maxRank <= 0) return;
    ctx.save();
    const ringR = r * (1.36 + maxRank * 0.06);
    if (maxRank >= 3) {
        const glow = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, ringR * 1.24);
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.28)');
        glow.addColorStop(0.65, 'rgba(251, 191, 36, 0.16)');
        glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, ringR * 1.24, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.rotate(t * (0.55 + maxRank * 0.25));
    ctx.strokeStyle = maxRank >= 3 ? COMPOSITE_COLORS.refineGoldBright : COMPOSITE_COLORS.refineGold;
    ctx.lineWidth = Math.max(0.85, r * (0.075 + maxRank * 0.02));
    if (maxRank === 1) {
        ctx.setLineDash([Math.max(2.5, r * 0.32), Math.max(2.2, r * 0.26)]);
    }
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (maxRank >= 2) {
        const pips = maxRank >= 3 ? 6 : 4;
        const pipSize = Math.max(1.3, r * (0.11 + maxRank * 0.02));
        ctx.fillStyle = COMPOSITE_COLORS.refineGoldBright;
        for (let i = 0; i < pips; i++) {
            const a = (i * Math.PI * 2) / pips;
            const px = Math.cos(a) * ringR;
            const py = Math.sin(a) * ringR;
            ctx.beginPath();
            ctx.moveTo(px, py - pipSize);
            ctx.lineTo(px + pipSize * 0.72, py);
            ctx.lineTo(px, py + pipSize);
            ctx.lineTo(px - pipSize * 0.72, py);
            ctx.closePath();
            ctx.fill();
        }
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 集束星雨（cluster）— 外绕金色流星微粒与彗尾轨道（随 rank 1/2/3 递升）
 */
function drawRefinedClusterMeteors(ctx, blurCap, r, rank, t) {
    if (rank <= 0) return;
    ctx.save();
    const orbitR = r * (1.28 + rank * 0.07);
    if (rank >= 2) {
        ctx.strokeStyle = rank >= 3 ? 'rgba(254, 240, 138, 0.56)' : 'rgba(251, 191, 36, 0.42)';
        ctx.lineWidth = Math.max(0.75, r * 0.07);
        ctx.setLineDash([Math.max(2, r * 0.22), Math.max(2, r * 0.22)]);
        ctx.beginPath();
        ctx.arc(0, 0, orbitR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    const meteors = rank === 1 ? 3 : (rank === 2 ? 5 : 6);
    for (let i = 0; i < meteors; i++) {
        const a = (i * Math.PI * 2) / meteors + t * (2.9 + rank * 0.55);
        const mx = Math.cos(a) * orbitR;
        const my = Math.sin(a) * orbitR;
        const tailA = a - (0.36 + rank * 0.09);
        const tx = Math.cos(tailA) * orbitR;
        const ty = Math.sin(tailA) * orbitR;

        ctx.strokeStyle = COMPOSITE_COLORS.cluster;
        ctx.lineWidth = Math.max(1.0, r * (0.10 + rank * 0.025));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(mx, my);
        ctx.stroke();

        ctx.fillStyle = COMPOSITE_COLORS.clusterCore;
        ctx.shadowColor = COMPOSITE_COLORS.cluster;
        ctx.shadowBlur = Math.min(blurCap, Math.min(5, Math.max(2, r * 0.3)));
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(1.3, r * (0.12 + rank * 0.025)), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 熔核（solar）— 熔岩热晕 + 日珥跃动火环（随 rank 1/2/3 递升）
 */
function drawRefinedSolarCorona(ctx, blurCap, r, rank, t) {
    if (rank <= 0) return;
    ctx.save();
    const pulse = 1 + (0.05 + rank * 0.02) * Math.sin(t * (7 + rank * 2));
    const outerR = r * (1.46 + rank * 0.14) * pulse;
    const corona = ctx.createRadialGradient(0, 0, r * 0.65, 0, 0, outerR);
    corona.addColorStop(0, `rgba(254, 240, 138, ${(0.28 + rank * 0.10).toFixed(2)})`);
    corona.addColorStop(0.55, `rgba(251, 146, 60, ${(0.26 + rank * 0.08).toFixed(2)})`);
    corona.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fill();

    // 日珥熔岩弧
    const ringR = r * (1.24 + rank * 0.06);
    const flares = rank === 1 ? 3 : (rank === 2 ? 4 : 6);
    ctx.strokeStyle = rank >= 3 ? COMPOSITE_COLORS.solarCore : COMPOSITE_COLORS.solar;
    ctx.shadowColor = COMPOSITE_COLORS.solarDeep;
    ctx.shadowBlur = Math.min(blurCap, Math.min(5, Math.max(2, r * 0.35)));
    ctx.lineWidth = Math.max(1.1, r * (0.10 + rank * 0.025));
    ctx.lineCap = 'round';
    for (let i = 0; i < flares; i++) {
        const baseA = (i * Math.PI * 2) / flares + t * 1.9;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, baseA, baseA + 0.55 + rank * 0.10);
        ctx.stroke();
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 冰棺（permafrost）— 极寒六棱冰冠强化 + 冰棱壁垒环（随 rank 1/2/3 递升）
 */
function drawRefinedPermafrostCrown(ctx, blurCap, r, rank, t) {
    if (rank <= 0) return;
    ctx.save();
    ctx.rotate(-t * (0.7 + rank * 0.2));
    const hexR = r * (1.28 + rank * 0.07);
    ctx.strokeStyle = rank >= 3 ? COMPOSITE_COLORS.permafrostCore : COMPOSITE_COLORS.permafrost;
    ctx.shadowColor = COMPOSITE_COLORS.permafrostDeep;
    ctx.shadowBlur = Math.min(blurCap, Math.min(5, Math.max(2, r * 0.32)));
    ctx.lineWidth = Math.max(1.0, r * (0.095 + rank * 0.02));
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * hexR;
        const py = Math.sin(a) * hexR;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // 极寒冰尖簇（随阶数伸长与增亮）
    const spikeLen = r * (0.20 + rank * 0.09);
    const spikeW = Math.max(1.1, r * (0.09 + rank * 0.02));
    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = i % 2 === 0 ? COMPOSITE_COLORS.permafrostCore : COMPOSITE_COLORS.permafrost;
        ctx.beginPath();
        ctx.moveTo(hexR + spikeLen, 0);
        ctx.lineTo(hexR - r * 0.05, -spikeW);
        ctx.lineTo(hexR - r * 0.05, spikeW);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 磁暴（tesla）— 高压磁暴电环 + 导弧节点（随 rank 1/2/3 递升）
 */
function drawRefinedTeslaCoilRing(ctx, blurCap, r, rank, t) {
    if (rank <= 0) return;
    ctx.save();
    const ringR = r * (1.28 + rank * 0.06);
    ctx.strokeStyle = COMPOSITE_COLORS.tesla;
    ctx.shadowColor = COMPOSITE_COLORS.teslaArc;
    ctx.shadowBlur = Math.min(blurCap, Math.min(5, Math.max(2, r * 0.36)));
    ctx.lineWidth = Math.max(1.0, r * (0.09 + rank * 0.025));

    // 高压锯齿磁暴圈
    const segs = 12 + rank * 4;
    ctx.beginPath();
    for (let s = 0; s <= segs; s++) {
        const a = (s * Math.PI * 2) / segs + t * 2.4;
        const jitter = (s % 2 === 0 ? 1 : -1) * r * (0.06 + rank * 0.025) * Math.sin(t * 18 + s * 1.7);
        const rad = ringR + jitter;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // 引雷针高能电极点
    const poles = rank + 1;
    for (let i = 0; i < poles; i++) {
        const a = (i * Math.PI * 2) / poles - t * 2.2;
        const px = Math.cos(a) * ringR;
        const py = Math.sin(a) * ringR;
        ctx.fillStyle = COMPOSITE_COLORS.teslaCore;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.4, r * (0.12 + rank * 0.025)), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 瘟疫（plague）— 毒囊孢环 + 荧光毒孢囊（随 rank 1/2/3 递升）
 */
function drawRefinedPlagueSporeRing(ctx, blurCap, r, rank, t) {
    if (rank <= 0) return;
    ctx.save();
    const orbitR = r * (1.28 + rank * 0.06);
    if (rank >= 2) {
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.58)';
        ctx.lineWidth = Math.max(0.85, r * 0.08);
        ctx.setLineDash([Math.max(2, r * 0.26), Math.max(2, r * 0.22)]);
        ctx.beginPath();
        ctx.arc(0, 0, orbitR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    const spores = rank === 1 ? 3 : (rank === 2 ? 5 : 6);
    for (let i = 0; i < spores; i++) {
        const a = (i * Math.PI * 2) / spores + t * (1.7 + rank * 0.35);
        const pulse = 1 + 0.14 * Math.sin(t * 7.5 + i * 1.4);
        const sx = Math.cos(a) * orbitR;
        const sy = Math.sin(a) * orbitR;
        const sr = Math.max(1.5, r * (0.14 + rank * 0.03)) * pulse;

        ctx.fillStyle = COMPOSITE_COLORS.plague;
        ctx.shadowColor = COMPOSITE_COLORS.plagueDeep;
        ctx.shadowBlur = Math.min(blurCap, Math.min(5, Math.max(2, r * 0.32)));
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = COMPOSITE_COLORS.plagueCore;
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(sx - sr * 0.28, sy - sr * 0.28, sr * 0.38, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 多元素棱镜反应核（prism）— 虹光棱环 + 折光晶面（随 rank 1/2/3 递升）
 */
function drawRefinedPrismRing(ctx, blurCap, r, rank, t) {
    if (rank <= 0) return;
    const hues = ['#f472b6', '#fb923c', '#fde047', '#4ade80', '#38bdf8', '#c084fc'];
    ctx.save();
    ctx.rotate(t * (1.4 + rank * 0.45));
    const prismR = r * (1.36 + rank * 0.06);
    ctx.lineWidth = Math.max(1.3, r * (0.13 + rank * 0.03));
    for (let i = 0; i < hues.length; i++) {
        const a0 = (i * Math.PI * 2) / hues.length;
        const a1 = a0 + (Math.PI * 2) / hues.length + 0.08;
        ctx.strokeStyle = hues[i];
        ctx.shadowColor = hues[i];
        ctx.shadowBlur = Math.min(blurCap, Math.min(5, Math.max(2, r * 0.32)));
        ctx.beginPath();
        ctx.arc(0, 0, prismR, a0, a1);
        ctx.stroke();
    }
    if (rank >= 2) {
        const facets = rank >= 3 ? 6 : 4;
        const fSz = Math.max(1.5, r * (0.13 + rank * 0.03));
        for (let i = 0; i < facets; i++) {
            const a = (i * Math.PI * 2) / facets - t * 2.1;
            const fx = Math.cos(a) * prismR;
            const fy = Math.sin(a) * prismR;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(fx, fy - fSz);
            ctx.lineTo(fx + fSz * 0.72, fy);
            ctx.lineTo(fx, fy + fSz);
            ctx.lineTo(fx - fSz * 0.72, fy);
            ctx.closePath();
            ctx.fill();
        }
    }
    ctx.restore();
}

/**
 * [Ver 15.1] 从已校验保真的复合属性摘要构建统一核心渲染用的带权多元素列表（最多 3 种主导元素）
 */
function _buildCompositeElements(p, recipe) {
    const list = [];
    const push = (key, weight) => {
        if (weight > 0 && MARBLE_VISUAL_PALETTE[key]) list.push({ key, weight });
    };
    if (p.pyro > 0) push('pyro', p.pyro * 1.35);
    if (p.cryo > 0) push('cryo', p.cryo * 1.35);
    if (p.lightning > 0) push('lightning', p.lightning * 1.35);
    if (p.venom > 0) push('venom', p.venom * 1.35);
    if (p.isLaser) push('laser', Math.max(1.8, Number(recipe?.laser) || 1.8) * 1.3);
    if (p.wind > 0) push('wind', p.wind * 1.3);
    if (p.flyingSword > 0) push('flying_sword', p.flyingSword * 1.3);
    if (p.explosive > 0) push('explosive', p.explosive * 1.25);
    if (p.overcharge > 0) push('overcharge', p.overcharge * 1.2);
    if (p.pierce > 0) push('pierce', p.pierce * 1.05);
    if (p.bounce > 0) push('bounce', p.bounce * 1.0);
    if (p.scatter > 0) push('scatter', p.scatter * 0.9);
    if (p.echo > 0) push('echo', p.echo * 0.88);
    if (recipe?.isMatryoshka) push('matryoshka', 2.1);
    if (p.rainbow) push('rainbow', 2.1);
    if (p.damageLevel > 0) push('damage', p.damageLevel * 0.75);
    list.sort((a, b) => b.weight - a.weight);
    return list.slice(0, 3);
}

// ─────────────────────────────────────────────────────────────────────────────
// [Ver 17.1] 全属性五阶特效（1 / 10 / 20 / 35 / 50 层 + 浓缩加持）
// 每支只画自己阶位该有的东西：低阶克制、高阶叠加，永不把 50 层画成一团糊。
// ─────────────────────────────────────────────────────────────────────────────
function _vfxRing(ctx, blurCap, radius, color, width, blur) {
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.min(blurCap, blur);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
}

/** 伤害：细红纹 → 炽亮熔脉 → 双层锯齿裂甲 → 灼金震波环 → 满阶红金临界核 */
function drawDamageMastery(ctx, blurCap, r, vfx, t) {
    const tier = vfx.tier;
    if (tier < 2) return;
    ctx.save();
    if (tier >= 2) {
        // Ⅱ 阶：炽亮熔脉（三条呼吸红脉穿过球壳）
        ctx.strokeStyle = 'rgba(255, 120, 90, 0.85)';
        ctx.shadowColor = '#ff3b30';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.5));
        ctx.lineWidth = Math.max(1.0, r * 0.11);
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
            const a = i * 2.09 + Math.sin(t * 2.2 + i) * 0.12;
            ctx.beginPath();
            ctx.arc(0, 0, r * (1.02 + 0.04 * Math.sin(t * 5 + i)), a, a + 1.15);
            ctx.stroke();
        }
    }
    if (tier >= 3) {
        // Ⅲ 阶：双层锯齿裂甲（内外两圈错位锯齿，像炸开的甲壳）
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.42));
        for (let layer = 0; layer < 2; layer++) {
            ctx.strokeStyle = layer === 0 ? COMPOSITE_COLORS.damage : '#fca5a5';
            ctx.lineWidth = Math.max(0.9, r * (0.10 - layer * 0.03));
            ctx.beginPath();
            const segs = 10;
            for (let i = 0; i <= segs; i++) {
                const a = (i / segs) * Math.PI * 2 + layer * 0.3 + t * 0.25;
                const rad = r * (1.18 + layer * 0.12) + (i % 2 === 0 ? r * 0.10 : -r * 0.04);
                const px = Math.cos(a) * rad;
                const py = Math.sin(a) * rad;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
        }
    }
    if (tier >= 4) {
        // Ⅳ 阶：灼金震波环（向外一浪一浪的冲击环）
        const wave = (t * 0.55) % 1;
        ctx.strokeStyle = `rgba(251, 191, 36, ${(0.75 * (1 - wave)).toFixed(2)})`;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.35));
        ctx.lineWidth = Math.max(1.0, r * 0.12 * (1 - wave * 0.5));
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.24 + wave * 0.62), 0, Math.PI * 2);
        ctx.stroke();
        _vfxRing(ctx, blurCap, r * 1.30, 'rgba(254, 240, 138, 0.55)', Math.max(0.8, r * 0.07), Math.max(1.5, r * 0.22));
    }
    if (tier >= 5) {
        // Ⅴ 阶：满阶红金临界核（红金双环 + 六向临界尖刺 + 心跳核）
        _vfxRing(ctx, blurCap, r * 1.44, 'rgba(239, 68, 68, 0.9)', Math.max(1.4, r * 0.15), Math.max(3, r * 0.55));
        _vfxRing(ctx, blurCap, r * 1.56, 'rgba(251, 191, 36, 0.8)', Math.max(1.0, r * 0.09), Math.max(2, r * 0.35));
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = Math.min(blurCap, Math.max(3, r * 0.5));
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        const beat = 1 + 0.08 * Math.sin(t * 9);
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3 + t * 0.35;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 1.30, Math.sin(a) * r * 1.30);
            ctx.lineTo(Math.cos(a) * r * 1.30 * beat + Math.cos(a) * r * 0.34,
                Math.sin(a) * r * 1.30 * beat + Math.sin(a) * r * 0.34);
            ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255, 245, 220, 0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.6, r * (0.30 + 0.04 * Math.sin(t * 9))), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/** 火焰：单瓣火苗 → 双层内外焰 → 螺旋熔尾 → 火星风暴环 → 满阶白金炽核 */
function drawPyroMastery(ctx, blurCap, r, vfx, t, angle) {
    const tier = vfx.tier;
    if (tier < 2) return;
    ctx.save();
    const back = angle + Math.PI;
    if (tier >= 2) {
        // Ⅱ 阶：双层内外焰（外焰橙 / 内焰白金，比基础单瓣更厚）
        for (let i = 0; i < 4; i++) {
            const a = back + (i - 1.5) * 0.34 + Math.sin(t * 11 + i) * 0.12;
            const len = r * (1.18 + 0.16 * Math.sin(t * 15 + i));
            ctx.fillStyle = i % 2 === 0 ? COMPOSITE_COLORS.pyro : COMPOSITE_COLORS.pyroDeep;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
            ctx.quadraticCurveTo(
                Math.cos(a) * len * 0.86 - Math.sin(a) * r * 0.26,
                Math.sin(a) * len * 0.86 + Math.cos(a) * r * 0.26,
                Math.cos(a) * len, Math.sin(a) * len
            );
            ctx.quadraticCurveTo(
                Math.cos(a) * len * 0.86 + Math.sin(a) * r * 0.26,
                Math.sin(a) * len * 0.86 - Math.cos(a) * r * 0.26,
                Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72
            );
            ctx.closePath();
            ctx.fill();
        }
    }
    if (tier >= 3) {
        // Ⅲ 阶：螺旋熔尾（两股互绕的余烬带）
        ctx.strokeStyle = 'rgba(253, 186, 116, 0.85)';
        ctx.shadowColor = '#fb923c';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.4));
        ctx.lineWidth = Math.max(0.9, r * 0.09);
        for (let band = 0; band < 2; band++) {
            ctx.beginPath();
            for (let s = 0; s <= 10; s++) {
                const k = s / 10;
                const dist = r * (0.9 + k * 1.5);
                const sway = Math.sin(k * 7 + t * 6 + band * Math.PI) * r * 0.3;
                const px = Math.cos(back) * dist - Math.sin(back) * sway;
                const py = Math.sin(back) * dist + Math.cos(back) * sway;
                if (s === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.stroke();
        }
    }
    if (tier >= 4) {
        // Ⅳ 阶：火星风暴环（环球体逆风翻滚的余烬）
        const sparks = 10;
        for (let i = 0; i < sparks; i++) {
            const a = (i / sparks) * Math.PI * 2 + t * 2.4;
            const dist = r * (1.32 + 0.12 * Math.sin(t * 5 + i));
            ctx.fillStyle = i % 3 === 0 ? '#fef9c3' : (i % 3 === 1 ? '#fb923c' : '#ef4444');
            ctx.beginPath();
            ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, Math.max(0.9, r * 0.10), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (tier >= 5) {
        // Ⅴ 阶：满阶白金炽核（白焰冠 + 橙金外浪）
        const crown = (t * 0.9) % 1;
        _vfxRing(ctx, blurCap, r * (1.22 + crown * 0.5), `rgba(255, 237, 213, ${(0.6 * (1 - crown)).toFixed(2)})`, Math.max(1.0, r * 0.11), Math.max(2, r * 0.5));
        _vfxRing(ctx, blurCap, r * 1.30, 'rgba(254, 249, 195, 0.92)', Math.max(1.3, r * 0.13), Math.max(3, r * 0.6));
        ctx.fillStyle = 'rgba(255, 252, 235, 0.9)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.8, r * (0.36 + 0.05 * Math.sin(t * 12))), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/** 冰霜：寒晶折光 → 六棱冰盾 → 双层旋转冰棱阵 → 寒雾霜环 → 满阶绝对零度星芒晶冠 */
function drawCryoMastery(ctx, blurCap, r, vfx, t) {
    const tier = vfx.tier;
    if (tier < 2) return;
    ctx.save();
    if (tier >= 2) {
        // Ⅱ 阶：六棱冰盾（六段薄壳冰甲，随球体一起转）
        ctx.strokeStyle = 'rgba(165, 243, 252, 0.72)';
        ctx.shadowColor = COMPOSITE_COLORS.cryo;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.38));
        ctx.lineWidth = Math.max(1.0, r * 0.11);
        const spin = t * 0.7;
        for (let i = 0; i < 6; i++) {
            const a0 = spin + (i * Math.PI) / 3 + 0.09;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.14, a0, a0 + Math.PI / 3 - 0.18);
            ctx.stroke();
        }
    }
    if (tier >= 3) {
        // Ⅲ 阶：双层旋转冰棱阵（内外反向旋转的棱片）
        for (let layer = 0; layer < 2; layer++) {
            const shards = 4 + layer * 3;
            const orbit = r * (1.38 + layer * 0.20);
            const dir = layer === 0 ? 1 : -1;
            ctx.fillStyle = layer === 0 ? 'rgba(236, 254, 255, 0.92)' : 'rgba(103, 232, 249, 0.85)';
            for (let i = 0; i < shards; i++) {
                const a = (i / shards) * Math.PI * 2 + t * 1.9 * dir;
                ctx.save();
                ctx.translate(Math.cos(a) * orbit, Math.sin(a) * orbit);
                ctx.rotate(a + Math.PI / 2);
                const len = Math.max(2, r * (0.30 - layer * 0.05));
                ctx.beginPath();
                ctx.moveTo(0, -len);
                ctx.lineTo(len * 0.42, 0);
                ctx.lineTo(0, len);
                ctx.lineTo(-len * 0.42, 0);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        }
    }
    if (tier >= 4) {
        // Ⅳ 阶：寒雾霜环（缓慢外扩的霜雾环）
        const haze = (t * 0.35) % 1;
        _vfxRing(ctx, blurCap, r * (1.5 + haze * 0.7), `rgba(165, 243, 252, ${(0.4 * (1 - haze)).toFixed(2)})`, Math.max(1.4, r * 0.16), Math.max(2, r * 0.4));
    }
    if (tier >= 5) {
        // Ⅴ 阶：满阶绝对零度星芒晶冠（八向长星芒 + 冰白双环）
        ctx.shadowColor = '#ecfeff';
        ctx.shadowBlur = Math.min(blurCap, Math.max(3, r * 0.55));
        ctx.strokeStyle = '#ecfeff';
        ctx.lineWidth = Math.max(1.1, r * 0.11);
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4 + t * 0.5;
            const len = r * (i % 2 === 0 ? 1.78 : 1.46);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 1.14, Math.sin(a) * r * 1.14);
            ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
            ctx.stroke();
        }
        _vfxRing(ctx, blurCap, r * 1.40, 'rgba(224, 255, 255, 0.85)', Math.max(1.0, r * 0.09), Math.max(2, r * 0.4));
    }
    ctx.restore();
}

/** 闪电：单道细弧 → 双叉电弧 → 高压环形电晕 → 球形磁暴跳弧 → 满阶白金高压雷网 */
function drawLightningMastery(ctx, blurCap, r, vfx, t) {
    const tier = vfx.tier;
    if (tier < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const arcAt = (a0, span, rad, jag, color, width) => {
        ctx.strokeStyle = color;
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.45));
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let s = 0; s <= 5; s++) {
            const a = a0 + (span * s) / 5;
            const wob = s === 0 || s === 5 ? 0 : (s % 2 === 0 ? jag : -jag);
            const px = Math.cos(a) * (rad + wob);
            const py = Math.sin(a) * (rad + wob);
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.stroke();
    };
    if (tier >= 2) {
        // Ⅱ 阶：双叉电弧（对向两道分叉跳弧）
        const base = t * 7.3;
        arcAt(base, 1.05, r * 1.24, r * 0.24, COMPOSITE_COLORS.lightning, Math.max(1.0, r * 0.11));
        arcAt(base + Math.PI, 1.05, r * 1.24, r * 0.24, COMPOSITE_COLORS.lightning, Math.max(1.0, r * 0.11));
    }
    if (tier >= 3) {
        // Ⅲ 阶：高压环形电晕（断续电弧绕成环）
        const dashes = 9;
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.5));
        ctx.lineWidth = Math.max(0.9, r * 0.09);
        for (let i = 0; i < dashes; i++) {
            const a0 = (i / dashes) * Math.PI * 2 + t * 1.1;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.40, a0, a0 + 0.32);
            ctx.stroke();
        }
    }
    if (tier >= 4) {
        // Ⅳ 阶：球形磁暴跳弧（从球面随机点起跳的短弧）
        const jumps = 8;
        for (let i = 0; i < jumps; i++) {
            const seed = i * 2.399 + Math.floor(t * 6) * 0.7;
            const a0 = seed % (Math.PI * 2);
            const a1 = a0 + 0.5 + ((seed * 0.37) % 0.5);
            ctx.strokeStyle = i % 2 === 0 ? '#fef9c3' : '#fde047';
            ctx.shadowColor = '#fef08a';
            ctx.shadowBlur = Math.min(blurCap, Math.max(1.5, r * 0.3));
            ctx.lineWidth = Math.max(0.7, r * 0.07);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a0) * r * 1.02, Math.sin(a0) * r * 1.02);
            ctx.lineTo(Math.cos((a0 + a1) / 2) * r * 1.36, Math.sin((a0 + a1) / 2) * r * 1.36);
            ctx.lineTo(Math.cos(a1) * r * 1.06, Math.sin(a1) * r * 1.06);
            ctx.stroke();
        }
    }
    if (tier >= 5) {
        // Ⅴ 阶：满阶白金高压雷网（六边形雷网 + 白金高压双环）
        _vfxRing(ctx, blurCap, r * 1.50, 'rgba(255, 255, 255, 0.9)', Math.max(1.2, r * 0.12), Math.max(3, r * 0.6));
        _vfxRing(ctx, blurCap, r * 1.62, 'rgba(253, 224, 71, 0.78)', Math.max(1.0, r * 0.09), Math.max(2, r * 0.4));
        const nodes = 6;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.shadowColor = '#fef9c3';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.35));
        ctx.lineWidth = Math.max(0.75, r * 0.07);
        for (let i = 0; i < nodes; i++) {
            const a0 = (i / nodes) * Math.PI * 2 + t * 0.8;
            const a1 = ((i + 2) / nodes) * Math.PI * 2 + t * 0.8;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a0) * r * 1.50, Math.sin(a0) * r * 1.50);
            ctx.lineTo(Math.cos(a1) * r * 1.50, Math.sin(a1) * r * 1.50);
            ctx.stroke();
        }
    }
    ctx.restore();
}

/** 剧毒：毒液边线 → 冒泡酸滴 → 环绕腐蚀孢子 → 毒雾拖尾 → 满阶荧光剧毒核 */
function drawVenomMastery(ctx, blurCap, r, vfx, t, angle) {
    const tier = vfx.tier;
    if (tier < 2) return;
    ctx.save();
    if (tier >= 2) {
        // Ⅱ 阶：冒泡酸滴（球壳外挂三颗鼓泡酸滴）
        const bubbles = 5;
        for (let i = 0; i < bubbles; i++) {
            const a = (i / bubbles) * Math.PI * 2 + Math.sin(t * 2 + i) * 0.2;
            const dist = r * (1.20 + 0.06 * Math.sin(t * 3.4 + i));
            const br = Math.max(1.0, r * (0.13 + 0.03 * (i % 2)));
            ctx.fillStyle = 'rgba(74, 222, 128, 0.9)';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, br, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(235, 255, 241, 0.9)';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * dist - br * 0.3, Math.sin(a) * dist - br * 0.3, br * 0.4, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (tier >= 3) {
        // Ⅲ 阶：环绕腐蚀孢子（一圈带光晕的孢子云）
        const spores = 7;
        ctx.shadowColor = '#4ade80';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.4));
        for (let i = 0; i < spores; i++) {
            const a = (i / spores) * Math.PI * 2 - t * 1.4;
            const dist = r * (1.40 + 0.10 * Math.sin(t * 2.8 + i * 1.7));
            ctx.fillStyle = i % 2 === 0 ? COMPOSITE_COLORS.venom : COMPOSITE_COLORS.venomDeep;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, Math.max(0.9, r * 0.10), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (tier >= 4) {
        // Ⅳ 阶：毒雾拖尾（沿运动反方向的绿雾带）
        for (let k = 0; k < 4; k++) {
            const dist = r * (1.0 + k * 0.42);
            const sway = Math.sin(t * 5 + k * 1.4) * r * 0.22;
            const px = Math.cos(angle + Math.PI) * dist - Math.sin(angle + Math.PI) * sway;
            const py = Math.sin(angle + Math.PI) * dist + Math.cos(angle + Math.PI) * sway;
            ctx.fillStyle = `rgba(74, 222, 128, ${(0.24 - k * 0.045).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px, py, Math.max(1.4, r * (0.36 - k * 0.06)), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (tier >= 5) {
        // Ⅴ 阶：满阶荧光剧毒核（荧光双环 + 高亮毒核）
        _vfxRing(ctx, blurCap, r * 1.28, 'rgba(134, 239, 172, 0.9)', Math.max(1.3, r * 0.13), Math.max(3, r * 0.6));
        _vfxRing(ctx, blurCap, r * 1.42, 'rgba(220, 252, 231, 0.75)', Math.max(0.9, r * 0.08), Math.max(2, r * 0.35));
        ctx.fillStyle = 'rgba(235, 255, 241, 0.92)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.7, r * (0.30 + 0.05 * Math.sin(t * 7))), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/** 穿透（+X 朝向）：锐利矛尖 → 破风双翼 → 棱晶能量刃脊 → 音爆锥环 → 满阶贯通裂空激波 */
function drawPierceMastery(ctx, blurCap, r, vfx, t) {
    const tier = vfx.tier;
    if (tier < 2) return;
    ctx.save();
    if (tier >= 2) {
        // Ⅱ 阶：破风双翼（矛身后掠的双白刃）
        ctx.strokeStyle = 'rgba(233, 213, 255, 0.85)';
        ctx.shadowColor = COMPOSITE_COLORS.pierce;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.35));
        ctx.lineWidth = Math.max(1.0, r * 0.09);
        const flutter = Math.sin(t * 9) * r * 0.06;
        for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(-r * 0.1, side * r * 0.16);
            ctx.lineTo(-r * 0.92, side * (r * 0.62 + flutter));
            ctx.lineTo(-r * 0.62, side * r * 0.20);
            ctx.stroke();
        }
    }
    if (tier >= 3) {
        // Ⅲ 阶：棱晶能量刃脊（贯穿枪身的明暗刃脊）
        ctx.strokeStyle = 'rgba(216, 180, 254, 0.9)';
        ctx.shadowColor = '#a855f7';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.45));
        ctx.lineWidth = Math.max(1.1, r * 0.11);
        ctx.beginPath();
        ctx.moveTo(-r * 0.9, 0);
        ctx.lineTo(r * 1.86, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(0.7, r * 0.06);
        ctx.beginPath();
        ctx.moveTo(r * 0.2, -r * 0.12);
        ctx.lineTo(r * 1.60, 0);
        ctx.lineTo(r * 0.2, r * 0.12);
        ctx.stroke();
    }
    if (tier >= 4) {
        // Ⅳ 阶：音爆锥环（尖端前的压缩锥）
        for (let k = 0; k < 2; k++) {
            const wave = (t * 0.9 + k * 0.5) % 1;
            const x = r * (1.5 + wave * 1.1);
            ctx.strokeStyle = `rgba(216, 180, 254, ${(0.6 * (1 - wave)).toFixed(2)})`;
            ctx.shadowBlur = Math.min(blurCap, Math.max(1.5, r * 0.3));
            ctx.lineWidth = Math.max(0.9, r * 0.08);
            ctx.beginPath();
            ctx.arc(x, 0, r * (0.34 + wave * 0.30), -1.15, 1.15);
            ctx.stroke();
        }
    }
    if (tier >= 5) {
        // Ⅴ 阶：满阶贯通裂空激波（三道全长的贯通白色激波）
        ctx.shadowColor = '#f5d0fe';
        ctx.shadowBlur = Math.min(blurCap, Math.max(3, r * 0.5));
        for (let i = -1; i <= 1; i++) {
            ctx.strokeStyle = i === 0 ? 'rgba(255, 255, 255, 0.95)' : 'rgba(216, 180, 254, 0.7)';
            ctx.lineWidth = Math.max(0.8, r * (i === 0 ? 0.12 : 0.07));
            ctx.beginPath();
            ctx.moveTo(-r * 1.1, i * r * 0.26);
            ctx.lineTo(r * (2.05 + Math.abs(i) * -0.18), i * r * 0.10);
            ctx.stroke();
        }
        _vfxRing(ctx, blurCap, r * 1.22, 'rgba(216, 180, 254, 0.55)', Math.max(0.9, r * 0.08), Math.max(2, r * 0.35));
    }
    ctx.restore();
}

/** 弹射：弹性粉环 → 双向压缩残影 → 双层回弹力场 → 动能音叉尾环 → 满阶超弹性冲击波 */
function drawBounceMastery(ctx, blurCap, r, vfx, t, angle) {
    const tier = vfx.tier;
    if (tier < 2) return;
    ctx.save();
    if (tier >= 2) {
        // Ⅱ 阶：双向压缩残影（前后各一道被压扁的粉环）
        ctx.strokeStyle = 'rgba(251, 207, 232, 0.85)';
        ctx.shadowColor = COMPOSITE_COLORS.bounce;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.35));
        ctx.lineWidth = Math.max(0.9, r * 0.09);
        for (const side of [-1, 1]) {
            ctx.save();
            ctx.rotate(angle);
            ctx.scale(1, 0.55);
            ctx.beginPath();
            ctx.arc(side * r * 0.34, 0, r * 1.16, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
    }
    if (tier >= 3) {
        // Ⅲ 阶：双层回弹力场（两圈反向旋转的断续力场环）
        for (let layer = 0; layer < 2; layer++) {
            const dir = layer === 0 ? 1 : -1;
            const segs = 6;
            ctx.strokeStyle = layer === 0 ? COMPOSITE_COLORS.bounce : 'rgba(251, 207, 232, 0.75)';
            ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.4));
            ctx.lineWidth = Math.max(0.9, r * 0.09);
            for (let i = 0; i < segs; i++) {
                const a0 = (i / segs) * Math.PI * 2 + t * 1.7 * dir;
                ctx.beginPath();
                ctx.arc(0, 0, r * (1.30 + layer * 0.14), a0, a0 + 0.62);
                ctx.stroke();
            }
        }
    }
    if (tier >= 4) {
        // Ⅳ 阶：动能音叉尾环（身后双叉 + 一道扫尾环）
        ctx.save();
        ctx.rotate(angle);
        ctx.strokeStyle = 'rgba(253, 194, 227, 0.9)';
        ctx.shadowColor = COMPOSITE_COLORS.bounce;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.4));
        ctx.lineWidth = Math.max(0.9, r * 0.08);
        for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(-r * 0.8, side * r * 0.18);
            ctx.lineTo(-r * 1.5, side * r * 0.46);
            ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(-r * 0.82, 0, r * 0.52, Math.PI * 0.55, Math.PI * 1.45);
        ctx.stroke();
        ctx.restore();
    }
    if (tier >= 5) {
        // Ⅴ 阶：满阶超弹性冲击波（大环 + 六向弹簧舌）
        const pulse = 1 + 0.06 * Math.sin(t * 6);
        _vfxRing(ctx, blurCap, r * 1.52 * pulse, 'rgba(244, 114, 182, 0.85)', Math.max(1.4, r * 0.14), Math.max(3, r * 0.55));
        _vfxRing(ctx, blurCap, r * 1.66 * pulse, 'rgba(251, 207, 232, 0.6)', Math.max(0.9, r * 0.08), Math.max(2, r * 0.3));
        ctx.strokeStyle = 'rgba(251, 207, 232, 0.85)';
        ctx.shadowColor = COMPOSITE_COLORS.bounce;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.35));
        ctx.lineWidth = Math.max(0.8, r * 0.07);
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3 + t * 0.6;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 1.34, Math.sin(a) * r * 1.34);
            ctx.lineTo(Math.cos(a) * r * 1.58, Math.sin(a) * r * 1.58);
            ctx.stroke();
        }
    }
    ctx.restore();
}

/** 连射：蔚蓝推进尾环逐阶叠加，Ⅳ/Ⅴ 阶显现双联 / 高压充能环 */
function drawMulticastMastery(ctx, blurCap, r, vfx, t, angle) {
    const tier = vfx.tier;
    if (tier <= 0) return;
    ctx.save();
    ctx.rotate(angle);
    const rings = Math.min(5, tier);
    for (let i = 0; i < rings; i++) {
        const back = -r * (0.92 + i * 0.24);
        const squeeze = 0.42 + 0.05 * Math.sin(t * 8 + i);
        ctx.save();
        ctx.translate(back, 0);
        ctx.scale(0.42, squeeze);
        ctx.strokeStyle = i === 0 ? '#93c5fd' : (i % 2 === 0 ? '#60a5fa' : '#bfdbfe');
        ctx.shadowColor = COMPOSITE_COLORS.multicast;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.4));
        ctx.lineWidth = Math.max(0.9, r * 0.10 / squeeze);
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.0 - i * 0.03), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
    if (tier >= 4) {
        // Ⅳ 阶以上：双联充能环（上下对置的两段高压弧）
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.9)';
        ctx.shadowColor = '#3b82f6';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.5));
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.20, side > 0 ? -0.45 : Math.PI - 0.45, side > 0 ? 0.45 : Math.PI + 0.45);
            ctx.stroke();
        }
    }
    if (tier >= 5) {
        // Ⅴ 阶：高压充能环（整圈白金蓝高压环 + 4 节充能点）
        _vfxRing(ctx, blurCap, r * 1.34, 'rgba(191, 219, 254, 0.9)', Math.max(1.2, r * 0.12), Math.max(3, r * 0.5));
        ctx.fillStyle = '#eff6ff';
        ctx.shadowColor = '#60a5fa';
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.4));
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2 + t * 2.2;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * r * 1.34, Math.sin(a) * r * 1.34, Math.max(1.0, r * 0.11), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

/** 高阶金属环，满阶增亮并增加第五枚刻痕。 */
function drawMasterySeal(ctx, blurCap, r, p, t) {
    const ticks = p.masteryTier >= 5 ? 5 : 4;
    ctx.save();
    const spin = t * 0.5;
    ctx.strokeStyle = p.masteryTier >= 5 ? 'rgba(253, 224, 71, 0.92)' : 'rgba(251, 191, 36, 0.72)';
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = Math.min(blurCap, Math.max(3, r * 0.55));
    ctx.lineWidth = Math.max(1.2, r * 0.13);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.70, spin, spin + Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    for (let i = 0; i < ticks; i++) {
        const a = spin + (i * Math.PI * 2) / ticks;
        ctx.fillRect(
            Math.round(Math.cos(a) * r * 1.70) - 1,
            Math.round(Math.sin(a) * r * 1.70) - 1,
            Math.max(2, Math.round(r * 0.12)),
            Math.max(2, Math.round(r * 0.12))
        );
    }
    ctx.restore();
}

// 形态与精炼配方的主属性一致。棱镜没有单一主属性，按九项真实层数之和展开。
const FORM_STACK_KEYS = Object.freeze({
    wind: 'bounce', sword: 'pierce', cluster: 'scatter', solar: 'pyro',
    permafrost: 'cryo', tesla: 'lightning', plague: 'venom', prism: null,
});

export function transcendentStackFactor(recipe, form) {
    const key = FORM_STACK_KEYS[form];
    const stacks = key ? AttrScaling.readCappedAttrLayers(recipe, key)
        : VFX_ATTR_KEYS.reduce((sum, attr) => sum + AttrScaling.readCappedAttrLayers(recipe, attr), 0);
    if (stacks >= 35) return 1;
    if (stacks >= 20) return 0.72;
    if (stacks >= 10) return 0.50;
    return 0.20 + stacks / 60;
}

// @perf-impact: 低层只绘制核心，跳过外环、形态和粒子。
function drawCompactAmmo(ctx, recipe, p, r, elements, t, angle) {
    drawUnifiedOrb(ctx, {
        recipe, radius: r, type: elements[0]?.key || 'white', elements, compact: true,
        rot: p.pierce || p.flyingSword ? angle : t * 0.35, ts: t * 1000,
        showRarityRing: false, shadow: false, vfx: false,
    });
}

// 飞行方向为局部 +X，单位为弹核半径。外层先画，玻璃弹核随后覆盖根部。
// @perf-impact: 使用定长几何、复用颜色，不生成粒子或新发光层。低档只减少尾部点缀。
const FLIGHT_ELEMENTS = ['pierce', 'pyro', 'cryo', 'lightning', 'venom', 'bounce', 'scatter'];
const PRISM_BANDS = ['#ff6788', '#ffad53', '#ffed84', '#5ef6a7', '#55dcff', '#cc99ff'];

function flightStar(ctx, x, y, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - size, y);
    ctx.lineTo(x - size * 0.3, y - size * 0.3);
    ctx.lineTo(x, y - size);
    ctx.lineTo(x + size * 0.3, y - size * 0.3);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x + size * 0.3, y + size * 0.3);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size * 0.3, y + size * 0.3);
    ctx.closePath();
    ctx.fill();
}

// 有色晶面与亮脊分开，尖端在 6px 弹核上仍有可读的亮边。
function flightBlade(ctx, x, y, tipX, tipY, width, color, edge) {
    const dx = tipX - x, dy = tipY - y;
    const scale = width / Math.hypot(dx, dy);
    ctx.beginPath();
    ctx.moveTo(x - dy * scale, y + dx * scale);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(x + dy * scale, y - dx * scale);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tipX, tipY);
    ctx.strokeStyle = edge;
    ctx.stroke();
}

// @perf-impact: 超凡外冠与弹核独立定标，半径下限只用于主弹饰件，不改变命中盒。
function drawFlightCrown(ctx, form, rank, t) {
    const turn = Math.PI * 2;
    const pulse = 0.06 * Math.sin(t * 6);
    const rim = 1.52 + 0.06 * rank;
    ctx.save();
    ctx.lineWidth = 0.15;
    ctx.strokeStyle = '#ffbb45';
    ctx.beginPath();
    ctx.arc(0, 0, rim, 0, turn);
    ctx.stroke();
    ctx.lineWidth = 0.09;
    ctx.strokeStyle = '#fffbc2';
    ctx.beginPath();
    ctx.arc(0, 0, rim - 0.14, 0, turn);
    ctx.stroke();

    if (form === 'solar') {
        ctx.fillStyle = 'rgba(255,146,28,0.48)';
        ctx.beginPath();
        ctx.arc(0, 0, rim, 0, turn);
        ctx.fill();
        ctx.rotate(t * 0.68);
        for (let i = 0; i < 12; i++) {
            const length = i % 2 ? 1.94 : 2.42 + pulse;
            flightBlade(ctx, rim - 0.08, 0, length, 0, 0.26, '#ff9218', '#fff595');
            ctx.rotate(turn / 12);
        }
    } else if (form === 'permafrost' || form === 'sword') {
        const ice = form === 'permafrost';
        for (const side of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
                const x = ice ? -0.8 - i * 0.72 : 2.56 - i * 0.57;
                const y = side * (ice ? 2.51 - i * 0.46 : 1.03 + i * 0.51);
                flightBlade(ctx, ice ? -0.45 : -0.18, side * (0.84 + i * 0.2),
                    x, y, 0.32, ice ? '#42ceff' : '#ac8aff', '#f1ffff');
            }
        }
    } else if (form === 'tesla' || form === 'wind') {
        ctx.rotate(t * 2);
        for (let arm = 0; arm < 3; arm++) {
            ctx.beginPath();
            ctx.moveTo(1.42, 0);
            for (let i = 1; i <= 9; i++) {
                const a = i * 0.23;
                const span = form === 'wind' ? 1.42 + i * 0.12 : 2.04 + (i % 2 ? 0.29 : -0.26);
                ctx.lineTo(Math.cos(a) * span, Math.sin(a) * span);
            }
            ctx.strokeStyle = form === 'wind' ? '#47edcc' : '#ffe136';
            ctx.lineWidth = 0.25;
            ctx.stroke();
            ctx.strokeStyle = '#fffef2';
            ctx.lineWidth = 0.09;
            ctx.stroke();
            ctx.rotate(turn / 3);
        }
    } else {
        ctx.rotate(t);
        for (let i = 0; i < 6; i++) {
            if (form === 'prism') {
                ctx.strokeStyle = PRISM_BANDS[i];
                ctx.lineWidth = 0.34;
                ctx.beginPath();
                ctx.arc(0, 0, 1.98, 0, turn / 6 - 0.05);
                ctx.stroke();
            } else if (form === 'plague') {
                ctx.fillStyle = '#0fd998';
                ctx.beginPath();
                ctx.arc(1.96, 0, 0.37 + pulse, 0, turn);
                ctx.fill();
                ctx.strokeStyle = '#c5ff79';
                ctx.stroke();
            } else {
                flightStar(ctx, 2, 0, 0.54 + pulse, '#ffad24');
                flightStar(ctx, 2, 0, 0.30, '#fffed7');
            }
            ctx.rotate(turn / 6);
        }
    }
    ctx.restore();
}

function drawFlightSilhouette(ctx, profile, form, radius, angle, t, high, quality) {
    let element = form === 'wind' || form === 'prism' ? form : FORM_STACK_KEYS[form];
    if (!element) {
        for (const key of FLIGHT_ELEMENTS) {
            if (profile.vfxTiers[key].tier < 2) continue;
            if (!element || profile[key] > profile[element]) element = key;
        }
    }
    const unit = form ? Math.max(radius, Math.min(11.25, radius * 1.92)) : radius;
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(unit, unit);
    ctx.shadowBlur = 0;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.12;
    drawFlightWake(ctx, element, high, t, quality === 'low');
    if (form) drawFlightCrown(ctx, form, profile.maxRefineRank, t);
    ctx.restore();
}

function drawFlightWake(ctx, element, high, t, low) {
    const reach = high ? 3.45 : 2.65;
    const flutter = Math.sin(t * 15) * 0.17;
    switch (element) {
        case 'pierce':
            flightBlade(ctx, 0.65, 0, high ? 2.95 : 2.42, 0, 0.48, '#9b55ff', '#faf2ff');
            flightBlade(ctx, -0.65, 0, -reach, 0, 0.18, '#853bfa', '#e7baff');
            break;
        case 'pyro':
            ctx.fillStyle = '#ff5121';
            ctx.beginPath();
            ctx.moveTo(-0.35, -0.87);
            ctx.quadraticCurveTo(-1.2, -1.02, -reach, flutter);
            ctx.quadraticCurveTo(-1.48, 0.2, -1.95, 0.86);
            ctx.lineTo(-0.35, 0.78);
            ctx.closePath();
            ctx.fill();
            flightBlade(ctx, -0.72, 0.05, -reach * 0.86, flutter, 0.60, '#ffac25', '#fff6ae');
            flightStar(ctx, -reach - 0.26, flutter - 0.25, 0.19, '#ffe58b');
            if (!low) flightStar(ctx, -reach + 0.52, 0.73 - flutter, 0.16, '#ff923a');
            break;
        case 'cryo':
            ctx.fillStyle = 'rgba(91,224,255,0.35)';
            ctx.beginPath();
            ctx.moveTo(-0.32, -0.94);
            ctx.lineTo(-reach, -0.36);
            ctx.lineTo(-reach + 0.45, 0.5);
            ctx.lineTo(-0.32, 0.94);
            ctx.fill();
            for (let i = 0; i < 6; i++) {
                flightBlade(ctx, 0.91, 0, high ? 2.12 : 1.82, 0, 0.35, '#38c8ff', '#ddffff');
                ctx.rotate(Math.PI / 3);
            }
            flightStar(ctx, -reach + 0.14, flutter, 0.22, '#c8fdff');
            break;
        case 'lightning':
            for (const side of [-1, 1]) {
                ctx.beginPath();
                ctx.moveTo(1.28, 0);
                ctx.lineTo(0.1, side * 1.4);
                ctx.lineTo(-0.45, side * 0.88);
                ctx.lineTo(-1.56, side * (1.28 + flutter));
                ctx.lineTo(-1.28, side * 0.55);
                ctx.lineTo(-reach, side * 0.28);
                ctx.lineWidth = 0.34;
                ctx.strokeStyle = '#ec8b0c';
                ctx.stroke();
                ctx.lineWidth = 0.16;
                ctx.strokeStyle = '#fff969';
                ctx.stroke();
            }
            break;
        case 'venom':
            ctx.strokeStyle = '#18f69d';
            ctx.lineWidth = 0.19;
            ctx.beginPath();
            ctx.arc(0, 0, 1.36, 0, Math.PI * 2);
            ctx.stroke();
            for (let i = 0; i < (low ? 2 : 3); i++) {
                const x = -reach + 0.54 * i;
                const y = (i % 2 ? -0.59 : 0.38) + flutter;
                ctx.fillStyle = '#087750';
                ctx.beginPath();
                ctx.arc(x, y, 0.17 + i * 0.07, 0, Math.PI * 2);
                ctx.fill();
                ctx.lineWidth = 0.13;
                ctx.stroke();
                ctx.fillStyle = '#daffbc';
                ctx.fillRect(x - 0.03, y - 0.14, 0.13, 0.13);
            }
            break;
        case 'bounce':
            for (const side of [-1, 1]) {
                ctx.beginPath();
                ctx.moveTo(0.72, side * 0.83);
                ctx.quadraticCurveTo(0.12, side * 2.05, -reach * 0.7, side * 1.52);
                ctx.lineWidth = 0.38;
                ctx.strokeStyle = '#fa529a';
                ctx.stroke();
                ctx.lineWidth = 0.14;
                ctx.strokeStyle = '#ffe282';
                ctx.stroke();
            }
            break;
        case 'scatter':
            for (const side of [-1, 1]) {
                const y = side * (1.52 + flutter);
                flightStar(ctx, -0.87, y, 0.54, '#ff990a');
                flightStar(ctx, -0.87, y, 0.29, '#fff6ad');
            }
            break;
        case 'wind':
            flightBlade(ctx, -0.7, 0, -reach, flutter, 0.36, '#199f9c', '#92fff1');
            break;
        case 'prism':
            for (let i = 0; i < PRISM_BANDS.length; i++) {
                const y = (i - 2.5) * 0.26;
                flightBlade(ctx, -0.7, y, -reach + Math.abs(y), y + flutter, 0.13,
                    PRISM_BANDS[i], PRISM_BANDS[i]);
            }
            break;
        default:
            // 纯强击和连发同样保留方向感，不借用其他元素的颜色。
            flightBlade(ctx, -0.65, 0, -reach, 0, 0.44, '#b48249', '#fff3ce');
            if (high) flightStar(ctx, -reach, 0, 0.22, '#fff2b0');
    }
}

/**
 * 在给定 2D Context 上绘制单枚统一单引擎复合弹珠/子弹（支持实时动态战斗帧 & 静态离屏图标）
 * 球体本体 100% 委托 `drawUnifiedOrb`（亮金锻造环 + 高饱和多元素琉璃核心 + 世界锁光），
 * 上层叠加完整高可读性多元素外环与 8 大超凡形态特效。
 */
export function drawCompositeAmmo(ctx, recipe, opts = {}) {
    const {
        x = 0,
        y = 0,
        radius = 8,
        angle = -Math.PI / 2,
        time = 0,
        animated = true,
    } = opts;
    const p = extractCompositeProfile(recipe);
    const r = Math.max(2, radius);
    const vfx = p.vfxTiers;

    // 可选自动散射多珠编队展开（唯一阵型数据源 getScatterFormation：主弹权重 1.0 / 满继承 0.9 / 半继承 0.66）
    if (opts.expandScatter === true && p.scatter > 0 && !opts.inScatterFormation) {
        drawScatterFormation(ctx, recipe, { ...opts, expandScatter: false });
        return;
    }

    const shapeMode = p.isLaser ? 'orb' : (p.flyingSword > 0 ? 'sword' : (p.pierce > 0 ? 'arrow' : 'orb'));
    const isArrow = shapeMode === 'arrow';
    const t = animated ? time : 0.42;
    const orbTier = opts.tier || resolveMarbleTier(recipe || {});
    const orbElements = _buildCompositeElements(p, recipe);
    const form = p.maxRefineRank > 0
        ? Object.keys(p.refinedForms).find(key => p.refinedForms[key] === p.maxRefineRank)
        : null;
    if (!orbElements.length && form) {
        orbElements.push({ key: TRANSCENDENT_MARBLE_FORM_TYPE[form], weight: 1 });
    }
    if (!orbElements.length && p.multicast) orbElements.push({ key: 'overcharge', weight: 1 });
    const primaryType = orbElements.length > 0 ? orbElements[0].key : 'white';
    const orbRot = Number.isFinite(opts.rot) ? opts.rot : (animated ? t * 0.65 : 0.35);

    ctx.save();
    ctx.translate(x, y);

    // @perf-impact: 实弹和卡片按层数共享轮廓，半径只限制细节密度，不改变碰撞。
    const quality = opts.quality || opts.perfQualityLevel || globalThis.window?.game?.perfQualityLevel || 'high';
    const maxTier = Math.max(...VFX_ATTR_KEYS.map(key => vfx[key].tier));
    const highDetail = maxTier >= 4 || p.maxRefineRank > 0;
    const compact = maxTier <= 1 && !p.maxRefineRank;
    const isMicro = r <= 13.7 || quality !== 'high';
    // @perf-impact: 低档关闭所有模糊，中高档限制发光宽度，保留元素主轮廓。
    const blurCap = quality === 'low' ? 0 : Math.min(quality === 'medium' ? 1.5 : 4, r * 0.32);
    const clipScale = compact ? 1.35 : highDetail ? 1.85 : 1.60;
    if (opts.combat && !compact) {
        drawFlightSilhouette(ctx, p, form, r, angle, t, highDetail, quality);
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * clipScale, 0, Math.PI * 2);
    ctx.clip();
    ctx.shadowBlur = 0;
    if (compact) {
        drawCompactAmmo(ctx, recipe, p, r, orbElements, t, angle);
        ctx.restore();
        return;
    }

    // ── [Ver 17.1] 连射：蔚蓝推进尾环（0..5 阶逐阶叠加，Ⅳ/Ⅴ 阶双联高压充能环），永远画在弹体最底层 ──
    if (vfx.multicast.tier > 0) {
        drawMulticastMastery(ctx, blurCap, r, vfx.multicast, t, angle);
    }

    // ── Layer -1: 超凡尊金基底徽环 + 棱镜虹环 & 高阶强弹威压底晕（白胚严格不画，保持朴素清晰） ──
    const rf = p.refinedForms || {};
    if (rf.solar > 0) {
        drawRefinedSolarCorona(ctx, blurCap, r, rf.solar, t);
    }
    if (p.maxRefineRank > 0) {
        drawRefinedGoldCrest(ctx, r, p.maxRefineRank, t);
    }
    if (rf.prism > 0) {
        // 缩略图跳过棱镜虹环（其 6 段 shadowBlur 弧在 13px 半径上就是噪声源）
        drawRefinedPrismRing(ctx, blurCap, r, rf.prism, t);
    } else if (p.rainbow) {
        const hues = ['#f472b6', '#fb923c', '#fde047', '#4ade80', '#38bdf8', '#a855f7'];
        ctx.save();
        ctx.rotate(t * 1.6);
        const prismR = r * (isMicro ? 1.16 : 1.38);
        ctx.lineWidth = Math.max(1.4, r * 0.16);
        for (let i = 0; i < hues.length; i++) {
            const a0 = (i * Math.PI * 2) / hues.length;
            const a1 = a0 + (Math.PI * 2) / hues.length + 0.08;
            ctx.strokeStyle = hues[i];
            // 缩略图上 shadowBlur 是主要的「糊成一团」来源，直接关掉
            ctx.shadowColor = hues[i];
            ctx.shadowBlur = Math.min(blurCap, isMicro ? 0 : Math.max(2, r * 0.35));
            ctx.beginPath();
            ctx.arc(0, 0, prismR, a0, a1);
            ctx.stroke();
        }
        ctx.restore();
    } else if (highDetail && quality !== 'low') {
        const auraR = r * 1.28;
        const auraColor = p.flyingSword > 0 ? 'rgba(56, 189, 248, 0.34)'
            : p.wind > 0 ? 'rgba(45, 212, 191, 0.34)'
            : p.explosive > 0 ? 'rgba(249, 115, 22, 0.36)'
            : p.overcharge > 0 ? 'rgba(96, 165, 250, 0.36)'
            : p.pyro > p.cryo ? 'rgba(251, 146, 60, 0.30)'
            : p.cryo > 0 ? 'rgba(103, 232, 249, 0.32)'
            : 'rgba(251, 191, 36, 0.28)';
        const aura = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, auraR);
        aura.addColorStop(0, auraColor);
        aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();
    }

    // ── Layer 0: 回响（Echo）— 多层扩散虚影 + 尾部淡烟雾 + 迸溅火星子 ──
    if (p.echo > 0) {
        const ghostPhase = animated ? (t * 2.1) % 1 : 0.32;
        const ringCount = isMicro ? 1 : (p.echo >= 2 ? 3 : 2);
        for (let g = 0; g < ringCount; g++) {
            const ph = (ghostPhase + g / ringCount) % 1;
            const sc = 1.10 + ph * (0.48 + Math.min(0.28, p.echo * 0.06));
            const alpha = (1 - ph) * 0.42;
            ctx.save();
            ctx.rotate(angle);
            ctx.scale(sc, sc);
            ctx.globalAlpha *= alpha;
            traceBodyPath(ctx, r, shapeMode);
            ctx.strokeStyle = g % 2 === 0 ? '#f8fafc' : '#94a3b8';
            ctx.lineWidth = Math.max(1.1, r * 0.13);
            ctx.stroke();
            ctx.restore();
        }
        // 尾部淡烟雾 + 火星子
        const tailDirX = -Math.cos(angle);
        const tailDirY = -Math.sin(angle);
        const perpX = -tailDirY;
        const perpY = tailDirX;
        const puffs = isMicro ? 0 : Math.min(5, 2 + Math.floor(p.echo * 0.7));
        for (let k = 0; k < puffs; k++) {
            const d = r * (0.88 + k * 0.38);
            const sway = Math.sin(t * 7.2 + k * 1.9) * r * 0.26;
            const sx = tailDirX * d + perpX * sway;
            const sy = tailDirY * d + perpY * sway;
            ctx.fillStyle = `rgba(203, 213, 225, ${(0.36 - k * 0.055).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, Math.max(1.4, r * (0.34 - k * 0.045)), 0, Math.PI * 2);
            ctx.fill();
            // 回响火星子
            ctx.fillStyle = k % 2 === 0 ? '#fde047' : '#fb923c';
            const sparkSz = Math.max(1.5, r * 0.16);
            ctx.fillRect(
                Math.round(sx + perpX * (k % 2 === 0 ? r * 0.28 : -r * 0.28)),
                Math.round(sy + perpY * (k % 2 === 0 ? r * 0.28 : -r * 0.28)),
                sparkSz, sparkSz
            );
        }
    }

    // ── Layer 1A: 冰霜（Cryo）淡青霜雾呼吸晕（缩略图跳过：大面积渐变晕会把核心色冲淡） ──
    if (vfx.cryo.tier >= 2 && !isMicro) {
        const breath = 1 + 0.08 * Math.sin(t * 3.8);
        const mistR = r * 1.65 * breath;
        const mist = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, mistR);
        mist.addColorStop(0, 'rgba(165, 243, 252, 0.38)');
        mist.addColorStop(0.55, 'rgba(103, 232, 249, 0.18)');
        mist.addColorStop(1, 'rgba(103, 232, 249, 0)');
        ctx.fillStyle = mist;
        ctx.beginPath();
        ctx.arc(0, 0, mistR, 0, Math.PI * 2);
        ctx.fill();
    }

    // ── Layer 1B: 激光（Laser）全局激光发光滤镜（缩略图跳过） ──
    if (p.isLaser && !isMicro) {
        const bloom = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.95);
        const laserTint = (p.bounce > p.pierce)
            ? 'rgba(244, 114, 182, 0.46)'
            : (p.pierce > p.bounce ? 'rgba(168, 85, 247, 0.46)' : 'rgba(56, 189, 248, 0.48)');
        bloom.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
        bloom.addColorStop(0.45, laserTint);
        bloom.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.95, 0, Math.PI * 2);
        ctx.fill();
    }

    // ── Layer 1C: 爆破（Explosive）脉冲赤金警示环 ──
    if (p.explosive > 0) {
        const pulse = 1 + 0.08 * Math.sin(t * 10);
        const ringR = r * 1.24 * pulse;
        ctx.save();
        ctx.rotate(t * 1.4);
        ctx.strokeStyle = COMPOSITE_COLORS.explosiveRing;
        ctx.shadowColor = COMPOSITE_COLORS.explosive;
        ctx.shadowBlur = Math.min(blurCap, Math.max(3, r * 0.45));
        ctx.lineWidth = Math.max(1.2, r * 0.14);
        ctx.setLineDash([Math.max(2.5, r * 0.38), Math.max(2.0, r * 0.24)]);
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 赤金内脉冲细环
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
        ctx.lineWidth = Math.max(0.7, r * 0.07);
        ctx.beginPath();
        ctx.arc(0, 0, ringR * 0.90, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    // ── Layer 1D: 超载（Overcharge）高压蓝紫电浆环 + 过载紫电节点 ──
    if (p.overcharge > 0) {
        const plasmaR = r * (1.26 + 0.05 * Math.sin(t * 16));
        ctx.save();
        ctx.strokeStyle = '#a855f7';
        ctx.shadowColor = COMPOSITE_COLORS.overchargePlasma;
        ctx.shadowBlur = Math.min(blurCap, Math.max(4, r * 0.55));
        ctx.lineWidth = Math.max(1.4, r * 0.15);
        ctx.beginPath();
        ctx.arc(0, 0, plasmaR, 0, Math.PI * 2);
        ctx.stroke();
        // 高压蓝白内电浆细线
        ctx.strokeStyle = COMPOSITE_COLORS.overchargeCore;
        ctx.lineWidth = Math.max(0.75, r * 0.075);
        ctx.beginPath();
        ctx.arc(0, 0, plasmaR * 0.96, 0, Math.PI * 2);
        ctx.stroke();
        // 4 个蓝紫电浆放电节点
        const nodes = 4;
        for (let n = 0; n < nodes; n++) {
            const na = (n * Math.PI * 2) / nodes - t * 3.2;
            ctx.fillStyle = n % 2 === 0 ? '#ffffff' : '#e9d5ff';
            ctx.beginPath();
            ctx.arc(Math.cos(na) * plasmaR, Math.sin(na) * plasmaR, Math.max(1.1, r * 0.13), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // ── Layer 2: 统一单引擎核心本体（100% 委托 drawUnifiedOrb：亮金锻造环 + 高饱和多元素琉璃核 + 世界锁光） ──
    const activeElems = orbElements;

    // 方向性锻造载具外翼（仅穿透矛锋 / 飞剑剑体绘制锻造金属刃壳，球芯依然 100% 由 drawUnifiedOrb 绘制）
    if (shapeMode === 'sword' || isArrow) {
        ctx.save();
        ctx.rotate(angle);
        // 矛尖原长 1.92r。保留描边余量，避免裁切后变成平头。
        if (isArrow) ctx.scale((clipScale - 0.10) / 1.92, 1);
        traceBodyPath(ctx, r, shapeMode);
        if (shapeMode === 'sword') {
            const bladeGrad = ctx.createLinearGradient(-r * 1.15, 0, r * 1.42, 0);
            bladeGrad.addColorStop(0, '#334155');
            bladeGrad.addColorStop(0.32, '#38bdf8');
            bladeGrad.addColorStop(0.72, '#e0f2fe');
            bladeGrad.addColorStop(1, '#ffffff');
            ctx.fillStyle = bladeGrad;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = Math.max(0.95, r * 0.11);
            ctx.stroke();
            // 剑脊与护手亮金线
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = Math.max(0.85, r * 0.09);
            ctx.beginPath();
            ctx.moveTo(-r * 0.36, -r * 0.66);
            ctx.lineTo(-r * 0.36, r * 0.66);
            ctx.stroke();
        } else {
            // [Ver 16.7] 锻造暗金炼金「破甲棱晶长枪」：上下双面 3D 金属明暗分面 + 黄铜箍环 + 嵌入式晶体核心
            ctx.fillStyle = '#3b0764';
            ctx.fill();

            // 上半高光冷紫银斜切面
            const topFacet = ctx.createLinearGradient(-r * 1.28, -r * 0.35, r * 1.92, 0);
            topFacet.addColorStop(0, '#7e22ce');
            topFacet.addColorStop(0.5, '#c084fc');
            topFacet.addColorStop(0.88, '#f5f3ff');
            topFacet.addColorStop(1, '#ffffff');
            ctx.fillStyle = topFacet;
            ctx.beginPath();
            ctx.moveTo(r * 1.92, 0);
            ctx.lineTo(r * 0.56, -r * 0.24);
            ctx.lineTo(-r * 0.16, -r * 0.30);
            ctx.lineTo(-r * 0.85, -r * 0.44);
            ctx.lineTo(-r * 0.72, -r * 0.18);
            ctx.lineTo(-r * 1.28, -r * 0.24);
            ctx.lineTo(-r * 0.96, 0);
            ctx.closePath();
            ctx.fill();

            // 下半深曜石紫阴影切面
            const botFacet = ctx.createLinearGradient(-r * 1.28, 0, r * 1.92, r * 0.35);
            botFacet.addColorStop(0, '#1e1b4b');
            botFacet.addColorStop(0.55, '#4c1d95');
            botFacet.addColorStop(1, '#9333ea');
            ctx.fillStyle = botFacet;
            ctx.beginPath();
            ctx.moveTo(r * 1.92, 0);
            ctx.lineTo(-r * 0.96, 0);
            ctx.lineTo(-r * 1.28, r * 0.24);
            ctx.lineTo(-r * 0.72, r * 0.18);
            ctx.lineTo(-r * 0.85, r * 0.44);
            ctx.lineTo(-r * 0.16, r * 0.30);
            ctx.lineTo(r * 0.56, r * 0.24);
            ctx.closePath();
            ctx.fill();

            // 暗黑墨线外轮廓（替代模糊霓虹溢光）
            traceBodyPath(ctx, r, shapeMode);
            ctx.strokeStyle = '#090d16';
            ctx.lineWidth = Math.max(1.2, r * 0.14);
            ctx.stroke();

            // 做旧黄铜箍环（-0.18r ~ -0.46r 夹持晶体核）
            ctx.fillStyle = '#b45309';
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = Math.max(0.75, r * 0.08);
            ctx.fillRect(-r * 0.46, -r * 0.24, r * 0.28, r * 0.48);
            ctx.strokeRect(-r * 0.46, -r * 0.24, r * 0.28, r * 0.48);

            // 锐利中脊脊线与枪尖冷芒
            const ridgeGrad = ctx.createLinearGradient(-r * 0.96, 0, r * 1.92, 0);
            ridgeGrad.addColorStop(0, '#a855f7');
            ridgeGrad.addColorStop(0.65, '#f5d0fe');
            ridgeGrad.addColorStop(1, '#ffffff');
            ctx.strokeStyle = ridgeGrad;
            ctx.lineWidth = Math.max(0.95, r * 0.11);
            ctx.beginPath();
            ctx.moveTo(-r * 0.96, 0);
            ctx.lineTo(r * 1.92, 0);
            ctx.stroke();

            // 枪尖前沿微芒针刺（紧凑不浮夸）
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
            ctx.lineWidth = Math.max(0.8, r * 0.08);
            ctx.beginPath();
            ctx.moveTo(r * 1.25, -r * 0.14);
            ctx.lineTo(r * 1.82, 0);
            ctx.lineTo(r * 1.25, r * 0.14);
            ctx.stroke();
        }
        ctx.restore();
    }

    // 核心本体：统一单引擎调用（isArrow 缩小为镶嵌在黄铜箍环处的迷你晶体核）
    const coreR = shapeMode === 'sword' ? r * 0.68 : (isArrow ? r * 0.36 : r);
    const arrowCoreShift = isArrow ? -r * 0.22 : 0;
    drawUnifiedOrb(ctx, {
        x: arrowCoreShift * Math.cos(angle),
        y: arrowCoreShift * Math.sin(angle),
        radius: coreR,
        recipe,
        type: primaryType,
        tier: orbTier,
        elements: orbElements,
        rot: orbRot,
        ts: t * 1000,
        shadow: opts.shadow === true && quality !== 'low',
        showRarityRing: opts.showRarityRing !== false && shapeMode === 'orb',
        vfx: false,
    });

    // ── Layer 3: 高可读性内核叠加材质（轻透不遮暗琉璃核：冰裂 / 熔岩 / 毒泡 / 闪电芯 / 赤红裂纹 / 超载星芒 / 套娃内嵌核 / 激光准星） ──
    ctx.globalAlpha *= 0.55;
    ctx.save();
    ctx.rotate(angle);
    if (isArrow) ctx.translate(arrowCoreShift, 0);
    if (p.cryo > 0) drawCryoIceCore(ctx, coreR * 0.90, p.cryo, 'orb');
    if (p.explosive > 0) drawExplosiveLavaCore(ctx, coreR * 0.90, p.explosive, 'orb', t);
    if (p.venom > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 0.84, 0, Math.PI * 2);
        ctx.clip();
        const bubbles = Math.min(4, 2 + Math.floor(p.venom * 0.5));
        for (let b = 0; b < bubbles; b++) {
            const ba = b * 1.85 + 0.5;
            const bd = coreR * (0.26 + (b % 2) * 0.24);
            const bx = Math.cos(ba) * bd;
            const by = Math.sin(ba) * bd + Math.sin(t * 4.5 + b) * coreR * 0.08;
            const br = Math.max(1.0, coreR * (0.14 + (b % 2) * 0.05));
            ctx.fillStyle = 'rgba(235, 255, 241, 0.78)';
            ctx.beginPath();
            ctx.arc(bx, by, br, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
    if (p.lightning > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 0.84, 0, Math.PI * 2);
        ctx.clip();
        const lCore = ctx.createRadialGradient(0, 0, coreR * 0.04, 0, 0, coreR * 0.58);
        lCore.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
        lCore.addColorStop(0.5, 'rgba(255, 218, 26, 0.48)');
        lCore.addColorStop(1, 'rgba(255, 218, 26, 0)');
        ctx.fillStyle = lCore;
        ctx.fillRect(-coreR, -coreR, coreR * 2, coreR * 2);
        ctx.restore();
    }
    drawDamageFissures(ctx, blurCap, coreR * 0.88, p.damageLevel, 'orb');
    // [Ver 17.1] 伤害五阶：熔脉 / 锯齿裂甲 / 灼金震波环 / 红金临界核
    if (p.damageLevel > 0) drawDamageMastery(ctx, blurCap, coreR * 0.88, vfx.damage, t);
    // [Ver 17.1] 穿透五阶：破风双翼 / 棱晶刃脊 / 音爆锥环 / 裂空激波（沿 +X 朝向）
    if (p.pierce > 0) drawPierceMastery(ctx, blurCap, r, vfx.pierce, t);

    if (p.overcharge > 0) {
        const starR = coreR * (0.56 + 0.14 * Math.sin(t * 18));
        ctx.save();
        ctx.fillStyle = COMPOSITE_COLORS.overchargeCore;
        ctx.shadowColor = '#a855f7';
        ctx.shadowBlur = Math.min(blurCap, Math.max(3, r * 0.4));
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
            const rad = k % 2 === 0 ? starR : starR * 0.26;
            const ang = (k * Math.PI) / 4;
            const sx = Math.cos(ang) * rad;
            const sy = Math.sin(ang) * rad;
            if (k === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    // 剧毒荧光绿外环描边（在亮金环外形成鲜明酸液能量边）
    if (p.venom > 0) {
        ctx.save();
        ctx.strokeStyle = COMPOSITE_COLORS.venom;
        ctx.shadowColor = '#22c55e';
        ctx.shadowBlur = Math.min(blurCap, Math.max(3.2, r * 0.52));
        ctx.lineWidth = Math.min(2.8, 1.35 + p.venom * 0.28);
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 1.03, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
    ctx.restore(); // 结束 angle 旋转

    // ── Layer 3B: 套娃（Matryoshka）清晰内嵌子核 ──
    if (recipe?.isMatryoshka) {
        ctx.save();
        const innerOrbR = coreR * 0.42;
        ctx.strokeStyle = 'rgba(245, 208, 254, 0.92)';
        ctx.lineWidth = Math.max(0.95, coreR * 0.11);
        ctx.beginPath();
        ctx.arc(0, 0, innerOrbR, 0, Math.PI * 2);
        ctx.stroke();
        const nestG = ctx.createRadialGradient(-innerOrbR * 0.25, -innerOrbR * 0.25, 0.3, 0, 0, innerOrbR);
        nestG.addColorStop(0, '#ffffff');
        nestG.addColorStop(0.55, '#f0abfc');
        nestG.addColorStop(1, '#a21caf');
        ctx.fillStyle = nestG;
        ctx.beginPath();
        ctx.arc(0, 0, innerOrbR * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // ── Layer 3C: 激光（Laser）聚能光学准星与聚焦镜环 ──
    if (p.isLaser) {
        ctx.save();
        const lensR = r * 1.24;
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.90)';
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        ctx.beginPath();
        ctx.arc(0, 0, lensR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(0.9, r * 0.09);
        ctx.lineCap = 'round';
        for (let i = 0; i < (isMicro ? 2 : 4); i++) {
            const a = (i * Math.PI) / 2 + (animated ? t * 0.5 : 0);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * (lensR - r * 0.14), Math.sin(a) * (lensR - r * 0.14));
            ctx.lineTo(Math.cos(a) * (lensR + r * 0.18), Math.sin(a) * (lensR + r * 0.18));
            ctx.stroke();
        }
        ctx.restore();
    }

    // ── Layer 4B: 弹射（Bounce）独立弹力粉弹性环（即使球心被元素染色，仍一眼可见弹射波环） ──
    if (p.bounce > 0) {
        drawBounceMastery(ctx, blurCap, r, vfx.bounce, t, angle);
    }
    if (vfx.bounce.tier >= 2 && !p.isLaser) {
        ctx.save();
        const springR = r * 1.13;
        ctx.strokeStyle = activeElems.length > 0 ? COMPOSITE_COLORS.bounce : 'rgba(251, 207, 232, 0.85)';
        ctx.shadowColor = COMPOSITE_COLORS.bounce;
        ctx.shadowBlur = Math.min(blurCap, Math.max(2, r * 0.28));
        ctx.lineWidth = Math.max(1.0, Math.min(2.0, r * 0.12));
        ctx.lineCap = 'round';
        const rot = animated ? t * 2.2 : 0.4;
        for (let k = 0; k < (isMicro ? 1 : 2); k++) {
            const a0 = rot + k * Math.PI;
            ctx.beginPath();
            ctx.arc(0, 0, springR, a0, a0 + Math.PI * 0.52);
            ctx.stroke();
        }
        ctx.restore();
    }

    // ── Layer 4C: 剧毒（Venom）上浮酸液微滴（外轮廓一眼可读毒属性） ──
    if (vfx.venom.tier >= 2) {
        ctx.save();
        const drops = isMicro ? 2 : Math.min(4, 2 + Math.floor(p.venom * 0.45));
        for (let d = 0; d < drops; d++) {
            const da = -Math.PI * 0.5 + (d - (drops - 1) / 2) * 0.72 + Math.sin(t * 3.2 + d) * 0.14;
            const dist = r * (1.18 + ((t * 0.85 + d * 0.33) % 0.42));
            const dx = Math.cos(da) * dist;
            const dy = Math.sin(da) * dist;
            const dr = Math.max(1.1, r * 0.12);
            ctx.fillStyle = COMPOSITE_COLORS.venom;
            ctx.beginPath();
            ctx.arc(dx, dy, dr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = COMPOSITE_COLORS.venomCore;
            ctx.beginPath();
            ctx.arc(dx - dr * 0.25, dy - dr * 0.25, dr * 0.38, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // ── [Ver 17.1] 剧毒五阶：冒泡酸滴 / 腐蚀孢子 / 毒雾拖尾 / 荧光剧毒核 ──
    if (p.venom > 0) {
        drawVenomMastery(ctx, blurCap, r, vfx.venom, t, angle);
    }

    // ── Layer 5A: 火焰（Pyro）— 双层跃动焰心 + 上浮余烬火星 ──
    if (p.pyro > 0) {
        drawPyroMastery(ctx, blurCap, r, vfx.pyro, t, angle);
    }
    if (vfx.pyro.tier >= 2) {
        const flames = isMicro ? 3 : Math.min(6, 3 + Math.floor(p.pyro * 0.6));
        for (let i = 0; i < flames; i++) {
            const a = angle + Math.PI + ((i - (flames - 1) / 2) * 0.40) + Math.sin(t * 14 + i * 2.1) * 0.16;
            const reach = Math.min(clipScale - 1.04, 0.36 + 0.09 * vfx.pyro.tier);
            const len = r * reach * (0.84 + 0.16 * Math.sin(t * 18 + i));
            const fx = Math.cos(a) * (r * 0.80);
            const fy = Math.sin(a) * (r * 0.80);
            const tx = Math.cos(a) * (r + len);
            const ty = Math.sin(a) * (r + len);
            const px = -Math.sin(a) * (r * 0.28);
            const py = Math.cos(a) * (r * 0.28);

            // 外层赤橙焰舌
            ctx.fillStyle = i % 2 === 0 ? COMPOSITE_COLORS.pyro : COMPOSITE_COLORS.pyroDeep;
            ctx.beginPath();
            ctx.moveTo(fx + px, fy + py);
            ctx.quadraticCurveTo(
                (fx + tx) * 0.5 + px * 0.45,
                (fy + ty) * 0.5 + py * 0.45,
                tx, ty
            );
            ctx.quadraticCurveTo(
                (fx + tx) * 0.5 - px * 0.45,
                (fy + ty) * 0.5 - py * 0.45,
                fx - px, fy - py
            );
            ctx.closePath();
            ctx.fill();

            // 内层跃动明黄白焰心
            const itx = Math.cos(a) * (r + len * 0.58);
            const ity = Math.sin(a) * (r + len * 0.58);
            ctx.fillStyle = i % 2 === 0 ? COMPOSITE_COLORS.pyroCore : COMPOSITE_COLORS.pyroHot;
            ctx.beginPath();
            ctx.moveTo(fx + px * 0.5, fy + py * 0.5);
            ctx.lineTo(itx, ity);
            ctx.lineTo(fx - px * 0.5, fy - py * 0.5);
            ctx.closePath();
            ctx.fill();
        }
        // 余烬火星粒子
        const embers = isMicro ? 2 : Math.min(5, 2 + Math.ceil(p.pyro * 0.5));
        for (let e = 0; e < embers; e++) {
            const ea = angle + Math.PI + ((e - (embers - 1) / 2) * 0.65) + Math.sin(t * 9 + e) * 0.25;
            const ed = r * (1.15 + ((t * 1.4 + e * 0.37) % 0.62));
            const ex = Math.cos(ea) * ed;
            const ey = Math.sin(ea) * ed;
            ctx.fillStyle = e % 2 === 0 ? COMPOSITE_COLORS.pyroHot : COMPOSITE_COLORS.pyro;
            ctx.beginPath();
            ctx.arc(ex, ey, Math.max(0.95, r * 0.105), 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // ── Layer 5B: 冰霜（Cryo）— 六角雪晶星冠 + 旋转棱镜冰锥 ──
    if (vfx.cryo.tier >= 2) {
        drawCryoMastery(ctx, blurCap, r, vfx.cryo, t);
        drawCryoSnowflakeAndShards(ctx, blurCap, r, p.cryo, t);
    }

    // ── Layer 5C: 疾风（Wind / _refine.forms.wind）— 青翠双螺旋涡流 + 切风弧刃 ──
    if (p.wind > 0 || rf.wind > 0) {
        drawWindVortex(ctx, blurCap, r, Math.max(p.wind, rf.wind), t, rf.wind);
    }

    // ── Layer 5D: 飞剑（Flying Sword / _refine.forms.sword）— 青白游离小剑影绕核 ──
    if (p.flyingSword > 0 || rf.sword > 0) {
        drawFlyingSwordPhantoms(ctx, blurCap, r, Math.max(p.flyingSword, rf.sword), t, rf.sword);
    }

    // ── Layer 5E: [Ver 13.1] 集束星雨 / 冰棺 / 磁暴 / 瘟疫 超凡阶位徽记叠加（保留原弹主体特效） ──
    // 缩略图跳过：四套徽记会叠在元素外环上，38px 下无法分辨，只留主锻造环 + 核心色
    if (rf.permafrost > 0) {
        drawRefinedPermafrostCrown(ctx, blurCap, r, rf.permafrost, t);
    }
    if (rf.cluster > 0) {
        drawRefinedClusterMeteors(ctx, blurCap, r, rf.cluster, t);
    }
    if (rf.tesla > 0) {
        drawRefinedTeslaCoilRing(ctx, blurCap, r, rf.tesla, t);
    }
    if (rf.plague > 0) {
        drawRefinedPlagueSporeRing(ctx, blurCap, r, rf.plague, t);
    }

    // ── Layer 6: 闪电（Lightning）— 黄色外绕跳动电弧 + 高亮白芯 ──
    if (p.lightning > 0) {
        drawLightningMastery(ctx, blurCap, r, vfx.lightning, t);
    }
    if (vfx.lightning.tier >= 2) {
        const bolts = Math.min(isMicro ? 2 : 4, 1 + Math.ceil(p.lightning * 0.7));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let b = 0; b < bolts; b++) {
            const startA = (b * Math.PI * 2) / bolts + Math.floor(t * 12) * 0.7;
            const arcSpan = 1.15;
            const arcR = r * 1.18;
            const pts = [];
            for (let s = 0; s <= 4; s++) {
                const a = startA + (arcSpan * s) / 4;
                const jag = s === 0 || s === 4 ? 0 : (((s + b + Math.floor(t * 16)) % 2 === 0 ? 1 : -1) * r * 0.25);
                pts.push([Math.cos(a) * (arcR + jag), Math.sin(a) * (arcR + jag)]);
            }
            ctx.strokeStyle = COMPOSITE_COLORS.lightning;
            ctx.shadowColor = '#fde047';
            ctx.shadowBlur = Math.min(blurCap, Math.max(3, r * 0.4));
            ctx.lineWidth = Math.max(1.1, Math.min(2.0, r * 0.15));
            ctx.beginPath();
            pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
            ctx.stroke();

            ctx.strokeStyle = COMPOSITE_COLORS.lightningCore;
            ctx.shadowBlur = 0;
            ctx.lineWidth = Math.max(0.55, r * 0.06);
            ctx.stroke();
        }
        ctx.restore();
    }

    // ── [Ver 17.2] Ⅴ 阶满层印章 / 精炼专精词条金环（高阶与多属性词条的最终读数） ──
    if (maxTier >= 4) drawMasterySeal(ctx, blurCap, r, p, t);

    ctx.restore();
}

/**
 * [Ver 17.2] 散射编队唯一数据源（20% / 层）。
 *
 * 契约 E（src/combat/attribute_scaling.js `computeScatterSplit`）：
 *   full       = floor(layers / 5)         → 0..10 枚 100% 伤害副弹（5 层 = 1 满副弹）
 *   partialLayers = layers % 5             → 0..4 层
 *   partialShare  = partialLayers * 0.2    → 0 / 0.2 / 0.4 / 0.6 / 0.8 伤害继承
 *   partialScale  = 0.56 + 0.34 * share    → 0.56 / 0.628 / 0.696 / 0.764 / 0.832
 *   总弹数：layer 0 → 1（仅主弹）；1/3/5/16/25/50 → 2/2/3/5/7/11。
 * 硬上限：单属性 50 层，副弹 10 枚（11 弹），**绝不可能画出溢出卡片**。
 *
 * 视觉分档：
 *   main    : dmgShare 1.00，scale 1.00，居中、z=2、唯一带稀有度环
 *   full    : dmgShare 1.00，scale 0.90，内环 6 枚 + 外环 4 枚（双环对称扇面）
 *   partial : dmgShare 0.2..0.8，scale 0.56..0.832，落在主弹正后方（一眼读继承比例）
 *
 * @param {number} scatterLevel 散射层数（recipe.scatter，钳制 0..50）
 * @param {number} radius       主弹半径（px）
 * @param {{angleMult?: number, condensedRank?: number, affixLevel?: number, tier?: number}} [opts]
 * @returns {Array<{role:'main'|'full'|'partial'|'half', dmgShare:number, scale:number, dx:number, dy:number, z:number, ring:boolean, fanDeg:number}>}
 */
export function getScatterFormation(scatterLevel = 0, radius = 8, opts = {}) {
    const rawLv = Math.max(0, Math.floor(Number(scatterLevel) || 0));
    const lv = Math.min(MAX_ATTR_LAYERS, rawLv);
    const r = Math.max(1, Number(radius) || 8);
    const rawMult = Number(opts?.angleMult);
    const angleMult = Math.max(0.15, Math.min(2.5, Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1));

    // 拆分口径与契约 `computeScatterSplit` 完全同源；引擎未升级时用契约 E 同式本地回退
    const split = (AttrScaling && typeof AttrScaling.computeScatterSplit === 'function')
        ? AttrScaling.computeScatterSplit(lv)
        : null;
    const contractPartial = !!split && Number.isFinite(Number(split.partialShare));

    let fullCount, partialCount, partialShare, partialScale;
    if (contractPartial) {
        fullCount = clampInt(split.full ?? split.fullCopies, 0, MAX_SCATTER_CHILDREN);
        const rawPartial = clampInt(split.partialCount ?? split.half ?? 0, 0, 2);
        partialShare = Math.max(0, Math.min(0.8, _n(split.partialShare)));
        partialCount = partialShare > 0 ? rawPartial : 0;
        partialScale = _n(split.partialScale) > 0 ? _n(split.partialScale) : (0.56 + 0.34 * partialShare);
    } else {
        fullCount = Math.min(MAX_SCATTER_CHILDREN, Math.floor(lv / 5));
        const partialLayers = lv % 5;
        partialShare = Math.round(partialLayers * 20) / 100;
        partialCount = partialLayers > 0 ? 1 : 0;
        partialScale = partialCount ? Math.round((0.56 + 0.34 * partialShare) * 1000) / 1000 : 0;
    }

    const physicalCopies = Math.min(MAX_SCATTER_CHILDREN, fullCount + partialCount);
    // 超过 50 层（旧存档）的层数不再画卡片，只留浓缩元数据（新盘不会出现）
    const overflow = Math.max(0, rawLv - MAX_ATTR_LAYERS);
    const condensedRank = clampInt(opts?.condensedRank, 0, 4);
    const overflowMult = Math.round((1 + 0.35 * Math.log1p(overflow / 6)) * 100) / 100;
    const condensedMult = overflowMult;
    const toDeg = (rad) => Math.round((rad * 180) / Math.PI * 10) / 10;

    const formation = [];

    // 两层为左右各一枚 20% 副弹，其他余数仍是正后方的单枚。
    for (let i = 0; i < partialCount; i++) {
        const dx = partialCount === 1 ? 0 : (i === 0 ? -1 : 1) * r * 0.85 * angleMult;
        const dy = r * 0.96;
        formation.push({
            role: 'partial',
            dmgShare: partialShare,
            scale: partialScale,
            dx,
            dy,
            z: 0,
            ring: false,
            fanDeg: toDeg(Math.atan2(dx, -dy)),
        });
    }

    // ── full（1.0 伤害）：双环对称扇面，内环 6 枚（±0°..±50°）+ 外环 4 枚（±20°/±40°） ──
    // 偶数左右成对；奇数多出的一枚居中前压（仍是 full 档，无环）
    const fullSlots = [];
    if (fullCount % 2 === 1) fullSlots.push({ side: 0, tier: 1 });
    for (let tier = 1; fullSlots.length < fullCount; tier++) {
        fullSlots.push({ side: 1, tier });
        if (fullSlots.length < fullCount) fullSlots.push({ side: -1, tier });
    }
    for (const slot of fullSlots) {
        // tier 1..5 逐环外推：近侧位 → 宽扇面 → 外环远位（横向与纵向同步放大）
        const lateral = r * (0.98 + 0.19 * (slot.tier - 1)) * angleMult;
        const forward = slot.side === 0
            ? r * (0.92 + 0.22 * (slot.tier - 1))
            : r * (0.30 + 0.28 * (slot.tier - 1));
        const dx = slot.side * lateral;
        const dy = -forward;
        formation.push({
            role: 'full',
            dmgShare: 1.0,
            scale: 0.90,
            dx,
            dy,
            z: 1,
            ring: false,
            fanDeg: toDeg(Math.atan2(dx, -dy)),
        });
    }

    // ── main：权重 1.0，居中，z 最高（最后绘制），全阵型唯一带稀有度环 ──
    formation.push({
        role: 'main',
        dmgShare: 1.0,
        scale: 1.0,
        dx: 0,
        dy: 0,
        z: 2,
        ring: true,
        fanDeg: 0,
    });

    // 按 z 升序（drawing order）：partial → full → main
    formation.sort((a, b) => a.z - b.z);
    formation.isOverdriven = overflow > 0;
    formation.overflow = overflow;
    formation.overflowMult = overflowMult;
    formation.condensedRank = condensedRank;
    formation.condensedRankMult = CONDENSED_MULTS[condensedRank] || 1;
    formation.damageMult = overflowMult;
    formation.condensedMult = condensedMult;
    formation.physicalCopies = physicalCopies;
    formation.maxCopies = MAX_SCATTER_CHILDREN;
    formation.totalShots = physicalCopies + 1;
    formation.scatterLevel = lv;
    formation.partialShare = partialShare;
    formation.partialScale = partialScale;
    formation.fullCopies = fullCount;
    formation.tier = clampInt(opts?.tier, 0, 5) || getMasteryTier(lv, 0);
    formation.affixLevel = clampInt(opts?.affixLevel, 0, 4);
    return formation;
}


/**
 * 兼容壳：保留旧 `getScatterStackOffsets(level, radius)` 导出与 u/v 轴序语义。
 * u = 前向（屏幕上为正），v = 右侧横向（屏幕右为正），scale = 视觉缩放。
 * 旧消费者（src/pixel/ammo_token.js、src/pixel/emplacement_metal.js）与历史单测不受影响。
 */
export function getScatterStackOffsets(scatterLevel = 0, radius = 8) {
    return getScatterFormation(scatterLevel, radius).map((entry) => ({
        u: -entry.dy,
        v: entry.dx,
        scale: entry.scale,
        role: entry.role,
        z: entry.z,
        ring: entry.ring,
        dmgShare: entry.dmgShare,
    }));
}

/**
 * [Ver 17.1] 散射超额（>8 副弹）时不再画出溢出卡片：主弹外圈浓缩金环 + 高压编队徽记，
 * 溢出层数以 `formation.condensedMult` 明码读给玩家（如 100 层 → ×1.95）。
 */
// @perf-impact: 只在实叠 35 层后绘制编队刻度，单环、无模糊，满阶也不超出 1.35r。
function drawScatterOverdriveSeal(ctx, x, y, r, formation, p, opts = {}) {
    const vfx = p.vfxTiers.scatter;
    if (vfx.tier < 4 || opts.showRarityRing === false) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha *= vfx.intensity * 0.65;
    ctx.strokeStyle = MARBLE_VISUAL_PALETTE.scatter.rim;
    ctx.lineWidth = Math.max(0.7, r * 0.07);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    const ticks = formation.fullCopies;
    for (let i = 0; i < ticks; i++) {
        ctx.rotate(Math.PI * 2 / ticks);
        ctx.fillStyle = MARBLE_VISUAL_PALETTE.scatter.lit;
        ctx.fillRect(-0.5, -r * 1.24, 1, Math.max(1, r * 0.12));
    }
    ctx.restore();
}

/**
 * [Ver 17.0 B1] 一次性绘制整支散射编队（唯一数据源 getScatterFormation）。
 * 按 z 升序绘制 → 主弹最后画、压在最上层；仅 main 带稀有度环；副弹 recipe 置 scatter: 0 防嵌套叠环。
 * 非散射配方自动退化为单弹绘制，调用方可无脑替换 drawCompositeAmmo。
 */
export function drawScatterFormation(ctx, recipe, opts = {}) {
    const p = extractCompositeProfile(recipe);
    const { radius = 8 } = opts;
    const r = Math.max(3, Number(radius) || 8);
    if (!(p.scatter > 0)) {
        drawCompositeAmmo(ctx, recipe, {
            ...opts,
            expandScatter: false,
            showRarityRing: opts.showRarityRing !== false,
        });
        return;
    }
    const formation = getScatterFormation(p.scatter, r, {
        angleMult: opts.angleMult,
        condensedRank: p.vfxTiers.scatter.condensedRank,
        affixLevel: clampInt(recipe?._refinementMastery?.scatter?.level, 0, 4),
        tier: p.vfxTiers.scatter.tier,
    });
    const baseX = Number(opts.x) || 0;
    const baseY = Number(opts.y) || 0;
    drawScatterOverdriveSeal(ctx, baseX, baseY, r, formation, p, opts);
    for (const entry of formation) {
        const isMain = entry.role === 'main';
        const subRecipe = isMain
            ? recipe
            : {
                ...recipe,
                scatter: 0,
                isScatterChild: true,
                _scatterRole: entry.role,
                _scatterInheritRatio: entry.dmgShare,
            };
        drawCompositeAmmo(ctx, subRecipe, {
            ...opts,
            x: baseX + entry.dx,
            y: baseY + entry.dy,
            radius: Math.max(3.2, r * entry.scale),
            expandScatter: false,
            inScatterFormation: true,
            showRarityRing: entry.ring === true && opts.showRarityRing !== false,
        });
    }
}
