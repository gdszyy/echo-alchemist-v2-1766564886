/**
 * src/render/composite_ammo_visuals.js — [v11.0-M3] 10 大属性复合分层弹珠/子弹视觉渲染引擎
 *
 * 严格遵循用户定义的视觉语义规则（单一眼神可识别所有属性叠加）：
 *  1. 伤害加强（damage）：纯红（#ef4444）内部发光红裂纹，层数越高裂纹越密、红芒越盛；
 *  2. 穿透（pierce）：紫色（#a855f7）锐利箭头/矛尖形态；
 *  3. 反弹（bounce）：粉色（#f472b6）；若与穿透共存，保持穿透箭头形态，填色为「底粉 → 顶紫」纵向渐变；
 *  4. 闪电（lightning）：黄色（#facc15）动态外绕电弧；
 *  5. 火焰（pyro）：跃动橙红火舌与火星粒子；
 *  6. 冰霜（cryo）：环绕寒冰晶棱片与霜雾；
 *  7. 剧毒（venom）：荧光毒绿（#4ade80）外描边；
 *  8. 回响（echo）：向外扩散半透明虚影 + 尾部淡烟雾 + 迸溅火星子；
 *  9. 散射（scatter）：本体不改色不变形，炮台弹膛与供弹轨内按散射层数呈现多枚弹体堆叠编队；
 * 10. 激光（laser）：整体激光辉光滤镜；无箭头/弹环形态，而是纯高能激光光球，内部按反弹(粉)/穿透(紫)比例动态渐变。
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
    pyroHot: '#fde047',
    cryo: '#67e8f9',
    cryoCore: '#ecfeff',
    venom: '#4ade80',       // 毒绿描边
    echo: '#cbd5e1',
    scatter: '#d97706',     // 暖古铜（仅用于炮台托架/标签，不覆盖子弹本体色）
    laser: '#38bdf8',
    ink: '#0c101b',
});

export function extractCompositeProfile(recipe = {}) {
    const r = recipe || {};
    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const totalDmg = Math.max(0, Number(r.damage) || 0);
    const damageBonus = Math.max(0, totalDmg - baseDmg);
    const isDamageMarble = r._marbleType === 'damage' || r.type === 'damage';
    return {
        damageLevel: damageBonus + (isDamageMarble && damageBonus === 0 ? 1 : 0),
        pierce: Math.max(0, Math.floor(Number(r.pierce) || (r._marbleType === 'pierce' ? 1 : 0))),
        bounce: Math.max(0, Math.floor(Number(r.bounce) || (r._marbleType === 'bounce' ? 1 : 0))),
        lightning: Math.max(0, Math.floor(Number(r.lightning) || (r._marbleType === 'lightning' ? 1 : 0))),
        pyro: Math.max(0, Math.floor(Number(r.pyro) || (r._marbleType === 'pyro' ? 1 : 0))),
        cryo: Math.max(0, Math.floor(Number(r.cryo) || (r._marbleType === 'cryo' ? 1 : 0))),
        venom: Math.max(0, Math.floor(Number(r.venom) || (r._marbleType === 'venom' ? 1 : 0))),
        echo: Math.max(0, Math.floor(Number(r.echo) || (r._marbleType === 'echo' ? 1 : 0))),
        scatter: Math.max(0, Math.floor(Number(r.scatter) || (r._marbleType === 'scatter' ? 1 : 0))),
        isLaser: !!(r.isLaser || (Number(r.laser) || 0) > 0 || r._marbleType === 'laser'),
    };
}

/**
 * 构建主体路径：
 * - Laser -> 纯光球（绝不做箭头）
 * - Pierce (非激光) -> 沿 +X 朝向的锐利矛尖箭头（外部已旋转至 angle）
 * - 其他 -> 圆润弹珠球体
 */
