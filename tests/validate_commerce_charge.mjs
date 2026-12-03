import assert from 'node:assert/strict';

const runKey = 'echo_alchemist_run_state';
const accountKey = 'echo_alchemist_save';
const noOp = () => {};
const memory = new Map();
let storageFailure = null;
globalThis.localStorage = {
    getItem: key => memory.get(key) ?? null,
    setItem(key, value) {
        if (key === storageFailure) throw new Error('injected storage write failure');
        memory.set(key, String(value));
    },
    removeItem: key => memory.delete(key),
};
const gradient = () => ({ addColorStop: noOp });
const context = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient }, { get: (value, key) => value[key] ?? noOp });
const makeNode = () => ({
    style: {}, classList: { add: noOp, remove: noOp, toggle: noOp, contains: () => false },
    setAttribute: noOp, remove: noOp, appendChild: noOp, querySelector: () => null,
    getContext: () => context,
});
const toastNode = makeNode();
globalThis.document = {
    body: makeNode(),
    getElementById: id => id === 'toast' ? toastNode : (id === 'round-num' ? makeNode() : null),
    createElement: makeNode,
    querySelector: () => null,
};
globalThis.window = globalThis;
globalThis.Image = class {};
globalThis.ImageData = class {};

const [
    { CONFIG, META_SHOP_CONFIG }, { Enemy, Vec2 },
    { combat_system }, { game_system }, { spawn_system }, { ui_system },
    { eventBus, EVENT_TYPES }, { game_over_mixin }, { _setArtModeForTest },
    { run_shop }, { game_phase }, { WORKSHOP_PURCHASE_JOURNAL_KEY },
] = await Promise.all([
    import('../src/config.js'), import('../src/entities.js'),
    import('../src/combat_system.js'), import('../src/game_system.js'),
    import('../src/spawn_system.js'), import('../src/ui_system.js'),
    import('../src/event_bus.js'), import('../src/ui/game_over.js'), import('../src/render/art_mode.js'),
    import('../src/ui/run_shop.js'), import('../src/game_phase.js'), import('../src/workshop_flow.js'),
]);

_setArtModeForTest('bitmap');

const plain = { damage: 10, bounce: 0, pierce: 0, pyro: 0, cryo: 0, lightning: 0, scatter: 0,
    multicast: 0, wind: 0, isLaser: false, type: 'damage' };
const restored = () => JSON.parse(localStorage.getItem(runKey));
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' vs ' + expected);

function clearFixtureRuntime() {
    Object.assign(this, {
        phase: 'meta', gameOver: false, projectiles: [], burstQueue: [], pendingShots: [],
        enemies: [], pegs: [], specialSlots: [], bottomRewardZones: [], _roundStartCheckpointReady: false,
        _shopChargeUsedRound: null, _shopChargeCheckpoint: null, _shopChargeShots: null,
    });
}

function gameFixture(level = 0, account = null) {
    const game = {
        phase: 'combat', _runId: 'charge-fixture', round: 1, width: 400, height: 700, score: 0,
        _roundFirstShotId: null, shotIdCounter: 0, shotDamageMap: new Map(), currentShotDamage: 0, currentShotDamageByAttr: {},
        enemies: [], projectiles: [], burstQueue: [], pendingShots: [], activeSkills: [],
        skillPoints: 0, skillChargeActualValue: 0, skillChargeTempValue: 0, skillChargeLevel: 0,
        ownedRelics: [], ammoQueue: [{ ...plain }], runeInventory: [],
        ui: { updateSkillPoints: noOp, updateSkillBar: noOp },
        saveData: account ?? { resources: {}, upgrades: { sp_regen: level }, runeInventory: [] },
    };
    for (const system of [game_system, combat_system, spawn_system, ui_system, game_over_mixin]) {
        for (const [name, value] of Object.entries(system)) {
            if (typeof value === 'function') game[name] = value.bind(game);
        }
    }
    Object.assign(game, {
        sys_resetGame: clearFixtureRuntime,
        phase_switchPhase(phase) { this.phase = phase; },
        sys_scheduleLifecycleTimeout: noOp, phase_gathering_initPachinko: noOp,
        ui_initRuneGrid: noOp, ui_updateRuneGrid: noOp, ui_updateRuneCountDisplay: noOp,
        ui_updateMetaCurrency: noOp, ui_updateUICache: noOp, ui_updateAmmoUI: noOp,
        ui_renderRecipeHUD: noOp, ui_updateRoundDamage: noOp, ui_updateMultiplierUI: noOp, combat_recomputeActiveSkills: noOp,
        spawn_createFloatingText: noOp, spawn_createParticle: noOp,
        spawn_pushParticleWithLimit: noOp, spawn_createShockwave: noOp,
    });
    game.meta_applyUpgrades();
    globalThis.game = game;
    return game;
}

