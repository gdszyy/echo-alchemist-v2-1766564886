import assert from 'node:assert/strict';

globalThis.window = { showToast() {} };
const storage = new Map();
globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
};
const toast = { dataset: {}, classList: { add() {}, remove() {} } };
const roundNumber = { innerText: '' };
const combatMessage = { innerHTML: '' };
globalThis.document = {
    getElementById: id => ({ toast, 'round-num': roundNumber, 'combat-message': combatMessage })[id] ?? null,
    body: { classList: { remove() {}, toggle() {} } },
};

const { CONFIG } = await import('../src/config.js');
const { CELL_TYPE } = await import('../src/world_sim/cell.js');
const { computeAlphaNetworkSnapshot } = await import('../src/world_sim/campaign/alpha_network_telemetry.js');
const { createCampaignWorldSession } = await import('../src/world_sim/campaign/campaign_world_session.js');
const { getCampaignModifier } = await import('../src/campaign/campaign_meta_talents.js');
const { initializeCampaignMarchRuntime, prepareCampaignMarchBattle, stepCampaignMarchTurn } = await import('../src/campaign/world_march_runtime.js');
const { calc_utils } = await import('../src/calc_utils.js');
const { combat_system } = await import('../src/combat_system.js');
const { spawn_system } = await import('../src/spawn_system.js');
const { game_phase } = await import('../src/game_phase.js');
const { game_system } = await import('../src/game_system.js');
const { hud_system } = await import('../src/ui/hud.js');
const { Enemy, Vec2 } = await import('../src/entities.js');
const { readPlinkoTalents, calcPlinkoTier3Chance, buildPlinkoBoardConfig, dissolveDonorsToMarbles,
    finalizePlinkoFusion, commitPlinkoFusion, stepPlinkoRow, createPlinkoPhysicsLayout,
    spawnPlinkoPhysicsBall, stepPlinkoPhysicsBall } = await import('../src/plinko_fusion.js');

