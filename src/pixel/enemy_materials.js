/**
 * Persistent enemy materials drawn from the naked body alpha.
 * This module does not advance clocks or mutate combat, HP, RNG or defense state.
 */
import { CONFIG } from '../config.js';
import { readEnemyHealing } from '../combat/enemy_healing.js';
import { RAMPS, INK, rgba } from './palette.js';

const CACHE_LIMIT = 12;
const alphaCache = new WeakMap();
const variantCache = new WeakMap();
const QUALITY = Object.freeze({
    high: { pieces: 3, rings: 2, leaves: 3, rim: 2, inner: 4 },
    medium: { pieces: 2, rings: 1, leaves: 2, rim: 2, inner: 3 },
    low: { pieces: 1, rings: 1, leaves: 1, rim: 1, inner: 2 },
});

const clamp01 = (n) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;

function makeCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
}

function pixelLine(g, x0, y0, x1, y1, color, alpha = 1) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let error = dx + dy;
    g.globalAlpha = alpha;
    g.fillStyle = color;
    for (;;) {
        g.fillRect(x0, y0, 1, 1);
        if (x0 === x1 && y0 === y1) break;
        const step = error * 2;
        if (step >= dy) { error += dy; x0 += sx; }
        if (step <= dx) { error += dx; y0 += sy; }
    }
}

/** Alpha, silhouette bounds and near-edge classes are read once per body canvas. */
function readBodyAlpha(source) {
    const w = Math.max(1, source.width | 0);
    const h = Math.max(1, source.height | 0);
    const cached = alphaCache.get(source);
    if (cached?.w === w && cached?.h === h) return cached;
    let pixels;
    try {
        pixels = source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    } catch {
        return null;
    }
    const alpha = new Uint8Array(w * h);
    const solid = new Uint8Array(w * h);
    const left = new Int16Array(h);
    const right = new Int16Array(h);
    left.fill(-1);
    right.fill(-1);
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const index = y * w + x;
            alpha[index] = pixels[index * 4 + 3];
            if (alpha[index] < 24) continue;
            solid[index] = 1;
            if (left[y] < 0) left[y] = x;
            right[y] = x;
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
        }
    }
    const edge = new Uint8Array(w * h);
    const opaque = (x, y) => x >= 0 && y >= 0 && x < w && y < h && solid[y * w + x];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const index = y * w + x;
            if (!solid[index]) continue;
            for (let d = 1; d <= 4; d++) {
                if (!opaque(x - d, y) || !opaque(x + d, y) || !opaque(x, y - d) || !opaque(x, y + d)) {
                    edge[index] = d;
                    break;
                }
            }
        }
    }
    const info = {
        w,
        h,
        alpha,
        solid,
        left,
        right,
        edge,
        minX,
        minY,
        maxX: Math.max(minX, maxX),
        maxY: Math.max(minY, maxY),
    };
    alphaCache.set(source, info);
    return info;
}

function drawAegis(g, info, detail, low) {
    const cx = (info.minX + info.maxX) / 2;
    const cy = (info.minY + info.maxY) / 2;
    const colors = [RAMPS.cyan, RAMPS.rose, RAMPS.brass];
    for (let y = info.minY; y <= info.maxY; y++) {
        for (let x = info.minX; x <= info.maxX; x++) {
            const distance = info.edge[y * info.w + x];
            if (!distance || distance > detail.inner) continue;
            const angle = (Math.atan2(y + 0.5 - cy, x + 0.5 - cx) + Math.PI * 2) % (Math.PI * 2);
            const band = low ? (x < cx ? 0 : 1) : angle < 2.2 ? 0 : angle < 4.15 ? 1 : 2;
            const color = colors[band];
            const rim = distance <= detail.rim;
            g.fillStyle = rgba(rim ? color[5] : color[3], rim ? 0.62 : distance === detail.rim + 1 ? 0.28 : 0.14);
            g.fillRect(x, y, 1, 1);
        }
    }
}

function drawKnot(g, x, y, radius, detail, low) {
    for (let ring = 0; ring < detail.rings; ring++) {
        const r = Math.max(1, radius - ring);
        const steps = Math.max(8, Math.round(Math.PI * 2 * r * 0.8));
        for (let i = 0; i < steps; i++) {
            if ((i + ring * 3) % (low ? 5 : 7) === 0) continue;
            const a = i / steps * Math.PI * 2;
            g.fillStyle = ring ? RAMPS.brass[3] : RAMPS.brass[5];
            g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.78), 1, 1);
        }
    }
    pixelLine(g, x - radius, y, x + Math.max(1, radius - 1), y + 1, RAMPS.brass[0], 0.95);
    g.fillStyle = RAMPS.brass[1];
    g.fillRect(Math.round(x), Math.round(y), 2, 1);
}

