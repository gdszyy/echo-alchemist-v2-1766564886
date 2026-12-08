/** Presentation snapshots only. Removed enemies never re-enter the world, collision or reward lists. */
import { readEnemyHealing } from '../combat/enemy_healing.js';

const transformations = new WeakMap();
const crushes = new WeakMap();
const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clock = (enemy, game) => readEnemyHealing(enemy, game).clock * .06;
const valid = (entry, game, enemy = null) => entry && entry.game === game && entry.epoch === game?._runLifecycleEpoch
    && (!enemy || game?.enemies?.includes(enemy));

export function beginEnemyTransformation(game, enemy, before, color = '#d7b77d') {
    if (!before?.canvas || !enemy?.active) return;
    transformations.set(enemy, { game, epoch: game?._runLifecycleEpoch, before, start: null, color });
}

export function rememberBossCrushVictim(game, boss, victim, body) {
    if (!body?.canvas || !victim?.active || victim.type === 'boss') return;
    let entry = crushes.get(boss);
    if (!valid(entry, game)) {
        entry = { game, epoch: game?._runLifecycleEpoch, bodies: [] };
        crushes.set(boss, entry);
    }
    entry.bodies.push({ body, x: victim.pos.x, y: victim.pos.y, start: null, done: false });
}

function seam(g, cx, foot, radius, color, alpha) {
    g.save();g.globalAlpha *= alpha;g.fillStyle = color;
    for (let i = -5; i <= 5; i++) {
        const x = Math.round(cx + radius * i / 5), y = Math.round(foot - radius * .17 * (1 - Math.abs(i) / 5));
        g.fillRect(x, y, Math.max(1, Math.round(radius / 6)), 1);
    }
    g.restore();
}

// @perf-impact: one retained body per actual transform; a short local edge replaces broad flashes, zero particles/RNG.
export function drawTransformedEnemyBody(g, enemy, game, sprite, x, y, w, h) {
    const entry = transformations.get(enemy);
    if (!valid(entry, game, enemy) || !['combat', 'training'].includes(game?.phase)) return false;
    if (x + w < 0 || y + h < 0 || x > g.canvas.width || y > g.canvas.height) return false;
    const now = clock(enemy, game);
    if (entry.start === null) entry.start = now;
    const age = Math.max(0, now - entry.start), quiet = reduced();
    if (age > (quiet ? 7 : 18)) { transformations.delete(enemy);return false; }
    g.save();
    if (age < (quiet ? 2 : 3)) {
        g.drawImage(entry.before.canvas, x, y + (quiet ? 0 : Math.round(age * .4)), w, h - (quiet ? 0 : Math.round(age * .4)));
    } else {
        if (!quiet && age < 14) {
            const open = Math.min(1, (age - 3) / 11);
            const half = Math.max(0, Math.round(w / 2 * (1 - open)));
            const left = Math.round(x - open * 3), right = Math.round(x + w + open * 3 - half);
            // Complementary shutters: never draw new pixels behind an old shell pixel.
            g.save();g.beginPath();g.rect(left + half, y, Math.max(0, right - left - half), h);g.clip();
            g.drawImage(sprite, x, y, w, h);g.restore();
            for (const side of [-1, 1]) {
                if (!half) continue;
                g.save();g.globalAlpha *= 1 - open;
                const sx = side < 0 ? 0 : entry.before.canvas.width / 2;
                const destination = side < 0 ? left : right;
                g.drawImage(entry.before.canvas, sx, 0, entry.before.canvas.width / 2, entry.before.canvas.height,
                    destination, y, half, h);
                g.restore();
            }
        } else g.drawImage(sprite, x, y, w, h);
        const p = Math.min(1, Math.max(0, (age - 3) / (quiet ? 4 : 15)));
        seam(g, x + w / 2, y + h - 2, w * (.12 + .65 * p), entry.color, (1 - p) * .75);
    }
    g.restore();return true;
}

// @perf-impact: snapshots are bounded by the actual replaced board occupants; low retains contact/collapse, not debris.
export function drawBossCrush(g, boss, game, transform, quality) {
    if (!boss || !boss.active || boss.hp <= 0) { crushes.delete(boss); return; }
    const entry = crushes.get(boss);
    if (!valid(entry, game, boss) || !['combat', 'training'].includes(game?.phase)) return;
    const now = clock(boss, game), quiet = reduced(), scale = Math.hypot(transform.a, transform.b) || 1;
    const bottom = boss.pos.y + boss.height / 2;
    for (const item of entry.bodies) {
        if (item.done) continue;
        item._seenFrames = (item._seenFrames || 0) + 1;
        if (item._seenFrames > 36) { item.done = true; continue; }
        const { body } = item;
        const w = Math.max(1, Math.round(body.worldWidth * scale)), h = Math.max(1, Math.round(body.worldHeight * scale));
        const cx = transform.a * item.x + transform.c * item.y + transform.e;
        const cy = transform.b * item.x + transform.d * item.y + transform.f;
        if (!boss._pendingEntrance && item.start === null && ((boss.entranceTimer || 0) <= 0 || bottom >= item.y - body.worldHeight / 2)) {
            item.start = now;
        }
        const age = item.start === null ? 0 : Math.max(0, now - item.start);
        if (item.start !== null && age > 18) { item.done = true; continue; }
        const p = item.start === null ? 0 : Math.min(1, age / (quiet ? 5 : 12));
        g.save();
        g.globalAlpha *= item.start === null ? 1 : Math.max(0, 1 - age / 24);
        const squeeze = Math.max(1, Math.round(h * (1 - p * .94)));
        const foot = Math.round(cy + h / 2);
        g.drawImage(body.canvas, Math.round(cx - w / 2), foot - squeeze, w, squeeze);
        if (p > 0 && p < 1) seam(g, cx, foot, w * (.22 + p * .35), '#ddba8a', 1 - p);
        if (!quiet && quality !== 'low' && p > .4) {
            const pieces = quality === 'medium' ? 2 : 4;
            for (let i = 0; i < pieces; i++) {
                const part = body.canvas.width / pieces;
                const dx = (i - (pieces - 1) / 2) * (2 + age * .25);
                g.drawImage(body.canvas, i * part, body.canvas.height * .62, part, Math.max(1, body.canvas.height * .24),
                    Math.round(cx + dx - 2), Math.round(foot - (1 - p) * 4), Math.max(2, Math.round(w / pieces * .36)), 3);
            }
        }
        g.restore();
    }
    if (entry.bodies.every(item => item.done)) crushes.delete(boss);
}

export function readEnemyTransitionPresentation(enemy, game) {
    const form = transformations.get(enemy), crush = crushes.get(enemy);
    return { transforming: !!valid(form, game, enemy), crushedSnapshots: valid(crush, game, enemy) ? crush.bodies.length : 0,
        contacts: valid(crush, game, enemy) ? crush.bodies.filter(item => item.start !== null).length : 0 };
}