const noop = () => {};
const approx = (actual, expected, label) => {
    assert.ok(Math.abs(actual - expected) < 1e-8, `${label}: expected ${expected}, got ${actual}`);
};
const cells = Array.from({ length: 145 }, () => ({ exists: true, crystalState: CELL_TYPE.ALPHA, dormantTicks: 0 }));
const session = { engine: { width: cells.length, height: 1, grid: [cells] }, alphaNetworkRef: { refAlphaCells: 100 } };
const game = {
    campaignMode: 'campaign_100f', campaignWorldSession: session,
    campaignMeta: { ownedLevels: {
        base_damage_up: 5, sp_capacity: 4, sp_regen: 3, laser_focus: 5,
        pyro_efficiency: 3, cryo_efficiency: 2, combo_mastery: 2,
        defense_line: 2, plinko_slot_widen: 2,
    } },
    phase: 'combat', round: 1, width: 375, height: 667, enemyHeight: 100,
    isEnemyTurn: true, isShowcaseSandbox: true, suppressCombatEffects: true,
    activeRunewordEffects: {}, activeElementResonances: {}, ownedRelics: [],
    ammoQueue: [], burstQueue: [], shotDamageMap: new Map(), shotDamageHistory: [],
    shotIdCounter: 0, _roundFirstShotId: null, enemies: [], activeSkills: [],
    ui: { updateSkillPoints: noop, updateSkillBar: noop },
    ui_renderRecipeHUD: noop, ui_updateDamageStats: noop,
    spawn_createFloatingText: noop, spawn_createParticle: noop, spawn_createShockwave: noop,
    spawn_createAffixSkillVFX: noop,
    spawn_createImpactBlast: noop, spawn_pushParticleWithLimit: noop,
    combat_reportDamage: noop, combat_recordDamage: noop,
    combat_triggerChromaticAberration: noop, combat_triggerBigDamageSlowMo: () => false,
    combat_getHitFeedbackLabel: () => null, calc_isAreaOccupied: () => false,
    combat_getBossVulnerabilityProfile: combat_system.combat_getBossVulnerabilityProfile,
    combat_applyBossVulnerability: combat_system.combat_applyBossVulnerability,
    combat_updateBossVulnerabilityProgress: combat_system.combat_updateBossVulnerabilityProgress,
    combat_skillCharge_syncLegacyState: combat_system.combat_skillCharge_syncLegacyState,
    combat_skillCharge_tryAward: combat_system.combat_skillCharge_tryAward,
    combat_skillCharge_updateUI: combat_system.combat_skillCharge_updateUI,
    combat_skillCharge_getRetainRatio: combat_system.combat_skillCharge_getRetainRatio,
    combat_skillCharge_add: combat_system.combat_skillCharge_add,
    combat_skillCharge_awardFirstShotBonus: combat_system.combat_skillCharge_awardFirstShotBonus,
    combat_refine_onEnemyTurnAction: combat_system.combat_refine_onEnemyTurnAction,
    sys_commitFirstShotCharge: () => 'applied',
};
const setSignal = count => {
    cells.forEach((cell, index) => { cell.exists = index < count; });
    session.alphaNetworkTelemetry = computeAlphaNetworkSnapshot(session);
};
const fire = recipe => {
    game.ammoQueue = [structuredClone(recipe)];
    game.burstQueue = [];
    combat_system.combat_fireNextShot.call(game, new Vec2(0, -1));
    assert.equal(game.burstQueue.length, 1, 'one real shot was scheduled');
    return game.burstQueue[0].recipe;
};
const damage = (recipe, chargeShotId = null) => {
    const enemy = new Enemy(100, 100, 40, 40, 100, 100, 'normal', [], game);
    game.enemies = [enemy];
    combat_system.combat_damageEnemy.call(game, enemy, {
        config: recipe, pos: new Vec2(100, 100), isCopy: false, bouncesLeft: 0, piercesLeft: 0, chargeShotId,
    });
    return { damage: 100 - enemy.hp, temperature: enemy.temp };
};
const laserRange = () => {
    let range;
    game.combat_laser_castRay = (pos, direction, distance) => {
        range = distance;
        return { dist: distance, hitType: 'none' };
    };
    game.combat_laser_processPenetration = () => ({ refractionTasks: [] });
    combat_system.combat_laser_fire.call(game, 0, 0, new Vec2(0, -1), { damage: 1, laser: 1, isLaser: true }, null);
    return range;
};
const failures = [];
let groupCount = 0;
const check = (label, fn) => {
    groupCount++;
    try { fn(); console.log(`PASS ${label}`); }
    catch (error) { failures.push({ label, error }); console.error(`FAIL ${label}: ${error.message}`); }
};
const beforeConfig = JSON.stringify(CONFIG);

check('campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling', () => {
    setSignal(100);
    const storedRecipe = calc_utils.calc_compileCollectionToRecipe.call(game, { type: 'white' }, [], 0);
    approx(storedRecipe.damage, 5, 'recipe at 100%');

    for (const [signal, factor, combo, capacity] of [[100, 1, -2, 4], [15, 0.15, -1, 0], [0, 0, 0, 0], [145, 1.45, -2, 5]]) {
        setSignal(signal);
        const shot = fire(storedRecipe);
        approx(shot.damage, 1 + 4 * factor, `${signal}% projectile recipe`);
        approx(damage(shot).damage, 1 + 4 * factor, `${signal}% actual enemy damage`);
        approx(laserRange(), 675 + 250 * factor, `${signal}% laser range`);

        game.skillPoints = 3;
        game.skillChargeActualValue = 1;
        game.skillChargeTempValue = 0;
        game.firstSkillChargeUnlocked = true;
        const awarded = game.combat_skillCharge_tryAward();
        assert.equal(awarded, capacity > 0 ? 1 : 0, `${signal}% SP award`);
        assert.equal(game.skillPoints, capacity > 0 ? 4 : 3, `${signal}% SP cap`);

        game.skillPoints = 0;
        game.skillChargeActualValue = 0;
        game._shopChargeUsedRound = null;
        combat_system.combat_skillCharge_awardFirstShotBonus.call(game);
        approx(game.skillChargeActualValue, 0.09 * factor, `${signal}% first-hit charge`);

        game.persistentThreshold = 15;
        game.gatheringSessions = [];
        game.currentSession = null;
        combat_system.combat_updateHitProgress.call(game, 0, 15);
        assert.equal(game.persistentThreshold, 15 + combo, `${signal}% opening combo threshold`);
        const active = { currentHits: 3, nextTriggerThreshold: game.persistentThreshold };
        game.gatheringSessions = [active];
        game.currentSession = active;
        combat_system.combat_updateHitProgress.call(game, 3, active.nextTriggerThreshold);
        assert.equal(active.nextTriggerThreshold, 15 + combo, `${signal}% session combo threshold`);
        approx(getCampaignModifier(game, 'defense_line'), signal === 0 ? 0 : signal < 20 ? -0.12 : -0.24, `${signal}% defense modifier`);
        assert.equal(getCampaignModifier(game, 'plinko_slot_widen'), 2);
        approx(calcPlinkoTier3Chance(readPlinkoTalents(game)), 0.38, `${signal}% A1 furnace chance`);
    }
});