function checkpoint(game) {
    game.projectiles.length = 0;
    game.burstQueue.length = 0;
    game.ammoQueue = [{ ...plain }];
    game._combatCheckpointReady = true;
    assert.equal(game.sys_saveRunState(), true);
    game._combatCheckpointReady = false;
    assert.equal(game.sys_getRunStateSummary({ discardInvalid: false }).valid, true);
}

function enemy(hp = 10000, affixes = []) {
    return new Enemy(170, 175, 36, 36, hp, hp, 'normal', affixes);
}

function fire(game, recipe = plain) {
    game.ammoQueue.push({ ...recipe });
    game.combat_fireNextShot(new Vec2(0, -12));
    const shot = game.burstQueue.shift();
    assert.ok(shot);
    game.spawn_spawnBullet(170, 350, shot.vel, shot.recipe, shot.shotId, shot.isLast);
    return { id: shot.shotId, projectiles: game.projectiles.splice(0) };
}

function hit(game, target, projectile, damageOverride = null) {
    if (!game.enemies.includes(target)) game.enemies.push(target);
    return game.combat_damageEnemy(target, projectile, damageOverride);
}

function runFresh(level) {
    memory.clear();
    const game = gameFixture(level);
    checkpoint(game);
    game.ammoQueue = [];
    return game;
}

// Bind normal charge to the production damage/kill events as core.js does.
eventBus.on(EVENT_TYPES.COMBAT_DAMAGE_DEALT, data => {
    if (globalThis.game.phase === 'combat' && !data.killed) {
        globalThis.game.combat_skillCharge_onHit(data.hitX, data.hitY, false);
    }
});
eventBus.on(EVENT_TYPES.COMBAT_ENEMY_KILLED, data => {
    if (globalThis.game.phase === 'combat') {
        globalThis.game.combat_skillCharge_onHit(data.enemy.pos.x, data.enemy.pos.y, true);
    }
});

