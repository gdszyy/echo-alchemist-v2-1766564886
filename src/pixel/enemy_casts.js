/** Animation ink follows the telegraph, release and recovery clocks of AffixSkillVFX. */
import { RAMPS } from './palette.js';
import { addLine } from './shot_effects.js';

const CAST_RAMP = {
    berserk: 'fire',
    shield: 'ice',
    shieldBlock: 'cyan',
    regen: 'mint',
    haste: 'brass',
    jump: 'ice',
    clone: 'arcane',
    devour: 'blood',
};

// @perf-impact: a bounded set of integer pixel strokes. Low retains both actor and travel direction.
export function drawAffixCast(g, fx) {
    const m = g.getTransform(),
        s = Math.hypot(m.a, m.b) || 1;
    const cx = Math.round(m.a * fx.x + m.c * fx.y + m.e),
        cy = Math.round(m.b * fx.x + m.d * fx.y + m.f);
    const radius = Math.max(7, Math.round(s * (fx.isBoss ? 37 : 24)));
    const colors = RAMPS[CAST_RAMP[fx.skillType] || 'fire'];
    const priming = fx.phase === 'telegraph',
        spent = fx.phase === 'decay';
    const p = priming ? fx._telegraphProgress || 0 : spent ? fx._decayProgress || 0 : fx._burstProgress || 0;
    const open = priming ? 0.1 + 0.18 * p : spent ? 1 - 0.55 * p : 0.35 + 0.65 * p;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha *= spent ? Math.max(0, 1 - p) : priming ? 0.55 + 0.4 * p : 1;
    const line = (x1, y1, x2, y2, rank, width = 1) => {
        g.beginPath();
        addLine(g, cx + x1 * radius, cy + y1 * radius, cx + x2 * radius, cy + y2 * radius, width);
        g.fillStyle = colors[Math.min(rank, colors.length - 1)];
        g.fill();
    };
    const block = (x, y, width, height, rank) => {
        g.fillStyle = colors[Math.min(rank, colors.length - 1)];
        g.fillRect(cx + Math.round(x * radius), cy + Math.round(y * radius), width, height);
    };
    for (const side of [-1, 1]) {
        switch (fx.skillType) {
            case 'jump': {
                const x = side * 0.61,
                    tail = 0.15 + open * 0.95;
                line(x, -0.37, x + side * 0.09, -0.18, 2, 3);
                line(x, -0.18, x - side * 0.12, tail, 3, 3);
                line(x, -0.16, x - side * 0.07, tail * 0.7, 5);
                if (fx.perfTier !== 'low') block(x - side * 0.15, tail + 0.11, 1, 2, 3);
                break;
            }
            case 'haste': {
                const off = side * 0.52,
                    tail = 0.2 + open * 1.15;
                line(off, -0.06, off + side * 0.14, -tail, 3, 2);
                line(off + side * 0.23, 0.09, off + side * 0.28, -tail * 0.64, 4);
                block(off, -0.05, 2, 2, 6);
                break;
            }
            case 'clone': {
                const x = side * (0.36 + open * 0.59),
                    y = -0.17 - open * 0.2;
                line(side * 0.26, 0.08, x, y, 2, 2);
                line(x - 0.18, y, x, y - 0.21, 3, 2);
                line(x, y - 0.21, x + 0.18, y, 5);
                line(x + 0.18, y, x, y + 0.17, 3);
                line(x, y + 0.17, x - 0.18, y, 2);
                block(x - 0.04, y - 0.06, 2, 2, 5);
                break;
            }
            case 'regen': {
                // Opposed seams zip the damaged metal toward the middle.
                const x = side * (0.48 - 0.27 * open);
                line(x, -0.43, x + side * 0.12, 0.29, 2, 2);
                for (let j = 0; j < (fx.perfTier === 'low' ? 2 : 4); j++) {
                    const y = -0.36 + j * 0.16;
                    line(x + side * 0.12, y, x - side * 0.14, y + 0.09, j / 4 <= open ? 5 : 3);
                }
                break;
            }
            case 'devour': {
                const gap = priming ? 0.2 + 0.55 * p : 0.74 - 0.56 * open;
                line(-0.59, side * (gap + 0.1), -0.34, side * gap, 2, 2);
                line(-0.34, side * gap, 0.39, side * gap, 4, 2);
                line(0.39, side * gap, 0.6, side * (gap + 0.1), 3, 2);
                for (const x of [-0.32, 0.06, 0.35]) line(x, side * gap, x + 0.11, side * (gap - 0.18), 5);
                break;
            }
            case 'berserk': {
                const x = side * 0.42,
                    tip = -0.46 - open * 0.83;
                line(x, 0.28, x + side * 0.08, -0.07, 2, 3);
                line(x + side * 0.08, -0.07, x - side * 0.07, -0.22, 4, 2);
                line(x - side * 0.07, -0.22, x + side * 0.36, tip, 4, 2);
                line(x, 0.01, x + side * 0.24, -0.38, 5);
                if (fx.perfTier !== 'low') block(x + side * 0.41, tip - 0.1, 2, 1, 4);
                break;
            }
            default: {
                const x = side * (0.53 + 0.24 * open);
                line(x, -0.42, x + side * 0.11, -0.16, 3, 2);
                line(x + side * 0.11, -0.16, x, 0.34, 5);
            }
        }
    }
    g.restore();
}
