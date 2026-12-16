/**
 * src/pixel/enemy_sprites.js — 敌人程序化像素精灵（几何磨石块基座 + 镶嵌核心）
 *
 * 继承 docs/design/enemy_geometric_whetstone_style.md 的三层母题，但不复刻旧位图：
 * 1. 基座：stone 色阶磨石块，轮廓按 baseArchetype 的形状语法生成，左上光、倒角、裂纹、缺口；
 * 2. 核心：嵌在石槽里的晶体，颜色 = 原型的机制色（见 CORE_RAMP），面积 ≤ 主体约 1/3；
 * 3. 词条覆层：不在这里画（由 enemy_render.js 按运行时状态叠加，不改写轮廓）。
 * 精英：黄铜扣带与铆钉；普通：纯石。每个实例用 seed 打散纹理，避免克隆感。
 * 生成结果按 (archetype, 尺寸, tier, seed%VARIANTS) 缓存。
 * @module pixel/enemy_sprites
 */
import { carveArchetype } from './archetype_carvings.js';
import { buildBoss as boss, BOSS_RAMP } from './boss_sprites.js';
export { BOSS_RAMP };
import { RAMPS } from './palette.js';
import { Raster, hash2 } from './raster.js';
import {
    maskFromShapes, chamferRect, chipEdges, shadeStone, crack, socket, roundSocket,
    gem, rivet, brassBar, glowLine, inkOutline,
} from './materials.js';

/** 原型 → 核心晶体色阶（机制色） */
export const CORE_RAMP = Object.freeze({
    residue: 'fire',
    eliteGolem: 'blood',
    bastion: 'ice',
    maw: 'blood',
    deflector: 'cyan',
    echoSpire: 'arcane',
    prism: 'volt',
    hive: 'venom',
    siege: 'fire',
    carrier: 'cyan',
    gravityWell: 'arcane',
});

const VARIANTS = 4;
const _cache = new Map();
const interiors = new WeakMap();
const windowPlates = new WeakMap();

// @perf-impact: 缓存每行所有 [left, right) 区间，合并相邻同形行，直壁只需一次 fillRect。
export function scanHpInterior(w, h, inside) {
    const rows = [];
    let top = h, bottom = 0;
    for (let y = 0; y < h; y++) {
        const spans = [];
        let open = false;
        for (let x = 0; x < w; x++) {
            const solid = inside(x, y);
            if (solid !== open) spans.push(x);
            open = solid;
        }
        if (open) spans.push(w);
        if (spans.length) {
            top = Math.min(y, top);
            bottom = y + 1;
        }
        const last = rows[y - 1];
        if (last && spans.length === last.spans.length && spans.every((x, i) => x === last.spans[i])) {
            last.end++;
            rows.push(last);
        } else rows.push({ spans, end: y + 1 });
    }
    return { w, h, rows, top, bottom };
}

// 以装配完成、尚未雕窗的实体为准。八邻域内蚀一格，斜切角、凹口和环内沿都保留原墨线。
export function getSilhouetteInteriorSpans(baseSprite) {
    let interior = interiors.get(baseSprite);
    if (interior) return interior;
    const { width: w, height: h } = baseSprite;
    const data = baseSprite.getContext('2d').getImageData(0, 0, w, h).data;
    interior = scanHpInterior(w, h, (x, y) => {
        if (x === 0 || x === w - 1 || y === 0 || y === h - 1) return false;
        for (let row = y - 1; row <= y + 1; row++) {
            const i = (row * w + x) * 4 + 3;
            if (data[i - 4] < 200 || data[i] < 200 || data[i + 4] < 200) return false;
        }
        return true;
    });
    interiors.set(baseSprite, interior);
    return interior;
}

function fitsRow(rows, y, x, width) {
    const spans = rows[y].spans;
    for (let i = 0; i < spans.length; i += 2) {
        if (spans[i] <= x && x + width <= spans[i + 1]) return true;
    }
    return false;
}

