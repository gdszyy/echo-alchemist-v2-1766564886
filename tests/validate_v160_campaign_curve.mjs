/**
 * tests/validate_v160_campaign_curve.mjs — Ver 16.0 100 关战役数值、首领日程、商人非每回合到访与精炼上限门禁
 */
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const { CONFIG, CAMPAIGN_100F_CONFIG, SKILL_DB, BETA_GOLEM_COMBAT } = await import('../src/config.js');
const { calcRoundBaseEnemyHp, calcCampaignRoundBaseEnemyHp } = await import('../src/combat/damage_calc.js');
const { getBossScheduleRound, getBossOrder, predictBossIdFromHistory } = await import('../src/utils/boss_schedule_utils.js');
const { getRunRefineCap, MAX_REFINE_PER_RUN } = await import('../src/combat/ammo_refinement.js');
const { getStarThresholds, computeBulletStarProfile } = await import('../src/ui/bullet_card.js');
const { isMerchantVisitingThisRound } = await import('../src/ui/merchant_ceremony.js');
const { combat_system } = await import('../src/combat_system.js');
const { spawn_system } = await import('../src/spawn_system.js');
const { game_system } = await import('../src/game_system.js');
const { CollisionSystem } = await import('../src/combat/collision.js');
const { calc_utils } = await import('../src/calc_utils.js');
const { Enemy } = await import('../src/entities/enemy.js');
const { Vec2 } = await import('../src/utils/math_utils.js');
const { createSeededRandom } = await import('../src/world_sim/rng.js');
const { initializeCampaignMarchRuntime, stepCampaignMarchTurn } = await import('../src/campaign/world_march_runtime.js');
const { createCampaignWorldSession, serializeCampaignSession, deserializeCampaignSession } =
    await import('../src/world_sim/campaign/campaign_world_session.js');
const { createTerrainEntity, resolveProjectileTerrainHit } = await import('../src/combat/crystal_terrain_system.js');
const { simulatePlinkoFusion, commitPlinkoFusion } = await import('../src/plinko_fusion.js');

// 1. standard_20f 与 R1-R20 逐位恒等
for (let r = 1; r <= 20; r++) {
    assert.equal(
        calcCampaignRoundBaseEnemyHp(r, 'campaign_100f'),
        calcRoundBaseEnemyHp(r),
        `R${r} campaign_100f 必须与 standard_20f 完全一致`
    );
}

// 2. R1..R150 严格单调递增，R100 收敛至 ~15k（非 65k）
let prevHp = 0;
for (let r = 1; r <= 150; r++) {
    const hp = calcCampaignRoundBaseEnemyHp(r, 'campaign_100f');
    assert.ok(hp >= prevHp && Number.isFinite(hp), `R${r} HP 必须有限且单调不减`);
    prevHp = hp;
}
const r100Hp = calcCampaignRoundBaseEnemyHp(100, 'campaign_100f');
assert.ok(r100Hp >= 12000 && r100Hp <= 20000, `R100 战役基准 HP 应收敛于 12k–20k（实际 ${r100Hp}）`);

// 3. 10 座首领固定排期 [10,20,...,100]
const expectedSchedule = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const expectedOrder = ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'custos', 'ouroboros', 'arche'];
const history = [];
for (let i = 0; i < 10; i++) {
    assert.equal(getBossScheduleRound(i, null, undefined, 'campaign_100f'), expectedSchedule[i]);
    const id = predictBossIdFromHistory(history, i >= 1, null, 'campaign_100f');
    assert.equal(id, expectedOrder[i], `首领 #${i + 1} 应为 ${expectedOrder[i]}`);
    history.push(id);
}
assert.deepEqual(getBossOrder(true, null, 'campaign_100f'), expectedOrder);

// 4. [v13] 常驻商人配置校验：开启 runShopAlwaysAvailable 时全程常驻；显式传 schedule.isActive === false 才关闭
assert.equal(CONFIG.gameplay.runShopAlwaysAvailable, true, 'v13 应开启常驻商人');
for (const r of [1, 2, 4, 5, 6, 7, 9, 10]) {
    assert.equal(isMerchantVisitingThisRound({ round: r, sys_getRunShopScheduleState: () => ({ isActive: false }) }), false, `R${r} 显式关闭商店时不应出商人`);
}
assert.equal(isMerchantVisitingThisRound({ round: 3, sys_getRunShopScheduleState: () => ({ isActive: true }) }), true);

