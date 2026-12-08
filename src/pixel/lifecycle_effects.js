/**
 * src/pixel/lifecycle_effects.js — 短生命周期战斗特效的像素绘制分支
 *
 * 只读取现有特效对象并在缓冲像素网格上绘制：
 * - 不推进时钟、不改命中/伤害/掉落，不创建粒子或预算对象；
 * - 全部使用整数像素块/折线，source-over，无渐变、无 shadowBlur；
 * - 当前 CTM 只用于把世界坐标投影到缓冲像素，绘制阶段固定为单位变换。
 *
 * 高/中/低只减少枝、渣、余焰数量；中心位移、方向、主机事件与消失帧保持。
 * @module pixel/lifecycle_effects
 */
import { EMOJI_RE, emojiIconSpec } from './art_registry_data.js';
import { getIcon } from './icons.js';
import { INK, RAMPS, UI } from './palette.js';
import { getPixelTextCanvas, measurePixelText } from './pixel_font.js';

const QUALITY_DETAIL = Object.freeze({
    high: {
        dust: 6, shards: 7, embers: 10, fireRidges: 8, iceBranches: 6, iceTwigs: 2,
        healStems: 5, healPetals: 5, healMotes: 5, trail: 3, echoGaps: 2,
    },
    medium: {
        dust: 4, shards: 5, embers: 6, fireRidges: 6, iceBranches: 5, iceTwigs: 1,
        healStems: 4, healPetals: 4, healMotes: 2, trail: 2, echoGaps: 2,
    },
    low: {
        dust: 2, shards: 4, embers: 3, fireRidges: 4, iceBranches: 4, iceTwigs: 0,
        healStems: 2, healPetals: 3, healMotes: 0, trail: 1, echoGaps: 1,
    },
});

const DEATH_DETAIL = Object.freeze({
    high: { debris: 6, bossPieces: 8 },
    medium: { debris: 3, bossPieces: 6 },
    low: { debris: 0, bossPieces: 4 },
});

function qualityName() {
    const q = globalThis.game?.perfQualityLevel || globalThis.window?.game?.perfQualityLevel || 'high';
    return QUALITY_DETAIL[q] ? q : 'high';
}

function qualityDetail() {
    return QUALITY_DETAIL[qualityName()];
}

function clamp01(v) {
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function hash(i, seed = 0) {
    let h = (i | 0) * 374761393 + (seed | 0) * 668265263;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function project(m, x, y) {
    return {
        x: Math.round(m.a * x + m.c * y + m.e),
        y: Math.round(m.b * x + m.d * y + m.f),
        s: Math.hypot(m.a, m.b) || 1,
    };
}

function withPixels(ctx, draw) {
    const m = ctx.getTransform();
    const inheritedAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = inheritedAlpha;
    draw(m);
    ctx.restore();
}

function px(g, x, y, color, alpha = 1) {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
}

function block(g, x, y, w, h, color, alpha = 1) {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function line(g, x0, y0, x1, y1, color, alpha = 1, thickness = 1) {
    if (![x0, y0, x1, y1].every(Number.isFinite)) return;
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    const t = Math.max(1, thickness | 0);
    let err = dx + dy;
    g.globalAlpha = alpha;
    g.fillStyle = color;
    for (;;) {
        g.fillRect(x0, y0, t, t);
        if (x0 === x1 && y0 === y1) break;
        const e2 = err * 2;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
    }
}

function poly(g, points, color, alpha = 1) {
    if (!points || points.length < 3) return;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, p[1]);
    }
    g.globalAlpha = alpha;
    g.fillStyle = color;
    for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
        const hits = [];
        for (let i = 0; i < points.length; i++) {
            const a = points[i];
            const b = points[(i + 1) % points.length];
            if ((a[1] <= y + 0.5 && b[1] > y + 0.5) || (b[1] <= y + 0.5 && a[1] > y + 0.5)) {
                hits.push(a[0] + (y + 0.5 - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
            }
        }
        hits.sort((a, b) => a - b);
        for (let i = 0; i + 1 < hits.length; i += 2) {
            const x0 = Math.ceil(hits[i] - 0.5);
            const x1 = Math.floor(hits[i + 1] - 0.5);
            if (x1 >= x0) g.fillRect(x0, y, x1 - x0 + 1, 1);
        }
    }
}

function rotatedPoint(cx, cy, angle, lx, ly) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [Math.round(cx + lx * c - ly * s), Math.round(cy + lx * s + ly * c)];
}

function octPoint(cx, cy, radius, angle) {
    const step = Math.PI / 4;
    const k = Math.round(angle / step);
    const snapped = k * step;
    return [
        Math.round(cx + Math.cos(snapped) * radius),
        Math.round(cy + Math.sin(snapped) * radius),
    ];
}

function octRingArc(g, cx, cy, radius, start, span, color, alpha) {
    const steps = Math.max(2, Math.ceil(Math.abs(span) * radius * 0.7));
    let prev = octPoint(cx, cy, radius, start);
    for (let i = 1; i <= steps; i++) {
        const p = octPoint(cx, cy, radius, start + span * i / steps);
        line(g, prev[0], prev[1], p[0], p[1], color, alpha, 1);
        prev = p;
    }
}

function sourceSize(source, scale, fallbackW = 24, fallbackH = 22) {
    const sw = Math.max(8, Math.round((source?.width || fallbackW) * scale));
    const sh = Math.max(8, Math.round((source?.height || fallbackH) * scale));
    return {
        w: Math.min(96, sw),
        h: Math.min(84, sh),
        k: Math.max(0.72, Math.min(2.4, Math.max(sw / 26, sh / 24))),
    };
}

function deathDetail() {
    return DEATH_DETAIL[qualityName()];
}

function makeFxCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w | 0), Math.max(1, h | 0));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, w | 0);
    canvas.height = Math.max(1, h | 0);
    return canvas;
}