// 矮棱柱把宝石略上移、缩径，给下方导管及底部读数预留各自的空间。
function prismCore(w, h) {
    const radius = Math.max(2, Math.round(Math.min(w * 0.19, h * 0.13)));
    const cy = Math.floor(h / 2);
    const highest = Math.round(h * 0.28);
    const lowest = h - 14 - radius;
    return { cy: lowest < highest ? cy : Math.min(cy, lowest), radius };
}

// 先寻找两翼共同可用的连续甲面。窗沿也要落在内蚀后的实体上，窗外至少保留两像素装甲。
function straightWindows(mask, interior, arch, single) {
    const { w, h, rows } = interior;
    const width = single ? (w % 2 ? 3 : 2) : (w >= 34 ? 4 : 3);
    const ideal = single ? (w - width) / 2 : Math.round(w * 0.19 - width / 2);
    const first = single ? ideal : 2;
    const last = single ? ideal : Math.floor(w * 0.38) - width;
    let start = Math.round(h * 0.2), end = Math.round(h * 0.78);
    if (single) {
        const core = arch === 'prism' ? prismCore(w, h)
            : { cy: Math.round(h * 0.44), radius: Math.max(2, Math.round(w * 0.15)) };
        start = arch === 'echoSpire' ? Math.min(Math.round(h * 0.41), h - 12) : core.cy + core.radius + 2;
        // 小型基底的核下空间已被读数占用，改用核上方的安全区。
        if (start + 2 > h - 10 && arch !== 'echoSpire') {
            start = Math.round(h * 0.12);
            end = core.cy - core.radius - 1;
        }
    }
    let best, score = -Infinity;
    for (let x = first; x <= last; x++) {
        const mirror = w - x - width;
        let run = 0;
        const limit = x + width <= w / 2 - 8 ? end : Math.min(end, h - 10);
        for (let y = Math.max(1, start - 1); y <= limit; y++) {
            const fits = fitsRow(rows, y, x - 1, width + 2) && fitsRow(rows, y, mirror - 1, width + 2);
            run = fits ? run + 1 : 0;
            const value = run - 2 - Math.abs(x - ideal);
            if (run >= 4 && value > score) {
                best = { x, mirror, top: y - run + 2, bottom: y };
                score = value;
            }
        }
    }
    if (!best) return false;
    for (let y = best.top; y < best.bottom; y++) {
        mask.fill(1, y * w + best.x, y * w + best.x + width);
        mask.fill(1, y * w + best.mirror, y * w + best.mirror + width);
    }
    return true;
}

// 与 enemy_vitality 的 WHEEL_CAPS 使用同一贴图坐标，原画轮毂并非规则六边形。
const WHEEL_HUBS = [[0, -0.375], [0.33, -0.2], [0.32, 0.14], [0, 0.295], [-0.32, 0.14], [-0.33, -0.2]];

// 轮毂随贴图按八方向轮转；六段槽弧在扣件两侧收口，环孔不参与雕刻。
function wheelWindows(mask, interior, rotation, plated) {
    const { w, h, rows } = interior;
    const side = Math.min(w, h);
    const radius = plated ? side * 0.354 : (Math.floor(side / 2) - 2) * 0.865;
    const halfWidth = Math.max(0.75, Math.min(2, side * 0.019));
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const clearance = (0.075 + 1 / side) ** 2;
    for (let y = 2; y < h - 2; y++) {
        for (let x = 2; x < w - 2; x++) {
            const dx = x - Math.floor(w / 2), dy = y - Math.floor(h / 2);
            if (Math.abs(Math.hypot(dx, dy) - radius) > halfWidth) continue;
            const angle = Math.atan2(dy, dx) - rotation + Math.PI / 2;
            if (Math.cos(6 * angle) > -0.1) continue;
            const u = (x + 0.5 - w / 2) / side, v = (y + 0.5 - h / 2) / side;
            const localX = u * cos + v * sin, localY = v * cos - u * sin;
            if (WHEEL_HUBS.some(([cx, cy]) => (localX - cx) ** 2 + (localY - cy) ** 2 < clearance)) continue;
            if (fitsRow(rows, y, x - 1, 3) && fitsRow(rows, y - 1, x, 1) && fitsRow(rows, y + 1, x, 1)) {
                mask[y * w + x] = 1;
            }
        }
    }
}

