/** Short, directed threads emitted by a successful enemy action. No target search or game-state writes in render. */
import { CONFIG } from '../config.js';
import { isPixelArtMode } from '../render/art_mode.js';
import { RAMPS } from './palette.js';

const THREADS = {
    heal: 'mint',
    relay: 'arcane',
    fission: 'arcane',
    spore: 'venom',
    devour: 'blood',
    pull: 'blood',
    hotFeed: 'fire',
    coldFeed: 'ice',
    frost: 'ice',
    shock: 'volt',
    hatch: 'venom',
    launch: 'cyan',
    pylonFeed: 'brass',
    pylonBackfire: 'cyan',
    archeLink: 'arcane',
    memoryGrant: 'volt',
};

// @perf-impact: shares the existing affixSkillVFXLimit. Each thread has at most 24 integer segments.
export function showEnemyTransfer(game, source, target, kind) {
    if (!game || !isPixelArtMode() || !source?.pos || !target?.pos) return;
    const tier = game.perfQualityLevel || 'high',
        cap = CONFIG.performance[tier]?.affixSkillVFXLimit ?? 12;
    const list = game.affixSkillVFXList || (game.affixSkillVFXList = []);
    if (kind === 'heal') {
        const selected = game.ui?.hoveredEnemy;
        const selectedLink = selected && (selected === source || selected === target);
        const atLimit = list.filter(item => item.kind === 'heal' && !item.dead).length >= CONFIG.performance.healingLinkLimit;
        if (atLimit || list.length >= cap) {
            const disposable = selectedLink ? list.findIndex(item => item.kind === 'heal'
                && item.sourceEntity !== selected && item.targetEntity !== selected) : -1;
            if (disposable < 0) return;
            list.splice(disposable, 1);
        }
    }
    if (list.length >= cap) return;
    list.push(new EnemyTransfer(source.pos, target.pos, kind, tier, source, target));
}

class EnemyTransfer {
    constructor(source, target, kind, tier, sourceEntity, targetEntity) {
        this.sourceEntity = sourceEntity;
        this.targetEntity = targetEntity;
        this.ax = source.x;
        this.ay = source.y;
        this.bx = target.x;
        this.by = target.y;
        this.kind = kind;
        this.clock = 0;
        this.duration = kind === 'shock' ? 12 : 22;
        this.stops = tier === 'low' ? 8 : tier === 'medium' ? 14 : 22;
        this.dead = false;
    }
    update(timeScale) {
        if (this.kind === 'heal') {
            if (!this.sourceEntity?.active || !this.targetEntity?.active) { this.dead = true; return; }
            this.ax = this.sourceEntity.pos.x; this.ay = this.sourceEntity.pos.y;
            this.bx = this.targetEntity.pos.x; this.by = this.targetEntity.pos.y;
        }
        this.clock += timeScale;
        this.dead = this.clock >= this.duration;
    }
    draw(g) {
        if (this.dead) return;
        const m = g.getTransform();
        const a = [m.a * this.ax + m.c * this.ay + m.e, m.b * this.ax + m.d * this.ay + m.f];
        const b = [m.a * this.bx + m.c * this.by + m.e, m.b * this.bx + m.d * this.by + m.f];
        const dx = b[0] - a[0],
            dy = b[1] - a[1],
            length = Math.hypot(dx, dy) || 1;
        const v = RAMPS[THREADS[this.kind]],
            p = this.clock / this.duration;
        const lift = Math.min(9, length * 0.11),
            dir = dy < 0 ? -1 : 1;
        const point = (t) => {
            let normal = Math.sin(t * Math.PI) * lift * dir;
            if (this.kind === 'shock') normal = (Math.round(t * 8) % 2 ? 1 : -1) * 3 * Math.sin(t * Math.PI);
            if (this.kind === 'relay' || this.kind === 'frost') normal = 0;
            return [
                Math.round(a[0] + dx * t - (dy / length) * normal),
                Math.round(a[1] + dy * t + (dx / length) * normal),
            ];
        };
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        // A band of current travels from the actual source toward the actual recipient.
        const head = Math.min(1, p * 1.7 + 0.04),
            start = Math.max(0, head - 0.53),
            n = this.stops;
        for (let j = 0; j <= n; j++) {
            const t = start + ((head - start) * j) / n,
                [x, y] = point(t),
                bright = j === n;
            g.fillStyle = v[bright ? v.length - 1 : j > n * 0.67 ? 4 : 2];
            if (this.kind === 'frost') {
                g.fillRect(x, y, 2, 1);
                if (j % 3 === 0) g.fillRect(x + 1, y - 2, 1, 4);
            } else if (this.kind === 'heal' || this.kind === 'spore') {
                if (j % 3 !== 0 && !bright) continue;
                g.fillRect(x - 1, y - 1, bright ? 3 : 2, 2);
                if (bright) g.fillRect(x, y - 2, 1, 3);
            } else if (this.kind === 'fission' || this.kind === 'relay') {
                g.fillRect(x, y, 2, 1);
                if (j % 4 === 0) g.fillRect(x, y - 2, 1, 4);
            } else {
                g.fillRect(x, y, bright ? 3 : 2, bright ? 2 : 1);
                if (this.kind === 'pull' || this.kind === 'devour')
                    if (j % 5 === 0) g.fillRect(x - 1, y - 1, 1, 3);
            }
        }
        if (p > 0.62) {
            const [x, y] = point(1),
                k = Math.round((p - 0.62) * 10);
            g.fillStyle = v[3];
            g.fillRect(x - 2 - k, y - 1, 2, 1);
            g.fillRect(x + 1 + k, y, 2, 1);
        }
        g.restore();
    }
}