check('campaign elemental temperature uses live pyro and cryo efficiency', () => {
    for (const [signal, factor] of [[100, 1], [15, 0.15], [0, 0], [145, 1.45]]) {
        setSignal(signal);
        const pyro = calc_utils.calc_compileCollectionToRecipe.call(game, { type: 'white' }, ['pyro'], 0);
        const cryo = calc_utils.calc_compileCollectionToRecipe.call(game, { type: 'white' }, ['cryo'], 0);
        approx(damage(pyro).temperature, CONFIG.balance.pyroAmount + 0.6 * factor, `${signal}% pyro`);
        approx(damage(cryo).temperature, -(CONFIG.balance.cryoAmount + 0.4 * factor), `${signal}% cryo`);
    }
});

check('signal changes update active and restored combo thresholds without stacking', () => {
    game.persistentThreshold = 15;
    const active = { currentHits: 4, nextTriggerThreshold: 15 };
    game.gatheringSessions = [active];
    game.currentSession = active;
    for (const [signal, expected] of [[100, 13], [15, 14], [0, 15], [145, 13], [145, 13]]) {
        setSignal(signal);
        combat_system.combat_updateHitProgress.call(game, active.currentHits, active.nextTriggerThreshold);
        assert.equal(active.nextTriggerThreshold, expected);
        assert.equal(game.persistentThreshold, expected);
    }
    game.persistentThreshold = 21;
    active.nextTriggerThreshold = 21;
    setSignal(15);
    combat_system.combat_updateHitProgress.call(game, active.currentHits, active.nextTriggerThreshold);
    assert.equal(active.nextTriggerThreshold, 22, 'restored threshold retains one prior level-up');
    assert.equal(game.persistentThreshold, 22);
});

check('first-hit charge reads signal at the actual hit, including a shot fired at zero signal', () => {
    setSignal(0);
    game.round = 2;
    game._shopChargeUsedRound = null;
    game._shopChargeShots = null;
    game.skillPoints = 0;
    game.skillChargeActualValue = 0;
    game.skillChargeTempValue = 0;
    const recipe = calc_utils.calc_compileCollectionToRecipe.call(game, { type: 'white' }, [], 0);
    const shot = fire(recipe);
    const shotId = game.burstQueue[0].shotId;
    assert.ok(game._shopChargeShots.ids.has(shotId));
    setSignal(15);
    damage(shot, shotId);
    approx(game.skillChargeActualValue, 0.0135, 'first-hit charge after signal recovery');
    damage(shot, shotId);
    approx(game.skillChargeActualValue, 0.0135, 'first-hit charge is awarded once');
    game.round = 1;
});

