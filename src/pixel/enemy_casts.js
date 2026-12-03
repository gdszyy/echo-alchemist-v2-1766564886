/** Discrete pixel poses for the legacy AffixSkillVFX event clock. */
import { RAMPS } from './palette.js';

const CAST_RAMP = {
    berserk: 'fire',
    shield: 'ice',
    shieldBlock: 'cyan',
    regen: 'mint',
    haste: 'volt',
    jump: 'ice',
    clone: 'arcane',
    devour: 'blood',
};

// @perf-impact: replaces the circle particle draw loop on the pixel path. Max 8 marks, 3 on low.
export function drawAffixCast(g, fx) {
    const m = g.getTransform(),
        s = Math.hypot(m.a, m.b) || 1;
    const cx = Math.round(m.a * fx.x + m.c * fx.y + m.e),
        cy = Math.round(m.b * fx.x + m.d * fx.y + m.f);
    const radius = Math.max(7, Math.round(s * (fx.isBoss ? 31 : 21)));
    const colors = RAMPS[CAST_RAMP[fx.skillType] || 'fire'];
    const p =
        fx.phase === 'telegraph'
            ? fx._telegraphProgress || 0
            : fx.phase === 'burst'
              ? fx._burstProgress || 0
              : fx._decayProgress || 0;
    const burst = fx.phase !== 'telegraph',
        edge = radius * (burst ? 0.75 + 0.4 * p : 0.45 + 0.25 * p);
    const n = fx.perfTier === 'low' ? 3 : fx.perfTier === 'medium' ? 5 : 8;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha *= fx.phase === 'decay' ? 0.7 * (1 - p) : fx.phase === 'telegraph' ? 0.4 + 0.35 * p : 1;
    const rect = (x, y, w, h, c) => {
        g.fillStyle = c;
        g.fillRect(cx + Math.round(x), cy + Math.round(y), w, h);
    };
    for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0 : i / (n - 1),
            a = ((i + 0.25) * 2 * Math.PI) / n;
        const c = colors[i % 3 === 0 ? colors.length - 1 : 3];
        switch (fx.skillType) {
            case 'regen': {
                const x = (u - 0.5) * edge * 1.6,
                    y = -edge * ((u * 2 + p) % 1);
                rect(x - 1, y, 3, 1, c);
                rect(x, y - 1, 1, 3, c);
                break;
            }
            case 'devour': {
                const r = radius * (1 - p * 0.78),
                    spin = a + p;
                rect(Math.cos(spin) * r, Math.sin(spin) * r * 0.76, 2, 2, c);
                break;
            }
            case 'jump':
            case 'haste': {
                const x = (u - 0.5) * edge * 1.5,
                    y = (fx.skillType === 'jump' ? 1 : -1) * edge * (0.45 + 0.5 * ((u + p) % 1));
                rect(x, y, 1, 3, c);
                rect(x + 1, y + 2, 1, 2, colors[2]);
                break;
            }
            case 'clone': {
                const side = i % 2 ? 1 : -1,
                    x = side * (edge * 0.45 + u * 2),
                    y = (u - 0.5) * edge;
                rect(x, y, 2, 3, c);
                rect(x + side * 2, y + 2, 1, 2, colors[2]);
                break;
            }
            case 'berserk':
                rect((u - 0.5) * edge * 1.8, -edge * (0.55 + 0.38 * Math.sin(i * 3 + p * 5)), 2, 4, c);
                break;
            default:
                rect(Math.cos(a) * edge, Math.sin(a) * edge, 2, 1, c);
        }
    }
    g.restore();
}