/**
 * 旧调用只有尺寸元数据时生成一块暗岩替身。真实战斗永远优先消费致死前捕获的原体。
 */
function makeFallbackDeathBody(e) {
    const src = sourceSize(e.sourceSnapshot, 1, e.tier === 'boss' ? 82 : e.tier === 'elite' ? 38 : 26, e.tier === 'boss' ? 70 : e.tier === 'elite' ? 34 : 22);
    const canvas = makeFxCanvas(src.w, src.h);
    const g = canvas.getContext('2d');
    const flipped = Math.cos(e.normalSplitAngle || e.eliteFractureAngle || 0) < 0;
    for (let y = 3; y < src.h - 3; y++) {
        const t = y / Math.max(1, src.h - 1);
        const crown = 1 - Math.abs(t - 0.38) * 0.34;
        const jag = ((y + (flipped ? 1 : 0)) % 7 === 0) ? 1 : 0;
        const half = Math.max(3, Math.floor((src.w * 0.34 + (y & 3)) * crown)) - jag;
        const x = Math.floor(src.w / 2 - half);
        const w = Math.max(2, half * 2 + jag);
        block(g, x, y, w, 1, y < 7 ? RAMPS.stone[5] : (y > src.h - 8 ? RAMPS.stone[1] : RAMPS.stone[3]));
        if ((y & 3) === 1) block(g, x + 1, y, Math.max(1, w - 3), 1, RAMPS.stone[4]);
    }
    for (let y = 5; y < src.h - 5; y++) {
        for (let i = 0; i < 3; i++) {
            const x = 3 + Math.round(hash(i + y * 7, 71) * (src.w - 6));
            const ox = flipped ? src.w - 1 - x : x;
            if (((y + i) & 3) === 0) px(g, ox, y, RAMPS.stone[6], 0.72);
        }
    }
    if (e.tier === 'elite') {
        block(g, Math.round(src.w * 0.31), 8, Math.max(3, Math.round(src.w * 0.38)), 2, '#d29c2a', 0.78);
        px(g, Math.round(src.w * 0.42), 5, '#f0c766');
        px(g, Math.round(src.w * 0.62), 6, '#f0c766');
    } else if (e.tier === 'boss') {
        const cx = src.w / 2;
        const cy = src.h / 2;
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            const x = Math.round(cx + Math.cos(a) * src.w * 0.27);
            const y = Math.round(cy + Math.sin(a) * src.h * 0.27);
            block(g, x - 1, y - 1, 2, 2, RAMPS.slate[5], 0.8);
        }
    }
    return canvas;
}

function hexRgb(color) {
    const value = Number.parseInt(String(color).replace('#', ''), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function buildPartitionedDeathArt(source, count, classify, palette) {
    const w = source.width;
    const h = source.height;
    const base = makeFxCanvas(w, h);
    const baseCtx = base.getContext('2d', { willReadFrequently: true });
    baseCtx.imageSmoothingEnabled = false;
    baseCtx.drawImage(source, 0, 0);
    const image = baseCtx.getImageData(0, 0, w, h);
    const src = image.data;
    const owner = new Int16Array(w * h);
    owner.fill(-1);
    const pieces = Array.from({ length: count }, () => {
        const canvas = makeFxCanvas(w, h);
        const g = canvas.getContext('2d');
        return { canvas, image: g.createImageData(w, h) };
    });
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const index = y * w + x;
            const p = index * 4;
            if (!src[p + 3]) continue;
            const part = Math.max(0, Math.min(count - 1, classify(x, y, w, h) | 0));
            owner[index] = part;
            const dst = pieces[part].image.data;
            dst[p] = src[p];
            dst[p + 1] = src[p + 1];
            dst[p + 2] = src[p + 2];
            dst[p + 3] = src[p + 3];
        }
    }
    const seamColor = hexRgb(palette.seam);
    const glintColor = hexRgb(palette.glint);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const index = y * w + x;
            const part = owner[index];
            if (part < 0) continue;
            const left = x > 0 ? owner[index - 1] : -1;
            const right = x + 1 < w ? owner[index + 1] : -1;
            const up = y > 0 ? owner[index - w] : -1;
            const down = y + 1 < h ? owner[index + w] : -1;
            if ((left >= 0 && left !== part) || (right >= 0 && right !== part)
                || (up >= 0 && up !== part) || (down >= 0 && down !== part)) {
                const dst = pieces[part].image.data;
                const p = index * 4;
                const color = ((x + y + part) & 3) === 0 ? glintColor : seamColor;
                dst[p] = color[0];
                dst[p + 1] = color[1];
                dst[p + 2] = color[2];
            }
        }
    }
    for (const piece of pieces) piece.canvas.getContext('2d').putImageData(piece.image, 0, 0);
    const piecePixels = pieces.map(piece => {
        let count = 0;
        for (let i = 3; i < piece.image.data.length; i += 4) {
            if (piece.image.data[i]) count++;
        }
        return count;
    });
    return { w, h, pieces: pieces.map(piece => piece.canvas), piecePixels };
}