check('standard mode never reads campaign effects or changes CONFIG', () => {
    game.campaignMode = 'standard_20f';
    const baseline = calc_utils.calc_compileCollectionToRecipe.call(game, { type: 'white' }, [], 0);
    for (const signal of [100, 15, 0, 145]) {
        setSignal(signal);
        assert.equal(getCampaignModifier(game, 'base_damage_up', 23), 23);
        assert.deepEqual(calc_utils.calc_compileCollectionToRecipe.call(game, { type: 'white' }, [], 0), baseline);
        approx(damage(fire(baseline)).damage, CONFIG.gameplay.baseDamage || 1, 'standard actual damage');
        approx(laserRange(), 675 + (CONFIG.gameplay.laserLengthBonus || 0), 'standard laser');
        game.persistentThreshold = 15;
        const active = { currentHits: 0, nextTriggerThreshold: 15 };
        game.gatheringSessions = [active];
        game.currentSession = active;
        combat_system.combat_updateHitProgress.call(game, 0, 15);
        assert.equal(active.nextTriggerThreshold, 15, 'standard combo threshold');
        game.skillPoints = 3;
        game.skillChargeActualValue = 1;
        game.skillChargeTempValue = 0;
        assert.equal(game.combat_skillCharge_tryAward(), 0, 'standard SP cap');
    }
    assert.equal(JSON.stringify(CONFIG), beforeConfig);
    game.campaignMode = 'campaign_100f';
});

check('campaign skill-point grant entry retains the dynamic capacity', () => {
    for (const [signal, expected] of [[100, 4], [15, 3], [0, 3], [145, 4]]) {
        setSignal(signal);
        game.skillPoints = 3;
        spawn_system.spawn_addSkillPoint.call(game, 1);
        assert.equal(game.skillPoints, expected, `${signal}% SP grant`);
    }
    setSignal(100);
    game.skillPoints = 4;
    spawn_system.spawn_addSkillPoint.call(game, 1);
    assert.equal(game.skillPoints, 5, 'granting SP must not discard points above the standard cap');
    game.campaignMode = 'standard_20f';
    game.skillPoints = 4;
    spawn_system.spawn_addSkillPoint.call(game, 1);
    assert.equal(game.skillPoints, 3, 'standard SP grant keeps the configured cap');
    game.campaignMode = 'campaign_100f';
});

check('campaign perfect-clear reward retains the dynamic capacity', () => {
    for (const [signal, expected] of [[100, 4], [15, 3], [0, 3], [145, 4]]) {
        setSignal(signal);
        game.skillPoints = 3;
        game.isEnemyTurn = false;
        game._inWallClearTriggered = false;
        game_phase.phase_inWallClearTrigger.call(game);
        assert.equal(game.skillPoints, expected, `${signal}% perfect-clear SP`);
    }
    setSignal(100);
    game.skillPoints = 4;
    game.isEnemyTurn = false;
    game._inWallClearTriggered = false;
    game_phase.phase_inWallClearTrigger.call(game);
    game.isEnemyTurn = true;
    assert.equal(game.skillPoints, 5, 'perfect clear must respect the campaign cap');
    game.campaignMode = 'standard_20f';
    game.skillPoints = 4;
    game.isEnemyTurn = false;
    game._inWallClearTriggered = false;
    game_phase.phase_inWallClearTrigger.call(game);
    assert.equal(game.skillPoints, 3, 'standard perfect clear keeps the configured cap');
    game.isEnemyTurn = true;
    game.campaignMode = 'campaign_100f';
});

