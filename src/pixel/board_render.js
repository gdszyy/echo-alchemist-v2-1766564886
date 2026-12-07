/**
 * src/pixel/board_render.js — 像素模式的钉盘：钉子与弹珠
 *
 * 钉子：菱形石钉（slate），属性钉嵌元素色核心；粉色缓冲钉为圆形 rose；
 *       2/3 级加黄铜角点；被击中点亮（核心变亮、外缘 1px 亮框、4 帧像素接触反馈）；冷却中核心压暗。
 * 弹珠：弹珠类型色阶的像素球 + 最多 2 个最强属性的环绕像素点。
 * @module pixel/board_render
 */
import { RAMPS } from './palette.js';
import { Raster } from './raster.js';
import { ATTRIBUTE_STYLE } from './icons.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { drawMetallicMarble, resolveMarbleTier } from '../render/marble_craft_renderer.js';
import { currentPegContactQuality, drawPegContact } from './peg_contact.js';

const _cache = new Map();
function cached(key, make) {
    let c = _cache.get(key);
    if (!c) {
        c = make();
        _cache.set(key, c);
        if (_cache.size > 300) _cache.delete(_cache.keys().next().value);
    }
    return c;
}

const PEG_RAMP = {
    pink: 'rose', bounce: 'rose', damage: 'blood', cryo: 'cyan', pyro: 'fire', pierce: 'arcane',
    scatter: 'brass', wind: 'mint', flying_sword: 'cyan', resonance: 'brass', venom: 'venom', laser: 'cyan',
    lightning: 'volt', echo: 'slate', explosive: 'fire', overcharge: 'ice', matryoshka: 'rose', rainbow: 'arcane',
};

function buildPeg(type, rad, level, state) {
    const size = rad * 2 + 3;
    const r = new Raster(size, size);
    const c = rad + 1;
    const S = RAMPS.slate;
    const round = type === 'pink';
    const inside = (x, y) => (round ? x * x + y * y <= rad * rad + rad * 0.8 : Math.abs(x) + Math.abs(y) <= rad);
    const typed = type !== 'normal' && PEG_RAMP[type];
    const T = typed ? RAMPS[PEG_RAMP[type]] : null;
    for (let y = -rad; y <= rad; y++) {
        for (let x = -rad; x <= rad; x++) {
            if (!inside(x, y)) continue;
            const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
            let col;
            if (round || typed) {
                // 属性钉整颗着色：钉子类型是研磨阶段的主要信息
                const n = T.length;
                const hi = state === 'cool' ? 2 : (state === 'lit' ? n - 1 : n - 2);
                const mid = state === 'cool' ? 1 : Math.min(n - 2, Math.floor(n * 0.6));
                const lo = state === 'cool' ? 0 : Math.max(1, Math.floor(n * 0.3));
                col = (x + y) < -rad * 0.3 ? T[hi] : (x + y > rad * 0.4 ? T[lo] : T[mid]);
            } else if (edge) {
                // [v9 里程碑3] 提亮普通钉边缘与盘面高光，不再融进暗色石砖背景
                col = (x + y) < 0 ? (state === 'lit' ? '#ffffff' : (S[9] || '#e2e8f0')) : (S[5] || '#64748b');
            } else {
                col = (x + y) < 0 ? (S[8] || '#cbd5e1') : (S[6] || '#94a3b8');
            }
            r.set(c + x, c + y, col);
        }
    }
    if (!round && !typed && state !== 'cool') r.set(c - Math.max(1, rad >> 1), c - Math.max(1, rad >> 1), '#f8fafc');
    if (state === 'lit') r.set(c, c, '#ffffff');
    if (level >= 2) r.set(c, c - rad - 1 >= 0 ? c - rad : 0, RAMPS.brass[6]);
    if (level >= 3) { r.set(c - rad, c, RAMPS.brass[6]); r.set(c + rad, c, RAMPS.brass[6]); }
    r.outline();
    return r.toCanvas();
}

function toBuf(ctx, x, y) {
    const m = ctx.getTransform();
    return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f, s: Math.hypot(m.a, m.b) || 1 };
}