function buildVenomDeathArt(source) {
    const w = source.width;
    const h = source.height;
    const canvas = makeFxCanvas(w, h);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = false;
    g.drawImage(source, 0, 0);
    const image = g.getImageData(0, 0, w, h);
    const data = image.data;
    const targetHoles = qualityName() === 'high' ? 5 : qualityName() === 'medium' ? 4 : 3;
    const slotSets = {
        5: [[0.26, 0.31], [0.69, 0.28], [0.38, 0.54], [0.72, 0.67], [0.23, 0.72]],
        4: [[0.27, 0.31], [0.69, 0.31], [0.31, 0.68], [0.69, 0.67]],
        3: [[0.28, 0.34], [0.69, 0.35], [0.49, 0.7]],
    };
    const holeShapes = [
        [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1]],
        [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 1]],
        [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1]],
        [[0, 0], [0, 1], [-1, 0], [1, 0], [1, -1]],
        [[0, 0], [-1, 1], [0, 1], [1, 0], [0, -1]],
    ];
    const holes = [];
    for (let i = 0; i < targetHoles; i++) {
        const slot = slotSets[targetHoles][i];
        let hx = -1;
        let hy = -1;
        for (let attempt = 0; attempt < 49; attempt++) {
            const ax = attempt % 7 - 3;
            const ay = Math.floor(attempt / 7) - 3;
            const tx = Math.max(2, Math.min(w - 3, Math.round(slot[0] * w + ax + (hash(i, 83) - 0.5) * 3)));
            const ty = Math.max(2, Math.min(h - 3, Math.round(slot[1] * h + ay + (hash(i, 89) - 0.5) * 3)));
            const p = (ty * w + tx) * 4;
            if (!data[p + 3]) continue;
            if (holes.some(hole => Math.hypot(hole.x - tx, hole.y - ty) < 8)) continue;
            hx = tx;
            hy = ty;
            break;
        }
        if (hx < 0) continue;
        const cleared = [];
        for (const [dx, dy] of holeShapes[i % holeShapes.length]) {
            const x = hx + dx;
            const y = hy + dy;
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const p = (y * w + x) * 4;
            if (!data[p + 3]) continue;
            data[p + 3] = 0;
            cleared.push([x, y]);
        }
        const edges = new Map();
        for (const [x, y] of cleared) {
            for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const p = (ny * w + nx) * 4;
                if (!data[p + 3]) continue;
                data[p] = 132;
                data[p + 1] = 204;
                data[p + 2] = 22;
                edges.set(ny * w + nx, [nx, ny]);
            }
        }
        if (cleared.length >= 3) holes.push({ x: hx, y: hy, edges: [...edges.values()] });
    }
    g.putImageData(image, 0, 0);
    return { w, h, shell: canvas, holes };
}

function ensureDeathArt(e, kind) {
    if (e._deathArt) return e._deathArt;
    const snapshot = e.sourceSnapshot;
    const source = snapshot?.captureCanvas || makeFallbackDeathBody(e);
    if (kind === 'venom') {
        const venom = buildVenomDeathArt(source);
        e._deathArt = { ...venom, kind, synthetic: !snapshot?.captureCanvas };
        return e._deathArt;
    }
    let count = 2;
    let classify;
    if (kind === 'elite') {
        count = 4;
        classify = (x, y, w, h) => {
            const nx = (x + 0.5) / w;
            const ny = (y + 0.5) / h;
            const headEdge = 0.35 + (x % 7 === 0 ? 0.035 : (x % 5 === 0 ? -0.022 : 0));
            if (ny < headEdge) return 0;
            const leftEdge = 0.38 + (y % 6 === 0 ? 0.025 : 0);
            const rightEdge = 0.62 - (y % 7 === 0 ? 0.025 : 0);
            if (nx < leftEdge) return 1;
            if (nx > rightEdge) return 2;
            return 3;
        };
    } else if (kind === 'boss') {
        count = deathDetail().bossPieces;
        classify = (x, y, w, h) => {
            const dx = x + 0.5 - w / 2;
            const dy = y + 0.5 - h / 2;
            let a = Math.atan2(dy, dx) + Math.PI;
            a += Math.sin(x * 0.31 + y * 0.47) * 0.035;
            return Math.floor(a / (Math.PI * 2) * count) % count;
        };
    } else {
        const flip = Math.cos(e.normalSplitAngle || 0) < 0 ? -1 : 1;
        classify = (x, y, w, h) => {
            const nx = (x + 0.5) / w - 0.5;
            const ny = (y + 0.5) / h - 0.5;
            const stair = (y % 6 === 0 ? 0.018 : (y % 4 === 0 ? -0.012 : 0));
            return nx + flip * 0.2 * ny + flip * stair < 0 ? 0 : 1;
        };
    }
    e._deathArt = {
        ...buildPartitionedDeathArt(source, count, classify, deathPalette(e)),
        kind,
        synthetic: !snapshot?.captureCanvas,
    };
    return e._deathArt;
}