check('campaign round-start grant retains the dynamic capacity', () => {
    game.round = 2;
    game.firstSkillChargeUnlocked = true;
    game.sys_maybeOfferRunShopBeforeRoundStart = () => false;
    game.sys_showRoundStartBanner = () => false;
    for (const [signal, expected] of [[100, 4], [15, 3], [0, 3], [145, 4]]) {
        setSignal(signal);
        game.skillPoints = 3;
        game._lastSpGrantRound = 1;
        game._roundStartTerminalKey = null;
        game._roundStartResolverActive = false;
        game.pendingRoundStartRewards = [];
        game_system.sys_startRoundStartResolver.call(game);
        assert.equal(game.skillPoints, expected, `${signal}% round-start SP`);
    }
    setSignal(100);
    game.skillPoints = 4;
    game._lastSpGrantRound = 1;
    game_system.sys_startRoundStartResolver.call(game);
    assert.equal(game.skillPoints, 5, 'round-start grant must respect the campaign cap');
    game.campaignMode = 'standard_20f';
    game.skillPoints = 4;
    game._lastSpGrantRound = 1;
    game_system.sys_startRoundStartResolver.call(game);
    assert.equal(game.skillPoints, 3, 'standard round start keeps the configured cap');
    game.campaignMode = 'campaign_100f';
    game.round = 1;

    for (const mode of ['campaign_100f', 'standard_20f']) {
        for (const signal of [100, 15, 0, 145]) {
            const expected = mode === 'campaign_100f' && signal >= 100 ? 4 : 3;
            let applyReward;
            const rewardGame = {
                ...game, campaignMode: mode, skillPoints: 3, round: 1,
                selectionMode: 'chaos_essence', _chargedAmmoQueue: [{ damage: 1 }],
                _chaosSlotMachineActive: false,
                ui_showChaosBulletSlotMachine: (_attrs, _picks, _labels, _same, apply) => { applyReward = apply; },
                phase_startCombatPhase: noop,
            };
            setSignal(100);
            game_system.sys_skipChaosEssenceUpgrade.call(rewardGame);
            assert.equal(typeof applyReward, 'function');
            setSignal(signal);
            applyReward('alchemy');
            assert.equal(rewardGame.skillPoints, expected, `${mode} ${signal}% chaos reward`);

            rewardGame.skillPoints = 3;
            applyReward = null;
            setSignal(100);
            game_system.sys_runInWallClearLottery.call(rewardGame, [{ damage: 1 }]);
            assert.equal(typeof applyReward, 'function');
            setSignal(signal);
            applyReward('alchemy');
            assert.equal(rewardGame.skillPoints, expected, `${mode} ${signal}% clear lottery reward`);
        }
    }
});

