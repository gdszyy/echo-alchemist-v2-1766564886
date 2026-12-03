/**
 * src/pixel/launcher_render.js — 像素模式的发射器与子弹
 *
 * 炮管按实际发射口的整数像素端点生成。子弹与尾迹共用同一帧的世界到像素变换。
 * 候弹轨、炮膛与符文座共享本帧的旋转中心。
 * @module pixel/launcher_render
 */
import { drawChamber } from './emplacement_metal.js';
import { paintEmplacement, paintMountedSockets } from './emplacement.js';
import { RAMPS, INK } from './palette.js';
import { Raster } from './raster.js';
import { shadeStone, maskFromShapes, rivet } from './materials.js';
import { ATTRIBUTE_STYLE } from './icons.js';
import { getAmmoSignalEntries } from '../utils/ammo_readability.js';
import { EMITTER_PORT_OFFSET_Y } from '../bitmap_icons.js';
import { projectToBuffer } from './blit.js';

const _cache = new Map();
function cached(key, make) {
    let c = _cache.get(key);
    if (!c) {
        c = make();
        _cache.set(key, c);
        if (_cache.size > 200) _cache.delete(_cache.keys().next().value);
    }
    return c;
}

function octagon(cx, cy, r) {
    const c = Math.round(r * 0.42);
    return [[cx - r + c, cy - r], [cx + r - c, cy - r], [cx + r, cy - r + c], [cx + r, cy + r - c], [cx + r - c, cy + r], [cx - r + c, cy + r], [cx - r, cy + r - c], [cx - r, cy - r + c]];
}

function buildBase(size) {
    const r = new Raster(size, size);
    const c = size >> 1;
    const R = c - 1;
    const mask = maskFromShapes(size, size, [{ poly: octagon(c, c, R) }]);
    shadeStone(r, mask, { ramp: 'slate', base: 3, seed: 41, bevel: 1, cluster: 6 });
    // 黄铜环
    const B = RAMPS.brass;
    const ringR = Math.round(R * 0.62);
    for (let y = -ringR; y <= ringR; y++) {
        for (let x = -ringR; x <= ringR; x++) {
            const d = Math.sqrt(x * x + y * y);
            if (d <= ringR && d > ringR - 2) r.set(c + x, c + y, (x + y) < 0 ? B[5] : B[2]);
            else if (d <= ringR - 2) r.set(c + x, c + y, RAMPS.slate[1]);
        }
    }
    for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * Math.PI / 2;
        rivet(r, Math.round(c + Math.cos(a) * R * 0.82) - 1, Math.round(c + Math.sin(a) * R * 0.82) - 1);
    }
    r.outline();
    return r.toCanvas();
}

function buildBarrel(mx, my) {
    const len = Math.hypot(mx, my) || 1;
    const size = Math.max(Math.abs(mx), Math.abs(my)) * 2 + 11;
    const r = new Raster(size, size);
    const c = size >> 1;
    const dx = mx / len;
    const dy = my / len;
    const B = RAMPS.brass;
    // 三条平行线组成 3px 宽炮管：上侧亮、中间主色、下侧暗（光从左上）
    const nx = -dy;
    const ny = dx;
    const lit = (nx * -1 + ny * -1) > 0; // 法线朝左上的一侧更亮
    for (let k = -1; k <= 1; k++) {
        const ox = Math.round(nx * k);
        const oy = Math.round(ny * k);
        let col = B[3];
        if (k !== 0) col = ((k === -1) === lit) ? B[2] : B[5];
        r.line(c + ox, c + oy, Math.round(c + dx * len) + ox, Math.round(c + dy * len) + oy, col);
    }
    // 收束线圈、散热铜箍与炮口。沿炮轴取样，朝向变化不会旋转重采样位图。
    for (const t of [0.31, 0.40, 0.49, 0.66, 0.85, 1]) {
        const x = c + Math.round(mx * t), y = c + Math.round(my * t);
        const width = t < 0.5 ? 3 : 2;
        for (let k = -width; k <= width; k++) {
            r.set(x + Math.round(nx * k), y + Math.round(ny * k), k === 0 && t < 1 ? RAMPS.cyan[4] : B[k < 0 ? 5 : 3]);
        }
    }
    r.outline();
    return r.toCanvas();
}