// @perf-impact: 每颗钉子 1 次缓存精灵 drawImage；命中事件期间只追加 1 次离散帧缓存贴图；跳过原软阴影。
/** 替代 Peg.draw（圆形钉）；返回 false 表示交给原路径（如线段障碍钉） */
export function pxDrawPeg(ctx, peg, baseRadius) {
    if (peg.shape === 'barrier') return false;
    const p = toBuf(ctx, peg.pos.x, peg.pos.y);
    const lit = peg.lit && peg.litTimer > 0;
    const rad = Math.max(4, Math.round(baseRadius * p.s * (lit ? 1.28 : 1.12)));
    const state = lit ? 'lit' : ((peg.cooldownTimer > 0 || peg.frozenTurns > 0) ? 'cool' : 'idle');
    const type = peg.type || 'normal';
    const img = cached(`peg|${type}|${rad}|${peg.level || 1}|${state}`, () => buildPeg(type, rad, peg.level || 1, state));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(p.x) - (img.width >> 1), Math.round(p.y) - (img.height >> 1));
    ctx.restore();
    if (lit && peg.lightSource === 'contact') {
        drawPegContact(ctx, peg, rad, currentPegContactQuality(), PEG_RAMP[type] || 'brass');
    }
    return true;
}

function ballSprite(rad, rampName) {
    return cached(`ball|${rad}|${rampName}`, () => {
        const size = rad * 2 + 3;
        const r = new Raster(size, size);
        const c = rad + 1;
        const R = RAMPS[rampName] || RAMPS.slate;
        const n = R.length;
        for (let y = -rad; y <= rad; y++) {
            for (let x = -rad; x <= rad; x++) {
                if (x * x + y * y > rad * rad + rad * 0.8) continue;
                let col = R[Math.min(n - 2, Math.floor(n * 0.6))];
                if (x + y < -rad * 0.4) col = R[n - 2];
                else if (x + y > rad * 0.6) col = R[Math.max(1, Math.floor(n * 0.3))];
                r.set(c + x, c + y, col);
            }
        }
        r.set(c - Math.max(1, rad >> 1), c - Math.max(1, rad >> 1), R[n - 1]);
        r.outline();
        return r.toCanvas();
    });
}

export function marbleRamp(type) {
    if (type === 'white' || !type) return 'slate';
    return (ATTRIBUTE_STYLE[type] && ATTRIBUTE_STYLE[type].ramp) || 'slate';
}