function deathProgress(e) {
    return clamp01(1 - e.life);
}

function deathFade(e, start) {
    const p = deathProgress(e);
    return p <= start ? 1 : clamp01(1 - (p - start) / Math.max(0.001, 0.98 - start) * 0.96);
}

function deathPalette(e) {
    if (thermalTint(e.sourceSnapshot, e.variant) === 'ice') return { seam: '#8fcbff', glint: '#d8efff' };
    if (thermalTint(e.sourceSnapshot, e.variant) === 'fire') return { seam: '#857b7c', glint: '#d29c2a' };
    if (e.tier === 'elite' || e.tier === 'boss') return { seam: '#857b7c', glint: '#d29c2a' };
    return { seam: '#857b7c', glint: '#aa9f9b' };
}

function deathTargetSize(e, art, s) {
    const snapshot = e.sourceSnapshot || {};
    const worldW = Number(snapshot.bodyWidth) || Number(snapshot.width) || art.w;
    const worldH = Number(snapshot.bodyHeight) || Number(snapshot.height) || art.h;
    return {
        w: Math.max(4, Math.round(worldW * s)),
        h: Math.max(4, Math.round(worldH * s)),
    };
}

function drawDeathPiece(g, canvas, art, x, y, targetW, targetH, alpha) {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = false;
    g.drawImage(canvas, 0, 0, art.w, art.h, Math.round(x), Math.round(y), targetW, targetH);
}

function drawDeathDebris(g, e, cx, cy, width, height, alpha) {
    const detail = deathDetail();
    const p = deathProgress(e);
    for (let i = 0; i < detail.debris; i++) {
        const side = i & 1 ? -1 : 1;
        const dx = side * Math.round(width * (0.23 + hash(i, 101) * 0.22) + p * (2 + hash(i, 103) * 5));
        const dy = Math.round(height * (hash(i, 107) - 0.45) + p * (3 + hash(i, 109) * 7));
        px(g, cx + dx, cy + dy, i & 1 ? RAMPS.stone[5] : RAMPS.stone[3], alpha * (0.66 - i * 0.035));
    }
}

function thermalTint(source, variant) {
    if (variant === 'venom') return 'venom';
    if (source?.isFrozen || (source?.temp ?? 0) <= -80) return 'ice';
    if ((source?.temp ?? 0) >= 100) return 'fire';
    return null;
}

function drawThermalEdge(g, cx, cy, w, h, source, variant, alpha) {
    const tint = thermalTint(source, variant);
    if (!tint) return;
    const R = RAMPS[tint];
    if (tint === 'ice') {
        block(g, cx - w / 2 + 1, cy - h / 2 + 1, w - 2, 1, R[5], alpha * 0.82);
        line(g, cx - w / 3, cy, cx, cy - h / 3, R[4], alpha * 0.7, 1);
    } else if (tint === 'fire') {
        block(g, cx - w / 2, cy + h / 2 - 2, w, 1, R[3], alpha * 0.85);
        for (let i = 0; i < 3; i++) {
            const x = cx - w / 3 + Math.round(i * w / 3);
            line(g, x, cy + h / 2 - 2, x + (i & 1 ? 1 : -1), cy + h / 2 - 5, R[i === 1 ? 5 : 4], alpha * 0.8, 1);
        }
    } else {
        line(g, cx - w / 3, cy - h / 4, cx + w / 3, cy + h / 4, R[4], alpha * 0.75, 1);
    }
}

function drawNormalDeath(g, e, cx, cy, scale, inheritedAlpha = 1) {
    const art = ensureDeathArt(e, 'normal');
    const size = deathTargetSize(e, art, scale);
    const p = deathProgress(e);
    const separation = Math.round(Math.min(6, Math.max(2, size.w * 0.1)) * clamp01((p - 0.025) / 0.23));
    const fall = Math.round(clamp01(p) * 3);
    const ox = Math.round(cx - size.w / 2) - cx;
    const oy = Math.round(cy - size.h / 2) - cy;
    const positions = [[ox - separation, oy + (p > 0.03 ? fall : 0)], [ox + separation, oy + (p > 0.03 ? fall + (p > 0.16 ? 1 : 0) : 0)]];
    const fade = deathFade(e, 0.42);
    const alpha = inheritedAlpha * fade;
    for (let i = 0; i < art.pieces.length; i++) {
        drawDeathPiece(g, art.pieces[i], art, cx + positions[i][0], cy + positions[i][1], size.w, size.h, alpha);
    }
    if (p > 0.1) drawDeathDebris(g, e, cx, cy, size.w, size.h, alpha * 0.78);
}

