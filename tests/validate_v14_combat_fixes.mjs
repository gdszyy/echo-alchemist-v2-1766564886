import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../src/config.js';
import { Vec2 } from '../src/utils/math_utils.js';
import { drawCompositeAmmo } from '../src/render/composite_ammo_visuals.js';
import { mirrorMagazineRarityBonus } from '../src/relic_passives.js';
import { getUnifiedPoolOdds } from '../src/data/unified_loot_pool.js';
import {
    alignCampaignTerrainForBattle, createTerrainEntity, getTerrainGridMetrics,
    renderCrystalTerrains, resolveProjectileTerrainHit, spawnCampaignTerrainForRound,
} from '../src/combat/crystal_terrain_system.js';

globalThis.window ??= {};
const { game_phase, getEffectiveSelectionReq } = await import('../src/game_phase.js');
const { combat_system } = await import('../src/combat_system.js');
const { spawn_system } = await import('../src/spawn_system.js');
const { Projectile } = await import('../src/entities/projectile.js');
const noop = () => {};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

function actor(extra = {}) {
    return {
        ...combat_system, ...spawn_system, phase: 'combat', round: 3, width: 375, height: 667,
        ammoQueue: [], burstQueue: [], shotIdCounter: 1, _roundFirstShotId: null,
        enemies: [], projectiles: [], shotDamageMap: new Map(), ownedRelics: [], activeRunewordEffects: {},
        runeGrid: Array(9).fill(null), runeInventory: [], runFragments: 0, suppressCombatEffects: true, combatRandom: () => 0.99,
        combat_skillCharge_onHit: noop, combat_skillCharge_onShot: noop, combat_skillCharge_init: noop,
        combat_recordDamage: noop, combat_triggerChromaticAberration: noop, combat_triggerHitstop: noop,
        combat_triggerBigDamageSlowMo: noop, spawn_createFloatingText: noop, spawn_createParticle: noop,
        spawn_spawnEnemyRowAt: noop, data_clearProjectiles: noop,
        spawn_createImpactBlast: noop, spawn_createShockwave: noop, spawn_addScore: noop, _triggerDeathFX: noop,
        phase_switchPhase(phase) { this.phase = phase; },
        ui_renderRecipeHUD: noop, ui_updateUI: noop, sys_resetMultiplier: noop, triggerScreenShake: noop,
        ...extra,
    };
}

test('entity and laser scatter reserve the center line for the main shot', () => {
    for (const isLaser of [false, true]) {
        for (const [scatter, count] of [[1, 2], [2, 3], [3, 2], [4, 2], [5, 2], [16, 5], [25, 6], [50, 11]]) {
            const beams = [];
            const game = actor({ combat_laser_fire(x, y, vel, config) { beams.push({ vel, config }); } });
            const recipe = { damage: 12, scatter, isLaser, laser: Number(isLaser) };
            if (scatter === 3) recipe._refine = { forms: { cluster: { rank: 1 } } };
            game.spawn_spawnBullet(180, 300, new Vec2(0, -10), recipe, 7, false);
            const shots = isLaser ? beams : game.projectiles;
            const angles = shots.map(({ vel }) => Math.atan2(vel.x, -vel.y));
            assert.equal(shots.length, count, JSON.stringify(recipe));
            assert.equal(angles.filter(a => Math.abs(a) < 1e-8).length, 1);
            assert.equal(new Set(angles).size, count);
            assert.ok(angles.every(a => Math.abs(a) < Math.PI / 2));
            for (const { config, vel } of shots) {
                if (config._scatterAngle != null) {
                    assert.notEqual(config._scatterAngle, 0);
                    close(config._scatterAngle, Math.atan2(vel.x, -vel.y));
                }
            }
        }
    }
});

function canvasTrace() {
    const ops = [];
    const ctx = new Proxy({ globalAlpha: 1 }, {
        get(obj, key) {
            if (key in obj) return obj[key];
            if (key === 'measureText') return s => ({ width: s.length * 4 });
            if (String(key).endsWith('Gradient')) return () => ({ addColorStop: noop });
            return (...args) => ops.push([key, ...args]);
        },
        set(obj, key, value) {
            if (key === 'shadowBlur') ops.push([key, value]);
            obj[key] = value;
            return true;
        },
    });
    return { ctx, ops };
}