// 5. 精炼上限按幕解锁（standard=6, campaign=6->10->14->18->22, endless +4/20F）
assert.equal(getRunRefineCap({ campaignMode: 'standard_20f', round: 85 }), MAX_REFINE_PER_RUN);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 1 }), 6);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 21 }), 10);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 41 }), 14);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 61 }), 18);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 81 }), 22);
assert.equal(getRunRefineCap({ campaignMode: 'endless_101+', round: 101 }), 26);

// 6. 指数化子弹评分：10 穿透 <= 2.5★
const p10 = computeBulletStarProfile({ damage: 0, pierce: 10 }, { depth: 1 });
assert.ok(p10.ballistics.exactStars <= 2.5, `10 穿透应 <= 2.5★（实际 ${p10.ballistics.exactStars}）`);
for (const dim of ['firepower', 'ballistics', 'elements']) {
    const t = getStarThresholds(dim, 1);
    for (let i = 1; i < t.length; i++) {
        assert.ok(t[i] > t[i - 1], `${dim} 阈值严格递增`);
    }
}

const noop = () => {};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `expected ${expected}, got ${actual}`);

function withSeed(seed, run) {
    const saved = Math.random;
    Math.random = createSeededRandom(seed);
    try { return run(); } finally { Math.random = saved; }
}

function makeBattle(campaignMode, round) {
    return {
        ...combat_system, ...spawn_system, ...CollisionSystem, ...calc_utils,
        data_clearProjectiles: game_system.data_clearProjectiles,
        width: 360, height: 600, combatGridTopY: 80, enemyWidth: 60, enemyHeight: 48, defeatLineY: 480,
        phase: 'combat', campaignMode, round,
        combatRandom: () => 0.99,
        difficultyGrowthFactor: 1, nextRoundHpMultiplier: 1, postBossMultiplier: 1,
        enemies: [], enemyProjectiles: [], projectiles: [], crystalTerrains: [], ownedRelics: [], bossHistory: [],
        activeRunewordEffects: {}, ammoQueue: [], runeInventory: [], runeLootItems: [], marbleQueue: [],
        skillPoints: 0, firstSkillChargeUnlocked: true, score: 0, scoreMultiplier: 1, shotDamageMap: new Map(),
        currentShotDamage: 0, currentShotDamageByAttr: {},
        runFragments: 0, runRuneFragmentsGained: 0, suppressCombatEffects: true,
        sys_getCombatBounds: () => ({ left: 0, right: 360 }),
        calc_getRecentAverageDamage: () => 0,
        spawn_createParticle: noop, spawn_createFloatingText: noop, spawn_createShockwave: noop,
        _triggerDeathFX: noop,
        ui_updateRoundDamage: noop, ui_updateAmmoUI: noop, ui_updateMultiplierUI: noop,
    };
}

function defeatThroughCombat(game, enemy) {
    const source = { config: { damage: 10 }, pos: new Vec2(enemy.pos.x, enemy.pos.y + 20) };
    for (let i = 0; i < 6 && enemy.active; i++) {
        game.combat_damageEnemy(enemy, source, enemy.maxHp + 1);
    }
    assert.equal(enemy.active, false, `the arena wave is cleared through damage settlement (${enemy.marchTemplateId}, hp=${enemy.hp})`);
}

