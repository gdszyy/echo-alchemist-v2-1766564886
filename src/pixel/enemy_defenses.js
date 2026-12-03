/** Pixel reconstruction of the June 29 shape-mask membrane, driven exclusively by Enemy impact state. */
import { isPixelArtMode } from '../render/art_mode.js';
import { Raster } from './raster.js';
import { DEFENSE_CONTACT_TIMING } from '../data/defense_contact_timing.js';

// Awaiting the pixel-only module during boot also covers the first hit on a cold, slow connection.
// No image request, asynchronous decode or fallback drawing occurs during the hit itself.
const atlas = isPixelArtMode() ? await import('./shield_membrane_atlas.js') : null;

const PROFILES = {
    shield: {
        block: 'shieldHitTimer',
        fracture: '_shieldBreakTimer',
        sector: 98,
        outset: 0.12,
        alpha: 0.96,
        low: 0.84,
        screen: true,
        divisor: 120,
        boost: 0.34,
    },
    phaseShield: {
        block: '_phaseShieldBlockTimer',
        fracture: '_phaseShieldBreakTimer',
        sector: 104,
        outset: 0.12,
        alpha: 0.98,
        low: 0.86,
        screen: true,
        divisor: 125,
        boost: 0.3,
    },
    radiantAegis: {
        block: '_radiantAegisPulseTimer',
        fracture: '_radiantAegisBreakTimer',
        sector: 106,
        outset: 0.14,
        alpha: 0.98,
        low: 0.88,
        screen: true,
    },
    ward: {
        block: '_wardBlockTimer',
        fracture: '_wardBreakTimer',
        sector: 90,
        outset: 0.12,
        alpha: 0.94,
        low: 0.88,
    },
    energyArmor: {
        block: '_energyArmorBlockTimer',
        sector: 86,
        outset: 0.1,
        alpha: 0.96,
        low: 0.9,
    },
    livingArmor: {
        block: '_livingArmorHitTimer',
        fracture: '_livingArmorBreakTimer',
        sector: 100,
        outset: 0.12,
        alpha: 0.94 * 0.98,
        low: 0.88,
        screen: true,
    },
    lowDamageImmune: {
        block: '_lowDamageImmuneBlockTimer',
        sector: 84,
        outset: 0.1,
        alpha: 0.92 * 0.94,
        low: 0.9,
    },
};
const ENTRIES = Object.entries(PROFILES);
const decoded = new Map();
const stamps = new Map();
const clamp = (n) => Math.max(0, Math.min(1, n));

export function defenseContacts(enemy) {
    const contacts = [];
    for (const [kind, p] of ENTRIES) {
        const fx = enemy._defenseImpactFx?.[kind];
        if (!fx) continue;
        const breaking = Boolean(fx.break && p.fracture && enemy[p.fracture] > 0);
        const remaining = Math.max(0, breaking ? enemy[p.fracture] : enemy[p.block] || 0);
        if (!remaining) continue;
        contacts.push({
            kind,
            breaking,
            front: fx.mode === 'front',
            angle: fx.sideAngle,
            absorbed: fx.absorbed || 0,
            remaining,
            progress: clamp(1 - remaining / Math.max(1, fx.duration)),
        });
    }
    return contacts;
}

function polygonFamily(vertices) {
    const count = vertices?.length || 0;
    if (count === 4) {
        const xs = vertices.map((v) => v.x);
        const ys = vertices.map((v) => v.y);
        const left = Math.min(...xs),
            top = Math.min(...ys);
        const w = Math.max(...xs) - left,
            h = Math.max(...ys) - top;
        const cx = left + w / 2,
            cy = top + h / 2;
        const vertical = vertices.filter((v) => Math.abs(v.x - cx) < w * 0.18);
        const horizontal = vertices.filter((v) => Math.abs(v.y - cy) < h * 0.18);
        return vertical.some((v) => v.y < cy) &&
            vertical.some((v) => v.y > cy) &&
            horizontal.some((v) => v.x < cx) &&
            horizontal.some((v) => v.x > cx)
            ? 'diamond'
            : 'trapezoid';
    }
    return { 3: 'triangle', 5: 'pentagon', 6: 'hex', 7: 'teardrop' }[count] || (count >= 8 ? 'octagon' : null);
}