const initialRandom = Math.random;
Math.random = () => 0.99;
try {
    const levelReadings = [];
    const counterfactualReadings = [];
    for (let level = 0; level <= 3; level++) {
        const game = runFresh(level);
        const shot = fire(game);
        assert.equal(shot.id, 0);
        assert.equal(shot.projectiles[0].shotId, 0, 'first player shot keeps its actual zero ID');
        const target = enemy();
        hit(game, target, shot.projectiles[0]);
        assert.equal(target.hp, 9990, 'charge case must actually damage a production Enemy');
        closeTo(game.skillChargeActualValue, (0.03 + 0.03 * level) * 0.35);
        closeTo(game.skillChargeTempValue, (0.03 + 0.03 * level) * 0.65);
        assert.equal(restored().shopChargeUsedRound, level ? 1 : null);
        closeTo(restored().skillChargeActualValue, 0.03 * level * 0.35);

        // Let the existing temporary meter decay and re-arm the new round with
        // a new safe checkpoint and the same enemy/shot sequence.
        for (let round = 2; round <= 10; round++) {
            game.round = round;
            game.combat_skillCharge_init(true);
            checkpoint(game);
            game.ammoQueue = [];
            const targetThisRound = enemy();
            hit(game, targetThisRound, fire(game).projectiles[0]);
            assert.equal(targetThisRound.hp, 9990);
        }
        levelReadings.push({ level, firstRoundTotal: +(0.03 + 0.03 * level).toFixed(2), actualAfter10: +game.skillChargeActualValue.toFixed(4), sp: game.skillPoints });
        closeTo(game.skillChargeActualValue, 10 * (0.03 + 0.03 * level) * 0.35);
        assert.equal(game.skillPoints, 0);

        const hypothetical = runFresh(0);
        const oldGains = [];
        for (let round = 1; round <= 10; round++) {
            hypothetical.round = round;
            hypothetical.combat_skillCharge_init(true);
            const spBefore = hypothetical.skillPoints;
            // Isolated counterfactual: pay the advertised old fixed SP before
            // any shot, through the existing max-SP cap but outside product code.
            hypothetical.spawn_addSkillPoint(level);
            oldGains.push(hypothetical.skillPoints - spBefore);
            if (round % 2 === 0) fire(hypothetical);
        }
        assert.equal(oldGains[0], level, 'the old hypothetical pays on a waiting round');
        counterfactualReadings.push({ level, firstWaitingRoundSp: oldGains[0],
            twoRoundsWithMissSp: oldGains[0] + oldGains[1], spAfter10WithoutSpending: hypothetical.skillPoints });
    }

    const game = runFresh(3);
    const empty = fire(game);
    game.combat_skillCharge_decay(1800);
    assert.equal(restored().shopChargeUsedRound, null, 'miss and waiting get zero shop charge');
    hit(game, enemy(), { ...empty.projectiles[0], shotId: empty.id });
    assert.equal(restored().shopChargeUsedRound, null, 'unattributed synthetic/periodic damage does not qualify');
    const shielded = enemy(10000, ['energyArmor']);
    shielded.energyArmorShield = 100;
    const shieldHp = shielded.hp;
    hit(game, shielded, fire(game).projectiles[0]);
    assert.equal(shielded.hp, shieldHp, 'the fixture must block all HP damage with a real shield');
    assert.equal(restored().shopChargeUsedRound, null);
    hit(game, enemy(), fire(game).projectiles[0], 0);
    assert.equal(restored().shopChargeUsedRound, null, 'zero HP damage does not consume the bonus');

    const scatter = fire(game, { ...plain, scatter: 2, multicast: 1 });
    assert.ok(scatter.projectiles.length > 1);
    const beforeScatter = game.skillChargeActualValue;
    const firstCopy = scatter.projectiles[0];
    hit(game, enemy(), firstCopy);
    closeTo(game.skillChargeActualValue - beforeScatter, (0.03 + 0.09) * 0.35);
    const claimed = localStorage.getItem(runKey);
    const beforeKill = game.skillChargeActualValue;
    hit(game, enemy(1), scatter.projectiles.at(-1));
    closeTo(game.skillChargeActualValue - beforeKill, 0.10 * 0.35);
    hit(game, enemy(), fire(game).projectiles[0]);
    assert.equal(localStorage.getItem(runKey), claimed, 'copy, lethal impact and later shots cannot rewrite the award');

    const reloaded = gameFixture(3);
    assert.equal(reloaded.sys_loadRunState(), true);
    closeTo(reloaded.skillChargeActualValue, 0.0315);
    assert.equal(reloaded.skillChargeTempValue, 0);
    assert.equal(reloaded._shopChargeUsedRound, 1);
    reloaded.ammoQueue = [];
    hit(reloaded, enemy(), fire(reloaded).projectiles[0]);
    assert.equal(localStorage.getItem(runKey), claimed, 'refresh cannot replay the bonus');
    reloaded.round = 2;
    reloaded.combat_skillCharge_init(true);
    checkpoint(reloaded);
    reloaded.ammoQueue = [];
    hit(reloaded, enemy(), fire(reloaded).projectiles[0]);
    assert.equal(restored().shopChargeUsedRound, 2);

    const retry = runFresh(3);
    // A different run at the same round cannot receive this runtime's benefit.
    const originalCheckpoint = restored();
    localStorage.setItem(runKey, JSON.stringify({ ...originalCheckpoint, runId: 'other-run-id' }));
    hit(retry, enemy(), fire(retry).projectiles[0]);
    assert.equal(retry._shopChargeUsedRound ?? null, null);
    assert.equal(restored().shopChargeUsedRound, null);
    localStorage.setItem(runKey, JSON.stringify(originalCheckpoint));
    storageFailure = runKey;
    hit(retry, enemy(), fire(retry).projectiles[0]);
    storageFailure = null;
    assert.equal(retry._shopChargeUsedRound ?? null, null);
    assert.equal(restored().shopChargeUsedRound, null);
    hit(retry, enemy(), fire(retry).projectiles[0]);
    assert.equal(restored().shopChargeUsedRound, 1, 'write failure leaves the award available to a later hit');

    runFresh(2);
    const oldState = restored();
    delete oldState.runId;
    delete oldState.shopChargeUsedRound;
    localStorage.setItem(runKey, JSON.stringify(oldState));
    const legacy = gameFixture(2);
    assert.equal(legacy.sys_loadRunState(), true);
    legacy.ammoQueue = [];
    hit(legacy, enemy(), fire(legacy).projectiles[0]);
    assert.equal(restored().shopChargeUsedRound, 1);
    closeTo(restored().skillChargeActualValue, 0.021);

    // A fixed random roll and existing passive relic change the base gain only.
    const boosted = runFresh(3);
    boosted.ownedRelics = ['rune_siphon'];
    Math.random = () => 0.009;
    hit(boosted, enemy(), fire(boosted).projectiles[0]);
    closeTo(boosted.skillChargeActualValue, (0.03 * 8 + 0.02 + 0.09) * 0.35);
    closeTo(restored().skillChargeActualValue, 0.0315);
    Math.random = () => 0.99;

    const nearFull = [];
    for (let level = 0; level <= 3; level++) {
        const threshold = runFresh(level);
        threshold.skillChargeActualValue = 0.90;
        hit(threshold, enemy(), fire(threshold).projectiles[0]);
        nearFull.push(threshold.skillPoints);
    }
    assert.deepEqual(nearFull, [0, 0, 0, 1], 'the fixed bonus can cross the real SP award threshold');

    const lightRune = { id: 'rune_lightning_1', level: 1 };
    memory.clear();
    localStorage.setItem(accountKey, JSON.stringify({ resources: {}, upgrades: {}, runeInventory: [lightRune, lightRune] }));
    const coldShop = gameFixture(0);
    coldShop.phase = 'meta';
    coldShop.sys_loadSaveData();
    assert.equal(coldShop.runeInventory.length, 0);
    assert.equal(coldShop.meta_getResourceCount('rune_lightning'), 2, 'standalone legacy account inventory is migrated');
    const initialAccount = coldShop.saveData;
    const savedBefore = localStorage.getItem(accountKey);
    const rewrites = [];
    let storageAttempts = 0;
    const save = coldShop.sys_saveData;
    let liveAtWrite;
    let configAtWrite;
    let writerResult;
    coldShop.ui_renderShop = options => rewrites.push(options);
    coldShop.sys_saveData = candidate => {
        storageAttempts++;
        liveAtWrite = coldShop.saveData;
        configAtWrite = CONFIG.gameplay.skillChargeFirstShotBonus;
        writerResult = save(candidate);
        return writerResult;
    };
    storageFailure = accountKey;
    assert.equal(coldShop.meta_buyUpgrade('sp_regen'), false);
    assert.equal(storageAttempts, 1);
    assert.equal(liveAtWrite, initialAccount, 'buy writes a candidate while the live account stays unchanged');
    assert.equal(configAtWrite, 0);
    assert.equal(writerResult, false, 'the real account persistence owner rejected the write');
    assert.equal(coldShop.saveData, initialAccount);
    assert.equal(coldShop.meta_getResourceCount('rune_lightning'), 2, 'real sys_saveData false preserves the balance');
    assert.equal(coldShop.saveData.upgrades.sp_regen, undefined);
    assert.equal(localStorage.getItem(accountKey), savedBefore);
    assert.equal(CONFIG.gameplay.skillChargeFirstShotBonus, 0);
    assert.match(toastNode.innerText, /购买未保存/);
    assert.deepEqual(rewrites, []);
    storageFailure = null;

    coldShop.sys_saveData = () => {
        storageAttempts++;
        throw new Error('injected unwrapped storage failure');
    };
    assert.equal(coldShop.meta_buyUpgrade('sp_regen'), false);
    assert.equal(storageAttempts, 2);
    assert.equal(coldShop.saveData, initialAccount);
    assert.equal(coldShop.meta_getResourceCount('rune_lightning'), 2);
    assert.equal(coldShop.saveData.upgrades.sp_regen, undefined);
    assert.equal(localStorage.getItem(accountKey), savedBefore);
    assert.equal(CONFIG.gameplay.skillChargeFirstShotBonus, 0);
    assert.match(toastNode.innerText, /购买未保存/);
    assert.deepEqual(rewrites, []);

    coldShop.sys_saveData = candidate => {
        storageAttempts++;
        save(candidate);
        // Older consumers completed the write without a return value.
    };
    assert.equal(coldShop.meta_buyUpgrade('sp_regen'), true);
    assert.equal(coldShop.meta_buyUpgrade('sp_regen'), false);
    assert.equal(storageAttempts, 3, 'one successful reattempt and no additional payment');
    assert.deepEqual(rewrites, [{ focusUpgrade: 'sp_regen' }]);
    assert.equal(CONFIG.gameplay.skillChargeFirstShotBonus, 0.03);
    assert.equal(coldShop.meta_getResourceCount('rune_lightning'), 0);
    const paid = gameFixture(0);
    paid.sys_loadSaveData();
    assert.equal(paid.saveData.upgrades.sp_regen, 1);
    assert.equal(paid.meta_getResourceCount('rune_lightning'), 0);

    memory.clear();
    const oldSource = gameFixture(0);
    oldSource.runeInventory = [lightRune, { ...lightRune }];
    checkpoint(oldSource);
    const legacyRun = restored();
    delete legacyRun.runId;
    localStorage.setItem(runKey, JSON.stringify(legacyRun));
    localStorage.setItem(accountKey, JSON.stringify({ resources: { rune_lightning: 1 }, runeInventory: oldSource.runeInventory }));
    const active = gameFixture(0);
    active.sys_loadSaveData();
    assert.equal(active.meta_getResourceCount('rune_lightning'), 1, 'active legacy mirror does not create shop credit');
    assert.equal(active.saveData.legacyActiveRuneMirror.length, 2);
    assert.equal(active.sys_loadRunState(), true);
    assert.equal(active.runeInventory.length, 2, 'legacy duplicate names are independent backpack slots');
    assert.equal(active.meta_buyUpgrade('sp_regen'), false);
    const stableLegacyId = active._runId;
    const repeatLegacy = gameFixture(0);
    repeatLegacy.sys_loadSaveData();
    assert.equal(repeatLegacy.sys_loadRunState(), true);
    assert.equal(repeatLegacy._runId, stableLegacyId);

    // Direct object identity and repeated uid are two proven aliases. Independent
    // objects of the same ID/level still count, including old grid slots.
    const shared = active.runeInventory[0];
    const byUid = { id: 'rune_pyro_1', level: 1, uid: 'physical-pyro' };
    active.runeInventory.push(byUid);
    active.runeGrid = [shared, { ...byUid }, { ...lightRune }, null, 'rune_venom_1'];
    active.pendingFusions = [{ runeId: 'rune_cryo_1' }];
    active._potionAlchemyDraft = { consumedRunes: [{ id: 'rune_scatter_1' }] };
    active.runFragments = 10;
    active._isTutorialRunCleared = true;
    active._gameover_collectSnapshot = () => ({});
    active.sys_scheduleLifecycleTimeout = fn => fn();
    active.ui_clearTransientOverlays = noOp;
    active.gameover_show = snapshot => { active.summary = snapshot; };
    const clear = active.sys_clearRunState;
    active.sys_clearRunState = noOp; // simulate refresh between account commit and clearing the old run
    storageFailure = accountKey;
    active._gameover_triggerPhase(5);
    assert.equal(active.summary.elementRuneSettlement, null);
    assert.equal(active.meta_getResourceCount('rune_fragments'), 0);
    assert.equal(active.meta_getResourceCount('rune_lightning'), 1);
    storageFailure = null;
    assert.equal(active.runFragments, 10);
    active._gameover_triggerPhase(5);
    const victory = active.summary.elementRuneSettlement;
    assert.equal(victory.outcome, 'victory');
    assert.equal(victory.round, 5);
    assert.deepEqual(victory.credited, [
        { resourceId: 'rune_pyro', count: 1 }, { resourceId: 'rune_lightning', count: 3 },
    ]);
    assert.equal(victory.total, 4);
    assert.equal(victory.fragmentsCredited, 3);
    assert.equal(active.meta_getResourceCount('rune_lightning'), 4);
    assert.equal(active.meta_getResourceCount('rune_cryo'), 0);
    assert.equal(active.meta_getResourceCount('rune_scatter'), 0);

    const afterCommit = gameFixture(0);
    afterCommit.sys_loadSaveData();
    assert.equal(afterCommit.sys_getRunStateSummary({ discardInvalid: false }).reason, 'settled');
    assert.equal(afterCommit.sys_loadRunState(), false, 'an already settled run cannot restart on refresh');
    afterCommit._runId = victory.runId;
    afterCommit.runeInventory.push({ ...lightRune });
    assert.deepEqual(afterCommit.sys_settleRunElementRunes({ round: 5, outcome: 'victory', fragmentCredit: 3 }).receipt, victory);
    assert.equal(afterCommit.meta_getResourceCount('rune_lightning'), 4);
    assert.equal(afterCommit.meta_getResourceCount('rune_fragments'), 3);
    active.sys_clearRunState = clear;

    const stale = gameFixture(0);
    stale._runId = victory.runId;
    assert.deepEqual(stale.sys_settleRunElementRunes({ round: 5, outcome: 'victory', fragmentCredit: 3 }).receipt, victory);
    assert.equal(stale.meta_getResourceCount('rune_lightning'), 4);

    const defeated = gameFixture(0);
    defeated._runId = 'boss-compensation-run';
    defeated.runeInventory = [];
    defeated._gameover_collectSnapshot = () => ({});
    defeated.sys_scheduleLifecycleTimeout = fn => fn();
    defeated.ui_clearTransientOverlays = noOp;
    defeated.gameover_show = snapshot => { defeated.summary = snapshot; };
    defeated.currentShotDamageByAttr = { pyro: { main: 20 } };
    Math.random = () => 0;
    const boss = { type: 'boss' };
    defeated._gameover_triggerPhase(8, boss);
    Math.random = () => 0.99;
    assert.equal(boss._breachRewardClaimed, true);
    assert.equal(defeated.summary.elementRuneSettlement.outcome, 'defeat');
    assert.deepEqual(defeated.summary.elementRuneSettlement.credited, [{ resourceId: 'rune_pyro', count: 1 }]);
    assert.equal(defeated.meta_getResourceCount('rune_pyro'), 1, 'real boss compensation joined the backpack before settlement');

    // Drive the same shop method as the button, then close the real session,
    // refresh storage and use the complete run hydration path.
    const starterOffer = { itemId: 'shop-3-1', kind: 'starter_boost', price: 0, name: '商人应急包' };
    const runeOffer = { itemId: 'shop-6-2', kind: 'rune', price: 80, name: '穿刺符文', runeId: 'rune_pierce_1' };
    const attachShop = game => {
        for (const name of ['ui_buyRunShopItem', '_ui_buyRunShopResource', 'ui_hideRunShop']) {
            game[name] = run_shop[name].bind(game);
        }
        game.ui_renderRunShop = noOp;
        game.phase_tickRunShopStarterBoost = game_phase.phase_tickRunShopStarterBoost.bind(game);
        return game;
    };
    const openUnsafeShop = game => {
        game._runShopSession = { id: 'commerce-check', active: true };
        game.projectiles = [{ active: true }];
        assert.equal(game.sys_saveRunState(), false);
    };
    const actualGrant = game => [game.runFragments, game.playerShield, game.flatDamageBonus,
        game.runShopStarterBoostDamageRounds, game.runShopStarterBoostClaimed];
    const restoreMerchantRun = () => {
        const game = attachShop(gameFixture(0));
        assert.equal(game.sys_loadRunState(), true);
        return game;
    };
    const startMerchantRun = (round, fragments, shelf) => {
        memory.clear();
        const game = attachShop(gameFixture(0));
        Object.assign(game, {
            round, runFragments: fragments, runShopInventory: shelf.slice(), runShopLastArrivalRound: round,
            runShopActiveUntilRound: round + 1, _runShopInventoryGeneratedForRound: round, _runShopItemSequence: 2,
            playerShield: 0, flatDamageBonus: 0, runShopStarterBoostDamageRounds: 0, runShopStarterBoostClaimed: false,
        });
        checkpoint(game);
        openUnsafeShop(game);
        return game;
    };

    const starter = startMerchantRun(3, 0, [starterOffer]);
    const starterSafeState = localStorage.getItem(runKey);
    const feedback = [];
    globalThis.window.showToast = message => feedback.push(message);
    storageFailure = WORKSHOP_PURCHASE_JOURNAL_KEY;
    assert.equal(starter.ui_buyRunShopItem(starterOffer.itemId, 'commerce-check'), false);
    assert.deepEqual(actualGrant(starter), [0, 0, 0, 0, false]);
    assert.equal(starter.runShopInventory[0].itemId, starterOffer.itemId);
    assert.match(feedback.pop(), /购买未保存/);
    storageFailure = null;
    assert.equal(starter.ui_buyRunShopItem(starterOffer.itemId, 'commerce-check'), true);
    assert.deepEqual(actualGrant(starter), [12, 2, 1, 2, true]);
    assert.equal(starter.ui_buyRunShopItem(starterOffer.itemId, 'commerce-check'), false);
    assert.equal(starter.ui_hideRunShop({ sessionId: 'commerce-check' }), true);
    assert.equal(localStorage.getItem(runKey), starterSafeState, 'unsafe checkout keeps the real combat checkpoint');
    storageFailure = runKey;
    assert.deepEqual(actualGrant(restoreMerchantRun()), [12, 2, 1, 2, true]);
    assert.ok(localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY), 'failed merged checkpoint storage keeps the retryable receipt');
    storageFailure = null;
    const firstStarterRestore = restoreMerchantRun();
    assert.deepEqual(actualGrant(firstStarterRestore), [12, 2, 1, 2, true]);
    assert.equal(localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY), null);
    const secondStarterRestore = restoreMerchantRun();
    assert.deepEqual(actualGrant(secondStarterRestore), [12, 2, 1, 2, true]);
    assert.equal(secondStarterRestore.runShopInventory.length, 0, 'claimed offer stays off the shelf');
    secondStarterRestore.flatDamageBonus += 4; // unrelated damage bonus survives the expiry
    secondStarterRestore.phase_tickRunShopStarterBoost();
    secondStarterRestore.round++;
    checkpoint(secondStarterRestore);
    const lastBoostRound = restoreMerchantRun();
    assert.deepEqual(actualGrant(lastBoostRound), [12, 2, 5, 1, true]);
    lastBoostRound.phase_tickRunShopStarterBoost();
    lastBoostRound.round++;
    checkpoint(lastBoostRound);
    assert.deepEqual(actualGrant(restoreMerchantRun()), [12, 2, 4, 0, true]);

    const merchant = startMerchantRun(6, 300, [runeOffer]);
    const runeSafeState = localStorage.getItem(runKey);
    storageFailure = WORKSHOP_PURCHASE_JOURNAL_KEY;
    assert.equal(merchant.ui_buyRunShopItem(runeOffer.itemId, 'commerce-check'), false);
    assert.equal(merchant.runFragments, 300);
    assert.deepEqual(merchant.runeInventory, []);
    assert.equal(merchant.runShopInventory[0].itemId, runeOffer.itemId);
    assert.match(feedback.pop(), /购买未保存/);
    storageFailure = null;
    assert.equal(merchant.ui_buyRunShopItem(runeOffer.itemId, 'commerce-check'), true);
    assert.equal(merchant.runFragments, 220);
    assert.equal(merchant.runeInventory.length, 1);
    assert.equal(merchant.ui_hideRunShop({ sessionId: 'commerce-check' }), true);
    assert.equal(localStorage.getItem(runKey), runeSafeState);
    for (let refresh = 0; refresh < 2; refresh++) {
        const customer = restoreMerchantRun();
        assert.equal(customer.runFragments, 220);
        assert.equal(customer.runeInventory.length, 1);
        assert.equal(customer.runeInventory[0].id, runeOffer.runeId);
        assert.equal(customer.runShopInventory.length, 0);
    }

    const noSavedFunds = startMerchantRun(6, 60, [runeOffer]);
    noSavedFunds.runFragments = 100;
    assert.equal(noSavedFunds.ui_buyRunShopItem(runeOffer.itemId, 'commerce-check'), false);
    assert.equal(noSavedFunds.runFragments, 100);
    assert.equal(noSavedFunds.runeInventory.length, 0);
    assert.equal(noSavedFunds.runShopInventory[0].itemId, runeOffer.itemId);
    assert.match(feedback.pop(), /尚未保存/);

    assert.equal(META_SHOP_CONFIG.upgrades.find(item => item.id === 'sp_regen').unavailableReason, undefined);
    console.table(levelReadings);
    console.table(counterfactualReadings);
    console.log('PASS: charge, end-of-run settlement and non-checkpoint merchant purchases with repeated reload and write failures.');
} finally {
    Math.random = initialRandom;
    storageFailure = null;
}