check('A2 defense slows the actual first-wave enemy advance', () => {
    for (const [signal, expected] of [[100, 76], [15, 88], [0, 100], [145, 76]]) {
        setSignal(signal);
        const enemy = new Enemy(100, 100, 40, 40, 100, 100, 'normal', [], game);
        game.enemies = [enemy];
        const before = enemy.dropTargetY;
        enemy.startTurnAction(game);
        approx(enemy.dropTargetY - before, expected, `${signal}% first-wave movement`);
    }
    setSignal(100);
    const enemy = new Enemy(100, 100, 40, 40, 100, 100, 'normal', [], game);
    game.enemies = [enemy];
    for (const [signal, expected] of [[100, 76], [15, 88], [0, 100], [145, 76]]) {
        setSignal(signal);
        const before = enemy.dropTargetY;
        enemy.advance(100, game);
        approx(enemy.dropTargetY - before, expected, `${signal}% live movement`);
        assert.ok(enemy.dropTargetY >= before, 'defense never pushes an enemy backwards');
    }
    game.round = 2;
    let before = enemy.dropTargetY;
    enemy.advance(100, game);
    approx(enemy.dropTargetY - before, 100, 'later waves are unaffected');
    game.round = 1;
    game.isEnemyTurn = false;
    before = enemy.dropTargetY;
    enemy.advance(100, game);
    approx(enemy.dropTargetY - before, 100, 'non-enemy-turn movement is unaffected');
    game.isEnemyTurn = true;
    game.campaignMode = 'standard_20f';
    before = enemy.dropTargetY;
    enemy.advance(100, game);
    approx(enemy.dropTargetY - before, 100, 'standard enemy movement is unaffected');
    game.campaignMode = 'campaign_100f';

    const swoop = new Enemy(100, 100, 40, 40, 100, 100, 'normal', [], game);
    before = swoop.dropTargetY;
    swoop._livingMove_swoop(game);
    approx(swoop.dropTargetY - before, 76, 'swoop retains the same net first-wave slowdown');
    assert.ok(swoop.dropTargetY >= before, 'swoop slowdown never causes net knockback');
    const blockedSwoop = new Enemy(100, 100, 40, 40, 100, 100, 'normal', [], game);
    blockedSwoop._findBlockingIcePillars = () => [{ active: true }];
    game.icePillars = [{ active: true }];
    before = blockedSwoop.dropTargetY;
    assert.equal(blockedSwoop._livingMove_swoop(game), false);
    assert.equal(blockedSwoop.dropTargetY, before, 'a blocked swoop cannot trigger a backwards move');
    game.icePillars = [];

    const haste = new Enemy(100, 100, 40, 40, 100, 100, 'normal', ['haste'], game);
    before = haste.dropTargetY;
    haste.executeTurnAction(game);
    approx(haste.dropTargetY - before, 152, 'each haste movement is reduced once');

    const shieldEnemy = new Enemy(100, 100, 40, 40, 100, 100, 'normal', [], game);
    game.playerShield = 3;
    game.defeatLineY = 200;
    let checkedTarget;
    game.calc_isAreaOccupied = (_x, y) => { checkedTarget = y; return false; };
    shieldEnemy.startTurnAction(game);
    approx(checkedTarget, 176, 'collision checks use the reduced target');
    approx(shieldEnemy.dropTargetY, 176, 'barrier does not trigger before the slowed enemy reaches it');
    assert.equal(game.playerShield, 3, 'barrier is not damaged prematurely');
    game.playerShield = 0;
    game.defeatLineY = undefined;
    game.calc_isAreaOccupied = () => false;

    const world = createCampaignWorldSession({ seed: 'wp5b-defense-march' });
    world.alphaNetworkTelemetry = { alphaRatio: 1, alphaNetworkFactor: 1 };
    const marchGame = {
        ...game, campaignMode: 'campaign_100f', campaignMeta: { ownedLevels: { defense_line: 2, sp_capacity: 4 } },
        campaignWorldSession: world, worldSession: null, marchEngine: null, campaignMarchEngine: null,
        _campaignMarchRuntime: null, marchCombatPayload: null, gameOver: false,
        width: 360, height: 720, combatGridLeftX: 0, combatGridRightX: 360,
        combatGridTopY: 80, enemyWidth: 60, enemyHeight: 50, defeatLineY: 480,
        round: 1, isEnemyTurn: true, enemies: [], crystalTerrains: [],
    };
    const marchEnemy = new Enemy(180, 230, 50, 50, 100, 100, 'normal', [], marchGame);
    marchGame.enemies = [marchEnemy];
    initializeCampaignMarchRuntime(marchGame, { session: world });
    prepareCampaignMarchBattle(marchGame);
    before = marchEnemy.dropTargetY;
    marchEnemy.startTurnAction(marchGame);
    approx(marchEnemy.dropTargetY - before, 38, 'march enemy uses the first-wave slowdown');
    marchEnemy.pos.y = marchEnemy.dropTargetY;
    const marchResult = stepCampaignMarchTurn(marchGame, { round: 1 });
    assert.ok(marchResult, 'the real march turn still runs');
    assert.equal(marchGame.enemies.find(item => item.marchEnemyId === marchEnemy.marchEnemyId), marchEnemy);
    approx(marchEnemy.pos.y, before + 38 + marchResult.finalRows * 50, 'march projection preserves the slowed fractional position');

    Object.assign(marchGame, {
        skillPoints: 4, firstSkillChargeUnlocked: true, _lastSpGrantRound: 1,
        phase_isEnemyClearable: () => true, sys_saveData: noop, phase_tickRunShopStarterBoost: noop,
        input_findBreachingEnemy: () => null, ammoQueue: [{ damage: 1 }],
        ui_renderMobileCombatDock: hud_system.ui_renderMobileCombatDock,
        phase_continueFinalizeRoundAfterRelicHooks: game_phase.phase_continueFinalizeRoundAfterRelicHooks,
    });
    world.alphaNetworkTelemetry = { alphaRatio: 1, alphaNetworkFactor: 1 };
    game_phase.phase_finalizeRound.call(marchGame);
    assert.equal(marchGame.round, 2, 'the normal march round completes');
    assert.equal(marchGame.skillPoints, 5, 'the real combat dock does not replace the campaign cap');
    assert.equal(marchGame._lastSpGrantRound, 2, 'the new round is granted once');
    marchGame.ui_renderMobileCombatDock();
    assert.equal(marchGame.skillPoints, 5, 'rerendering cannot award or remove SP again');

    marchGame.sys_getRunSavePoint = () => 'combat_idle';
    marchGame.saveData = { temporaryUpgrades: {} };
    assert.equal(game_system.sys_saveRunState.call(marchGame), true, 'the campaign combat checkpoint saves');
    const saved = JSON.parse(storage.get('echo_alchemist_run_state'));
    assert.equal(saved.skillPoints, 5);
    assert.equal(saved.campaignLastSpGrantRound, 2, 'the once-per-round grant is persisted');
    assert.equal(game_system.sys_validateRunStatePayload.call(marchGame, saved).valid, true, 'the checkpoint is loadable');
    const restored = {
        ...game_system, ...game_phase,
        campaignMode: 'campaign_100f', campaignMeta: { ownedLevels: { sp_capacity: 4 } },
        saveData: { temporaryUpgrades: {} }, width: 360, height: 720,
        combatGridLeftX: 0, combatGridRightX: 360, combatGridTopY: 80,
        enemyWidth: 60, enemyHeight: 50, defeatLineY: 480,
        boardTilt: { current: { x: 0, y: 0 } }, suppressCombatEffects: true,
        ui: { updateSkillPoints: noop, updateSkillBar: noop },
        meta_applyUpgrades: noop, sys_saveData: noop, sys_startRoundStartResolver: noop,
        sys_scheduleLifecycleTimeout: noop, phase_switchPhase(phase) { this.phase = phase; },
        phase_gathering_initPachinko() { this.pegs = []; },
        ui_updateUI: noop, ui_updateRuneCountDisplay: noop, ui_updateMetaCurrency: noop,
        ui_updateMultiplierUI: noop, ui_renderRecipeHUD: noop, combat_recomputeActiveSkills: noop,
        combat_skillCharge_init: noop, combat_skillCharge_initUI: noop, combat_skillCharge_syncLegacyState: noop,
        ui_renderMobileCombatDock: hud_system.ui_renderMobileCombatDock,
    };
    assert.equal(restored.sys_loadRunState(), true, 'the campaign checkpoint restores');
    assert.equal(restored.skillPoints, 5);
    assert.equal(restored._lastSpGrantRound, 2);
    restored.ui_renderMobileCombatDock();
    assert.equal(restored.skillPoints, 5, 'loading and rendering neither grants twice nor clamps to three');
    delete saved.campaignLastSpGrantRound;
    storage.set('echo_alchemist_run_state', JSON.stringify(saved));
    restored._lastSpGrantRound = 0;
    assert.equal(restored.sys_loadRunState(), true, 'older campaign checkpoints still restore');
    assert.equal(restored._lastSpGrantRound, 2, 'older checkpoints infer an already-granted combat round');
    restored.ui_renderMobileCombatDock();
    assert.equal(restored.skillPoints, 5, 'older checkpoints keep their skill points');
});

