/** World-source contact offsets become art pixels on the live body. Burn and venom are drawn by enemy_render. */
import { RAMPS } from './palette.js';
import { addLine } from './shot_effects.js';

// @perf-impact: reads existing effect pools only. Crops optional rays and secondary wind blades on low.
export function drawEnemyStates(g, e, x, y, w, h, s, quality) {
    const cx = x + w * 0.5,
        cy = y + h * 0.5,
        low = quality === 'low';
    const line = (x1, y1, x2, y2, ink, width = 1) => {
        g.beginPath();
        addLine(g, x1, y1, x2, y2, width);
        g.fillStyle = ink;
        g.fill();
    };
    const field = e._electrocuteEffect;
    if (field?.timer > 0) {
        let n = 0;
        for (const arc of field._arcs) {
            if (!arc.active) continue;
            for (let i = 1; i < arc.points.length; i++) {
                const a = arc.points[i - 1],
                    b = arc.points[i];
                line(cx + a.x * s, cy + a.y * s, cx + b.x * s, cy + b.y * s, RAMPS.arcane[i % 2 ? 5 : 3]);
            }
            if (++n >= (low ? 1 : 3)) break;
        }
    }
    const wind = e._windMarkEffect;
    if (wind?.timer > 0) {
        for (let i = 0; i < Math.min(wind._bladeCount, low ? 2 : 4); i++) {
            const a = wind.rotation + (2 * Math.PI * i) / wind._bladeCount,
                r = 0.48;
            const ax = cx + w * Math.cos(a) * r,
                ay = cy + h * Math.sin(a) * r;
            const bx = cx + w * Math.cos(a + 0.28) * (r + 0.07),
                by = cy + h * Math.sin(a + 0.28) * (r + 0.07);
            line(ax, ay, bx, by, RAMPS.mint[2]);
            line(bx, by, cx + w * Math.cos(a + 0.63) * r, cy + h * Math.sin(a + 0.63) * r, RAMPS.mint[4]);
        }
    }
    for (const arc of e._bounceArcEffect?.arcs || []) {
        const life = 1 - arc.life / arc.maxLife,
            size = (0.18 + 0.27 * life) * w;
        const ox = cx + arc.ox * s,
            oy = cy + arc.oy * s,
            nx = Math.cos(arc.dir),
            ny = Math.sin(arc.dir);
        const bend = size * 0.3 * arc.side;
        for (const sign of arc.helix ? [-1, 1] : [1]) {
            const mx = ox + nx * size * 0.5 - ny * bend * sign,
                my = oy + ny * size * 0.5 + nx * bend * sign;
            line(ox, oy, mx, my, RAMPS.brass[3]);
            line(mx, my, ox + nx * size, oy + ny * size, RAMPS.brass[5]);
        }
    }
    for (const burst of e._scatterBurstEffect?.bursts || []) {
        const p = 1 - burst.life / burst.maxLife,
            ox = cx + burst.ox * s,
            oy = cy + burst.oy * s;
        const outer = w * (0.17 + 0.34 * p),
            inner = outer * (0.4 + 0.45 * p);
        for (let i = 0; i < burst.rays.length; i += low ? 2 : 1) {
            const a = burst.rays[i],
                nx = Math.cos(a),
                ny = Math.sin(a);
            line(
                ox + nx * inner,
                oy + ny * inner,
                ox + nx * outer,
                oy + ny * outer,
                RAMPS.rose[i % 2 ? 3 : 5],
            );
            if (burst.resonance && i % 2 === 0)
                line(
                    ox + nx * outer - 1,
                    oy + ny * outer,
                    ox + nx * outer + 1,
                    oy + ny * outer,
                    RAMPS.rose[5],
                );
        }
    }
    if (e.frostSeamTurns > 0) {
        for (let i = 0; i < (low ? 2 : 3); i++) {
            const ax = x + w * (0.18 + i * 0.18),
                ay = y + h * (0.45 - i * 0.06);
            line(ax, ay, ax + 3, ay + 4, RAMPS.ice[4]);
            line(ax, ay + 3, ax + 3, ay + 1, RAMPS.ice[2]);
        }
    }
    if (e._teslaChargedTurns > 0 || e._viridisSporeCorrodedTurns > 0) {
        const live = e._teslaChargedTurns > 0,
            c = live ? RAMPS.volt : RAMPS.venom;
        for (const sign of [-1, 1]) {
            const a = cx + sign * w * 0.35,
                b = cy - h * 0.18;
            if (live) {
                line(a, b, a + sign * 3, b - 3, c[4]);
                line(a + sign * 3, b - 3, a + sign * 2, b - 4, c[5]);
            } else {
                line(a, b, a + 1, b + 4, c[2]);
                line(a + 1, b + 3, a + 1, b + 5, c[4]);
            }
        }
    }
}