function drawBud(g, x, y, growing, detail, low) {
    pixelLine(g, x, y, x, y - 3, RAMPS.brass[1]);
    pixelLine(g, x, y - 2, x - 1, y - 4, RAMPS.brass[3]);
    g.fillStyle = RAMPS.mint[4];
    g.fillRect(x - 1, y - 5, 1, 1);
    if (!growing) return;
    pixelLine(g, x, y - 2, x + 2, y - 5, RAMPS.brass[2]);
    g.fillStyle = RAMPS.mint[5];
    g.fillRect(x + 2, y - 6, 1, 1);
    if (!low && detail.leaves > 1) {
        pixelLine(g, x, y - 1, x - 2, y - 4, RAMPS.brass[2]);
        g.fillStyle = RAMPS.mint[4];
        g.fillRect(x - 3, y - 5, 1, 1);
    }
    if (!low && detail.leaves > 2) {
        g.fillStyle = RAMPS.brass[6];
        g.fillRect(x + 1, y - 4, 1, 1);
    }
}

function barkPiece(g, info, slot, detail, seed, ratio, cracks, bud) {
    g.globalAlpha = 1;
    const top = Math.max(info.minY, Math.round(slot.y0 * info.h));
    const bottom = Math.min(info.maxY, Math.round(slot.y1 * info.h));
    const base = Math.max(4, Math.round((info.maxX - info.minX + 1) * slot.width));
    let knotX = 0;
    let knotY = 0;
    let reachAtKnot = base;
    for (let y = top; y <= bottom; y++) {
        const t = (y - top) / Math.max(1, bottom - top);
        const edge = slot.side < 0 ? info.left[y] : info.right[y];
        if (edge < 0) continue;
        const taper = 0.68 + Math.sin(Math.PI * t) * 0.32;
        const ragged = ((y * 5 + seed + slot.order * 7) % 11) < 3 ? 1 : 0;
        const reach = Math.max(3, Math.round(base * taper * (0.72 + 0.28 * ratio)) + ragged);
        const x0 = slot.side < 0 ? edge : edge - reach + 1;
        const x1 = slot.side < 0 ? edge + reach - 1 : edge;
        const length = x1 - x0 + 1;
        g.fillStyle = RAMPS.brass[1];
        g.fillRect(x0, y, length, 1);
        g.fillStyle = RAMPS.brass[2];
        g.fillRect(x0 + (slot.side < 0 ? 1 : 0), y, Math.max(0, length - 1), 1);
        const lip = Math.max(1, Math.round(length * 0.22));
        g.fillStyle = RAMPS.brass[4];
        g.fillRect(slot.side < 0 ? x1 - lip : x0, y, lip, 1);
        if ((y + seed) % 9 < 4) {
            const groove = slot.side < 0 ? x0 + Math.max(2, Math.floor(length * 0.58)) : x1 - Math.max(2, Math.floor(length * 0.58));
            g.fillStyle = RAMPS.brass[0];
            g.fillRect(groove, y, 1, 1);
        }
        if (Math.abs(y - Math.round((top + bottom) / 2)) <= 1) {
            knotY = y;
            reachAtKnot = reach;
            knotX = slot.side < 0 ? edge + Math.max(2, Math.round(reach * 0.45)) : edge - Math.max(2, Math.round(reach * 0.45));
        }
    }
    if (knotY) drawKnot(g, knotX, knotY, Math.max(2, Math.round(reachAtKnot * 0.34)), detail, detail.pieces === 1);
    for (let i = 0; i < cracks; i++) {
        const y = top + Math.round((bottom - top) * (0.3 + i * 0.28));
        const edge = slot.side < 0 ? info.left[y] : info.right[y];
        if (edge < 0) continue;
        pixelLine(g, edge, y, edge + slot.side * Math.max(2, Math.round(base * 0.6)), y + 2 + i, INK, 0.9);
    }
    if (bud) drawBud(g, knotX, knotY - 1, bud === 2, detail, detail.pieces === 1);
}

function buildVariant(info, state, detail, seed) {
    const canvas = makeCanvas(info.w, info.h);
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.globalCompositeOperation = 'source-over';
    if (state.aegisTier) drawAegis(g, info, detail, state.quality === 'low');
    if (state.barkPieces) {
        const slots = [
            { side: -1, y0: 0.18, y1: 0.43, width: 0.16, order: 0 },
            { side: 1, y0: 0.22, y1: 0.48, width: 0.15, order: 1 },
            { side: -1, y0: 0.49, y1: 0.7, width: 0.13, order: 2 },
            { side: 1, y0: 0.52, y1: 0.72, width: 0.12, order: 3 },
        ];
        for (let i = 0; i < state.barkPieces; i++) {
            const slot = slots[i];
            const cracks = state.livingTier === 1 ? 2 : state.livingTier === 2 ? 1 : 0;
            const bud = state.regenTier && i === state.barkPieces - 1 ? 1 + state.growing : 0;
            barkPiece(g, info, slot, detail, seed + slot.order * 13, state.regenRatio, cracks, bud);
        }
    }
    g.globalAlpha = 1;
    const image = g.getImageData(0, 0, info.w, info.h);
    for (let i = 0; i < info.alpha.length; i++) {
        const at = i * 4 + 3;
        image.data[at] = Math.round(image.data[at] * info.alpha[i] / 255);
    }
    g.putImageData(image, 0, 0);
    return canvas;
}

