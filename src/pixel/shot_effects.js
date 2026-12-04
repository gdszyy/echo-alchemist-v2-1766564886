/** 整像素战斗特效。只读取现有特效的位置、寿命、形状与命中范围。 */
import { projectToBuffer, toBuffer } from './blit.js';
import { RAMPS } from './palette.js';

const INKS = Object.values(RAMPS).flat().map(color => {
    const rgb = Number.parseInt(color.slice(1), 16);
    return { color, r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255 };
});
const pigments = new Map();

// 旧特效可传入带 alpha 的 rgba、hex 或 hsl。浏览器解释色值后映射到同一游戏色板。
let swatch;
function readRgba(color) {
    if (/^#[0-9a-f]{6}$/i.test(color)) {
        const rgb = parseInt(color.slice(1), 16);
        return [rgb >> 16, rgb >> 8 & 255, rgb & 255, 255];
    }
    const match = /^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)$/i.exec(color);
    if (match) return [+match[1], +match[2], +match[3], (match[4] === undefined ? 1 : +match[4]) * 255];
    if (!swatch) {
        const c = document.createElement('canvas');
        c.width = c.height = 1;
        swatch = c.getContext('2d', { willReadFrequently: true });
    }
    swatch.clearRect(0, 0, 1, 1);
    swatch.fillStyle = RAMPS.slate[8];
    swatch.fillStyle = color || RAMPS.slate[8];
    swatch.fillRect(0, 0, 1, 1);
    return swatch.getImageData(0, 0, 1, 1).data;
}

export function pigment(color) {
    if (pigments.has(color)) return pigments.get(color);
    const [r, g, b, a] = readRgba(color);
    let best = INKS[0], least = Infinity;
    for (const ink of INKS) {
        const distance = 2 * (r - ink.r) ** 2 + 3 * (g - ink.g) ** 2 + (b - ink.b) ** 2;
        if (distance < least) { least = distance; best = ink; }
    }
    const result = { color: best.color, alpha: a / 255 };
    if (pigments.size >= 256) pigments.delete(pigments.keys().next().value);
    pigments.set(color, result);
    return result;
}

// 每条直线上连续的像素块合并到一个子路径，整条光束只提交一次填充。
export function addLine(ctx, ax, ay, bx, by, width) {
    const x0 = Math.round(ax), y0 = Math.round(ay);
    const dx = Math.round(bx) - x0, dy = Math.round(by) - y0;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const major = horizontal ? dx : dy, minor = horizontal ? dy : dx;
    const length = Math.abs(major), sign = Math.sign(major);
    const off = width >> 1;
    if (!length) { ctx.rect(x0 - off, y0 - off, width, width); return; }
    let first = 0, secondary = 0;
    for (let i = 1; i <= length + 1; i++) {
        const next = Math.round(minor * i / length);
        if (i <= length && next === secondary) continue;
        const start = sign > 0 ? first : -(i - 1);
        const span = i - first + width - 1;
        if (horizontal) ctx.rect(x0 + start - off, y0 + secondary - off, span, width);
        else ctx.rect(x0 + secondary - off, y0 + start - off, width, span);
        first = i;
        secondary = next;
    }
}