// @perf-impact: 只在 livingPlate 生成新帧时处理副本。原图继续提供完整碰撞材质，不会因视窗漏弹。
export function carveHpWindows(plate, interior, arch, wheelRotation, plated) {
    const cached = windowPlates.get(plate);
    if (cached && cached.rotation === wheelRotation) return cached.sprite;
    const { w, h } = interior;
    const mask = new Uint8Array(w * h);
    if (wheelRotation != null) wheelWindows(mask, interior, wheelRotation, plated);
    else {
        const single = w < 20 || arch === 'prism' || arch === 'echoSpire';
        if (!straightWindows(mask, interior, arch, single) && !single) straightWindows(mask, interior, arch, true);
    }
    if (!mask.includes(1)) {
        windowPlates.set(plate, { sprite: plate, rotation: wheelRotation });
        return plate;
    }
    const image = plate.getContext('2d').getImageData(0, 0, w, h);
    const out = new Raster(w, h);
    out.px.set(new Uint32Array(image.data.buffer, image.data.byteOffset, w * h));
    for (let i = 0; i < mask.length; i++) {
        if (mask[i]) out.px[i] = 0;
        else if (mask[i + w] || mask[i + 1]) out.set(i % w, Math.floor(i / w), '#090b12');
        else if (mask[i - w] || mask[i - 1]) out.set(i % w, Math.floor(i / w), '#4b5063');
    }
    const sprite = out.toCanvas();
    windowPlates.set(plate, { sprite, rotation: wheelRotation });
    return sprite;
}

function finish(r, mask, seed, base = 3) {
    shadeStone(r, mask, { ramp: 'stone', base, seed, bevel: 1, cluster: 7 });
}

function addCracks(r, w, h, seed, count) {
    for (let i = 0; i < count; i++) {
        const x = 2 + Math.floor(hash2(i, seed, 5) * (w - 6));
        const y = 2 + Math.floor(hash2(seed, i, 6) * (h - 6));
        crack(r, x, y, 3 + Math.floor(hash2(i, i, seed) * 5), seed + i);
    }
}

// ─── 各原型形状语法 ─────────────────────────────────────────

function residue(w, h, seed, elite) {
    const r = new Raster(w, h);
    const c = Math.max(3, Math.round(w * 0.16));
    const mask = maskFromShapes(w, h, [{ poly: chamferRect(1, 2, w - 3, h - 3, c) }]);
    chipEdges(mask, seed, 0.06);
    finish(r, mask, seed);
    // Split basalt shell. Keep the broad lower face quiet under the live HP digits.
    const cx = w >> 1;
    const cy = Math.round(h * 0.44);
    const gr = Math.max(2, Math.round(w * 0.15));
    if (w >= 18 && h >= 18) {
        const ridge = Math.round(w * (0.35 + hash2(seed, 1) * 0.12));
        const ledge = Math.round(h * 0.17);
        for (let y = 3; y < cy + gr; y++) {
            for (let x = 3; x < w - 3; x++) {
                if (y < ledge + Math.max(0, ridge - x) * 0.32) r.paint(x, y, RAMPS.stone[5]);
                else if (x < ridge && y < cy + (ridge - x) * 0.46) r.paint(x, y, RAMPS.stone[4]);
                else if (x > cx && y < ledge + (x - cx) * 0.42) r.paint(x, y, RAMPS.stone[2]);
            }
        }
        r.line(4, Math.round(h * 0.64), cx - gr - 2, cy + 1, RAMPS.stone[1], 255, true);
        r.line(cx + gr + 1, cy - 1, w - 5, ledge + 1, RAMPS.stone[1], 255, true);
        r.line(ridge, ledge, cx - 1, cy - gr - 1, RAMPS.stone[6], 255, true);
    }
    roundSocket(r, cx, cy, gr + 2);
    gem(r, cx, cy, gr, elite ? 'blood' : 'fire', 'diamond');
    addCracks(r, w, h, seed, 2);
    if (elite) {
        brassBar(r, 3, 5, w - 6, 2);
        rivet(r, 4, h - 7);
        rivet(r, w - 7, h - 7);
    }
    inkOutline(r);
    return r;
}