check('M0.B furnace split, magnet and finalization follow event-time signal', () => {
    const forge = {
        campaignMode: 'campaign_100f', campaignWorldSession: session,
        campaignMeta: { ownedLevels: { plinko_magnet_bias: 2, plinko_essence_clone: 2, plinko_crit_overload: 2,
            plinko_slag_salvage: 2 } },
        round: 1, saveData: {},
    };
    setSignal(100);
    const board = buildPlinkoBoardConfig(readPlinkoTalents(forge), 7, () => 0.9);
    const previewAtFullSignal = { ...board }; // The headless Fever path also copies the board.
    const layout = createPlinkoPhysicsLayout(350, 280, board);
    const physicalVelocity = (activeBoard, tilt = 1) => {
        const ball = spawnPlinkoPhysicsBall({ key: 'pyro', weight: 1 }, layout, () => 0.5);
        ball.y = layout.topY + 3.5 * layout.rowH;
        stepPlinkoPhysicsBall(ball, 0.001, layout, tilt, { board: activeBoard, rng: () => 0.5 });
        assert.equal(ball.tiltPhase, 'active');
        return ball.vx;
    };
    const baseMagnet = physicalVelocity({ magnetMaxBias: 0 });
    const primaryRecipe = { damage: 1 };
    const donorRecipe = { damage: 1, pyro: 1, scatter: 1 };
    const fixedDrop = { key: 'pyro', weight: 1, bucket: 0, multiplier: 2, gain: 2 };
    const settle = (activeBoard, drops = [fixedDrop]) => finalizePlinkoFusion({ primaryRecipe, donorRecipe, board: activeBoard, drops });

    for (const [signal, expected] of [
        [0, [0, 0, 0, 0]], [19, [0.0152, 0, 0, 0]], [20, [0.016, 0, 0, 0]],
        [50, [0.04, 1, 1, 0]], [100, [0.08, 2, 2, 1]], [145, [0.116, 2, 2, 1]], [0, [0, 0, 0, 0]],
    ]) {
        setSignal(signal);
        const marbles = dissolveDonorsToMarbles([donorRecipe], board.talents);
        const result = settle(board);
        const clones = marbles.filter(marble => marble.cloned).length;
        assert.equal(marbles.filter(marble => !marble.cloned).length, 2, 'original donor marbles remain');
        assert.deepEqual([board.magnetMaxBias, clones, result.critBonusDamage, result.critBonusSp], expected, `${signal}%`);
        assert.equal(result.rawGains.damage ?? 0, expected[2]);
        assert.equal(result.product.damage, primaryRecipe.damage + expected[2]);
        const subject = { ...forge, skillPoints: 0 };
        assert.equal(commitPlinkoFusion(subject, { owner: {}, slots: [{ recipe: primaryRecipe }, { recipe: donorRecipe }] },
            0, 1, result), 'ok');
        assert.equal(subject.skillPoints, expected[3], 'the actual fusion commit receives the scaled SP');
        if (signal === 0) {
            approx(physicalVelocity(previewAtFullSignal), baseMagnet, 'zero-signal physics matches the original tilt without magnet');
            assert.equal(stepPlinkoRow(1, previewAtFullSignal, () => 0.67), 0);
        }
        if (signal === 100) {
            assert.ok(physicalVelocity(previewAtFullSignal) > baseMagnet, 'full signal deflects the real ball');
            assert.equal(stepPlinkoRow(1, previewAtFullSignal, () => 0.67), 1);
            assert.equal(settle(board, [{ ...fixedDrop, multiplier: 1, gain: 1 }]).critBonusSp, 0);
        }
    }
    const missedDrops = Array.from({ length: 4 }, () => ({ ...fixedDrop, multiplier: 0, gain: 0 }));
    const coldSlag = settle(board, missedDrops);
    assert.equal(coldSlag.salvageCharge, 4);
    assert.deepEqual(coldSlag.salvaged, [{ key: 'pyro', amount: 1 }]);
    const standard = buildPlinkoBoardConfig({ magnetBias: 2, essenceClone: 2, critOverload: 2 }, 7);
    assert.equal(standard.magnetMaxBias, 0.08);
    assert.equal(dissolveDonorsToMarbles([donorRecipe], standard.talents).filter(marble => marble.cloned).length, 2);
    assert.equal(settle(standard).critBonusDamage, 2);
    assert.equal(settle(standard).critBonusSp, 1);
    console.log('  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1');
});

if (failures.length) {
    console.error(`WP-5B AC-14 incomplete: ${failures.length} of ${groupCount} groups failed.`);
    process.exitCode = 1;
} else {
    console.log(`PASS WP-5B AC-14: ${groupCount}/${groupCount} live-scaling groups`);
}
