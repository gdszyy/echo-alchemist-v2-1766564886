import { readEnemyRelicCarrier } from '../loot_system.js';

const anchorCache = new WeakMap();
const carriedAnchors = new WeakMap();
const fieldOrigins = new WeakMap();

/** Called only for the FieldLootItem already committed by the reward owner. */
export function attachFieldRelicOrigin(item, enemy) {
    if (item?.type !== 'relic' || !enemy?.pos) return;
    const anchor = carriedAnchors.get(enemy);
    fieldOrigins.set(item, anchor || { x: enemy.pos.x, y: enemy.pos.y });
}

function shoulder(body) {
    if (!body) return [.22, .27];
    if (anchorCache.has(body)) return anchorCache.get(body);
    const { width: w, height: h } = body, data = body.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    let best = Infinity, point = [.22, .27];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        if (data[(y * w + x) * 4 + 3] < 200) continue;
        const distance = (x / w - .22) ** 2 + (y / h - .27) ** 2;
        if (distance < best) { best = distance; point = [x / w, y / h]; }
    }
    anchorCache.set(body, point);return point;
}

/** The same riveted cartridge stays on the carrier and later lies on the field. No second body or loot decision. */
export function drawRelicCartridge(g, x, y, size = 9, alpha = 1) {
    const s = Math.max(7, Math.round(size)), left = Math.round(x - s / 2), top = Math.round(y - s / 2);
    g.save(); g.globalAlpha *= alpha;
    g.fillStyle = '#11151b'; g.fillRect(left - 1, top - 1, s + 2, s + 2);
    g.fillStyle = '#704b27'; g.fillRect(left, top, s, s);
    g.fillStyle = '#d8ac5c'; g.fillRect(left, top, s, 1); g.fillRect(left, top, 1, s);
    g.fillStyle = '#2b2830'; g.fillRect(left + 2, top + 2, s - 4, s - 4);
    g.fillStyle = '#9d78c7';
    g.fillRect(left + Math.floor(s / 2), top + 2, 1, Math.max(2, s - 4));
    g.fillRect(left + 2, top + Math.floor(s / 2), Math.max(2, s - 4), 1);
    g.fillStyle = '#b88a48'; g.fillRect(left + s - 2, top + 1, 1, 1); g.fillRect(left + 1, top + s - 2, 1, 1);
    g.restore();
}

// @perf-impact: one small fixed cartridge, no animation pool, bitmap, gradient or gameplay write.
export function drawEnemyRelic(g, enemy, x, y, w, h, body, transform) {
    if (!readEnemyRelicCarrier(enemy)) return;
    const s = Math.max(7, Math.min(10, Math.round(Math.min(w, h) * .24)));
    // Riveted onto the upper left shoulder, inside the body footprint, not floating over another enemy.
    const [ax, ay] = shoulder(body);
    const px = x + w * ax, py = y + h * ay;
    if (transform) {
        const { a, b, c, d, e, f } = transform, determinant = a * d - b * c;
        if (determinant) carriedAnchors.set(enemy, {
            x: (d * (px - e) - c * (py - f)) / determinant,
            y: (-b * (px - e) + a * (py - f)) / determinant,
        });
    }
    drawRelicCartridge(g, px, py, s);
}

export function drawFieldRelic(g, item) {
    if (item.type !== 'relic' || !item.active || item.opacity <= 0) return false;
    const m = g.getTransform(), scale = Math.hypot(m.a, m.b) || 1;
    const progress = Math.max(0, Math.min(1, item._spawnTimer * 6)); // 10 existing 60 Hz battle frames.
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const origin = fieldOrigins.get(item) || item;
    const t = reduced ? 1 : progress;
    const worldX = origin.x + (item.x - origin.x) * t;
    const worldY = origin.y + (item.y + 5 - origin.y) * t - (reduced ? 0 : 3 * Math.sin(t * Math.PI));
    const x = Math.round(m.a * worldX + m.c * worldY + m.e);
    const y = Math.round(m.b * worldX + m.d * worldY + m.f);
    g.save();g.setTransform(1, 0, 0, 1, 0, 0);g.shadowBlur = 0;
    g.fillStyle = '#18131b';g.globalAlpha = .65 * item.opacity;g.fillRect(x - 6, y + 5, 12, 2);
    g.globalAlpha = item.opacity;drawRelicCartridge(g, x, y, Math.max(7, Math.min(11, 14 * scale)));
    g.restore();return true;
}
