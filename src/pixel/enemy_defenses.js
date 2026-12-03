/** Pixel equivalents of Enemy._drawDefenseImpactFeedback. All clocks and hit vectors belong to Enemy. */
import { Raster } from './raster.js';
import { RAMPS } from './palette.js';

const DEFENSES = [
    ['shield', 'ice', 'shieldHitTimer', '_shieldBreakTimer'],
    ['phaseShield', 'arcane', '_phaseShieldBlockTimer', '_phaseShieldBreakTimer'],
    ['ward', 'cyan', '_wardBlockTimer', '_wardBreakTimer'],
    ['energyArmor', 'volt', '_energyArmorBlockTimer'],
    ['radiantAegis', 'brass', '_radiantAegisPulseTimer', '_radiantAegisBreakTimer'],
    ['livingArmor', 'venom', '_livingArmorHitTimer', '_livingArmorBreakTimer'],
    ['lowDamageImmune', 'slate', '_lowDamageImmuneBlockTimer'],
];

const stamps = new Map();
const clamp = (n) => Math.max(0, Math.min(1, n));

export function defenseContacts(enemy) {
    const contacts = [];
    for (const [kind, ramp, block, fracture] of DEFENSES) {
        const breaking = (enemy[fracture] || 0) > 0 && !!enemy._defenseImpactFx?.[kind]?.break;
        const time = breaking ? enemy[fracture] : enemy[block];
        if (!(time > 0)) continue;
        const fx = enemy._defenseImpactFx?.[kind];
        if (!fx) continue;
        contacts.push({
            kind,
            ramp,
            breaking,
            front: fx.mode === 'front',
            angle: fx.sideAngle,
            absorbed: fx.absorbed || 0,
            progress: clamp(1 - time / Math.max(1, fx.duration)),
        });
    }
    return contacts;
}

// @perf-impact: checked only during an existing block/break timer. Integer stamps use a 120-entry LRU-sized cache.
export function buildDefenseStamp(contact, span, quality = 'high') {
    const size = span * 3 + 9,
        r = new Raster(size, size),
        center = size >> 1;
    const { ramp, kind, breaking, angle, progress } = contact;
    const colors = RAMPS[ramp],
        hot = kind === 'shield' ? RAMPS.cyan[6] : colors.at(-1),
        mid = kind === 'shield' ? RAMPS.cyan[4] : colors.at(-2),
        cold = kind === 'shield' ? RAMPS.cyan[2] : colors[2];
    const nx = Math.cos(angle),
        ny = Math.sin(angle);
    const point = (normal, tangent) => [
        Math.round(center + nx * normal - ny * tangent),
        Math.round(center + ny * normal + nx * tangent),
    ];
    const line = (a, b, col) => r.line(...point(...a), ...point(...b), col);
    const face = (coords, col) =>
        r.poly(
            coords.map((a) => point(...a)),
            col
        );
    const t = progress,
        depth = Math.max(4, span * 0.48);
    const facet = kind === 'ward' || kind === 'livingArmor' || kind === 'lowDamageImmune' || kind === 'energyArmor';
    const layers = quality === 'low' ? 1 : quality === 'medium' ? 2 : 3;
    // The membrane's centre bows into the incoming shot. Fissures detach tangentially only after depletion.
    const seam = (u, layer) =>
        depth * (0.96 - 1.5 * u * u) - layer * 1.45 + (facet ? 0 : Math.sin(u * 5 + t * 7 + layer) * 0.72);
    if (contact.front) {
        // Source-less refresh projects across the face; it has no projectile contact side.
        const rad = Math.max(3, Math.round(span * (0.6 + 0.18 * t)));
        const ring = [
            [0, -rad],
            [rad, -rad / 2],
            [rad, rad / 2],
            [0, rad],
            [-rad, rad / 2],
            [-rad, -rad / 2],
            [0, -rad],
        ];
        for (let i = 0; i < 6; i++) {
            const [x1, y1] = ring[i],
                [x2, y2] = ring[i + 1];
            r.line(center + x1, center + y1, center + x2, center + y2, i % 3 ? mid : hot);
        }
        return r;
    }
    const pieces = breaking ? 5 : 1;
    for (let p = 0; p < pieces; p++) {
        const start = -1 + (2 * p) / pieces,
            end = -1 + (2 * (p + 1)) / pieces;
        const driftT = breaking ? (p - 2) * t * span * 0.34 : 0;
        const driftN = breaking ? (1 + Math.abs(p - 2) * 0.45) * t * depth * 1.6 : 0;
        const gap = breaking ? 0.06 + 0.11 * t : 0;
        const lo = start + gap,
            hi = end - gap;
        for (let layer = layers - 1; layer >= 0; layer--) {
            const steps = Math.max(2, Math.ceil((hi - lo) * (facet ? 4 : span)));
            for (let j = 0; j < steps; j++) {
                const u = lo + ((hi - lo) * j) / steps,
                    v = lo + ((hi - lo) * (j + 1)) / steps;
                const a = [seam(u, layer) + driftN, u * span + driftT],
                    b = [seam(v, layer) + driftN, v * span + driftT];
                const thickness = Math.max(1, (1 - Math.abs(u)) * depth * (breaking ? 0.7 : 0.98));
                if (layer === layers - 1) face([a, b, [b[0] - thickness, b[1]], [a[0] - thickness, a[1]]], cold);
                line(a, b, layer ? colors[2] : mid);
                if (!layer && Math.abs(u) < (breaking ? 0.4 : 0.7) && (quality !== 'low' || Math.abs(u) < 0.4))
                    line([a[0] + 1, a[1]], [b[0] + 1, b[1]], hot);
                if (quality !== 'low' && !layer && (j + 2 * p) % 5 === 1)
                    line([a[0] - thickness, a[1]], [b[0] - 0.5, b[1] + 1], colors[3]);
            }
        }
    }
    if (!breaking) {
        const length = Math.max(2, depth * (1 - t));
        line([depth * 0.4, 0], [depth + length, 0], hot);
        if (quality === 'high')
            for (const sign of [-1, 1]) line([depth, sign], [depth + length * 0.6, sign * length], mid);
    }
    return r;
}