export function defenseShapeKey(enemy) {
    const shapes = atlas?.SHIELD_TILES.shield;
    if (!shapes || !enemy) return '1x1';
    if (enemy.type === 'boss') {
        const key = 'shape_boss_' + enemy.bossType + '_3x2';
        return shapes[key] ? key : 'boss_3x2';
    }
    const game = globalThis.window?.game;
    const cells = (marked, size, unit) =>
        Math.max(1, Math.min(3, Math.round(Math.max(marked || 1, unit > 1 ? size / unit : 1))));
    const footprint =
        cells(enemy.gridCols, enemy.width, game?.enemyWidth) +
        'x' +
        cells(enemy.gridRows, enemy.height, game?.enemyHeight);
    if (enemy.collisionShape === 'arc' || enemy.collisionShape === 'polygon') {
        const arch = enemy.baseArchetype || (enemy.collisionShape === 'arc' ? 'gravityWell' : null);
        const named = 'shape_' + arch + '_' + footprint;
        if (shapes[named]) return named;
        // The live pixel path does not instantiate the legacy frame bitmap. Its owner identity is the same.
        const minion = enemy.bossOwnerId || /^minion:([^:]+):/.exec(enemy._visualFrameKey || '')?.[1];
        const owned = 'shape_minion_' + minion + '_' + footprint;
        if (shapes[owned]) return owned;
        const generic = 'shape_' + polygonFamily(enemy.collisionData?.vertices) + '_' + footprint;
        if (shapes[generic]) return generic;
    }
    return shapes[footprint] ? footprint : '1x1';
}

function texture(kind, key) {
    const cacheKey = kind + '/' + key;
    let tile = decoded.get(cacheKey);
    if (tile) return tile;
    const [ratioX, ratioY, encoded] = atlas.SHIELD_TILES[kind][key];
    const [cols, rows] = key
        .match(/(\d)x(\d)$/)
        .slice(1)
        .map(Number);
    const width = cols * 48,
        height = rows * 48;
    const indices = new Uint8Array(width * height);
    const data = atob(encoded);
    for (let pos = 0, dest = 0; pos < data.length; ) {
        const header = data.charCodeAt(pos++);
        const count = (header & 127) + 1;
        if (header < 128) for (let n = 0; n < count; n++) indices[dest + n] = data.charCodeAt(pos++);
        dest += count;
    }
    const pigments = atlas.SHIELD_INKS[kind].match(/.{6}/g);
    const pixels = new Uint32Array(217);
    for (let i = 1; i < pixels.length; i++) {
        const rgb = parseInt(pigments[Math.floor((i - 1) / 9)], 16);
        const a = atlas.SHIELD_ALPHA[1 + ((i - 1) % 9)];
        pixels[i] = ((a << 24) | ((rgb & 255) << 16) | (rgb & 0xff00) | (rgb >>> 16)) >>> 0;
    }
    // The sides of a diamond or a concave carrier do not sit on the corners of their bounding box.
    // Measure the actual outer opaque texels per ray once; the reveal can then reach those faces.
    const edges = new Float32Array(180);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            if (pixels[indices[y * width + x]] >>> 24 < 24) continue;
            const dx = (x + 0.5) / width - 0.5,
                dy = (y + 0.5) / height - 0.5;
            const bin = (Math.round((Math.atan2(dy, dx) * 90) / Math.PI) + 180) % 180;
            edges[bin] = Math.max(edges[bin], Math.hypot(dx, dy));
        }
    const measured = edges.slice();
    for (let i = 0; i < edges.length; i++) {
        if (measured[i]) continue;
        let before = 1,
            after = 1;
        while (before < 180 && !measured[(i + 180 - before) % 180]) before++;
        while (after < 180 && !measured[(i + after) % 180]) after++;
        edges[i] =
            (measured[(i + 180 - before) % 180] * after + measured[(i + after) % 180] * before) / (before + after);
    }
    tile = { width, height, indices, pixels, ratioX, ratioY, edges };
    decoded.set(cacheKey, tile);
    return tile;
}

