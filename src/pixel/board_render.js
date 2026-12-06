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
    pink: 'rose', bounce: 'rose', damage: 'arcane', cryo: 'ice', pyro: 'fire', pierce: 'blood',
    scatter: 'brass', wind: 'mint', flying_sword: 'cyan', resonance: 'brass', venom: 'venom', laser: 'cyan',
    lightning: 'volt',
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

/** 替代 DropBall.draw — [v11.1] 接入 M3 10属性复合分层渲染，回响弹珠在钉盘上明确展示扩散虚影+烟雾+火星 */
export function pxDrawBall(ctx, ball) {
    const p = toBuf(ctx, ball.pos.x, ball.pos.y);
    const rad = Math.max(3.6, Math.round((ball.radius || 6) * p.s));
    const bx = Math.round(p.x);
    const by = Math.round(p.y);
    let buffs = null;
    try { buffs = typeof ball.getBuffState === 'function' ? ball.getBuffState() : null; } catch (_) { buffs = null; }
    const type = ball.def?.type || 'white';
    const liveRecipe = {
        _marbleType: type,
        damage: 1 + (buffs?.damage || 0) + (type === 'damage' ? 2 : 0),
        pierce: (buffs?.pierce || 0) + (type === 'pierce' ? 1 : 0),
        bounce: (buffs?.bounce || 0) + (type === 'bounce' ? 1 : 0),
        lightning: (buffs?.lightning || 0) + (type === 'lightning' ? 1 : 0),
        pyro: (buffs?.pyro || 0) + (type === 'pyro' ? 1 : 0),
        cryo: (buffs?.cryo || 0) + (type === 'cryo' ? 1 : 0),
        venom: (buffs?.venom || 0) + (type === 'venom' ? 1 : 0),
        echo: (buffs?.echo || 0) + (type === 'echo' ? 2 : 0),
        scatter: (buffs?.scatter || 0) + (type === 'scatter' ? 1 : 0),
        isLaser: !!(buffs?.laser > 0 || type === 'laser'),
        laser: (buffs?.laser || 0) + (type === 'laser' ? 1 : 0),
    };
    const angle = (ball.vel && (Math.abs(ball.vel.x) + Math.abs(ball.vel.y) > 0.15))
        ? Math.atan2(ball.vel.y, ball.vel.x)
        : Math.PI / 2;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    drawCompositeAmmo(ctx, liveRecipe, {
        x: bx,
        y: by,
        radius: rad,
        angle,
        time: performance.now() / 1000,
        animated: true,
    });
    ctx.restore();
}
