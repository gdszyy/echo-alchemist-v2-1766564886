/**
 * src/render/composite_ammo_visuals.js — [v13.0] 复合分层弹珠/子弹视觉渲染引擎（二次深度打磨版）
 *
 * 严格遵循单一眼神直觉语义（强弹一眼帅气、白胚朴素清晰）：
 *  1. 伤害加强（damage）：纯红（#ef4444）内部发光红裂纹，层数越高裂纹越密、红芒越盛；
 *  2. 穿透（pierce）：紫色（#a855f7）锐利箭头/矛尖形态；
 *  3. 反弹（bounce）：粉色（#f472b6）；与穿透共存时保持穿透箭头形态，底粉 → 顶紫纵向渐变；
 *  4. 闪电（lightning）：黄色（#facc15）动态外绕跳动电弧 + 亮白芯；
 *  5. 火焰（pyro）：双层跃动焰心（外赤橙、内明黄白芯）+ 飘浮余烬火星；
 *  6. 冰霜（cryo）：六角雪晶星冠 + 内部冰裂折光核心 + 旋转棱镜冰锥 + 淡青霜雾晕；
 *  7. 剧毒（venom）：荧光毒绿（#4ade80）外描边；
 *  8. 回响（echo）：多层扩散虚影 + 尾部淡烟雾 + 迸溅火星子；
 *  9. 散射（scatter）：本体不改色不变形，靠多枚弹体堆叠编队呈现散射层数；
 * 10. 激光（laser）：纯高能激光光球 + 粉/紫比例渐变 + 全局辉光（绝不做箭头）；
 * 11. 爆破（explosive）：脉冲赤金警示环 + 高压熔岩裂核；
 * 12. 超载（overcharge）：高压蓝白电浆环 + 频闪星芒核；
 * 13. 疾风（wind）：青翠双螺旋涡流 + 切风弧刃；
 * 14. 飞剑（flying_sword）：寒芒剑形轮廓 + 青白游离小剑影绕核；
 * 15. 七彩棱镜（rainbow）：虹彩棱镜光环 + 晶面微闪。
 */
import { CONFIG } from '../config.js';

export const COMPOSITE_COLORS = Object.freeze({
    damage: '#ef4444',      // 纯红
    damageGlow: '#ff5252',
    pierce: '#a855f7',      // 紫色
    pierceLight: '#d8b4fe',
    bounce: '#f472b6',      // 粉色
    bounceLight: '#fbcfe8',
    lightning: '#facc15',   // 黄色
    lightningCore: '#fef9c3',
    pyro: '#fb923c',
    pyroDeep: '#dc2626',
    pyroHot: '#fde047',
    pyroCore: '#fef9c3',
    cryo: '#67e8f9',
    cryoDeep: '#0891b2',
    cryoFrost: '#a5f3fc',
    cryoCore: '#ecfeff',
    venom: '#4ade80',       // 毒绿描边
    echo: '#cbd5e1',
    scatter: '#f59e0b',     // 暖琥珀橙（散射标签与编队标识）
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
    ink: '#0c101b',
});

function _refineRank(recipe, key) {
    const entry = recipe?._refine?.forms?.[key];
    if (!entry) return 0;
    const raw = typeof entry === 'number' ? entry : entry.rank;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(3, Math.floor(n)) : 0;
}