function cachedVariant(source, info, state, detail, seed) {
    let cache = variantCache.get(source);
    if (!cache) {
        cache = new Map();
        variantCache.set(source, cache);
    }
    const key = [
        state.quality, info.w, info.h, state.barkPieces, state.livingTier, state.regenTier,
        state.growing, state.aegisTier,
    ].join('/');
    let canvas = cache.get(key);
    if (canvas) return canvas;
    canvas = buildVariant(info, state, detail, seed);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, canvas);
    return canvas;
}

// @perf-impact: reads raw alpha once per source; persistent bark/aegis are cached (max 12/source) with flat source-over pixels.
export function drawLivingMaterials(ctx, enemy, bodyCanvas, x, y, w, h, quality = 'high', game) {
    if (!ctx || !enemy || !bodyCanvas) return;
    const affixes = Array.isArray(enemy.affixes) ? enemy.affixes : [];
    const livingHp = Math.max(0, Number(enemy.livingArmorHp) || 0);
    const livingMax = Math.max(1, Number(enemy.livingArmorMax) || 1);
    const livingRatio = clamp01(livingHp / livingMax);
    const livingActive = livingHp > 0 && !enemy.livingArmorBroken;
    const hp = Number(enemy.hp);
    const maxHp = Number(enemy.maxHp);
    const regenActive = affixes.includes('regen') && Number.isFinite(hp) && hp > 0 && Number.isFinite(maxHp) && maxHp > 0;
    const regenRatio = regenActive ? clamp01(hp / maxHp) : 0;
    const shieldOff = !!(enemy.phaseShieldDisabledThisTurn && affixes.includes('phaseShield'));
    const aegisActive = (Number(enemy.radiantAegis) || 0) > 0 && !enemy.radiantAegisBroken && !shieldOff;
    if (!livingActive && !regenActive && !aegisActive) return;

    const q = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'low' : QUALITY[quality] ? quality : 'high';
    const perf = CONFIG?.performance?.[q] || CONFIG?.performance?.high;
    const detail = perf?.shadowBlurEnabled === false ? { ...QUALITY[q], rings: 1 } : QUALITY[q];
    const healing = regenActive ? readEnemyHealing(enemy, game) : null;
    const latestHeal = healing?.received?.reduce((last, item) => !last || item.last.seq > last.seq ? item.last : last, null);
    const growing = !!latestHeal && (healing.receiveFrames || 0) > 0 && hp >= latestHeal.after - 1e-7;
    const state = {
        quality: q,
        livingTier: livingActive ? Math.max(1, Math.min(3, Math.ceil(livingRatio * 3))) : 0,
        regenTier: regenActive ? Math.max(1, Math.min(3, Math.ceil(regenRatio * 3))) : 0,
        regenRatio,
        growing: growing ? 1 : 0,
        aegisTier: aegisActive ? Math.max(1, Math.min(3, Math.ceil(clamp01((Number(enemy.radiantAegis) || 0) / Math.max(1, Number(enemy.radiantAegisMax) || 1)) * 3))) : 0,
        barkPieces: (livingActive || regenActive) ? detail.pieces : 0,
    };
    const info = readBodyAlpha(bodyCanvas);
    if (!info) return;
    const outW = Math.max(1, Math.round(Number(w) || info.w));
    const outH = Math.max(1, Math.round(Number(h) || info.h));
    const seed = (info.w * 17 + info.h * 29) % 101;
    const image = cachedVariant(bodyCanvas, info, state, detail, seed);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(image, Math.round(x), Math.round(y), outW, outH);
    ctx.restore();
}

/**
 * [Ver 16.6] 常驻护盾与结界包裹层：根据敌人真实防御状态贴合轮廓绘制半透明能量膜、顶部偏折穹顶、电弧与相位壳（零 shadowBlur）
 */
