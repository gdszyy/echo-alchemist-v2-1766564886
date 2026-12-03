/** Independent source atlas entries are scanned through the same integer renderer as live hits. */
import assert from 'node:assert/strict';
import { buildDefenseStamp, defenseShapeKey } from '../src/pixel/enemy_defenses.js';
import { SHIELD_TILES } from '../src/pixel/shield_membrane_atlas.js';

function area(stamp) {
    let left = 0,
        right = 0,
        top = 0,
        bottom = 0;
    for (let y = 0; y < stamp.h; y++)
        for (let x = 0; x < stamp.w; x++) {
            if (stamp.px[y * stamp.w + x] >>> 24 < 8) continue;
            if (x < stamp.w / 2) left++;
            else right++;
            if (y < stamp.h / 2) top++;
            else bottom++;
        }
    return { left, right, top, bottom };
}
let reads = 0;
for (const [kind, shapes] of Object.entries(SHIELD_TILES)) {
    assert.equal(Object.keys(shapes).length, 40);
    for (const key of Object.keys(shapes)) {
        const [cols, rows] = key
            .match(/(\d)x(\d)$/)
            .slice(1)
            .map(Number);
        const contact = { kind, breaking: false, progress: 0, absorbed: 18 };
        for (const tier of ['high', 'medium', 'low']) {
            const render = (angle, front = false) =>
                area(buildDefenseStamp({ ...contact, angle, front }, cols * 19, tier, key, rows * 38));
            const east = render(0),
                west = render(Math.PI),
                north = render(-Math.PI / 2),
                whole = render(0, true);
            assert(east.right > 5 && east.left === 0, kind + '/' + key + '/' + tier + ' right failed');
            assert(west.left > 5 && west.right === 0, kind + '/' + key + '/' + tier + ' left failed');
            assert(north.top > 5 && north.bottom === 0, kind + '/' + key + '/' + tier + ' top failed');
            assert(
                whole.left > west.left && whole.right > east.right,
                kind + '/' + key + '/' + tier + ' whole mask',
            );
            reads += 4;
        }
    }
}
assert.equal(defenseShapeKey({ type: 'boss', bossType: 'tesla' }), 'shape_boss_tesla_3x2');
assert.equal(
    defenseShapeKey({ gridCols: 3, gridRows: 2, baseArchetype: 'carrier', collisionShape: 'polygon' }),
    'shape_carrier_3x2',
);
assert.equal(
    defenseShapeKey({ gridCols: 3, gridRows: 1, baseArchetype: 'bastion', collisionShape: 'aabb' }),
    '3x1',
);
assert.equal(
    defenseShapeKey({ bossOwnerId: 'glacies', collisionShape: 'polygon', gridCols: 1, gridRows: 1 }),
    'shape_minion_glacies_1x1',
);
console.log('Passed ' + reads + ' registered material/shape/tier/direction draws and 4 shape selections.');