function radialOpacity(t) {
    if (t <= 0) return 0;
    if (t < 0.22) return (0.1 * t) / 0.22;
    if (t < 0.62) return 0.1 + (0.62 * (t - 0.22)) / 0.4;
    if (t < 0.88) return 0.72 + (0.26 * (t - 0.62)) / 0.26;
    return 0.98 + 0.02 * clamp((t - 0.88) / 0.12);
}

// The archived metal deflector alone drew four short break cuts over its segmented cyan plates.
function wardCracks(raster, contact, width, height) {
    const cx = raster.w / 2,
        cy = raster.h / 2;
    const span = Math.min(height * 1.08, width * 1.22);
    const depth = Math.min(width, height) * 0.34;
    const nx = Math.cos(contact.angle || 0),
        ny = Math.sin(contact.angle || 0);
    const rim = width / 2 + Math.max(width, height) * 0.08;
    const point = (out, tangent) => [cx + nx * (rim + out) - ny * tangent, cy + ny * (rim + out) + nx * tangent];
    const stroke = (a, b) => raster.line(...a.map(Math.round), ...b.map(Math.round), '#67e8f9', 224);
    for (let i = 0; i < 4; i++) {
        if (contact.front) {
            const x = cx - width * 0.38 + (i * width * 0.76) / 3,
                y = cy - height * 0.48 + (i % 2) * height * 0.18;
            const joint = [x + width * 0.08, y + height * 0.12];
            stroke([x, y], joint);
            stroke(joint, [x + width * 0.02, y + height * 0.25]);
        } else {
            const y = -span * 0.38 + (i * span * 0.76) / 3;
            const joint = point(depth * 0.22, y + span * 0.055);
            stroke(point(-depth * 0.24, y), joint);
            stroke(joint, point(depth * 0.02, y + span * 0.14));
        }
    }
}