export function extractCompositeProfile(recipe = {}) {
    const r = recipe || {};
    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const totalDmg = Math.max(0, Number(r.damage) || 0);
    const damageBonus = Math.max(0, totalDmg - baseDmg);
    const isDamageMarble = r._marbleType === 'damage' || r.type === 'damage';

    const damageLevel = damageBonus + (isDamageMarble && damageBonus === 0 ? 1 : 0);
    const pierce = Math.max(0, Math.floor(Number(r.pierce) || (r._marbleType === 'pierce' ? 1 : 0)));
    const bounce = Math.max(0, Math.floor(Number(r.bounce) || (r._marbleType === 'bounce' ? 1 : 0)));
    const lightning = Math.max(0, Math.floor(Number(r.lightning) || (r._marbleType === 'lightning' ? 1 : 0)));
    const pyro = Math.max(0, Math.floor(Number(r.pyro) || (r._marbleType === 'pyro' ? 1 : 0)));
    const cryo = Math.max(0, Math.floor(Number(r.cryo) || (r._marbleType === 'cryo' ? 1 : 0)));
    const venom = Math.max(0, Math.floor(Number(r.venom) || (r._marbleType === 'venom' ? 1 : 0)));
    const echo = Math.max(0, Math.floor(Number(r.echo) || (r._marbleType === 'echo' ? 1 : 0)));
    const scatter = Math.max(0, Math.floor(Number(r.scatter) || (r._marbleType === 'scatter' ? 1 : 0)));
    const isLaser = !!(r.isLaser || (Number(r.laser) || 0) > 0 || r._marbleType === 'laser');
    const explosive = Math.max(0, Math.floor(
        Number(r.explosive) || (r.explosive === true || r._marbleType === 'explosive' || r.type === 'explosive' ? 1 : 0)
    ));
    const overcharge = Math.max(0, Math.floor(
        Number(r.overcharge) || (r._marbleType === 'overcharge' || r.type === 'overcharge' ? 1 : 0)
    ));
    const wind = Math.max(0, Math.floor(
        Number(r.wind) || (r.wind === true || r._marbleType === 'wind' || r.type === 'wind' ? 1 : 0)
    ));
    const flyingSword = Math.max(0, Math.floor(
        Number(r.flying_sword) || ((r.type === 'flying_sword' || r._marbleType === 'flying_sword' || r._replaceWithSonSword) ? 1 : 0)
    ));
    const rainbow = !!(r.rainbow || r._prismRefined || r.type === 'rainbow' || r._marbleType === 'rainbow');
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
        ctx.moveTo(r * 1.24, 0);
        ctx.lineTo(-r * 0.25, -r * 0.88);
        ctx.lineTo(-r * 0.96, -r * 0.56);
        ctx.lineTo(-r * 0.62, 0);
        ctx.lineTo(-r * 0.96, r * 0.56);
        ctx.lineTo(-r * 0.25, r * 0.88);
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
function drawDamageFissures(ctx, r, level, shapeMode) {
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
    ctx.shadowBlur = Math.max(2, r * 0.45);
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
function drawCryoSnowflakeAndShards(ctx, r, cryoLevel, t) {
    // 1. 六角雪晶星冠（带分叉晶羽，缓慢自转）
    const crownSpin = t * 0.65;
    const armLen = r * (1.18 + Math.min(0.22, cryoLevel * 0.035));
    const barbPos = armLen * 0.66;
    const barbLen = Math.max(1.8, r * 0.26);

    ctx.save();
    ctx.rotate(crownSpin);
    ctx.strokeStyle = COMPOSITE_COLORS.cryoCore;
    ctx.shadowColor = COMPOSITE_COLORS.cryo;
    ctx.shadowBlur = Math.max(2.5, r * 0.42);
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
function drawWindVortex(ctx, r, windLevel, t, refineRank = 0) {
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
        ctx.shadowBlur = Math.min(6, Math.max(2.5, r * (0.36 + rank * 0.08)));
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
function drawFlyingSwordPhantoms(ctx, r, swordLevel, t, refineRank = 0) {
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
        ctx.shadowBlur = Math.min(6, Math.max(2.5, r * (0.34 + rank * 0.08)));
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
function drawRefinedClusterMeteors(ctx, r, rank, t) {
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
        ctx.shadowBlur = Math.min(5, Math.max(2, r * 0.3));
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(1.3, r * (0.12 + rank * 0.025)), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/**
 * [Ver 13.1] 熔核（solar）— 熔岩热晕 + 日珥跃动火环（随 rank 1/2/3 递升）
 */
function drawRefinedSolarCorona(ctx, r, rank, t) {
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
    ctx.shadowBlur = Math.min(5, Math.max(2, r * 0.35));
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
function drawRefinedPermafrostCrown(ctx, r, rank, t) {
    if (rank <= 0) return;
    ctx.save();
    ctx.rotate(-t * (0.7 + rank * 0.2));
    const hexR = r * (1.28 + rank * 0.07);
    ctx.strokeStyle = rank >= 3 ? COMPOSITE_COLORS.permafrostCore : COMPOSITE_COLORS.permafrost;
    ctx.shadowColor = COMPOSITE_COLORS.permafrostDeep;
    ctx.shadowBlur = Math.min(5, Math.max(2, r * 0.32));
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
function drawRefinedTeslaCoilRing(ctx, r, rank, t) {
    if (rank <= 0) return;
    ctx.save();
    const ringR = r * (1.28 + rank * 0.06);
    ctx.strokeStyle = COMPOSITE_COLORS.tesla;
    ctx.shadowColor = COMPOSITE_COLORS.teslaArc;
    ctx.shadowBlur = Math.min(5, Math.max(2, r * 0.36));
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
function drawRefinedPlagueSporeRing(ctx, r, rank, t) {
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
        ctx.shadowBlur = Math.min(5, Math.max(2, r * 0.32));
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
function drawRefinedPrismRing(ctx, r, rank, t) {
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
        ctx.shadowBlur = Math.min(5, Math.max(2, r * 0.32));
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
 * 在给定 2D Context 上绘制单枚复合分层弹珠/子弹（支持实时动态战斗帧 & 静态离屏图标）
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
    const r = Math.max(3, radius);
    const shapeMode = p.isLaser ? 'orb' : (p.flyingSword > 0 ? 'sword' : (p.pierce > 0 ? 'arrow' : 'orb'));
    const isArrow = shapeMode === 'arrow';
    const t = animated ? time : 0.42;

    ctx.save();
    ctx.translate(x, y);

    // ── Layer -1: 超凡尊金基底徽环 + 棱镜虹环 & 高阶强弹威压底晕（白胚严格不画，保持朴素清晰） ──
    const rf = p.refinedForms || {};
    if (rf.solar > 0) {
        drawRefinedSolarCorona(ctx, r, rf.solar, t);
    }
    if (p.maxRefineRank > 0) {
        drawRefinedGoldCrest(ctx, r, p.maxRefineRank, t);
    }
    if (rf.prism > 0) {
        drawRefinedPrismRing(ctx, r, rf.prism, t);
    } else if (p.rainbow) {
        const hues = ['#f472b6', '#fb923c', '#fde047', '#4ade80', '#38bdf8', '#a855f7'];
        ctx.save();
        ctx.rotate(t * 1.6);
        const prismR = r * 1.38;
        ctx.lineWidth = Math.max(1.4, r * 0.16);
        for (let i = 0; i < hues.length; i++) {
            const a0 = (i * Math.PI * 2) / hues.length;
            const a1 = a0 + (Math.PI * 2) / hues.length + 0.08;
            ctx.strokeStyle = hues[i];
            ctx.shadowColor = hues[i];
            ctx.shadowBlur = Math.max(2, r * 0.35);
            ctx.beginPath();
            ctx.arc(0, 0, prismR, a0, a1);
            ctx.stroke();
        }
        ctx.restore();
    } else if (p.powerScore >= 7) {
        const auraR = r * (1.42 + Math.min(0.28, (p.powerScore - 7) * 0.025));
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
        const ringCount = p.echo >= 2 ? 3 : 2;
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
        const puffs = Math.min(5, 2 + Math.floor(p.echo * 0.7));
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

    // ── Layer 1A: 冰霜（Cryo）淡青霜雾呼吸晕 ──
    if (p.cryo > 0) {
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

    // ── Layer 1B: 激光（Laser）全局激光发光滤镜 ──
    if (p.isLaser) {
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
        ctx.shadowBlur = Math.max(3, r * 0.45);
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

    // ── Layer 1D: 超载（Overcharge）高压蓝白电浆环 ──
    if (p.overcharge > 0) {
        const plasmaR = r * (1.26 + 0.05 * Math.sin(t * 16));
        ctx.save();
        ctx.strokeStyle = COMPOSITE_COLORS.overcharge;
        ctx.shadowColor = COMPOSITE_COLORS.overchargePlasma;
        ctx.shadowBlur = Math.max(4, r * 0.55);
        ctx.lineWidth = Math.max(1.4, r * 0.15);
        ctx.beginPath();
        ctx.arc(0, 0, plasmaR, 0, Math.PI * 2);
        ctx.stroke();
        // 高压内白电浆细线
        ctx.strokeStyle = COMPOSITE_COLORS.overchargeCore;
        ctx.lineWidth = Math.max(0.75, r * 0.075);
        ctx.beginPath();
        ctx.arc(0, 0, plasmaR, 0, Math.PI * 2);
        ctx.stroke();
        // 4 个电浆节点
        const nodes = 4;
        for (let n = 0; n < nodes; n++) {
            const na = (n * Math.PI * 2) / nodes - t * 3.2;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(Math.cos(na) * plasmaR, Math.sin(na) * plasmaR, Math.max(1.1, r * 0.13), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // ── Layer 2: 旋转主体形态与色彩渐变 ──
    ctx.save();
    ctx.rotate(angle);
    traceBodyPath(ctx, r, shapeMode);

    if (p.isLaser) {
        // 激光纯光球：内部按反弹(粉) 与 穿透(紫) 比例渐变
        const totalBP = p.bounce + p.pierce;
        const grad = ctx.createLinearGradient(-r, 0, r, 0);
        if (totalBP > 0) {
            const pinkRatio = Math.max(0.15, Math.min(0.85, p.bounce / totalBP));
            if (p.bounce > 0 && p.pierce > 0) {
                grad.addColorStop(0, COMPOSITE_COLORS.bounce);
                grad.addColorStop(pinkRatio, '#f0abfc');
                grad.addColorStop(1, COMPOSITE_COLORS.pierce);
            } else if (p.bounce > 0) {
                grad.addColorStop(0, '#be185d');
                grad.addColorStop(0.55, COMPOSITE_COLORS.bounce);
                grad.addColorStop(1, '#ffffff');
            } else {
                grad.addColorStop(0, '#6b21a8');
                grad.addColorStop(0.55, COMPOSITE_COLORS.pierce);
                grad.addColorStop(1, '#ffffff');
            }
        } else {
            grad.addColorStop(0, '#0284c7');
            grad.addColorStop(0.55, '#38bdf8');
            grad.addColorStop(1, '#f0f9ff');
        }
        ctx.fillStyle = grad;
        ctx.fill();
        // 激光高能核心白斑
        const core = ctx.createRadialGradient(0, 0, 0.5, 0, 0, r * 0.65);
        core.addColorStop(0, 'rgba(255,255,255,0.92)');
        core.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = core;
        ctx.fill();
    } else if (shapeMode === 'sword') {
        // 飞剑剑形轮廓：寒芒青银剑刃渐变 + 中央血槽寒光脊线
        const grad = ctx.createLinearGradient(-r * 1.1, 0, r * 1.4, 0);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.28, '#0284c7');
        grad.addColorStop(0.68, COMPOSITE_COLORS.flyingSword);
        grad.addColorStop(1, COMPOSITE_COLORS.flyingSwordEdge);
        ctx.fillStyle = grad;
        ctx.fill();
        // 寒芒剑脊
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(0.9, r * 0.11);
        ctx.beginPath();
        ctx.moveTo(-r * 0.32, 0);
        ctx.lineTo(r * 1.24, 0);
        ctx.stroke();
        // 剑格金青微饰
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(0.8, r * 0.09);
        ctx.beginPath();
        ctx.moveTo(-r * 0.36, -r * 0.64);
        ctx.lineTo(-r * 0.36, r * 0.64);
        ctx.stroke();
    } else if (isArrow) {
        // 穿透箭头：有反弹则「底粉 → 顶紫」纵向渐变，纯穿透则为紫箭头
        const grad = ctx.createLinearGradient(-r, 0, r * 1.2, 0);
        if (p.bounce > 0) {
            grad.addColorStop(0, COMPOSITE_COLORS.bounce);      // 尾部/底部：粉色（反弹）
            grad.addColorStop(0.45, '#d946ef');
            grad.addColorStop(1, COMPOSITE_COLORS.pierce);      // 尖端/顶部：紫色（穿透）
        } else {
            grad.addColorStop(0, '#581c87');
            grad.addColorStop(0.55, COMPOSITE_COLORS.pierce);
            grad.addColorStop(1, COMPOSITE_COLORS.pierceLight);
        }
        ctx.fillStyle = grad;
        ctx.fill();
        // 箭头脊线高光
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.lineWidth = Math.max(0.8, r * 0.11);
        ctx.beginPath();
        ctx.moveTo(-r * 0.45, 0);
        ctx.lineTo(r * 0.95, 0);
        ctx.stroke();
    } else if (p.bounce > 0) {
        // 纯反弹：粉色弹珠球 + 弹性高光内环
        const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
        grad.addColorStop(0, COMPOSITE_COLORS.bounceLight);
        grad.addColorStop(0.55, COMPOSITE_COLORS.bounce);
        grad.addColorStop(1, '#9d174d');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 241, 242, 0.68)';
        ctx.lineWidth = Math.max(0.8, r * 0.12);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
        ctx.stroke();
    } else if (p.wind > 0) {
        // 疾风精炼翠青核
        const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.08, 0, 0, r);
        grad.addColorStop(0, '#f0fdfa');
        grad.addColorStop(0.48, COMPOSITE_COLORS.wind);
        grad.addColorStop(1, COMPOSITE_COLORS.windDeep);
        ctx.fillStyle = grad;
        ctx.fill();
    } else if (p.cryo > 0 && p.pyro === 0 && p.explosive === 0) {
        // 纯冰霜晶核球体（剔透冰蓝折射底色）
        const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.08, 0, 0, r);
        grad.addColorStop(0, COMPOSITE_COLORS.cryoCore);
        grad.addColorStop(0.48, COMPOSITE_COLORS.cryo);
        grad.addColorStop(0.85, COMPOSITE_COLORS.cryoDeep);
        grad.addColorStop(1, '#164e63');
        ctx.fillStyle = grad;
        ctx.fill();
    } else if (p.explosive > 0) {
        // 爆破暗曜外壳（由熔岩裂核点亮）
        const grad = ctx.createRadialGradient(-r * 0.22, -r * 0.22, r * 0.1, 0, 0, r);
        grad.addColorStop(0, '#7c2d12');
        grad.addColorStop(0.6, '#292524');
        grad.addColorStop(1, '#0c0a09');
        ctx.fillStyle = grad;
        ctx.fill();
    } else if (p.pyro > 0 && p.cryo === 0) {
        // 纯火焰灼热焰核球体
        const grad = ctx.createRadialGradient(-r * 0.26, -r * 0.26, r * 0.08, 0, 0, r);
        grad.addColorStop(0, COMPOSITE_COLORS.pyroCore);
        grad.addColorStop(0.45, COMPOSITE_COLORS.pyro);
        grad.addColorStop(1, '#9a3412');
        ctx.fillStyle = grad;
        ctx.fill();
    } else {
        // 纯净/基础金属球体（朴素清晰，不抢强弹风头）
        const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.1, 0, 0, r);
        grad.addColorStop(0, '#f8fafc');
        grad.addColorStop(0.55, '#94a3b8');
        grad.addColorStop(1, '#334155');
        ctx.fillStyle = grad;
        ctx.fill();
    }

    // ── Layer 3: 内部叠加材质（冰裂折光 / 熔岩裂核 / 纯红增伤裂纹 / 超载频闪星芒） ──
    if (p.cryo > 0) drawCryoIceCore(ctx, r, p.cryo, shapeMode);
    if (p.explosive > 0) drawExplosiveLavaCore(ctx, r, p.explosive, shapeMode, t);
    drawDamageFissures(ctx, r, p.damageLevel, shapeMode);

    if (p.overcharge > 0) {
        const starR = r * (0.58 + 0.16 * Math.sin(t * 18));
        ctx.save();
        ctx.fillStyle = COMPOSITE_COLORS.overchargeCore;
        ctx.shadowColor = COMPOSITE_COLORS.overcharge;
        ctx.shadowBlur = Math.max(3, r * 0.4);
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
            const rad = k % 2 === 0 ? starR : starR * 0.28;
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

    // ── Layer 4: 剧毒（Venom）— 毒绿外描边（无毒则按形态描锐利边） ──
    traceBodyPath(ctx, r, shapeMode);
    if (p.venom > 0) {
        ctx.save();
        ctx.strokeStyle = COMPOSITE_COLORS.venom;
        ctx.shadowColor = '#22c55e';
        ctx.shadowBlur = Math.max(3, r * 0.55);
        ctx.lineWidth = Math.min(3.0, 1.45 + p.venom * 0.32);
        ctx.stroke();
        ctx.restore();
    } else {
        ctx.strokeStyle = p.isLaser ? '#e0f2fe'
            : (shapeMode === 'sword' ? '#e0f2fe' : COMPOSITE_COLORS.ink);
        ctx.lineWidth = Math.max(1.0, r * 0.14);
        ctx.stroke();
    }

    // 球体左上高光点
    if (shapeMode === 'orb') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.beginPath();
        ctx.arc(-r * 0.32, -r * 0.32, Math.max(1.1, r * 0.19), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore(); // 结束 angle 旋转

    // ── Layer 5A: 火焰（Pyro）— 双层跃动焰心 + 上浮余烬火星 ──
    if (p.pyro > 0) {
        const flames = Math.min(6, 3 + Math.floor(p.pyro * 0.6));
        for (let i = 0; i < flames; i++) {
            const a = angle + Math.PI + ((i - (flames - 1) / 2) * 0.40) + Math.sin(t * 14 + i * 2.1) * 0.16;
            const len = r * (0.72 + Math.min(0.65, p.pyro * 0.13)) * (0.84 + 0.24 * Math.sin(t * 18 + i));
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
        const embers = Math.min(5, 2 + Math.ceil(p.pyro * 0.5));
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
    if (p.cryo > 0) {
        drawCryoSnowflakeAndShards(ctx, r, p.cryo, t);
    }

    // ── Layer 5C: 疾风（Wind / _refine.forms.wind）— 青翠双螺旋涡流 + 切风弧刃 ──
    if (p.wind > 0 || rf.wind > 0) {
        drawWindVortex(ctx, r, Math.max(p.wind, rf.wind), t, rf.wind);
    }

    // ── Layer 5D: 飞剑（Flying Sword / _refine.forms.sword）— 青白游离小剑影绕核 ──
    if (p.flyingSword > 0 || rf.sword > 0) {
        drawFlyingSwordPhantoms(ctx, r, Math.max(p.flyingSword, rf.sword), t, rf.sword);
    }

    // ── Layer 5E: [Ver 13.1] 集束星雨 / 冰棺 / 磁暴 / 瘟疫 超凡阶位徽记叠加（保留原弹主体特效） ──
    if (rf.permafrost > 0) {
        drawRefinedPermafrostCrown(ctx, r, rf.permafrost, t);
    }
    if (rf.cluster > 0) {
        drawRefinedClusterMeteors(ctx, r, rf.cluster, t);
    }
    if (rf.tesla > 0) {
        drawRefinedTeslaCoilRing(ctx, r, rf.tesla, t);
    }
    if (rf.plague > 0) {
        drawRefinedPlagueSporeRing(ctx, r, rf.plague, t);
    }

    // ── Layer 6: 闪电（Lightning）— 黄色外绕跳动电弧 + 高亮白芯 ──
    if (p.lightning > 0) {
        const bolts = Math.min(4, 1 + Math.ceil(p.lightning * 0.7));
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
            ctx.shadowBlur = Math.max(3, r * 0.4);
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

    ctx.restore();
}

/**
 * 散射（Scatter）炮台/图标多弹堆叠编队偏移坐标（本体不变色不变形，靠多枚堆叠形态展示散射层数）
 */
export function getScatterStackOffsets(scatterLevel = 0, radius = 8) {
    const lv = Math.max(0, Math.floor(Number(scatterLevel) || 0));
    if (lv <= 0) return [{ u: 0, v: 0, scale: 1 }];
    if (lv === 1) {
        // 1 层散射：双联并排堆叠
        return [
            { u: -radius * 0.15, v: -radius * 0.44, scale: 0.74 },
            { u: radius * 0.15, v: radius * 0.44, scale: 0.74 },
        ];
    }
    if (lv === 2) {
        // 2 层散射：品字三角 3 枚堆叠
        return [
            { u: -radius * 0.42, v: -radius * 0.46, scale: 0.66 },
            { u: -radius * 0.42, v: radius * 0.46, scale: 0.66 },
            { u: radius * 0.42, v: 0, scale: 0.70 },
        ];
    }
    // 3 层及以上散射：4 枚菱形重炮簇叠
    return [
        { u: -radius * 0.46, v: -radius * 0.44, scale: 0.58 },
        { u: -radius * 0.46, v: radius * 0.44, scale: 0.58 },
        { u: radius * 0.28, v: -radius * 0.34, scale: 0.60 },
        { u: radius * 0.28, v: radius * 0.34, scale: 0.60 },
    ];
}
