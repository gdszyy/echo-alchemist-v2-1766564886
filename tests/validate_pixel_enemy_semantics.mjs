import assert from 'node:assert/strict';
import { buildBoss, BOSS_RAMP } from '../src/pixel/boss_sprites.js';
import { buildEnemyRaster } from '../src/pixel/enemy_sprites.js';
import { buildDefenseStamp, defenseContacts } from '../src/pixel/enemy_defenses.js';
import { RAMPS, INK } from '../src/pixel/palette.js';

const pack = (h) =>
    (parseInt(h.slice(1, 3), 16) |
        (parseInt(h.slice(3, 5), 16) << 8) |
        (parseInt(h.slice(5, 7), 16) << 16) |
        0xff000000) >>>
    0;
const palette = new Set(Object.values(RAMPS).flat().concat(INK).map(pack));
const ids = Object.keys(BOSS_RAMP);
for (const [w, h] of [
    [16, 12],
    [30, 22],
    [120, 80],
]) {
    const silhouettes = new Set();
    for (const id of ids) {
        const sprite = buildBoss(w, h, 11, false, id);
        const mask = Array.from(sprite.px, (v) => (v ? '#' : '.')).join('');
        assert(!silhouettes.has(mask), `shared boss outline at ${w} x ${h}: ${id}`);
        silhouettes.add(mask);
        assert(
            [...sprite.px].every((v) => v === 0 || palette.has(v)),
            `unregistered color on ${id}`
        );
        const hole = id === 'ouroboros';
        assert.equal(sprite.solid(w >> 1, h >> 1), !hole, `${id} central collision aperture`);
    }
}
const carrier = buildEnemyRaster('carrier', 90, 60, 3);
assert(!carrier.solid(45, 48), 'carrier launch bay is a passable opening');
assert(carrier.solid(16, 48) && carrier.solid(73, 48), 'carrier rests on two pylons');
const sample = { kind: 'shield', ramp: 'ice', angle: 0, progress: 0, absorbed: 28, breaking: false };
function extents(sprite) {
    const data = [];
    for (let y = 0; y < sprite.h; y++) for (let x = 0; x < sprite.w; x++) if (sprite.solid(x, y)) data.push([x, y]);
    const xx = data.map(([x]) => x),
        yy = data.map(([, y]) => y);
    return [Math.min(...xx), Math.max(...xx), Math.min(...yy), Math.max(...yy)];
}
for (const quality of ['low', 'medium', 'high']) {
    const right = buildDefenseStamp(sample, 16, quality);
    const [r0, r1, t0, t1] = extents(right);
    const left = buildDefenseStamp({ ...sample, angle: Math.PI }, 16, quality);
    const [l0, l1] = extents(left);
    assert(r1 > right.w / 2 && l0 < left.w / 2 && r1 > l1 && r0 > l0, quality + ' incident side');
    assert(t1 - t0 >= 30, quality + ' curved film span');
    const fractured = buildDefenseStamp({ ...sample, breaking: true, progress: 0.75 }, 16, quality);
    const [, f1, y0, y1] = extents(fractured);
    assert(y1 - y0 > t1 - t0 && f1 >= r1 - 2, quality + ' shards spread away from contact');
}
const fx = { shield: { mode: 'directional', sideAngle: 0, duration: 20, absorbed: 5, break: false } };
const e = { affixes: [], shieldCharges: 0, shieldHitTimer: 0, _shieldBreakTimer: 0, _defenseImpactFx: fx };
assert.equal(defenseContacts(e).length, 0, 'stale snapshot cannot create an event');
e.shieldHitTimer = 12;
assert.deepEqual(
    defenseContacts(e).map((c) => [c.kind, c.progress, c.breaking]),
    [['shield', 0.4, false]]
);
e._shieldBreakTimer = 14;
e._defenseImpactFx.shield = { ...fx.shield, break: true, duration: 24 };
assert(defenseContacts(e)[0].breaking, 'consumed affix keeps its real fracture timer');
e.shieldHitTimer = 0;
e._shieldBreakTimer = 0;
assert.equal(defenseContacts(e).length, 0, 'fracture expiry');
console.log(
    'Passed 24 boss silhouettes + palette/aperture checks, open carrier bay, three directional defense tiers and timer lifecycle.'
);
