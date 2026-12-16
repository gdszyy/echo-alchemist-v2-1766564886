import assert from 'node:assert/strict';
import { Vec2 } from '../src/utils/math_utils.js';
import { evaluateProjectileFate } from '../src/combat/trajectory_guard.js';

// The collision module also exposes its browser API on window.
globalThis.window = globalThis;
const { Enemy } = await import('../src/entities/enemy.js');
const { combat_system } = await import('../src/combat_system.js');
const { spawn_system } = await import('../src/spawn_system.js');

const requested = process.argv.slice(2);
assert.ok(requested.length === 0 || (requested.length === 2 && requested[0] === '--case'
    && requested[1] === 'shallow-wall-return'), 'usage: node tests/master_projectile_fate_acceptance.mjs --case shallow-wall-return');

const WIDTH = 360;
const HEIGHT = 300;
const TARGET_ID = 'shallow-wall-return-enemy';
const LIFETIME = 600;
const noop = () => {};

function replay(label, vy, guardEnabled) {
    const collisions = [];
    const host = {
        ...combat_system,
        ...spawn_system,
        width: WIDTH,
        height: HEIGHT,
        round: 1,
        phase: 'combat',
        suppressCombatEffects: true,
        ownedRelics: [],
        projectiles: [],
        shotDamageMap: new Map(),
        projectileFateGuardEnabled: guardEnabled,
        hasCombatWall: false,
        sys_getCombatBounds: () => ({ left: 0, right: WIDTH }),
        combatRandom: () => 0.99,
        ui_updateRoundDamage: noop,
        spawn_createParticle: noop,
        spawn_createFloatingText: noop,
    };
    const enemy = new Enemy(34, 164, 38, 38, 100, 100, 'normal', [], host);
    enemy.id = TARGET_ID;
    host.enemies = [enemy];
    host.spawn_spawnBullet(50, 220, new Vec2(4, vy), { damage: 10, pierce: 1 }, label);
    assert.equal(host.projectiles.length, 1);
    const [projectile] = host.projectiles;
    projectile.lifeTime = LIFETIME;
    const launch = { id: projectile.id, shotId: projectile.shotId, x: projectile.pos.x, y: projectile.pos.y,
        vx: projectile.vel.x, vy: projectile.vel.y, radius: projectile.radius, enemyId: enemy.id };
    console.log('launch', label, JSON.stringify(launch));

    const verdict = evaluateProjectileFate(projectile, {
        left: projectile.radius, right: WIDTH - projectile.radius,
        top: projectile.radius, bottom: HEIGHT - projectile.radius,
        hasBottomWall: false, activeEnemies: [enemy], hasGravityWell: false,
    });
    let frame = 0;
    let acceleratedFrames = 0;
    let firstAcceleratedFrame = null;
    const onHit = projectile.onHit.bind(projectile);
    projectile.onHit = (hitEnemy, enemies) => {
        const before = hitEnemy.hp;
        const boostBefore = projectile._autoBoostScale;
        const result = onHit(hitEnemy, enemies);
        collisions.push({
            projectileId: projectile.id, enemyId: hitEnemy.id, frame,
            physicsSteps: LIFETIME - projectile.lifeTime,
            x: Number(projectile.pos.x.toFixed(6)), y: Number(projectile.pos.y.toFixed(6)),
            hpBefore: before, hpAfter: hitEnemy.hp, damage: before - hitEnemy.hp,
            boostBefore, boostAfter: projectile._autoBoostScale, aliveAfterHit: projectile.active,
        });
        return result;
    };
    while (projectile.active && frame < LIFETIME + 1) {
        frame++;
        const lifeBefore = projectile.lifeTime;
        projectile.update(WIDTH, HEIGHT, host.enemies, noop, 1);
        if (lifeBefore - projectile.lifeTime > 1) {
            acceleratedFrames++;
            firstAcceleratedFrame ??= frame;
        }
    }
    for (const hit of collisions) console.log('collision', label, JSON.stringify(hit));
    const result = { label, projectileId: projectile.id, verdict: verdict.fate, verdictReason: verdict.reason,
        framesToDestroy: frame, acceleratedFrames, firstAcceleratedFrame, hitCount: collisions.length,
        hp: enemy.hp, destroyed: projectile.destroyed === true, destroyReason: projectile.destroyReason };
    console.log('result', JSON.stringify(result));
    return { ...result, collisions };
}

// 这里记录用户给定的无半径连续镜像点。正式物理还会因弹体半径内缩反弹墙，并用扫掠碰撞提前接触。
const unfoldedX = 50 + 176 * 4;
const mirrorPoint = { x: WIDTH - Math.abs(unfoldedX % (2 * WIDTH) - WIDTH), y: 220 - 176 * 0.25 };
assert.deepEqual(mirrorPoint, { x: 34, y: 176 });
assert.ok(Math.abs(mirrorPoint.x - 34) <= 19 && Math.abs(mirrorPoint.y - 164) <= 19);
console.log('mirror-oracle', JSON.stringify({ frame: 176, ...mirrorPoint }));

const ref = replay('upward-reference', -0.25, false);
const fast = replay('upward-accelerated', -0.25, true);
const downRef = replay('downward-reference', 0.25, false);
const down = replay('downward-pruned', 0.25, true);
const settlement = hit => [hit.enemyId, hit.physicsSteps, hit.x, hit.y, hit.hpBefore, hit.hpAfter, hit.damage];

assert.equal(ref.acceleratedFrames, 0);
assert.equal(ref.collisions[0]?.enemyId, TARGET_ID);
assert.ok(ref.collisions[0].damage > 0, 'reference must actually damage the enemy');
assert.equal(fast.verdict, 'long_loop');
assert.ok(fast.acceleratedFrames > 0 && fast.collisions[0]?.boostBefore > 1);
assert.ok(fast.collisions.every(hit => hit.boostAfter === 1), 'a hit must reset flight to normal speed');
assert.deepEqual(fast.collisions.map(settlement), ref.collisions.map(settlement));
assert.ok(fast.collisions[0].frame < ref.collisions[0].frame);
assert.ok(!fast.destroyReason?.startsWith('hopeless') && fast.destroyed);
assert.equal(fast.destroyReason, ref.destroyReason);
assert.equal(downRef.destroyReason, 'out_of_bounds');
assert.equal(down.destroyReason, 'hopeless:below_all_enemies_downward');
assert.ok(down.framesToDestroy < downRef.framesToDestroy);
assert.equal(downRef.collisions.length + down.collisions.length, 0);
assert.equal(downRef.hp, 100);
assert.equal(down.hp, 100);
assert.equal(new Set([ref, fast, downRef, down].map(result => result.projectileId)).size, 4);
console.log('PASS shallow-wall-return');