function drawEliteDeath(g, e, cx, cy, scale, inheritedAlpha = 1) {
    const art = ensureDeathArt(e, 'elite');
    const size = deathTargetSize(e, art, scale);
    const p = deathProgress(e);
    const spread = Math.round(Math.min(7, Math.max(2, size.w * 0.1)) * clamp01((p - 0.045) / 0.28));
    const lift = clamp01(p * 1.4);
    const ox = Math.round(cx - size.w / 2) - cx;
    const oy = Math.round(cy - size.h / 2) - cy;
    const positions = [
        [ox - Math.round(spread * 0.35), oy - Math.round(spread * 0.55 + lift)],
        [ox - spread, oy + Math.round(spread * 0.22 + lift * 2)],
        [ox + spread, oy + Math.round(spread * 0.2 + lift * 2)],
        [ox + Math.round(spread * 0.45), oy + Math.round(spread * 0.72 + lift * 3)],
    ];
    const fade = deathFade(e, 0.46);
    const alpha = inheritedAlpha * fade;
    for (let i = 0; i < art.pieces.length; i++) {
        const pos = positions[i] || positions[positions.length - 1];
        drawDeathPiece(g, art.pieces[i], art, cx + pos[0], cy + pos[1], size.w, size.h, alpha);
    }
    if (p > 0.1) drawDeathDebris(g, e, cx, cy, size.w, size.h, alpha * 0.82);
}

function drawBossDeath(g, e, cx, cy, scale, inheritedAlpha = 1) {
    const art = ensureDeathArt(e, 'boss');
    const size = deathTargetSize(e, art, scale);
    const p = deathProgress(e);
    const open = clamp01((p - 0.18) / 0.5);
    const distance = Math.round(Math.min(26, Math.max(5, size.w * 0.16)) * open);
    const ox = Math.round(cx - size.w / 2) - cx;
    const oy = Math.round(cy - size.h / 2) - cy;
    const positions = art.pieces.map((_, i) => {
        const angle = Math.PI * 2 * i / art.pieces.length;
        const wobble = Math.round((hash(i, 113) - 0.5) * 2);
        return [
            ox + Math.round(Math.cos(angle) * (distance + wobble)),
            oy + Math.round(Math.sin(angle) * (distance + wobble) + open * open * 5),
        ];
    });
    const fade = deathFade(e, 0.54);
    const alpha = inheritedAlpha * fade;
    for (let i = 0; i < art.pieces.length; i++) {
        const pos = positions[i];
        drawDeathPiece(g, art.pieces[i], art, cx + pos[0], cy + pos[1], size.w, size.h, alpha);
    }
    const voidGrowth = clamp01((p - 0.3) / 0.42);
    if (voidGrowth > 0) {
        const radius = Math.max(2, Math.round(Math.min(size.w, size.h) * (0.08 + voidGrowth * 0.17)));
        const points = [];
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            const r = radius + ((i * 3 + Math.round(p * 9)) % 2);
            points.push([cx + Math.round(Math.cos(a) * r), cy + Math.round(Math.sin(a) * r)]);
        }
        poly(g, points, INK, alpha * 0.96);
        for (let i = 0; i < points.length; i++) {
            const a = points[i];
            const b = points[(i + 1) % points.length];
            line(g, a[0], a[1], b[0], b[1], deathPalette(e).seam, alpha * 0.72, 1);
        }
    }
    if (p > 0.1) drawDeathDebris(g, e, cx, cy, size.w, size.h, alpha * 0.84);
}

function drawVenomDeath(g, e, cx, cy, scale, inheritedAlpha = 1) {
    const art = ensureDeathArt(e, 'venom');
    const size = deathTargetSize(e, art, scale);
    const p = deathProgress(e);
    const shrink = p < 0.48 ? 1 : 1 - clamp01((p - 0.48) / 0.5) * 0.12;
    const targetW = Math.max(4, Math.round(size.w * shrink));
    const targetH = Math.max(4, Math.round(size.h * shrink));
    const fade = deathFade(e, 0.44);
    const alpha = inheritedAlpha * fade;
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = false;
    g.drawImage(art.shell, 0, 0, art.w, art.h, Math.round(cx - targetW / 2), Math.round(cy - targetH / 2), targetW, targetH);
    for (let i = 0; i < art.holes.length; i++) {
        const hole = art.holes[i];
        const localX = cx - targetW / 2 + hole.x / art.w * targetW;
        const localY = cy - targetH / 2 + hole.y / art.h * targetH;
        const drip = Math.round((p * 14 + i * 3) % 8);
        const edge = hole.edges[(Math.round(p * 24) + i * 5) % Math.max(1, hole.edges.length)] || [hole.x, hole.y];
        px(g, cx - targetW / 2 + edge[0] / art.w * targetW, cy - targetH / 2 + edge[1] / art.h * targetH, RAMPS.venom[5], alpha * 0.9);
        block(g, Math.round(localX), Math.round(localY + drip), 1, drip > 5 ? 1 : 2, i & 1 ? RAMPS.venom[4] : RAMPS.venom[5], alpha * 0.88);
    }
}

