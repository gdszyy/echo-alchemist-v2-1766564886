import { getAmmoAppearance } from '../utils/ammo_readability.js';
import { getAttributeIcon, ATTRIBUTE_STYLE } from './icons.js';
import { INK, RAMPS } from './palette.js';
import { Raster } from './raster.js';
import { drawCompositeAmmo, extractCompositeProfile, getScatterStackOffsets } from '../render/composite_ammo_visuals.js';

const cache = new Map();
const compositeIconCache = new Map();
const htmlTokens = new WeakMap();
const directional = new Set(['flying_sword', 'pierce', 'scatter', 'laser']);

function inside(kind, x, y, u, v) {
    const ax = Math.abs(x), ay = Math.abs(y), cross = Math.abs(v);
    const round = x*x + y*y;
    switch (kind) {
        case 'laser': return Math.abs(u) < .96 && (cross < .23 || (cross < .58 && Math.abs(u) < .58 && cross > .32));
        case 'explosive': return round <= .50 || (Math.max(ax, ay) <= 1 && Math.min(ax, ay) < .22)
            || (ax + ay < 1.43 && Math.abs(ax-ay) < .25);
        case 'flying_sword': return (cross < .23 && u > -.93) || (Math.abs(u+.38) < .17 && cross < .77);
        case 'pierce': return u > -.8 && cross <= (1.05-u)*.43;
        case 'scatter': return u > -.9 && (cross < .18 || Math.abs(cross - (.9-u)*.47) < .19);
        case 'cryo': return ax + ay < 1.17;
        case 'pyro': return round < .72 && y >= -.24 || y < .18 && y > -1 && Math.abs(x+y*.27) < (1+y)*.59;
        case 'lightning': return Math.abs(x + y*.61 + (y > 0 ? -.19 : .19)) < .31 && ay <= 1;
        case 'venom': return y >= 0 ? round < .80 : ax <= (1+y)*.89;
        case 'wind': return ay < .82 && ax < .29 + (1-y)*.33 && (Math.abs(y-.28) > .12 || x > 0);
        case 'bounce': case 'echo': case 'resonance': return round <= 1.02 && round > .16;
        case 'overcharge': return ax < .76 && ay < .83 || ax < .30 && y < 0;
        default: return round <= 1.02;
    }
}

// @perf-impact: Integer sprites cache the body, elemental inlay and up to two strength bands in one blit.
// The same silhouette fits inside the physical projectile radius on every quality level.
export function ammoSprite(appearance, diameter, angle = -Math.PI / 2) {
    const { kind, accent, tier } = appearance;
    const radius = Math.max(2, Math.floor((diameter - 3) / 2));
    const bucket = directional.has(kind) ? (Math.round(angle / Math.PI * 8) + 16) % 16 : 0;
    const key = [kind, accent, tier, radius, bucket].join('|');
    const existing = cache.get(key);
    if (existing) return existing;
    const center = radius+1;
    const surface = new Raster(2*center+1, 2*center+1);
    const ramp = RAMPS[ATTRIBUTE_STYLE[kind]?.ramp || 'slate'];
    const inlay = RAMPS[ATTRIBUTE_STYLE[accent]?.ramp || 'slate'];
    const heading = bucket * Math.PI / 8;
    const co = Math.cos(heading), si = Math.sin(heading);
    // The first round has a small closed core. With additional layers its facets fill the same envelope.
    const materialRadius = Math.max(2, Math.round(radius * [0.70,0.72,0.88,1][tier]));
    for (let yy=-materialRadius; yy<=materialRadius; yy++) {
        for (let xx=-materialRadius; xx<=materialRadius; xx++) {
            const x=xx/materialRadius, y=yy/materialRadius;
            const u=x*co+y*si, v=-x*si+y*co;
            if (x*x+y*y > 1.15 || !inside(kind,x,y,u,v)) continue;
            const edge = x+y;
            let color = edge > .65 ? ramp[1] : edge < -.48 ? ramp.at(-2) : ramp[Math.min(tier+2,ramp.length-2)];
            if (accent !== kind && y >= .08 && Math.abs(x) < .46) color = inlay.at(-2);
            if (tier >= 2 && Math.abs(y+.22) < .6/materialRadius && Math.abs(x) < .79) color = ramp.at(-1);
            if (tier === 3 && Math.abs(y-.35) < .6/materialRadius && Math.abs(x) < .79) color = inlay.at(-1);
            if (tier === 3 && x < -.43 && y < .06 && x+y < -.70) color = ramp.at(-1);
            surface.set(center+xx,center+yy,color);
        }
    }
    surface.outline(INK);
    const canvas = surface.toCanvas();
    if (materialRadius >= 6 && kind !== 'white') {
        const ctx = canvas.getContext('2d');
        ctx.drawImage(getAttributeIcon(kind),center-4,center-4);
        if (tier >= 2) {
            ctx.fillStyle = ramp.at(-1);
            ctx.fillRect(center-2,center+5,4,1);
            if (tier === 3) ctx.fillRect(center-1,center+7,3,1);
        }
    }
    if (cache.size >= 384) cache.delete(cache.keys().next().value);
    cache.set(key,canvas);
    return canvas;
}

/**
 * [v11.0-M3] 复合分层弹药图标画布（统一供熔炉炉膛、弹药库存、解剖卡与炮台外卡调用）
 * 返回真实 HTMLCanvasElement（100% 支持 toDataURL()，满足 G5 门禁）。
 */
export function getAmmoTokenCanvas(recipe, diameter = 23) {
    if (typeof document === 'undefined') {
        return ammoSprite(getAmmoAppearance(recipe), diameter);
    }
    const p = extractCompositeProfile(recipe);
    const size = Math.max(18, Math.round(diameter + 8));
    const key = [
        size, p.damageLevel, p.pierce, p.bounce, p.lightning,
        p.pyro, p.cryo, p.venom, p.echo, p.scatter, p.isLaser ? 1 : 0,
    ].join('|');
    const cached = compositeIconCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;
    const baseR = Math.max(4.5, diameter * 0.36);

    if (p.scatter > 0) {
        // 散射层数以多枚弹体堆叠编队展示（不改变单弹色彩）
        const offsets = getScatterStackOffsets(p.scatter, baseR);
        for (const off of offsets) {
            drawCompositeAmmo(ctx, recipe, {
                x: cx + off.v,
                y: cy - off.u,
                radius: Math.max(3.2, baseR * off.scale),
                angle: -Math.PI / 2,
                animated: false,
            });
        }
    } else {
        drawCompositeAmmo(ctx, recipe, {
            x: cx,
            y: cy,
            radius: baseR,
            angle: -Math.PI / 2,
            animated: false,
        });
    }

    if (compositeIconCache.size >= 256) compositeIconCache.delete(compositeIconCache.keys().next().value);
    compositeIconCache.set(key, canvas);
    return canvas;
}