// Start at the positive world hand-off boundary. Loaded world status is real; route choice is M1.A.
function validateBetaDefense() {
    const game = makeBattle('campaign_100f', 61);
    const world = createCampaignWorldSession({ seed: 'm1d-beta-defense' });
    const town = world.settlements.find(city => city.isActive && city.ringId === 'ring_beta');
    assert.ok(town, 'seeded world must contain an active Beta city');
    const trigger = world.bossDirector.evaluateHijackedGolemTrigger(world, {
        settlementId: town.settlementId, breachOpened: true, breachSealed: false, ionization: 0.5,
    });
    assert.equal(trigger.triggered, true);
    initializeCampaignMarchRuntime(game, { session: world, routeCoords: [town.coord], autoRoute: false });
    const planned = game.marchEngine.forwardSliceBuffer.flatMap(slice => slice.spawns.map(spawn => spawn.templateId));
    const advances = [];
    let boss;
    for (let i = 0; i < 10 && !boss; i++) {
        const result = stepCampaignMarchTurn(game, { opening: true });
        advances.push(result?.finalRows);
        boss = game.enemies.find(enemy => enemy.marchTemplateId === BETA_GOLEM_COMBAT.bossId);
        if (!boss) for (const enemy of game.enemies.filter(enemy => enemy.active)) defeatThroughCombat(game, enemy);
    }
    assert.ok(boss?.active && boss.marchEnemyId,
        `production march must materialize the siege boss (planned=${planned.join(',')}, advances=${advances.join(',')})`);
    const summon = SKILL_DB.find(skill => skill.id === BETA_GOLEM_COMBAT.id);
    const repair = SKILL_DB.find(skill => skill.id === BETA_GOLEM_COMBAT.repairSkillId);
    game.skillPoints = 3;
    assert.equal(game.combat_activateSkill(summon), false, 'not unlocked before defense');
    game.combat_recomputeActiveSkills();
    assert.ok(game.activeSkills.includes(repair), 'the live siege exposes the repair in the usual skill bar');
    const retrofit = game.combat_activateSkill(repair);
    assert.ok(retrofit?.active);
    assert.equal(game.skillPoints, 3, 'the elder supplies parts for the wartime repair');
    const siege = town.betaDefenseCombat;
    assert.equal(retrofit.sourceId, siege.id);
    assert.equal(siege.bossEntityId, boss.marchEnemyId);
    assert.equal(game.combat_receiveBetaGolemControlBox(town.settlementId, siege.id), null, 'surviving boss prevents handoff');
    assert.equal(game.combat_activateSkill(repair), false, 'no duplicate repair entity');

    boss._pendingEntrance = false;
    boss.pos.y = boss.dropTargetY;
    const beforeKill = boss.hp;
    defeatThroughCombat(game, boss);
    assert.equal(siege.status, 'awaiting_elder');
    assert.equal(siege.defeatedEnemyId, boss.marchEnemyId);
    assert.equal(world.metaUnlockedBlueprints.has(summon.id), false, 'killing the boss is not the handoff');
    assert.equal(game.combat_receiveBetaGolemControlBox(town.settlementId, 'wrong-siege'), null);
    world.microTick += 1; // Control is now returned to the night scene, which invokes the combat handoff.
    const receiptId = game.combat_receiveBetaGolemControlBox(town.settlementId, siege.id);
    assert.ok(receiptId);
    assert.equal(game.combat_receiveBetaGolemControlBox(town.settlementId, siege.id), null);
    game.combat_finalizeEnemyKill(boss, beforeKill);
    assert.equal(world.causalLedger.events.filter(event => event.category === 'beta_golem_control_box').length, 1);

    const restored = deserializeCampaignSession(serializeCampaignSession(world));
    game.worldSession = restored;
    game.round++;
    game.enemies = [new Enemy(150, 176, 36, 36, 50, 50, 'normal', [], game)];
    assert.equal(game.combat_receiveBetaGolemControlBox(town.settlementId, siege.id), null, 'receipt is not replayed after save/load');
    game.combat_recomputeActiveSkills();
    assert.ok(game.activeSkills.includes(summon));
    game.skillPoints = summon.cost - 1;
    assert.equal(game.combat_activateSkill(summon), false, 'insufficient SP does not spawn');
    assert.equal(game.skillPoints, summon.cost - 1);
    assert.equal(game.combat_getActiveBetaGolem(), null);

    const blockRow = row => Array.from({ length: CONFIG.gameplay.enemyCols }, (_, col) =>
        createTerrainEntity('stasis_vat_barrier', col, row, { game }));
    const row6 = blockRow(6);
    game.crystalTerrains = [...row6, ...blockRow(7)];
    game.skillPoints = summon.cost;
    assert.equal(game.combat_activateSkill(summon), false, 'no front-row cell does not spawn');
    assert.equal(game.skillPoints, summon.cost);
    game.crystalTerrains = row6;
    const golem = game.combat_activateSkill(summon);
    assert.equal(golem.type, 'summon_beta_golem');
    assert.equal(golem.row, 7, 'obstructed row 6 falls back to row 7');
    assert.equal(golem.sourceId, receiptId);
    assert.equal(golem.summonedBy, 'sp');
    assert.equal(game.skillPoints, 0);
    assert.equal(game.combat_getActiveBetaGolem(), golem);
    assert.equal(game.combat_activateSkill(summon), false);

    const initialShield = golem.shieldHp;
    const enemy = game.enemies[0];
    enemy.pos = new Vec2(golem.pos.x, golem.pos.y - game.enemyHeight);
    enemy.dropTargetY = enemy.pos.y;
    const originY = enemy.pos.y;
    assert.equal(enemy.advance(game.enemyHeight, game), false);
    assert.deepEqual([enemy.pos.y, enemy.dropTargetY], [originY, originY], 'body block does not push the enemy to a different grid cell');
    assert.equal(golem.shieldHp, initialShield - 1);
    const incoming = { id: 'siege-crystal', state: 'flight', x: golem.pos.x, y: golem.pos.y - 60, vx: 0, vy: 45, damage: 2 };
    game.enemyProjectiles = [incoming];
    game.combat_updateEnemyProjectiles(1);
    assert.equal(incoming.blockedBy, golem.id);
    assert.equal(game.enemyProjectiles.length, 0);
    assert.equal(golem.shieldHp, initialShield - 3);

    game.crystalTerrains = [];
    game.spawn_spawnBullet(golem.pos.x - 8, golem.pos.y + 62, new Vec2(2, -10), { damage: 8 }, 'golem-reflection');
    const [projectile] = game.projectiles;
    const beforeReflect = [golem.hp, golem.shieldHp];
    for (let frame = 0; frame < 20 && !projectile.lastBetaGolemReflectionId; frame++) {
        projectile.update(game.width, game.height, game.enemies, noop, 1);
    }
    assert.equal(projectile.lastBetaGolemReflectionId, golem.id);
    assert.deepEqual([projectile.vel.x, projectile.vel.y], [-2, -10]);
    assert.equal(projectile.active, true);
    assert.deepEqual([golem.hp, golem.shieldHp], beforeReflect, 'rear reflection never spends durability');

    game.round++;
    game.runeGrid = [null, null, null, 'rune_bounce_2', 'rune_lightning_2', 'rune_bounce_1', null, null, null];
    assert.equal(game.combat_activateSkill(summon), false, 'wrong center of the 3x3 axis does not waive SP');
    game.runeGrid[3] = { id: 'rune_lightning_2', level: 1 };
    game.runeGrid[4] = { id: 'rune_bounce_2', level: 1 };
    assert.equal(game.combat_betaGolemRuneReady(), true);
    game.combat_recomputeActiveSkills();
    const runeCast = game.activeSkills.find(skill => skill.id === summon.id);
    assert.equal(runeCast.cost, 0, 'normal skill bar reflects the rune payment');
    game.crystalTerrains = [...row6, ...blockRow(7)];
    assert.equal(game.combat_activateSkill(runeCast), false);
    assert.equal(game.combat_betaGolemRuneReady(), true, 'a blocked cast never spends the rune use');
    game.crystalTerrains = [];
    const runeGolem = game.combat_activateSkill(runeCast);
    assert.equal(runeGolem.summonedBy, 'runeword');
    assert.equal(runeGolem.row, 6);
    assert.equal(game.skillPoints, 0);
    runeGolem.block(runeGolem.shieldHp + runeGolem.hp);
    assert.equal(game.combat_activateSkill(runeCast), false, 'the same round cannot replay free rune payment');
    assert.equal(game.combat_getActiveBetaGolem(), null);

    console.log('REQ-201 combat', JSON.stringify({
        siege: siege.id, bossId: siege.defeatedEnemyId, bossHpBefore: beforeKill, repairId: retrofit.id, receiptId,
        receiptCount: 1, summonId: golem.id, spCost: summon.cost, row: golem.row, col: golem.col,
        rejected: ['locked', 'boss_alive', 'wrong_siege', 'duplicate_after_save_load', 'sp_short', 'front_rows_full'],
        block: { enemyY: originY, hostileShotId: incoming.id, shieldBefore: initialShield, shieldAfter: golem.shieldHp },
        runeword: { id: BETA_GOLEM_COMBAT.runewordId, summonId: runeGolem.id, row: runeGolem.row, col: runeGolem.col,
            spCost: runeCast.cost, replayRejected: true },
        reflection: { projectileId: projectile.id, guardId: projectile.lastBetaGolemReflectionId,
            before: [2, -10], after: [projectile.vel.x, projectile.vel.y], durability: beforeReflect },
    }));
}