function drawDeathExplosion(g, e, m) {
    const p = project(m, e.x, e.y);
    const inheritedAlpha = Number.isFinite(g.globalAlpha) ? g.globalAlpha : 1;
    if (e.variant === 'venom') drawVenomDeath(g, e, p.x, p.y, p.s, inheritedAlpha);
    else if (e.tier === 'boss') drawBossDeath(g, e, p.x, p.y, p.s, inheritedAlpha);
    else if (e.tier === 'elite') drawEliteDeath(g, e, p.x, p.y, p.s, inheritedAlpha);
    else drawNormalDeath(g, e, p.x, p.y, p.s, inheritedAlpha);
}

function drawFireWave(g, e, m) {
    const c = project(m, e.x, e.y);
    const d = qualityDetail();
    const life = clamp01(e.life);
    const spread = Math.max(3, e.radius * c.s);
    for (let i = 0; i < d.fireRidges; i++) {
        const ang = e.seed + Math.PI * 2 * i / d.fireRidges + 0.18 * Math.sin(i * 4.7);
        const inner = Math.max(2, spread * (0.22 + (i % 3) * 0.05));
        const outer = spread * (0.78 + (i % 2) * 0.13);
        const mx = c.x + Math.cos(ang) * (inner + (outer - inner) * 0.48) + (i & 1 ? 2 : -2);
        const my = c.y + Math.sin(ang) * (inner + (outer - inner) * 0.48);
        const ox = c.x + Math.cos(ang) * outer;
        const oy = c.y + Math.sin(ang) * outer;
        line(g, c.x + Math.cos(ang) * inner, c.y + Math.sin(ang) * inner, mx, my, RAMPS.fire[4], life * 0.9, 1);
        line(g, mx, my, ox, oy, RAMPS.fire[3], life * 0.86, 1);
        line(g, mx + 1, my + 2, ox + 1, oy + 2, RAMPS.stone[0], life * 0.78, 1);
        const tx = Math.round(ox + Math.cos(ang) * 2);
        const ty = Math.round(oy - Math.abs(Math.sin(ang)) * 2 - 3);
        line(g, Math.round(ox), Math.round(oy), tx, ty, RAMPS.fire[5], life * 0.92, 1);
        px(g, tx, ty - 1, RAMPS.fire[6], life * 0.85);
        px(g, Math.round(ox), Math.round(oy) + 1, RAMPS.fire[1], life * 0.82);
    }
}

function drawIceWave(g, e, m) {
    const c = project(m, e.x, e.y);
    const d = qualityDetail();
    const life = clamp01(e.life);
    const spread = Math.max(4, e.radius * c.s);
    for (let i = 0; i < d.iceBranches; i++) {
        const ang = i * Math.PI * 2 / d.iceBranches + 0.31;
        const length = spread * (0.72 + hash(i, 37) * 0.24);
        const x = c.x + Math.cos(ang) * length;
        const y = c.y + Math.sin(ang) * length;
        line(g, c.x, c.y, x, y, RAMPS.ice[i % 2 ? 4 : 3], life * 0.92, 1);
        for (let j = 0; j < d.iceTwigs; j++) {
            const side = (j & 1 ? -1 : 1) * 0.62;
            const base = 0.52 + j * 0.12;
            const bx = c.x + Math.cos(ang) * length * base;
            const by = c.y + Math.sin(ang) * length * base;
            line(g, bx, by, bx + Math.cos(ang + side) * length * 0.24, by + Math.sin(ang + side) * length * 0.24, RAMPS.ice[2], life * 0.72, 1);
        }
        line(g, Math.round(x), Math.round(y), Math.round(x + Math.cos(ang) * 3), Math.round(y + Math.sin(ang) * 3), RAMPS.ice[5], life * 0.9, 1);
    }
    octRingArc(g, c.x, c.y, Math.max(2, spread * 0.45), 0, Math.PI * 1.5, RAMPS.ice[2], life * 0.52);
    px(g, c.x, c.y, RAMPS.ice[5], life);
}