function eliteGolem(w, h, seed) {
    // 有肩甲的磨石魔像躯干：上宽下窄 + 头部凸块 + 胸口大核
    const r = new Raster(w, h);
    const hw = Math.round(w * 0.28);
    const shapes = [
        { poly: chamferRect(1, Math.round(h * 0.18), w - 3, Math.round(h * 0.5), 3) }, // 肩
        { poly: chamferRect(Math.round(w * 0.18), Math.round(h * 0.45), Math.round(w * 0.62), Math.round(h * 0.5), 3) }, // 腰
        { poly: chamferRect(((w - hw) / 2) | 0, 1, hw, Math.round(h * 0.28), 2) }, // 头
    ];
    const mask = maskFromShapes(w, h, shapes);
    chipEdges(mask, seed, 0.05);
    finish(r, mask, seed, 3);
    const cx = (w / 2) | 0;
    const cy = Math.round(h * 0.5);
    const gr = Math.max(3, Math.round(w * 0.14));
    roundSocket(r, cx, cy, gr + 2);
    gem(r, cx, cy, gr, 'blood', 'round');
    // 眼缝
    const ey = Math.round(h * 0.14);
    for (let x = cx - 2; x <= cx + 2; x++) r.paint(x, ey, RAMPS.fire[4]);
    brassBar(r, 2, Math.round(h * 0.2), w - 5, 2);
    rivet(r, 3, Math.round(h * 0.36));
    rivet(r, w - 6, Math.round(h * 0.36));
    addCracks(r, w, h, seed, 2);
    inkOutline(r);
    return r;
}

function bastion(w, h, seed, elite) {
    // 三段横向磨石梁
    const r = new Raster(w, h);
    const seg = Math.floor((w - 2) / 3);
    const shapes = [];
    for (let i = 0; i < 3; i++) {
        const x = 1 + i * seg;
        const inset = i === 1 ? 0 : 2;
        shapes.push({ poly: chamferRect(x, 1 + inset, seg - 2, h - 3 - inset * 2, 3) });
    }
    const mask = maskFromShapes(w, h, shapes);
    chipEdges(mask, seed, 0.05);
    finish(r, mask, seed);
    // 连接扣
    for (let i = 1; i < 3; i++) {
        const x = 1 + i * seg - 3;
        brassBar(r, x, ((h / 2) | 0) - 3, 4, 2);
        brassBar(r, x, ((h / 2) | 0) + 2, 4, 2);
    }
    // 中央重甲核
    const cx = 1 + seg + ((seg - 2) / 2 | 0);
    const cy = (h / 2) | 0;
    const sw = Math.round(seg * 0.5);
    const sh = Math.round(h * 0.55);
    socket(r, cx - (sw >> 1), cy - (sh >> 1), sw, sh);
    gem(r, cx, cy, Math.max(2, Math.min(sw, sh) / 2 - 2 | 0), 'ice', 'hex');
    // 两侧铆钉槽
    for (const sx of [1 + (seg >> 1), 1 + 2 * seg + (seg >> 1) - 2]) {
        rivet(r, sx - 2, 5);
        rivet(r, sx - 2, h - 8);
    }
    addCracks(r, w, h, seed, 3);
    if (elite) brassBar(r, 3, 3, w - 7, 1);
    inkOutline(r);
    return r;
}