function validateResistance() {
    const game = makeBattle('campaign_100f', 40);
    const rows = [];
    for (const [type, affixes] of [['normal', []], ['elite', []], ['boss', ['permissionLock']], ['normal', ['deflectionWard']]]) {
        const enemy = new Enemy(180, 200, 38, 38, 100, 100, type, [...affixes], game);
        enemy.marchEnemyElement = 'pyro';
        enemy.wardBarrier = affixes.includes('deflectionWard') ? 2 : 0;
        const barrierBefore = enemy.wardBarrier;
        game.enemies = [enemy];
        game.combat_damageEnemy(enemy, { config: { pyro: 1, pierce: Number(barrierBefore > 0) },
            pos: new Vec2(180, 220) }, 10);
        const hpLoss = 100 - enemy.hp;
        const barrierLoss = barrierBefore - (enemy.wardBarrier || 0);
        near(hpLoss + barrierLoss, 6.5);
        assert.ok(hpLoss > 0);
        const grid = [enemy.pos.x, enemy.pos.y, enemy.dropTargetY];
        game.combat_applyExplosionKnockback(175, 215, 100, 12);
        assert.deepEqual([enemy.pos.x, enemy.pos.y, enemy.dropTargetY], grid);
        assert.ok(enemy._blastOffsetX || enemy._blastOffsetY);
        rows.push({ type, affixes, hpLoss, barrierLoss, grid });
    }
    const terrain = createTerrainEntity('stasis_vat_barrier', 1, 2, { game });
    const terrainHit = resolveProjectileTerrainHit(game, { config: { pierce: 1 } }, terrain, { damage: 10, attr: 'pierce' });
    assert.equal(terrainHit.damage, 10);
    const aegis = SKILL_DB.find(skill => skill.id === 'skill_alchemy_aegis');
    const front = game.enemies[0];
    front.shieldCharges = 3;
    const coordinates = [front.pos.x, front.pos.y, front.dropTargetY];
    game.combat_activateSkillExtended(aegis, aegis.params, aegis.methodId);
    assert.deepEqual([front.pos.x, front.pos.y, front.dropTargetY], coordinates);
    assert.equal(front.shieldCharges, 1);
    assert.equal(game.playerShield, 2);
    console.log('soft resistance / grid', JSON.stringify({
        rows, terrainBarrier: terrainHit.damage, aegis: { coordinates, shieldsStripped: 2, playerShield: game.playerShield },
    }));
}