function drawHealWave(g, e, m) {
    const c = project(m, e.x, e.y);
    const d = qualityDetail();
    const life = clamp01(e.life);
    const bloom = clamp01(e.bloom);
    const spread = Math.max(5, e.radius * 0.58);
    for (let i = 0; i < d.healStems; i++) {
        const ang = e.petalSpin + Math.PI * 2 * i / d.healStems + bloom * 0.2;
        const bend = Math.round((1 - bloom) * 2 + 1);
        const x = c.x + Math.cos(ang) * spread * (0.38 + bloom * 0.26);
        const y = c.y + Math.sin(ang) * spread * (0.38 + bloom * 0.26) - bend;
        line(g, c.x, c.y, Math.round(x), Math.round(y), RAMPS.mint[1], life * 0.6, 1);
    }
    for (let i = 0; i < d.healPetals; i++) {
        const ang = e.petalSpin + Math.PI * 2 * i / d.healPetals;
        const r = spread * (0.58 + bloom * 0.28);
        const x = c.x + Math.cos(ang) * r;
        const y = c.y + Math.sin(ang) * r;
        const petal = i & 1 ? RAMPS.rose[3] : RAMPS.rose[4];
        line(g, Math.round(x), Math.round(y), Math.round(x + Math.cos(ang) * (1 + bloom * 2)), Math.round(y + Math.sin(ang) * (1 + bloom * 2) - 1), petal, life * 0.82, 1);
        px(g, Math.round(x), Math.round(y), RAMPS.rose[5], life * 0.78);
        px(g, Math.round(x + Math.cos(ang) * 2), Math.round(y + Math.sin(ang) * 2 - 1), RAMPS.mint[4], life * 0.7);
    }
    for (let i = 0; i < d.healMotes; i++) {
        const ang = e.petalSpin + hash(i, 41) * Math.PI * 2;
        const r = spread * (0.25 + bloom * 0.55);
        px(g, c.x + Math.cos(ang) * r, c.y + Math.sin(ang) * r - 1, i & 1 ? RAMPS.rose[4] : RAMPS.mint[3], life * 0.55);
    }
    px(g, c.x, c.y, RAMPS.mint[5], life * 0.82);
}

function drawLightning(g, e, m) {
    const start = project(m, e.start.x, e.start.y);
    const end = project(m, e.end.x, e.end.y);
    const low = qualityName() === 'low';
    const visible = Math.min(e.segments.length, Math.floor(e.segments.length * clamp01(e.progress)));
    for (let i = 0; i < visible; i++) {
        const seg = e.segments[i];
        if (!seg || (low && seg.width < 2)) continue;
        const a = project(m, seg.p1.x, seg.p1.y);
        const b = project(m, seg.p2.x, seg.p2.y);
        line(g, a.x, a.y, b.x, b.y, RAMPS.arcane[4], Math.max(0, e.life) * seg.alpha * 0.72, 1);
        line(g, a.x, a.y, b.x, b.y, RAMPS.volt[5], Math.max(0, e.life) * seg.alpha, seg.width > 2 ? 2 : 1);
    }
    px(g, start.x, start.y, RAMPS.volt[RAMPS.volt.length - 1], Math.max(0, e.life));
    if (e.progress > 0.78) {
        for (let i = 0; i < 4; i++) {
            const ang = i * Math.PI / 2 + Math.PI / 4;
            line(g, end.x, end.y, end.x + Math.round(Math.cos(ang) * (i & 1 ? 3 : 2)), end.y + Math.round(Math.sin(ang) * (i & 1 ? 3 : 2)), i & 1 ? RAMPS.volt[5] : RAMPS.arcane[5], Math.max(0, e.life), 1);
        }
        px(g, end.x, end.y, RAMPS.volt[RAMPS.volt.length - 1], Math.max(0, e.life));
    }
}

function drawEchoRipple(g, e, m) {
    const c = project(m, e.x, e.y);
    const low = qualityName() === 'low';
    for (const rp of e.ripples) {
        const hit = project(m, e.x + rp.ox, e.y + rp.oy);
        for (let k = 0; k < 3; k++) {
            const age = rp.age - k * 80;
            if (age <= 0) continue;
            const prog = clamp01(age / (rp.maxLife * 0.7));
            const radius = Math.max(3, Math.round((5 + prog * 38) * c.s));
            const alpha = (1 - prog) * (k === 0 ? 0.72 : k === 1 ? 0.52 : 0.35);
            const gaps = low ? 1 : qualityDetail().echoGaps + 1;
            for (let side = 0; side < 8; side++) {
                if ((side + k) % (gaps + 1) === 0) continue;
                const start = side * Math.PI / 4 + 0.08;
                octRingArc(g, hit.x, hit.y, radius, start, Math.PI / 4 - 0.16, k === 0 ? RAMPS.ice[4] : RAMPS.ice[2], alpha);
            }
        }
        if (rp.echoLoc) {
            const prog = clamp01(rp.age / Math.max(1, rp.maxLife));
            const radius = Math.max(5, Math.round((9 + prog * 28) * c.s));
            for (let i = 0; i < 4; i++) {
                const ang = i * Math.PI / 2;
                const x = c.x + Math.round(Math.cos(ang) * radius);
                const y = c.y + Math.round(Math.sin(ang) * radius);
                line(g, x, y, x + Math.round(Math.cos(ang) * 4), y + Math.round(Math.sin(ang) * 4), RAMPS.ice[5], 1 - prog, 1);
                line(g, x + Math.round(Math.cos(ang + 1.57)), y + Math.round(Math.sin(ang + 1.57)), x + Math.round(Math.cos(ang - 1.57)), y + Math.round(Math.sin(ang - 1.57)), RAMPS.ice[3], (1 - prog) * 0.72, 1);
            }
        }
    }
}