function maw(w, h, seed) {
    // 被掏空的圆角磨石胃囊 + 内嵌暗红吞噬腔
    const r = new Raster(w, h);
    const c = Math.round(w * 0.22);
    const mr = Math.round(Math.min(w, h) * 0.26);
    const cx = (w / 2) | 0;
    const cy = (h / 2) | 0;
    const mask = maskFromShapes(w, h, [{ poly: chamferRect(1, 1, w - 3, h - 3, c), cut: { disc: [cx, cy, mr] } }]);
    chipEdges(mask, seed, 0.05);
    finish(r, mask, seed);
    // 吞噬腔：螺旋暗红
    const B = RAMPS.blood;
    for (let y = -mr; y <= mr; y++) {
        for (let x = -mr; x <= mr; x++) {
            const d = Math.sqrt(x * x + y * y);
            if (d > mr + 0.4) continue;
            const a = Math.atan2(y, x);
            const band = Math.floor((a / (Math.PI * 2) * 3 + d / mr * 2.2) * 2) & 1;
            const idx = d < mr * 0.35 ? 0 : (band ? 1 : 2);
            r.set(cx + x, cy + y, B[idx]);
        }
    }
    r.set(cx, cy, B[4]);
    // 锯齿石牙（向内）
    const teeth = 8;
    for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2 + 0.2;
        for (let k = 0; k < 3; k++) {
            const rr = mr - k;
            const x = Math.round(cx + Math.cos(a) * rr);
            const y = Math.round(cy + Math.sin(a) * rr);
            r.set(x, y, RAMPS.stone[k === 0 ? 5 : 6]);
        }
    }
    addCracks(r, w, h, seed, 3);
    inkOutline(r);
    return r;
}

function deflector(w, h, seed) {
    // 低矮楔形盾石，前缘（上沿）青蓝偏折薄膜
    const r = new Raster(w, h);
    const top = Math.max(1, Math.round(h * 0.05));
    const mask = maskFromShapes(w, h, [{ poly: [[2, h - 2], [2, top + 4], [Math.round(w * 0.3), top], [w - Math.round(w * 0.3), top], [w - 3, top + 4], [w - 3, h - 2]] }]);
    chipEdges(mask, seed, 0.05);
    finish(r, mask, seed);
    // 薄膜槽
    for (let x = Math.round(w * 0.3); x < w - Math.round(w * 0.3); x++) {
        r.set(x, top - 1, RAMPS.cyan[5]);
        r.set(x, top - 2, RAMPS.cyan[3]);
    }
    for (let x = 4; x < w - 5; x += 6) socket(r, x, Math.round(h * 0.6), 3, 4);
    gem(r, (w / 2) | 0, Math.round(h * 0.62), Math.max(2, Math.round(h * 0.16)), 'cyan', 'diamond');
    addCracks(r, w, h, seed, 2);
    inkOutline(r);
    return r;
}

function echoSpire(w, h, seed) {
    // 细高共振石柱：纵向槽 + 顶部裂纹晶核 + 环形箍
    const r = new Raster(w, h);
    const cw = Math.round(w * 0.62);
    const x0 = ((w - cw) / 2) | 0;
    const mask = maskFromShapes(w, h, [
        { poly: [[w >> 1, 1], [x0 + cw, h * 0.20], [x0 + cw + 1, h - 3], [x0 - 1, h - 3], [x0, h * 0.20]] },
        { poly: chamferRect(x0 - 2, h - Math.round(h * 0.14) - 2, cw + 4, Math.round(h * 0.14), 2) },
    ]);
    chipEdges(mask, seed, 0.05);
    finish(r, mask, seed);
    for (let y = Math.round(h * 0.3); y < h - Math.round(h * 0.2); y++) {
        r.paint(x0 + 3, y, RAMPS.stone[1]);
        r.paint(x0 + cw - 4, y, RAMPS.stone[1]);
    }
    for (const yy of [0.38, 0.6, 0.8]) brassBar(r, x0, Math.round(h * yy), cw, 1);
    const cx = (w / 2) | 0;
    const cy = Math.round(h * 0.2);
    gem(r, cx, cy, Math.max(3, Math.round(cw * 0.3)), 'arcane', 'diamond');
    glowLine(r, cx, cy + 4, cx, Math.round(h * 0.75), 'arcane', 4);
    addCracks(r, w, h, seed, 2);
    inkOutline(r);
    return r;
}