export function drawPersistentShieldMembranes(ctx, enemy, bx, by, w, h, tick = 0, quality = 'high') {
    if (!ctx || !enemy || !enemy.active) return;
    const affixes = Array.isArray(enemy.affixes) ? enemy.affixes : [];
    const low = quality === 'low';
    const cx = bx + w * 0.5;
    const cy = by + h * 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(tick * 0.006 + (enemy.id || 0));

    ctx.save();
    ctx.shadowBlur = 0;

    // 1. 普通物理护盾 / 相位护盾（底部+两侧半透明 U 型能量穹顶，顶部刻意留空以提示“绕顶可破盾”）
    const layers = Math.max(0, Math.floor(enemy.shieldCharges || 0));
    if (layers > 0) {
        const isPhase = affixes.includes('phaseShield');
        const phaseOff = isPhase && enemy.phaseShieldDisabledThisTurn;
        const rx = w * 0.52;
        const ry = h * 0.50;
        if (phaseOff) {
            ctx.strokeStyle = rgba(RAMPS.slate[4], 0.45);
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.ellipse(cx, cy + h * 0.04, rx, ry, 0, -0.15, Math.PI + 0.15);
            ctx.stroke();
            ctx.setLineDash([]);
        } else {
            const ramp = isPhase ? RAMPS.arcane : RAMPS.ice;
            // 外层半透明护膜填充
            ctx.fillStyle = rgba(ramp[3], (0.14 + Math.min(0.12, layers * 0.03)) + pulse * 0.05);
            ctx.beginPath();
            ctx.ellipse(cx, cy + h * 0.04, rx, ry, 0, -0.12, Math.PI + 0.12);
            ctx.strokeStyle = rgba(ramp[5], 0.72 + pulse * 0.22);
            ctx.lineWidth = low ? 1.2 : 1.8;
            ctx.fill();
            ctx.stroke();

            // 相位护盾附加双层扫频纹与外虚线环
            if (isPhase && !low) {
                ctx.strokeStyle = rgba(RAMPS.arcane[4], 0.52);
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.ellipse(cx, cy + h * 0.04, rx + 2.5, ry + 2.5, 0, 0.05, Math.PI - 0.05);
                ctx.stroke();
                const scanY = Math.round(by + h * (0.25 + 0.65 * ((tick * 0.0012) % 1)));
                ctx.fillStyle = rgba(RAMPS.arcane[RAMPS.arcane.length - 1], 0.48);
                ctx.fillRect(Math.round(bx + 2), scanY, Math.max(2, Math.round(w - 4)), 1);
            } else if (!low) {
                // 顶部留空提示：两侧上沿高光端帽
                ctx.fillStyle = rgba(ramp[ramp.length - 1], 0.88);
                ctx.fillRect(Math.round(bx - 1), Math.round(cy - 1), 2, 3);
                ctx.fillRect(Math.round(bx + w - 1), Math.round(cy - 1), 2, 3);
            }
        }
    }

    // 2. 光耀圣盾 (radiantAegis)：金色蜂巢六边形光环 + 旋转星点
    if ((enemy.radiantAegis || 0) > 0 && !enemy.radiantAegisBroken) {
        const rHex = Math.max(w, h) * 0.54;
        ctx.strokeStyle = rgba(RAMPS.brass[5], 0.68 + pulse * 0.24);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i + (tick * 0.0005);
            const px = cx + Math.cos(a) * rHex;
            const py = cy + Math.sin(a) * rHex;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
    }

    // 3. 能量护甲 (energyArmorShield)：贴合轮廓跳动的金黄电弧
    if ((enemy.energyArmorShield || 0) > 0) {
        const arcs = low ? 2 : 4;
        ctx.strokeStyle = rgba(RAMPS.volt[5], 0.85);
        ctx.lineWidth = 1.4;
        for (let i = 0; i < arcs; i++) {
            const a0 = (tick * 0.004 + i * (Math.PI * 2 / arcs)) % (Math.PI * 2);
            const rx = w * 0.52;
            const ry = h * 0.50;
            const x1 = cx + Math.cos(a0) * rx;
            const y1 = cy + Math.sin(a0) * ry;
            const xm = cx + Math.cos(a0 + 0.35) * (rx + 3);
            const ym = cy + Math.sin(a0 + 0.35) * (ry + 3);
            const x2 = cx + Math.cos(a0 + 0.7) * rx;
            const y2 = cy + Math.sin(a0 + 0.7) * ry;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(xm, ym);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        }
    }

    // 4. 顶部偏折结界 (wardBarrier)：青色穹顶光幕横跨敌人头顶（提示“上方拦截”）
    if ((enemy.wardBarrier || 0) > 0) {
        ctx.fillStyle = rgba(RAMPS.cyan[3], 0.22 + pulse * 0.08);
        ctx.strokeStyle = rgba(RAMPS.cyan[5], 0.9);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, by + h * 0.16, w * 0.50, h * 0.22, 0, Math.PI + 0.15, Math.PI * 2 - 0.15);
        ctx.fill();
        ctx.stroke();
    }

    ctx.restore();
}