function orbSprite(rad, rampName) {
    return cached(`orb|${rad}|${rampName}`, () => {
        const size = rad * 2 + 3;
        const r = new Raster(size, size);
        const c = rad + 1;
        const R = RAMPS[rampName] || RAMPS.slate;
        const n = R.length;
        for (let y = -rad; y <= rad; y++) {
            for (let x = -rad; x <= rad; x++) {
                const d = x * x + y * y;
                if (d > rad * rad + rad * 0.8) continue;
                let col = R[Math.min(n - 2, 3)];
                if (x + y < -rad * 0.3) col = R[n - 2];
                if (x + y > rad * 0.6) col = R[Math.max(1, Math.floor(n * 0.3))];
                r.set(c + x, c + y, col);
            }
        }
        r.set(c - Math.max(1, rad >> 1), c - Math.max(1, rad >> 1), R[n - 1]);
        r.outline();
        return r.toCanvas();
    });
}

export function ammoRamp(recipe) {
    if (!recipe) return 'slate';
    const key = getAmmoSignalEntries(recipe)[0]?.key || 'damage';
    return (ATTRIBUTE_STYLE[key] && ATTRIBUTE_STYLE[key].ramp) || 'slate';
}

/**
 * 发射器底座 + 炮管（替代 render_combat_launcherEmitterBase）。
 */
export function pxDrawLauncher(ctx, x, y, isCharging, chargeProgress, reloadProgress, rotation, game, fireFx, now) {
    const matrix = ctx.getTransform();
    const p = projectToBuffer(matrix, x, y);
    const size = Math.max(24, Math.round(64 * p.s) | 1);
    const base = cached(`base|${size}`, () => buildBase(size));
    const bx = Math.round(p.x);
    const by = Math.round(p.y);
    const ang = rotation;
    const muzzle = projectToBuffer(matrix, x + Math.cos(ang) * EMITTER_PORT_OFFSET_Y, y + Math.sin(ang) * EMITTER_PORT_OFFSET_Y);
    const mx = Math.round(muzzle.x) - bx, my = Math.round(muzzle.y) - by;
    const barrel = cached(`barrel|${mx}|${my}`, () => buildBarrel(mx, my));
    const recoil = reloadProgress > 0 ? Math.round(Math.sin(reloadProgress * Math.PI) * 2) : 0;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const head = paintEmplacement(ctx, game, bx, by);
    const recipe = head.load.current?.fired;
    ctx.drawImage(base, bx - (base.width >> 1), by - (base.height >> 1));
    // 六个蓄力刻度固定在转环；真实符文另有九格插座。
    const lit = isCharging ? Math.round(Math.max(0, Math.min(1, chargeProgress)) * 6) : 0;
    const rr = Math.round(size * 0.42);
    for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * (Math.PI / 3);
        const rx = Math.round(bx + Math.cos(a) * rr);
        const ry = Math.round(by + Math.sin(a) * rr);
        ctx.fillStyle = INK;
        ctx.fillRect(rx - 1, ry - 1, 3, 3);
        ctx.fillStyle = i < lit ? RAMPS.cyan[5] : RAMPS.slate[3];
        ctx.fillRect(rx, ry, 1, 1);
    }
    const dx = Math.round(-Math.cos(ang) * recoil);
    const dy = Math.round(-Math.sin(ang) * recoil);
    ctx.drawImage(barrel, bx - (barrel.width >> 1) + dx, by - (barrel.height >> 1) + dy);
    // 弹膛：本发子弹主色
    if (recipe) {
        const orb = shotSprite(Math.max(2, Math.round(size * 0.1)), ammoRamp(recipe), shotShape(recipe), ang);
        ctx.drawImage(orb, bx - (orb.width >> 1), by - (orb.height >> 1));
    } else {
        ctx.fillStyle = RAMPS.slate[0];
        ctx.fillRect(bx - 2, by - 2, 5, 5);
    }
    drawChamber(ctx, bx, by, mx, my, head.load.current, recoil, isCharging, head.load.burstsLeft);
    paintMountedSockets(ctx, head);
    // @perf-impact: 最多四次真实发射，每次按炮口方向画有限方簇，退火后即清掉队列项。
    if (fireFx) {
        for (let i = fireFx.length - 1; i >= 0; i--) {
            const fx = fireFx[i];
            const age = now - fx.born;
            if (age >= fx.life) { fireFx.splice(i, 1); continue; }
            if (age < 0) continue;
            const m = projectToBuffer(matrix, x + fx.dir.x * EMITTER_PORT_OFFSET_Y, y + fx.dir.y * EMITTER_PORT_OFFSET_Y);
            const fxX = Math.round(m.x), fxY = Math.round(m.y);
            const d = Math.hypot(m.x - p.x, m.y - p.y) || 1;
            const ux = (m.x - p.x) / d, uy = (m.y - p.y) / d;
            const ramp = RAMPS[fx.pixelRamp] || RAMPS.fire;
            if (age < fx.flashLife) {
                const length = Math.max(2, Math.round((fx.charged ? 14 : 10) * (1 - age / fx.flashLife)));
                for (let k = 0; k < length; k++) {
                    const width = k < length / 2 ? 3 : 1;
                    ctx.fillStyle = k < length / 3 ? ramp.at(-1) : ramp.at(-2);
                    ctx.fillRect(fxX + Math.round(k * ux) - (width >> 1), fxY + Math.round(k * uy) - (width >> 1), width, width);
                }
            } else {
                ctx.fillStyle = ramp[age < fx.life * 0.6 ? 3 : 1];
                ctx.fillRect(fxX, fxY, 1, 1);
            }
        }
    }
    ctx.restore();
}