/** 绘制弹珠自身的连胜/连射蓄能光环（外圈旋转符文环 + 环绕光点 + 突破脉冲环） */
export function drawBallChargeAura(ctx, ball, bx, by, rad, nowSec = performance.now() / 1000) {
    const session = ball?.session;
    const multicastTier = Math.max(0, Math.floor(Number(session?.multicast) || 0));
    const hits = Math.max(0, Number(session?.currentHits) || 0);
    const threshold = Math.max(1, Number(session?.nextTriggerThreshold) || 6);
    const chargeRatio = Math.max(0, Math.min(1, hits / threshold));
    const absorbFlash = Math.max(0, Math.min(1.5, Number(ball?._absorbFlash) || 0));
    const burstRings = Array.isArray(ball?._chargeBurstRings) ? ball._chargeBurstRings : [];

    if (multicastTier <= 0 && chargeRatio <= 0 && absorbFlash <= 0.02 && burstRings.length === 0) return;

    ctx.save();
    ctx.translate(bx, by);

    // 1. 突破连射门槛时爆开的璀璨蓄能脉冲环
    for (let i = 0; i < burstRings.length; i++) {
        const ring = burstRings[i];
        if (!ring || ring.life <= 0) continue;
        const life = Math.max(0, Math.min(1, ring.life));
        const rOut = Math.max(rad * 1.1, ring.r || rad * 1.5);
        const col = ring.color || (ring.tier >= 3 ? '#fde047' : (ring.tier >= 2 ? '#fbbf24' : '#60a5fa'));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = life * 0.88;
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.5, 3.2 * life);
        ctx.beginPath();
        ctx.arc(0, 0, rOut, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = life * 0.65;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(0.8, 1.4 * life);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(rad * 0.9, rOut * 0.82), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    // 2. 能量吸收瞬间的受能辉光脉冲
    if (absorbFlash > 0.03) {
        const glowCol = ball?._absorbColor || '#fbbf24';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.85, absorbFlash * 0.52);
        const ag = ctx.createRadialGradient(0, 0, rad * 0.4, 0, 0, rad * (1.75 + absorbFlash * 0.55));
        ag.addColorStop(0, '#ffffff');
        ag.addColorStop(0.45, glowCol);
        ag.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(0, 0, rad * (1.75 + absorbFlash * 0.55), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // 3. 蓄能进度弧（即使在 +1 之前也清晰呈现能量正在球上积蓄）
    if (chargeRatio > 0.01 || multicastTier > 0) {
        const trackR = rad * 1.38;
        const tierGlow = multicastTier >= 3
            ? '#fde047'
            : (multicastTier === 2 ? '#fbbf24' : (multicastTier === 1 ? '#60a5fa' : '#38bdf8'));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = Math.max(1.4, rad * 0.16);
        ctx.beginPath();
        ctx.arc(0, 0, trackR, 0, Math.PI * 2);
        ctx.stroke();

        if (chargeRatio > 0.01) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = tierGlow;
            ctx.globalAlpha = 0.72 + Math.min(0.28, absorbFlash * 0.25);
            ctx.lineWidth = Math.max(1.6, rad * 0.18);
            ctx.beginPath();
            ctx.arc(0, 0, trackR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chargeRatio);
            ctx.stroke();
        }
        ctx.restore();
    }

    // 4. 随连射阶数（+1 / +2 / +3+）逐级增强的旋转符文光环与环绕蓄能光点
    if (multicastTier >= 1) {
        const clampedTier = Math.min(4, multicastTier);
        const primaryCol = multicastTier >= 3 ? '#fde047' : (multicastTier === 2 ? '#fbbf24' : '#60a5fa');
        const accentCol = multicastTier >= 3 ? '#fffbeb' : (multicastTier === 2 ? '#fef08a' : '#bae6fd');

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // 球体底层蓄能晕（随阶数变亮）
        const haloR = rad * (1.65 + clampedTier * 0.24);
        const haloG = ctx.createRadialGradient(0, 0, rad * 0.75, 0, 0, haloR);
        haloG.addColorStop(0, multicastTier >= 3 ? 'rgba(253, 224, 71, 0.42)' : (multicastTier === 2 ? 'rgba(251, 191, 36, 0.34)' : 'rgba(96, 165, 250, 0.28)'));
        haloG.addColorStop(1, 'rgba(96, 165, 250, 0)');
        ctx.fillStyle = haloG;
        ctx.beginPath();
        ctx.arc(0, 0, haloR, 0, Math.PI * 2);
        ctx.fill();

        // 外圈旋转符文光环（每层多一段弧 + 更高转速）
        const runeR1 = rad * (1.52 + (clampedTier - 1) * 0.08);
        const segCount = 2 + clampedTier;
        const rot1 = nowSec * (1.8 + clampedTier * 0.65);
        ctx.strokeStyle = primaryCol;
        ctx.lineWidth = Math.max(1.2, 1.15 + clampedTier * 0.35);
        ctx.globalAlpha = Math.min(0.96, 0.62 + clampedTier * 0.11);
        for (let s = 0; s < segCount; s++) {
            const a0 = rot1 + (s * Math.PI * 2) / segCount;
            const span = (Math.PI * 2 / segCount) * 0.56;
            ctx.beginPath();
            ctx.arc(0, 0, runeR1, a0, a0 + span);
            ctx.stroke();
        }

        // +2 及以上：反向旋转第二重外符文星环
        if (multicastTier >= 2) {
            const runeR2 = rad * (1.86 + (clampedTier - 2) * 0.14);
            const rot2 = -nowSec * (1.35 + clampedTier * 0.45);
            ctx.strokeStyle = accentCol;
            ctx.lineWidth = Math.max(1.0, 0.9 + clampedTier * 0.22);
            ctx.globalAlpha = Math.min(0.88, 0.46 + clampedTier * 0.12);
            const outerSegs = 3 + clampedTier;
            for (let s = 0; s < outerSegs; s++) {
                const a0 = rot2 + (s * Math.PI * 2) / outerSegs;
                ctx.beginPath();
                ctx.arc(0, 0, runeR2, a0, a0 + 0.42);
                ctx.stroke();
            }
        }

        // 环绕蓄能光点（+1: 2颗, +2: 4颗, +3+: 6颗）
        const moteCount = Math.min(6, clampedTier * 2);
        const orbitR = rad * (1.56 + (clampedTier - 1) * 0.16);
        const moteSpeed = 2.6 + clampedTier * 0.8;
        for (let m = 0; m < moteCount; m++) {
            const ma = nowSec * moteSpeed + (m * Math.PI * 2) / moteCount;
            const mx = Math.cos(ma) * orbitR;
            const my = Math.sin(ma) * orbitR;
            const mr = Math.max(1.4, rad * (0.17 + clampedTier * 0.03));
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = primaryCol;
            ctx.beginPath();
            ctx.arc(mx, my, mr * 1.45, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(mx, my, mr * 0.68, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // 紧凑连射阶数微标（+1 / +2 / +3）贴在球右上角，一眼识别当前已充几连射
        ctx.save();
        const tagText = `+${multicastTier}`;
        const tagX = rad * 1.05;
        const tagY = -rad * 1.05;
        ctx.font = `900 ${Math.max(8, Math.round(rad * 0.82))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#07060c';
        ctx.strokeText(tagText, tagX, tagY);
        ctx.fillStyle = accentCol;
        ctx.fillText(tagText, tagX, tagY);
        ctx.restore();
    }

    ctx.restore();
}

/** 替代 DropBall.draw — [Ver 14.1] 全面接入 5 档金属立体弹珠渲染器，严格锁定世界坐标系左上高光/右下阴影（仅内部核心与徽记自转） */
export function pxDrawBall(ctx, ball) {
    const p = toBuf(ctx, ball.pos.x, ball.pos.y);
    const rad = Math.max(4.2, Math.round((ball.radius || 6) * p.s));
    const bx = Math.round(p.x);
    const by = Math.round(p.y);
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    let buffs = null;
    try { buffs = typeof ball.getBuffState === 'function' ? ball.getBuffState() : null; } catch (_) { buffs = null; }
    const def = ball.def || {};
    const type = def.type || 'white';
    const tier = resolveMarbleTier(ball);
    const rollAngle = Number.isFinite(ball.rollAngle) ? ball.rollAngle : 0;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // 1. 球体蓄能外环（底层脉冲与旋转符文光环）
    drawBallChargeAura(ctx, ball, bx, by, rad, nowSec);

    // 1.5 复合特效叠层（回响虚影/穿透疾风飞剑等高阶属性保留 drawCompositeAmmo 复合光效轮廓）
    const liveRecipe = {
        _marbleType: type,
        damage: 1 + (buffs?.damage || 0),
        pierce: buffs?.pierce || 0,
        bounce: buffs?.bounce || 0,
        lightning: buffs?.lightning || 0,
        pyro: buffs?.pyro || 0,
        cryo: buffs?.cryo || 0,
        venom: buffs?.venom || 0,
        echo: buffs?.echo || 0,
        scatter: buffs?.scatter || 0,
        wind: buffs?.wind || 0,
        isLaser: !!(buffs?.laser > 0 || type === 'laser'),
        laser: buffs?.laser || 0,
    };
    const hasCompositeTrail = (liveRecipe.echo > 0 || liveRecipe.wind > 0 || type === 'flying_sword') && ball.vel;
    if (hasCompositeTrail) {
        const vx = Number(ball.vel?.x) || 0;
        const vy = Number(ball.vel?.y) || 0;
        const spd = Math.hypot(vx, vy);
        const moveAngle = spd > 0.15 ? Math.atan2(vy, vx) : Math.PI / 2;
        const trailX = spd > 0.2 ? bx - (vx / spd) * rad * 0.65 : bx;
        const trailY = spd > 0.2 ? by - (vy / spd) * rad * 0.65 : by;
        ctx.save();
        ctx.globalAlpha = 0.34;
        drawCompositeAmmo(ctx, liveRecipe, {
            x: trailX,
            y: trailY,
            radius: Math.max(3, rad * 0.92),
            angle: moveAngle,
            time: nowSec,
            animated: true,
        });
        ctx.restore();
    }

    // 2. 统一 5 档金属立体弹珠渲染（世界固定左上高光 + 右下暗影 + 仅内部核心随 rollAngle 自转）
    drawMetallicMarble(ctx, {
        x: bx,
        y: by,
        radius: rad,
        marble: ball,
        type,
        tier,
        miracle: !!def.miracle,
        rot: rollAngle,
        ts: nowSec * 1000,
        buffs,
        shadow: true,
        showRarityRing: true,
    });

    // 3. 研磨实时收集到的高亮元素环绕光点（最多 2 个最强收集属性，清晰反馈盘面收获而不遮挡 5 档金属环）
    if (buffs && rad >= 4.5) {
        const collectedAttrs = [
            ['pyro', buffs.pyro || 0, '#fb923c'],
            ['cryo', buffs.cryo || 0, '#67e8f9'],
            ['lightning', buffs.lightning || 0, '#facc15'],
            ['venom', buffs.venom || 0, '#4ade80'],
            ['pierce', buffs.pierce || 0, '#a855f7'],
            ['bounce', buffs.bounce || 0, '#f472b6'],
            ['scatter', buffs.scatter || 0, '#f59e0b'],
            ['laser', buffs.laser || 0, '#38bdf8'],
        ].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 2);
        if (collectedAttrs.length > 0) {
            ctx.save();
            const orbitR = rad * 1.24;
            collectedAttrs.forEach(([, , col], idx) => {
                const ang = nowSec * (2.4 + idx * 0.7) + idx * Math.PI;
                const ox = bx + Math.cos(ang) * orbitR;
                const oy = by + Math.sin(ang) * orbitR;
                ctx.fillStyle = '#07060c';
                ctx.beginPath();
                ctx.arc(ox, oy, Math.max(1.4, rad * 0.22), 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = col;
                ctx.beginPath();
                ctx.arc(ox, oy, Math.max(1.0, rad * 0.16), 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
        }
    }

    ctx.restore();
}