// @perf-impact: 复用已有 Particle 上限与寿命，单粒子用 1–3 个整数色块或一笔短线。
export function drawShotParticle(ctx, p) {
    const loc = toBuffer(ctx, p.pos.x, p.pos.y);
    const x = Math.round(loc.x), y = Math.round(loc.y);
    const color = pigment(p.color);
    const life = Math.min(1, p.life / (p.maxLife || 1));
    const size = Math.max(1, Math.round((p.size || 1) * loc.s));
    ctx.save();
    ctx.resetTransform();
    ctx.fillStyle = color.color;
    ctx.globalAlpha *= life * color.alpha;
    if (p.mode === 'mist' || p.mode === 'smoke') {
        ctx.globalAlpha *= p.mode === 'mist' ? 0.42 : 0.58;
        const w = Math.max(1, Math.round(size * (1.25 - life * 0.35)));
        ctx.fillRect(x - w, y - (w >> 1), w * 2 + 1, w);
        ctx.fillRect(x - (w >> 1), y - w, w, w * 2);
    } else if (p.mode === 'venom' || p.mode === 'ember') {
        ctx.fillRect(x, y - size, 1, size + 1);
        ctx.fillRect(x - 1, y, size + 1, size);
        if (life > 0.55) {
            ctx.fillStyle = p.mode === 'ember' ? RAMPS.fire.at(-2) : RAMPS.venom.at(-2);
            ctx.fillRect(x, y, 1, 1);
        }
    } else if (p.mode === 'normal') {
        ctx.fillRect(x - (size >> 1), y - (size >> 1), size, size);
    } else {
        const speed = Math.hypot(p.vel.x, p.vel.y);
        let a = p.mode === 'shard' ? p.angle : Math.atan2(p.vel.y, p.vel.x);
        let length = size + Math.min(3, Math.round(speed * loc.s * 0.4));
        let width = 1;
        if (p.mode === 'wind_slash') length = Math.max(2, Math.round(size * Math.min(3, 1 + speed * 0.1)));
        if (p.mode === 'line') {
            const along = 2 * (p.scale?.x || 1) * loc.s;
            const across = (p.size || 1) * (p.scale?.y || 1) * loc.s;
            if (across > along) a += Math.PI / 2;
            length = Math.max(1, Math.round(Math.max(along, across) / 2));
            width = Math.max(1, Math.round(Math.min(along, across)));
        }
        const dx = Math.cos(a) * length, dy = Math.sin(a) * length;
        ctx.beginPath();
        addLine(ctx, x - dx, y - dy, x + dx, y + dy, width);
        ctx.fill();
        if (p.mode === 'shard' && size >= 2) ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    ctx.restore();
}

// @perf-impact: Thick beams use two one-pixel rails on the real width and one narrow energy core;
// three batched strokes at most, with the same reflection points and no extra particles.
export function drawPixelLaser(ctx, beam, quality) {
    if (beam.segments.length < 2) return;
    const m = ctx.getTransform(), tint = pigment(beam.color);
    const points = beam.segments.map(p => projectToBuffer(m, p.x, p.y));
    const width = Math.max(1, Math.round(beam.initialWidth * points[0].s * beam.life));
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha *= Math.sqrt(beam.life) * tint.alpha;
    if (width >= 8) {
        ctx.fillStyle = tint.color;
        ctx.beginPath();
        const offset = (width-1)/2;
        for (let i=1; i<points.length; i++) {
            const a=points[i-1], b=points[i];
            const len=Math.hypot(b.x-a.x,b.y-a.y) || 1;
            const nx=(a.y-b.y)/len*offset, ny=(b.x-a.x)/len*offset;
            addLine(ctx,a.x+nx,a.y+ny,b.x+nx,b.y+ny,1);
            addLine(ctx,a.x-nx,a.y-ny,b.x-nx,b.y-ny,1);
        }
        ctx.fill();
    }
    const core = width >= 8 ? (quality === 'low' ? 2 : 3) : Math.max(1,Math.ceil(width/2));
    const edge = width >= 8 ? core+2 : width + (quality === 'low' ? 1 : 2);
    for (const [ink, w] of [[tint.color, edge], [RAMPS.cyan.at(-1), core]]) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        for (let i = 1; i < points.length; i++)
            addLine(ctx, points[i-1].x, points[i-1].y, points[i].x, points[i].y, w);
        ctx.fill();
    }
    ctx.restore();
}

// @perf-impact: 同一 ImpactBlastWave 对象内绘制；命中圈复用实际伤害半径，碎屑方向数按画质分档。
export function drawPixelImpact(ctx, wave, quality) {
    const p = toBuffer(ctx, wave.x, wave.y), tint = pigment(wave.color);
    const cx = Math.round(p.x), cy = Math.round(p.y);
    const progress = Math.min(1, wave.radius / wave.maxRadius);
    const extent = wave.coverageRing ? wave.damageRadius * (1 - (1 - progress) ** 3) : wave.radius;
    const r = Math.max(1, Math.round(extent * p.s));
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha *= wave.alpha * tint.alpha;
    ctx.fillStyle = tint.color;
    ctx.beginPath();
    if (wave.coverageRing) {
        // 八向对称中点圆，始终抵达四个轴端；所有画质都必须画清作用范围。
        let x = r, y = 0, err = 1 - r;
        while (x >= y) {
            ctx.rect(cx+x,cy+y,1,1); ctx.rect(cx+y,cy+x,1,1);
            ctx.rect(cx-x,cy+y,1,1); ctx.rect(cx-y,cy+x,1,1);
            ctx.rect(cx+x,cy-y,1,1); ctx.rect(cx+y,cy-x,1,1);
            ctx.rect(cx-x,cy-y,1,1); ctx.rect(cx-y,cy-x,1,1);
            y++;
            if (err < 0) err += 2*y + 1;
            else { x--; err += 2*(y-x) + 1; }
        }
    }
    const count = quality === 'low' ? 3 : (quality === 'medium' ? 5 : 7);
    const dir = wave.directionAngle ?? wave.seed;
    for (let i = 0; i < count; i++) {
        const a = wave.coverageRing ? wave.seed + i*2*Math.PI/count : dir + (i / (count - 1) - 0.5) * 1.64;
        const dx = Math.cos(a), dy = Math.sin(a);
        const outer = r * (0.82 + 0.18*(i%2)), inner = outer * (0.56 + progress*0.26);
        addLine(ctx, cx+dx*inner, cy+dy*inner, cx+dx*outer, cy+dy*outer, 1);
    }
    ctx.fill();
    if (progress < 0.48) {
        const w = progress < 0.18 ? 3 : 1;
        ctx.fillStyle = RAMPS.fire.at(-1);
        ctx.fillRect(cx-w,cy,w*2+1,1); ctx.fillRect(cx,cy-w,1,w*2+1);
    }
    ctx.restore();
}