// @perf-impact: resample actual material and the incident alpha mask only on a cache miss. No gradients or particles.
function film(contact, w, h, quality, key) {
    const profile = PROFILES[contact.kind];
    const tile = texture(contact.kind, key);
    const enlargement = profile.outset + (contact.breaking ? 0.035 : 0);
    const boost = Math.min(profile.boost || 0.28, (contact.absorbed || 0) / (profile.divisor || 160));
    const sw = Math.max(2, Math.round(w * (1 + 2 * enlargement) * (1 + 0.035 * boost)));
    const sh = Math.max(2, Math.round(h * (1 + 2 * enlargement) * (1 + 0.035 * boost)));
    // Use the unclipped image dimensions for the original mask, and the measured visible box for the pigment.
    const rawW = sw * tile.ratioX,
        rawH = sh * tile.ratioY;
    const outer = Math.hypot(rawW, rawH) * 0.62;
    const isLow = quality === 'low',
        q = (profile.sector * Math.PI) / 180,
        feather = isLow ? 0.13 : 0.22;
    const inner = Math.max(Math.min(rawW, rawH) * (isLow ? 0.36 : 0.32), outer * 0.32);
    const bands = isLow
        ? [
              [q * 0.5 + feather, 0.34],
              [q * 0.5, 0.92],
          ]
        : [
              [q * 0.5 + feather, 0.18],
              [q * 0.5 + feather * 0.55, 0.38],
              [q * 0.5 + feather * 0.18, 0.72],
              [q * 0.4, 0.98],
          ];
    const angle = Number.isFinite(contact.angle) ? contact.angle : -Math.PI / 2;
    const nx = Math.cos(angle),
        ny = Math.sin(angle);
    const raster = new Raster(sw, sh);
    for (let y = 0; y < sh; y++) {
        const row = Math.min(tile.height - 1, Math.floor(((y + 0.5) * tile.height) / sh)) * tile.width;
        for (let x = 0; x < sw; x++) {
            const tint = tile.pixels[tile.indices[row + Math.floor(((x + 0.5) * tile.width) / sw)]];
            if (!tint) continue;
            let mask = 1;
            if (!contact.front) {
                const dx = x + 0.5 - sw / 2,
                    dy = y + 0.5 - sh / 2,
                    dist = Math.hypot(dx, dy);
                const u = nx * dx + ny * dy,
                    v = nx * dy - ny * dx;
                const off = Math.abs(Math.atan2(v, u));
                if (off > bands[0][0]) continue;
                // A needle or a broad turret must still light up on its short side.
                const ax = dx / sw,
                    ay = dy / sh;
                const bin = (Math.round((Math.atan2(ay, ax) * 90) / Math.PI) + 180) % 180;
                const edge = (dist * tile.edges[bin]) / Math.max(0.001, Math.hypot(ax, ay));
                const innerAtAngle = Math.max(
                    Math.min(sw, sh) * 0.24,
                    Math.min(inner, edge * (isLow ? 0.75 : 0.71)),
                );
                if (dist < innerAtAngle) continue;
                const edgeOuter = Math.min(outer, edge * 1.22);
                const paint = isLow
                    ? 0.92
                    : radialOpacity((dist - innerAtAngle * 0.82) / Math.max(1, edgeOuter - innerAtAngle * 0.82));
                mask = 0;
                for (const [half, a] of bands) if (off <= half) mask += a * paint * (1 - mask);
                if (
                    !isLow &&
                    Math.pow((u - outer * 0.68) / Math.max(1, rawW * 0.1), 2) +
                        Math.pow(v / Math.max(1, rawH * 0.07), 2) <
                        1
                )
                    mask += 0.34 * (1 - mask);
            }
            const a = Math.round((tint >>> 24) * mask);
            if (a > 1) raster.px[y * sw + x] = ((tint & 0xffffff) | (a << 24)) >>> 0;
        }
    }
    if (contact.kind === 'ward' && contact.breaking) wardCracks(raster, contact, w, h);
    return raster;
}

/** Synchronous pure-raster entry shared with the renderer and the direction/footprint test. */
export function buildDefenseStamp(contact, span, quality = 'high', shape = '1x1', height = span * 2) {
    return film(contact, span * 2, height, quality, shape);
}

// @perf-impact: one cached draw per live shield, native alpha fades, low uses two mask bands and source-over.
export function drawDefenseContacts(g, enemy, x, y, w, h, quality = 'high') {
    const active = defenseContacts(enemy);
    if (!active.length) return;
    const key = defenseShapeKey(enemy);
    for (const c of active) {
        const p = PROFILES[c.kind];
        const direction = Math.round((c.angle || 0) / (Math.PI / 32));
        const boost = Math.min(p.boost || 0.28, c.absorbed / (p.divisor || 160));
        const cacheKey = [c.kind, key, w, h, c.breaking, c.front, direction, Math.round(boost * 16), quality].join(
            '/',
        );
        let image = stamps.get(cacheKey);
        if (!image) {
            const stamp = buildDefenseStamp({ ...c, angle: (direction * Math.PI) / 32 }, w / 2, quality, key, h);
            image = stamp.toCanvas();
            if (stamps.size >= 144) stamps.delete(stamps.keys().next().value);
            stamps.set(cacheKey, image);
        }
        const timing = DEFENSE_CONTACT_TIMING[c.kind];
        const lifetime = c.breaking ? timing.break : timing.block;
        g.save();
        g.globalCompositeOperation = quality !== 'low' && p.screen ? 'screen' : 'source-over';
        g.shadowBlur = 0;
        g.globalAlpha *= clamp(c.remaining / lifetime) * p.alpha * (quality === 'low' ? p.low : 1);
        g.drawImage(image, Math.round(x + (w - image.width) / 2), Math.round(y + (h - image.height) / 2));
        g.restore();
    }
}