function validateSpawnPressure() {
    // The legacy spawner constructs its texture before it can be bound to a headless host.
    const textureContext = new Proxy({
        createLinearGradient: () => ({ addColorStop: noop }),
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    }, { get: (target, key) => target[key] || noop });
    globalThis.OffscreenCanvas = class {
        constructor(width, height) { Object.assign(this, { width, height }); }
        getContext() { return textureContext; }
    };
    globalThis.ImageData = class {
        constructor(data, width, height) { Object.assign(this, { data, width, height }); }
    };
    globalThis.document = {
        createElement: () => new OffscreenCanvas(1, 1),
        getElementById: () => null,
        querySelector: () => null,
    };
    function legacyWave(round, multiplier) {
        return withSeed('m1d-spawn-pressure', () => {
            const game = makeBattle('campaign_100f', round);
            game.postBossMultiplier = multiplier;
            game.spawn_spawnEnemyRowAt(game.combatGridTopY, { spawnRound: round });
            assert.ok(game.enemies.length > 0, 'legacy row generator must materialize enemies');
            return game.enemies.map(enemy => ({ type: enemy.type, hp: enemy.hp, maxHp: enemy.maxHp, col: enemy._spawnColIndex }));
        });
    }
    const beforeBoss = legacyWave(39, 1);
    const atBoss = legacyWave(40, 1);
    const nextWithout = legacyWave(41, 1);
    const nextWith = legacyWave(41, 1.3);
    const total = enemies => enemies.reduce((sum, enemy) => sum + enemy.maxHp, 0);
    assert.equal(nextWithout.length, nextWith.length);
    assert.deepEqual(nextWithout.map(e => [e.type, e.col]), nextWith.map(e => [e.type, e.col]));
    const legacyRatio = total(nextWith) / total(nextWithout);
    assert.ok(Math.abs(legacyRatio - 1.3) < 0.01, `legacy consumer factor is ${legacyRatio}`);
    assert.ok([...beforeBoss, ...atBoss, ...nextWith].every(e => e.hp === e.maxHp && Number.isFinite(e.hp) && e.hp > 0));

    const worldSave = serializeCampaignSession(createCampaignWorldSession({ seed: 'm1d-live-curve' }));
    function marchWave(round, multiplier) {
        const game = makeBattle('campaign_100f', round);
        game.postBossMultiplier = multiplier;
        initializeCampaignMarchRuntime(game, { session: deserializeCampaignSession(worldSave) });
        for (let i = 0; i < 5 && !game.enemies.length; i++) stepCampaignMarchTurn(game, { opening: true });
        assert.ok(game.enemies.length > 0, 'march must materialize enemies');
        return game.enemies.map(enemy => ({ template: enemy.marchTemplateId, hp: enemy.hp, maxHp: enemy.maxHp }));
    }
    const marchR39 = marchWave(39, 1);
    const marchR40 = marchWave(40, 1);
    const marchR41 = marchWave(41, 1);
    const marchWithSurge = marchWave(41, 1.3);
    assert.deepEqual(marchWithSurge, marchR41, 'current march projection does not consume the legacy surge');
    console.log('R39 R40 R41 live HP', JSON.stringify({
        legacy: { r39: beforeBoss, r40: atBoss, r41: nextWithout, r41Surge: nextWith, legacyRatio },
        march: { r39: marchR39, r40: marchR40, r41: marchR41, r41Surge: marchWithSurge },
    }));
}