function shieldStamp(c, span, quality) {
    const sector = Math.round(c.angle / (Math.PI / 16));
    const age = Math.min(7, Math.floor(c.progress * 8));
    const key = [c.kind, c.breaking, c.front, span, quality, sector, age].join('/');
    let canvas = stamps.get(key);
    if (!canvas) {
        canvas = buildDefenseStamp(
            { ...c, angle: (sector * Math.PI) / 16, progress: age / 8 },
            span,
            quality
        ).toCanvas();
        if (stamps.size >= 120) stamps.delete(stamps.keys().next().value);
        stamps.set(key, canvas);
    }
    return canvas;
}

// Ray/edge intersection positions the contact on the actual outline, including narrow and non-square bodies.
function edgeDistance(enemy, nx, ny, w, h) {
    const vertices = enemy.collisionData?.vertices;
    if (enemy.collisionShape === 'polygon' && vertices?.length >= 3) {
        let nearest = Infinity;
        for (let i = 0; i < vertices.length; i++) {
            const a = vertices[i],
                b = vertices[(i + 1) % vertices.length];
            const ax = (a.x * w) / enemy.width,
                ay = (a.y * h) / enemy.height;
            const ex = ((b.x - a.x) * w) / enemy.width,
                ey = ((b.y - a.y) * h) / enemy.height;
            const det = nx * ey - ny * ex;
            if (Math.abs(det) < 0.0001) continue;
            const ray = (ax * ey - ay * ex) / det,
                segment = (ax * ny - ay * nx) / det;
            if (ray > 0 && segment >= 0 && segment <= 1) nearest = Math.min(nearest, ray);
        }
        if (Number.isFinite(nearest)) return nearest;
    }
    if (enemy.collisionShape === 'arc' && enemy.collisionData?.radius)
        return (enemy.collisionData.radius * w) / enemy.width;
    return Math.min(w / (2 * Math.max(0.0001, Math.abs(nx))), h / (2 * Math.max(0.0001, Math.abs(ny))));
}

// @perf-impact: old defense clocks trigger cached integer sprites; quality reduces film layers and rays, never hit direction or break timing.
export function drawDefenseContacts(g, enemy, x, y, w, h, quality) {
    if (!enemy._defenseImpactFx) return;
    for (const c of defenseContacts(enemy)) {
        const nx = Math.cos(c.angle),
            ny = Math.sin(c.angle),
            d = c.front ? 0 : edgeDistance(enemy, nx, ny, w, h);
        const span = Math.max(4, Math.min(30, Math.round(Math.min(w, h) * (0.63 + Math.min(0.16, c.absorbed / 450)))));
        const stamp = shieldStamp(c, span, quality);
        g.save();
        g.globalAlpha *= Math.min(1, (1 - c.progress) * 2.6);
        g.drawImage(
            stamp,
            Math.round(x + w / 2 + nx * d) - (stamp.width >> 1),
            Math.round(y + h / 2 + ny * d) - (stamp.height >> 1)
        );
        g.restore();
    }
}