function prism(w, h, seed) {
    // 竖直折光棱柱：左右切面明暗分开，中线白色折射
    const r = new Raster(w, h);
    const cx = (w / 2) | 0;
    const pw = Math.round(w * 0.42);
    const pts = [[cx, 1], [cx + pw, h >> 1], [cx, h - 2], [cx - pw, h >> 1]];
    const mask = maskFromShapes(w, h, [{ poly: pts }]);
    finish(r, mask, seed, 3);
    // 右切面压暗一级
    for (let y = 0; y < h; y++) for (let x = cx + 1; x < w; x++) if (r.solid(x, y) && hash2(x, y, seed) > 0.25) r.paint(x, y, RAMPS.stone[2]);
    const V = RAMPS.volt;
    for (let y = Math.round(h * 0.12); y < h - Math.round(h * 0.12); y++) {
        r.paint(cx, y, V[5]);
        if (y % 7 < 3) r.paint(cx - 1, y, V[3]);
    }
    const core = prismCore(w, h);
    gem(r, cx, core.cy, core.radius, 'volt', 'diamond');
    inkOutline(r);
    return r;
}

function hive(w, h, seed) {
    // 多孔孵化石巢：孔洞里嵌卵囊
    const r = new Raster(w, h);
    const mask = maskFromShapes(w, h, [{ poly: chamferRect(1, 2, w - 3, h - 4, Math.round(w * 0.2)) }]);
    chipEdges(mask, seed, 0.06);
    finish(r, mask, seed);
    const holes = [[0.3, 0.22], [0.7, 0.3], [0.45, 0.5], [0.28, 0.75], [0.7, 0.72]];
    const hr = Math.max(3, Math.round(w * 0.11));
    holes.forEach(([fx, fy], i) => {
        const x = Math.round(w * fx);
        const y = Math.round(h * fy);
        roundSocket(r, x, y, hr + 1);
        gem(r, x, y + 1, hr - 1, i % 2 ? 'rose' : 'venom', 'round');
    });
    addCracks(r, w, h, seed, 2);
    inkOutline(r);
    return r;
}

function carrier(w, h, seed) {
    // 拱门形载具：中下挖空，柱身与拱顶嵌青色核
    const r = new Raster(w, h);
    const ox = Math.round(w * 0.3);
    const oh = Math.round(h * 0.55);
    const mask = maskFromShapes(w, h, [{ poly: chamferRect(1, 1, w - 3, h - 2, 4), cut: { poly: chamferRect(ox, h - oh, w - ox * 2 - 1, oh + 2, 3) } }]);
    chipEdges(mask, seed, 0.05);
    finish(r, mask, seed);
    // 黄铜拱线
    brassBar(r, ox - 2, h - oh - 3, w - ox * 2 + 3, 1);
    const gr = Math.max(2, Math.round(h * 0.09));
    gem(r, (w / 2) | 0, Math.round(h * 0.2), gr + 1, 'cyan', 'hex');
    gem(r, Math.round(ox * 0.5), Math.round(h * 0.7), gr, 'cyan', 'round');
    gem(r, w - Math.round(ox * 0.5) - 1, Math.round(h * 0.7), gr, 'cyan', 'round');
    for (let y = Math.round(h * 0.35); y < h - 4; y++) {
        r.paint(Math.round(ox * 0.5), y, RAMPS.cyan[3]);
        r.paint(w - Math.round(ox * 0.5) - 1, y, RAMPS.cyan[3]);
    }
    addCracks(r, w, h, seed, 3);
    inkOutline(r);
    return r;
}

function siege(w, h, seed) {
    // 履带磨石车：上部车身 + 下部履带 + 前铲 + 热管
    const r = new Raster(w, h);
    const th = Math.round(h * 0.28);
    const mask = maskFromShapes(w, h, [
        { poly: chamferRect(Math.round(w * 0.1), 2, Math.round(w * 0.78), h - th - 2, 4) },
        { poly: chamferRect(1, h - th - 1, w - 3, th, Math.round(th / 2)) },
    ]);
    chipEdges(mask, seed, 0.04);
    finish(r, mask, seed);
    // 履带：深色 + 节点
    const S = RAMPS.slate;
    for (let y = h - th; y < h - 2; y++) {
        for (let x = 2; x < w - 3; x++) {
            if (!r.solid(x, y)) continue;
            r.set(x, y, ((x + (y === h - th ? 0 : 1)) % 4 === 0) ? S[5] : S[2]);
        }
    }
    for (let x = 6; x < w - 6; x += Math.round(th * 0.9)) roundSocket(r, x, h - (th >> 1) - 1, Math.max(2, (th >> 1) - 2), 'slate');
    // 前铲（左侧黄铜楔）
    for (let y = 4; y < h - th; y++) {
        const span = Math.round((y / (h - th)) * w * 0.12);
        for (let x = 0; x < span; x++) r.set(1 + x, y, RAMPS.brass[x === 0 ? 5 : 3]);
    }
    // 热管
    for (let x = Math.round(w * 0.3); x < Math.round(w * 0.8); x++) {
        r.paint(x, Math.round(h * 0.22), RAMPS.fire[4]);
        r.paint(x, Math.round(h * 0.22) + 1, RAMPS.fire[2]);
    }
    gem(r, Math.round(w * 0.6), Math.round((h - th) * 0.55), Math.max(2, Math.round(h * 0.1)), 'fire', 'hex');
    addCracks(r, w, h - th, seed, 2);
    inkOutline(r);
    return r;
}