/** 瞄准轨迹逐段消费碰撞预测器的原始折点。在同一条美术网格线上点出行进方向。 */
export function pxDrawAimPath(ctx, points, main) {
    if (points.length < 2) return;
    const matrix = ctx.getTransform();
    let a = projectToBuffer(matrix, points[0].x, points[0].y);
    ctx.save();
    ctx.resetTransform();
    ctx.fillStyle = main ? RAMPS.slate[7] : RAMPS.brass[4];
    ctx.globalAlpha *= main ? 0.78 : 0.55;
    const gap = main ? 6 : 9;
    for (let i = 1; i < points.length; i++) {
        const b = projectToBuffer(matrix, points[i].x, points[i].y);
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        for (let k = 2; k < d; k += gap) {
            ctx.fillRect(Math.round(a.x + dx * k / d), Math.round(a.y + dy * k / d), 1, 1);
            if (main && k + 1 < d) ctx.fillRect(Math.round(a.x + dx * (k + 1) / d), Math.round(a.y + dy * (k + 1) / d), 1, 1);
        }
        a = b;
    }
    ctx.restore();
}

// @perf-impact: 每弹一张缓存精灵，尾迹按 CONFIG.performance 的美术像素步数封顶。
export function drawPixelTrail(ctx, proj, m, head, ramp, radius, budget) {
    let x = Math.round(head.x), y = Math.round(head.y);
    let drawn = 0;
    // 从弹心沿真实运动历史向后走，保留拐点；所有采样点共用同一帧矩阵。
    for (let i = proj.trail.length - 1; i >= 0 && drawn < budget; i--) {
        const point = proj.trail[i];
        const t = projectToBuffer(m, point.x, point.y);
        const dx = Math.round(t.x) - x, dy = Math.round(t.y) - y;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        const count = Math.min(steps, budget - drawn);
        for (let j = 1; j <= count; j++) {
            const fraction = (drawn + j) / budget;
            const size = fraction < 0.28 && radius >= 3 ? 3 : 1;
            const tone = Math.max(1, Math.round((1 - fraction) * (ramp.length - 3)));
            ctx.fillStyle = ramp[tone];
            ctx.fillRect(x + Math.round(dx * j / steps) - (size >> 1),
                y + Math.round(dy * j / steps) - (size >> 1), size, size);
        }
        drawn += count;
        x += dx; y += dy;
    }
}