function traceBodyPath(ctx, r, isArrow) {
    ctx.beginPath();
    if (isArrow) {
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
 * 内部纯红发光裂纹（伤害加强越多，裂纹分支越密集、红光越强）
 */
function drawDamageFissures(ctx, r, level, isArrow) {
    if (level <= 0) return;
    const strength = Math.min(1, 0.35 + level * 0.14);
    const branches = Math.min(6, 2 + Math.floor(level / 2));

    ctx.save();
    traceBodyPath(ctx, r, isArrow);
    ctx.clip();

    // 内核红芒外溢
    const coreGlow = ctx.createRadialGradient(0, 0, 0.5, 0, 0, r * 1.05);
    coreGlow.addColorStop(0, `rgba(255, 68, 68, ${(0.52 + strength * 0.36).toFixed(2)})`);
    coreGlow.addColorStop(0.55, `rgba(239, 68, 68, ${(0.24 + strength * 0.24).toFixed(2)})`);
    coreGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = coreGlow;
    ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);

    // 锯齿状纯红能量裂纹
    ctx.strokeStyle = COMPOSITE_COLORS.damage;
    ctx.shadowColor = '#ff2a2a';
    ctx.shadowBlur = Math.max(2, r * 0.45);
    ctx.lineWidth = Math.max(1.0, Math.min(2.0, r * 0.14 + level * 0.06));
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
    const isArrow = !p.isLaser && p.pierce > 0;
    const t = animated ? time : 0.42;

    ctx.save();
    ctx.translate(x, y);

    // ── Layer 0: 回响（Echo）— 向外扩散虚影 + 尾部淡烟雾 + 迸溅火星子 ──
    if (p.echo > 0) {
        const ghostPhase = animated ? (t * 2.2) % 1 : 0.35;
        for (let g = 0; g < 2; g++) {
            const ph = (ghostPhase + g * 0.5) % 1;
            const sc = 1.08 + ph * (0.42 + Math.min(0.25, p.echo * 0.06));
            const alpha = (1 - ph) * 0.34;
            ctx.save();
            ctx.rotate(angle);
            ctx.scale(sc, sc);
            ctx.globalAlpha *= alpha;
            traceBodyPath(ctx, r, isArrow);
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1.3;
            ctx.stroke();
            ctx.restore();
        }
        // 尾部淡烟雾 + 火星子
        const tailDirX = -Math.cos(angle);
        const tailDirY = -Math.sin(angle);
        const perpX = -tailDirY;
        const perpY = tailDirX;
        const puffs = Math.min(4, 2 + Math.floor(p.echo / 2));
        for (let k = 0; k < puffs; k++) {
            const d = r * (0.9 + k * 0.42);
            const sway = Math.sin(t * 7 + k * 1.9) * r * 0.25;
            const sx = tailDirX * d + perpX * sway;
            const sy = tailDirY * d + perpY * sway;
            ctx.fillStyle = `rgba(203, 213, 225, ${(0.34 - k * 0.06).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, Math.max(1.4, r * (0.34 - k * 0.05)), 0, Math.PI * 2);
            ctx.fill();
            // 回响火星子
            ctx.fillStyle = k % 2 === 0 ? '#fde047' : '#fb923c';
            ctx.fillRect(
                Math.round(sx + perpX * (k % 2 === 0 ? 3 : -3)),
                Math.round(sy + perpY * (k % 2 === 0 ? 3 : -3)),
                1.6, 1.6
            );
        }
    }

    // ── Layer 1: 激光（Laser）全局激光发光滤镜 ──
    if (p.isLaser) {
        const bloom = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.95);
        const laserTint = (p.bounce > p.pierce)
            ? 'rgba(244, 114, 182, 0.44)'
            : (p.pierce > p.bounce ? 'rgba(168, 85, 247, 0.44)' : 'rgba(56, 189, 248, 0.46)');
        bloom.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
        bloom.addColorStop(0.45, laserTint);
        bloom.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.95, 0, Math.PI * 2);
        ctx.fill();
    }

    // ── Layer 2: 旋转主体形态与色彩渐变（穿透紫箭头 / 反弹粉 / 穿+反底粉顶紫 / 激光粉紫比例光球） ──
    ctx.save();
    ctx.rotate(angle);
    traceBodyPath(ctx, r, isArrow);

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
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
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
        ctx.strokeStyle = 'rgba(255, 241, 242, 0.65)';
        ctx.lineWidth = Math.max(0.8, r * 0.12);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
        ctx.stroke();
    } else {
        // 纯净/基础金属球体（不干扰红裂纹、火舌、冰晶、黄电弧）
        const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.1, 0, 0, r);
        grad.addColorStop(0, '#f8fafc');
        grad.addColorStop(0.55, '#94a3b8');
        grad.addColorStop(1, '#334155');
        ctx.fillStyle = grad;
        ctx.fill();
    }

    // ── Layer 3: 伤害加强（Damage）— 纯红裂纹与内核红芒 ──
    drawDamageFissures(ctx, r, p.damageLevel, isArrow);

    // ── Layer 4: 剧毒（Venom）— 毒绿外描边（无毒则 INK 锐利黑边） ──
    traceBodyPath(ctx, r, isArrow);
    if (p.venom > 0) {
        ctx.save();
        ctx.strokeStyle = COMPOSITE_COLORS.venom;
        ctx.shadowColor = '#22c55e';
        ctx.shadowBlur = Math.max(3, r * 0.55);
        ctx.lineWidth = Math.min(3.0, 1.45 + p.venom * 0.32);
        ctx.stroke();
        ctx.restore();
    } else {
        ctx.strokeStyle = p.isLaser ? '#e0f2fe' : COMPOSITE_COLORS.ink;
        ctx.lineWidth = Math.max(1.0, r * 0.15);
        ctx.stroke();
    }

    // 球体左上高光点
    if (!isArrow) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(-r * 0.32, -r * 0.32, Math.max(1.1, r * 0.19), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore(); // 结束 angle 旋转

    // ── Layer 5A: 火焰（Pyro）— 跃动橙红火舌与余烬 ──
    if (p.pyro > 0) {
        const flames = Math.min(6, 2 + p.pyro);
        for (let i = 0; i < flames; i++) {
            const a = angle + Math.PI + ((i - (flames - 1) / 2) * 0.42) + Math.sin(t * 14 + i * 2.1) * 0.15;
            const len = r * (0.65 + Math.min(0.65, p.pyro * 0.14)) * (0.82 + 0.25 * Math.sin(t * 18 + i));
            const fx = Math.cos(a) * (r * 0.85);
            const fy = Math.sin(a) * (r * 0.85);
            const tx = Math.cos(a) * (r + len);
            const ty = Math.sin(a) * (r + len);
            const px = -Math.sin(a) * (r * 0.24);
            const py = Math.cos(a) * (r * 0.24);
            ctx.fillStyle = i % 2 === 0 ? COMPOSITE_COLORS.pyro : '#ef4444';
            ctx.beginPath();
            ctx.moveTo(fx + px, fy + py);
            ctx.lineTo(tx, ty);
            ctx.lineTo(fx - px, fy - py);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = COMPOSITE_COLORS.pyroHot;
            ctx.beginPath();
            ctx.arc((fx + tx) * 0.5, (fy + ty) * 0.5, Math.max(1, r * 0.14), 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // ── Layer 5B: 冰霜（Cryo）— 环绕旋转冰晶棱片 ──
    if (p.cryo > 0) {
        const shards = Math.min(6, 2 + p.cryo);
        const orbitR = r * 1.18;
        for (let i = 0; i < shards; i++) {
            const a = (i * Math.PI * 2) / shards + t * 2.4;
            const cx = Math.cos(a) * orbitR;
            const cy = Math.sin(a) * orbitR;
            const sr = Math.max(2.0, r * 0.30);
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(a + Math.PI / 4);
            ctx.fillStyle = COMPOSITE_COLORS.cryo;
            ctx.strokeStyle = COMPOSITE_COLORS.cryoCore;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(0, -sr);
            ctx.lineTo(sr * 0.58, 0);
            ctx.lineTo(0, sr);
            ctx.lineTo(-sr * 0.58, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    }

    // ── Layer 6: 闪电（Lightning）— 黄色外绕跳动电弧 ──
    if (p.lightning > 0) {
        const bolts = Math.min(4, 1 + Math.ceil(p.lightning * 0.7));
        ctx.save();
        ctx.strokeStyle = COMPOSITE_COLORS.lightning;
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = 4;
        ctx.lineWidth = Math.max(1.0, Math.min(1.8, r * 0.14));
        for (let b = 0; b < bolts; b++) {
            const startA = (b * Math.PI * 2) / bolts + Math.floor(t * 12) * 0.7;
            const arcSpan = 1.15;
            const arcR = r * 1.16;
            ctx.beginPath();
            for (let s = 0; s <= 4; s++) {
                const a = startA + (arcSpan * s) / 4;
                const jag = s === 0 || s === 4 ? 0 : (((s + b + Math.floor(t * 16)) % 2 === 0 ? 1 : -1) * r * 0.24);
                const px = Math.cos(a) * (arcR + jag);
                const py = Math.sin(a) * (arcR + jag);
                if (s === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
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