function gravityWell(w, h, seed) {
    // 三层环形炉心：外环 / 中环 / 黑核 + 向心刻线
    const r = new Raster(w, h);
    const cx = (w / 2) | 0;
    const cy = (h / 2) | 0;
    const R0 = Math.min(cx, cy) - 2;
    const R1 = Math.round(R0 * 0.68);
    const R2 = Math.round(R0 * 0.36);
    const outer = maskFromShapes(w, h, [{ poly: chamferRect(cx - R0, cy - R0, R0 * 2, R0 * 2, Math.round(R0 * 0.55)), cut: { disc: [cx, cy, R1 + 1] } }]);
    chipEdges(outer, seed, 0.04);
    finish(r, outer, seed, 3);
    const mid = maskFromShapes(w, h, [{ disc: [cx, cy, R1 - 1], cut: { disc: [cx, cy, R2 + 1] } }]);
    shadeStone(r, mid, { ramp: 'stone', base: 4, seed: seed + 1, bevel: 1 });
    const A = RAMPS.arcane;
    r.disc(cx, cy, R2, A[0]);
    r.ring(cx, cy, R2, A[3]);
    r.set(cx, cy, A[6]);
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        r.line(Math.round(cx + Math.cos(a) * (R1 - 2)), Math.round(cy + Math.sin(a) * (R1 - 2)),
            Math.round(cx + Math.cos(a) * (R2 + 2)), Math.round(cy + Math.sin(a) * (R2 + 2)), A[4], 255, true);
    }
    inkOutline(r);
    return r;
}

const BUILDERS = { residue, eliteGolem, bastion, maw, deflector, echoSpire, prism, hive, carrier, siege, gravityWell, boss };

export function hasEnemyArchetype(id) {
    return !!BUILDERS[id];
}

export const ENEMY_ARCHETYPE_IDS = Object.freeze(Object.keys(BUILDERS));

/** 纯栅格构建（不依赖 DOM），供测试与离线检查使用 */
export function buildEnemyRaster(archetype, w, h, seed = 1, elite = false, theme = undefined) {
    const fn = BUILDERS[archetype];
    if (!fn) throw new Error(`unknown archetype ${archetype}`);
    return carveArchetype(fn(Math.max(8, w | 0), Math.max(8, h | 0), seed, elite, theme), archetype);
}

/**
 * 取敌人精灵（缓存）。
 * @param {{archetype:string, w:number, h:number, elite?:boolean, seed?:number}} o w/h 为美术像素
 */
export function getEnemySprite(o) {
    const arch = BUILDERS[o.archetype] ? o.archetype : 'residue';
    const w = Math.max(8, o.w | 0);
    const h = Math.max(8, o.h | 0);
    const v = Math.abs(o.seed | 0) % VARIANTS;
    const key = `${arch}|${w}x${h}|${o.elite ? 'e' : 'n'}|${v}|${o.theme || ''}`;
    let c = _cache.get(key);
    if (!c) {
        const seed = 1013 + v * 7919 + w * 31 + h;
        const r = buildEnemyRaster(arch, w, h, seed, !!o.elite, o.theme);
        c = r.toCanvas();
        _cache.set(key, c);
        if (_cache.size > 256) _cache.delete(_cache.keys().next().value);
    }
    return c;
}