test('cards and combat draw compact, attribute, crest and individual form layers on all budgets', () => {
    for (const combat of [true, false]) {
        const radius = combat ? 8 : 20;
        for (const perfQualityLevel of ['low', 'medium', 'high']) {
            function draw(recipe, scale) {
                const { ctx, ops } = canvasTrace();
                drawCompositeAmmo(ctx, recipe, { combat, radius, perfQualityLevel, time: 0.3 });
                // 飞行尾焰在弹核裁切前单独绘制，取实际裁切路径而非第一道装饰圆弧。
                const clip = ops.findIndex(([op]) => op === 'clip');
                assert.equal(ops[clip - 1]?.[0], 'arc');
                close(ops[clip - 1][3], radius * scale);
                if (perfQualityLevel === 'low') assert.ok(ops.every(([op, v]) => op !== 'shadowBlur' || v === 0));
                assert.equal(ops.filter(([op]) => op === 'save').length, ops.filter(([op]) => op === 'restore').length);
                assert.ok(ops.flat().every(v => typeof v !== 'number' || Number.isFinite(v)));
                return ops.filter(([op]) => !['clip', 'shadowBlur'].includes(op)).map(([op]) => op).join(',');
            }
            const low = draw({ pyro: 9 }, 1.35);
            const mid = draw({ pyro: 10 }, 1.60);
            assert.notEqual(mid, low);
            const signatures = ['pyro', 'cryo', 'venom', 'lightning', 'pierce', 'bounce']
                .map(key => draw({ [key]: 24 }, 1.60));
            assert.equal(new Set(signatures).size, signatures.length);
            assert.notEqual(draw({ pyro: 35, cryo: 1 }, 1.85), mid);
            draw({ damage: 50, bounce: 50, lightning: 50, scatter: 50, multicast: 50 }, 1.85);
            for (const form of ['solar', 'cluster', 'tesla', 'plague', 'permafrost', 'sword', 'wind', 'prism']) {
                const trans = draw({ pyro: 9, _refine: { forms: { [form]: { rank: 1 } } } }, 1.85);
                assert.notEqual(trans, low, form);
            }
        }
    }
});

test('terrain needs progress, matches row centers, uses launch damage and separates after reflection', () => {
    const game = actor({ campaignMode: 'campaign_100f', combatGridTopY: 70, enemyWidth: 40, enemyHeight: 38,
        campaignMarchEngine: { steps: 0 }, phase_warnCampaignVein: noop });
    const metrics = getTerrainGridMetrics(game);
    const spawn = (opts = {}) => spawnCampaignTerrainForRound(game, 20, null, { rng: () => 0.2, ...opts });
    assert.deepEqual(spawn(), []);
    assert.ok(spawn({ force: true }).length);
    game.worldSession = { spawnCoord: { gx: 2, gy: 2 }, playerCoord: { gx: 2, gy: 3 } };
    assert.ok(spawn().length);
    game.worldSession.playerCoord.gy = 2;
    assert.deepEqual(spawn(), []);
    assert.ok(spawn({ crystalNode: true }).length);
    game.campaignMarchEngine.steps++;
    assert.ok(spawn().length);
    const terrain = createTerrainEntity('beta_vein_cluster', 2, 3, { metrics, roundBaseHp: 200 });
    close(terrain.cy, 70 + 3 * 38);
    close(terrain.y, terrain.cy - terrain.height / 2);
    terrain.marchKey = '1:2';
    terrain.y += terrain.height / 2;
    game.crystalTerrains = [terrain];
    alignCampaignTerrainForBattle(game);
    close(terrain.y, terrain.cy - terrain.height / 2);
    const shot = t => ({ pos: new Vec2(t.cx, t.cy), vel: new Vec2(0, -8), radius: 5,
        config: { damage: 17 }, launchDamage: 8, damage: 1 });
    const bullet = shot(terrain);
    const before = terrain.hp;
    game_phase.phase_resolveCrystalTerrainHit.call(game, bullet, terrain);
    assert.equal(before - terrain.hp, 17);
    assert.ok(bullet.pos.y - bullet.radius > terrain.y + terrain.height && bullet.vel.y > 0);
    assert.ok(terrain.hitFlashFrames > 0);
    const { ctx, ops } = canvasTrace();
    renderCrystalTerrains(ctx, game, 'low');
    assert.ok(ops.some(([op, v]) => op === 'fillText' && v === String(terrain.hp)));
    assert.ok(ops.some(([op]) => op === 'translate'));
    assert.equal(resolveProjectileTerrainHit(game, { ...shot(terrain), config: {} }, terrain).damage, 8);
    const prism = createTerrainEntity('alpha_resonant_prism', 2, 3, { metrics });
    const side = shot(prism);
    side.pos.x = prism.x + 1;
    side.vel = new Vec2(8, 0);
    resolveProjectileTerrainHit(game, side, prism);
    assert.ok(side.pos.x + side.radius < prism.x && side.vel.x < 0);
});