function shotShape(cfg) {
    if (cfg.type === 'flying_sword') return 'sword';
    if (cfg.explosive) return 'shell';
    if (cfg.pierce > 0) return 'lance';
    if (cfg.scatter > 0 || cfg.isScatterChild) return 'split';
    if (cfg.cryo > 0) return 'crystal';
    if (cfg.bounce > 0 || cfg.echo > 0 || cfg.resonance > 0) return 'ring';
    return 'orb';
}

function shotSprite(rad, rampName, shape, angle) {
    if (shape === 'orb') return orbSprite(rad, rampName);
    const directional = shape === 'lance' || shape === 'sword' || shape === 'split';
    const bucket = directional ? (Math.round(angle / Math.PI * 8) + 16) % 16 : 0;
    return cached(`shot|${rad}|${rampName}|${shape}|${bucket}`, () => {
        const c = rad + 2, s = new Raster(c * 2 + 1, c * 2 + 1);
        const ramp = RAMPS[rampName], a = bucket * Math.PI / 8;
        const co = Math.cos(a), si = Math.sin(a);
        for (let y = -rad; y <= rad; y++) {
            for (let x = -rad; x <= rad; x++) {
                const u = (x * co + y * si) / rad, v = Math.abs(-x * si + y * co) / rad;
                const r2 = u * u + v * v;
                let solid;
                switch (shape) {
                    case 'lance': solid = u >= -0.75 && v <= (1.2 - u) * 0.41; break;
                    case 'sword': solid = (v <= 0.33 && u >= -1) || (Math.abs(u + 0.38) < 0.16 && v <= 0.8); break;
                    case 'split': solid = (u > -0.85 && v < 0.30) || (u < 0.35 && Math.abs(v - (0.35 - u) * 0.7) <= 0.22); break;
                    case 'crystal': solid = Math.abs(u) + v < 1.25; break;
                    case 'shell': solid = Math.max(Math.abs(u),v) <= 1 && Math.abs(u) + v <= 1.5; break;
                    case 'ring': solid = r2 <= 1.12 && r2 >= 0.18; break;
                }
                if (!solid) continue;
                let col = x + y < -rad * 0.18 ? ramp.at(-2) : ramp[3];
                if (x + y > rad * 0.38) col = ramp[1];
                if (v < 0.13 && directional) col = ramp.at(-1);
                if (shape === 'shell' && x === y) col = RAMPS.brass[5];
                s.set(c + x, c + y, col);
            }
        }
        s.outline();
        return s.toCanvas();
    });
}

export function pxDrawProjectile(ctx, proj, budget) {
    const matrix = ctx.getTransform();
    const head = projectToBuffer(matrix, proj.pos.x, proj.pos.y);
    const radius = Math.max(2, Math.min(12, Math.round(proj.radius * head.s)));
    const rampName = ammoRamp(proj.config), ramp = RAMPS[rampName];
    const angle = Math.atan2(matrix.b * proj.vel.x + matrix.d * proj.vel.y,
        matrix.a * proj.vel.x + matrix.c * proj.vel.y);
    const shot = shotSprite(radius, rampName, shotShape(proj.config), angle);
    ctx.save();
    ctx.resetTransform();
    ctx.imageSmoothingEnabled = false;
    drawPixelTrail(ctx, proj, matrix, head, ramp, radius, budget);
    ctx.drawImage(shot, Math.round(head.x) - (shot.width >> 1), Math.round(head.y) - (shot.height >> 1));
    ctx.restore();
}