function drawFiveBySeven(g, text, cx, by, color, alpha) {
    const c = getPixelTextCanvas(text, { font: '5x7', color, outline: INK, shadow: '#050409' });
    const x = Math.round(cx - c.width / 2);
    const y = Math.round(by - c.height / 2);
    block(g, x - 1, y - 1, c.width + 2, c.height + 2, INK, alpha * 0.78);
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = false;
    g.drawImage(c, x, y);
}

function drawFusionText(g, text, cx, by, color, alpha) {
    const base = '12px "Fusion Pixel 12px Proportional SC", sans-serif';
    g.font = base;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const runs = [];
    EMOJI_RE.lastIndex = 0;
    let last = 0;
    let m;
    while ((m = EMOJI_RE.exec(text))) {
        const spec = emojiIconSpec(m[0]);
        if (!spec) continue;
        if (m.index > last) runs.push({ text: text.slice(last, m.index) });
        runs.push({ icon: getIcon(spec[0], spec[1]) });
        last = m.index + m[0].length;
    }
    if (last < text.length) runs.push({ text: text.slice(last) });
    if (!runs.length) runs.push({ text });
    const widths = runs.map((run) => run.icon ? 9 : g.measureText(run.text).width);
    let x = Math.round(cx - widths.reduce((sum, w) => sum + w + (w === 9 ? 1 : 0), 0) / 2);
    const y = Math.round(by);
    block(g, x - 1, y - 7, widths.reduce((sum, w) => sum + w, 0) + runs.length + 1, 14, INK, alpha * 0.8);
    g.globalAlpha = alpha;
    g.fillStyle = color;
    for (let i = 0; i < runs.length; i++) {
        const run = runs[i];
        if (run.icon) {
            g.imageSmoothingEnabled = false;
            g.drawImage(run.icon, x, Math.round(y - 4), 9, 9);
            x += 10;
        } else {
            g.fillText(run.text, x, y);
            x += widths[i];
        }
    }
}

function drawFloatingText(g, e, m) {
    const p = project(m, e.pos.x, e.pos.y);
    const alpha = clamp01(e.life) * (e.isDamageNumber ? 0.94 : 1);
    const numeric = /^[0-9A-Z+\-×%.,:!/()\s]+$/i.test(String(e.text));
    if (e.iconImg && e.iconImg.complete && e.iconImg.naturalWidth > 0) {
        g.globalAlpha = alpha;
        g.imageSmoothingEnabled = false;
        g.drawImage(e.iconImg, p.x - 14, Math.round(p.y - 5), 9, 9);
    }
    if (numeric) drawFiveBySeven(g, String(e.text), p.x, p.y - 1, e.color || UI.textGold, alpha);
    else drawFusionText(g, String(e.text), p.x, p.y - 1, e.color || UI.textMain, alpha);
}

function drawEnergyOrb(g, e, m) {
    const count = Math.min(qualityDetail().trail, Math.max(0, e.trail.length - 1));
    for (let i = count; i >= 1; i--) {
        const p = project(m, e.trail[i].x, e.trail[i].y);
        const glyph = i === 1 ? 2 : 1;
        block(g, p.x - (glyph >> 1), p.y - (glyph >> 1), glyph, glyph, e.color, Math.max(0.18, e.trailAlpha * (0.9 + i * 0.22)));
    }
    const head = project(m, e.pos.x, e.pos.y);
    const s = e.baseSize > 1.35 ? 3 : 2;
    block(g, head.x - (s >> 1), head.y - (s >> 1), s, s, e.color, clamp01(e.coreAlpha));
    px(g, head.x, head.y - 1, '#ffffff', clamp01(e.coreAlpha) * 0.82);
}

/**
 * 在特效 draw() 的 Pixi/旧 Canvas 分支之前调用。
 * @param {'death'|'fire'|'ice'|'heal'|'lightning'|'echo'|'text'|'orb'} kind
 * @param {object} effect
 * @param {CanvasRenderingContext2D} ctx
 * @returns {boolean} 是否已由像素分支绘制
 */
export function drawPixelLifecycleEffect(kind, effect, ctx) {
    if (!effect || !ctx) return false;
    withPixels(ctx, (m) => {
        if (kind === 'death') drawDeathExplosion(ctx, effect, m);
        else if (kind === 'fire') drawFireWave(ctx, effect, m);
        else if (kind === 'ice') drawIceWave(ctx, effect, m);
        else if (kind === 'heal') drawHealWave(ctx, effect, m);
        else if (kind === 'lightning') drawLightning(ctx, effect, m);
        else if (kind === 'echo') drawEchoRipple(ctx, effect, m);
        else if (kind === 'text') drawFloatingText(ctx, effect, m);
        else if (kind === 'orb') drawEnergyOrb(ctx, effect, m);
    });
    return true;
}

export const _LIFECYCLE_QUALITY_DETAIL = QUALITY_DETAIL;