test('three stable slots, one mirror echo, loot odds and one launch speed scaling', () => {
    const base = [1, 2, 3, 4, 5].map(damage => ({ damage }));
    const game = actor({ phase: 'gathering', runMagazineBonusSlots: 2, ownedRelics: ['mirror_magazine'],
        ammoQueue: base, workshopRun: { baseMagazine: base } });
    assert.equal(getEffectiveSelectionReq(game), 3);
    assert.equal(CONFIG.gameplay.projectileSpeedScale, 0.78);
    assert.equal(game_phase.phase_startCombatPhase.call(game), true);
    assert.deepEqual(game.ammoQueue.map(r => r.slotIndex), [0, 1, 2]);
    assert.deepEqual(base, [1, 2, 3, 4, 5].map(damage => ({ damage })));
    assert.equal(mirrorMagazineRarityBonus(game), 0.06);
    assert.equal(getUnifiedPoolOdds({}).rarities.common - getUnifiedPoolOdds(game).rarities.common, 6);
    game._roundStartBannerActive = false;
    assert.equal(game.combat_swapAmmoSlot(2), true);
    const velocity = new Vec2(6, -8);
    for (let slot = 2; slot >= 0; slot--) {
        game.burstQueue.length = 0;
        game.combat_fireNextShot(velocity);
        assert.equal(game.burstQueue.filter(b => b.recipe._mirrorMagazineEcho).length, Number(slot === 2));
        for (const { recipe, vel, slotIndex } of game.burstQueue) {
            assert.equal(slotIndex, slot);
            assert.equal(recipe.slotIndex, slot);
            close(Math.hypot(vel.x, vel.y), 7.8);
        }
    }
    assert.equal(game.ammoQueue.length, 0);
    assert.equal(velocity.y, -8);
    const legacy = actor({ ammoQueue: [{ damage: 20, _isMirrorPhantom: true }, ...base] });
    legacy.combat_fireNextShot(velocity);
    assert.equal(legacy.ammoQueue.length, 2);
    assert.equal(legacy.burstQueue[0].recipe.damage, 1);
});

test('column effects change hits and kill rewards, never add foreign element layers', t => {
    t.mock.method(Math, 'random', () => 0.99);
    const game = actor({ ammoQueue: [{ damage: 3, cryo: 1 }, { damage: 3 }, { damage: 3 }],
        runeGrid: ['rune_pyro_1', 'rune_lightning_1', 'rune_venom_1',
            'rune_cryo_1', null, 'rune_echo_1', null, null, null] });
    const fire = () => {
        game.burstQueue.length = 0;
        game.combat_fireNextShot(new Vec2(0, -10));
        return game.burstQueue[0].recipe;
    };
    function hit(recipe, extra = {}, damage = 100) {
        const enemy = { pos: new Vec2(100, 200), active: true, width: 20, height: 20, temp: 0,
            hp: 1000, maxHp: 1000, affixes: [], applyTemp: noop,
            takeDamage(amount) {
                this.amount = amount;
                this.hp -= amount;
                this.active = this.hp > 0;
                return { hpDamage: amount, actualDamage: amount, killed: !this.active };
            }, ...extra };
        game.enemies = [enemy];
        const shot = new Projectile(100, 200, new Vec2(0, -8), recipe, false, 1, false, game);
        game.combat_damageEnemy(enemy, shot, damage);
        return enemy;
    }
    const first = fire();
    assert.equal(first.cryo, 1);
    assert.equal(first.pyro || 0, 0);
    close(hit(first).amount, 100 * 1.04 * 1.08);
    close(hit(first, { shieldCharges: 1 }).amount, 100 * 1.04 * 1.08 * 1.04);
    const second = fire();
    assert.equal(second.lightning || 0, 0);
    close(hit(second).amount, 100);
    game.combatRandom = () => 0.01;
    close(hit(second).amount, 150);
    game.combatRandom = () => 0.99;
    const third = fire();
    assert.equal(third.venom || 0, 0);
    assert.equal(third.echo || 0, 0);
    const dead = hit(third, { hp: 20 }, 1);
    assert.equal(dead.active, false);
    assert.equal(game.runFragments, 1);
    game.combat_finalizeEnemyKill(dead, 1, 1, false, 1);
    assert.equal(game.runFragments, 1);
});