function validateFusionLedger() {
    const builds = ['pyro', 'bounce', 'venom'];
    for (const campaignMode of ['standard_20f', 'campaign_100f']) {
        for (const attr of builds) {
            const game = { campaignMode, phase: 'workshop', ammoQueue: [], ammoVault: [], runFragments: 0 };
            const bands = [];
            for (const [start, end] of [[20, 39], [40, 59], [60, 79], [80, 100]]) {
                const band = { start, end, balls: 0, zero: 0, commits: 0, layersAdded: 0 };
                for (let round = start; round <= end; round++) {
                    game.round = round;
                    // Compare a fresh pair per floor; persist the real furnace/Fever and fragment ledgers.
                    const primary = { damage: 6, [attr]: 1 };
                    const donor = { damage: 5, [attr]: 6 };
                    const seed = `m1d-furnace:${attr}:${round}`;
                    game.ammoQueue = [primary];
                    game.ammoVault = [donor];
                    const simulation = simulatePlinkoFusion({
                        primaryRecipe: primary, donorRecipe: donor, round, seed,
                        talents: { campaignMode }, rng: createSeededRandom(seed),
                        usePhysics: true, feverState: game.plinkoFever,
                    });
                    assert.ok(simulation.drops.length > 0, 'each furnace trial has real landed marbles');
                    assert.equal(simulation.zeroCount, simulation.drops.filter(drop => drop.multiplier <= 0).length);
                    assert.equal(commitPlinkoFusion(game, { standalone: true, slots: [{ recipe: primary }] },
                        { source: 'mag', index: 0 }, { source: 'vault', index: 0 }, simulation), 'ok');
                    assert.equal(game.ammoVault.length, 0, 'the actual donor is debited');
                    assert.equal(game.ammoQueue[0][attr], simulation.product[attr], 'the primary actually receives its gains');
                    band.balls += simulation.drops.length;
                    band.zero += simulation.zeroCount;
                    band.commits++;
                    band.layersAdded += (game.ammoQueue[0][attr] || 0) - primary[attr];
                }
                band.zeroRate = Number((band.zero / band.balls).toFixed(4));
                assert.equal(band.commits, end - start + 1);
                bands.push(band);
            }
            assert.ok(bands.some(band => band.zero > 0 && band.zero < band.balls));
            console.log('20F–100F furnace ledger', JSON.stringify({ campaignMode, attr, bands, fragments: game.runFragments }));
        }
    }
}

withSeed('m1d-beta-drops', validateBetaDefense);
validateResistance();
validateSpawnPressure();
validateFusionLedger();
console.log('✅ validate_v160_campaign_curve PASS');
